"""Étape « keyboard » : localiser le clavier et calibrer chaque touche.

Principe (vidéos type Synthesia, clavier en bas de l'image) :
  1. image médiane de ~15 frames réparties dans la vidéo -> clavier « au repos »
     (une touche n'est enfoncée que rarement, la médiane l'efface) ;
  2. bande des touches blanches seules = plus longue suite de lignes très claires
     dans la moitié basse ; au-dessus, la zone mixte noir/blanc = touches noires ;
  3. touches noires = segments sombres sur une ligne qui traverse les noires ;
     leurs écarts (≈ 1 ou ≈ 2 largeurs de blanche) donnent les groupes de 2 / 3
     -> nom des notes ; l'octave est choisie pour que le clavier soit centré
     autour du Mi4 (88 touches -> La0…Do8) ;
  4. touches blanches = grille régulière entre les bords du clavier.

Produit :
  layout.json           géométrie + points d'échantillonnage pour chaque touche
  keyboard_debug.jpg    image annotée pour vérifier la calibration à l'œil
"""

from __future__ import annotations

import json

import cv2
import numpy as np

from .base import Step, StepContext

BLACK_PCS = {1, 3, 6, 8, 10}
NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def median_frame(path: str, n: int = 15, lo: float = 0.12, hi: float = 0.88) -> np.ndarray:
    cap = cv2.VideoCapture(path)
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    frames = []
    for i in np.linspace(total * lo, total * hi, n).astype(int):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(i))
        ok, f = cap.read()
        if ok:
            frames.append(f)
    cap.release()
    if not frames:
        raise RuntimeError("Impossible de lire des images de la vidéo.")
    return np.median(np.stack(frames), axis=0).astype(np.uint8)


def _runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """Plages [début, fin) où mask est vrai."""
    m = np.concatenate([[False], mask, [False]]).astype(np.int8)
    d = np.diff(m)
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


