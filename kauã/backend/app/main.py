from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.pipeline.frame_processor import get_processor
from app.websocket.manager import manager


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(title=settings.APP_NAME, version="1.0.0", lifespan=lifespan)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "handDetectionBackend": settings.HANDETECTION_BACKEND,
        "reconstructionBackend": settings.RECONSTRUCTION_BACKEND,
        "maxHands": settings.MAX_HANDS,
    }


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await manager.connect(websocket)
    try:
        while True:
            message = await websocket.receive_text()
            if not message.strip():
                continue
            try:
                import json

                payload = json.loads(message)
                frame = payload.get("frame") if isinstance(payload, dict) else payload
                image_b64 = frame.get("image") if isinstance(frame, dict) else None
                if not image_b64:
                    await manager.send_personal(websocket, {"type": "error", "message": "Frame sem imagem."})
                    continue
                processor = get_processor()
                update: dict[str, Any] = processor.process(image_b64, frame)
                await manager.send_personal(websocket, update)
            except Exception as exc:
                await manager.send_personal(websocket, {"type": "error", "message": str(exc)})
    except WebSocketDisconnect:
        await manager.disconnect(websocket)
    except Exception:
        await manager.disconnect(websocket)
