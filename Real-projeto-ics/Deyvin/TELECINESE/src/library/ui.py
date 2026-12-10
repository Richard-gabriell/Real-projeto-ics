"""Interface visual da Biblioteca de Figuras 3D (painel profissional).

Painel lateral integrado na janela principal do Pygame, com:
- Lista de categorias
- Grade de miniaturas/cards
- Selecao por mouse e por gesto (Interaction)
- Estado da figura selecionada e acao de inserir

Nao altera logica de dados/modelos. Apenas visual e interacao de UI.
"""

from __future__ import annotations

import math
import os
from typing import Optional

import pygame

try:
    from effects import THEME
except ImportError:
    from ..effects import THEME

from .demo_data import load_demo_categories, load_demo_figures
from .models import Figure, LibraryState


# --- Layout constants ---
PANEL_MARGIN = 40
SIDEBAR_WIDTH = 150
CARD_W = 132
CARD_H = 148
CARD_THUMB = 88
CARD_GAP = 12
GRID_COLS = 2


def _font(size=13, bold=False):
    try:
        return pygame.font.SysFont("Segoe UI, Arial, Consolas", size, bold=bold)
    except Exception:
        return pygame.font.Font(None, size)


class LibraryUI:
    """UI da biblioteca integrada a janela principal (overlay/painel lateral)."""

    def __init__(self, screen_size: tuple[int, int], on_select=None, on_open=None) -> None:
        self.screen_size = screen_size
        self.state = LibraryState()
        self._load_demo_data()

        self.on_select = on_select
        self.on_open = on_open

        self._hover_category: Optional[str] = None
        self._hover_figure_id: Optional[str] = None
        self._pointer: tuple[float, float] = (0.0, 0.0)
        self._pinch_was_active = False

        self._thumb_cache: dict[str, pygame.Surface] = {}

        self._fonts_ready = False
        self._font_title: Optional[pygame.font.Font] = None
        self._font_label: Optional[pygame.font.Font] = None
        self._font_small: Optional[pygame.font.Font] = None
        self._font_tiny: Optional[pygame.font.Font] = None

        # animacao de abertura
        self._open_progress = 1.0
        self._open_target = 1.0

    # ------------------------------------------------------------------
    # Dados
    # ------------------------------------------------------------------
    def _load_demo_data(self) -> None:
        self.state.figures = load_demo_figures()
        self.state.categories = load_demo_categories(self.state.figures)
        self.state.active_category = "Todas"
        self.state.selected_figure = None

    @property
    def selected_figure(self) -> Optional[Figure]:
        return self.state.selected_figure

    @property
    def opened_figure(self) -> Optional[Figure]:
        return self.state.opened_figure

    def select_figure(self, figure: Optional[Figure], source: str = "mouse") -> None:
        self.state.selected_figure = figure
        if figure is None:
            self.state.status_message = "Selecao limpa."
        else:
            self.state.status_message = f"Figura selecionada: {figure.name} ({figure.category})"
        if callable(self.on_select):
            self.on_select(figure, source)

    def open_selected_figure(self, source: str = "mouse") -> Optional[Figure]:
        fig = self.state.selected_figure
        if fig is None:
            self.state.status_message = "Nenhuma figura selecionada para inserir."
            return None
        self.state.opened_figure = fig
        self.state.status_message = f"Modelo inserido na cena: {fig.name}"
        if callable(self.on_open):
            self.on_open(fig, source)
        return fig

    def resize(self, screen_size: tuple[int, int]) -> None:
        self.screen_size = screen_size

    def set_open(self, is_open: bool) -> None:
        self._open_target = 1.0 if is_open else 0.0

    def tick(self, dt: float) -> None:
        speed = 8.0
        diff = self._open_target - self._open_progress
        if abs(diff) < 0.01:
            self._open_progress = self._open_target
        else:
            self._open_progress += diff * min(1.0, dt * speed)

    @property
    def open_progress(self) -> float:
        return self._open_progress

    # ------------------------------------------------------------------
    # Fontes
    # ------------------------------------------------------------------
    def _ensure_fonts(self) -> None:
        if self._fonts_ready:
            return
        if not pygame.font.get_init():
            pygame.font.init()
        self._font_title = _font(18, bold=True)
        self._font_label = _font(13, bold=True)
        self._font_small = _font(12)
        self._font_tiny = _font(11)
        self._fonts_ready = True

    # ------------------------------------------------------------------
    # Layout
    # ------------------------------------------------------------------
    def _panel_rect(self) -> pygame.Rect:
        w, h = self.screen_size
        left = 10
        top = 56
        width = min(470, max(390, int(w * 0.34)))
        height = h - top - 36
        slide = int((1.0 - self._open_progress) * (width + 24))
        return pygame.Rect(left - slide, top, width, height)

    def _category_rects(self) -> list[tuple[pygame.Rect, str]]:
        panel = self._panel_rect()
        x = panel.x + 16
        y = panel.y + 96
        rects: list[tuple[pygame.Rect, str]] = []
        for cat in self.state.categories:
            rect = pygame.Rect(x, y, SIDEBAR_WIDTH - 24, 32)
            rects.append((rect, cat))
            y += 38
        return rects

    def _visible_figures(self) -> list[Figure]:
        if self.state.active_category == "Todas":
            return list(self.state.figures)
        return [f for f in self.state.figures if f.category == self.state.active_category]

    def _card_rects(self) -> list[tuple[pygame.Rect, Figure]]:
        panel = self._panel_rect()
        start_x = panel.x + SIDEBAR_WIDTH + 24
        start_y = panel.y + 96
        rects: list[tuple[pygame.Rect, Figure]] = []
        figures = self._visible_figures()
        for i, fig in enumerate(figures):
            col = i % GRID_COLS
            row = i // GRID_COLS
            x = start_x + col * (CARD_W + CARD_GAP)
            y = start_y + row * (CARD_H + CARD_GAP)
            rect = pygame.Rect(x, y, CARD_W, CARD_H)
            if rect.bottom <= panel.bottom - 78:
                rects.append((rect, fig))
        return rects

    def _action_button_rect(self) -> pygame.Rect:
        panel = self._panel_rect()
        return pygame.Rect(panel.right - 176, panel.bottom - 44, 156, 30)

    # ------------------------------------------------------------------
    # Eventos (mouse)
    # ------------------------------------------------------------------
    def handle_event(self, event: pygame.event.Event) -> bool:
        if event.type == pygame.MOUSEMOTION:
            self._pointer = (float(event.pos[0]), float(event.pos[1]))
            self._update_hover()
            return True

        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            self._pointer = (float(event.pos[0]), float(event.pos[1]))
            if getattr(event, "clicks", 1) >= 2:
                clicked = self._hit_test_figure(self._pointer)
                if clicked is not None:
                    self.select_figure(clicked, source="mouse")
                    self.open_selected_figure(source="mouse")
                    return True
            return self._handle_click(self._pointer)

        return False

    def _update_hover(self) -> None:
        px, py = self._pointer
        self._hover_category = None
        self._hover_figure_id = None
        for rect, cat in self._category_rects():
            if rect.collidepoint(px, py):
                self._hover_category = cat
                return
        for rect, fig in self._card_rects():
            if rect.collidepoint(px, py):
                self._hover_figure_id = fig.id
                return

    def _hit_test_figure(self, pos: tuple[float, float]) -> Optional[Figure]:
        px, py = pos
        for rect, fig in self._card_rects():
            if rect.collidepoint(px, py):
                return fig
        return None

    def _handle_click(self, pos: tuple[float, float]) -> bool:
        px, py = pos
        panel = self._panel_rect()
        if not panel.collidepoint(px, py):
            return False

        action_rect = self._action_button_rect()
        if action_rect.collidepoint(px, py):
            self.open_selected_figure(source="mouse")
            return True

        for rect, cat in self._category_rects():
            if rect.collidepoint(px, py):
                self.state.active_category = cat
                self.state.status_message = f"Categoria: {cat}"
                return True

        clicked = self._hit_test_figure(pos)
        if clicked is not None:
            self.select_figure(clicked, source="mouse")
            return True
        return True

    # ------------------------------------------------------------------
    # Gestos
    # ------------------------------------------------------------------
    def update(self, interaction) -> None:
        """Atualiza ponteiro e selecao por gesto (pinça)."""
        if interaction is None:
            self._pinch_was_active = False
            return
        w, h = self.screen_size
        px = float(interaction.x) * w
        py = float(interaction.y) * h
        self._pointer = (px, py)
        self._update_hover()

        is_pinching = bool(getattr(interaction, "active", False)) and getattr(interaction, "source", "") == "mão"
        if is_pinching and not self._pinch_was_active:
            self._handle_gesture_pinch(self._pointer)
        self._pinch_was_active = is_pinching

    def _handle_gesture_pinch(self, pos: tuple[float, float]) -> bool:
        px, py = pos
        panel = self._panel_rect()
        if not panel.collidepoint(px, py):
            return False
        action_rect = self._action_button_rect()
        if action_rect.collidepoint(px, py):
            self.open_selected_figure(source="mão")
            return True
        for rect, cat in self._category_rects():
            if rect.collidepoint(px, py):
                self.state.active_category = cat
                self.state.status_message = f"Categoria: {cat}"
                return True
        clicked = self._hit_test_figure(pos)
        if clicked is not None:
            if self.state.selected_figure and self.state.selected_figure.id == clicked.id:
                self.open_selected_figure(source="mão")
            else:
                self.select_figure(clicked, source="mão")
            return True
        return True

    # ------------------------------------------------------------------
    # Render
    # ------------------------------------------------------------------
    def draw(self, surface: pygame.Surface) -> None:
        if self._open_progress <= 0.01:
            return
        self._ensure_fonts()
        panel = self._panel_rect()
        alpha = int(245 * max(0.0, min(1.0, self._open_progress)))

        panel_surf = pygame.Surface((panel.width, panel.height), pygame.SRCALPHA)
        panel_surf.fill((*THEME["panel"], alpha))
        pygame.draw.rect(panel_surf, (*THEME["border"], alpha), panel_surf.get_rect(), 1, border_radius=6)
        pygame.draw.rect(panel_surf, (*THEME["accent"], min(255, alpha)), (0, 0, panel.width, 3), border_radius=2)
        surface.blit(panel_surf, panel.topleft)

        old_clip = surface.get_clip()
        surface.set_clip(panel)
        self._draw_header(surface, panel)
        self._draw_categories(surface, panel)
        self._draw_cards(surface, panel)
        self._draw_footer(surface, panel)
        self._draw_pointer(surface)
        surface.set_clip(old_clip)

    def _draw_header(self, surface: pygame.Surface, panel: pygame.Rect) -> None:
        assert self._font_title and self._font_small and self._font_tiny
        title = self._font_title.render("BIBLIOTECA DE MODELOS", True, THEME["text"])
        surface.blit(title, (panel.x + 18, panel.y + 16))
        subtitle = self._font_tiny.render("Componentes 3D para arquitetura e modelagem", True, THEME["text_muted"])
        surface.blit(subtitle, (panel.x + 18, panel.y + 40))

        count_text = self._font_small.render(f"{len(self._visible_figures())} itens", True, THEME["text_muted"])
        badge = pygame.Rect(panel.right - count_text.get_width() - 28, panel.y + 18, count_text.get_width() + 16, 22)
        pygame.draw.rect(surface, THEME["panel_alt"], badge, border_radius=10)
        pygame.draw.rect(surface, THEME["border_soft"], badge, 1, border_radius=10)
        surface.blit(count_text, (badge.x + 8, badge.y + 4))

        hint = self._font_tiny.render("Clique: selecionar  |  Duplo clique/botao: inserir na cena", True, THEME["text_muted"])
        surface.blit(hint, (panel.x + 18, panel.y + 62))
        pygame.draw.line(surface, THEME["border_soft"], (panel.x + 14, panel.y + 82), (panel.right - 14, panel.y + 82), 1)

    def _draw_categories(self, surface: pygame.Surface, panel: pygame.Rect) -> None:
        assert self._font_label and self._font_small
        label = self._font_label.render("CATEGORIAS", True, THEME["text_muted"])
        surface.blit(label, (panel.x + 18, panel.y + 86))
        sep_x = panel.x + SIDEBAR_WIDTH + 8
        pygame.draw.line(surface, THEME["border_soft"], (sep_x, panel.y + 92), (sep_x, panel.bottom - 74), 1)

        for rect, cat in self._category_rects():
            is_active = cat == self.state.active_category
            is_hover = cat == self._hover_category
            bg = THEME["accent_soft"] if is_active else ((52, 58, 68) if is_hover else THEME["panel_2"])
            border = THEME["accent"] if (is_active or is_hover) else THEME["border_soft"]
            pygame.draw.rect(surface, bg, rect, border_radius=4)
            pygame.draw.rect(surface, border, rect, 1, border_radius=4)
            if is_active:
                pygame.draw.rect(surface, THEME["accent"], (rect.x, rect.y + 6, 3, rect.height - 12), border_radius=2)
            color = THEME["text"] if (is_active or is_hover) else THEME["text_muted"]
            text = self._font_small.render(cat, True, color)
            surface.blit(text, (rect.x + 12, rect.y + 8))

    def _draw_cards(self, surface: pygame.Surface, panel: pygame.Rect) -> None:
        assert self._font_label and self._font_small
        figures = self._visible_figures()
        if not figures:
            empty = self._font_label.render("Nenhuma figura nesta categoria.", True, THEME["text_muted"])
            surface.blit(empty, (panel.x + SIDEBAR_WIDTH + 40, panel.y + 130))
            return
        for rect, fig in self._card_rects():
            self._draw_card(surface, rect, fig)

    def _draw_card(self, surface: pygame.Surface, rect: pygame.Rect, fig: Figure) -> None:
        assert self._font_small and self._font_tiny
        is_selected = self.state.selected_figure is not None and self.state.selected_figure.id == fig.id
        is_hover = self._hover_figure_id == fig.id

        bg = (50, 58, 68) if is_selected else ((46, 52, 60) if is_hover else (42, 48, 56))
        border = THEME["accent"] if (is_selected or is_hover) else THEME["border_soft"]
        pygame.draw.rect(surface, bg, rect, border_radius=6)
        pygame.draw.rect(surface, border, rect, 1 if not is_selected else 2, border_radius=6)
        if is_selected:
            pygame.draw.rect(surface, THEME["accent"], (rect.x, rect.y, rect.width, 2), border_radius=2)

        thumb_rect = pygame.Rect(rect.x + (rect.width - CARD_THUMB) // 2, rect.y + 10, CARD_THUMB, CARD_THUMB)
        self._draw_thumbnail(surface, thumb_rect, fig)

        name = self._font_small.render(fig.name, True, THEME["text"])
        name_rect = name.get_rect(midtop=(rect.centerx, thumb_rect.bottom + 8))
        surface.blit(name, name_rect)

        meta = self._font_tiny.render(f"{fig.category}  |  {fig.format}", True, THEME["text_muted"])
        meta_rect = meta.get_rect(midtop=(rect.centerx, name_rect.bottom + 3))
        if meta_rect.width > rect.width - 10:
            meta = self._font_tiny.render(fig.category, True, THEME["text_muted"])
            meta_rect = meta.get_rect(midtop=(rect.centerx, name_rect.bottom + 3))
        surface.blit(meta, meta_rect)

        if is_selected:
            badge = self._font_tiny.render("SELECIONADO", True, THEME["accent_2"])
            surface.blit(badge, badge.get_rect(midbottom=(rect.centerx, rect.bottom - 5)))

    def _draw_thumbnail(self, surface: pygame.Surface, rect: pygame.Rect, fig: Figure) -> None:
        thumb = self._get_thumbnail(fig, rect.size)
        surface.blit(thumb, rect.topleft)
        pygame.draw.rect(surface, THEME["border_soft"], rect, 1, border_radius=5)

    def _get_thumbnail(self, fig: Figure, size: tuple[int, int]) -> pygame.Surface:
        key = f"{fig.id}:{size[0]}x{size[1]}:v2"
        if key in self._thumb_cache:
            return self._thumb_cache[key]
        if fig.thumbnail and os.path.exists(fig.thumbnail):
            try:
                img = pygame.image.load(fig.thumbnail).convert_alpha()
                img = pygame.transform.smoothscale(img, size)
                self._thumb_cache[key] = img
                return img
            except Exception:
                pass
        surf = self._make_placeholder(fig, size)
        self._thumb_cache[key] = surf
        return surf

    def _make_placeholder(self, fig: Figure, size: tuple[int, int]) -> pygame.Surface:
        w, h = size
        surf = pygame.Surface(size, pygame.SRCALPHA)
        for y in range(h):
            t = y / max(1, h - 1)
            c = int(44 + (56 - 44) * t)
            pygame.draw.line(surf, (c, c + 4, c + 10), (0, y), (w, y))
        pygame.draw.rect(surf, (34, 40, 48), surf.get_rect(), 0, border_radius=5)
        grid = (70, 80, 92, 35)
        for gx in range(0, w, 12):
            pygame.draw.line(surf, grid, (gx, 0), (gx, h))
        for gy in range(0, h, 12):
            pygame.draw.line(surf, grid, (0, gy), (w, gy))

        cx, cy = w // 2, h // 2 + 4
        color = THEME["accent_2"]
        dim = (120, 145, 165)
        r = min(w, h) // 3
        kind = fig.id.lower()

        if kind == "cube":
            pts_top = [(cx - r, cy - r // 3), (cx, cy - r), (cx + r, cy - r // 3), (cx, cy + r // 3)]
            pts_front = [(cx - r, cy - r // 3), (cx, cy + r // 3), (cx, cy + r), (cx - r, cy + r // 3)]
            pts_side = [(cx + r, cy - r // 3), (cx + r, cy + r // 3), (cx, cy + r), (cx, cy + r // 3)]
            pygame.draw.polygon(surf, (60, 120, 170, 35), pts_top)
            pygame.draw.polygon(surf, (40, 90, 140, 30), pts_front)
            pygame.draw.polygon(surf, color, pts_top, 1)
            pygame.draw.polygon(surf, color, pts_front, 1)
            pygame.draw.polygon(surf, dim, pts_side, 1)
        elif kind == "pyramid":
            apex = (cx, cy - r)
            base = [(cx - r, cy + r // 2), (cx, cy + r), (cx + r, cy + r // 2), (cx, cy + r // 4)]
            pygame.draw.polygon(surf, (60, 120, 170, 28), [apex, base[0], base[1]])
            pygame.draw.polygon(surf, (40, 90, 140, 22), [apex, base[1], base[2]])
            for p in base:
                pygame.draw.line(surf, dim, apex, p, 1)
            pygame.draw.lines(surf, color, False, [base[0], base[1], base[2], base[3], base[0]], 1)
            pygame.draw.line(surf, dim, base[0], base[2], 1)
        elif kind == "sphere":
            pygame.draw.circle(surf, (60, 120, 170, 20), (cx, cy), r)
            pygame.draw.circle(surf, color, (cx, cy), r, 1)
            pygame.draw.ellipse(surf, dim, (cx - r, cy - r // 3, r * 2, r * 2 // 3), 1)
            pygame.draw.ellipse(surf, dim, (cx - r // 2, cy - r, r, r * 2), 1)
        elif kind == "cylinder":
            top = pygame.Rect(cx - r, cy - r, r * 2, int(r * 0.7))
            bot = pygame.Rect(cx - r, cy + r - int(r * 0.7), r * 2, int(r * 0.7))
            pygame.draw.ellipse(surf, (60, 120, 170, 25), top)
            pygame.draw.line(surf, color, (cx - r, cy - r + top.height // 2), (cx - r, cy + r - bot.height // 2), 1)
            pygame.draw.line(surf, color, (cx + r, cy - r + top.height // 2), (cx + r, cy + r - bot.height // 2), 1)
            pygame.draw.ellipse(surf, color, top, 1)
            pygame.draw.ellipse(surf, dim, bot, 1)
        elif kind == "torus":
            pygame.draw.circle(surf, color, (cx, cy), r, 1)
            pygame.draw.circle(surf, dim, (cx, cy), max(4, int(r * 0.45)), 1)
            pygame.draw.ellipse(surf, (70, 130, 180, 40), (cx - r, cy - r // 3, r * 2, r * 2 // 3), 1)
        elif kind == "crystal":
            pts = [(cx, cy - r), (cx + int(r * 0.75), cy - r // 5), (cx + int(r * 0.55), cy + r), (cx - int(r * 0.55), cy + r), (cx - int(r * 0.75), cy - r // 5)]
            pygame.draw.polygon(surf, (70, 140, 200, 28), pts)
            pygame.draw.polygon(surf, color, pts, 1)
            for p in pts:
                pygame.draw.line(surf, dim, (cx, cy - r // 6), p, 1)
            pygame.draw.line(surf, dim, (cx - int(r * 0.75), cy - r // 5), (cx + int(r * 0.75), cy - r // 5), 1)
        elif kind == "star":
            pts = []
            for i in range(10):
                ang = math.radians(i * 36 - 90)
                rad = r if i % 2 == 0 else r * 0.45
                pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
            pygame.draw.polygon(surf, (70, 140, 200, 20), pts)
            pygame.draw.polygon(surf, color, pts, 1)
        else:
            pygame.draw.rect(surf, color, (cx - r, cy - r, r * 2, r * 2), 1, border_radius=2)
            pygame.draw.line(surf, dim, (cx - r, cy - r), (cx + r, cy + r), 1)

        font = _font(9, bold=True)
        tag = font.render("3D", True, (170, 190, 210))
        surf.blit(tag, (w - tag.get_width() - 5, h - tag.get_height() - 4))
        return surf

    def _draw_footer(self, surface: pygame.Surface, panel: pygame.Rect) -> None:
        assert self._font_small and self._font_tiny
        selected = self.state.selected_figure
        opened = self.state.opened_figure

        pygame.draw.line(surface, THEME["border_soft"], (panel.x + 14, panel.bottom - 72), (panel.right - 14, panel.bottom - 72), 1)
        if selected:
            msg = f"Selecionado: {selected.name}  |  {selected.category}  |  ID: {selected.id}"
        else:
            msg = "Nenhum modelo selecionado."
        surface.blit(self._font_small.render(msg[:72], True, THEME["text"]), (panel.x + 18, panel.bottom - 64))

        status = self.state.status_message or "Selecione um modelo e insira na area de trabalho."
        surface.blit(self._font_tiny.render(status[:84], True, THEME["text_muted"]), (panel.x + 18, panel.bottom - 46))

        btn = self._action_button_rect()
        enabled = selected is not None
        bg = THEME["accent_soft"] if enabled else THEME["panel_2"]
        border = THEME["accent"] if enabled else THEME["border_soft"]
        pygame.draw.rect(surface, bg, btn, border_radius=4)
        pygame.draw.rect(surface, border, btn, 1, border_radius=4)
        label = "Inserir na area de trabalho"
        if opened and selected and opened.id == selected.id:
            label = "Modelo inserido"
        txt = self._font_small.render(label, True, THEME["text"] if enabled else THEME["text_muted"])
        surface.blit(txt, txt.get_rect(center=btn.center))

    def _draw_pointer(self, surface: pygame.Surface) -> None:
        px, py = self._pointer
        panel = self._panel_rect()
        if not panel.collidepoint(px, py):
            return
        pygame.draw.circle(surface, THEME["accent_2"], (int(px), int(py)), 6, 1)
        pygame.draw.circle(surface, THEME["text"], (int(px), int(py)), 2)
