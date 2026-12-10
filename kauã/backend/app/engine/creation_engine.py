from typing import Any


class CreationEngine:
    def __init__(self) -> None:
        self.shapes: list[dict[str, Any]] = []

    def addShape(self, shape: dict[str, Any]) -> dict[str, Any]:
        self.shapes.append(shape)
        return shape

    def createFromTrajectory(self, trajectory: dict[str, Any]) -> dict[str, Any]:
        shape = {
            "kind": trajectory.get("kind", "free"),
            "points": trajectory.get("points", []),
            "confidence": float(trajectory.get("confidence") or 0.0),
        }
        return self.addShape(shape)

    def clear(self) -> None:
        self.shapes = []
