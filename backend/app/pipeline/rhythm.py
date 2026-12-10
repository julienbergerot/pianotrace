"""Étape « rhythm » : mesures, tempo, quantification.

Deux méthodes, même format de sortie :

A. « repères » (préférée) — les vidéos type Synthesia font défiler les numéros de mesure
   dans la marge gauche. Chaque numéro donne l'instant exact d'un début de mesure :
     1. vitesse de chute + instants d'arrivée des numéros (roll.py) ;
     2. nombre de temps par mesure = durée de mesure / période du temps (alignement des attaques) ;
     3. petite correction de phase (< ¼ de temps) pour que les attaques tombent sur la grille ;
     4. position de chaque note = n° de mesure × temps/mesure + position dans la mesure
        (tempo local : aucune dérive, les changements de tempo sont suivis).

B. « estimation » (repli, pas de numéros) — tempo constant estimé sur les attaques,
   1er temps = là où tombent les notes les plus graves, mesure à 4 temps.

Puis, dans les deux cas, chaque temps est quantifié en doubles croches, triolets de croches
ou triolets de doubles croches (celui qui explique le mieux ses attaques).

Produit : rhythm.json
  {method, bpm, beats_per_measure, beat_unit, triplet_beats,
   measures: [{number, start, end, startBeat, endBeat}]   (temps vidéo)
   notes:    [... + beat, beats]}                          (en noires depuis la 1re mesure)
"""

from __future__ import annotations

import json

import numpy as np

from . import roll
from .base import Step, StepContext

GRID = 4  # subdivision binaire par temps (double croche)
RELEASE_COMP = 0.06  # s : la touche se relâche un peu avant la fin "écrite"
# (subdivisions du temps, pénalité par attaque) : on préfère le binaire, sauf si le ternaire colle nettement mieux
GRID_CHOICES = [(4, 0.0), (3, 0.01), (6, 0.02)]


# --- outils communs ------------------------------------------------------------


def choose_grids(xs: list[float]) -> dict[int, int]:
    """Pour chaque temps contenant des attaques, la subdivision qui les explique le mieux."""
    by_beat: dict[int, list[float]] = {}
    for x in xs:
        k = int(np.floor(x + 1 / 24))  # tolérance : une attaque juste avant le temps lui appartient
        by_beat.setdefault(k, []).append(x - k)
    grids = {}
    for k, fr in by_beat.items():
        fr_arr = np.array(fr)
        costs = [
            float(np.sum(np.abs(fr_arr * g - np.round(fr_arr * g)) / g)) + pen * len(fr) for g, pen in GRID_CHOICES
        ]
        grids[k] = GRID_CHOICES[int(np.argmin(costs))][0]
    return grids


def quantize(x: float, grids: dict[int, int]) -> float:
    k = int(np.floor(x + 1 / 24))
    g = grids.get(k, GRID)
    return k + round((x - k) * g) / g


