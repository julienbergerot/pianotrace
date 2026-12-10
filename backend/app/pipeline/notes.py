"""Étape « notes » : segmentation des appuis de touche en notes.

Une touche est « enfoncée » sur une image quand sa couleur est saturée et assez lumineuse
(les touches au repos sont blanches ou noires, donc peu saturées). Chaque plage continue
d'images enfoncées = une note. Les vidéos laissent un petit relâchement (≥ 3 images)
entre deux notes répétées, ce qui suffit à les séparer.

Produit : notes_raw.json  [{midi, start, end, hue, bgr}]  (temps vidéo, en secondes)
"""

from __future__ import annotations

import json

import cv2
import numpy as np

from .base import Step, StepContext

SAT_MIN = 60  # au repos : < 40 ; enfoncée : > 80
VAL_MIN = 80  # écarte les fondus au noir
MIN_FRAMES = 2


def segment(keys_bgr: np.ndarray, midi: np.ndarray, t: np.ndarray) -> list[dict]:
    N, K, _ = keys_bgr.shape
    hsv = cv2.cvtColor(keys_bgr.reshape(-1, 1, 3), cv2.COLOR_BGR2HSV).reshape(N, K, 3).astype(int)
    pressed = (hsv[..., 1] > SAT_MIN) & (hsv[..., 2] > VAL_MIN)
    dt = float(np.median(np.diff(t))) if N > 1 else 1 / 30
    notes = []
    for k in range(K):
        x = np.diff(np.concatenate([[0], pressed[:, k].astype(np.int8), [0]]))
        starts, ends = np.where(x == 1)[0], np.where(x == -1)[0]
        for a, b in zip(starts, ends):
            if b - a < MIN_FRAMES:
                continue
            # coupe si la couleur change en cours de route (même touche, autre main)
            hues = hsv[a:b, k, 0]
            cuts = [a] + [a + i for i in range(1, b - a) if _hue_dist(hues[i], hues[i - 1]) > 25] + [b]
            for c0, c1 in zip(cuts[:-1], cuts[1:]):
                if c1 - c0 < MIN_FRAMES:
                    continue
                notes.append(
                    {
                        "midi": int(midi[k]),
                        "start": round(float(t[c0]), 4),
                        "end": round(float(t[c1 - 1]) + dt, 4),
                        "hue": int(np.median(hsv[c0:c1, k, 0])),
                        "bgr": [int(v) for v in np.median(keys_bgr[c0:c1, k], axis=0)],
                    }
                )
    notes.sort(key=lambda n: (n["start"], n["midi"]))
    return notes


def _hue_dist(a: int, b: int) -> int:
    d = abs(int(a) - int(b)) % 180
    return min(d, 180 - d)


class NotesStep(Step):
    id = "notes"
    label = "Détection des notes"
    description = "Segmentation des appuis de chaque touche en notes (début, fin, couleur)."
    outputs = ("notes_raw.json",)

    def run(self, ctx: StepContext) -> None:
        d = np.load(ctx.workdir / "scan.npz")
        ctx.report(0.3, "Segmentation des appuis…")
        notes = segment(d["keys"], d["midi"], d["t"])
        if not notes:
            raise RuntimeError("Aucune note détectée (touches jamais colorées ?).")
        (ctx.workdir / "notes_raw.json").write_text(json.dumps(notes), encoding="utf-8")
        ctx.report(1.0, f"{len(notes)} notes détectées")
