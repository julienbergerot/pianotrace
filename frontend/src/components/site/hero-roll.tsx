"use client";

import { useEffect, useRef, useState } from "react";

import { api, DEMO_SONG_ID } from "@/lib/api";
import {
  computeLayout,
  fitRange,
  prepareScore,
  renderRoll,
  setupCanvas,
  type PreparedScore,
  type Score,
} from "@/lib/score";

const EMPTY: Score = { version: 1, title: "", duration: 1, measures: [], notes: [] };

/** Aperçu animé du hero : rejoue en boucle (sans son) la partition de démo stockée par le backend. */
export function HeroRoll() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState<Score | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    api
      .score(DEMO_SONG_ID)
      .then(setScore)
      .catch(() => setOffline(true));
  }, []);

  useEffect(() => {
    const s = score ?? EMPTY;
    const prepared: PreparedScore = prepareScore(s);
    const range = fitRange(s.notes, 30);
    let raf = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();

    const frame = (now: number) => {
      const wrap = wrapRef.current;
      const canvas = canvasRef.current;
      if (wrap && canvas) {
        const { width, height } = wrap.getBoundingClientRect();
        const ctx = setupCanvas(canvas, width, height);
        const layout = computeLayout(range[0], range[1], width);
        const loop = s.duration + 2; // petite respiration avant de reboucler
        const t = reduce ? 6 : (((now - t0) / 1000 + 3) % loop) - 1;
        renderRoll(ctx, prepared, {
          width,
          height,
          time: t,
          window: 3.2,
          layout,
          keyboardHeight: Math.min(height * 0.26, layout.whiteWidth * 5),
          measures: s.measures,
          showNames: true,
        });
      }
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [score]);

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {offline && (
        <div className="absolute inset-x-0 top-1/3 text-center font-mono text-xs text-ivory/50">
          la démo s&apos;affichera ici dès que le serveur répondra
        </div>
      )}
    </div>
  );
}
