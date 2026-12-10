"""Tema visual do TELECINESE Workbench (CAD/3D profissional).

Centraliza cores, tipografia e helpers de desenho da interface.
Separado da lógica de gestos/cena para facilitar manutenção.
"""
from __future__ import annotations

import math
import pygame

# ---------------------------------------------------------------------------
# Paleta (tema escuro elegante / CAD)
# ---------------------------------------------------------------------------
THEME = {
    # fundos
    "bg": (18, 20, 24),               # preto grafite
    "bg_2": (24, 27, 32),
    "panel": (34, 39, 46),            # cinza azulado
    "panel_2": (30, 34, 40),          # alias compat
    "panel_alt": (40, 46, 54),
    "panel_header": (30, 34, 40),
    "viewport": (26, 29, 34),
    "input": (28, 32, 38),
    # bordas
    "border": (58, 66, 76),
    "border_soft": (48, 55, 64),
    "border_focus": (0, 168, 255),
    # acento (azul elétrico)
    "accent": (0, 168, 255),
    "accent_2": (96, 190, 255),       # alias compat
    "accent_dim": (0, 120, 200),
    "accent_glow": (0, 168, 255),
    "accent_soft": (35, 70, 105),
    # texto
    "text": (228, 232, 236),
    "text_muted": (150, 160, 170),
    "text_dim": (110, 120, 130),
    # estados
    "success": (90, 200, 140),
    "warning": (235, 180, 80),
    "danger": (220, 100, 100),
    # viewport
    "grid_major": (58, 64, 72),
    "grid_minor": (44, 49, 56),
    "axis_x": (190, 90, 90),
    "axis_y": (110, 190, 130),
    "axis_z": (100, 150, 220),
    "selection": (0, 190, 255),
    "object": (170, 178, 186),
    "object_dim": (120, 128, 136),
}

FONTS: dict[str, pygame.font.Font | None] = {
    "ui": None,
    "ui_b": None,
    "small": None,
    "title": None,
    "mono": None,
    "mono_sm": None,
}

_FONT_READY = False


def ensure_fonts() -> None:
    global _FONT_READY
    if _FONT_READY:
        return
    if not pygame.font.get_init():
        pygame.font.init()
    # Segoe UI é comum no Windows; fallbacks seguros
    ui_name = "Segoe UI, Arial, Helvetica, sans-serif"
    mono_name = "Consolas, Cascadia Mono, Courier New, monospace"
    FONTS["ui"] = pygame.font.SysFont(ui_name, 15)
    FONTS["ui_b"] = pygame.font.SysFont(ui_name, 15, bold=True)
    FONTS["small"] = pygame.font.SysFont(ui_name, 13)
    FONTS["title"] = pygame.font.SysFont(ui_name, 17, bold=True)
    FONTS["mono"] = pygame.font.SysFont(mono_name, 13)
    FONTS["mono_sm"] = pygame.font.SysFont(mono_name, 12)
    _FONT_READY = True


def f(key: str) -> pygame.font.Font:
    ensure_fonts()
    return FONTS[key]  # type: ignore[return-value]


def draw_panel(surface: pygame.Surface, rect: pygame.Rect, *, header: str | None = None,
               radius: int = 4, border: bool = True, fill=None) -> pygame.Rect:
    """Desenha um painel com cabeçalho opcional. Retorna o retângulo de conteúdo."""
    fill = fill or THEME["panel"]
    pygame.draw.rect(surface, fill, rect, border_radius=radius)
    if border:
        pygame.draw.rect(surface, THEME["border"], rect, 1, border_radius=radius)
    content = rect.copy()
    if header:
        hdr_h = 30
        hdr = pygame.Rect(rect.x, rect.y, rect.width, hdr_h)
        pygame.draw.rect(surface, THEME["panel_header"], hdr, border_top_left_radius=radius, border_top_right_radius=radius)
        pygame.draw.line(surface, THEME["border_soft"], (rect.x + 1, rect.y + hdr_h), (rect.right - 1, rect.y + hdr_h), 1)
        # acento sutil
        pygame.draw.rect(surface, THEME["accent"], (rect.x + 10, rect.y + hdr_h - 2, 28, 2), border_radius=1)
        txt = f("ui_b").render(header, True, THEME["text"])
        surface.blit(txt, (rect.x + 10, rect.y + 7))
        content = pygame.Rect(rect.x, rect.y + hdr_h + 1, rect.width, rect.height - hdr_h - 1)
    return content


