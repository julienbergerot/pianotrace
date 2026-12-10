"""Stockage sans base de données : un dossier par vidéo dans DATA_DIR.

    data/<song_id>/
        meta.json    -> infos sur la vidéo (url, titre, auteur, ...)
        state.json   -> état de chaque étape du pipeline
        video.mp4    -> (étape download)
        audio.m4a    -> (étape download)
        ...          -> artefacts des étapes suivantes
        score.json   -> partition finale consommée par le frontend
"""

from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from .config import DATA_DIR

_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def extract_youtube_id(url: str) -> str:
    """Renvoie l'identifiant (11 caractères) d'une URL YouTube, quelle que soit sa forme."""
    url = url.strip()
    if _YT_ID.match(url):
        return url
    parsed = urlparse(url if "://" in url else f"https://{url}")
    host = (parsed.hostname or "").lower().removeprefix("www.").removeprefix("m.")
    candidate: str | None = None
    if host == "youtu.be":
        candidate = parsed.path.lstrip("/").split("/")[0]
    elif host.endswith("youtube.com") or host.endswith("youtube-nocookie.com"):
        if parsed.path == "/watch":
            candidate = parse_qs(parsed.query).get("v", [None])[0]
        else:
            parts = [p for p in parsed.path.split("/") if p]
            if len(parts) >= 2 and parts[0] in {"shorts", "embed", "live", "v"}:
                candidate = parts[1]
    if not candidate or not _YT_ID.match(candidate):
        raise ValueError(f"URL YouTube invalide : {url!r}")
    return candidate


def canonical_url(video_id: str) -> str:
    return f"https://www.youtube.com/watch?v={video_id}"


def song_dir(song_id: str) -> Path:
    if not _SAFE_ID.match(song_id):
        raise ValueError(f"Identifiant invalide : {song_id!r}")
    return DATA_DIR / song_id


def song_exists(song_id: str) -> bool:
    try:
        return (song_dir(song_id) / "meta.json").is_file()
    except ValueError:
        return False


def list_song_ids() -> list[str]:
    return sorted(
        p.name for p in DATA_DIR.iterdir() if p.is_dir() and (p / "meta.json").is_file()
    )


# --- JSON helpers -----------------------------------------------------------


def read_json(path: Path, default: Any = None) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def write_json(path: Path, data: Any) -> None:
    """Écriture atomique (fichier temporaire + rename) pour ne jamais laisser un JSON à moitié écrit."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def read_meta(song_id: str) -> dict:
    return read_json(song_dir(song_id) / "meta.json", {})


def write_meta(song_id: str, meta: dict) -> None:
    write_json(song_dir(song_id) / "meta.json", meta)


def update_meta(song_id: str, **fields: Any) -> dict:
    meta = read_meta(song_id)
    meta.update({k: v for k, v in fields.items() if v is not None})
    write_meta(song_id, meta)
    return meta


def read_state(song_id: str) -> dict:
    state = read_json(song_dir(song_id) / "state.json", None)
    if state is None:
        state = {"steps": {}, "error": None, "updated_at": now_iso()}
    state.setdefault("steps", {})
    return state


def write_state(song_id: str, state: dict) -> None:
    state["updated_at"] = now_iso()
    write_json(song_dir(song_id) / "state.json", state)


def create_song(song_id: str, url: str) -> dict:
    d = song_dir(song_id)
    d.mkdir(parents=True, exist_ok=True)
    meta = read_meta(song_id)
    if not meta:
        meta = {
            "id": song_id,
            "url": url,
            "title": None,
            "author": None,
            "thumbnail": f"https://i.ytimg.com/vi/{song_id}/hqdefault.jpg",
            "duration": None,
            "created_at": now_iso(),
            "demo": False,
        }
        write_meta(song_id, meta)
    if not (d / "state.json").exists():
        write_state(song_id, {"steps": {}, "error": None})
    return meta
