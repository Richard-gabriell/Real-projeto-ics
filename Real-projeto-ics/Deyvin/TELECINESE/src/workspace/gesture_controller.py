from __future__ import annotations

from dataclasses import dataclass
import time
import math


@dataclass
class GestureState:
    name: str = "nenhum"
    action: str = "nenhuma"
    cursor_x: float = 0.5
    cursor_y: float = 0.5
    cursor_visible: bool = False
    hand_detected: bool = False
    pinch: bool = False
    pinch_started: bool = False
    pinch_released: bool = False
    double_pinch: bool = False
    open_hand: bool = False
    pointing: bool = False
    two_fingers: bool = False
    fist: bool = False
    fist_started: bool = False
    thumbs_up: bool = False
    thumbs_up_started: bool = False
    dragging: bool = False
    source: str = "none"
    zoom_delta: float = 0.0
    # Redimensionamento com duas mãos (pinça + pinça)
    resize_mode: bool = False
    resize_started: bool = False
    resize_ended: bool = False
    resize_interrupted: bool = False
    resize_hands_detected: int = 0
    resize_pinches_active: int = 0
    resize_distance: float = 0.0
    resize_ratio: float = 1.0
    resize_status: str = ""  # "ativo", "finalizado", "interrompido"


class GestureController:
    def __init__(self):
        self.smooth_x = 0.5
        self.smooth_y = 0.5
        self.smoothing = 0.35
        self._was_pinch = False
        self._last_pinch_time = 0.0
        self._pinch_count = 0
        self._double_pinch_window = 0.45
        self._last_action_time = 0.0
        self._action_cooldown = 0.20
        self._dragging = False
        self._was_fist = False
        self._was_thumbs_up = False
        self._last_zoom_y = None
        # Estado do redimensionamento com duas mãos
        self._resize_active = False
        self._resize_start_distance = None
        self._resize_raw_ratio = 1.0
        self._resize_ratio_smooth = 1.0
        self._resize_smoothing = 0.25
        self._resize_min_distance = 0.05  # distância normalizada mínima entre pinças

    def update(self, interaction, enabled: bool = True, resize_armed: bool = False) -> GestureState:
        st = GestureState()
        if not enabled or interaction is None:
            # Se o gesto de resize estava ativo e a interação sumiu, interrompe com segurança.
            if self._resize_active:
                st.resize_ended = True
                st.resize_interrupted = True
                st.resize_status = "interrompido"
                st.action = "redimensionamento interrompido"
                st.name = "redimensionamento"
            self._was_pinch = False
            self._dragging = False
            self._was_fist = False
            self._was_thumbs_up = False
            self._last_zoom_y = None
            self._reset_resize_state()
            return st

        source = getattr(interaction, "source", "mouse")
        st.source = source

        # Modo mouse: mantém compatibilidade, sem cursor de mão
        if source != "mão":
            st.cursor_x = float(getattr(interaction, "x", 0.5))
            st.cursor_y = float(getattr(interaction, "y", 0.5))
            self.smooth_x = st.cursor_x
            self.smooth_y = st.cursor_y
            st.pinch = bool(getattr(interaction, "active", False))
            st.pointing = True
            st.name = "mouse"
            st.action = "controle por mouse"
            st.cursor_visible = False
            st.hand_detected = False
            st.pinch_started = st.pinch and not self._was_pinch
            st.pinch_released = (not st.pinch) and self._was_pinch
            self._was_pinch = st.pinch
            self._was_fist = False
            self._last_zoom_y = None
            self._reset_resize_state()
            return st

        st.hand_detected = True
        st.cursor_visible = True

        # Suavização do cursor (ponta do indicador)
        tx = float(getattr(interaction, "x", self.smooth_x))
        ty = float(getattr(interaction, "y", self.smooth_y))
        self.smooth_x += (tx - self.smooth_x) * self.smoothing
        self.smooth_y += (ty - self.smooth_y) * self.smoothing
        st.cursor_x = self.smooth_x
        st.cursor_y = self.smooth_y

        pinch = bool(getattr(interaction, "active", False))
        st.pinch = pinch
        st.pinch_started = pinch and not self._was_pinch
        st.pinch_released = (not pinch) and self._was_pinch

        hands = list(getattr(interaction, "hands", None) or [])
        st.resize_hands_detected = len(hands)
        pinching_hands = [h for h in hands if bool(getattr(h, "active", False))]
        st.resize_pinches_active = len(pinching_hands)

        # --- Gesto prioritário: redimensionamento com duas mãos ---
        # Modo armado por joinha: basta 2 mãos detectadas (sem precisar de pinça dupla).
        resize_pair_active = (len(hands) >= 2 and len(pinching_hands) >= 2) or (resize_armed and len(hands) >= 2)
        if resize_pair_active:
            # Usa as duas mãos com pinça mais fortes quando disponíveis; senão usa as duas primeiras mãos.
            if len(pinching_hands) >= 2:
                pair = sorted(pinching_hands, key=lambda h: float(getattr(h, "pinch", 0.0)), reverse=True)[:2]
            else:
                pair = hands[:2]
            d = self._hand_distance(pair[0], pair[1])
            st.resize_distance = d

            if not self._resize_active:
                self._resize_active = True
                self._resize_start_distance = max(d, self._resize_min_distance)
                self._resize_raw_ratio = 1.0
                self._resize_ratio_smooth = 1.0
                st.resize_started = True
            else:
                base = self._resize_start_distance or max(d, self._resize_min_distance)
                base = max(base, self._resize_min_distance)
                raw_ratio = d / base
                # Limita variação por frame para evitar saltos (instabilidade de tracking).
                raw_ratio = max(0.6, min(1.6, raw_ratio))
                self._resize_raw_ratio = raw_ratio
                self._resize_ratio_smooth += (raw_ratio - self._resize_ratio_smooth) * self._resize_smoothing

            st.resize_mode = True
            st.resize_ratio = self._resize_ratio_smooth
            st.resize_status = "ativo"
            st.name = "redimensionamento"
            st.action = "redimensionar objeto selecionado"
            st.cursor_visible = True
            st.dragging = False
            # Neutraliza eventos de pinça simples/dupla para evitar conflitos.
            st.pinch = False
            st.pinch_started = False
            st.pinch_released = False
            st.double_pinch = False
            # Bloqueia gestos de uma mão enquanto as duas pinças estão ativas.
            self._was_pinch = pinch
            self._was_fist = False
            self._last_zoom_y = None
            self._dragging = False
            return st

        # Se estava redimensionando e perdeu a condição de duas pinças, finaliza com segurança.
        if self._resize_active:
            # Se ainda há 2 mãos mas não há 2 pinças, é soltura normal; se caiu para <2 mãos, interrupção.
            interrupted = len(hands) < 2
            st.resize_ended = True
            st.resize_interrupted = interrupted
            st.resize_status = "interrompido" if interrupted else "finalizado"
            st.name = "redimensionamento"
            st.action = "redimensionamento interrompido" if interrupted else "redimensionamento finalizado"
            st.resize_ratio = self._resize_ratio_smooth
            st.resize_distance = 0.0
            self._reset_resize_state()
            # Neutraliza transição para não disparar clique/arrasto fantasma.
            st.pinch = False
            st.pinch_started = False
            st.pinch_released = False
            st.double_pinch = False
            st.dragging = False
            self._was_pinch = pinch
            self._was_fist = False
            self._last_zoom_y = None
            self._dragging = False
            return st

        now = time.time()
        if st.pinch_started:
            if (now - self._last_pinch_time) <= self._double_pinch_window:
                self._pinch_count += 1
            else:
                self._pinch_count = 1
            self._last_pinch_time = now
            # Evita confundir duas pinças simultâneas com pinça dupla:
            # só conta pinça dupla quando NÃO há duas pinças ativas ao mesmo tempo.
            if (
                self._pinch_count >= 2
                and (now - self._last_action_time) > self._action_cooldown
                and len(pinching_hands) < 2
            ):
                st.double_pinch = True
                self._last_action_time = now
                self._pinch_count = 0

        landmarks = getattr(interaction, "landmarks", None) or []
        open_hand = self._is_open_hand(landmarks)
        pointing = self._is_pointing(landmarks, pinch)
        two_fingers = self._is_two_fingers(landmarks, pinch)
        fist = self._is_fist(landmarks, pinch)
        thumbs_up = self._is_thumbs_up(landmarks, pinch)

        st.open_hand = open_hand
        st.pointing = pointing
        st.two_fingers = two_fingers
        st.fist = fist
        st.fist_started = fist and not self._was_fist
        st.thumbs_up = thumbs_up
        st.thumbs_up_started = thumbs_up and not self._was_thumbs_up

        # Prioridade de gestos (evita conflitos)
        if st.double_pinch:
            st.name = "pinça dupla"
            st.action = "inserir/confirmar na biblioteca"
            self._dragging = False
        elif thumbs_up:
            st.name = "joinha"
            st.action = "ativar/desativar modo escala (2 mãos)"
            self._dragging = False
            self._last_zoom_y = None
        elif fist:
            st.name = "punho fechado"
            st.action = "cancelar/liberar seleção"
            self._dragging = False
        elif pinch:
            st.name = "pinça"
            st.action = "selecionar/arrastar/soltar"
            self._dragging = True
        elif two_fingers:
            st.name = "dois dedos"
            st.action = "zoom da visualização"
            self._dragging = False
            # zoom por movimento vertical dos dois dedos (indicador+medio)
            try:
                y = (landmarks[8].y + landmarks[12].y) / 2.0
                if self._last_zoom_y is not None:
                    dy = self._last_zoom_y - y
                    # limiar pequeno para evitar tremor
                    if abs(dy) > 0.003:
                        st.zoom_delta = max(-0.2, min(0.2, dy * 6.0))
                self._last_zoom_y = y
            except Exception:
                self._last_zoom_y = None
        elif open_hand:
            st.name = "mão aberta"
            st.action = "rotacionar câmera"
            self._dragging = False
            self._last_zoom_y = None
        elif pointing:
            st.name = "indicador"
            st.action = "mover cursor"
            self._dragging = False
            self._last_zoom_y = None
        else:
            st.name = "mão detectada"
            st.action = "aguardando gesto"
            self._dragging = False
            self._last_zoom_y = None

        if not two_fingers:
            # reseta referência de zoom quando sai do gesto
            self._last_zoom_y = None if not two_fingers else self._last_zoom_y

        st.dragging = self._dragging and pinch
        self._was_pinch = pinch
        self._was_fist = fist
        self._was_thumbs_up = thumbs_up
        return st

    def _reset_resize_state(self):
        self._resize_active = False
        self._resize_start_distance = None
        self._resize_raw_ratio = 1.0
        self._resize_ratio_smooth = 1.0

    def _pinch_distance(self, hand_a, hand_b):
        """Distância normalizada entre os pontos de pinça (polegar+indicador) das duas mãos."""
        ax = (float(getattr(hand_a.landmarks[4], "x", 0.0)) + float(getattr(hand_a.landmarks[8], "x", 0.0))) * 0.5
        ay = (float(getattr(hand_a.landmarks[4], "y", 0.0)) + float(getattr(hand_a.landmarks[8], "y", 0.0))) * 0.5
        bx = (float(getattr(hand_b.landmarks[4], "x", 0.0)) + float(getattr(hand_b.landmarks[8], "x", 0.0))) * 0.5
        by = (float(getattr(hand_b.landmarks[4], "y", 0.0)) + float(getattr(hand_b.landmarks[8], "y", 0.0))) * 0.5
        return math.hypot(ax - bx, ay - by)

    def _hand_distance(self, hand_a, hand_b):
        """Distância entre mãos para escala. Usa centro da palma (landmark 0/9 médio) como referência estável."""
        def center(hand):
            lm = hand.landmarks
            # centro aproximado da palma (wrist + middle_mcp)
            cx = (float(getattr(lm[0], "x", 0.0)) + float(getattr(lm[9], "x", 0.0))) * 0.5
            cy = (float(getattr(lm[0], "y", 0.0)) + float(getattr(lm[9], "y", 0.0))) * 0.5
            return cx, cy
        ax, ay = center(hand_a)
        bx, by = center(hand_b)
        return math.hypot(ax - bx, ay - by)

    def _dist(self, a, b):
        return math.hypot(a.x - b.x, a.y - b.y)

    def _is_finger_extended(self, landmarks, tip, pip):
        try:
            wrist = landmarks[0]
            tip_l = landmarks[tip]
            pip_l = landmarks[pip]
            return self._dist(tip_l, wrist) > self._dist(pip_l, wrist) * 1.05
        except Exception:
            return False

    def _is_open_hand(self, landmarks):
        if not landmarks or len(landmarks) < 21:
            return False
        try:
            idx = self._is_finger_extended(landmarks, 8, 6)
            mid = self._is_finger_extended(landmarks, 12, 10)
            ring = self._is_finger_extended(landmarks, 16, 14)
            pinky = self._is_finger_extended(landmarks, 20, 18)
            thumb = self._dist(landmarks[4], landmarks[17]) > self._dist(landmarks[3], landmarks[17]) * 1.05
            extended = sum([idx, mid, ring, pinky, thumb])
            return extended >= 4
        except Exception:
            return False

    def _is_pointing(self, landmarks, pinch):
        if pinch or not landmarks or len(landmarks) < 21:
            return False
        try:
            idx = self._is_finger_extended(landmarks, 8, 6)
            mid = self._is_finger_extended(landmarks, 12, 10)
            ring = self._is_finger_extended(landmarks, 16, 14)
            pinky = self._is_finger_extended(landmarks, 20, 18)
            return idx and (not mid) and (not ring) and (not pinky)
        except Exception:
            return False

    def _is_two_fingers(self, landmarks, pinch):
        if pinch or not landmarks or len(landmarks) < 21:
            return False
        try:
            idx = self._is_finger_extended(landmarks, 8, 6)
            mid = self._is_finger_extended(landmarks, 12, 10)
            ring = self._is_finger_extended(landmarks, 16, 14)
            pinky = self._is_finger_extended(landmarks, 20, 18)
            # indicador + medio levantados, anelar/minimo fechados
            return idx and mid and (not ring) and (not pinky)
        except Exception:
            return False

    def _is_fist(self, landmarks, pinch):
        if pinch or not landmarks or len(landmarks) < 21:
            return False
        try:
            idx = self._is_finger_extended(landmarks, 8, 6)
            mid = self._is_finger_extended(landmarks, 12, 10)
            ring = self._is_finger_extended(landmarks, 16, 14)
            pinky = self._is_finger_extended(landmarks, 20, 18)
            thumb = self._dist(landmarks[4], landmarks[17]) > self._dist(landmarks[3], landmarks[17]) * 1.10
            extended = sum([idx, mid, ring, pinky, thumb])
            return extended <= 1
        except Exception:
            return False

    def _is_thumbs_up(self, landmarks, pinch):
        if pinch or not landmarks or len(landmarks) < 21:
            return False
        try:
            # Polegar apontando para cima (y menor no topo da imagem)
            thumb_tip = landmarks[4]
            thumb_ip = landmarks[3]
            thumb_mcp = landmarks[2]
            thumb_up = (thumb_tip.y < thumb_ip.y < thumb_mcp.y)

            # Outros dedos dobrados
            idx_curled = landmarks[8].y > landmarks[6].y
            mid_curled = landmarks[12].y > landmarks[10].y
            ring_curled = landmarks[16].y > landmarks[14].y
            pinky_curled = landmarks[20].y > landmarks[18].y

            # Polegar precisa estar "estendido" para cima (distância vertical relevante)
            thumb_extended = abs(thumb_tip.y - thumb_mcp.y) > 0.04
            return bool(thumb_up and thumb_extended and idx_curled and mid_curled and ring_curled and pinky_curled)
        except Exception:
            return False
