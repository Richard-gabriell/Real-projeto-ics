from typing import Any


class TrajectoryEngine:
    def __init__(self) -> None:
        self.points: list[dict[str, float]] = []
        self.maxPoints = 512

    def start(self, gestureType: str) -> None:
        self.points = []

    def add(self, point: dict[str, float]) -> None:
        if not self.points or len(self.points) < self.maxPoints:
            self.points.append(point)

    def end(self) -> dict[str, Any] | None:
        if len(self.points) < 2:
            self.points = []
            return None
        return {
            "kind": "free",
            "points": list(self.points),
            "confidence": 0.8,
        }
