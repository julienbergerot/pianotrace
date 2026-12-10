"""Étape 1 : téléchargement de la vidéo YouTube.

On utilise `pytubefix`, le fork maintenu de `pytube` (même API : YouTube(url).streams...).
`pytube` d'origine n'est plus maintenu et casse à chaque changement côté YouTube.

Produit :
    video.mp4  -> piste vidéo seule, H.264 (lisible par OpenCV), <= 1080p
    audio.m4a  -> piste audio (utile plus tard pour caler le rythme sur les attaques)
"""

from __future__ import annotations

import os
from pathlib import Path

from pytubefix import Stream, YouTube

from .. import storage
from .base import Step, StepContext

MAX_HEIGHT = 1080


def _pick_video(yt: YouTube) -> Stream:
    streams = yt.streams.filter(only_video=True, file_extension="mp4")
    # H.264 d'abord (OpenCV/ffmpeg le décodent partout), puis le reste.
    h264 = [s for s in streams if (s.video_codec or "").startswith("avc1")]
    candidates = h264 or list(streams)

    def height(s: Stream) -> int:
        try:
            return int((s.resolution or "0p").rstrip("p"))
        except ValueError:
            return 0

    capped = [s for s in candidates if height(s) <= MAX_HEIGHT] or candidates
    if not capped:
        # Repli : flux progressif (audio + vidéo) si aucun flux adaptatif n'est dispo.
        prog = yt.streams.filter(progressive=True, file_extension="mp4").order_by("resolution")
        best = prog.desc().first()
        if best is None:
            raise RuntimeError("Aucun flux vidéo mp4 disponible pour cette vidéo.")
        return best
    return max(capped, key=lambda s: (height(s), s.fps or 0))


def _download(stream: Stream, workdir: Path, final_name: str) -> None:
    """Télécharge dans un fichier .part puis renomme : un fichier final présent = fichier complet."""
    part_name = f"{final_name}.part"
    (workdir / part_name).unlink(missing_ok=True)
    written = stream.download(output_path=str(workdir), filename=part_name, skip_existing=False)
    os.replace(written or workdir / part_name, workdir / final_name)


class DownloadStep(Step):
    id = "download"
    label = "Téléchargement"
    description = "Récupération de la vidéo YouTube (image H.264 ≤ 1080p + piste audio)."
    outputs = ("video.mp4", "audio.m4a")

    def run(self, ctx: StepContext) -> None:
        # La progression est répartie : 85 % vidéo, 15 % audio.
        phase = {"offset": 0.0, "span": 0.85, "label": "vidéo"}

        def on_progress(stream: Stream, _chunk: bytes, bytes_remaining: int) -> None:
            total = stream.filesize or 1
            frac = 1 - bytes_remaining / total
            ctx.report(
                phase["offset"] + phase["span"] * frac,
                f"Téléchargement {phase['label']} — {frac * 100:.0f} %",
            )

        ctx.report(0.0, "Connexion à YouTube…")
        yt = YouTube(ctx.url, on_progress_callback=on_progress)

        storage.update_meta(
            ctx.song_id,
            title=yt.title,
            author=yt.author,
            duration=yt.length,
            thumbnail=yt.thumbnail_url,
        )

        video = _pick_video(yt)
        ctx.report(0.0, f"Vidéo {video.resolution} ({video.video_codec})")
        if not (ctx.workdir / "video.mp4").exists():
            _download(video, ctx.workdir, "video.mp4")

        phase.update(offset=0.85, span=0.15, label="audio")
        if not (ctx.workdir / "audio.m4a").exists():
            audio = yt.streams.get_audio_only()
            if audio is None:
                raise RuntimeError("Aucune piste audio disponible.")
            _download(audio, ctx.workdir, "audio.m4a")

        ctx.report(1.0, f"Vidéo {video.resolution} + audio téléchargés")
