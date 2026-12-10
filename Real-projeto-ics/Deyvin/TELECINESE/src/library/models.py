"""Modelos de dados da biblioteca de figuras 3D (MVP)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Figure:
    """Representa uma figura 3D no catálogo da biblioteca."""

    id: str
    name: str
    category: str
    thumbnail: str = ""  # caminho local ou URL (futuro)
    model_path: str = ""  # caminho do modelo (futuro)
    format: str = "mesh-json"


@dataclass
class LibraryState:
    """Estado atual da biblioteca (seleção e filtros)."""

    selected_figure: Optional[Figure] = None
    active_category: str = "Todas"
    figures: list[Figure] = field(default_factory=list)
    categories: list[str] = field(default_factory=list)
    # Estado funcional (Etapa 1): figura aberta/inserida e feedback
    opened_figure: Optional[Figure] = None
    status_message: str = ""
