import os

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "HANDVERSE"
    DEBUG: bool = False
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    CORS_ORIGINS: list = ["http://localhost:5173", "http://127.0.0.1:5173"]
    HAND_DETECTOR_MODEL: str = os.getenv("HAND_DETECTOR_MODEL", "models/rtmpose_hand.onnx")
    HANDO_RE_MODEL: str = os.getenv("HAMEOR_MODEL", "models/hamer_mano.onnx")
    HANDETECTION_BACKEND: str = os.getenv("HANDETECTION_BACKEND", "rtmpose")
    HANDETECTION_BACKEND_FALLBACK: str = os.getenv("HANDETECTION_BACKEND_FALLBACK", "cpu")
    HANDETECTION_DEVICE: str = os.getenv("HANDETECTION_DEVICE", "auto")
    RECONSTRUCTION_BACKEND: str = os.getenv("RECONSTRUCTION_BACKEND", "onnx")
    RECONSTRUCTION_DEVICE: str = os.getenv("RECONSTRUCTION_DEVICE", "auto")
    FRAME_WIDTH: int = 1280
    FRAME_HEIGHT: int = 720
    FRAME_FPS: int = 30
    MAX_HANDS: int = 2
    GESTURE_CONFIDENCE_THRESHOLD: float = 0.55
    TEMPORAL_SMOOTHING: bool = True
    TEMPORAL_PROCESSING: bool = True


settings = Settings()
