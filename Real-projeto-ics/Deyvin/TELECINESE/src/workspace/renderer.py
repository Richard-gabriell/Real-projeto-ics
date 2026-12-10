from __future__ import annotations
import math
import pygame

try:
    from effects import THEME
except ImportError:
    from ..effects import THEME


def _font(size=13, bold=False):
    try:
        return pygame.font.SysFont("Segoe UI, Arial, Consolas", size, bold=bold)
    except Exception:
        return pygame.font.Font(None, size)


class Workspace3DView:
    def __init__(self):
        self.yaw = 35.0
        self.pitch = -20.0
        self.distance = 7.0
        self.fov = 520.0

    def rotate(self, dx, dy):
        self.yaw += dx
        self.pitch = max(-80.0, min(80.0, self.pitch + dy))

    def zoom(self, delta):
        self.distance = max(3.0, min(20.0, self.distance + delta))

    def render(self, surface, rect, scene, status_text="", gesture_text=""):
        self._draw_viewport_bg(surface, rect)
        if rect.width < 100 or rect.height < 100:
            return {}

        cx = rect.x + rect.width // 2
        cy = rect.y + rect.height // 2 + 20
        self._draw_grid(surface, rect, cx, cy)
        self._draw_axes(surface, rect, cx, cy)

        projected = {}
        selected_obj = scene.get_selected()
        ordered = sorted(scene.objects, key=lambda o: (0 if o.id == scene.selected_object_id else -1, -o.position[2]))
        for obj in ordered:
            selected = (scene.selected_object_id == obj.id)
            projected[obj.id] = self._draw_mesh(surface, rect, cx, cy, obj, selected)

        if selected_obj is not None:
            self._draw_selection_indicators(surface, rect, cx, cy, selected_obj)

        self._draw_view_header(surface, rect, scene, gesture_text)
        self._draw_view_footer(surface, rect, status_text)
        self._draw_view_gizmo(surface, rect)

        if not scene.objects:
            font = _font(15)
            msg = font.render("Nenhum objeto na cena", True, THEME["text"])
            sub = _font(12).render("Selecione um modelo na biblioteca e clique em Inserir na area de trabalho.", True, THEME["text_muted"])
            surface.blit(msg, msg.get_rect(center=(rect.centerx, rect.centery - 8)))
            surface.blit(sub, sub.get_rect(center=(rect.centerx, rect.centery + 14)))
        return projected

    def _draw_viewport_bg(self, surface, rect):
        pygame.draw.rect(surface, THEME["viewport"], rect)
        top_h = min(70, rect.height)
        if top_h > 0:
            grad = pygame.Surface((rect.width, top_h), pygame.SRCALPHA)
            grad.fill((70, 120, 170, 18))
            surface.blit(grad, (rect.x, rect.y))
        pygame.draw.rect(surface, THEME["border"], rect, 1)

    def _project(self, x, y, z, cx, cy):
        yaw = math.radians(self.yaw)
        pitch = math.radians(self.pitch)
        cos_y, sin_y = math.cos(yaw), math.sin(yaw)
        x, z = x * cos_y - z * sin_y, x * sin_y + z * cos_y
        cos_p, sin_p = math.cos(pitch), math.sin(pitch)
        y, z = y * cos_p - z * sin_p, y * sin_p + z * cos_p
        z += self.distance
        if z <= 0.1:
            z = 0.1
        f = self.fov / z
        return int(cx + x * f), int(cy - y * f), z

    def _transform_vertex(self, v, pos, rot, scale):
        x, y, z = v[0] * scale, v[1] * scale, v[2] * scale
        rx, ry, rz = [math.radians(a) for a in rot]
        cy, sy = math.cos(rx), math.sin(rx)
        y, z = y * cy - z * sy, y * sy + z * cy
        cx, sx = math.cos(ry), math.sin(ry)
        x, z = x * cx + z * sx, -x * sx + z * cx
        cz, sz = math.cos(rz), math.sin(rz)
        x, y = x * cz - y * sz, x * sz + y * cz
        return (x + pos[0], y + pos[1], z + pos[2])

    def _project_point(self, point, cx, cy):
        return self._project(point[0], point[1], point[2], cx, cy)

    def _draw_mesh(self, surface, rect, cx, cy, obj, selected):
        pts = []
        for v in obj.vertices:
            tv = self._transform_vertex(v, obj.position, obj.rotation, obj.scale)
            pts.append(self._project(*tv, cx, cy))

        base_color = (168, 176, 184)
        sel_color = THEME["accent"]
        edge_color = sel_color if selected else base_color
        for a, b in obj.edges:
            if a >= len(pts) or b >= len(pts):
                continue
            x1, y1, _ = pts[a]
            x2, y2, _ = pts[b]
            if (x1 < rect.left - 250 and x2 < rect.left - 250) or (x1 > rect.right + 250 and x2 > rect.right + 250):
                continue
            if (y1 < rect.top - 250 and y2 < rect.top - 250) or (y1 > rect.bottom + 250 and y2 > rect.bottom + 250):
                continue
            pygame.draw.line(surface, edge_color, (x1, y1), (x2, y2), 2 if selected else 1)

        if selected:
            for p in pts[:120]:
                pygame.draw.circle(surface, (210, 230, 245), (p[0], p[1]), 1)

        if selected and pts:
            ox, oy, _ = self._project(obj.position[0], obj.position[1], obj.position[2], cx, cy)
            pygame.draw.line(surface, THEME["accent_2"], (ox - 6, oy), (ox + 6, oy), 1)
            pygame.draw.line(surface, THEME["accent_2"], (ox, oy - 6), (ox, oy + 6), 1)
            pygame.draw.circle(surface, THEME["accent"], (ox, oy), 3, 1)

        return [(p[0], p[1]) for p in pts]

    def _draw_selection_indicators(self, surface, rect, cx, cy, obj):
        ox, oy, _ = self._project(obj.position[0], obj.position[1], obj.position[2], cx, cy)
        gx, gy, _ = self._project(obj.position[0], -1.2, obj.position[2], cx, cy)
        if rect.collidepoint(gx, gy) or rect.collidepoint(ox, oy):
            pygame.draw.line(surface, (90, 120, 150), (ox, oy), (gx, gy), 1)
            pygame.draw.circle(surface, (90, 120, 150), (gx, gy), 3, 1)

        font = _font(12)
        label = f"{obj.name}  |  Escala {obj.scale:.2f}x"
        txt = font.render(label, True, (210, 225, 238))
        pad_x, pad_y = 6, 3
        box = pygame.Rect(ox + 10, oy - 24, txt.get_width() + pad_x * 2, txt.get_height() + pad_y * 2)
        if box.right > rect.right - 8:
            box.x = ox - 10 - box.width
        if box.top < rect.top + 40:
            box.y = oy + 10
        pygame.draw.rect(surface, (30, 38, 48), box, border_radius=3)
        pygame.draw.rect(surface, THEME["accent_soft"], box, 1, border_radius=3)
        surface.blit(txt, (box.x + pad_x, box.y + pad_y))

        bar_x = rect.right - 170
        bar_y = rect.bottom - 48
        bar_w = 110
        pygame.draw.line(surface, (120, 135, 150), (bar_x, bar_y), (bar_x + bar_w, bar_y), 1)
        for i in range(0, 11, 5):
            tx = bar_x + int(bar_w * i / 10)
            pygame.draw.line(surface, (120, 135, 150), (tx, bar_y - 4), (tx, bar_y + 4), 1)
        t = max(0.0, min(1.0, (obj.scale - 0.25) / (3.5 - 0.25)))
        mx = bar_x + int(bar_w * t)
        pygame.draw.circle(surface, THEME["accent"], (mx, bar_y), 4)
        sfont = _font(11)
        surface.blit(sfont.render("Escala", True, THEME["text_muted"]), (bar_x, bar_y - 18))
        surface.blit(sfont.render(f"{int(round(obj.scale*100))}%", True, THEME["text"]), (bar_x + bar_w + 6, bar_y - 7))

    def _draw_grid(self, surface, rect, cx, cy):
        grid = (60, 66, 74)
        grid_minor = (48, 54, 62)
        axis = (90, 100, 112)
        size = 8
        step = 1
        for i in range(-size, size + 1):
            color = axis if i == 0 else (grid if i % 2 == 0 else grid_minor)
            p1 = self._project(-size, -1.2, i * step, cx, cy)
            p2 = self._project(size, -1.2, i * step, cx, cy)
            self._clip_line(surface, rect, color, p1[:2], p2[:2], 1)
            p1 = self._project(i * step, -1.2, -size, cx, cy)
            p2 = self._project(i * step, -1.2, size, cx, cy)
            self._clip_line(surface, rect, color, p1[:2], p2[:2], 1)

        corners = [(-size, -1.2, -size), (size, -1.2, -size), (size, -1.2, size), (-size, -1.2, size)]
        pts = [self._project(*p, cx, cy)[:2] for p in corners]
        pygame.draw.lines(surface, (72, 82, 94), True, pts, 1)

    def _draw_axes(self, surface, rect, cx, cy):
        o = self._project(0, -1.2, 0, cx, cy)
        x = self._project(2.2, -1.2, 0, cx, cy)
        y = self._project(0, 1.0, 0, cx, cy)
        z = self._project(0, -1.2, 2.2, cx, cy)
        pygame.draw.line(surface, (190, 95, 95), o[:2], x[:2], 2)
        pygame.draw.line(surface, (110, 190, 130), o[:2], y[:2], 2)
        pygame.draw.line(surface, (100, 150, 220), o[:2], z[:2], 2)
        font = _font(12, bold=True)
        for label, pos, col in [("X", x, (190, 95, 95)), ("Y", y, (110, 190, 130)), ("Z", z, (100, 150, 220))]:
            if rect.collidepoint(pos[0], pos[1]):
                t = font.render(label, True, col)
                surface.blit(t, (pos[0] + 4, pos[1] - 8))

    def _draw_view_gizmo(self, surface, rect):
        gx = rect.right - 58
        gy = rect.top + 72
        yaw = math.radians(self.yaw)
        pitch = math.radians(self.pitch)

        def proj(dx, dy, dz):
            x, z = dx * math.cos(yaw) - dz * math.sin(yaw), dx * math.sin(yaw) + dz * math.cos(yaw)
            y, z = dy * math.cos(pitch) - z * math.sin(pitch), dy * math.sin(pitch) + z * math.cos(pitch)
            return int(gx + x * 24), int(gy - y * 24)

        axes = [((1, 0, 0), (190, 95, 95), 'X'), ((0, 1, 0), (110, 190, 130), 'Y'), ((0, 0, 1), (100, 150, 220), 'Z')]
        pygame.draw.circle(surface, (42, 48, 56), (gx, gy), 22)
        pygame.draw.circle(surface, THEME["border_soft"], (gx, gy), 22, 1)
        for vec, col, name in axes:
            p = proj(*vec)
            pygame.draw.line(surface, col, (gx, gy), p, 2)
            font = _font(10, bold=True)
            surface.blit(font.render(name, True, col), (p[0] - 3, p[1] - 4))

    def _draw_view_header(self, surface, rect, scene, gesture_text):
        font = _font(13, bold=True)
        small = _font(11)
        title = font.render("VIEWPORT 3D", True, THEME["text"])
        surface.blit(title, (rect.x + 12, rect.y + 10))
        subtitle = small.render("Visualizacao tecnica | Botao direito: orbitar  |  Scroll: zoom  |  Clique: selecionar", True, THEME["text_muted"])
        surface.blit(subtitle, (rect.x + 12, rect.y + 28))

        x = rect.right - 10
        chips = [f"Objetos: {len(scene.objects)}", f"Yaw {self.yaw:.0f} deg", f"Pitch {self.pitch:.0f} deg"]
        if gesture_text:
            chips.insert(0, f"Gesto: {gesture_text}")
        for text in reversed(chips):
            surf = small.render(text, True, THEME["text_muted"])
            pad = 6
            box = pygame.Rect(x - surf.get_width() - pad * 2, rect.y + 8, surf.get_width() + pad * 2, surf.get_height() + pad * 2)
            pygame.draw.rect(surface, (40, 46, 54), box, border_radius=3)
            pygame.draw.rect(surface, THEME["border_soft"], box, 1, border_radius=3)
            surface.blit(surf, (box.x + pad, box.y + pad))
            x = box.x - 6

    def _draw_view_footer(self, surface, rect, status_text):
        if not status_text:
            return
        font = _font(12)
        text = font.render(status_text, True, (185, 205, 225))
        pad = 6
        box = pygame.Rect(rect.x + 10, rect.bottom - 28, text.get_width() + pad * 2, text.get_height() + pad * 2)
        pygame.draw.rect(surface, (32, 40, 48), box, border_radius=3)
        pygame.draw.rect(surface, THEME["accent_soft"], box, 1, border_radius=3)
        surface.blit(text, (box.x + pad, box.y + pad))

    def _clip_line(self, surface, rect, color, p1, p2, width=1):
        x1, y1 = p1
        x2, y2 = p2
        limit = 4000
        if abs(x1) > limit or abs(y1) > limit or abs(x2) > limit or abs(y2) > limit:
            return
        if (x1 < rect.left - 300 and x2 < rect.left - 300) or (x1 > rect.right + 300 and x2 > rect.right + 300):
            return
        if (y1 < rect.top - 300 and y2 < rect.top - 300) or (y1 > rect.bottom + 300 and y2 > rect.bottom + 300):
            return
        pygame.draw.line(surface, color, (x1, y1), (x2, y2), width)
