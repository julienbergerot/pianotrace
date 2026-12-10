/* Conversion score.json -> évènements de notation, mesure par mesure.
   S'appuie uniquement sur les champs "beat"/"beats" (noires) produits par le backend. */

import type { Measure, Score } from "./score";

export interface NEvent {
  beat: number; // position absolue (noires)
  dur: string; // durée VexFlow : "q", "8d", "16"…
  midis: number[]; // vide = silence
  noteIds: number[];
  tieToNext: boolean;
  /** Temps en triolets : `beat` = temps (entier) concerné, `unit` = 3 (croches) ou 6 (doubles). */
  tuplet?: { beat: number; unit: 3 | 6 };
}

export interface MeasureNotation {
  index: number;
  measure: Measure;
  treble: NEvent[];
  bass: NEvent[];
}

const EPS = 1e-6;
const DURS: [number, string][] = [
  [4, "w"],
  [3, "hd"],
  [2, "h"],
  [1.5, "qd"],
  [1, "q"],
  [0.75, "8d"],
  [0.5, "8"],
  [0.375, "16d"],
  [0.25, "16"],
  [0.1875, "32d"],
  [0.125, "32"],
];

function decompose(x: number, table: [number, string][] = DURS): [number, string][] {
  const out: [number, string][] = [];
  const smallest = table[table.length - 1][0];
  while (x > smallest - EPS) {
    const d = table.find(([v]) => v <= x + EPS);
    if (!d) break;
    out.push(d);
    x -= d[0];
  }
  return out;
}

// Durées dans un temps en triolets (valeurs réelles, en noires) -> figure écrite
const TRIPLET_DURS: [number, string][] = [
  [2 / 3, "q"],
  [1 / 3, "8"],
  [1 / 6, "16"],
];

const isMultiple = (x: number, step: number) => Math.abs(x / step - Math.round(x / step)) < 0.02;

export function hasNotation(score: Score): boolean {
  return (
    score.measures.length > 0 &&
    score.measures.every((m) => m.startBeat !== undefined && m.endBeat !== undefined) &&
    score.notes.every((n) => n.beat !== undefined && n.beats !== undefined)
  );
}

/** Temps (s) d'une position en noires dans une mesure (interpolation linéaire). */
export function timeOfBeat(m: Measure, beat: number): number {
  const sb = m.startBeat!,
    eb = m.endBeat!;
  if (eb - sb < EPS) return m.start;
  return m.start + ((beat - sb) / (eb - sb)) * (m.end - m.start);
}

export function buildNotation(score: Score): MeasureNotation[] {
  return score.measures.map((m, index) => {
    const sb = m.startBeat!,
      eb = m.endBeat!;
    const inMeasure = score.notes.filter((n) => n.beat! >= sb - EPS && n.beat! < eb - EPS);
    const voice = (hand: "left" | "right"): NEvent[] => {
      // 1. accords (notes qui commencent ensemble), fin = début du suivant au plus tard
      const groups = new Map<number, typeof inMeasure>();
      for (const n of inMeasure.filter((n) => n.hand === hand)) {
        const key = Math.round(n.beat! * 1e4) / 1e4;
        groups.set(key, [...(groups.get(key) ?? []), n]);
      }
      const starts = [...groups.keys()].sort((a, b) => a - b);
      type Span = { a: number; b: number; chord: typeof inMeasure | null };
      const spans: Span[] = [];
      let cursor = sb;
      starts.forEach((a, i) => {
        if (a > cursor + EPS) spans.push({ a: cursor, b: a, chord: null });
        const chord = groups.get(a)!;
        const next = i + 1 < starts.length ? starts[i + 1] : eb;
        const b = Math.min(a + Math.min(...chord.map((n) => n.beats!)), next, eb);
        spans.push({ a, b, chord });
        cursor = b;
      });
      if (eb > cursor + EPS) spans.push({ a: cursor, b: eb, chord: null });

      // 2. temps en triolets : un point de découpe qui n'est pas sur la grille binaire
      const tripletUnit = new Map<number, 3 | 6>();
      for (const sp of spans)
        for (const p of [sp.a, sp.b]) {
          const k = Math.floor(p + EPS);
          if (isMultiple(p, 0.25) || p >= eb - EPS) continue;
          tripletUnit.set(k, isMultiple(p, 1 / 3) && tripletUnit.get(k) !== 6 ? 3 : 6);
        }

      // 3. découpe aux bords des temps ternaires, puis figures de notes
      const events: NEvent[] = [];
      for (const sp of spans) {
        const cuts = [sp.a];
        for (const k of tripletUnit.keys())
          for (const edge of [k, k + 1]) if (edge > sp.a + EPS && edge < sp.b - EPS) cuts.push(edge);
        cuts.sort((x, y) => x - y);
        cuts.push(sp.b);
        const pieces: NEvent[] = [];
        for (let c = 0; c < cuts.length - 1; c++) {
          const a = cuts[c],
            len = cuts[c + 1] - a;
          const k = Math.floor(a + EPS);
          const unit = tripletUnit.get(k);
          let pb = a;
          for (const [v, d] of decompose(len, unit ? TRIPLET_DURS : DURS)) {
            pieces.push({
              beat: pb,
              dur: d,
              midis: sp.chord ? [...new Set(sp.chord.map((n) => n.midi))].sort((x, y) => x - y) : [],
              noteIds: sp.chord && pb === sp.a ? sp.chord.map((n) => n.id) : [],
              tieToNext: false,
              tuplet: unit ? { beat: k, unit } : undefined,
            });
            pb += v;
          }
        }
        if (sp.chord) pieces.forEach((p, j) => (p.tieToNext = j < pieces.length - 1));
        events.push(...pieces);
      }
      return events;
    };
    return { index, measure: m, treble: voice("right"), bass: voice("left") };
  });
}

// --- Hauteurs -> clés VexFlow avec altérations par mesure -------------------

const SHARP_NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];

export function vexKey(midi: number): { key: string; letter: string; octave: number; alter: number } {
  const name = SHARP_NAMES[midi % 12];
  const octave = Math.floor(midi / 12) - 1;
  return { key: `${name}/${octave}`, letter: name[0], octave, alter: name.length > 1 ? 1 : 0 };
}

/** Suit les altérations dans une mesure (tonalité de Do) : renvoie "#", "n" ou null. */
export function accidentalTracker() {
  const state = new Map<string, number>();
  return (letter: string, octave: number, alter: number): string | null => {
    const k = `${letter}${octave}`;
    const current = state.get(k) ?? 0;
    if (current === alter) return null;
    state.set(k, alter);
    return alter === 1 ? "#" : "n";
  };
}