def detect_layout(img: np.ndarray) -> dict:
    H, W = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)

    # 1. bande des blanches (moitié basse)
    bright = (gray > 170).mean(axis=1)
    rows = _runs(bright > 0.75)
    rows = [(a, b) for a, b in rows if a > H * 0.4 and b - a >= H * 0.02]
    if not rows:
        raise RuntimeError("Clavier introuvable (pas de bande de touches blanches).")
    wb0, wb1 = max(rows, key=lambda r: r[1] - r[0])

    # 2. zone mixte au-dessus = touches noires
    y = wb0 - 1
    while y > 0 and 0.2 < bright[y] < 0.8:
        y -= 1
    y_top = y + 1
    if wb0 - y_top < H * 0.03:
        raise RuntimeError("Zone des touches noires introuvable.")

    # 3. touches noires
    y_black = int(y_top + 0.55 * (wb0 - y_top))
    line = gray[max(0, y_black - 2) : y_black + 3].mean(axis=0)
    segs = [(a, b) for a, b in _runs(line < 90) if 4 <= b - a <= W * 0.05]
    cols = np.where(gray[(wb0 + wb1) // 2] > 150)[0]
    x_left, x_right = int(cols.min()), int(cols.max()) + 1
    segs = [(a, b) for a, b in segs if a > x_left and b < x_right]
    if len(segs) < 5:
        raise RuntimeError(f"Trop peu de touches noires détectées ({len(segs)}).")
    centers = np.array([(a + b) / 2 for a, b in segs])
    widths = np.array([b - a for a, b in segs])
    gaps = np.diff(centers)
    ww0 = float(np.median(gaps[gaps < np.median(gaps) * 1.3]))  # écart intra-groupe ≈ 1 blanche

    # groupes (écart > 1.5 blanche = changement de groupe)
    groups: list[list[int]] = [[0]]
    for i, g in enumerate(gaps, start=1):
        (groups[-1].append(i) if g < 1.5 * ww0 else groups.append([i]))
    # premier groupe complet -> classes de hauteur
    pcs = [None] * len(centers)
    ref = next((g for g in groups[1:-1] if len(g) in (2, 3)), None) or max(groups, key=len)
    seq = [1, 3] if len(ref) == 2 else [6, 8, 10]
    for k, i in enumerate(ref):
        pcs[i] = seq[k]
    order = [1, 3, 6, 8, 10]
    for i in range(ref[-1] + 1, len(centers)):
        pcs[i] = order[(order.index(pcs[i - 1]) + 1) % 5]
    for i in range(ref[0] - 1, -1, -1):
        pcs[i] = order[(order.index(pcs[i + 1]) - 1) % 5]

    # 4. blanches : grille régulière. Largeur exacte via l'octave :
    #    noire i et noire i+5 = même note une octave plus haut = 7 blanches.
    if len(centers) > 5:
        ww0 = float(np.median(centers[5:] - centers[:-5]) / 7)
    #    L'estimation par l'octave peut se tromper d'un demi-pixel, ce qui décale les
    #    touches de plus en plus vers la droite. On teste donc plusieurs nombres de
    #    blanches et on garde celui où les noires tombent le mieux sur les frontières
    #    entre blanches (une mauvaise largeur donne une erreur qui grandit le long du clavier).
    span = x_right - x_left
    n0 = int(round(span / ww0))

    def residual(n: int) -> float:
        w = span / n
        pos = (centers - x_left) / w
        return float(np.median(np.abs(pos - np.round(pos))) + np.percentile(np.abs(pos - np.round(pos)), 90))

    n_white = min(range(max(7, n0 - 3), n0 + 4), key=residual)
    ww = span / n_white
    # la 1re noire est entre les blanches b-1 et b ; la blanche b-1 a la classe pc-1
    white_pcs = [0, 2, 4, 5, 7, 9, 11]
    b = int(round((centers[0] - x_left) / ww))
    p = (white_pcs.index(pcs[0] - 1) - (b - 1)) % 7  # classe de la 1re blanche
    # midis relatifs, puis octave choisie pour centrer le clavier sur ~Mi4 (64)
    whites_from_first, o = [], 0
    for _ in range(n_white):
        whites_from_first.append(o * 12 + white_pcs[p])
        p += 1
        if p == 7:
            p, o = 0, o + 1
    mid = (whites_from_first[0] + whites_from_first[-1]) / 2
    base = int(round((64 - mid) / 12)) * 12
    white_midis = [m + base for m in whites_from_first]

    keys = []
    for i, m in enumerate(white_midis):
        cx = x_left + (i + 0.5) * ww
        keys.append({"midi": m, "black": False, "x": round(cx, 1), "w": round(ww, 1)})
    # noires : entre deux blanches consécutives (m, m+2) -> m+1, x détecté le plus proche
    for i in range(len(white_midis) - 1):
        m = white_midis[i]
        if m + 1 in white_midis or (m + 1) % 12 not in BLACK_PCS:
            continue
        expect = x_left + (i + 1) * ww
        j = int(np.argmin(np.abs(centers - expect)))
        if abs(centers[j] - expect) < ww * 0.5:
            keys.append({"midi": m + 1, "black": True, "x": round(float(centers[j]), 1), "w": float(widths[j])})
    keys.sort(key=lambda k: k["midi"])

    return {
        "frame": {"width": W, "height": H},
        "y_top": int(y_top),
        "y_black_bottom": int(wb0),
        "y_bottom": int(wb1),
        "x_left": x_left,
        "x_right": x_right,
        "white_width": round(ww, 2),
        # où échantillonner chaque touche
        "sample_y_white": int(wb0 + 0.5 * (wb1 - wb0)),
        "sample_y_black": int(y_top + 0.5 * (wb0 - y_top)),
        "sample_y_roll": int(y_top - max(12, 0.05 * H)),
        "keys": keys,
        "detected_black": len(centers),
    }


def draw_debug(img: np.ndarray, layout: dict) -> np.ndarray:
    out = img.copy()
    yw, yb, yr = layout["sample_y_white"], layout["sample_y_black"], layout["sample_y_roll"]
    cv2.line(out, (0, layout["y_top"]), (out.shape[1], layout["y_top"]), (0, 0, 255), 1)
    cv2.line(out, (0, yr), (out.shape[1], yr), (0, 200, 255), 1)
    for k in layout["keys"]:
        x = int(k["x"])
        y = yb if k["black"] else yw
        cv2.circle(out, (x, y), 4, (0, 140, 255) if k["black"] else (255, 80, 0), -1)
        cv2.circle(out, (x, yr), 3, (0, 200, 255), -1)
        if k["midi"] % 12 == 0:
            name = f"C{k['midi'] // 12 - 1}"
            cv2.putText(out, name, (x - 12, layout["y_bottom"] - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 200), 1)
    return out


class KeyboardStep(Step):
    id = "keyboard"
    label = "Détection du clavier"
    description = "Localisation du clavier et calibration de chaque touche (noms, positions, points de mesure)."
    outputs = ("layout.json",)

    def run(self, ctx: StepContext) -> None:
        ctx.report(0.1, "Image médiane du clavier…")
        img = median_frame(str(ctx.workdir / "video.mp4"))
        ctx.report(0.6, "Détection des touches…")
        layout = detect_layout(img)
        cv2.imwrite(str(ctx.workdir / "keyboard_debug.jpg"), draw_debug(img, layout), [cv2.IMWRITE_JPEG_QUALITY, 85])
        (ctx.workdir / "layout.json").write_text(json.dumps(layout, indent=1), encoding="utf-8")
        lo, hi = layout["keys"][0]["midi"], layout["keys"][-1]["midi"]
        name = lambda m: f"{NAMES[m % 12]}{m // 12 - 1}"  # noqa: E731
        ctx.report(1.0, f"{len(layout['keys'])} touches ({name(lo)}–{name(hi)})")
