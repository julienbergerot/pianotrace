"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pause,
  Play,
  RotateCcw,
  Rewind,
  FastForward,
  Volume2,
  VolumeX,
  Type,
  Keyboard as KeyboardIcon,
  Piano,
  Rows2,
  FileMusic,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { cn, formatTime } from "@/lib/utils";
import {
  COLORS,
  computeLayout,
  lowerBound,
  PIANO_HIGH,
  PIANO_LOW,
  prepareScore,
  renderRoll,
  setupCanvas,
  type KeyLayout,
  type Score,
} from "@/lib/score";
import { PianoSynth } from "@/lib/synth";
import { hasNotation } from "@/lib/notation";
import { SheetView } from "./sheet-view";

type Hands = { left: boolean; right: boolean };
type View = "piano" | "double" | "sheet";

const RANGE: [number, number] = [PIANO_LOW, PIANO_HIGH]; // clavier complet, 88 touches

export function Player({ score }: { score: Score }) {
  const prepared = useMemo(() => prepareScore(score), [score]);
  const range = RANGE;
  const sheetAvailable = useMemo(() => hasNotation(score), [score]);
  const [view, setView] = useState<View>(sheetAvailable ? "double" : "piano");
  const duration = score.duration;

  // --- état UI (React) + miroir dans des refs pour la boucle d'animation ---
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [windowSec, setWindowSec] = useState(4);
  const [hands, setHands] = useState<Hands>({ left: true, right: true });
  const [showNames, setShowNames] = useState(true);
  const [sound, setSound] = useState(true);
  const [displayTime, setDisplayTime] = useState(0);

  const timeRef = useRef(0);
  const prevRef = useRef(0);
  const playingRef = useRef(false);
  const opts = useRef({ speed, windowSec, hands, showNames, sound });
  useEffect(() => {
    opts.current = { speed, windowSec, hands, showNames, sound };
  }, [speed, windowSec, hands, showNames, sound]);

  const synth = useMemo(() => (typeof window === "undefined" ? null : new PianoSynth()), []);

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLCanvasElement>(null);
  const mapWrapRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const sizes = useRef({ sw: 0, sh: 0, mw: 0, mh: 0 });
  const layoutRef = useRef<KeyLayout | null>(null);
  const mapCache = useRef<HTMLCanvasElement | null>(null);

  // --- navigation ---
  const seek = useCallback(
    (t: number) => {
      const clamped = Math.max(0, Math.min(duration, t));
      timeRef.current = clamped;
      prevRef.current = clamped;
      synth?.stopAll();
      setDisplayTime(clamped);
    },
    [duration, synth],
  );

  const togglePlay = useCallback(async () => {
    if (playingRef.current) {
      playingRef.current = false;
      setPlaying(false);
      synth?.stopAll();
      return;
    }
    await synth?.resume();
    if (timeRef.current >= duration - 0.01) seek(0);
    prevRef.current = timeRef.current;
    playingRef.current = true;
    setPlaying(true);
  }, [duration, seek, synth]);

  const measureAt = useCallback(
    (t: number) => {
      const ms = score.measures;
      let lo = 0,
        hi = ms.length - 1,
        ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (ms[mid].start <= t + 1e-6) {
          ans = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      return ans;
    },
    [score.measures],
  );

  const stepMeasure = useCallback(
    (dir: 1 | -1) => {
      const ms = score.measures;
      if (!ms.length) return seek(timeRef.current + dir * 2);
      const i = measureAt(timeRef.current);
      const atStart = Math.abs(ms[i].start - timeRef.current) < 0.05;
      const target = dir === 1 ? ms[Math.min(ms.length - 1, i + 1)] : ms[Math.max(0, atStart ? i - 1 : i)];
      seek(target.start);
    },
    [measureAt, score.measures, seek],
  );

  // --- tailles (ResizeObserver) ---
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const s = stageWrapRef.current?.getBoundingClientRect();
      const m = mapWrapRef.current?.getBoundingClientRect();
      if (s) {
        sizes.current.sw = s.width;
        sizes.current.sh = s.height;
        layoutRef.current = computeLayout(range[0], range[1], s.width);
      }
      if (m) {
        sizes.current.mw = m.width;
        sizes.current.mh = m.height;
        mapCache.current = null;
      }
    });
    if (stageWrapRef.current) ro.observe(stageWrapRef.current);
    if (mapWrapRef.current) ro.observe(mapWrapRef.current);
    return () => ro.disconnect();
  }, [range]);

  // --- minimap statique (rendue une fois par taille) ---
  const buildMapCache = useCallback(() => {
    const { mw, mh } = sizes.current;
    if (!mw || !mh) return null;
    const c = document.createElement("canvas");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(mw * dpr);
    c.height = Math.round(mh * dpr);
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const [lo, hi] = range;
    const padY = 8;
    const yOf = (midi: number) => padY + (1 - (midi - lo) / (hi - lo)) * (mh - padY * 2);
    const noteH = Math.max(1.5, (mh - padY * 2) / (hi - lo));
    // mesures
    score.measures.forEach((m, i) => {
      const x = (m.start / duration) * mw;
      ctx.fillStyle = i % 4 === 0 ? "rgba(255,240,220,0.10)" : "rgba(255,240,220,0.04)";
      ctx.fillRect(Math.round(x), 0, 1, mh);
    });
    for (const n of score.notes) {
      const x = (n.start / duration) * mw;
      const w = Math.max(1.5, ((n.end - n.start) / duration) * mw);
      ctx.fillStyle = n.hand === "right" ? COLORS.right : COLORS.left;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, yOf(n.midi) - noteH / 2, w, noteH);
    }
    ctx.globalAlpha = 1;
    return c;
  }, [duration, range, score]);

  // --- boucle d'animation ---
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const o = opts.current;

      if (playingRef.current) {
        const t0 = timeRef.current;
        const t1 = Math.min(duration, t0 + dt * o.speed);
        timeRef.current = t1;
        // déclenche les notes dont l'attaque tombe dans [prev, t1)
        if (o.sound && synth) {
          const notes = prepared.notes;
          for (let i = lowerBound(notes, prevRef.current); i < notes.length && notes[i].start < t1; i++) {
            const n = notes[i];
            if (!o.hands[n.hand]) continue;
            synth.play(n.midi, (n.end - n.start) / o.speed, n.velocity);
          }
        }
        prevRef.current = t1;
        if (t1 >= duration) {
          playingRef.current = false;
          setPlaying(false);
        }
      }
      const t = timeRef.current;
      if (now - lastUi > 80) {
        lastUi = now;
        setDisplayTime(t);
      }

      // scène principale
      const { sw, sh, mw, mh } = sizes.current;
      const stage = stageRef.current;
      const layout = layoutRef.current;
      if (stage && layout && sw && sh) {
        const ctx = setupCanvas(stage, sw, sh);
        const kh = Math.max(64, Math.min(sh * 0.24, layout.whiteWidth * 5.4));
        renderRoll(ctx, prepared, {
          width: sw,
          height: sh,
          time: t,
          window: o.windowSec,
          layout,
          keyboardHeight: kh,
          measures: score.measures,
          showNames: o.showNames,
          hands: o.hands,
        });
      }

      // minimap
      const map = mapRef.current;
      if (map && mw && mh) {
        if (!mapCache.current) mapCache.current = buildMapCache();
        const ctx = setupCanvas(map, mw, mh);
        ctx.clearRect(0, 0, mw, mh);
        if (mapCache.current) ctx.drawImage(mapCache.current, 0, 0, mw, mh);
        const x = (t / duration) * mw;
        const wx = (Math.min(o.windowSec, duration - t) / duration) * mw;
        ctx.fillStyle = "rgba(233,181,90,0.10)";
        ctx.fillRect(x, 0, wx, mh);
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(0, 0, x, mh);
        ctx.fillStyle = COLORS.right;
        ctx.fillRect(Math.round(x) - 1, 0, 2, mh);
        ctx.beginPath();
        ctx.moveTo(x - 5, 0);
        ctx.lineTo(x + 5, 0);
        ctx.lineTo(x, 6);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [buildMapCache, duration, prepared, score.measures, synth]);

  useEffect(() => {
    void synth?.load(); // échantillons de piano préchargés dès l'ouverture
    return () => synth?.stopAll();
  }, [synth]);
  useEffect(() => synth?.setVolume(sound ? 0.6 : 0), [sound, synth]);

  // --- interactions : minimap (clic/glisser = saut), scène (molette/glisser = défilement) ---
  const mapDrag = useRef(false);
  const seekFromMap = (clientX: number) => {
    const r = mapWrapRef.current!.getBoundingClientRect();
    seek(((clientX - r.left) / r.width) * duration);
  };

  const stageDrag = useRef<{ y: number; t: number } | null>(null);
  const pps = () => {
    const { sh } = sizes.current;
    const layout = layoutRef.current;
    const kh = layout ? Math.max(64, Math.min(sh * 0.24, layout.whiteWidth * 5.4)) : 80;
    return (sh - kh) / opts.current.windowSec;
  };

  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      seek(timeRef.current - e.deltaY / pps());
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [seek]);

  // --- raccourcis clavier ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, [role=slider]")) return;
      if (e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) stepMeasure(1);
        else seek(timeRef.current + 2);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) stepMeasure(-1);
        else seek(timeRef.current - 2);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSpeed((s) => Math.min(1.5, +(s + 0.05).toFixed(2)));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSpeed((s) => Math.max(0.25, +(s - 0.05).toFixed(2)));
      } else if (e.key === "Home") {
        seek(0);
      } else if (e.key.toLowerCase() === "n") {
        setShowNames((v) => !v);
      } else if (e.key.toLowerCase() === "v" && sheetAvailable) {
        setView((v) => (v === "piano" ? "double" : v === "double" ? "sheet" : "piano"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seek, sheetAvailable, stepMeasure, togglePlay]);

  const currentMeasure = score.measures.length ? score.measures[measureAt(displayTime)].number : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Minimap : toute la partition dans le temps */}
      <div className="rounded-xl border bg-card/60 p-2">
        <div className="mb-1.5 flex items-center justify-between px-1 font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
          <span>Vue d&apos;ensemble — clique ou glisse pour te déplacer</span>
          <span>
            {score.measures.length} mesures · {score.notes.length} notes
          </span>
        </div>
        <div
          ref={mapWrapRef}
          className="relative h-16 cursor-ew-resize overflow-hidden rounded-md bg-[#0d0b09] sm:h-20"
          onPointerDown={(e) => {
            mapDrag.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seekFromMap(e.clientX);
          }}
          onPointerMove={(e) => mapDrag.current && seekFromMap(e.clientX)}
          onPointerUp={() => (mapDrag.current = false)}
        >
          <canvas ref={mapRef} className="absolute inset-0 h-full w-full" />
        </div>
      </div>

      {/* Partition */}
      {view !== "piano" && (
        <div className={cn("min-h-0", view === "sheet" ? "flex-1" : "h-[42%] shrink-0")}>
          <SheetView prepared={prepared} timeRef={timeRef} onSeek={seek} />
        </div>
      )}

      {/* Scène : notes qui tombent + clavier */}
      <div
        ref={stageWrapRef}
        className={cn(
          "relative min-h-[260px] flex-1 cursor-grab overflow-hidden rounded-xl border bg-[#100e0c] active:cursor-grabbing",
          view === "sheet" && "hidden",
        )}
        onPointerDown={(e) => {
          stageDrag.current = { y: e.clientY, t: timeRef.current };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!stageDrag.current) return;
          const dy = e.clientY - stageDrag.current.y;
          seek(stageDrag.current.t + dy / pps());
        }}
        onPointerUp={() => (stageDrag.current = null)}
        onDoubleClick={() => void togglePlay()}
      >
        <canvas ref={stageRef} className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 font-mono text-xs text-ivory/80 backdrop-blur">
          {currentMeasure !== null && <span>mes. {currentMeasure}</span>}
          <span className="text-ivory/40">·</span>
          <span>{Math.round(speed * 100)} %</span>
        </div>
      </div>

      {/* Transport */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border bg-card/60 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon" onClick={() => seek(0)} title="Début (Origine)">
            <RotateCcw />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => stepMeasure(-1)} title="Mesure précédente (⇧←)">
            <Rewind />
          </Button>
          <Button
            size="icon-lg"
            className="rounded-full shadow-[0_0_30px_-6px] shadow-primary/60"
            onClick={() => void togglePlay()}
            title="Lecture / pause (Espace)"
          >
            {playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-px" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={() => stepMeasure(1)} title="Mesure suivante (⇧→)">
            <FastForward />
          </Button>
          <div className="ml-2 font-mono text-sm tabular-nums">
            {formatTime(displayTime)}
            <span className="text-muted-foreground"> / {formatTime(duration)}</span>
          </div>
        </div>

        <LabeledSlider
          label="Vitesse"
          value={`${Math.round(speed * 100)} %`}
          min={0.25}
          max={1.5}
          step={0.05}
          current={speed}
          onChange={setSpeed}
        />
        <LabeledSlider
          label="Zoom"
          value={`${windowSec.toFixed(1)} s`}
          min={1.5}
          max={10}
          step={0.5}
          current={windowSec}
          onChange={setWindowSec}
          invert
        />

        <ViewSwitch value={view} onChange={setView} sheetAvailable={sheetAvailable} />

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <HandToggle hand="left" active={hands.left} onClick={() => setHands((h) => ({ ...h, left: !h.left }))} />
          <HandToggle hand="right" active={hands.right} onClick={() => setHands((h) => ({ ...h, right: !h.right }))} />
          <Button
            variant={showNames ? "secondary" : "ghost"}
            size="icon"
            onClick={() => setShowNames((v) => !v)}
            title="Noms des notes (N)"
          >
            <Type />
          </Button>
          <Button variant={sound ? "secondary" : "ghost"} size="icon" onClick={() => setSound((v) => !v)} title="Son">
            {sound ? <Volume2 /> : <VolumeX />}
          </Button>
        </div>
      </div>

      <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <KeyboardIcon className="size-3.5" />
        Espace : lecture · ←/→ : ±2 s · ⇧←/⇧→ : mesure · ↑/↓ : vitesse · N : noms · V : vue · clic sur la partition pour s&apos;y placer · molette ou glisser sur la scène pour
        défiler. Masquer une main la rend aussi muette — pratique pour la jouer toi-même.
      </p>
    </div>
  );
}

