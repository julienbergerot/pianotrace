"""Étape « hands » : attribution main gauche / main droite.

Les vidéos colorent chaque main différemment. On regroupe les teintes des notes en
2 familles (k-means 1D sur le cercle des teintes) ; la famille la plus grave en moyenne
est la main gauche. Si une seule couleur est utilisée, repli sur le registre (< Do4 = gauche).

Produit : notes_hands.json  (notes_raw + "hand")
"""

from __future__ import annotations

import json

import numpy as np

from .base import Step, StepContext


def _circ_mean(h: np.ndarray) -> float:
    a = h / 180 * 2 * np.pi
    return float(np.angle(np.mean(np.exp(1j * a))) % (2 * np.pi) / (2 * np.pi) * 180)


def _dist(h: np.ndarray, c: float) -> np.ndarray:
    d = np.abs(h - c) % 180
    return np.minimum(d, 180 - d)


def assign_hands(notes: list[dict]) -> tuple[list[dict], str]:
    hues = np.array([n["hue"] for n in notes], dtype=float)
    midis = np.array([n["midi"] for n in notes], dtype=float)
    # init : deux teintes les plus éloignées parmi les quantiles
    c = [float(np.percentile(hues, 10)), float(np.percentile(hues, 90))]
    for _ in range(20):
        lab = (_dist(hues, c[1]) < _dist(hues, c[0])).astype(int)
        if lab.min() == lab.max():
            break
        c = [_circ_mean(hues[lab == 0]), _circ_mean(hues[lab == 1])]
    sep = float(_dist(np.array([c[0]]), c[1])[0])
    if sep < 15 or lab.min() == lab.max():
        for n in notes:
            n["hand"] = "left" if n["midi"] < 60 else "right"
        return notes, "une seule couleur — séparation par registre"
    left = 0 if midis[lab == 0].mean() < midis[lab == 1].mean() else 1
    for n, l in zip(notes, lab):
        n["hand"] = "left" if l == left else "right"
    nl = int((lab == left).sum())
    return notes, f"teintes {c[left]:.0f}° (G, {nl}) / {c[1 - left]:.0f}° (D, {len(notes) - nl})"


class HandsStep(Step):
    id = "hands"
    label = "Séparation des mains"
    description = "Attribution de chaque note à la main gauche ou droite d'après sa couleur."
    outputs = ("notes_hands.json",)

    def run(self, ctx: StepContext) -> None:
        notes = json.loads((ctx.workdir / "notes_raw.json").read_text(encoding="utf-8"))
        notes, msg = assign_hands(notes)
        (ctx.workdir / "notes_hands.json").write_text(json.dumps(notes), encoding="utf-8")
        ctx.report(1.0, msg)
