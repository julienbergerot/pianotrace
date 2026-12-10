/* Modèle de partition + moteur de rendu "notes qui tombent" (canvas 2D).
   Partagé entre le hero de l'accueil et le lecteur. */

export type Hand = "left" | "right";

export interface ScoreNote {
  id: number;
  midi: number;
  start: number; // secondes
  end: number; // secondes
  velocity: number; // 0..1
  hand: Hand;
  /** Notation (optionnel) : position et durée écrites, en noires. */
  beat?: number;
  beats?: number;
}

export interface Measure {
  number: number;
  start: number;
  end: number;
  startBeat?: number;
  endBeat?: number;
}

export interface Score {
  version: number;
  title: string;
  composer?: string;
  bpm?: number;
  timeSignature?: [number, number];
  keySignature?: string;
  duration: number;
  measures: Measure[];
  notes: ScoreNote[];
}

// --- Notes & clavier -------------------------------------------------------

const NAMES_SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const NAMES_FR = ["Do", "Do♯", "Ré", "Ré♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const BLACK = new Set([1, 3, 6, 8, 10]);

export const isBlack = (midi: number) => BLACK.has(((midi % 12) + 12) % 12);
export const noteName = (midi: number, fr = false) =>
  (fr ? NAMES_FR : NAMES_SHARP)[((midi % 12) + 12) % 12] + (fr ? "" : String(Math.floor(midi / 12) - 1));

export const PIANO_LOW = 21; // A0
export const PIANO_HIGH = 108; // C8

export interface KeyGeom {
  midi: number;
  x: number;
  w: number;
  black: boolean;
}

export interface KeyLayout {
  lo: number;
  hi: number;
  width: number;
  whiteWidth: number;
  keys: Map<number, KeyGeom>;
}

/** Calcule la géométrie des touches pour la plage [lo, hi], étendue aux touches blanches. */
export function computeLayout(lo: number, hi: number, width: number): KeyLayout {
  while (isBlack(lo) && lo > PIANO_LOW) lo--;
  while (isBlack(hi) && hi < PIANO_HIGH) hi++;
  let whites = 0;
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites++;
  const ww = width / whites;
  const bw = ww * 0.62;
  const keys = new Map<number, KeyGeom>();
  let wi = 0;
  for (let m = lo; m <= hi; m++) {
    if (isBlack(m)) {
      // décalage légèrement asymétrique comme sur un vrai clavier
      const pc = m % 12;
      const nudge = pc === 1 || pc === 6 ? -0.08 : pc === 3 || pc === 10 ? 0.08 : 0;
      keys.set(m, { midi: m, x: wi * ww - bw / 2 + nudge * bw, w: bw, black: true });
    } else {
      keys.set(m, { midi: m, x: wi * ww, w: ww, black: false });
      wi++;
    }
  }
  return { lo, hi, width, whiteWidth: ww, keys };
}

/** Plage de touches adaptée au morceau (au moins ~3 octaves, centrée). */
export function fitRange(notes: ScoreNote[], minSpan = 36): [number, number] {
  if (!notes.length) return [48, 84];
  let lo = Math.min(...notes.map((n) => n.midi)) - 2;
  let hi = Math.max(...notes.map((n) => n.midi)) + 2;
  while (hi - lo < minSpan) {
    lo--;
    hi++;
  }
  return [Math.max(PIANO_LOW, lo), Math.min(PIANO_HIGH, hi)];
}

// --- Index temporel ---------------------------------------------------------

export interface PreparedScore {
  score: Score;
  notes: ScoreNote[]; // triées par start
  maxDuration: number;
}

export function prepareScore(score: Score): PreparedScore {
  const notes = [...score.notes].sort((a, b) => a.start - b.start);
  const maxDuration = notes.reduce((m, n) => Math.max(m, n.end - n.start), 0);
  return { score, notes, maxDuration };
}

/** Premier index i tel que notes[i].start >= t (recherche dichotomique). */
export function lowerBound(notes: ScoreNote[], t: number): number {
  let lo = 0,
    hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].start < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function activeNotes(p: PreparedScore, t: number): ScoreNote[] {
  const out: ScoreNote[] = [];
  const from = lowerBound(p.notes, t - p.maxDuration);
  for (let i = from; i < p.notes.length && p.notes[i].start <= t; i++) {
    const n = p.notes[i];
    if (n.end > t) out.push(n);
  }
  return out;
}

// --- Rendu ------------------------------------------------------------------

export const COLORS = {
  bg: "#100e0c",
  lane: "rgba(255,240,220,0.025)",
  laneLine: "rgba(255,240,220,0.06)",
  measure: "rgba(255,240,220,0.10)",
  measureText: "rgba(255,240,220,0.35)",
  right: "#e9b55a",
  rightDeep: "#b9832e",
  left: "#56c3c4",
  leftDeep: "#2e8f92",
  felt: "#8e2a25",
  ivory: "#f3eee2",
  ivoryShade: "#d9d2c3",
  ebony: "#16130f",
};

export interface RenderOptions {
  width: number; // px CSS
  height: number; // px CSS
  time: number; // temps courant (s)
  window: number; // secondes visibles au-dessus du clavier
  layout: KeyLayout;
  keyboardHeight: number;
  measures?: Measure[];
  showNames?: boolean;
  hands?: { left: boolean; right: boolean };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderRoll(ctx: CanvasRenderingContext2D, p: PreparedScore, o: RenderOptions) {
  const { width: W, height: H, time: t, layout, keyboardHeight: KH } = o;
  const hands = o.hands ?? { left: true, right: true };
  const R = H - KH; // hauteur de la zone de chute
  const pps = R / o.window; // pixels par seconde

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, R);

  // Couloirs : touches noires plus sombres, ligne à chaque Do / Fa
  for (const k of layout.keys.values()) {
    if (k.black) {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(k.x, 0, k.w, R);
    } else if (k.midi % 12 === 0 || k.midi % 12 === 5) {
      ctx.fillStyle = k.midi % 12 === 0 ? COLORS.laneLine : COLORS.lane;
      ctx.fillRect(Math.round(k.x), 0, 1, R);
    }
  }

  // Barres de mesure
  if (o.measures) {
    ctx.font = `500 10px ${FONTS.mono}`;
    ctx.textBaseline = "bottom";
    for (const m of o.measures) {
      const y = R - (m.start - t) * pps;
      if (y < -2 || y > R + 2) continue;
      ctx.fillStyle = COLORS.measure;
      ctx.fillRect(0, Math.round(y), W, 1);
      ctx.fillStyle = COLORS.measureText;
      ctx.fillText(String(m.number), 6, y - 3);
    }
  }

  // Notes
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, R);
  ctx.clip();
  const tEnd = t + o.window;
  const from = lowerBound(p.notes, t - p.maxDuration);
  const active = new Map<number, ScoreNote>();
  for (let i = from; i < p.notes.length; i++) {
    const n = p.notes[i];
    if (n.start > tEnd) break;
    if (n.end < t) continue;
    if (!hands[n.hand]) continue;
    const k = layout.keys.get(n.midi);
    if (!k) continue;
    const isActive = n.start <= t && n.end > t;
    if (isActive) active.set(n.midi, n);

    const yBottom = R - (n.start - t) * pps;
    const yTop = R - (n.end - t) * pps;
    const pad = k.black ? 1 : Math.max(1.5, k.w * 0.08);
    const x = k.x + pad;
    const w = k.w - pad * 2;
    const h = Math.max(4, yBottom - yTop);
    const base = n.hand === "right" ? COLORS.right : COLORS.left;
    const deep = n.hand === "right" ? COLORS.rightDeep : COLORS.leftDeep;

    if (isActive) {
      ctx.shadowColor = base;
      ctx.shadowBlur = 18;
    }
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, k.black ? deep : base);
    g.addColorStop(1, deep);
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.55 + 0.45 * n.velocity;
    roundRect(ctx, x, yTop, w, h, Math.min(5, w * 0.3));
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    // liseré supérieur
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.fillRect(x + 2, yTop + 1, Math.max(0, w - 4), 1);

    if (o.showNames && w >= 14 && h >= 16) {
      ctx.fillStyle = "rgba(20,14,8,0.75)";
      ctx.font = `600 ${Math.min(11, w * 0.45)}px ${FONTS.sans}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(noteName(n.midi).replace(/\d+$/, ""), x + w / 2, yBottom - 3);
      ctx.textAlign = "left";
    }
  }
  ctx.restore();

  // Ligne d'impact : feutre rouge
  const feltH = Math.max(3, KH * 0.05);
  const fg = ctx.createLinearGradient(0, R - feltH, 0, R);
  fg.addColorStop(0, "#5c1714");
  fg.addColorStop(1, COLORS.felt);
  ctx.fillStyle = fg;
  ctx.fillRect(0, R - feltH, W, feltH);

  // Clavier — touches blanches
  const kbTop = R;
  for (const k of layout.keys.values()) {
    if (k.black) continue;
    const a = active.get(k.midi);
    const g = ctx.createLinearGradient(0, kbTop, 0, H);
    if (a) {
      const c = a.hand === "right" ? COLORS.right : COLORS.left;
      g.addColorStop(0, c);
      g.addColorStop(1, a.hand === "right" ? COLORS.rightDeep : COLORS.leftDeep);
    } else {
      g.addColorStop(0, COLORS.ivoryShade);
      g.addColorStop(0.12, COLORS.ivory);
      g.addColorStop(1, "#e7e0d0");
    }
    ctx.fillStyle = g;
    roundRect(ctx, k.x + 0.5, kbTop, k.w - 1, KH - 1, Math.min(4, k.w * 0.18));
    ctx.fill();
    if (o.showNames && k.midi % 12 === 0 && k.w > 12) {
      ctx.fillStyle = a ? "rgba(20,14,8,0.8)" : "rgba(40,30,20,0.45)";
      ctx.font = `500 ${Math.min(10, k.w * 0.42)}px ${FONTS.mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(noteName(k.midi), k.x + k.w / 2, H - 5);
      ctx.textAlign = "left";
    }
  }
  // Touches noires
  const bh = KH * 0.62;
  for (const k of layout.keys.values()) {
    if (!k.black) continue;
    const a = active.get(k.midi);
    const g = ctx.createLinearGradient(0, kbTop, 0, kbTop + bh);
    if (a) {
      g.addColorStop(0, a.hand === "right" ? COLORS.rightDeep : COLORS.leftDeep);
      g.addColorStop(1, a.hand === "right" ? COLORS.right : COLORS.left);
    } else {
      g.addColorStop(0, "#0b0907");
      g.addColorStop(0.85, "#2a241d");
      g.addColorStop(1, "#3a3229");
    }
    ctx.fillStyle = g;
    roundRect(ctx, k.x, kbTop - 1, k.w, bh, Math.min(3, k.w * 0.2));
    ctx.fill();
  }
  // ombre portée sous le feutre
  const sg = ctx.createLinearGradient(0, kbTop, 0, kbTop + 10);
  sg.addColorStop(0, "rgba(0,0,0,0.35)");
  sg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sg;
  ctx.fillRect(0, kbTop, W, 10);
}

// Le canvas ne comprend pas les variables CSS : on résout les polices next/font une fois.
const FONTS = { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace", ready: false };
function resolveFonts() {
  if (FONTS.ready || typeof document === "undefined") return;
  const cs = getComputedStyle(document.documentElement);
  const sans = cs.getPropertyValue("--font-geist-sans").trim();
  const mono = cs.getPropertyValue("--font-geist-mono").trim();
  if (sans) FONTS.sans = `${sans}, system-ui, sans-serif`;
  if (mono) FONTS.mono = `${mono}, ui-monospace, monospace`;
  FONTS.ready = true;
}

/** Prépare un canvas HiDPI et renvoie son contexte (taille en px CSS). */
export function setupCanvas(canvas: HTMLCanvasElement, width: number, height: number) {
  resolveFonts();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
