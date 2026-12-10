from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from . import auth, pipeline, storage
from .config import FRONTEND_ORIGINS

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

SongStatus = Literal["processing", "error", "ready", "pending"]


@asynccontextmanager
async def lifespan(_: FastAPI):
    pipeline.recover_interrupted()
    yield


app = FastAPI(title="PianoTrace API", version="0.1.0", lifespan=lifespan)
# ajouté avant CORS -> CORS reste la couche externe (les 401 gardent leurs en-têtes CORS)
app.middleware("http")(auth.middleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)


# --- Schémas ----------------------------------------------------------------


class StepState(BaseModel):
    id: str
    label: str
    description: str
    implemented: bool
    status: Literal["todo", "running", "done", "error", "interrupted", "planned"]
    progress: float = 0.0
    message: str | None = None
    error: str | None = None
    started_at: str | None = None
    finished_at: str | None = None


class Song(BaseModel):
    id: str
    url: str
    title: str | None
    author: str | None
    thumbnail: str | None
    duration: float | None
    created_at: str | None
    demo: bool = False
    status: SongStatus
    progress: float = Field(description="Avancement global 0..1 sur toutes les étapes prévues")
    current_step: str | None
    has_score: bool
    steps: list[StepState]
    updated_at: str | None


class CreateSong(BaseModel):
    url: str
    restart_from: str | None = Field(
        default=None, description="Optionnel : refaire cette étape et les suivantes."
    )


# --- Helpers ----------------------------------------------------------------


def build_song(song_id: str) -> Song:
    meta = storage.read_meta(song_id)
    state = storage.read_state(song_id)
    running = pipeline.is_running(song_id)
    has_score = (storage.song_dir(song_id) / "score.json").is_file()

    steps: list[StepState] = []
    current: str | None = None
    done_count = 0.0
    for step in pipeline.STEPS:
        info = state["steps"].get(step.id, {})
        status = info.get("status")
        if (
            status == "done"
            and not meta.get("demo")
            and not step.outputs_present(storage.song_dir(song_id))
        ):
            status = "todo"  # fichier supprimé à la main -> sera refait
        if status == "running" and not running:
            status = "interrupted"
        if status is None:
            status = "todo" if step.implemented else "planned"
        if status == "done":
            done_count += 1
        elif status == "running":
            done_count += info.get("progress", 0.0)
            current = step.id
        steps.append(
            StepState(
                **step.describe(),
                status=status,
                progress=1.0 if status == "done" else info.get("progress", 0.0),
                message=info.get("message"),
                error=info.get("error"),
                started_at=info.get("started_at"),
                finished_at=info.get("finished_at"),
            )
        )

    if running:
        overall: SongStatus = "processing"
    elif state.get("error"):
        overall = "error"
    elif has_score:
        overall = "ready"
    else:
        overall = "pending"

    return Song(
        id=song_id,
        url=meta.get("url", ""),
        title=meta.get("title"),
        author=meta.get("author"),
        thumbnail=meta.get("thumbnail"),
        duration=meta.get("duration"),
        created_at=meta.get("created_at"),
        demo=bool(meta.get("demo")),
        status=overall,
        progress=1.0 if has_score else round(done_count / len(pipeline.STEPS), 4),
        current_step=current,
        has_score=has_score,
        steps=steps,
        updated_at=state.get("updated_at"),
    )


def require_song(song_id: str) -> None:
    if not storage.song_exists(song_id):
        raise HTTPException(404, f"Musique inconnue : {song_id}")


# --- Routes -----------------------------------------------------------------


@app.get("/api/health")
def health(request: Request) -> dict:
    return {"ok": True, "auth_required": auth.enabled(), "authenticated": auth.authenticated(request)}


class Login(BaseModel):
    password: str


@app.post("/api/login")
async def login(body: Login, request: Request, response: Response) -> dict:
    if not auth.enabled():
        return {"ok": True}
    if not auth.check_password(body.password):
        await asyncio.sleep(1.0)  # freine les essais en rafale
        raise HTTPException(401, "Mot de passe incorrect.")
    auth.set_cookie(request, response)
    return {"ok": True}


@app.post("/api/logout")
def logout(response: Response) -> dict:
    auth.clear_cookie(response)
    return {"ok": True}


@app.get("/api/pipeline")
def pipeline_steps() -> list[dict]:
    return [s.describe() for s in pipeline.STEPS]


@app.get("/api/songs", response_model=list[Song])
def list_songs() -> list[Song]:
    songs = [build_song(sid) for sid in storage.list_song_ids()]
    return sorted(songs, key=lambda s: s.created_at or "", reverse=True)


@app.get("/api/songs/{song_id}", response_model=Song)
def get_song(song_id: str) -> Song:
    require_song(song_id)
    return build_song(song_id)


@app.post("/api/songs", response_model=Song)
def create_or_resume(body: CreateSong) -> Song:
    """Crée le dossier de la vidéo si besoin, puis lance/reprend le pipeline.

    Idempotent : renvoyer la même URL reprend là où on s'était arrêté.
    """
    try:
        video_id = storage.extract_youtube_id(body.url)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

    storage.create_song(video_id, storage.canonical_url(video_id))
    if body.restart_from:
        if pipeline.is_running(video_id):
            raise HTTPException(409, "Le pipeline tourne déjà pour cette vidéo.")
        try:
            pipeline.reset_from(video_id, body.restart_from)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    pipeline.start(video_id)
    return build_song(video_id)


@app.get("/api/songs/{song_id}/score")
def get_score(song_id: str) -> FileResponse:
    require_song(song_id)
    path = storage.song_dir(song_id) / "score.json"
    if not path.is_file():
        raise HTTPException(404, "Partition pas encore générée.")
    return FileResponse(path, media_type="application/json")


@app.get("/api/songs/{song_id}/video")
def get_video(song_id: str) -> FileResponse:
    require_song(song_id)
    path = storage.song_dir(song_id) / "video.mp4"
    if not path.is_file():
        raise HTTPException(404, "Vidéo pas encore téléchargée.")
    return FileResponse(path, media_type="video/mp4")
