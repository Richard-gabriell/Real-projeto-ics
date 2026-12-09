# HANDVERSE

Plataforma de criação digital com reconhecimento avançado de mãos.

O HANDVERSE transforma movimentos reais da webcam em objetos digitais por meio de
reconstrução 3D de mãos, interpretação de gestos e criação de objetos 3D.

## Como executar

### 1. Backend (Python / FastAPI / WebSocket)

```bash
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

O backend sobe em `http://localhost:8000` (health: `GET /health`).

### 2. Frontend (React / Vite)

```bash
cd ..
npm install
npm run dev
```

O frontend sobe em `http://localhost:5173` e faz proxy reverso para o backend em `/api` e `/ws`.

A detecção de mãos é feita no navegador via **MediaPipe** (`@mediapipe/hands`), com os assets servidos em
`/mediapipe/` (pasta `public/mediapipe`). O backend FastAPI continua no ar como fallback e para o processamento
de frames via WebSocket.

### 3. Rodar tudo de um lugar

```bash
# Windows
run-dev.bat          # sobe o frontend (Vite)
backend\run-backend.bat  # sobe o backend (FastAPI)
```

## Estrutura

- `src/pages` - páginas (Início, Estúdio, Biblioteca, Explorar, Aprender, Configurações).
- `src/lib` - motor de gestos, trajetórias, criação, exportação, banco local, Three.js, webcam.
- `src/components` - interface de captura, overlay 3D, painel de diagnóstico.
- `backend/app` - FastAPI, WebSocket, detecção, HaMeR, tracker, gestos, criação, catálogo, tutoriais, exportação, storage.

## Modelo e pesos

Coloque os pesos do HaMeR e do RTMPose/RTMDet em `backend/models/` e configure as variáveis de
ambiente `HAND_DETECTOR_MODEL`, `HAMEOR_MODEL` e `HAMEOR_CHECKPOINT`.
