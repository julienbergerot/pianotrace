"""Exécute le pipeline en ligne de commande (sans serveur), pratique pour tester une étape.

    uv run python scripts/run_pipeline.py <url_youtube> [--from <step_id>]
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import pipeline, storage  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("--from", dest="from_step", default=None, help="refaire cette étape et les suivantes")
    args = ap.parse_args()

    song_id = storage.extract_youtube_id(args.url)
    storage.create_song(song_id, storage.canonical_url(song_id))
    if args.from_step:
        pipeline.reset_from(song_id, args.from_step)
    pipeline._run(song_id)  # synchrone

    state = storage.read_state(song_id)
    for step in pipeline.STEPS:
        info = state["steps"].get(step.id, {})
        print(f"{step.id:10s} {info.get('status', '-'):12s} {info.get('message') or ''}")
        if info.get("error"):
            print("   ", info["error"])


if __name__ == "__main__":
    main()
