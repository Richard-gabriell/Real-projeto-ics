from typing import Any

import numpy as np

from app.config import settings


FINGER_GROUPS = [
    ("thumb", (1, 2, 3)),
    ("index", (5, 6, 7, 8)),
    ("middle", (9, 10, 11, 12)),
    ("ring", (13, 14, 15, 16)),
    ("pinky", (17, 18, 19, 20)),
]


class HandReconstruction:
    def __init__(self) -> None:
        self.backend = settings.RECONSTRUCTION_BACKEND
        self.session = None
        self.torch = None
        self._load_session()

    def _load_session(self) -> None:
        import os

        backend = self.backend
        if backend == "onnx":
            model_path = os.getenv("HAMEOR_MODEL", "models/hamer_mano.onnx")
            if os.path.exists(model_path):
                import onnxruntime as ort

                self.session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
        elif backend == "pytorch":
            checkpoint = os.getenv("HAMEOR_CHECKPOINT", "models/hamer_mano.pt")
            if os.path.exists(checkpoint):
                import torch

                self.torch = torch

    def reconstruct(self, image: Any, keypoints: dict) -> dict[str, Any]:
        joints3d = self._estimateJoints(keypoints)
        return {
            "confidence": self._confidence(keypoints),
            "palmPosition": {"x": joints3d[0][0], "y": joints3d[0][1], "z": joints3d[0][2]},
            "palmOrientation": [1.0, 0.0, 0.0, 0.0],
            "joints3d": [list(joint) for joint in joints3d],
            "mesh": self._buildMesh(joints3d),
            "fingers": self._buildFingers(joints3d),
            "fingerAngles": [],
            "fingerDistances": [],
            "pinchDistance": self._computePinch(joints3d),
            "spreadDistance": self._computeSpread(joints3d),
        }

    def _confidence(self, keypoints: dict) -> float:
        values = keypoints.get("values") or keypoints.get("raw") or []
        return float(values[2]) if len(values) > 2 else 0.0

    def _estimateJoints(self, keypoints: dict) -> list:
        values = keypoints.get("values") or keypoints.get("raw") or []
        flat = [float(value) for value in values]
        joints: list = []
        for index in range(21):
            base = index * 3
            if base + 2 < len(flat):
                joints.append((flat[base], flat[base + 1], flat[base + 2]))
            else:
                joints.append((0.0, 0.0, 0.0))
        return joints

    def _buildMesh(self, joints3d: list) -> dict[str, Any]:
        joints = [[float(v) for v in joint] for joint in joints3d]
        n = len(joints)
        positions: list[float] = []
        for joint in joints:
            positions.extend([joint[0], joint[1], joint[2]])
        faces: list[int] = []
        ref = np.array([0.0, 0.0, 1.0])
        for i in range(n - 1):
            a = np.array(joints[i], dtype=float)
            b = np.array(joints[i + 1], dtype=float)
            direction = b - a
            length = float(np.linalg.norm(direction))
            if length < 1e-6:
                continue
            side = np.cross(direction, ref)
            if float(np.linalg.norm(side)) < 1e-6:
                side = np.cross(direction, np.array([0.0, 1.0, 0.0], dtype=float))
            side = side / float(np.linalg.norm(side)) * (0.3 * length)
            v_a = len(positions) // 3
            positions.extend([a[0], a[1], a[2]])
            v_b = len(positions) // 3
            positions.extend([b[0], b[1], b[2]])
            v_bs = len(positions) // 3
            positions.extend([(b + side)[0], (b + side)[1], (b + side)[2]])
            v_as = len(positions) // 3
            positions.extend([(a + side)[0], (a + side)[1], (a + side)[2]])
            faces.extend([v_a, v_b, v_bs])
            faces.extend([v_a, v_bs, v_as])
        return {"positions": positions, "faces": faces}

    def _buildFingers(self, joints3d: list) -> list[dict[str, Any]]:
        fingers: list[dict[str, Any]] = []
        for name, indices in FINGER_GROUPS:
            group: list[dict[str, float]] = []
            joint_list: list = []
            for index in indices:
                joint = joints3d[index]
                joint_list.append(joint)
                group.append({"x": joint[0], "y": joint[1], "z": joint[2]})
            curl = 0.0
            extension = 0.0
            if len(joint_list) >= 2:
                first = np.array(joint_list[0], dtype=float)
                last = np.array(joint_list[-1], dtype=float)
                bone_length = float(np.linalg.norm(last - first))
                reference = 0.15
                if bone_length > 1e-6:
                    curl = min(1.0, max(0.0, 1.0 - bone_length / reference))
                    extension = min(1.0, max(0.0, bone_length / reference))
            fingers.append(
                {
                    "name": name,
                    "joints": group,
                    "metacarpal": group[0] if group else {"x": 0.0, "y": 0.0, "z": 0.0},
                    "direction": {"x": 0.0, "y": 0.0, "z": 0.0},
                    "curl": round(curl, 4),
                    "extension": round(extension, 4),
                }
            )
        return fingers

    def _computePinch(self, joints3d: list) -> float:
        def distance(i: int, j: int) -> float:
            a = joints3d[i]
            b = joints3d[j]
            return float(np.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2))

        return distance(5, 2)

    def _computeSpread(self, joints3d: list) -> float:
        def distance(i: int, j: int) -> float:
            a = joints3d[i]
            b = joints3d[j]
            return float(np.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2))

        return distance(5, 9)
