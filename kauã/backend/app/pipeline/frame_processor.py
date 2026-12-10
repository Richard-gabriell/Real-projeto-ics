import base64
import time

import numpy as np

from app.config import settings
from app.engine.creation_engine import CreationEngine
from app.gestures.gesture_interpreter import GestureInterpreter
from app.gestures.trajectory_engine import TrajectoryEngine
from app.models.hand_detector import HandDetector
from app.models.hand_reconstruction import HandReconstruction
from app.models.temporal_tracker import TemporalTracker


class FrameProcessor:
    def __init__(self) -> None:
        self.detector = HandDetector()
        self.reconstruction = HandReconstruction()
        self.tracker = TemporalTracker()
        self.gestureInterpreter = GestureInterpreter()
        self.trajectoryEngine = TrajectoryEngine()
        self.creationEngine = CreationEngine()
        self.frameCounter = 0
        self.frameTimestamps: list[float] = []

    def process(self, image_b64: str, frame: dict) -> dict:
        started = time.perf_counter()
        image_bytes = base64.b64decode(image_b64)
        raw = np.frombuffer(image_bytes, dtype=np.uint8)
        import cv2

        image = cv2.imdecode(raw, cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("Frame invalido para processamento.")

        hands = self.detector.detect_hands(image)
        reconstructedHands: list[dict] = []
        for hand in hands:
            reconstructed = self.reconstruction.reconstruct(image, hand)
            tracked = self.tracker.update(hand, reconstructed)
            reconstructedHands.append(tracked)

        gestures = self.gestureInterpreter.interpret(reconstructedHands, self.tracker.previousStates)

        update = {
            "type": "hand_update",
            "frameId": self.frameCounter,
            "hands": reconstructedHands,
            "gestures": gestures,
            "stats": {
                "fps": self._computeFps(time.perf_counter()),
                "latencyMs": (time.perf_counter() - started) * 1000,
                "processingMs": (time.perf_counter() - started) * 1000,
                "handsDetected": len(reconstructedHands),
                "trackingQuality": self._computeQuality(reconstructedHands),
            },
        }
        self.frameCounter += 1
        return update

    def _computeFps(self, now: float) -> float:
        self.frameTimestamps.append(now)
        while len(self.frameTimestamps) > settings.FRAME_FPS * 2:
            self.frameTimestamps.pop(0)
        if len(self.frameTimestamps) < 2:
            return 0.0
        window = self.frameTimestamps[-1] - self.frameTimestamps[-2]
        return 1.0 / max(window, 1e-6)

    def _computeQuality(self, hands: list[dict]) -> float:
        if not hands:
            return 0.0
        confidences = [float(hand.get("confidence") or 0.0) for hand in hands]
        return sum(confidences) / len(confidences)


_processor: FrameProcessor | None = None


def get_processor() -> FrameProcessor:
    global _processor
    if _processor is None:
        _processor = FrameProcessor()
    return _processor