def draw_text(surface: pygame.Surface, text: str, pos, *, color=None, font="ui", antialias=True) -> pygame.Rect:
    color = color or THEME["text"]
    surf = f(font).render(str(text), antialias, color)
    r = surface.blit(surf, pos)
    return r


def text_size(text: str, font="ui") -> tuple[int, int]:
    return f(font).size(str(text))


def draw_muted_label(surface: pygame.Surface, label: str, value: str, x: int, y: int, value_color=None, max_value_w: int = 220) -> int:
    """Desenha label: valor e retorna próximo y."""
    draw_text(surface, label, (x, y), color=THEME["text_muted"], font="small")
    y += 16
    v = str(value)
    # truncamento simples
    font_obj = f("mono")
    while v and font_obj.size(v)[0] > max_value_w:
        v = v[:-2] + "…"
    draw_text(surface, v, (x, y), color=value_color or THEME["text"], font="mono")
    return y + 20


def draw_button(surface: pygame.Surface, rect: pygame.Rect, label: str, *, active=False, hover=False, enabled=True, small=False) -> None:
    if not enabled:
        bg = THEME["input"]
        fg = THEME["text_dim"]
        bd = THEME["border_soft"]
    elif active:
        bg = THEME["accent_soft"]
        fg = THEME["text"]
        bd = THEME["accent"]
    elif hover:
        bg = (50, 58, 68)
        fg = THEME["text"]
        bd = THEME["accent_dim"]
    else:
        bg = THEME["panel_alt"]
        fg = THEME["text_muted"]
        bd = THEME["border"]
    pygame.draw.rect(surface, bg, rect, border_radius=4)
    pygame.draw.rect(surface, bd, rect, 1, border_radius=4)
    font = "small" if small else "ui"
    txt = f(font).render(label, True, fg)
    surface.blit(txt, txt.get_rect(center=rect.center))


def draw_badge(surface: pygame.Surface, x: int, y: int, label: str, value: str, *, value_color=None, min_w=120) -> int:
    """Badge compacto label/valor. Retorna y seguinte."""
    font_l = f("small")
    font_v = f("mono_sm")
    ls = font_l.render(label, True, THEME["text_muted"])
    vs = font_v.render(str(value), True, value_color or THEME["text"])
    w = max(min_w, ls.get_width() + vs.get_width() + 24)
    h = 22
    r = pygame.Rect(x, y, w, h)
    pygame.draw.rect(surface, THEME["input"], r, border_radius=3)
    pygame.draw.rect(surface, THEME["border_soft"], r, 1, border_radius=3)
    surface.blit(ls, (x + 8, y + 4))
    surface.blit(vs, (x + w - vs.get_width() - 8, y + 4))
    return y + h + 6


def draw_divider(surface: pygame.Surface, x1: int, x2: int, y: int) -> None:
    pygame.draw.line(surface, THEME["border_soft"], (x1, y), (x2, y), 1)


def draw_vdivider(surface: pygame.Surface, x: int, y1: int, y2: int) -> None:
    pygame.draw.line(surface, THEME["border_soft"], (x, y1), (x, y2), 1)


def clamp(v, a, b):
    return a if v < a else b if v > b else v


def lerp(a, b, t):
    return a + (b - a) * t


def draw_selection_corners(surface: pygame.Surface, rect: pygame.Rect, color, size=10, w=2):
    """Cantos estilo CAD para seleção."""
    x, y, rw, rh = rect.x, rect.y, rect.width, rect.height
    # top-left
    pygame.draw.line(surface, color, (x, y), (x + size, y), w)
    pygame.draw.line(surface, color, (x, y), (x, y + size), w)
    # top-right
    pygame.draw.line(surface, color, (x + rw, y), (x + rw - size, y), w)
    pygame.draw.line(surface, color, (x + rw, y), (x + rw, y + size), w)
    # bottom-left
    pygame.draw.line(surface, color, (x, y + rh), (x + size, y + rh), w)
    pygame.draw.line(surface, color, (x, y + rh), (x, y + rh - size), w)
    # bottom-right
    pygame.draw.line(surface, color, (x + rw, y + rh), (x + rw - size, y + rh), w)
    pygame.draw.line(surface, color, (x + rw, y + rh), (x + rw, y + rh - size), w)
