"""Pipeline de transcription : liste ordonnée des étapes + exécuteur reprenable.

Reprise : à chaque lancement, on parcourt les étapes dans l'ordre et on saute celles
qui sont "done" (et dont les fichiers de sortie existent). On s'arrête à la première
étape non implémentée. Relancer la même URL = reprendre là où on en était.
"""

from __future__ import annotations

import logging
import threading
import traceback

from .. import storage
from .base import PlannedStep, Step, StepContext  # noqa: F401
from .download import DownloadStep
from .keyboard import KeyboardStep
from .hands import HandsStep
from .notes import NotesStep
from .rhythm import RhythmStep
from .scan import ScanStep
from .score import ScoreStep

log = logging.getLogger("pianotrace.pipeline")

STEPS: list[Step] = [
    DownloadStep(),
    KeyboardStep(),
    ScanStep(),
    NotesStep(),
    HandsStep(),
    RhythmStep(),
    ScoreStep(),
]
STEP_IDS = [s.id for s in STEPS]

_running: set[str] = set()
_lock = threading.Lock()


def is_running(song_id: str) -> bool:
    with _lock:
        return song_id in _running


def step_is_done(step: Step, song_id: str, state: dict) -> bool:
    info = state["steps"].get(step.id, {})
    return info.get("status") == "done" and step.outputs_present(storage.song_dir(song_id))


def reset_from(song_id: str, step_id: str) -> None:
    """Marque `step_id` et toutes les étapes suivantes comme à refaire (utile pour tester une étape)."""
    if step_id not in STEP_IDS:
        raise ValueError(f"Étape inconnue : {step_id}")
    state = storage.read_state(song_id)
    for sid in STEP_IDS[STEP_IDS.index(step_id) :]:
        state["steps"].pop(sid, None)
    state["error"] = None
    storage.write_state(song_id, state)


def start(song_id: str) -> bool:
    """Lance le pipeline en tâche de fond. Renvoie False s'il tourne déjà."""
    with _lock:
        if song_id in _running:
            return False
        _running.add(song_id)
    threading.Thread(target=_run, args=(song_id,), name=f"pipeline-{song_id}", daemon=True).start()
    return True


def _run(song_id: str) -> None:
    try:
        meta = storage.read_meta(song_id)
        workdir = storage.song_dir(song_id)
        state = storage.read_state(song_id)
        state["error"] = None
        storage.write_state(song_id, state)

        for step in STEPS:
            if step_is_done(step, song_id, state):
                continue
            if not step.implemented:
                log.info("[%s] arrêt avant l'étape non implémentée '%s'", song_id, step.id)
                break

            info = {
                "status": "running",
                "progress": 0.0,
                "message": None,
                "started_at": storage.now_iso(),
                "finished_at": None,
                "error": None,
            }
            state["steps"][step.id] = info
            storage.write_state(song_id, state)

            def report(progress: float | None, message: str | None, _info=info) -> None:
                if progress is not None:
                    _info["progress"] = round(max(0.0, min(1.0, progress)), 4)
                if message is not None:
                    _info["message"] = message
                storage.write_state(song_id, state)

            log.info("[%s] étape '%s'…", song_id, step.id)
            try:
                step.run(StepContext(song_id, meta["url"], workdir, report))
            except Exception as exc:  # noqa: BLE001
                log.exception("[%s] échec de l'étape '%s'", song_id, step.id)
                info.update(
                    status="error",
                    error=f"{type(exc).__name__}: {exc}",
                    traceback=traceback.format_exc(limit=8),
                    finished_at=storage.now_iso(),
                )
                state["error"] = {"step": step.id, "message": info["error"]}
                storage.write_state(song_id, state)
                return

            info.update(status="done", progress=1.0, finished_at=storage.now_iso())
            storage.write_state(song_id, state)
            meta = storage.read_meta(song_id)
    finally:
        with _lock:
            _running.discard(song_id)


def recover_interrupted() -> None:
    """Au démarrage du serveur : une étape restée "running" a été interrompue (serveur coupé)."""
    for song_id in storage.list_song_ids():
        state = storage.read_state(song_id)
        changed = False
        for info in state["steps"].values():
            if info.get("status") == "running":
                info.update(status="interrupted", message="Interrompu (serveur arrêté)")
                changed = True
        if changed:
            storage.write_state(song_id, state)
