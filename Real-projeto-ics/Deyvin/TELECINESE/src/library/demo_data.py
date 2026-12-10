"""Dados locais de demonstração para a biblioteca (MVP).

Este módulo fornece um catálogo estático para validar a interface
sem depender de Supabase ou de arquivos externos.
"""

from __future__ import annotations

from .models import Figure


def load_demo_figures() -> list[Figure]:
    """Retorna uma lista de figuras de demonstração."""
    return [
        Figure(
            id="cube",
            name="Cubo",
            category="Primitivas",
            thumbnail="assets/library/thumbs/cube.png",
            model_path="assets/library/models/cube.mesh.json",
            format="mesh-json",
        ),
        Figure(
            id="pyramid",
            name="Pirâmide",
            category="Primitivas",
            thumbnail="assets/library/thumbs/pyramid.png",
            model_path="assets/library/models/pyramid.mesh.json",
            format="mesh-json",
        ),
        Figure(
            id="sphere",
            name="Esfera",
            category="Primitivas",
            thumbnail="assets/library/thumbs/sphere.png",
            model_path="assets/library/models/sphere.mesh.json",
            format="mesh-json",
        ),
        Figure(
            id="cylinder",
            name="Cilindro",
            category="Primitivas",
            thumbnail="assets/library/thumbs/cylinder.png",
            model_path="assets/library/models/cylinder.mesh.json",
            format="mesh-json",
        ),
        Figure(
            id="torus",
            name="Torus",
            category="Primitivas",
            thumbnail="assets/library/thumbs/torus.png",
            model_path="assets/library/models/torus.mesh.json",
            format="mesh-json",
        ),
        Figure(
            id="crystal",
            name="Cristal",
            category="Decorativos",
            thumbnail="assets/library/thumbs/crystal.png",
            model_path="assets/library/models/crystal.mesh.json",
            format="mesh-json",
        ),
        Figure(
            id="star",
            name="Estrela",
            category="Decorativos",
            thumbnail="assets/library/thumbs/star.png",
            model_path="assets/library/models/star.mesh.json",
            format="mesh-json",
        ),
        Figure(
            id="arrow",
            name="Seta",
            category="Utilitários",
            thumbnail="assets/library/thumbs/arrow.png",
            model_path="assets/library/models/arrow.mesh.json",
            format="mesh-json",
        ),
    ]


def load_demo_categories(figures: list[Figure]) -> list[str]:
    """Extrai categorias únicas das figuras, preservando ordem."""
    seen: set[str] = set()
    categories: list[str] = ["Todas"]
    for fig in figures:
        if fig.category not in seen:
            seen.add(fig.category)
            categories.append(fig.category)
    return categories
