from typing import Any

import numpy as np

from app.config import settings


class HandDetector:
    def __init__(self) -> None:
        self.backend = settings.HANDETECTION_BACKEND
        self.session = None
        self.input_name = "input"
        self.output_names: list[str] = []
        self._load_session()

    def _load_session(self) -> None:
        import os

        backend = self.backend
        if backend == "rtmpose":
            model_path = os.getenv("HAND_DETECTOR_MODEL", "models/rtmpose_hand.onnx")
            if os.path.exists(model_path):
                import onnxruntime as ort

                self.session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
                self.input_name = self.session.get_inputs()[0].name
                self.output_names = [o.name for o in self.session.get_outputs()]
        elif backend == "rtmdet":
            model_path = os.getenv("HAND_DETECTOR_MODEL", "models/rtmdet_hand.onnx")
            if os.path.exists(model_path):
                import onnxruntime as ort

                self.session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
                self.input_name = self.session.get_inputs()[0].name
                self.output_names = [o.name for o in self.session.get_outputs()]

    def detect_hands(self, image: np.ndarray) -> list[dict[str, Any]]:
        if self.session is None:
            return []
        import cv2

        height, width = image.shape[:2]
        resized = cv2.resize(image, (width, height))
        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
        input_tensor = np.expand_dims(rgb.astype(np.float32) / 255.0, axis=0)
        try:
            outputs = self.session.run(self.output_names, {self.input_name: input_tensor})
        except Exception:
            return []

        joints: list[list[float]] | None = None
        for output in outputs:
            joints = self._extract_joints(np.asarray(output))
            if joints is not None:
                break
        if not joints:
            return []

        values: list[float] = []
        for joint in joints:
            values.extend([float(v) for v in joint])
        confidence = float(joints[0][2]) if len(joints[0]) > 2 else 0.0
        return [
            {
                "id": "hand-0",
                "label": "left",
                "confidence": confidence,
                "keypoints": {"raw": values, "values": values},
                "joints3d": joints,
            }
        ]

    def _extract_joints(self, array: np.ndarray) -> list[list[float]] | None:
        data = np.asarray(array, dtype=np.float32)
        if data.size == 0:
            return None
        if data.ndim == 3 and data.shape[0] >= 1 and data.shape[1] >= 21 and data.shape[2] >= 3:
            rows = data[0]
            joints: list[list[float]] = []
            for index in range(21):
                joints.append([float(rows[index][0]), float(rows[index][1]), float(rows[index][2])])
            return joints
        flat = data.reshape(-1)
        if flat.size < 21 * 3:
            return None
        joints = []
        for index in range(21):
            base = index * 3
            joints.append([float(flat[base]), float(flat[base + 1]), float(flat[base + 2])])
        return joints
