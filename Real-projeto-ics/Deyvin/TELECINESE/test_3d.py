import math
import pygame
from OpenGL.GL import *
from OpenGL.GLU import *

VERTICES = (
    (1, -1, -1), (1, 1, -1),
    (-1, 1, -1), (-1, -1, -1),
    (1, -1, 1), (1, 1, 1),
    (-1, -1, 1), (-1, 1, 1),
)

EDGES = (
    (0, 1), (1, 2), (2, 3), (3, 0),
    (4, 5), (5, 7), (7, 6), (6, 4),
    (0, 4), (1, 5), (2, 7), (3, 6),
)


class Renderer3D:
    def __init__(self, width=1200, height=720):
        self.width = width
        self.height = height
        self.angle_x = 20
        self.angle_y = 30
        self.time = 0

    def draw_cube(self):
        self.time += 0.025

        glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT)
        glEnable(GL_DEPTH_TEST)

        glMatrixMode(GL_PROJECTION)
        glLoadIdentity()
        gluPerspective(
            45,
            self.width / max(1, self.height),
            0.1,
            50
        )

        glMatrixMode(GL_MODELVIEW)
        glLoadIdentity()
        glTranslatef(0, 0, -6)

        glRotatef(self.angle_x, 1, 0, 0)
        glRotatef(self.angle_y, 0, 1, 0)

        # Configurar largura de linha ANTES de glBegin (não dentro do bloco)
        glLineWidth(1)

        self._draw_edges()

    def _draw_edges(self):
        glBegin(GL_LINES)
        for edge in EDGES:
            # Calcular profundidade média desta aresta (Z médio dos seus vértices)
            z_avg = sum(VERTICES[vertex][2] for vertex in edge) / 2.0
            # Mapear Z de -1 (frente) a 1 (tras) para intensidade de cor
            # Frente (Z=-1): intensidade 1.0, Tras (Z=1): intensidade 0.0
            intensity = (1.0 - z_avg) / 2.0
            # Aplicar cor variada BASEADA NA PROFUNDIDADEDENTRO de glBegin/glEnd
            # Isso funciona desde que glLineWidth NÃO seja chamado dentro do bloco
            glColor3f(0.0, 0.7 + intensity * 0.3, 1.0)
            for vertex in edge:
                glVertex3fv(VERTICES[vertex])
        glEnd()

    def rotate(self, movement_x, movement_y):
        self.angle_y += movement_x
        self.angle_x += movement_y


def main():
    pygame.init()
    display = (800, 600)
    pygame.display.set_mode(display, pygame.DOUBLEBUF | pygame.OPENGL)
    pygame.display.set_caption("TELECINESE · Teste 3D - Cube Holographic")

    renderer = Renderer3D(width=display[0], height=display[1])
    clock = pygame.time.Clock()

    running = True
    while running:
        dt = clock.tick(60) / 1000.0  # delta time em segundos

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False

        # Atualiza rotação suave e elegante em FPS-independent speed
        renderer.angle_x += 12 * dt  # 12 graus por segundo em X
        renderer.angle_y += 18 * dt  # 18 graus por segundo em Y

        renderer.draw_cube()
        pygame.display.flip()

    pygame.quit()


if __name__ == "__main__":
    main()