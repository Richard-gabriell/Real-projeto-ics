"""Rastreamento de mão com câmera + MediaPipe.

Compatível com as duas APIs do MediaPipe:

* legada (``mp.solutions.hands.Hands``);
* nova (``HandLandmarker``, usada no MediaPipe 1.x), que precisa do modelo
  ``hand_landmarker.task``. Coloque o arquivo em ``assets/`` (ao lado de
  ``src/``) ou informe o caminho em ``MEDIAPIPE_HAND_MODEL``.

O módulo detecta até duas mãos, desenha os 21 pontos e as conexões dos dedos
sobre a imagem da webcam e calcula a pinça polegar/indicador de cada mão. A
mão que estiver pinçando (ou a mais próxima do último ponto) controla o
ponteiro do jogo.

No Windows a captura tenta DirectShow (DSHOW) antes do Media Foundation
(MSMF), porque o MSMF pode abrir a câmera mas não conseguir entregar frames
quando outro aplicativo (ex.: app Câmera) está usando o dispositivo.

Use ``TELECINESE_CAMERA_INDEX`` para forçar outro índice de webcam. Sem câmera,
MediaPipe ou modelo, o módulo segue em modo mouse: mova o mouse para apontar e
clique e segure para "pinçar". A interface pública é a mesma nos dois modos.
"""

from __future__ import annotations

import math
import os
import time
from dataclasses import dataclass, field
from pathlib import Path

# Conexões dos 21 landmarks da mão (mesma topologia usada pelo MediaPipe).
HAND_CONNECTIONS = (
    (0, 1), (1, 2), (2, 3), (3, 4),          # polegar
    (0, 5), (5, 6), (6, 7), (7, 8),          # indicador
    (5, 9), (9, 10), (10, 11), (11, 12),     # médio
    (9, 13), (13, 14), (14, 15), (15, 16),   # anelar
    (13, 17), (17, 18), (18, 19), (19, 20),  # mínimo
    (0, 17),                                 # palma
)

# Valor de pinça a partir do qual o gesto é considerado fechado.
PINCH_ACTIVE = 0.45


@dataclass
class HandState:
    """Uma mão detectada em um frame."""

    landmarks: list = field(default_factory=list, repr=False)
    handedness: str = ""
    pinch: float = 0.0
    x: float = 0.5
    y: float = 0.5

    @property
    def active(self) -> bool:
        """Verdadeiro quando a pinça desta mão está fechada."""
        return self.pinch > PINCH_ACTIVE


@dataclass
class Interaction:
    """Estado de interação do ponteiro, em coordenadas normalizadas (0..1)."""

    x: float = 0.5
    y: float = 0.5
    pinch: float = 0.0
    source: str = "mouse"
    landmarks: list = field(default_factory=list, repr=False)
    hands: list = field(default_factory=list, repr=False)

    @property
    def active(self) -> bool:
        """Verdadeiro quando o gesto de pinça está fechado o bastante."""
        return self.pinch > PINCH_ACTIVE