def _onsets(notes: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    starts = sorted(notes, key=lambda n: n["start"])
    groups: list[list[dict]] = []
    for n in starts:
        if groups and n["start"] - groups[-1][0]["start"] < 0.035:
            groups[-1].append(n)
        else:
            groups.append([n])
    t = np.array([np.mean([n["start"] for n in g]) for g in groups])
    w = np.array([len(g) + 1.5 * any(n.get("hand") == "left" for n in g) for g in groups], dtype=float)
    return t, w


def _align(t: np.ndarray, w: np.ndarray, period: float) -> complex:
    return complex(np.sum(w * np.exp(2j * np.pi * t / period)) / w.sum())


def _coarse_tempo(t: np.ndarray, w: np.ndarray, bpm_range=(50, 200)) -> float:
    bpms = np.arange(bpm_range[0], bpm_range[1], 0.25)
    scores = np.array([abs(_align(t, w, 60 / b)) for b in bpms])
    prior = np.exp(-0.5 * (np.log2(bpms / 100) / 0.8) ** 2)
    return float(bpms[np.argmax(scores * prior)])


def _quantize_notes(notes: list[dict], to_beats) -> tuple[list[dict], int]:
    xs = [to_beats(n["start"]) for n in notes]
    grids = choose_grids(xs)
    out = []
    for n, x in zip(notes, xs):
        b0 = quantize(x, grids)
        e = quantize(to_beats(n["end"] + RELEASE_COMP), grids)
        if e <= b0 + 1e-6:
            e = b0 + 1 / grids.get(int(np.floor(b0 + 1e-6)), GRID)
        out.append({**n, "beat": round(b0, 6), "beats": round(e - b0, 6)})
    return out, sum(1 for g in grids.values() if g != GRID)


def _measures(starts: np.ndarray, beats_per_measure: int, first_number: int) -> list[dict]:
    return [
        {
            "number": first_number + i,
            "start": float(starts[i]),
            "end": float(starts[i + 1]),
            "startBeat": i * beats_per_measure,
            "endBeat": (i + 1) * beats_per_measure,
        }
        for i in range(len(starts) - 1)
    ]


# --- A. à partir des numéros de mesure --------------------------------------------


def _to_beats_fn(marks: np.ndarray, k: int):
    idx = np.arange(len(marks)) * k

    def f(x: float) -> float:
        if x < marks[0]:
            return float((x - marks[0]) / (marks[1] - marks[0]) * k)
        if x > marks[-1]:
            return float(idx[-1] + (x - marks[-1]) / (marks[-1] - marks[-2]) * k)
        return float(np.interp(x, marks, idx))

    return f


def from_marks(notes: list[dict], marks: np.ndarray, first_number: int = 1) -> dict:
    t, w = _onsets(notes)
    D = float(np.median(np.diff(marks)))
    beat_guess = 60 / _coarse_tempo(t, w)
    k = int(np.clip(round(D / beat_guess), 2, 8))

    # correction de phase : les attaques doivent tomber sur la grille des croches (± ¼ de temps)
    f = _to_beats_fn(marks, k)
    xs = np.array([f(x) for x in t])
    phase = float(np.angle(np.sum(w * np.exp(2j * np.pi * xs / 0.5))) / (2 * np.pi) * 0.5)  # en temps
    marks = marks + phase * (D / k)

    # mesures supplémentaires avant le 1er numéro / après le dernier si des notes y tombent
    while t.min() < marks[0] - 0.05:
        marks = np.concatenate([[marks[0] - D], marks])
        first_number -= 1
    last_end = max(n["end"] for n in notes)
    while marks[-1] < last_end + 0.05:
        marks = np.concatenate([marks, [marks[-1] + D]])

    qnotes, triplets = _quantize_notes(notes, _to_beats_fn(marks, k))
    return {
        "method": "repères de mesure",
        "bpm": round(60 * k / D, 2),
        "beats_per_measure": k,
        "beat_unit": 4,
        "phase_correction_beats": round(phase, 3),
        "triplet_beats": triplets,
        "measures": _measures(marks, k, first_number),
        "notes": qnotes,
    }


# --- B. estimation globale (repli) --------------------------------------------------


def _quant_err(t: np.ndarray, w: np.ndarray, beat: float, t0: float) -> float:
    g = (t - t0) / (beat / GRID)
    return float(np.sum(w * np.abs(g - np.round(g))) / w.sum())


def estimate_global(notes: list[dict]) -> dict:
    t, w = _onsets(notes)
    bpm = _coarse_tempo(t, w)
    # affinage local (tempo ±3 %, phase) sur l'erreur de quantification
    best = (1e9, bpm, 0.0)
    for b in np.linspace(bpm * 0.97, bpm * 1.03, 121):
        beat = 60 / b
        phase = np.angle(_align(t, w, beat / GRID)) / (2 * np.pi) * (beat / GRID)
        err = _quant_err(t, w, beat, phase)
        if err < best[0]:
            best = (err, float(b), float(phase))
    _, bpm, phase = best
    beat = 60 / bpm

    # 1er temps : la note la plus grave tombe en général sur le 1er temps
    base = phase + np.floor((t.min() - phase) / beat) * beat
    weights = np.zeros(4)
    groups: dict[int, list[int]] = {}
    for n in notes:
        q = (n["start"] - base) / beat
        if abs(q - round(q)) < 0.12:
            groups.setdefault(int(round(q)), []).append(n["midi"])
    for b_idx, midis in groups.items():
        weights[b_idx % 4] += max(0.0, (72 - min(midis)) / 12) ** 2
    t0 = base + int(np.argmax(weights)) * beat
    if t0 > t.min() + 0.05:
        t0 -= 4 * beat

    qnotes, triplets = _quantize_notes(notes, lambda x: (x - t0) / beat)
    last = max(n["beat"] + n["beats"] for n in qnotes)
    n_meas = max(1, int(np.ceil(last / 4 - 1e-6)))
    starts = t0 + np.arange(n_meas + 1) * 4 * beat
    # levée : 1re mesure avec des notes seulement dans sa 2e moitié -> numérotée 0
    first = [n["beat"] for n in qnotes if n["beat"] < 4]
    pickup = bool(first) and min(first) >= 2
    return {
        "method": "estimation (pas de numéros de mesure)",
        "bpm": round(bpm, 2),
        "beats_per_measure": 4,
        "beat_unit": 4,
        "triplet_beats": triplets,
        "measures": _measures(starts, 4, 0 if pickup else 1),
        "notes": qnotes,
    }


class RhythmStep(Step):
    id = "rhythm"
    label = "Tempo & rythme"
    description = "Mesures (numéros défilant dans la vidéo, sinon estimation), tempo, quantification."
    outputs = ("rhythm.json",)

    def run(self, ctx: StepContext) -> None:
        notes = json.loads((ctx.workdir / "notes_hands.json").read_text(encoding="utf-8"))
        layout = json.loads((ctx.workdir / "layout.json").read_text(encoding="utf-8"))
        scan = np.load(ctx.workdir / "scan.npz")
        ctx.report(0.1, "Vitesse de défilement…")
        speed, offset = roll.fall_speed(scan, layout["y_top"])
        ctx.report(0.5, "Recherche des numéros de mesure…")
        found = roll.regularize_marks(
            roll.measure_marks(scan, layout["y_top"], layout["frame"]["height"], speed, offset)
        )
        r = from_marks(notes, *found) if found is not None else estimate_global(notes)
        r["fall_speed"] = round(speed, 2)
        r["fall_offset"] = round(offset, 2)
        (ctx.workdir / "rhythm.json").write_text(json.dumps(r), encoding="utf-8")
        ctx.report(
            1.0,
            f"♩ ≈ {r['bpm']:.1f} · {r['beats_per_measure']} temps · {len(r['measures'])} mesures "
            f"({r['method']}) · {r['triplet_beats']} temps en triolets",
        )
