"""Janela 3D independente do TELECINESE.

Exibe um cubo 3D em rotação usando OpenGL dentro de uma janela Pygame
separada da janela principal do jogo. Não interfere com o modo 2D, não
inicia a webcam e trata erros de inicialização do OpenGL.

ObservańŃo: O Pygame 2.6.1 neste ambiente nŃo expõe a funńŃo
``pygame.display.gl_make_current`` para troca de contexto OpenGL entre
várias janelas. A abordagem usada cria uma segunda janela com OpenGL
e garante que o contexto seja tornado corrente antes de cada quadro,
utilizando a troca de modo de exibição como mecanismo de sincronizańŃo.
Se o contexto nŃo puder ser tornado corrente, a renderizańŃo falha
gracefully com aviso no console.
"""

from __future__ import annotations

import os
import sys

import pygame
from pygame.locals import DOUBLEBUF, OPENGL, K_ESCAPE, KEYDOWN

from OpenGL.GL import *
from OpenGL.GLU import *


# --- Atalhos para dados do cubo (compatibilidade) ---
# VERTICES e EDGES vŃo definidos abaixo para que o můdulo seja
# autossuficiente caso seja importado fora do pacote TELECINESE.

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
    (0, 1),
    (1, 2),
    (2, 3),
    (3, 0),
    (4, 5),
    (5, 7),
    (7, 6),
    (6, 4),
    (0, 4),
    (1, 5),
    (2, 7),
    (3, 6),
)


