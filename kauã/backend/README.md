# HANDVERSE Backend

Backend Python do HANDVERSE responsavel pelo processamento local de frames de webcam,
reconstrucao 3D de maos e interpretacao de gestos.

## Como executar

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Endpoints

- `GET /health` - status do servico e configuracao de backends.
- `WebSocket /ws` - recebe frames `{ "frame": { "image": "<base64 jpeg>" } }` e retorna
  atualizacao de reconstrucao com `hands`, `gestures` e `stats`.

## Configuracao

Variaveis de ambiente:

- `HAND_DETECTOR_MODEL` - caminho do modelo RTMPose/RTMDet de deteccao de mãos.
- `HAMEOR_MODEL` - caminho do modelo HaMeR (MANO) para ONNX Runtime.
- `HAMEOR_CHECKPOINT` - caminho do checkpoint HaMeR para PyTorch.
- `HANDETECTION_BACKEND` - `rtmpose` ou `rtmdet`.
- `RECONSTRUCTION_BACKEND` - `onnx` ou `pytorch`.

## Pipeline

1. Recebe frame codificado em JPEG via WebSocket.
2. Decodifica com OpenCV.
3. Roda deteccao de mãos (RTMPose/RTMDet via ONNX Runtime).
4. Reconstroi a mão com HaMeR (MANO via ONNX Runtime / PyTorch).
5. Aplica rastreamento temporal.
6. Interpreta gestos e trajetorias.
7. Retorna estado para o frontend via WebSocket.
