"""Étape « frames » : lecture de toutes les images et échantillonnage par touche.

Pour chaque image et chaque touche, on mesure la couleur moyenne d'un petit patch :
  - sur la touche elle-même (bande basse pour les blanches, milieu pour les noires)
    -> touche enfoncée ou non, et de quelle couleur (= quelle main) ;
  - sur plusieurs lignes de la zone de chute au-dessus du clavier
    -> barres qui arrivent ; sert à séparer deux notes répétées et à mesurer
       la vitesse de défilement.

Produit : scan.npz
  t      (N,)          temps de chaque image (s)
  keys   (N, K, 3)     couleur BGR de chaque touche
  roll   (N, R, K, 3)  couleur BGR de la zone de chute, R lignes
  roll_y (R,)          ordonnées des lignes de chute (px)
  midi   (K,)          numéro MIDI de chaque colonne
  margin (N, y_top)     luminosité max de la marge gauche, ligne par ligne
                        (les vidéos y font défiler les numéros de mesure)
"""

from __future__ import annotations

import json

import cv2
import numpy as np

from .base import Step, StepContext


def _patch_index(points: list[tuple[float, float]], rx: int, ry: int, W: int, H: int):
    """Indices (K, P) des pixels de chaque patch."""
    dx, dy = np.meshgrid(np.arange(-rx, rx + 1), np.arange(-ry, ry + 1))
    dx, dy = dx.ravel(), dy.ravel()
    xs = np.clip(np.array([p[0] for p in points])[:, None].round().astype(int) + dx, 0, W - 1)
    ys = np.clip(np.array([p[1] for p in points])[:, None].round().astype(int) + dy, 0, H - 1)
    return ys, xs


class ScanStep(Step):
    id = "frames"
    label = "Lecture des images"
    description = "Lecture de chaque image et mesure de la couleur de chaque touche et des barres qui tombent."
    outputs = ("scan.npz",)

    def run(self, ctx: StepContext) -> None:
        layout = json.loads((ctx.workdir / "layout.json").read_text(encoding="utf-8"))
        keys = layout["keys"]
        W, H = layout["frame"]["width"], layout["frame"]["height"]
        top = layout["y_top"]
        ww = layout["white_width"]

        key_pts = [(k["x"], layout["sample_y_black"] if k["black"] else layout["sample_y_white"]) for k in keys]
        kr = max(1, int(ww * 0.12))
        ky, kx = _patch_index(key_pts, kr, kr, W, H)

        # lignes de la zone de chute : de juste au-dessus du clavier jusqu'à ~40 % de la hauteur de la zone
        roll_y = sorted({int(top - d) for d in np.linspace(max(10, 0.02 * H), 0.30 * top, 8)})
        roll_pts = [(k["x"], y) for y in roll_y for k in keys]
        rr = max(1, int(ww * 0.08))
        ry_, rx_ = _patch_index(roll_pts, rr, 1, W, H)

        cap = cv2.VideoCapture(str(ctx.workdir / "video.mp4"))
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        K, R = len(keys), len(roll_y)
        xm = max(4, int(W * 0.015))  # marge gauche
        ts, kbuf, rbuf, mbuf = [], [], [], []
        i = 0
        while True:
            ok, f = cap.read()
            if not ok:
                break
            if f.shape[0] != H or f.shape[1] != W:
                f = cv2.resize(f, (W, H))
            ts.append(i / fps)
            kbuf.append(f[ky, kx].mean(axis=1).astype(np.uint8))
            rbuf.append(f[ry_, rx_].mean(axis=1).astype(np.uint8).reshape(R, K, 3))
            mbuf.append(f[:top, :xm].max(axis=(1, 2)))
            i += 1
            if i % 300 == 0:
                ctx.report(min(0.99, i / total), f"Image {i} / {total}")
        cap.release()
        if not ts:
            raise RuntimeError("Aucune image lue dans la vidéo.")

        np.savez_compressed(
            ctx.workdir / "scan.npz",
            t=np.array(ts, dtype=np.float32),
            keys=np.stack(kbuf),
            roll=np.stack(rbuf),
            roll_y=np.array(roll_y),
            midi=np.array([k["midi"] for k in keys]),
            margin=np.stack(mbuf),
            fps=np.float32(fps),
        )
        ctx.report(1.0, f"{len(ts)} images analysées ({fps:.0f} i/s)")
