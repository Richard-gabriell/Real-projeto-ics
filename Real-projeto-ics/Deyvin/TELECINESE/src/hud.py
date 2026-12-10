"""Interface (HUD) do TELECINESE: título, status, FPS e instruções."""

from __future__ import annotations

import math

import pygame

from effects import COLORS

if not pygame.font.get_init():
    pygame.font.init()


def _font(size: int, bold: bool = False) -> pygame.font.Font:
    try:
        return pygame.font.SysFont("Segoe UI, Consolas, Arial", size, bold=bold)
    except Exception:
        return pygame.font.Font(None, size)


class HUD:
    """Desenha as informações da partida sobre a cena."""

    def __init__(self) -> None:
        self.title_font = _font(30, bold=True)
        self.label_font = _font(15, bold=True)
        self.small_font = _font(13)
        self.hint_font = _font(12)

    def draw(self, surface: pygame.Surface, state: dict) -> None:
        width, height = surface.get_size()
        fps = state.get("fps", 0.0)
        status = state.get("status", "")
        source = state.get("source", "mouse")
        grabbed = state.get("grabbed", False)
        elapsed = state.get("elapsed", 0.0)

        # Painel do título.
        panel = pygame.Surface((330, 74), pygame.SRCALPHA)
        panel.fill((*COLORS["surface"], 210))
        pygame.draw.rect(panel, (*COLORS["secondary"], 160), (0, 0, 330, 2))
        surface.blit(panel, (18, 18))

        title = self.title_font.render("TELECINESE", True, COLORS["text"])
        surface.blit(title, (32, 25))
        subtitle = self.small_font.render(
            "CONTROLE POR GESTOS · BLACK & ELECTRIC BLUE",
            True,
            COLORS["secondary"],
        )
        surface.blit(subtitle, (33, 63))

        # Status e FPS no canto superior direito.
        status_text = self.label_font.render(
            f"{source.upper()}  ·  {status}", True, COLORS["text"]
        )
        status_bg = pygame.Surface((status_text.get_width() + 24, 34), pygame.SRCALPHA)
        status_bg.fill((*COLORS["surface"], 210))
        pygame.draw.rect(
            status_bg,
            (*(COLORS["secondary"] if grabbed else COLORS["primary"]), 190),
            (0, 0, status_bg.get_width(), 2),
        )
        sx = width - status_bg.get_width() - 18
        surface.blit(status_bg, (sx, 18))
        surface.blit(status_text, (sx + 12, 27))
        fps_text = self.small_font.render(f"{fps:5.1f} FPS", True, COLORS["secondary"])
        surface.blit(fps_text, (width - fps_text.get_width() - 20, 60))

        # Barra de "energia"/conexão: pulsa enquanto segura um objeto.
        bar_x, bar_y, bar_w, bar_h = 18, 104, 220, 8
        pygame.draw.rect(surface, COLORS["surface"], (bar_x, bar_y, bar_w, bar_h))
        pulse = 0.65 + 0.35 * math.sin(elapsed * 5.0) if grabbed else 0.45
        fill_w = int(bar_w * (pulse if grabbed else 0.22))
        pygame.draw.rect(surface, COLORS["primary"], (bar_x, bar_y, fill_w, bar_h))
        if fill_w > 0:
            pygame.draw.rect(
                surface,
                COLORS["secondary"],
                (bar_x, bar_y, max(2, fill_w // 5), bar_h),
            )
        label = self.hint_font.render(
            "ENERGIA TELECINÉTICA" if grabbed else "AGUARDANDO PINÇA",
            True,
            COLORS["text"],
        )
        surface.blit(label, (bar_x, bar_y + 12))

        # Rodapé com atalhos.
        hints = (
            "PINCE / CLIQUE E SEGURE  PEGAR   ·   "
            "R  REINICIAR   ·   C  CÂMERA   ·   F  TELA CHEIA   ·   "
            "P  PRÉVIA   ·   ESC  SAIR"
        )
        hint = self.hint_font.render(hints, True, COLORS["text"])
        footer = pygame.Surface((width, 34), pygame.SRCALPHA)
        footer.fill((*COLORS["background"], 200))
        pygame.draw.line(footer, (*COLORS["primary"], 150), (0, 0), (width, 0))
        surface.blit(footer, (0, height - 34))
        surface.blit(hint, (20, height - 24))

    def draw_camera_preview(
        self,
        surface: pygame.Surface,
        frame: tuple[bytes, int, int],
        topleft: tuple[int, int] = (20, 150),
        size: tuple[int, int] = (240, 180),
    ) -> None:
        """Mostra a imagem da webcam em um cantinho da tela (tecla P)."""
        data, w, h = frame
        try:
            image = pygame.image.frombuffer(data, (w, h), "RGB")
            image = pygame.transform.smoothscale(image, size)
        except Exception:
            return

        x, y = topleft
        panel = pygame.Surface((size[0], size[1] + 24), pygame.SRCALPHA)
        panel.fill((*COLORS["surface"], 190))
        pygame.draw.rect(panel, (*COLORS["secondary"], 180),
                         (0, 0, size[0], size[1] + 24), 1)
        surface.blit(panel, (x, y))
        surface.blit(image, (x, y))
        caption = self.hint_font.render("PREVIEW DA CÂMERA", True, COLORS["text"])
        surface.blit(caption, (x + 8, y + size[1] + 5))
