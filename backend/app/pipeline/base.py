from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Callable


@dataclass
class StepContext:
    """Ce que reçoit une étape quand elle s'exécute."""

    song_id: str
    url: str
    workdir: Path
    report: Callable[[float | None, str | None], None]
    """report(progress 0..1, message) -> met à jour state.json en direct."""


class Step:
    """Une étape du pipeline.

    - `outputs` : fichiers (relatifs au dossier de la musique) que l'étape doit produire.
      Une étape est considérée terminée si state.json dit "done" ET que ces fichiers existent.
      => si on supprime un fichier à la main, l'étape sera relancée automatiquement.
    - `implemented = False` : étape prévue mais pas encore codée. Le pipeline s'arrête
      avant elle, et reprendra naturellement quand elle sera implémentée.
    """

    id: str = ""
    label: str = ""
    description: str = ""
    outputs: tuple[str, ...] = ()
    implemented: bool = True

    def outputs_present(self, workdir: Path) -> bool:
        return all((workdir / o).exists() for o in self.outputs)

    def run(self, ctx: StepContext) -> None:  # pragma: no cover - à surcharger
        raise NotImplementedError

    def describe(self) -> dict:
        return {
            "id": self.id,
            "label": self.label,
            "description": self.description,
            "implemented": self.implemented,
        }


class PlannedStep(Step):
    implemented = False

    def __init__(self, id: str, label: str, description: str):
        self.id, self.label, self.description = id, label, description
