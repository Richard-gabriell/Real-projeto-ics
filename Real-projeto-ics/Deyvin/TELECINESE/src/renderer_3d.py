"""Renderer 3D do TELECINESE (em construção)."""


import pygame
from pygame.locals import DOUBLEBUF, OPENGL
from OpenGL.GL import *
from OpenGL.GLU import *


VERTICES = (
    (1, -1, -1),
    (1, 1, -1),
    (-1, 1, -1),
    (-1, -1, -1),
    (1, -1, 1),
    (1, 1, 1),
    (-1, -1, 1),
    (-1, 1, 1),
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

    def draw_cube(self):
        glClear(GL_DEPTH_BUFFER_BIT)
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
            # Calcular profundidade média da aresta para diferenciar frente/tras
            z_avg = sum(VERTICES[vertex][2] for vertex in edge) / 2.0
            # Mapear Z de -1 (frente) a 1 (tras) para intensidade de cor
            # Frente (Z=-1): cor mais clara, Tras (Z=1): mais escura
            intensity = (1.0 - z_avg) / 2.0  # 1.0 = frente, 0.0 = tras
            # Aplicar cor variada BASEADA NA PROFUNDIDADE DENTRO de glBegin/glEnd
            # Isso funciona desde que glLineWidth NÃO seja chamado dentro do bloco
            glColor3f(0.0, 0.7 + intensity * 0.3, 1.0)
            for vertex in edge:
                glVertex3fv(VERTICES[vertex])
        glEnd()

    def rotate(self, movement_x, movement_y):
        self.angle_y += movement_x
        self.angle_x += movement_y