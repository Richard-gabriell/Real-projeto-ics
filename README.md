# HandVerse / Projeto ICS

## Setup rápido

### Frontend (Node)
```bash
cd kauã
npm install
npm run dev
```

### Backend (Python)
```bash
python -m venv .venv
# Windows
.venv\Scripts\activate
# Linux/macOS
# source .venv/bin/activate

pip install -r requirements.txt
```

Depois, rode o backend conforme o script do projeto (ex.: `kauã/backend/run-backend.bat` no Windows) ou:
```bash
cd kauã/backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## Modelos / arquivos locais
- Coloque os modelos ONNX em `kauã/backend/models/` (não versionados).
- Configure variáveis em `kauã/backend/.env` (não versionado). Use um `.env.example` como base se houver.

## Observações
- Dependências Python estão em `requirements.txt` (raiz) e em `kauã/backend/requirements.txt`.
- Arquivos sensíveis/modelos/pesos/dados locais estão ignorados pelo `.gitignore`.
