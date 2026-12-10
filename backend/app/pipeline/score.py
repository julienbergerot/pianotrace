"""Étape « score » : assemblage de score.json pour le frontend.

- temps de jeu (start/end) = temps réels de la vidéo, recalés pour que la 1re mesure commence à 0 ;
- notation (beat/beats) et mesures = issues de l'étape rythme.
"""

from __future__ import annotations

import json

from .. import storage
from .base import Step, StepContext


def build_score(rhythm: dict, meta: dict) -> dict:
    measures = rhythm["measures"]
    t0 = measures[0]["start"]
    notes = []
    for i, n in enumerate(sorted(rhythm["notes"], key=lambda n: (n["start"], n["midi"]))):
        notes.append(
            {
                "id": i,
                "midi": n["midi"],
                "start": round(n["start"] - t0, 4),
                "end": round(n["end"] - t0, 4),
                "velocity": 0.72 if n["hand"] == "right" else 0.6,
                "hand": n["hand"],
                "beat": max(0.0, n["beat"]),
                "beats": n["beats"],
            }
        )
    return {
        "version": 1,
        "title": meta.get("title") or meta.get("id"),
        "composer": meta.get("author"),
        "bpm": rhythm["bpm"],
        "timeSignature": [rhythm["beats_per_measure"], rhythm.get("beat_unit", 4)],
        "duration": round(max(measures[-1]["end"] - t0, max(n["end"] for n in notes)), 4),
        "measures": [
            {
                "number": m["number"],
                "start": round(m["start"] - t0, 4),
                "end": round(m["end"] - t0, 4),
                "startBeat": m["startBeat"],
                "endBeat": m["endBeat"],
            }
            for m in measures
        ],
        "notes": notes,
        "source": {"video_offset": round(t0, 4), "rhythm_method": rhythm.get("method")},
    }


class ScoreStep(Step):
    id = "score"
    label = "Partition"
    description = "Assemblage final : score.json (notes, mains, mesures) pour la visualisation."
    outputs = ("score.json",)

    def run(self, ctx: StepContext) -> None:
        rhythm = json.loads((ctx.workdir / "rhythm.json").read_text(encoding="utf-8"))
        score = build_score(rhythm, storage.read_meta(ctx.song_id))
        storage.write_json(ctx.workdir / "score.json", score)
        ctx.report(1.0, f"{len(score['notes'])} notes · {len(score['measures'])} mesures")