class HandTracker:
    """Detecta as pontas dos dedos e o gesto de pinça de até duas mãos.

    Uso típico::

        tracker = HandTracker()
        tracker.update()
        interaction = tracker.interaction  # sempre uma Interaction
    """

    MAX_HANDS = 2
    DETECTION_CONFIDENCE = 0.45
    PRESENCE_CONFIDENCE = 0.45
    TRACKING_CONFIDENCE = 0.50
    PINCH_CLOSE = 0.10  # razão thumb-index / tamanho da mão com pinça fechada
    PINCH_OPEN = 0.60   # razão para mão aberta
    POINTER_SMOOTHING = 0.45  # suavização do indicador (0..1 por frame)
    PINCH_SMOOTHING = 0.45    # suavização do valor de pinça
    OPEN_READ_TRIES = 2  # tentativas curtas ao abrir (câmera ainda "aquecendo")
    FRAME_READ_TRIES = 3  # tentativas ao ler cada frame durante a partida
    RECOVER_AFTER = 3  # falhas seguidas antes de tentar reabrir a câmera

    def __init__(
        self,
        camera_index: int = 0,
        mirror: bool = True,
        camera_width: int = 640,
        camera_height: int = 480,
    ) -> None:
        self.mirror = mirror
        self.camera_width = camera_width
        self.camera_height = camera_height
        self.camera_index = camera_index
        self.camera_backend = "padrão"
        self.interaction = Interaction()
        self.camera_available = False
        self.camera_enabled = True
        self.detector_available = False
        self.detector_backend = ""
        self._camera_error = False
        self._consecutive_failures = 0
        self._camera_failure_status = "sem câmera · modo mouse"
        self.status = "iniciando"

        self._cv2 = None
        self._mp = None
        self._cap = None
        self._legacy_hands = None
        self._landmarker = None
        self._timestamp_ms = 0
        self._frame = None  # (bytes RGB, largura, altura) para o preview
        self._mouse_x = 0.5
        self._mouse_y = 0.5
        self._mouse_pressed = False
        self._last_hand_x = 0.5
        self._last_hand_y = 0.5
        self._last_pinch = 0.0
        self._has_hand = False

        self._setup_detector(camera_index)

    def _setup_detector(self, camera_index: int) -> None:
        """Abre a câmera e tenta criar um detector de mãos.

        A câmera e o detector são estados independentes: se o MediaPipe falhar,
        a webcam continua disponível para a prévia e o mouse segue no controle.
        Da mesma forma, o detector é criado mesmo quando a câmera está ocupada,
        para que a tecla C possa recuperá-la sem reiniciar o programa.
        """
        self.release()  # uma nova tentativa não pode deixar a câmera antiga aberta
        self.camera_index = camera_index
        self.camera_available = False
        self.detector_available = False
        self.detector_backend = ""
        self._camera_error = False
        self._consecutive_failures = 0
        self._has_hand = False
        self._last_pinch = 0.0
        self.status = "iniciando"

        try:
            import cv2
        except Exception as exc:  # OpenCV pode não estar instalado
            print(f"[TELECINESE] OpenCV indisponivel: {exc}")
            self.status = "OpenCV ausente · modo mouse"
            return

        self._cv2 = cv2

        # O detector não depende da câmera: cria antes de abrir o vídeo.
        self._setup_mediapipe()

        cap, backend, index = self._open_camera()
        if cap is None:
            self._refresh_status()
            print(f"[TELECINESE] Webcam indisponivel: {self.status}")
            return

        self._cap = cap
        self.camera_backend = backend
        self.camera_index = index
        self.camera_available = True
        self.camera_enabled = True
        self._consecutive_failures = 0
        self._refresh_status()
        print(f"[TELECINESE] Webcam aberta: {backend} indice {index}")

    def _setup_mediapipe(self) -> None:
        """Cria o detector usando a API nova ou a legada, o que estiver disponível."""
        try:
            import mediapipe as mp
        except Exception as exc:
            self._mp = None
            print(f"[TELECINESE] MediaPipe indisponivel: {exc}")
            return

        self._mp = mp
        model_path = self._find_model()

        # API nova (MediaPipe 1.x). Preferida quando o modelo .task existe.
        if model_path is not None:
            try:
                from mediapipe.tasks.python import vision
                from mediapipe.tasks.python.core.base_options import BaseOptions

                options = vision.HandLandmarkerOptions(
                    base_options=BaseOptions(model_asset_path=str(model_path)),
                    running_mode=vision.RunningMode.VIDEO,
                    num_hands=self.MAX_HANDS,
                    min_hand_detection_confidence=self.DETECTION_CONFIDENCE,
                    min_hand_presence_confidence=self.PRESENCE_CONFIDENCE,
                    min_tracking_confidence=self.TRACKING_CONFIDENCE,
                )
                self._landmarker = vision.HandLandmarker.create_from_options(options)
                self.detector_available = True
                self.detector_backend = "tasks"
                print(
                    f"[TELECINESE] MediaPipe {mp.__version__} (tasks) · "
                    f"modelo {model_path.name}"
                )
                return
            except Exception as exc:
                self._landmarker = None
                print(f"[TELECINESE] API tasks indisponivel: {exc}")

        # API legada (MediaPipe <= 0.10.x), usada quando não há modelo .task.
        solutions = getattr(mp, "solutions", None)
        if solutions is not None and hasattr(solutions, "hands"):
            try:
                self._legacy_hands = solutions.hands.Hands(
                    max_num_hands=self.MAX_HANDS,
                    min_detection_confidence=self.DETECTION_CONFIDENCE,
                    min_tracking_confidence=self.TRACKING_CONFIDENCE,
                )
                self.detector_available = True
                self.detector_backend = "solutions"
                print(f"[TELECINESE] MediaPipe {mp.__version__} (solutions)")
                return
            except Exception as exc:
                self._legacy_hands = None
                print(f"[TELECINESE] API solutions indisponivel: {exc}")

        if model_path is None:
            print(
                "[TELECINESE] hand_landmarker.task ausente em assets/; "
                "usando mouse."
            )

    def _refresh_status(self) -> None:
        """Atualiza o texto do HUD conforme câmera e detector."""
        if not self.camera_available:
            self.status = self._camera_failure_status
            if self.detector_available:
                self.status += " · detector pronto"
            return
        if not self.camera_enabled:
            self.status = "câmera desligada"
        elif self.detector_available:
            self.status = f"câmera ativa · {self._camera_label()}"
        else:
            self.status = f"prévia ativa · {self._camera_label()} · modo mouse"

    def _camera_indices(self, preferred: int) -> list[int]:
        """Índices a testar; a variável de ambiente tem prioridade."""
        override = os.environ.get("TELECINESE_CAMERA_INDEX")
        if override is not None:
            try:
                return [max(0, int(override))]
            except ValueError:
                print(f"[TELECINESE] Indice de camera invalido: {override!r}")
        indices = [max(0, preferred)]
        for index in range(3):
            if index not in indices:
                indices.append(index)
        return indices

    @staticmethod
    def _capture_backends(cv2) -> list[tuple[str, int]]:
        """No Windows, tenta DSHOW antes do MSMF.

        O MSMF abre a câmera mesmo quando outro aplicativo a está usando e
        depois falha em ``grabFrame``; o DirectShow evita isso em muitos PCs.
        """
        candidates: list[tuple[str, int]] = []
        if os.name == "nt":
            for name, attr in (("DSHOW", "CAP_DSHOW"), ("MSMF", "CAP_MSMF")):
                backend = getattr(cv2, attr, None)
                if backend is not None:
                    candidates.append((name, backend))
        candidates.append(("padrão", cv2.CAP_ANY))
        return candidates

    def _open_camera(self):
        """Abre a primeira combinação índice/backend que entrega um frame."""
        self._camera_failure_status = "sem câmera · modo mouse"
        if self._cv2 is None:
            return None, None, None

        opened_without_frame = False
        for index in self._camera_indices(self.camera_index):
            for name, backend in self._capture_backends(self._cv2):
                if opened_without_frame and name == "padrão":
                    # No Windows "padrão" resolve para MSMF: não repetir a falha.
                    continue
                for use_requested_size in (True, False):
                    if opened_without_frame:
                        # Já há indício de câmera ocupada: não repetir tentativas.
                        break
                    cap = None
                    success = False
                    try:
                        cap = self._cv2.VideoCapture(index, backend)
                        if not cap.isOpened():
                            continue
                        if use_requested_size:
                            cap.set(self._cv2.CAP_PROP_FRAME_WIDTH, self.camera_width)
                            cap.set(self._cv2.CAP_PROP_FRAME_HEIGHT, self.camera_height)
                        frame = None
                        for _ in range(self.OPEN_READ_TRIES):
                            ok, frame = cap.read()
                            if ok and frame is not None:
                                break
                            frame = None
                            time.sleep(0.05)
                        if frame is not None:
                            success = True
                            return cap, name, index
                        opened_without_frame = True
                        self._camera_failure_status = (
                            "câmera ocupada · feche outros apps"
                        )
                    except Exception as exc:
                        print(f"[TELECINESE] Falha ao abrir {name} #{index}: {exc}")
                    finally:
                        if cap is not None and not success:
                            cap.release()
            if opened_without_frame:
                # Existe dispositivo, mas ele não entrega frames (app exclusivo).
                break
        return None, None, None

    def _camera_label(self) -> str:
        return f"{self.camera_backend} #{self.camera_index}"

    def _recover_camera(self) -> None:
        """Reabre a webcam depois de várias leituras seguidas falhando."""
        print("[TELECINESE] Camera sem resposta; tentando reabrir...")
        if self._cap is not None:
            self._cap.release()
            self._cap = None
        cap, backend, index = self._open_camera()
        if cap is None:
            self.camera_available = False
            self.camera_enabled = False
            self._frame = None
            self._consecutive_failures = 0
            self._refresh_status()
            print(f"[TELECINESE] Recuperacao falhou: {self.status}")
            return
        self._cap = cap
        self.camera_backend = backend
        self.camera_index = index
        self.camera_available = True
        self.camera_enabled = True
        self._consecutive_failures = 0
        self._refresh_status()
        print(f"[TELECINESE] Webcam reaberta: {backend} indice {index}")

    @staticmethod
    def _find_model() -> Path | None:
        """Procura ``hand_landmarker.task`` em algumas pastas usuais."""
        env_path = os.environ.get("MEDIAPIPE_HAND_MODEL")
        candidates = [
            Path(env_path) if env_path else None,
            Path(__file__).resolve().parent.parent / "assets" / "hand_landmarker.task",
            Path(__file__).resolve().parent / "assets" / "hand_landmarker.task",
            Path.cwd() / "assets" / "hand_landmarker.task",
        ]
        for candidate in candidates:
            if candidate is not None and candidate.is_file():
                return candidate
        return None

    def set_mouse(self, x: float, y: float, pressed: bool) -> None:
        """Recebe o estado do mouse (coordenadas normalizadas 0..1)."""
        self._mouse_x = max(0.0, min(1.0, x))
        self._mouse_y = max(0.0, min(1.0, y))
        self._mouse_pressed = pressed

    def toggle_camera(self) -> None:
        """Ativa/desativa a webcam em tempo real (tecla C).

        Se a inicialização falhou, a tecla tenta abrir a câmera novamente.
        """
        if not self.camera_available:
            self._setup_detector(self.camera_index)
            if not self.camera_available:
                print(f"[TELECINESE] Camera indisponivel: {self.status}")
                return
            # A tentativa feita por C já deixou a câmera ligada.
            return

        self.camera_enabled = not self.camera_enabled
        self._camera_error = False
        if not self.camera_enabled:
            self._frame = None
        self._refresh_status()

    def update(self) -> Interaction:
        """Lê um novo frame e atualiza ``self.interaction``."""
        use_camera = (
            self.camera_enabled and self.camera_available and self._cap is not None
        )
        self._camera_error = False

        if use_camera:
            if self.detector_available:
                hand = self._read_hand()
                if hand is not None:
                    self.interaction = hand
                    count = len(hand.hands)
                    if count > 1:
                        self.status = f"{count} mãos detectadas"
                    elif count == 1:
                        self.status = "mão detectada"
                    else:
                        self.status = "mão detectada"
                    return self.interaction
                if not self._camera_error:
                    # Mantém o último ponto visto (sem pinça) para que a mira
                    # não salte ao centro quando a mão sai do enquadramento.
                    self.interaction = Interaction(
                        x=self._last_hand_x,
                        y=self._last_hand_y,
                        pinch=0.0,
                        source="mão",
                    )
                    self.status = "procurando mão"
                    return self.interaction
                # Falha de leitura: mantém o status de erro e usa o mouse.
            else:
                # Sem detector, a câmera ainda alimenta a prévia (tecla P/C).
                self._capture_frame()
                if not self._camera_error:
                    self.status = (
                        f"prévia ativa · {self._camera_label()} · modo mouse"
                    )

        # Sem câmera, sem detector ou com falha de leitura: usa o mouse.
        self.interaction = Interaction(
            x=self._mouse_x,
            y=self._mouse_y,
            pinch=1.0 if self._mouse_pressed else 0.0,
            source="mouse",
        )
        if not use_camera and self.camera_available and not self.camera_enabled:
            self.status = "câmera desligada"
        return self.interaction

    def _capture_frame(self):
        """Lê um frame, espelha e guarda a imagem RGB usada na prévia.

        Falhas isoladas são toleradas; falhas repetidas disparam a reabertura
        da câmera (com os backends alternativos) em vez de travar o jogo.
        """
        frame = None
        for _ in range(self.FRAME_READ_TRIES):
            if self._cap is None:
                break
            try:
                ok, frame = self._cap.read()
            except Exception as exc:  # backend pode morrer no meio da leitura
                print(f"[TELECINESE] Falha na leitura do frame: {exc}")
                ok, frame = False, None
            if ok and frame is not None:
                self._consecutive_failures = 0
                break
            frame = None
            time.sleep(0.02)

        if frame is None:
            self._camera_error = True
            self._frame = None
            self._consecutive_failures += 1
            self.status = f"sem imagem · {self._camera_label()}"
            if self._consecutive_failures >= self.RECOVER_AFTER:
                self._recover_camera()
            return None

        if self.mirror:
            frame = self._cv2.flip(frame, 1)
        rgb = self._cv2.cvtColor(frame, self._cv2.COLOR_BGR2RGB)
        self._store_frame(rgb)
        return rgb

    def _store_frame(self, rgb) -> None:
        """Guarda um frame RGB para o preview da webcam."""
        h, w = rgb.shape[:2]
        self._frame = (rgb.tobytes(), w, h)

    def _read_hand(self) -> Interaction | None:
        try:
            rgb = self._capture_frame()
            if rgb is None:
                return None

            hands = self._detect_hands(rgb)
            if not hands:
                self._has_hand = False
                self._last_pinch = 0.0
                return None

            primary = self._select_primary(hands)
            if primary is None:
                return None

            if self._has_hand:
                self._last_hand_x += self.POINTER_SMOOTHING * (
                    primary.x - self._last_hand_x
                )
                self._last_hand_y += self.POINTER_SMOOTHING * (
                    primary.y - self._last_hand_y
                )
                self._last_pinch += self.PINCH_SMOOTHING * (
                    primary.pinch - self._last_pinch
                )
            else:
                self._last_hand_x = primary.x
                self._last_hand_y = primary.y
                self._last_pinch = primary.pinch
            self._has_hand = True

            # Desenha o esqueleto de todas as mãos sobre a imagem da webcam.
            self._store_frame(self._render_preview(rgb, hands))

            return Interaction(
                x=max(0.0, min(1.0, self._last_hand_x)),
                y=max(0.0, min(1.0, self._last_hand_y)),
                pinch=max(0.0, min(1.0, self._last_pinch)),
                source="mão",
                landmarks=primary.landmarks,
                hands=hands,
            )
        except Exception as exc:  # não derruba o jogo se um frame falhar
            self._camera_error = True
            self.status = f"erro no detector ({type(exc).__name__})"
            print(f"[TELECINESE] Erro ao processar frame: {exc}")
            return None

    def _detect_hands(self, rgb) -> list[HandState]:
        """Executa o MediaPipe e converte o resultado em ``HandState``."""
        height, width = rgb.shape[:2]
        hands: list[HandState] = []

        if self._legacy_hands is not None:
            result = self._legacy_hands.process(rgb)
            landmark_sets = result.multi_hand_landmarks or []
            handedness_sets = result.multi_handedness or []
            for index, landmarks in enumerate(landmark_sets):
                state = self._build_hand_state(
                    landmarks.landmark,
                    self._handedness_name(handedness_sets, index),
                    width,
                    height,
                )
                if state is not None:
                    hands.append(state)
            return hands

        if self._landmarker is not None and self._mp is not None:
            image = self._mp.Image(
                image_format=self._mp.ImageFormat.SRGB, data=rgb
            )
            # Timestamp real e sempre crescente (exigência do modo VIDEO).
            self._timestamp_ms = max(
                int(time.monotonic() * 1000), self._timestamp_ms + 1
            )
            result = self._landmarker.detect_for_video(
                image, self._timestamp_ms
            )
            landmark_sets = result.hand_landmarks or []
            handedness_sets = result.handedness or []
            for index, landmarks in enumerate(landmark_sets):
                state = self._build_hand_state(
                    landmarks,
                    self._handedness_name(handedness_sets, index),
                    width,
                    height,
                )
                if state is not None:
                    hands.append(state)

        return hands

    @staticmethod
    def _handedness_name(handedness_sets, index: int) -> str:
        """Lê o rótulo Left/Right nas duas APIs (category_name ou label)."""
        if not handedness_sets or index >= len(handedness_sets):
            return ""
        try:
            entry = handedness_sets[index][0]
        except (IndexError, TypeError):
            classification = getattr(
                handedness_sets[index], "classification", None
            )
            entry = classification[0] if classification else None
        if entry is None:
            return ""
        return (
            getattr(entry, "category_name", None)
            or getattr(entry, "label", "")
            or ""
        )

    def _build_hand_state(
        self, landmarks, handedness: str, width: int, height: int
    ) -> HandState | None:
        """Calcula posição do indicador e intensidade da pinça de uma mão."""
        if len(landmarks) < 21:
            return None
        index_tip = landmarks[8]
        return HandState(
            landmarks=list(landmarks),
            handedness=handedness,
            pinch=self._pinch_strength(landmarks, width, height),
            x=max(0.0, min(1.0, index_tip.x)),
            y=max(0.0, min(1.0, index_tip.y)),
        )

    def _pinch_strength(self, landmarks, width: int, height: int) -> float:
        """Pinça 0 (aberta) a 1 (polegar e indicador encostados).

        As distâncias são medidas em pixels: usar coordenadas normalizadas
        diretamente distorce a razão quando a webcam não é quadrada.
        """
        thumb = landmarks[4]
        index = landmarks[8]
        wrist = landmarks[0]
        middle_base = landmarks[9]
        index_base = landmarks[5]
        pinky_base = landmarks[17]

        pinch_distance = self._distance(thumb, index, width, height)
        hand_span = (
            self._distance(wrist, middle_base, width, height)
            + self._distance(index_base, pinky_base, width, height)
        ) / 2.0
        ratio = pinch_distance / max(hand_span, 1e-4)

        pinch = 1.0 - (ratio - self.PINCH_CLOSE) / (
            self.PINCH_OPEN - self.PINCH_CLOSE
        )
        return max(0.0, min(1.0, pinch))

    def _select_primary(self, hands: list[HandState]) -> HandState | None:
        """Escolhe a mão que controla o ponteiro.

        Prioriza uma mão pinçando (para pegar/soltar objetos) e, com as duas
        abertas, mantém a mais próxima da última posição para evitar saltos.
        """
        if not hands:
            return None
        pinching = [hand for hand in hands if hand.active]
        if pinching:
            return max(pinching, key=lambda hand: hand.pinch)
        if self._has_hand:
            return min(
                hands,
                key=lambda hand: (
                    (hand.x - self._last_hand_x) ** 2
                    + (hand.y - self._last_hand_y) ** 2
                ),
            )
        return hands[0]

    def _render_preview(self, rgb, hands: list[HandState]):
        """Copia o frame e desenha pontos/conexões das mãos (RGB)."""
        if self._cv2 is None or not hands:
            return rgb

        cv2 = self._cv2
        canvas = rgb.copy()
        height, width = canvas.shape[:2]

        for hand in hands:
            points = []
            for landmark in hand.landmarks:
                x = int(round(landmark.x * width))
                y = int(round(landmark.y * height))
                points.append(
                    (max(0, min(width - 1, x)), max(0, min(height - 1, y)))
                )

            active = hand.active
            color = (0, 91, 255) if active else (0, 168, 255)

            for start, end in HAND_CONNECTIONS:
                cv2.line(
                    canvas, points[start], points[end], color, 2, cv2.LINE_AA
                )

            for index, point in enumerate(points):
                if index in (4, 8):
                    # Pontas do polegar e do indicador em destaque.
                    cv2.circle(canvas, point, 5, (234, 244, 255), -1, cv2.LINE_AA)
                    cv2.circle(canvas, point, 7, color, 2, cv2.LINE_AA)
                else:
                    cv2.circle(canvas, point, 3, (234, 244, 255), -1, cv2.LINE_AA)

            if active:
                # Linha da pinça entre polegar e indicador.
                cv2.line(
                    canvas, points[4], points[8], (0, 91, 255), 2, cv2.LINE_AA
                )

            # Texto ASCII: as fontes Hershey do OpenCV não têm "ç"/"ã".
            label = hand.handedness or "MAO"
            if active:
                label += " PINCA"
            cv2.putText(
                canvas,
                label,
                (points[0][0] + 6, points[0][1] + 18),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                (234, 244, 255),
                1,
                cv2.LINE_AA,
            )

        return canvas

    @staticmethod
    def _distance(a, b, width: float = 1.0, height: float = 1.0) -> float:
        """Distância entre dois landmarks, com correção de proporção."""
        return math.hypot((a.x - b.x) * width, (a.y - b.y) * height)

    def get_frame(self) -> tuple[bytes, int, int] | None:
        """Retorna o último frame RGB para desenhar a prévia da câmera."""
        return self._frame

    def release(self) -> None:
        """Libera a câmera e os recursos do MediaPipe."""
        if self._cap is not None:
            self._cap.release()
        if self._legacy_hands is not None:
            self._legacy_hands.close()
        if self._landmarker is not None:
            self._landmarker.close()
        self._cap = None
        self._legacy_hands = None
        self._landmarker = None
        self._frame = None
        self.camera_available = False
        self.detector_available = False
        self._has_hand = False
        self._last_pinch = 0.0
