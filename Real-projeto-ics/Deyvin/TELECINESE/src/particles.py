"""Sistema de partículas para rastros, explosões e faíscas."""

from __future__ import annotations

import math
import random
from dataclasses import dataclass

import pygame

from effects import COLORS, draw_glow

MAX_PARTICLES = 700


@dataclass
class Particle:
    position: pygame.Vector2
    velocity: pygame.Vector2
    life: float
    max_life: float
    radius: float
    color: tuple[int, int, int]

    def update(self, dt: float) -> None:
        self.position += self.velocity * dt
        self.velocity *= max(0.0, 1.0 - 1.8 * dt)
        self.velocity.y += 60.0 * dt
        self.life -= dt

    def draw(self, surface: pygame.Surface) -> None:
        if self.life <= 0:
            return
        t = max(0.0, self.life / self.max_life)
        radius = max(1, int(self.radius * (0.35 + 0.65 * t)))
        draw_glow(surface, self.position, radius * 3, self.color, 0.25 * t)

        # Esmaece misturando com o fundo: evita criar uma Surface por partícula.
        faded = tuple(
            int(c * t + bg * (1.0 - t))
            for c, bg in zip(self.color, COLORS["background"])
        )
        pygame.draw.circle(
            surface,
            faded,
            (int(self.position.x), int(self.position.y)),
            radius,
        )


class ParticleSystem:
    """Gerencia, atualiza e desenha todas as partículas ativas."""

    def __init__(self, capacity: int = MAX_PARTICLES) -> None:
        self.capacity = capacity
        self.particles: list[Particle] = []

    def clear(self) -> None:
        self.particles.clear()

    def _add(self, particle: Particle) -> None:
        if len(self.particles) >= self.capacity:
            self.particles.pop(0)
        self.particles.append(particle)

    def trail(
        self,
        position: tuple[float, float] | pygame.Vector2,
        color: tuple[int, int, int] = COLORS["secondary"],
        amount: int = 2,
    ) -> None:
        """Pequenas faíscas que seguem o ponto de pegada."""
        for _ in range(amount):
            angle = random.uniform(0, math.tau)
            speed = random.uniform(10, 55)
            life = random.uniform(0.25, 0.55)
            self._add(
                Particle(
                    position=pygame.Vector2(position)
                    + pygame.Vector2(random.uniform(-4, 4), random.uniform(-4, 4)),
                    velocity=pygame.Vector2(math.cos(angle), math.sin(angle)) * speed,
                    life=life,
                    max_life=life,
                    radius=random.uniform(1.5, 3.5),
                    color=color,
                )
            )

    def burst(
        self,
        position: tuple[float, float] | pygame.Vector2,
        color: tuple[int, int, int] = COLORS["primary"],
        amount: int = 22,
        power: float = 190.0,
    ) -> None:
        """Explosão radial usada ao soltar ou em colisões."""
        for _ in range(amount):
            angle = random.uniform(0, math.tau)
            speed = random.uniform(power * 0.25, power)
            life = random.uniform(0.35, 0.9)
            self._add(
                Particle(
                    position=pygame.Vector2(position),
                    velocity=pygame.Vector2(math.cos(angle), math.sin(angle)) * speed,
                    life=life,
                    max_life=life,
                    radius=random.uniform(2, 5),
                    color=random.choice((color, COLORS["secondary"], COLORS["text"])),
                )
            )

    def update(self, dt: float) -> None:
        for particle in self.particles:
            particle.update(dt)
        self.particles = [p for p in self.particles if p.life > 0]

    def draw(self, surface: pygame.Surface) -> None:
        for particle in self.particles:
            particle.draw(surface)