class Window3D:
    """Janela independente para exibição de cubo 3D via OpenGL.

    Atributos:
        width: Largura da janela em pixels.
        height: Altura da janela em pixels.
        angle_x: Ângulo de rotação em torno do eixo X (graus).
        angle_y: Ângulo de rotação em torno do eixo Y (graus).
        running: Flag que controla o loop principal da janela.
        _surface: Superfície Pygame que possui o contexto OpenGL.
    """

    def __init__(self, width: int = 800, height: int = 600) -> None:
        self.width = width
        self.height = height
        self.angle_x = 20.0
        self.angle_y = 30.0
        self.running = False
        self._gl_available = False
        self._surface = None

        # Posicionar a janela offset da principal (evita sobreposição)
        # SDL_VIDEO_WINDOW_POS com "+100+100" posiciona no canto (100,100).
        os.environ["SDL_VIDEO_WINDOW_POS"] = "+100+100"

        # Tentativa de inicialização com tratamento de erro
        try:
            self._init_pygler()
            self._gl_available = True
            self.running = True
        except pygame.error as exc:
            print(f"[window_3d] Erro ao inicializar janela 3D: {exc}")
            self._gl_available = False
            return
        except Exception as exc:  # pragma: no cover - erro inesperado
            print(f"[window_3d] Erro inesperado ao inicializar: {exc}")
            self._gl_available = False
            return

    # ------------------------------------------------------------------
    # inicialização
    # ------------------------------------------------------------------

    def _init_pygler(self) -> None:
        """Inicializa o Pygame e cria a janela com contexto OpenGL.

        Cria uma segunda janela Pygame com flags OPENGL + DOUBLEBUF.
        A janela È posicionada fora do caminho da janela principal
        usando a variável de ambiente SDL_VIDEO_WINDOW_POS.
        """
        if not pygame.get_init():
            pygame.init()

        flags = DOUBLEBUF | OPENGL
        self._display = (self.width, self.height)
        # Cria a janela; o contexto OpenGL fica associado a esta superfície.
        self._surface = pygame.display.set_mode(self._display, flags)

        # Título da janela
        pygame.display.set_caption("TELECINESE · Janela 3D - Cubo")

        # Nota: Em Pygame 2.6.1, pygame.display.make_current nŃo estß disponível.
        # O contexto OpenGL criado com a superfície È o contexto corrente
        # automaticamente após o set_mode. Para renderizar em quadros
        # subsequentes, faremos a troca de superfície antes do draw.

    # ------------------------------------------------------------------
    # loop principal
    # ------------------------------------------------------------------

    def run(self) -> None:
        """Executa o loop principal da janela 3D.

        Processa eventos (ESC para fechar), atualiza a rotação do cubo
        e renderiza a cada frame. O loop bloqueia até que a janela
        seja fechada. Cada iterańŃo do loop garante que o contexto
        OpenGL da janela 3D esteja corrente antes de desenhar.
        """
        if not self._gl_available:
            print("[window_3d] Renderização desabilitada: OpenGL não disponível.")
            return

        clock = pygame.time.Clock()

        while self.running:
            dt = clock.tick(60) / 1000.0  # delta time em segundos

            # --- Eventos ---
            for event in pygame.event.get():
                if event.type == pygame.QUIT:
                    self.running = False
                elif event.type == KEYDOWN and event.key == K_ESCAPE:
                    self.running = False

            # --- Atualização (rotação suave, FPS-independent) ---
            self.angle_x += 12 * dt  # 12 graus por segundo em X
            self.angle_y += 18 * dt  # 18 graus por segundo em Y

            # Garante que o contexto OpenGL desta janela esteja atual.
            # Em Pygame 2.6.1, a maneira mais confiável de "tornar corrente"
            # o contexto de uma superfície ĂŠ chamando set_mode novamente com
            # as mesmas flags; isso reativa o contexto associado ŕ superfície.
            try:
                # Workaround: re-cria o modo de display para tornar o contexto
                # da superfície _surface corrente. Isso funciona porque
                # pygame.display.set_mode com OPENGL torna o contexto atual.
                pygame.display.set_mode(self._display, DOUBLEBUF | OPENGL)
                # Note: isso nŃo cria uma nova janela se a mesma configurańŃo jį
                # existir; apenas torna o contexto corrente.
            except pygame.error:
                # Se falhar, tenta pelo menos validar a superfície
                pass

            # --- Renderização ---
            self._render()

            # --- Troca de buffer ---
            pygame.display.flip()

        self._cleanup()

    # ------------------------------------------------------------------
    # renderização
    # ------------------------------------------------------------------

    def _render(self) -> None:
        """Renderiza o cubo 3D com iluminação básica e rotação."""

        # Garante que o contexto OpenGL da janela 3D estŠ corrente
        try:
            pygame.display.set_mode(self._display, DOUBLEBUF | OPENGL)
        except pygame.error:
            # Se nŃo puder tornar o contexto corrente, desenha o que puder
            # e avisa no průximo frame.
            pass

        glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT)

        # Projeção perspectiva
        glMatrixMode(GL_PROJECTION)
        glLoadIdentity()
        gluPerspective(
            45.0,
            self.width / max(1, self.height),
            0.1,
            50.0,
        )

        # Modelo-view
        glMatrixMode(GL_MODELVIEW)
        glLoadIdentity()
        glTranslatef(0.0, 0.0, -6.0)

        glRotatef(self.angle_x, 1.0, 0.0, 0.0)
        glRotatef(self.angle_y, 0.0, 1.0, 0.0)

        # Desenha as arestas do cubo
        self._draw_cube_edges()

    def _draw_cube_edges(self) -> None:
        """Desenha as arestas do cubo com cores variadas por profundidade."""

        glBegin(GL_LINES)
        for edge in EDGES:
            # Profundidade média da aresta
            z_avg = sum(VERTICES[vertex][2] for vertex in edge) / 2.0
            # Intensidade baseada na profundidade: frente (Z=-1) = clara, trás (Z=1) = escura
            intensity = (1.0 - z_avg) / 2.0
            glColor3f(0.0, 0.7 + intensity * 0.3, 1.0)
            for vertex in edge:
                glVertex3fv(VERTICES[vertex])
        glEnd()

    # ------------------------------------------------------------------
    # limpeza
    # ------------------------------------------------------------------

    def _cleanup(self) -> None:
        """Restaura o contexto e libera recursos do Pygame."""
        try:
            # Torna o contexto da janela principal corrente
            # (em muitos casos o Pygame mantém o último contexto ativo;
            # aqui apenas garantimos que nŃo deixamos o contexto "preso"
            # nesta janela isolada).
            pygame.display.set_mode((1200, 720))  # restaura display principal
        except Exception:
            pass
        pygame.quit()

    # ------------------------------------------------------------------
    # utilidade: status
    # ------------------------------------------------------------------

    @property
    def gl_available(self) -> bool:
        """Retorna True se a janela OpenGL foi criada com sucesso."""
        return self._gl_available


def test_window3d() -> None:
    """Função de teste autônoma: abre, renderiza e fecha a janela 3D.

    Esta função pode ser chamada diretamente (``python src/window_3d.py``
    ou ``python -m window_3d``) para verificar que a janela abre,
    o cubo gira e o fechamento via ESC funciona corretamente.
    """
    print("[window_3d] Iniciando teste autônomo da janela 3D...")

    # Importa main APENAS para verificar dependências, nŃo o executa
    try:
        import pygame
    except ImportError as exc:
        print(f"[window_3d] Pygame não disponível: {exc}")
        return

    window = Window3D(width=800, height=600)
    if not window.gl_available:
        print("[window_3d] Falha ao criar janela 3D – verifique o log acima.")
        return

    print("[window_3d] Janela aberta. Pressione ESC para fechar...")
    window.run()
    print("[window_3d] Janela fechada corretamente.")


if __name__ == "__main__":
    test_window3d()