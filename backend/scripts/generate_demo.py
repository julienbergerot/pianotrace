"""Génère un dossier de démo complet (comme si les 7 étapes avaient tourné).

    uv run python scripts/generate_demo.py

Morceau : « Für Elise » (Beethoven, domaine public), section A + B simplifiée.
Écrit data/demo-fur-elise/{meta.json, state.json, score.json}.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import storage  # noqa: E402
from app.pipeline import STEPS  # noqa: E402

SONG_ID = "demo-fur-elise"
SIXTEENTH = 0.19  # secondes
SIXTEENTH_BEATS = 0.25  # en noires (unité "beat" de score.json)
BEATS_PER_MEASURE = 6  # 3/8 = 6 doubles croches

NOTE_INDEX = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(name: str) -> int:
    letter, rest = name[0], name[1:]
    acc = 0
    while rest and rest[0] in "#b":
        acc += 1 if rest[0] == "#" else -1
        rest = rest[1:]
    return 12 * (int(rest) + 1) + NOTE_INDEX[letter] + acc


def bar(rh: str, lh: str = "r/6") -> tuple[str, str]:
    return rh, lh


# Chaque token : "<note>/<durée en doubles croches>" ou "r/<durée>" (silence).
A_HEAD = bar("E5/1 D#5/1 E5/1 B4/1 D5/1 C5/1")
M2 = bar("A4/2 r/1 C4/1 E4/1 A4/1", "A2/1 E3/1 A3/1 r/3")
M3 = bar("B4/2 r/1 E4/1 G#4/1 B4/1", "E2/1 E3/1 G#3/1 r/3")
M4 = bar("C5/2 r/1 E4/1 E5/1 D#5/1", "A2/1 E3/1 A3/1 r/3")
M7 = bar("B4/2 r/1 E4/1 C5/1 B4/1", "E2/1 E3/1 G#3/1 r/3")
END_1 = bar("A4/2 r/2 E5/1 D#5/1", "A2/1 E3/1 A3/1 r/3")
END_2 = bar("A4/2 r/1 B4/1 C5/1 D5/1", "A2/1 E3/1 A3/1 r/3")
FINAL = bar("A4/6", "A2/1 E3/1 A3/4")

A_BODY = [A_HEAD, M2, M3, M4, A_HEAD, M2, M7]

B_SECTION = [
    bar("E5/3 G4/1 F5/1 E5/1", "C3/1 G3/1 C4/1 r/3"),
    bar("D5/3 F4/1 E5/1 D5/1", "G2/1 G3/1 B3/1 r/3"),
    bar("C5/3 E4/1 D5/1 C5/1", "A2/1 E3/1 A3/1 r/3"),
    bar("B4/2 r/1 E4/1 E5/1 r/1", "E2/1 E3/1 E4/1 r/3"),
    bar("r/1 E5/1 E6/1 r/1 D#5/1 E5/1"),
    bar("r/1 D#5/1 E5/1 D#5/1 E5/1 D#5/1"),
]

PICKUP = ("E5/1 D#5/1", "r/2")  # levée de 2 doubles croches

PIECE = (
    [PICKUP]
    + A_BODY + [END_1]
    + A_BODY + [END_2]
    + B_SECTION
    + A_BODY + [FINAL]
)


def parse(tokens: str) -> list[tuple[int | None, int]]:
    out = []
    for tok in tokens.split():
        name, dur = tok.split("/")
        out.append((None if name == "r" else midi(name), int(dur)))
    return out


def build() -> dict:
    notes: list[dict] = []
    measures: list[dict] = []
    t = 0.0
    b = 0.0  # position en noires
    for idx, (rh, lh) in enumerate(PIECE):
        rh_events, lh_events = parse(rh), parse(lh)
        length = sum(d for _, d in rh_events)
        assert length == sum(d for _, d in lh_events), f"mesure {idx} incohérente"
        m_start, m_end = t, t + length * SIXTEENTH
        m_beat_end = b + length * SIXTEENTH_BEATS
        measures.append(
            {
                "number": idx,
                "start": round(m_start, 4),
                "end": round(m_end, 4),
                "startBeat": b,
                "endBeat": m_beat_end,
            }
        )

        for hand, events in (("right", rh_events), ("left", lh_events)):
            cursor = m_start
            beat = b
            for pitch, dur in events:
                start, end = cursor, cursor + dur * SIXTEENTH
                note_beat, note_beats = beat, dur * SIXTEENTH_BEATS
                cursor = end
                beat += note_beats
                if pitch is None:
                    continue
                if hand == "left":
                    end = m_end  # pédale : la basse tient jusqu'à la fin de la mesure
                notes.append(
                    {
                        "midi": pitch,
                        "start": round(start, 4),
                        "end": round(end - 0.01, 4),
                        "velocity": 0.78 if hand == "right" else 0.55,
                        "hand": hand,
                        # notation : position et durée écrites, en noires
                        "beat": note_beat,
                        "beats": note_beats,
                    }
                )
        t = m_end
        b = m_beat_end

    notes.sort(key=lambda n: (n["start"], n["midi"]))
    for i, n in enumerate(notes):
        n["id"] = i

    return {
        "version": 1,
        "title": "Für Elise",
        "composer": "Ludwig van Beethoven",
        "bpm": round(60 / (SIXTEENTH * 4), 1),
        "timeSignature": [3, 8],
        "keySignature": "C",  # la mineur
        "duration": round(t, 4),
        "measures": measures,
        "notes": notes,
    }


def main() -> None:
    score = build()
    d = storage.song_dir(SONG_ID)
    d.mkdir(parents=True, exist_ok=True)
    storage.write_meta(
        SONG_ID,
        {
            "id": SONG_ID,
            "url": "https://www.youtube.com/watch?v=demo",
            "title": "Für Elise — démo",
            "author": "Ludwig van Beethoven",
            "thumbnail": None,
            "duration": score["duration"],
            "created_at": "2026-01-01T00:00:00+00:00",
            "demo": True,
        },
    )
    now = storage.now_iso()
    storage.write_state(
        SONG_ID,
        {
            "error": None,
            "steps": {
                s.id: {
                    "status": "done",
                    "progress": 1.0,
                    "message": "Démo (généré)",
                    "started_at": now,
                    "finished_at": now,
                    "error": None,
                }
                for s in STEPS
            },
        },
    )
    storage.write_json(d / "score.json", score)
    print(f"Démo écrite dans {d} — {len(score['notes'])} notes, {score['duration']:.1f}s")


if __name__ == "__main__":
    main()
