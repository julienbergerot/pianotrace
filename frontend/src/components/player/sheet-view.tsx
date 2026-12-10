"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Accidental,
  Beam,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTie,
  Tuplet,
  Voice,
} from "vexflow";

import { accidentalTracker, buildNotation, hasNotation, timeOfBeat, vexKey, type NEvent } from "@/lib/notation";
import { activeNotes, type PreparedScore } from "@/lib/score";

const ROW_H = 230; // hauteur d'un système (portée sol + fa)
const STAFF_GAP = 95; // écart entre les deux portées
const TOP = 30;
const PAD_X = 16;

interface Anchor {
  t: number;
  x: number;
}
interface Box {
  index: number;
  x: number;
  y: number;
  w: number;
  start: number;
  end: number;
  anchors: Anchor[];
}

export function SheetView({
  prepared,
  timeRef,
  onSeek,
}: {
  prepared: PreparedScore;
  timeRef: React.RefObject<number>;
  onSeek: (t: number) => void;
}) {
  const score = prepared.score;
  const ok = useMemo(() => hasNotation(score), [score]);
  const notation = useMemo(() => (ok ? buildNotation(score) : []), [ok, score]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const boxes = useRef<Box[]>([]);
  const noteEls = useRef(new Map<number, Element[]>());
  const [width, setWidth] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // largeur disponible
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // rendu VexFlow (à chaque changement de largeur)
  useEffect(() => {
    const host = paperRef.current;
    if (!host || !ok || width < 200) return;
    host.innerHTML = "";
    boxes.current = [];
    noteEls.current = new Map();
    let message: string | null = null;
    try {
      renderSheet(host, notation, score.timeSignature ?? [4, 4], width, boxes.current, noteEls.current);
    } catch (e) {
      console.error(e);
      message = e instanceof Error ? e.message : String(e);
    }
    // le rendu VexFlow est un système externe (DOM) : on reflète son résultat dans l'état
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(message);
  }, [notation, ok, score.timeSignature, width]);

  // curseur, mesure courante, notes actives, défilement automatique
  useEffect(() => {
    let raf = 0;
    let lastRowY = -1;
    let lit: Element[] = [];
    const frame = () => {
      const t = timeRef.current ?? 0;
      const bs = boxes.current;
      if (bs.length) {
        let i = bs.findIndex((b) => t < b.end);
        if (i < 0) i = bs.length - 1;
        const b = bs[i];
        const hl = highlightRef.current,
          cur = cursorRef.current;
        if (hl) {
          hl.style.transform = `translate(${b.x}px, ${b.y}px)`;
          hl.style.width = `${b.w}px`;
          hl.style.opacity = "1";
        }
        if (cur) {
          cur.style.transform = `translate(${interp(b.anchors, t)}px, ${b.y}px)`;
          cur.style.opacity = "1";
        }
        // auto-scroll quand on change de ligne
        const sc = scrollRef.current;
        if (sc && b.y !== lastRowY) {
          lastRowY = b.y;
          const top = b.y - 20;
          if (top < sc.scrollTop || top + ROW_H > sc.scrollTop + sc.clientHeight) {
            sc.scrollTo({ top, behavior: "smooth" });
          }
        }
      }
      // notes qui sonnent
      const on = activeNotes(prepared, t);
      lit.forEach((el) => el.classList.remove("pt-on-left", "pt-on-right"));
      lit = [];
      for (const n of on) {
        for (const el of noteEls.current.get(n.id) ?? []) {
          el.classList.add(n.hand === "right" ? "pt-on-right" : "pt-on-left");
          lit.push(el);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [prepared, timeRef]);

  const onClick = (e: React.MouseEvent) => {
    const r = paperRef.current!.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    const b = boxes.current.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + ROW_H);
    if (b) onSeek(invInterp(b.anchors, x));
  };

  if (!ok) {
    return (
      <div className="flex h-full items-center justify-center rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        Cette partition n&apos;a pas encore de rythme quantifié (champs <code className="mx-1 font-mono">beat</code>/
        <code className="mx-1 font-mono">beats</code>) — la vue partition sera disponible après l&apos;étape « Tempo &amp; rythme ».
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="sheet-paper h-full overflow-y-auto rounded-xl border border-black/10">
      <div className="relative cursor-pointer" onClick={onClick}>
        <div
          ref={highlightRef}
          className="pointer-events-none absolute top-0 left-0 rounded-md bg-[#e9b55a]/18 opacity-0 transition-[transform,width] duration-150"
          style={{ height: ROW_H - 10 }}
        />
        <div
          ref={cursorRef}
          className="pointer-events-none absolute top-0 left-0 w-0.5 rounded-full bg-[#8e2a25] opacity-0 shadow-[0_0_8px_#8e2a2580]"
          style={{ height: ROW_H - 10 }}
        />
        <div ref={paperRef} className="relative" />
      </div>
      {error && <p className="p-4 font-mono text-xs text-red-700">Erreur de rendu : {error}</p>}
    </div>
  );
}

function interp(a: Anchor[], t: number): number {
  if (!a.length) return 0;
  if (t <= a[0].t) return a[0].x;
  for (let i = 1; i < a.length; i++) {
    if (t <= a[i].t) {
      const p = (t - a[i - 1].t) / Math.max(1e-6, a[i].t - a[i - 1].t);
      return a[i - 1].x + p * (a[i].x - a[i - 1].x);
    }
  }
  return a[a.length - 1].x;
}

function invInterp(a: Anchor[], x: number): number {
  if (!a.length) return 0;
  if (x <= a[0].x) return a[0].t;
  for (let i = 1; i < a.length; i++) {
    if (x <= a[i].x) {
      const p = (x - a[i - 1].x) / Math.max(1e-6, a[i].x - a[i - 1].x);
      return a[i - 1].t + p * (a[i].t - a[i - 1].t);
    }
  }
  return a[a.length - 1].t;
}

// --- Rendu VexFlow ------------------------------------------------------------

function renderSheet(
  host: HTMLDivElement,
  notation: ReturnType<typeof buildNotation>,
  timeSig: [number, number],
  width: number,
  boxes: Box[],
  noteEls: Map<number, Element[]>,
) {
  const avail = width - PAD_X * 2;
  const sig = `${timeSig[0]}/${timeSig[1]}`;

  // 1. largeur minimale de chaque mesure, puis découpage en lignes
  const base = notation.map((m) => Math.max(90, 40 + 26 * Math.max(m.treble.length, m.bass.length)));
  const rows: number[][] = [];
  let row: number[] = [];
  let used = 0;
  notation.forEach((_, i) => {
    const extra = (row.length === 0 ? 55 : 0) + (i === 0 ? 30 : 0);
    if (row.length && used + base[i] + extra > avail) {
      rows.push(row);
      row = [];
      used = 0;
    }
    used += base[i] + (row.length === 0 ? 55 : 0) + (i === 0 ? 30 : 0);
    row.push(i);
  });
  if (row.length) rows.push(row);

  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(width, TOP + rows.length * ROW_H + 20);
  const ctx = renderer.getContext();

  const elsToCollect: { note: StaveNote; ids: number[] }[] = [];
  let uid = 0;

  rows.forEach((idxs, r) => {
    const y = TOP + r * ROW_H;
    const widths = idxs.map((i, k) => base[i] + (k === 0 ? 55 : 0) + (i === 0 ? 30 : 0));
    const total = widths.reduce((a, b) => a + b, 0);
    const isLast = r === rows.length - 1;
    const scale = isLast && total < avail * 0.7 ? 1 : avail / total;
    let x = PAD_X;

    idxs.forEach((i, k) => {
      const m = notation[i];
      const w = widths[k] * scale;
      const ts = new Stave(x, y, w);
      const bs = new Stave(x, y + STAFF_GAP, w);
      if (k === 0) {
        ts.addClef("treble");
        bs.addClef("bass");
        ts.setMeasure(m.measure.number);
      }
      if (i === 0) {
        ts.addTimeSignature(sig);
        bs.addTimeSignature(sig);
      }
      const startX = Math.max(ts.getNoteStartX(), bs.getNoteStartX());
      ts.setNoteStartX(startX);
      bs.setNoteStartX(startX);
      ts.setContext(ctx).draw();
      bs.setContext(ctx).draw();

      if (k === 0) {
        new StaveConnector(ts, bs).setType("brace").setContext(ctx).draw();
        new StaveConnector(ts, bs).setType("singleLeft").setContext(ctx).draw();
      }
      new StaveConnector(ts, bs).setType(isLast && k === idxs.length - 1 ? "boldDoubleRight" : "singleRight").setContext(ctx).draw();

      const build = (events: NEvent[], clef: "treble" | "bass") => {
        const acc = accidentalTracker();
        return events.map((ev) => {
          const rest = ev.midis.length === 0;
          const keys = rest ? [clef === "treble" ? "b/4" : "d/3"] : ev.midis.map((mi) => vexKey(mi).key);
          const note = new StaveNote({ clef, keys, duration: rest ? `${ev.dur}r` : ev.dur, auto_stem: true });
          if (ev.dur.endsWith("d")) Dot.buildAndAttach([note], { all: true });
          if (!rest) {
            ev.midis.forEach((mi, j) => {
              const { letter, octave, alter } = vexKey(mi);
              const a = acc(letter, octave, alter);
              if (a) note.addModifier(new Accidental(a), j);
            });
            note.setAttribute("id", `pt${uid++}`);
            elsToCollect.push({ note, ids: ev.noteIds });
          }
          return note;
        });
      };
      const tNotes = build(m.treble, "treble");
      const bNotes = build(m.bass, "bass");

      const groups = Beam.getDefaultBeamGroups(sig);
      const tuplets: Tuplet[] = [];
      const beams: Beam[] = [];
      // découpe en passages binaires / groupes de triolets (un groupe = un temps)
      const group = (events: NEvent[], notes: StaveNote[]) => {
        let i = 0;
        while (i < events.length) {
          const tp = events[i].tuplet;
          let j = i + 1;
          while (j < events.length && events[j].tuplet?.beat === tp?.beat && !!events[j].tuplet === !!tp) j++;
          const run = notes.slice(i, j);
          if (tp) {
            tuplets.push(
              new Tuplet(run, {
                num_notes: tp.unit === 3 ? 3 : 6,
                notes_occupied: tp.unit === 3 ? 2 : 4,
                bracketed: run.some((_, q) => events[i + q].midis.length === 0 || !/^(8|16)$/.test(events[i + q].dur)),
              }),
            );
            const beamable = events.slice(i, j).every((e) => e.midis.length > 0 && /^(8|16)$/.test(e.dur));
            if (beamable && run.length > 1) beams.push(new Beam(run));
          } else {
            beams.push(...Beam.generateBeams(run, { groups }));
          }
          i = j;
        }
      };
      group(m.treble, tNotes);
      group(m.bass, bNotes);
      // les voix après les triolets (qui changent la durée interne des notes)
      const num = Math.max(1, Math.round(((m.measure.endBeat! - m.measure.startBeat!) * timeSig[1]) / 4));
      const tv = new Voice({ num_beats: num, beat_value: timeSig[1] }).setMode(Voice.Mode.SOFT).addTickables(tNotes);
      const bv = new Voice({ num_beats: num, beat_value: timeSig[1] }).setMode(Voice.Mode.SOFT).addTickables(bNotes);
      new Formatter().joinVoices([tv]).joinVoices([bv]).format([tv, bv], Math.max(20, ts.getNoteEndX() - startX - 12));
      tv.draw(ctx, ts);
      bv.draw(ctx, bs);
      beams.forEach((b) => b.setContext(ctx).draw());
      tuplets.forEach((tp) => tp.setContext(ctx).draw());

      const tie = (events: NEvent[], notes: StaveNote[]) =>
        events.forEach((ev, j) => {
          if (ev.tieToNext && notes[j + 1]) {
            const idx = ev.midis.map((_, q) => q);
            new StaveTie({ first_note: notes[j], last_note: notes[j + 1], first_indices: idx, last_indices: idx })
              .setContext(ctx)
              .draw();
          }
        });
      tie(m.treble, tNotes);
      tie(m.bass, bNotes);

      // ancres temps -> x pour le curseur
      const anchors: Anchor[] = [];
      const addAnchors = (events: NEvent[], notes: StaveNote[]) =>
        events.forEach((ev, j) => anchors.push({ t: timeOfBeat(m.measure, ev.beat), x: notes[j].getAbsoluteX() + 4 }));
      addAnchors(m.treble, tNotes);
      addAnchors(m.bass, bNotes);
      anchors.sort((a, b) => a.t - b.t || a.x - b.x);
      const dedup: Anchor[] = [];
      for (const a of anchors) if (!dedup.length || a.t - dedup[dedup.length - 1].t > 1e-4) dedup.push(a);
      dedup.push({ t: m.measure.end, x: ts.getNoteEndX() });

      boxes.push({ index: i, x, y: y + 10, w, start: m.measure.start, end: m.measure.end, anchors: dedup });
      x += w;
    });
  });

  // éléments SVG de chaque note (pour les colorer pendant la lecture)
  for (const { note, ids } of elsToCollect) {
    const el = host.querySelector(`#vf-${note.getAttribute("id")}`);
    if (!el) continue;
    for (const id of ids) noteEls.set(id, [...(noteEls.get(id) ?? []), el]);
  }
}
