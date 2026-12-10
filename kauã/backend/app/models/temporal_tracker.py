from typing import Any


class TemporalTracker:
    def __init__(self) -> None:
        self.states: dict[str, dict[str, Any]] = {}
        self.previousStates: dict[str, dict[str, Any]] = {}
        self.maxHands = 2

    def update(self, detection: dict[str, Any], reconstructed: dict[str, Any] | None = None) -> dict[str, Any]:
        hand_id = str(detection.get("id", "hand-0"))
        previous = self.previousStates.get(hand_id)
        joints = self._toJoints(detection)
        smoothed = self._smooth(joints, previous)
        state = self._toState(hand_id, smoothed, detection, reconstructed)
        self.states[hand_id] = state
        self.previousStates = dict(self.states)
        return state

    def _toJoints(self, detection: dict[str, Any]) -> list:
        keypoints = detection.get("keypoints") or {}
        values = keypoints.get("values") or keypoints.get("raw") or []
        joints: list[list[float]] = []
        for index in range(21):
            base = index * 3
            if base + 2 < len(values):
                joints.append([float(values[base]), float(values[base + 1]), float(values[base + 2])])
            else:
                joints.append([0.0, 0.0, 0.0])
        return joints

    def _smooth(self, joints: list, previous: dict[str, Any] | None) -> list:
        if previous is None:
            return joints
        smoothed = []
        previous_joints = previous.get("joints3d") or []
        for index, joint in enumerate(joints):
            if index < len(previous_joints):
                smoothed.append(previous_joints[index])
            else:
                smoothed.append(joint)
        return smoothed

    def _toState(
        self,
        hand_id: str,
        joints: list,
        detection: dict[str, Any],
        reconstructed: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        state: dict[str, Any] = {
            "id": hand_id,
            "label": detection.get("label", "left"),
            "confidence": float(detection.get("confidence") or 0.0),
            "joints3d": joints,
            "palmPosition": {"x": joints[0][0], "y": joints[0][1], "z": joints[0][2]},
            "palmOrientation": [1.0, 0.0, 0.0, 0.0],
            "fingers": [],
            "fingerAngles": [],
            "fingerDistances": [],
            "pinchDistance": 0.0,
            "spreadDistance": 0.0,
            "mesh": None,
        }
        if reconstructed is not None:
            state["mesh"] = reconstructed.get("mesh")
            state["fingers"] = reconstructed.get("fingers") or []
            state["pinchDistance"] = float(reconstructed.get("pinchDistance") or 0.0)
            state["spreadDistance"] = float(reconstructed.get("spreadDistance") or 0.0)
            state["confidence"] = float(reconstructed.get("confidence") or detection.get("confidence") or 0.0)
        return state
