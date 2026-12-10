"""Física dos objetos telecinéticos.

Corpos circulares com gravidade, arrasto, colisões elásticas e uma "força de
pegada" que atrai o objeto até o ponto indicado pela mão/mouse. Ao soltar, a
velocidade acumulada vira o arremesso.
"""

from __future__ import annotations

import random
from dataclasses import dataclass

import pygame

from effects import COLORS, draw_glow

GRAVITY = 420.0        # px/s²
AIR_DRAG = 0.35        # por segundo
SPRING = 26.0          # rigidez da pegada
GRAB_DAMPING = 7.0     # amortecimento enquanto segurado
RESTITUTION = 0.68     # bounce nas paredes
COLLISION_RESTITUTION = 0.55

BODY_COLORS = (
    COLORS["primary"],
    COLORS["secondary"],
    COLORS["text"],
)


@dataclass
class Body:
    position: pygame.Vector2
    velocity: pygame.Vector2
    radius: float
    color: tuple[int, int, int]
    mass: float = 1.0
    grabbed: bool = False
    spin: float = 0.0

    @classmethod
    def create(cls, bounds: tuple[int, int]) -> "Body":
        width, height = bounds
        radius = random.uniform(18, 38)
        return cls(
            position=pygame.Vector2(
                random.uniform(radius + 20, max(radius + 21, width - radius - 20)),
                random.uniform(60, max(61, height * 0.55)),
            ),
            velocity=pygame.Vector2(random.uniform(-90, 90), random.uniform(-30, 30)),
            radius=radius,
            color=random.choice(BODY_COLORS),
            mass=radius / 25.0,
            spin=random.uniform(-1.5, 1.5),
        )

    def draw(self, surface: pygame.Surface) -> None:
        x, y = self.position
        glow_color = COLORS["secondary"] if self.grabbed else self.color
        draw_glow(surface, self.position, self.radius * 2.2, glow_color,
                  0.85 if self.grabbed else 0.45)

        pygame.draw.circle(surface, COLORS["surface"], (x, y), int(self.radius) + 3)
        pygame.draw.circle(surface, self.color, (x, y), int(self.radius))
        pygame.draw.circle(
            surface,
            COLORS["background"],
            (x, y),
            int(self.radius),
            width=2,
        )

        # Brilho na superfície (camada alfa própria).
        highlight = pygame.Surface((int(self.radius * 2) + 4,) * 2, pygame.SRCALPHA)
        pygame.draw.circle(
            highlight,
            (*COLORS["text"], 90),
            (highlight.get_width() // 2, highlight.get_height() // 2),
            max(2, int(self.radius * 0.22)),
        )
        surface.blit(
            highlight,
            highlight.get_rect(
                center=(
                    int(x - self.radius * 0.25),
                    int(y - self.radius * 0.3),
                )
            ),
        )
        if self.grabbed:
            pygame.draw.circle(
                surface,
                COLORS["text"],
                (x, y),
                int(self.radius) + 8,
                width=1,
            )


class PhysicsWorld:
    """Conjunto de corpos e a simulação que os move."""

    def __init__(self, bounds: tuple[int, int], body_count: int = 11) -> None:
        self.bounds = pygame.Vector2(bounds)
        self.bodies: list[Body] = []
        self.reset(body_count)

    def reset(self, body_count: int = 11) -> None:
        self.bodies = [Body.create(tuple(self.bounds)) for _ in range(body_count)]

    def resize(self, bounds: tuple[int, int]) -> None:
        self.bounds = pygame.Vector2(bounds)

    def body_at(self, point: pygame.Vector2, extra: float = 10.0) -> Body | None:
        """Retorna o corpo mais próximo do ponto, dentro do raio + ``extra``."""
        best: Body | None = None
        best_distance = float("inf")
        for body in self.bodies:
            distance = body.position.distance_to(point)
            if distance <= body.radius + extra and distance < best_distance:
                best, best_distance = body, distance
        return best

    def update(
        self,
        dt: float,
        grab_point: pygame.Vector2 | None = None,
    ) -> list[pygame.Vector2]:
        """Avança a simulação e devolve os pontos de colisões relevantes."""
        impacts: list[pygame.Vector2] = []
        width, height = self.bounds

        for body in self.bodies:
            if body.grabbed and grab_point is not None:
                # Mola amortecida puxando o corpo até a ponta dos dedos.
                force = (grab_point - body.position) * SPRING * body.mass
                force -= body.velocity * GRAB_DAMPING * body.mass
                body.velocity += force * dt
            else:
                body.grabbed = False
                body.velocity.y += GRAVITY * dt
                body.velocity *= max(0.0, 1.0 - AIR_DRAG * dt)

            body.position += body.velocity * dt

            # Paredes
            if body.position.x - body.radius < 0:
                body.position.x = body.radius
                if body.velocity.x < -60:
                    impacts.append(body.position.copy())
                body.velocity.x = abs(body.velocity.x) * RESTITUTION
            elif body.position.x + body.radius > width:
                body.position.x = width - body.radius
                if body.velocity.x > 60:
                    impacts.append(body.position.copy())
                body.velocity.x = -abs(body.velocity.x) * RESTITUTION

            if body.position.y - body.radius < 0:
                body.position.y = body.radius
                if body.velocity.y < -60:
                    impacts.append(body.position.copy())
                body.velocity.y = abs(body.velocity.y) * RESTITUTION
            elif body.position.y + body.radius > height:
                body.position.y = height - body.radius
                if body.velocity.y > 120:
                    impacts.append(body.position.copy())
                body.velocity.y = -abs(body.velocity.y) * RESTITUTION
                body.velocity.x *= 0.94  # atrito com o "chão"

        self._resolve_collisions(impacts)
        return impacts

    def _resolve_collisions(self, impacts: list[pygame.Vector2]) -> None:
        for i, a in enumerate(self.bodies):
            for b in self.bodies[i + 1 :]:
                delta = b.position - a.position
                distance = delta.length()
                minimum = a.radius + b.radius
                if distance <= 1e-5 or distance >= minimum:
                    continue

                normal = delta / distance
                overlap = minimum - distance
                inv_a = 1.0 / a.mass
                inv_b = 1.0 / b.mass
                total_inv = inv_a + inv_b

                # Separa os corpos proporcionalmente à massa.
                a.position -= normal * overlap * (inv_a / total_inv)
                b.position += normal * overlap * (inv_b / total_inv)

                relative = b.velocity - a.velocity
                speed = relative.dot(normal)
                if speed >= 0:
                    continue
                impulse = -(1.0 + COLLISION_RESTITUTION) * speed / total_inv
                a.velocity -= normal * impulse * inv_a
                b.velocity += normal * impulse * inv_b
                if abs(speed) > 130:
                    impacts.append((a.position + b.position) / 2)

    def draw(self, surface: pygame.Surface) -> None:
        for body in self.bodies:
            body.draw(surface)

    # Liga/desliga a pegada ao pegar um corpo.
    @staticmethod
    def grab(body: Body) -> None:
        body.grabbed = True

    @staticmethod
    def release(body: Body) -> None:
        body.grabbed = False
