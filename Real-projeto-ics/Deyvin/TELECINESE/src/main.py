"""TELECINESE Workbench - ambiente profissional de modelagem/manipulação 3D.

Dependências:
    pip install pygame opencv-python mediapipe

Execução:
    python src/main.py
"""
from __future__ import annotations

import sys
import time

try:
    import pygame
except ImportError as exc:
    sys.exit("pygame não encontrado. Instale com: pip install pygame")

try:
    from effects import ScreenShake  # mantido (compat) - não usado no modo workbench
    from hand_tracking import HandTracker
    from hud import HUD  # compat
    from particles import ParticleSystem  # compat
    from physics import PhysicsWorld  # compat
    from library.ui import LibraryUI
    from workspace.scene import Scene
    from workspace.mesh_loader import load_mesh_json
    from workspace.renderer import Workspace3DView
    from workspace.gesture_controller import GestureController
    from ui_theme import THEME, f as _f, ensure_fonts, draw_text, draw_button, draw_badge, draw_divider, clamp
except ImportError:
    from .effects import ScreenShake
    from .hand_tracking import HandTracker
    from .hud import HUD
    from .particles import ParticleSystem
    from .physics import PhysicsWorld
    from .library.ui import LibraryUI
    from .workspace.scene import Scene
    from .workspace.mesh_loader import load_mesh_json
    from .workspace.renderer import Workspace3DView
    from .workspace.gesture_controller import GestureController
    from .ui_theme import THEME, f as _f, ensure_fonts, draw_text, draw_button, draw_badge, draw_divider, clamp


WINDOW_SIZE = (1360, 800)
WINDOWED_FLAGS = pygame.RESIZABLE

RESIZE_EVENT_TYPES = (pygame.VIDEORESIZE, pygame.WINDOWRESIZED)
if hasattr(pygame, "WINDOWSIZECHANGED"):
    RESIZE_EVENT_TYPES += (pygame.WINDOWSIZECHANGED,)


