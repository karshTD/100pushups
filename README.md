# 100pushups — Fitness & Nutrition Telemetry

Local-first strength, muscle stimulus, and nutrition telemetry application backed by deterministic Python/SQL math, SQLite persistence, and an optional Gemini AI parsing/formatting boundary.

## Architecture Overview

- **Backend (`backend/`):** FastAPI + SQLite (`data/fitness_tracker.db`) serving as the single source of truth for user profiles, the 2,410+ item food catalog, meal logs, monotonic workout sessions, and computed analytics.
- **Frontend (`frontend/`):** Vite + React + TypeScript + Tailwind CSS dashboard (`http://localhost:3000`) proxying `/api` and `/health` requests to FastAPI (`http://localhost:8000`).
- **AI Boundary (`backend/app/services/gemini_service.py`):** Uses `google-genai` strictly for natural-language meal entity extraction (`POST /api/meals/parse`) and formatting pre-computed analytics into a Markdown status table + coaching bullets (`POST /api/summary/{user_id}`), with automatic offline deterministic fallback when `GEMINI_API_KEY` is absent or unavailable.

## Running Locally

### 1. Backend (FastAPI + SQLite)

Recommended (`uv`):

```bash
cd backend
uv sync
cp .env.example .env   # Optional: add GEMINI_API_KEY for AI parsing & summaries
```

Seed the shared food catalog (and optionally backfill baseline history):

```bash
uv run python -m app.db.seed_food_db
uv run python -m scripts.seed_my_history
```

Start the FastAPI server:

```bash
uv run uvicorn app.main:app --reload --port 8000
```

Or with standard `pip` + venv:

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
python -m app.db.seed_food_db
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Vite Dev Server)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. Vite proxies `/api/*` and `/health` to `http://localhost:8000`.

## Verification & Checks

- **Backend tests (`backend/`):**
  ```bash
  pytest -v
  ```
- **Frontend typecheck & build (`frontend/`):**
  ```bash
  npm run lint
  npm run build
  ```

## Optional Tailscale Sharing

Expose the Vite dev server over your Tailnet (with `/api` proxied seamlessly to the local backend and `*.ts.net` CORS enabled in FastAPI):

```bash
tailscale serve 3000
```
