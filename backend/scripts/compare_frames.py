"""Outil de diagnostic : superpose la partition calculée sur les images de la vidéo.

    uv run python scripts/compare_frames.py <song_id> <t1> <t2> ... [--out dossier]

Pour chaque instant t (secondes vidéo), écrit compare_<t>.jpg :
  - contour plein  = note de score.json (rythme quantifié, ce que montre le lecteur)
  - contour fin    = note brute détectée (notes_hands.json)
  cyan = main gauche, jaune = main droite.
Si les contours épousent les barres de la vidéo, la transcription est juste.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import storage  # noqa: E402
from app.pipeline.roll import fall_speed  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("song_id")
    ap.add_argument("times", nargs="+", type=float)
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    wd = storage.song_dir(a.song_id)
    out = Path(a.out) if a.out else wd / "compare"
    out.mkdir(parents=True, exist_ok=True)

    L = json.loads((wd / "layout.json").read_text(encoding="utf-8"))
    raw = json.loads((wd / "notes_hands.json").read_text(encoding="utf-8"))
    score = json.loads((wd / "score.json").read_text(encoding="utf-8"))
    rhythm = json.loads((wd / "rhythm.json").read_text(encoding="utf-8"))
    scan = np.load(wd / "scan.npz")
    speed, offset = fall_speed(scan, L["y_top"])
    print(f"vitesse de chute ≈ {speed:.0f} px/s (décalage {offset:.0f} px)")

    keyx = {k["midi"]: (k["x"], k["w"] if k["black"] else L["white_width"] * 0.8) for k in L["keys"]}
    # position (en temps) -> instant vidéo, via les mesures de rhythm.json
    ms = rhythm["measures"]
    mb = np.array([m["startBeat"] for m in ms] + [ms[-1]["endBeat"]], dtype=float)
    mt = np.array([m["start"] for m in ms] + [ms[-1]["end"]])

    def beat_time(b: float) -> float:
        return float(np.interp(b, mb, mt))
    top = L["y_top"] - offset
    cap = cv2.VideoCapture(str(wd / "video.mp4"))

    def draw(img, midi, s, e, color, thick):
        if midi not in keyx:
            return
        x, w = keyx[midi]
        y1 = int(top - (s - T) * speed)
        y0 = int(top - (e - T) * speed)
        if y1 < 0 or y0 > top:
            return
        cv2.rectangle(img, (int(x - w / 2), max(0, y0)), (int(x + w / 2), int(min(top, y1))), color, thick)

    for T in a.times:
        cap.set(cv2.CAP_PROP_POS_MSEC, T * 1000)
        ok, img = cap.read()
        if not ok:
            continue
        for n in raw:
            draw(img, n["midi"], n["start"], n["end"], (255, 255, 0) if n["hand"] == "left" else (0, 255, 255), 1)
        for n in score["notes"]:
            s = beat_time(n["beat"])
            e = beat_time(n["beat"] + n["beats"])
            draw(img, n["midi"], s, e, (255, 200, 0) if n["hand"] == "left" else (0, 200, 255), 2)
        # mesures du score
        for m in ms:
            y = int(top - (m["start"] - T) * speed)
            if 0 <= y <= L["y_top"]:
                cv2.line(img, (0, y), (60, y), (0, 0, 255), 2)
                cv2.putText(img, str(m["number"]), (64, y + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 255), 1)
        cv2.putText(img, f"t={T:.2f}s", (10, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
        cv2.imwrite(str(out / f"compare_{T:07.2f}.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    print(f"images dans {out}")


if __name__ == "__main__":
    main()
