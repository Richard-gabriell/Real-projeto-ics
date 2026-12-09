from typing import Any


class GestureInterpreter:
    def __init__(self) -> None:
        self.confidenceThreshold = 0.55

    def interpret(self, hands: list[dict[str, Any]], previousHands: dict[str, Any] | None) -> list[dict[str, Any]]:
        commands: list[dict[str, Any]] = []
        for hand in hands:
            confidence = float(hand.get("confidence") or 0.0)
            if confidence < self.confidenceThreshold:
                continue
            fingers = hand.get("fingers") or []
            curls = [float(f.get("curl") or 0.0) for f in fingers]
            extensions = [float(f.get("extension") or 0.0) for f in fingers]
            averageCurl = sum(curls) / max(1, len(curls))
            averageExtension = sum(extensions) / max(1, len(extensions))

            if averageCurl > 0.7 and averageExtension < 0.2:
                commands.append({"type": "confirm", "confidence": confidence, "source": "gesture"})

            if averageCurl < 0.3 and averageExtension > 0.6:
                commands.append({"type": "release", "confidence": confidence, "source": "gesture"})

            if averageExtension > 0.72 and averageCurl < 0.25:
                commands.append({"type": "draw", "confidence": confidence, "source": "gesture"})

            pinch = float(hand.get("pinchDistance") or 0.0)
            if pinch < 0.12 and averageCurl > 0.25:
                commands.append({"type": "grab", "confidence": confidence, "source": "gesture"})

        return commands
