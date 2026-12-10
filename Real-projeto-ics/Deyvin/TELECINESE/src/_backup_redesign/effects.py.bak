"""Efeitos visuais e paleta oficial do TELECINESE.

Paleta compartilhada "Black & Electric Blue" (ver README do repositório):
preto profundo, azul escuro, azul elétrico, azul brilhante e branco gelo.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

import pygame

# Paleta oficial (RGB) - mantida para compatibilidade com módulos legados
COLORS = {
    "background": (5, 7, 13),      # #05070D
    "surface": (17, 24, 39),       # #111827
    "primary": (0, 91, 255),       # #005BFF
    "secondary": (0, 168, 255),    # #00A8FF
    "text": (234, 244, 255),       # #EAF4FF
}

# Tema visual do workbench profissional (arquitetura/CAD/modelagem 3D)
THEME = {
    "bg": (20, 23, 28),            # grafite escuro
    "bg_2": (26, 30, 36),
    "panel": (40, 46, 54),         # cinza azulado
    "panel_2": (34, 39, 46),
    "panel_alt": (47, 54, 63),
    "border": (72, 82, 94),
    "border_soft": (58, 66, 76),
    "text": (228, 232, 236),
    "text_muted": (154, 164, 176),
    "accent": (58, 160, 255),      # azul elétrico
    "accent_2": (96, 190, 255),
    "accent_soft": (40, 90, 140),
    "success": (110, 200, 150),
    "warn": (230, 185, 110),
    "danger": (220, 120, 120),
    "grid": (58, 64, 72),
    "grid_axis": (92, 104, 118),
    "viewport": (34, 38, 44),
}

_GLOW_CACHE: dict[tuple[int, tuple[int, int, int]], pygame.Surface] = {}


def glow_sprite(radius: int, color: tuple[int, int, int]) -> pygame.Surface:
    """Cria (e guarda em cache) um brilho radial com canal alfa."""
    radius = max(4, int(radius))
    key = (radius, color)
    if key in _GLOW_CACHE:
        return _GLOW_CACHE[key]

    sprite = pygame.Surface((radius * 2, radius * 2), pygame.SRCALPHA)
    for r in range(radius, 0, -1):
        t = 1.0 - r / radius
        alpha = int(90 * t * t)
        pygame.draw.circle(sprite, (*color, alpha), (radius, radius), r)
    _GLOW_CACHE[key] = sprite
    return sprite


def draw_glow(
    surface: pygame.Surface,
    position: tuple[float, float] | pygame.Vector2,
    radius: float,
    color: tuple[int, int, int],
    intensity: float = 1.0,
) -> None:
    """Desenha um halo suave centrado em ``position``."""
    if radius <= 0 or intensity <= 0:
        return
    sprite = glow_sprite(round(radius), color).copy()
    if intensity < 1.0:
        sprite.set_alpha(int(sprite.get_alpha() * max(0.0, min(1.0, intensity))))
    rect = sprite.get_rect(center=(round(position[0]), round(position[1])))
    surface.blit(sprite, rect)


@dataclass
class Ripple:
    """Anel expansível usado ao pegar/soltar um objeto."""

    position: pygame.Vector2
    color: tuple[int, int, int] = COLORS["secondary"]
    radius: float = 8.0
    speed: float = 180.0
    max_radius: float = 130.0
    life: float = 1.0

    def update(self, dt: float) -> None:
        self.radius += self.speed * dt
        self.life = 1.0 - self.radius / self.max_radius

    def draw(self, surface: pygame.Surface) -> None:
        if self.life <= 0:
            return
        alpha = int(220 * max(0.0, self.life))
        width = max(1, int(3 * self.life))
        ring = pygame.Surface((int(self.max_radius * 2),) * 2, pygame.SRCALPHA)
        pygame.draw.circle(
            ring,
            (*self.color, alpha),
            (int(self.max_radius), int(self.max_radius)),
            int(self.radius),
            width,
        )
        surface.blit(ring, ring.get_rect(center=self.position))


class RippleManager:
    """Administra vários anéis simultâneos."""

    def __init__(self) -> None:
        self.ripples: list[Ripple] = []

    def spawn(
        self,
        position: tuple[float, float] | pygame.Vector2,
        color: tuple[int, int, int] = COLORS["secondary"],
        max_radius: float = 130.0,
    ) -> None:
        self.ripples.append(
            Ripple(
                position=pygame.Vector2(position),
                color=color,
                max_radius=max_radius,
            )
        )

    def update(self, dt: float) -> None:
        for ripple in self.ripples:
            ripple.update(dt)
        self.ripples = [r for r in self.ripples if r.life > 0]

    def draw(self, surface: pygame.Surface) -> None:
        for ripple in self.ripples:
            ripple.draw(surface)


class Background:
    """Fundo tecnológico estático com um brilho atmosférico animado."""

    def __init__(self, size: tuple[int, int], spacing: int = 44) -> None:
        self.size = size
        self.spacing = spacing
        self.layer = self._build(size, spacing)

    @staticmethod
    def _build(size: tuple[int, int], spacing: int) -> pygame.Surface:
        layer = pygame.Surface(size)
        layer.fill(COLORS["background"])
        w, h = size
        grid = (*COLORS["surface"], 120)

        overlay = pygame.Surface(size, pygame.SRCALPHA)
        for x in range(0, w, spacing):
            pygame.draw.line(overlay, grid, (x, 0), (x, h), 1)
        for y in range(0, h, spacing):
            pygame.draw.line(overlay, grid, (0, y), (w, y), 1)
        layer.blit(overlay, (0, 0))

        # Pontos de luz discretos nas interseções da grade.
        for x in range(0, w, spacing):
            for y in range(0, h, spacing):
                if random.random() < 0.12:
                    pygame.draw.circle(layer, COLORS["surface"], (x, y), 2)
        return layer

    def draw(self, surface: pygame.Surface, elapsed: float) -> None:
        surface.blit(self.layer, (0, 0))
        w, h = self.size
        sweep_x = (elapsed * 45) % (w + 300) - 150
        glow = pygame.Surface((300, h), pygame.SRCALPHA)
        glow.fill((*COLORS["primary"], 10))
        surface.blit(glow, (int(sweep_x), 0), special_flags=pygame.BLEND_RGBA_ADD)


class ScreenShake:
    """Pequeno tremor de câmera para impactos."""

    def __init__(self) -> None:
        self.amount = 0.0
        self.offset = pygame.Vector2(0, 0)

    def add(self, amount: float) -> None:
        self.amount = min(18.0, self.amount + amount)

    def update(self, dt: float) -> None:
        self.amount = max(0.0, self.amount - 32.0 * dt)
        if self.amount <= 0:
            self.offset = pygame.Vector2(0, 0)
            return
        self.offset = pygame.Vector2(
            random.uniform(-self.amount, self.amount),
            random.uniform(-self.amount, self.amount),
        )


def draw_pointer(
    surface: pygame.Surface,
    position: tuple[float, float] | pygame.Vector2,
    strength: float,
    color: tuple[int, int, int] = COLORS["secondary"],
) -> None:
    """Mira circular que acompanha a mão/mouse."""
    x, y = position
    radius = int(12 + 8 * max(0.0, min(1.0, strength)))
    draw_glow(surface, (x, y), radius * 3, color, 0.5)

    # Uma camada alfa isolada garante que as transparências funcionem
    # mesmo quando a superfície de destino não tem canal alfa.
    layer = pygame.Surface((radius * 2 + 30, radius * 2 + 30), pygame.SRCALPHA)
    center = (layer.get_width() // 2, layer.get_height() // 2)
    pygame.draw.circle(layer, (*color, 200), center, radius, 2)
    pygame.draw.circle(layer, COLORS["text"], center, 2)

    # Quatro marcas curtas ao redor da mira.
    for angle in range(0, 360, 90):
        rad = math.radians(angle)
        inner = radius + 5
        outer = radius + 12
        start = (center[0] + math.cos(rad) * inner, center[1] + math.sin(rad) * inner)
        end = (center[0] + math.cos(rad) * outer, center[1] + math.sin(rad) * outer)
        pygame.draw.line(layer, (*color, 150), start, end, 2)

    surface.blit(layer, layer.get_rect(center=(round(x), round(y))))
