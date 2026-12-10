"""Outils sur la zone de chute (au-dessus du clavier), à partir de scan.npz.

- fall_speed : vitesse de défilement des barres (px/s) et décalage de la ligne d'appui ;
- measure_marks : instants où chaque numéro de mesure (marge gauche) atteint le clavier.
"""

from __future__ import annotations

import cv2
import numpy as np


def _active(bgr: np.ndarray) -> np.ndarray:
    h = cv2.cvtColor(bgr.reshape(-1, 1, 3), cv2.COLOR_BGR2HSV).reshape(bgr.shape)
    return ((h[..., 1] > 60) & (h[..., 2] > 80)).astype(np.float32)


def fall_speed(scan, y_top: int) -> tuple[float, float]:
    """(vitesse px/s, décalage px) tels que : distance au clavier = vitesse × délai + décalage.

    Corrélation croisée entre l'état des touches et chaque ligne de la zone de chute
    (le délai d'une ligne = temps que met une barre pour aller de cette ligne au clavier),
    puis régression linéaire distance ~ délai.
    """
    fps = float(scan["fps"])
    p = _active(scan["keys"])
    p -= p.mean(0)
    r = _active(scan["roll"])
    N = len(p)
    dists, lags = [], []
    for j, y in enumerate(scan["roll_y"]):
        dist = y_top - int(y)
        if dist < 30:  # trop près : halo lumineux de l'impact
            continue
        x = r[:, j, :] - r[:, j, :].mean(0)
        cs = [float((p[L:] * x[: N - L]).sum()) for L in range(0, int(4 * fps))]
        dists.append(dist)
        lags.append(int(np.argmax(cs)) / fps)
    if len(dists) < 2:
        raise RuntimeError("Zone de chute trop petite pour mesurer la vitesse.")
    speed, offset = np.polyfit(lags, dists, 1)
    return float(speed), float(offset)


def measure_marks(scan, y_top: int, frame_h: int, speed: float, offset: float) -> np.ndarray:
    """Instants (s) où chaque numéro de mesure de la marge gauche atteint la ligne d'appui.

    On observe une ligne de référence dans la marge : un numéro qui la traverse donne une
    brève impulsion lumineuse. Renvoie un tableau vide si la vidéo n'affiche pas de numéros.
    """
    if "margin" not in scan.files:
        return np.array([])
    margin = scan["margin"].astype(np.int16)
    fps = float(scan["fps"])
    y_ref = int(y_top - 0.2 * frame_h)
    if y_ref < 5:
        return np.array([])
    band = margin[:, y_ref - 2 : y_ref + 3].max(axis=1)
    bg = float(np.median(band))
    on = band > bg + 40
    d = np.diff(np.concatenate([[0], on.astype(np.int8), [0]]))
    starts, ends = np.where(d == 1)[0], np.where(d == -1)[0]
    # un numéro traverse vite (quelques px de haut) ; une barre de note est bien plus longue
    max_len = max(3, int(0.35 * fps))
    centers = np.array([(a + b - 1) / 2 / fps for a, b in zip(starts, ends) if b - a <= max_len])
    if len(centers) < 6:
        return np.array([])
    # la base du numéro est alignée sur le début de mesure : ~ +4 px (720p) sous le centre du texte
    half_text = 4 * frame_h / 720
    return centers + (y_top - offset - y_ref + half_text) / speed


def regularize_marks(marks: np.ndarray) -> tuple[np.ndarray, int] | None:
    """Nettoie les repères : comble les numéros manqués, rejette une détection incohérente.

    Renvoie (instants, numéro du premier repère gardé), ou None si pas exploitable.
    Cas particulier : quand la 1re mesure est incomplète (levée), son numéro « 1 » est
    dessiné sur la 1re note ; l'écart jusqu'au repère suivant est alors trop court.
    On l'écarte et les repères réguliers commencent à la mesure 2.
    """
    if len(marks) < 6:
        return None
    gaps = np.diff(marks)
    med = float(np.median(gaps))
    if med < 0.6 or med > 8:
        return None
    first_number = 1
    if gaps[0] < 0.75 * med:
        marks = marks[1:]
        first_number = 2
    elif abs(gaps[0] - med) > 0.02 * med:
        # le « 1 » est souvent posé sur la 1re note, pas sur la grille des autres numéros
        marks = marks.copy()
        marks[0] = marks[1] - (marks[2] - marks[1])
    out = [marks[0]]
    for m in marks[1:]:
        g = m - out[-1]
        if g < 0.5 * med:  # doublon / bruit
            continue
        k = int(round(g / med))
        for _ in range(1, k):  # numéro(s) manqué(s)
            out.append(out[-1] + g / k)
        out.append(m)
    out_arr = np.array(out)
    g = np.diff(out_arr)
    # repères trop irréguliers -> on n'y croit pas
    if np.median(np.abs(g - np.median(g))) > 0.15 * np.median(g):
        return None
    return out_arr, first_number