class Game:
    """Aplicação principal: eventos, simulação e desenho."""

    def __init__(self) -> None:
        pygame.init()
        ensure_fonts()
        self.screen = pygame.display.set_mode(WINDOW_SIZE, WINDOWED_FLAGS)
        pygame.display.set_caption("TELECINESE Workbench - Modelagem 3D")
        self.clock = pygame.time.Clock()

        self.size = self.screen.get_size()
        self.windowed_size = self.size
        self.fullscreen = False

        # compat (não usados no workbench, preservados para não quebrar imports/estado)
        self.world = PhysicsWorld(self.size, 0)
        self.particles = ParticleSystem()
        self.shake = ScreenShake()
        self.hud = HUD()

        self.tracker = HandTracker()
        # Biblioteca
        self.selected_library_figure = None
        self.opened_library_figure = None
        self.library = LibraryUI(self.size, on_select=self._on_library_select, on_open=self._on_library_open)
        self.library_open = True
        self._library_anim = 1.0  # 0 fechado, 1 aberto

        # Workspace 3D
        self.scene3d = Scene()
        self.workspace_view = Workspace3DView()
        self.workspace_status = "Pronto"
        self._viewport_projected = {}
        self._rotating_view = False
        self._last_mouse = (0, 0)
        self.viewport_rect = pygame.Rect(0, 0, 100, 100)

        # Gestos
        self.gesture_controller = GestureController()
        self.gesture_state = None
        self.hand_control_enabled = True
        self._grabbed_scene_object_id = None
        self._last_gesture_cursor = None
        # Redimensionamento por duas mãos
        self._resize_session_active = False
        self._resize_base_scale = 1.0
        self._resize_target_object_id = None
        self._resize_mode_armed = False  # ativado por gesto de joinha
        self._thumb_last_toggle = 0.0
        self._resize_feedback = {
            "active": False, "status": "", "percent": 100,
            "hands_detected": 0, "pinches_active": 0, "message": "",
        }

        # Feedback visual de selecao
        self._selection_pulse = 0.0
        self._last_selected_id = None

        self.pointer = pygame.Vector2(self.size[0] / 2, self.size[1] / 2)
        self.mouse_down = False
        self.elapsed = 0.0
        self.fps = 0.0
        self.show_preview = self.tracker.camera_available
        self.running = True

        # UI state
        self._menu_open: str | None = None
        self._menu_hover_index = -1
        self._status_flash = ""
        self._status_flash_t = 0.0
        self._toast = ""
        self._toast_t = 0.0
        self._menus = self._build_menus()

    # ---------------------------------------------------------------- menus
    def _build_menus(self):
        return [
            ("Arquivo", [
                ("Novo projeto", self._action_new_project),
                ("Salvar estado (local)", self._action_save_hint),
                ("Sair", self._action_quit),
            ]),
            ("Projeto", [
                ("Resetar cena (R)", self._reset),
                ("Remover objeto selecionado (Del)", self._action_delete_selected),
                ("Centralizar visualização", self._action_frame_view),
            ]),
            ("Biblioteca", [
                ("Mostrar/Ocultar biblioteca (L)", self._toggle_library),
                ("Inserir modelo selecionado", self._action_insert_selected),
            ]),
            ("Visualização", [
                ("Alternar grade", self._action_toggle_grid),
                ("Alternar eixos", self._action_toggle_axes),
                ("Resetar câmera", self._action_reset_camera),
                ("Enquadrar cena", self._action_frame_view),
                ("Tela cheia (F)", self._toggle_fullscreen),
            ]),
            ("Configurações", [
                ("Ativar/Desativar gestos (G)", self._toggle_hand_control),
                ("Câmera on/off (C)", self._toggle_camera),
                ("Prévia da câmera (P)", self._toggle_preview),
            ]),
        ]

    def _action_new_project(self):
        self.scene3d = Scene()
        self._grabbed_scene_object_id = None
        self.workspace_status = "Novo projeto criado (cena limpa)."
        self._toast_msg("Novo projeto")

    def _action_save_hint(self):
        self._toast_msg("Demonstração local: salvamento não configurado.")

    def _action_quit(self):
        self.running = False

    def _action_delete_selected(self):
        sel = self.scene3d.get_selected()
        if sel:
            name = sel.name
            self.scene3d.remove_selected()
            self.workspace_status = f"Objeto removido: {name}"
        else:
            self.workspace_status = "Nenhum objeto selecionado para remover."

    def _action_frame_view(self):
        self.workspace_view.frame_scene(self.scene3d)
        self.workspace_status = "Visualização ajustada à cena."

    def _action_toggle_grid(self):
        self.workspace_view.show_grid = not self.workspace_view.show_grid
        self._toast_msg(f"Grade: {'ON' if self.workspace_view.show_grid else 'OFF'}")

    def _action_toggle_axes(self):
        self.workspace_view.show_axes = not self.workspace_view.show_axes
        self._toast_msg(f"Eixos: {'ON' if self.workspace_view.show_axes else 'OFF'}")

    def _action_reset_camera(self):
        self.workspace_view.reset_view()
        self._toast_msg("Câmera resetada")

    def _action_insert_selected(self):
        fig = self.selected_library_figure
        if fig:
            self._on_library_open(fig, source="menu")
        else:
            self._toast_msg("Selecione um modelo na biblioteca primeiro.")

    def _toggle_library(self):
        self.library_open = not self.library_open

    def _toggle_hand_control(self):
        self.hand_control_enabled = not self.hand_control_enabled
        self.workspace_status = "Controle por mãos: " + ("ON" if self.hand_control_enabled else "OFF")

    def _toggle_camera(self):
        self.tracker.toggle_camera()
        self.show_preview = (self.tracker.camera_enabled and self.tracker.camera_available)

    def _toggle_preview(self):
        self.show_preview = not self.show_preview

    def _toast_msg(self, msg: str):
        self._toast = msg
        self._toast_t = 1.8

    # ---------------------------------------------------------------- run
    def run(self) -> None:
        while self.running:
            dt = min(self.clock.tick(60) / 1000.0, 0.05)
            self.elapsed += dt
            self.fps = self.clock.get_fps()
            self._handle_events()
            self._update(dt)
            self._draw()
        self.tracker.release()
        pygame.quit()

    # ---------------------------------------------------------------- events
    def _menu_bar_rect(self):
        return pygame.Rect(0, 0, self.size[0], 40)

    def _menu_item_rects(self):
        rects = []
        x = 210
        font = _f("ui")
        for name, _items in self._menus:
            w = font.size(name)[0] + 28
            rects.append((pygame.Rect(x, 6, w, 28), name))
            x += w + 2
        return rects

    def _open_menu_rects(self):
        # retorna (panel_rect, [(rect, label, action), ...])
        if not self._menu_open:
            return None
        items = None
        anchor = None
        for rect, name in self._menu_item_rects():
            if name == self._menu_open:
                anchor = rect
                for n, it in self._menus:
                    if n == name:
                        items = it
                        break
                break
        if not anchor or not items:
            return None
        width = 260
        item_h = 30
        panel = pygame.Rect(anchor.x, 40, width, item_h * len(items) + 8)
        out = []
        y = panel.y + 4
        for label, action in items:
            out.append((pygame.Rect(panel.x + 4, y, width - 8, item_h), label, action))
            y += item_h
        return panel, out

    def _handle_menu_click(self, pos) -> bool:
        # clique na barra
        for rect, name in self._menu_item_rects():
            if rect.collidepoint(pos):
                self._menu_open = None if self._menu_open == name else name
                return True
        # clique no dropdown aberto
        opened = self._open_menu_rects()
        if opened:
            panel, items = opened
            if panel.collidepoint(pos):
                for rect, _label, action in items:
                    if rect.collidepoint(pos):
                        self._menu_open = None
                        action()
                        return True
                return True
            # clique fora fecha
            self._menu_open = None
        return False

    def _handle_events(self) -> None:
        ignore_resize = False
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                self.running = False
            elif event.type == pygame.KEYDOWN:
                if event.key == pygame.K_ESCAPE:
                    if self._menu_open:
                        self._menu_open = None
                    elif self.library_open:
                        self.library_open = False
                    else:
                        self.running = False
                elif event.key == pygame.K_l:
                    if not getattr(event, "repeat", False):
                        self.library_open = not self.library_open
                elif event.key == pygame.K_r:
                    self._reset()
                elif event.key == pygame.K_c:
                    if not getattr(event, "repeat", False):
                        self.tracker.toggle_camera()
                        self.show_preview = (self.tracker.camera_enabled and self.tracker.camera_available)
                elif event.key == pygame.K_f:
                    if not getattr(event, "repeat", False):
                        self._toggle_fullscreen()
                        ignore_resize = True
                elif event.key == pygame.K_p:
                    self.show_preview = not self.show_preview
                elif event.key == pygame.K_g:
                    self.hand_control_enabled = not self.hand_control_enabled
                    self.workspace_status = "Controle por mãos: " + ("ON" if self.hand_control_enabled else "OFF")
                elif event.key == pygame.K_DELETE:
                    self._action_delete_selected()
                elif event.key == pygame.K_HOME:
                    self._action_reset_camera()
            elif event.type == pygame.MOUSEMOTION:
                self._set_mouse(event.pos)
                if self._rotating_view:
                    self.workspace_view.rotate(event.rel[0] * 0.5, -event.rel[1] * 0.5)
                if self.library_open:
                    self.library.handle_event(event)
            elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                self.mouse_down = True
                self._set_mouse(event.pos)
                # menus primeiro
                if self._menu_bar_rect().collidepoint(event.pos) or self._menu_open:
                    if self._handle_menu_click(event.pos):
                        continue
                handled = False
                # botões de overlay da viewport
                if self._handle_viewport_ui_click(event.pos):
                    continue
                if self.library_open and self.library._panel_rect().collidepoint(event.pos):
                    handled = self.library.handle_event(event)
                if not handled:
                    picked = None
                    best = 9999
                    for oid, pts in self._viewport_projected.items():
                        for x, y in pts:
                            d = (x - event.pos[0]) ** 2 + (y - event.pos[1]) ** 2
                            if d < best:
                                best = d
                                picked = oid
                    if picked is not None and best <= 14 * 14:
                        self.scene3d.select_object(picked)
                        obj = self.scene3d.get_selected()
                        if obj:
                            self.workspace_status = "Objeto selecionado: " + obj.name + " (#" + str(obj.id) + ")"
            elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 3:
                self._rotating_view = True
            elif event.type == pygame.MOUSEBUTTONUP and event.button == 1:
                self.mouse_down = False
                self._set_mouse(event.pos)
            elif event.type == pygame.MOUSEBUTTONUP and event.button == 3:
                self._rotating_view = False
            elif event.type == pygame.MOUSEWHEEL:
                if self.library_open and self.library._panel_rect().collidepoint(pygame.mouse.get_pos()):
                    self.library.handle_event(event)
                else:
                    self.workspace_view.zoom(-event.y * 0.4)
            elif event.type in RESIZE_EVENT_TYPES:
                if not ignore_resize:
                    size = self._event_size(event)
                    if size is not None:
                        self._resize(size)
    # ---------------------------------------------------------------- callbacks/helpers
    def _on_library_select(self, figure, source: str = "mouse") -> None:
        self.selected_library_figure = figure
        if figure is not None:
            self.workspace_status = "Figura selecionada: " + figure.name + " (" + figure.category + ")"
            self.tracker.status = "biblioteca: " + figure.name + " selecionada (" + source + ")"

    def _pick_scene_object_at(self, pos):
        picked = None
        best = 9999
        for oid, pts in self._viewport_projected.items():
            for x, y in pts:
                d = (x - pos[0]) ** 2 + (y - pos[1]) ** 2
                if d < best:
                    best = d
                    picked = oid
        if picked is not None and best <= 14 * 14:
            return picked
        return None

    def _on_library_open(self, figure, source: str = "mouse") -> None:
        self.opened_library_figure = figure
        self.selected_library_figure = figure
        if figure is None:
            return
        model_path = getattr(figure, "model_path", "")
        if not model_path:
            self.workspace_status = "Sem modelo 3D para: " + figure.name
            return
        try:
            mesh = load_mesh_json(model_path)
            obj = self.scene3d.add_object(
                name=figure.name,
                source_figure_id=figure.id,
                category=figure.category,
                vertices=mesh.vertices,
                edges=mesh.edges,
                source=mesh.source,
            )
            self.workspace_status = "Inserido: " + obj.name + " (obj #" + str(obj.id) + ")"
            self.tracker.status = "biblioteca: " + figure.name + " inserida (" + source + ")"
            self._toast_msg(f"Modelo inserido: {obj.name}")
        except Exception as exc:
            self.workspace_status = "Erro ao inserir " + figure.name + ": " + str(exc)

    def _set_mouse(self, position: tuple[int, int]) -> None:
        self.tracker.set_mouse(
            position[0] / max(1, self.size[0]),
            position[1] / max(1, self.size[1]),
            self.mouse_down,
        )

    @staticmethod
    def _event_size(event: pygame.event.Event) -> tuple[int, int] | None:
        size = getattr(event, "size", None)
        if size is not None:
            width, height = size
        else:
            width = getattr(event, "w", getattr(event, "x", None))
            height = getattr(event, "h", getattr(event, "y", None))
        if width is None or height is None:
            return None
        width, height = int(width), int(height)
        if width <= 0 or height <= 0:
            return None
        return (width, height)

    def _desktop_size(self) -> tuple[int, int]:
        sizes = pygame.display.get_desktop_sizes()
        if sizes:
            width, height = sizes[0]
        else:
            info = pygame.display.Info()
            width, height = info.current_w, info.current_h
        if width <= 0 or height <= 0:
            return self.screen.get_size()
        return (int(width), int(height))

    def _toggle_fullscreen(self) -> None:
        if self.fullscreen:
            size = self.windowed_size
            flags = WINDOWED_FLAGS
        else:
            self.windowed_size = self.screen.get_size()
            size = self._desktop_size()
            flags = pygame.FULLSCREEN
        self.screen = pygame.display.set_mode(size, flags)
        if flags != pygame.FULLSCREEN and self.screen.get_size() != size:
            self.screen = pygame.display.set_mode(size, flags)
        self.fullscreen = not self.fullscreen
        pygame.event.clear(RESIZE_EVENT_TYPES)
        self._resize(self.screen.get_size())

    def _resize(self, size: tuple[int, int]) -> None:
        if self.fullscreen:
            size = self.screen.get_size()
        elif size != self.screen.get_size():
            self.screen = pygame.display.set_mode(size, WINDOWED_FLAGS)
            self.windowed_size = size
        if size == self.size:
            return
        self.size = size
        self.world.resize(size)
        self.library.resize(size)

    def _reset(self) -> None:
        self.scene3d = Scene()
        self._grabbed_scene_object_id = None
        self._resize_session_active = False
        self.workspace_status = "Cena reiniciada."

    # ---------------------------------------------------------------- update (lógica preservada)
    def _update(self, dt: float) -> None:
        # animação biblioteca
        target = 1.0 if self.library_open else 0.0
        self._library_anim += (target - self._library_anim) * min(1.0, dt * 10.0)
        if abs(self._library_anim - target) < 0.01:
            self._library_anim = target
        if self._toast_t > 0:
            self._toast_t = max(0.0, self._toast_t - dt)

        interaction = self.tracker.update()
        width, height = self.size
        if interaction is not None:
            self.pointer = pygame.Vector2(interaction.x * width, interaction.y * height)

        # Gestos das mãos (lógica preservada)
        self.gesture_state = self.gesture_controller.update(
            interaction,
            enabled=self.hand_control_enabled,
            resize_armed=self._resize_mode_armed,
        )
        gs = self.gesture_state

        # Joinha: ativa/desativa modo de escala com duas mãos
        if self.hand_control_enabled and gs is not None and gs.source == "mão" and getattr(gs, "thumbs_up_started", False):
            now_t = time.time()
            if (now_t - self._thumb_last_toggle) > 1.2:
                self._resize_mode_armed = not self._resize_mode_armed
                self._thumb_last_toggle = now_t
                if self._resize_mode_armed:
                    self.workspace_status = "Modo escala ATIVADO (joinha): use 2 mãos para aumentar/diminuir"
                    self._toast_msg("Modo escala ATIVADO (2 mãos)")
                else:
                    self.workspace_status = "Modo escala desativado"
                    self._toast_msg("Modo escala desativado")

        # Cursor suavizado para controle por mão
        if self.hand_control_enabled and gs is not None and gs.source == "mão":
            self.pointer = pygame.Vector2(gs.cursor_x * width, gs.cursor_y * height)

        # Biblioteca: hover/seleção por gesto
        if self.library_open and self.hand_control_enabled and gs is not None and gs.source == "mão":
            self.library._pointer = (self.pointer.x, self.pointer.y)
            self.library._update_hover()
            in_library = self.library._panel_rect().collidepoint(self.pointer.x, self.pointer.y)
            if gs.double_pinch and in_library:
                fig = self.library._hit_test_figure((self.pointer.x, self.pointer.y))
                if fig is not None:
                    self.library.select_figure(fig, source="mão")
                self.library.open_selected_figure(source="mão")
            elif gs.pinch_started and in_library:
                self.library._handle_gesture_pinch((self.pointer.x, self.pointer.y))

        # Área de trabalho 3D: gestos (lógica preservada)
        if self.hand_control_enabled and gs is not None and gs.source == "mão":
            in_library = self.library_open and self.library._panel_rect().collidepoint(self.pointer.x, self.pointer.y)

            if gs.resize_mode:
                obj = self.scene3d.get_selected()
                if in_library:
                    self._resize_feedback.update({
                        "active": False, "status": "interrompido",
                        "percent": int(round(((obj.scale if obj else 1.0) / 1.0) * 100)),
                        "hands_detected": gs.resize_hands_detected,
                        "pinches_active": gs.resize_pinches_active,
                        "message": "Mova as mãos para a área 3D",
                    })
                    self.workspace_status = "Redimensionamento pausado: fora da área 3D"
                elif obj is None:
                    self._resize_feedback.update({
                        "active": False, "status": "interrompido", "percent": 100,
                        "hands_detected": gs.resize_hands_detected,
                        "pinches_active": gs.resize_pinches_active,
                        "message": "Selecione um objeto para redimensionar",
                    })
                    self.workspace_status = "Redimensionamento: selecione um objeto (sem alteração)"
                else:
                    if (not self._resize_session_active) or (self._resize_target_object_id != obj.id) or gs.resize_started:
                        self._resize_session_active = True
                        self._resize_base_scale = float(obj.scale)
                        self._resize_target_object_id = obj.id
                        self._grabbed_scene_object_id = None
                    ratio = max(0.2, min(3.0, float(getattr(gs, "resize_ratio", 1.0))))
                    new_scale = max(0.25, min(3.5, self._resize_base_scale * ratio))
                    obj.scale = new_scale
                    pct = int(round((new_scale / 1.0) * 100))
                    self._resize_feedback.update({
                        "active": True, "status": "ativo", "percent": pct,
                        "hands_detected": gs.resize_hands_detected,
                        "pinches_active": gs.resize_pinches_active,
                        "message": f"{obj.name} ({pct}%)",
                    })
                    self.workspace_status = f"Redimensionando: {obj.name} ({pct}%)"
                self._last_gesture_cursor = (self.pointer.x, self.pointer.y)
                return

            if gs.resize_ended:
                obj = self.scene3d.get_selected()
                pct = int(round(((obj.scale if obj else 1.0) / 1.0) * 100))
                status = "interrompido" if gs.resize_interrupted else "finalizado"
                self._resize_feedback.update({
                    "active": False, "status": status, "percent": pct,
                    "hands_detected": gs.resize_hands_detected,
                    "pinches_active": gs.resize_pinches_active,
                    "message": (obj.name if obj else "objeto"),
                })
                self.workspace_status = f"Redimensionamento {status}: {pct}%"
                self._resize_session_active = False
                self._resize_target_object_id = None

            if gs.fist_started:
                if self._grabbed_scene_object_id is not None:
                    obj = self.scene3d.get_selected()
                    if obj:
                        self.workspace_status = "Ação cancelada: objeto liberado (" + obj.name + ")"
                self._grabbed_scene_object_id = None

            if gs.open_hand and not gs.pinch and self._grabbed_scene_object_id is None and not in_library:
                if self._last_gesture_cursor is not None:
                    dx = (self.pointer.x - self._last_gesture_cursor[0])
                    dy = (self.pointer.y - self._last_gesture_cursor[1])
                    self.workspace_view.rotate(dx * 0.35, -dy * 0.35)

            if gs.two_fingers and not in_library and abs(gs.zoom_delta) > 0.0001:
                self.workspace_view.zoom(-gs.zoom_delta * 2.2)

            if gs.pinch_started and not in_library and not gs.fist:
                picked = self._pick_scene_object_at((self.pointer.x, self.pointer.y))
                if picked is not None:
                    self.scene3d.select_object(picked)
                    self._grabbed_scene_object_id = picked
                    obj = self.scene3d.get_selected()
                    if obj:
                        self.workspace_status = "Objeto agarrado: " + obj.name

            if gs.pinch and self._grabbed_scene_object_id is not None and self._last_gesture_cursor is not None:
                dx = (self.pointer.x - self._last_gesture_cursor[0]) / max(100.0, self.size[0] * 0.25)
                dy = -(self.pointer.y - self._last_gesture_cursor[1]) / max(100.0, self.size[1] * 0.25)
                obj = self.scene3d.get_selected()
                if obj and obj.id == self._grabbed_scene_object_id:
                    obj.position[0] += dx * 2.2
                    obj.position[1] += dy * 2.2

            if gs.pinch_released and self._grabbed_scene_object_id is not None:
                obj = self.scene3d.get_selected()
                if obj:
                    self.workspace_status = "Objeto solto: " + obj.name
                self._grabbed_scene_object_id = None

            self._last_gesture_cursor = (self.pointer.x, self.pointer.y)
        else:
            self._last_gesture_cursor = None

        if interaction is None or getattr(interaction, 'source', '') != 'mão':
            if self._grabbed_scene_object_id is not None and (interaction is None or getattr(interaction,'source','') != 'mão'):
                self._grabbed_scene_object_id = None
            if self._resize_session_active:
                self._resize_session_active = False
                self._resize_target_object_id = None
                self._resize_feedback.update({"active": False, "status": "interrompido", "message": "rastreamento da mão perdido"})

        # Workbench: sem fisica de bolas/particulas no modo principal.

    def _draw(self) -> None:
        self.screen.fill(THEME["bg"])
        self._draw_top_bar()

        w, h = self.size
        top_h = 56
        status_h = 30
        margin = 10
        gap = 10
        left_w = 0
        if self.library_open or self.library.open_progress > 0.01:
            panel_w = min(470, max(390, int(w * 0.34)))
            left_w = int(panel_w * max(0.0, min(1.0, self.library.open_progress))) + 10
        right_w = 320
        center = pygame.Rect(left_w + margin, top_h + margin, w - left_w - right_w - (margin * 2) - gap, h - top_h - status_h - margin - 8)
        right = pygame.Rect(w - right_w - margin, top_h + margin, right_w, h - top_h - status_h - margin - 8)
        if center.width < 320:
            center.width = 320
        if center.right > right.left - gap:
            center.width = max(200, right.left - gap - center.x)

        status = self.workspace_status
        gesture_text = ''
        if self.gesture_state is not None and self.hand_control_enabled:
            gesture_text = self.gesture_state.name
            if self._grabbed_scene_object_id is not None:
                gesture_text += " (arrastando)"
            elif getattr(self.gesture_state, 'resize_mode', False):
                gesture_text = "redimensionando"

        self._viewport_projected = self.workspace_view.render(self.screen, center, self.scene3d, status, gesture_text)

        # selection pulse feedback (discreet)
        if self._selection_pulse > 0 and self.scene3d.get_selected() is not None:
            sel = self.scene3d.get_selected()
            pts = self._viewport_projected.get(sel.id, [])
            if pts:
                cxp = sum(p[0] for p in pts) / len(pts)
                cyp = sum(p[1] for p in pts) / len(pts)
                radius = 18 + int((1.0 - self._selection_pulse) * 22)
                alpha = int(90 * self._selection_pulse)
                ring = pygame.Surface((radius * 2 + 4, radius * 2 + 4), pygame.SRCALPHA)
                pygame.draw.circle(ring, (*THEME["accent"], alpha), (ring.get_width() // 2, ring.get_height() // 2), radius, 2)
                self.screen.blit(ring, ring.get_rect(center=(int(cxp), int(cyp))))

        # biblioteca (painel esquerdo)
        if self.library_open or self.library.open_progress > 0.01:
            self.library.draw(self.screen)

        self._draw_right_panel(right)

        # preview da camera (discreto)
        frame = self.tracker.get_frame() if self.show_preview else None
        if frame is not None:
            cam_pos = (right.left - 210, h - status_h - 182)
            if cam_pos[0] < center.left + 10:
                cam_pos = (center.right - 210, h - status_h - 182)
            self._draw_camera_preview(frame, cam_pos)

        # Cursor visual da mao
        self._draw_hand_cursor()

        # Overlay discreto de redimensionamento
        self._draw_resize_overlay(center)

        self._draw_status_bar()
        pygame.display.flip()

    def _draw_top_bar(self) -> None:
        w, _ = self.size
        bar = pygame.Rect(0, 0, w, 56)
        pygame.draw.rect(self.screen, THEME["panel_2"], bar)
        pygame.draw.line(self.screen, THEME["border"], (0, 55), (w, 55), 1)
        pygame.draw.rect(self.screen, THEME["accent"], (0, 0, w, 2))

        font_brand = pygame.font.SysFont('Segoe UI, Arial', 18, bold=True)
        font_small = pygame.font.SysFont('Segoe UI, Arial', 12)
        font_menu = pygame.font.SysFont('Segoe UI, Arial', 13)

        brand = font_brand.render('TELECINESE', True, THEME["text"])
        self.screen.blit(brand, (16, 10))
        subtitle = font_small.render('Workbench de Arquitetura e Modelagem 3D', True, THEME["text_muted"])
        self.screen.blit(subtitle, (16, 32))

        menus = ['Arquivo', 'Projeto', 'Biblioteca', 'Visualizacao', 'Configuracoes']
        x = 320
        mouse = pygame.mouse.get_pos()
        for m in menus:
            surf = font_menu.render(m, True, THEME["text_muted"])
            hit = pygame.Rect(x - 8, 12, surf.get_width() + 16, 30)
            if hit.collidepoint(mouse):
                pygame.draw.rect(self.screen, (52, 60, 70), hit, border_radius=4)
                surf = font_menu.render(m, True, THEME["text"])
            self.screen.blit(surf, (x, 18))
            x += surf.get_width() + 28

        right_x = w - 16
        badges = [
            ("F Tela cheia", THEME["panel_alt"]),
            ("P Camera", THEME["panel_alt"]),
            ("L Biblioteca", THEME["panel_alt"] if not self.library_open else THEME["accent_soft"]),
            ("G Gestos", THEME["accent_soft"] if self.hand_control_enabled else THEME["panel_alt"]),
        ]
        for label, bg in reversed(badges):
            s = font_small.render(label, True, THEME["text"] if ('Gestos' in label or 'Biblioteca' in label) else THEME["text_muted"])
            bw = s.get_width() + 16
            bx = right_x - bw
            box = pygame.Rect(bx, 15, bw, 24)
            pygame.draw.rect(self.screen, bg, box, border_radius=4)
            pygame.draw.rect(self.screen, THEME["border_soft"], box, 1, border_radius=4)
            self.screen.blit(s, (bx + 8, 18))
            right_x = bx - 8

    def _draw_status_bar(self) -> None:
        w, h = self.size
        bar = pygame.Rect(0, h - 30, w, 30)
        pygame.draw.rect(self.screen, THEME["panel_2"], bar)
        pygame.draw.line(self.screen, THEME["border"], (0, h - 30), (w, h - 30), 1)
        font = pygame.font.SysFont('Segoe UI, Arial', 12)

        sel = self.scene3d.get_selected()
        project = "Projeto: Workspace Local"
        sel_txt = f"Selecao: {sel.name} (#{sel.id})" if sel else "Selecao: nenhuma"
        obj_txt = f"Objetos: {len(self.scene3d.objects)}"
        hand = 'detectada' if (self.gesture_state and self.gesture_state.hand_detected) else 'nao detectada'
        gest = (self.gesture_state.name if (self.gesture_state and self.hand_control_enabled) else 'desativado')
        cam = self.tracker.status
        parts = [project, sel_txt, obj_txt, f"Mao: {hand}", f"Gesto: {gest}", f"Camera: {cam}"]
        text = "  |  ".join(parts)
        surf = font.render(text[:240], True, THEME["text_muted"])
        self.screen.blit(surf, (12, h - 21))

        fps = font.render(f"{self.fps:4.0f} FPS", True, THEME["text_muted"])
        self.screen.blit(fps, (w - fps.get_width() - 12, h - 21))

    def _draw_right_panel(self, rect) -> None:
        pygame.draw.rect(self.screen, THEME["panel"], rect, border_radius=6)
        pygame.draw.rect(self.screen, THEME["border"], rect, 1, border_radius=6)
        font = pygame.font.SysFont('Segoe UI, Arial', 14, bold=True)
        small = pygame.font.SysFont('Segoe UI, Arial', 12)
        tiny = pygame.font.SysFont('Segoe UI, Arial', 11)

        self.screen.blit(font.render('PAINEL DE PROPRIEDADES', True, THEME["text"]), (rect.x + 14, rect.y + 12))
        self.screen.blit(tiny.render('Objeto selecionado e controle por gestos', True, THEME["text_muted"]), (rect.x + 14, rect.y + 32))
        pygame.draw.line(self.screen, THEME["border_soft"], (rect.x + 12, rect.y + 52), (rect.right - 12, rect.y + 52), 1)

        y = rect.y + 64
        sel = self.scene3d.get_selected()
        fig = self.selected_library_figure

        self.screen.blit(small.render('OBJETO', True, THEME["text_muted"]), (rect.x + 14, y))
        y += 20
        if sel:
            lines = [
                ('Nome', sel.name),
                ('ID da cena', f"#{sel.id}"),
                ('Categoria', sel.category),
                ('Origem', sel.source),
            ]
        elif fig:
            lines = [
                ('Nome', fig.name),
                ('Tipo', 'Figura da biblioteca'),
                ('Categoria', fig.category),
                ('Status', 'Selecionada (nao inserida)'),
            ]
        else:
            lines = [('Status', 'Nenhum objeto selecionado')]

        for label, value in lines:
            self.screen.blit(tiny.render(label, True, THEME["text_muted"]), (rect.x + 14, y))
            self.screen.blit(small.render(str(value)[:36], True, THEME["text"]), (rect.x + 130, y))
            y += 22

        y += 6
        pygame.draw.line(self.screen, THEME["border_soft"], (rect.x + 12, y), (rect.right - 12, y), 1)
        y += 10

        self.screen.blit(small.render('TRANSFORMACAO', True, THEME["text_muted"]), (rect.x + 14, y))
        y += 20
        if sel:
            transform_rows = [
                ('Posicao X/Y/Z', f"{sel.position[0]:.2f}  |  {sel.position[1]:.2f}  |  {sel.position[2]:.2f}"),
                ('Rotacao X/Y/Z', f"{sel.rotation[0]:.1f}°  |  {sel.rotation[1]:.1f}°  |  {sel.rotation[2]:.1f}°"),
                ('Escala', f"{sel.scale:.2f}x ({int(round(sel.scale * 100))}%)"),
                ('Geometria', f"{len(sel.vertices)} vertices / {len(sel.edges)} arestas"),
            ]
        else:
            transform_rows = [
                ('Posicao X/Y/Z', '-'),
                ('Rotacao X/Y/Z', '-'),
                ('Escala', '-'),
                ('Geometria', '-'),
            ]
        for label, value in transform_rows:
            self.screen.blit(tiny.render(label, True, THEME["text_muted"]), (rect.x + 14, y))
            y += 16
            self.screen.blit(small.render(str(value), True, THEME["text"]), (rect.x + 14, y))
            y += 22

        bar_x = rect.x + 14
        bar_w = rect.width - 28
        bar_y = y + 2
        pygame.draw.rect(self.screen, (50, 58, 68), (bar_x, bar_y, bar_w, 8), border_radius=4)
        scale_val = sel.scale if sel else 1.0
        t = max(0.0, min(1.0, (scale_val - 0.25) / (3.5 - 0.25)))
        fill_w = max(4, int(bar_w * t))
        pygame.draw.rect(self.screen, THEME["accent"], (bar_x, bar_y, fill_w, 8), border_radius=4)
        self.screen.blit(tiny.render("0.25x", True, THEME["text_muted"]), (bar_x, bar_y + 12))
        end_txt = tiny.render("3.5x", True, THEME["text_muted"])
        self.screen.blit(end_txt, (bar_x + bar_w - end_txt.get_width(), bar_y + 12))
        y = bar_y + 34

        pygame.draw.line(self.screen, THEME["border_soft"], (rect.x + 12, y), (rect.right - 12, y), 1)
        y += 10
        self._draw_gesture_panel(rect, y)

        hint = tiny.render('Atalhos: L biblioteca | G gestos | C camera | P preview | Del remover', True, THEME["text_muted"])
        hint2 = tiny.render('Mouse: clique seleciona | botao dir. orbita | scroll zoom', True, THEME["text_muted"])
        self.screen.blit(hint, (rect.x + 14, rect.bottom - 34))
        self.screen.blit(hint2, (rect.x + 14, rect.bottom - 20))

    def _draw_gesture_panel(self, rect, y) -> None:
        font = pygame.font.SysFont('Segoe UI, Arial', 12, bold=True)
        small = pygame.font.SysFont('Segoe UI, Arial', 12)
        tiny = pygame.font.SysFont('Segoe UI, Arial', 11)
        self.screen.blit(font.render('CONTROLE POR GESTOS', True, THEME["text_muted"]), (rect.x + 14, y))
        y += 20

        gs = self.gesture_state
        hand_detected = bool(gs and gs.hand_detected and gs.source == 'mão')
        gesture_name = gs.name if (gs and self.hand_control_enabled) else ('desativado' if not self.hand_control_enabled else 'nenhum')
        selected = self.scene3d.get_selected()
        resize_active = bool(gs and getattr(gs, 'resize_mode', False))
        camera_state = "ativa" if (self.tracker.camera_available and self.tracker.camera_enabled) else ("desligada" if self.tracker.camera_available else "indisponivel")

        rows = [
            ("Mao detectada", "Sim" if hand_detected else "Nao"),
            ("Gesto reconhecido", gesture_name),
            ("Objeto selecionado", (selected.name if selected else "Nenhum")),
            ("Modo escala (joinha)", "ARMADO" if self._resize_mode_armed else "Desativado"),
            ("Redimensionamento 2 maos", "Ativo" if resize_active else ("Disponivel" if selected else "Selecione um objeto")),
            ("Estado da camera", camera_state),
        ]
        for label, value in rows:
            self.screen.blit(tiny.render(label, True, THEME["text_muted"]), (rect.x + 14, y))
            value_color = THEME["text"]
            if "Ativo" in value or value == "Sim":
                value_color = THEME["accent_2"]
            elif value in ("Nao", "Nenhum", "indisponivel"):
                value_color = THEME["text_muted"]
            self.screen.blit(small.render(str(value)[:28], True, value_color), (rect.x + 170, y))
            y += 20

        y += 2
        hands = getattr(gs, 'resize_hands_detected', 0) if gs else (1 if hand_detected else 0)
        pinches = getattr(gs, 'resize_pinches_active', 0) if gs else (1 if (gs and getattr(gs, 'pinch', False)) else 0)
        chip_text = f"Maos: {hands}   Pincas ativas: {pinches}   Controle: {'ON' if self.hand_control_enabled else 'OFF'}"
        chip = tiny.render(chip_text, True, THEME["text_muted"])
        self.screen.blit(chip, (rect.x + 14, y))

    def _draw_camera_preview(self, frame, pos) -> None:
        data, fw, fh = frame
        try:
            surf = pygame.image.frombuffer(data, (fw, fh), 'RGB')
            surf = pygame.transform.smoothscale(surf, (196, 147))
            x, y = pos
            panel = pygame.Rect(x - 6, y - 28, 208, 184)
            pygame.draw.rect(self.screen, THEME["panel_2"], panel, border_radius=6)
            pygame.draw.rect(self.screen, THEME["border"], panel, 1, border_radius=6)
            font = pygame.font.SysFont('Segoe UI, Arial', 11, bold=True)
            tiny = pygame.font.SysFont('Segoe UI, Arial', 10)
            self.screen.blit(font.render('CAMERA / RASTREAMENTO', True, THEME["text"]), (x, y - 20))
            status = "Ativa" if (self.tracker.camera_enabled and self.tracker.camera_available) else "Indisponivel"
            color = THEME["accent_2"] if status == "Ativa" else THEME["text_muted"]
            pygame.draw.circle(self.screen, color, (x + 188, y - 14), 4)
            self.screen.blit(surf, (x, y))
            pygame.draw.rect(self.screen, THEME["border_soft"], (x, y, 196, 147), 1)
            self.screen.blit(tiny.render(self.tracker.status[:34], True, THEME["text_muted"]), (x, y + 152))
        except Exception:
            return

    def _draw_hand_cursor(self) -> None:
        gs = self.gesture_state
        if not self.hand_control_enabled or gs is None:
            return
        if not getattr(gs, 'cursor_visible', False) or not getattr(gs, 'hand_detected', False):
            return
        if getattr(gs, 'source', '') != 'mão':
            return

        x, y = int(self.pointer.x), int(self.pointer.y)
        name = getattr(gs, 'name', '')
        if getattr(gs, 'resize_mode', False) or name == 'redimensionamento':
            color = (120, 210, 180)
            radius = 11
            label = 'redimensionando'
        elif self._grabbed_scene_object_id is not None or name == 'pinça':
            color = (255, 170, 90)
            radius = 10
            label = 'segurando'
        elif name == 'mão aberta':
            color = (120, 200, 255)
            radius = 12
            label = 'camera'
        elif name == 'dois dedos':
            color = (170, 220, 140)
            radius = 11
            label = 'zoom'
        elif name == 'punho fechado':
            color = (220, 120, 120)
            radius = 9
            label = 'cancelar'
        else:
            color = (130, 190, 255)
            radius = 8
            label = 'cursor'

        pygame.draw.circle(self.screen, color, (x, y), radius, 2)
        pygame.draw.circle(self.screen, (240, 244, 248), (x, y), 2)
        pygame.draw.line(self.screen, color, (x - radius - 4, y), (x - 3, y), 1)
        pygame.draw.line(self.screen, color, (x + 3, y), (x + radius + 4, y), 1)
        pygame.draw.line(self.screen, color, (x, y - radius - 4), (x, y - 3), 1)
        pygame.draw.line(self.screen, color, (x, y + 3), (x, y + radius + 4), 1)

        font = pygame.font.SysFont('Segoe UI, Arial', 12)
        txt = font.render(label, True, (230, 235, 240))
        pad = 4
        box = pygame.Rect(x + 14, y + 10, txt.get_width() + pad * 2, txt.get_height() + pad * 2)
        if box.right > self.size[0] - 5:
            box.x = x - 14 - box.width
        if box.bottom > self.size[1] - 5:
            box.y = y - 10 - box.height
        pygame.draw.rect(self.screen, (35, 40, 46), box, border_radius=4)
        pygame.draw.rect(self.screen, (80, 90, 100), box, 1, border_radius=4)
        self.screen.blit(txt, (box.x + pad, box.y + pad))

    def _draw_resize_overlay(self, viewport_rect) -> None:
        """HUD discreto do gesto de redimensionamento com duas mãos."""
        gs = self.gesture_state
        fb = getattr(self, "_resize_feedback", None) or {}
        status = fb.get("status") or (getattr(gs, "resize_status", "") if gs else "")
        active = bool(fb.get("active")) or (bool(getattr(gs, "resize_mode", False)) if gs else False)
        ended_now = bool(getattr(gs, "resize_ended", False)) if gs else False
        if not (active or ended_now):
            return
        if not self.hand_control_enabled or gs is None or getattr(gs, "source", "") != "mão":
            return

        hands = int(fb.get("hands_detected", getattr(gs, "resize_hands_detected", 0) if gs else 0))
        pinches = int(fb.get("pinches_active", getattr(gs, "resize_pinches_active", 0) if gs else 0))
        pct = int(fb.get("percent", 100))
        msg = str(fb.get("message", ""))

        panel_w = 290
        panel_h = 90
        x = viewport_rect.right - panel_w - 10
        y = viewport_rect.top + 10
        panel = pygame.Rect(x, y, panel_w, panel_h)
        bg = pygame.Surface((panel.width, panel.height), pygame.SRCALPHA)
        bg.fill((30, 38, 46, 210))
        self.screen.blit(bg, panel.topleft)
        border_color = THEME["accent"] if status == "ativo" else THEME["border"]
        pygame.draw.rect(self.screen, border_color, panel, 1, border_radius=6)

        font_title = pygame.font.SysFont("Segoe UI, Arial", 13, bold=True)
        font = pygame.font.SysFont("Segoe UI, Arial", 12)
        title = "REDIMENSIONANDO" if status == "ativo" else "REDIMENSIONAMENTO"
        title_surf = font_title.render(title, True, THEME["text"])
        self.screen.blit(title_surf, (x + 12, y + 10))

        status_label = {
            "ativo": "Ativo",
            "finalizado": "Finalizado",
            "interrompido": "Interrompido",
        }.get(status, "Aguardando")
        line1 = f"Estado: {status_label}  |  Escala: {pct}%"
        line2 = f"Maos detectadas: {hands}/2  |  Pincas: {pinches}/2"
        self.screen.blit(font.render(line1, True, THEME["text_muted"]), (x + 12, y + 34))
        self.screen.blit(font.render(line2, True, THEME["text_muted"]), (x + 12, y + 52))
        if msg:
            self.screen.blit(font.render(msg[:42], True, THEME["accent_2"]), (x + 12, y + 68))

        dot_y = y + 20
        for i in range(2):
            cx = x + panel_w - 22 - i * 16
            detected = hands > i
            pinched = pinches > i
            fill = THEME["accent"] if (detected and pinched) else ((150, 165, 180) if detected else (80, 90, 100))
            pygame.draw.circle(self.screen, fill, (cx, dot_y), 5)
            pygame.draw.circle(self.screen, THEME["border"], (cx, dot_y), 5, 1)


def main() -> None:
    Game().run()


if __name__ == "__main__":
    main()
