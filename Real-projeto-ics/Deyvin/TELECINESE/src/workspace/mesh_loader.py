"""Carregador de malhas 3D locais (MVP).

Formato suportado: telecinese-mesh-v1 (.mesh.json)
- vertices: [[x,y,z], ...]
- edges: [[i,j], ...]

Os modelos locais em assets/library/models são DEMONSTRAÇÕES locais.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import List, Tuple


@dataclass
class MeshData:
    id: str
    name: str
    vertices: List[Tuple[float, float, float]]
    edges: List[Tuple[int, int]]
    source: str = "local-demo"
    format: str = "mesh-json"


def load_mesh_json(path: str) -> MeshData:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    vertices = [tuple(map(float, v)) for v in data.get("vertices", [])]
    edges = [tuple(int(i) for i in e) for e in data.get("edges", [])]
    if not vertices or not edges:
        raise ValueError(f"Malha inválida ou vazia: {path}")
    return MeshData(
        id=str(data.get("id", "")),
        name=str(data.get("name", "Modelo")),
        vertices=vertices,
        edges=edges,
        source=str(data.get("source", "local-demo")),
        format=str(data.get("format", "mesh-json")),
    )