function LabeledSlider(props: {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  current: number;
  onChange: (v: number) => void;
  invert?: boolean;
}) {
  const { min, max, current, invert } = props;
  const shown = invert ? max + min - current : current;
  return (
    <div className="flex min-w-44 flex-1 items-center gap-3 sm:max-w-60">
      <span className="w-14 text-xs font-medium text-muted-foreground">{props.label}</span>
      <Slider
        min={min}
        max={max}
        step={props.step}
        value={[shown]}
        onValueChange={([v]) => props.onChange(invert ? max + min - v : v)}
      />
      <span className="w-12 text-right font-mono text-xs tabular-nums">{props.value}</span>
    </div>
  );
}

const VIEWS: { id: View; label: string; icon: typeof Piano }[] = [
  { id: "piano", label: "Piano", icon: Piano },
  { id: "double", label: "Double", icon: Rows2 },
  { id: "sheet", label: "Partition", icon: FileMusic },
];

function ViewSwitch({
  value,
  onChange,
  sheetAvailable,
}: {
  value: View;
  onChange: (v: View) => void;
  sheetAvailable: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Vue" className="flex rounded-lg border bg-background/50 p-0.5">
      {VIEWS.map(({ id, label, icon: Icon }) => {
        const disabled = id !== "piano" && !sheetAvailable;
        return (
          <button
            key={id}
            role="radio"
            aria-checked={value === id}
            disabled={disabled}
            onClick={() => onChange(id)}
            title={disabled ? "Rythme pas encore quantifié pour ce morceau" : `Vue ${label.toLowerCase()} (V)`}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              value === id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function HandToggle({ hand, active, onClick }: { hand: "left" | "right"; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={hand === "left" ? "Main gauche" : "Main droite"}
      className={cn(
        "flex h-9 items-center gap-2 rounded-md border px-3 text-xs font-medium transition-colors",
        active ? "border-white/10 bg-secondary" : "border-dashed text-muted-foreground opacity-60",
      )}
    >
      <span
        className={cn("size-2.5 rounded-full", hand === "left" ? "bg-hand-left" : "bg-hand-right", !active && "opacity-40")}
      />
      {hand === "left" ? "Main G." : "Main D."}
    </button>
  );
}
