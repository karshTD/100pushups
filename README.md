# 100pushups — Fitness & Nutrition Telemetry

Local-first strength, muscle stimulus, and nutrition telemetry application backed by deterministic Python/SQL math, SQLite persistence, and an optional Gemini AI parsing/formatting boundary.

## Prerequisites

- **Python 3.10+** — [`uv`](https://docs.astral.sh/uv/) recommended (or standard `pip` + `venv`)
- **Node.js 20+** and **npm**
- **Optional:** A Google Gemini API key (`GEMINI_API_KEY`) if you want natural-language **AI Parse** in Log Meal and AI-formatted **Training Notes** summaries. Without a key, all logging, macro calculations, charts, heatmaps, and offline coach summaries work deterministically.

## Architecture Overview

- **Backend (`backend/`):** FastAPI + SQLite (`data/fitness_tracker.db`) serving as the single source of truth for user profiles, the 2,416-item food catalog (custom staples including milk variants, IFCT 2017, INDB cooked dishes, and FSSAI packaged foods), meal logs, monotonic workout sessions, and computed analytics.
- **Frontend (`frontend/`):** Vite + React + TypeScript + Tailwind CSS dashboard (`http://localhost:3000`) proxying `/api` and `/health` requests to FastAPI (`http://localhost:8000`).
- **AI Boundary (`backend/app/services/gemini_service.py`):** Uses `google-genai` strictly for natural-language meal entity extraction (`POST /api/meals/parse`) and formatting pre-computed analytics into a Markdown status table + coaching bullets (`POST /api/summary/{user_id}`), with automatic offline deterministic fallback when `GEMINI_API_KEY` is absent or unavailable.

## Running Locally

### 1. Clone the repository

```bash
git clone https://github.com/karshTD/100pushups.git
cd 100pushups
```

### 2. Backend (FastAPI + SQLite)

Recommended (`uv`):

```bash
cd backend
uv sync
cp .env.example .env   # Optional: set GEMINI_API_KEY (and GEMINI_MODEL if needed)
```

Seed the shared food catalog (`2,416` items from `data/custom/` and `data/raw/`):

```bash
uv run python -m app.db.seed_food_db
```

*(Optional)* Backfill sample workout & meal history for `user_a` (`Utkarsh`). Skip this step if you want a clean slate—the app auto-creates default `User A` and `User B` profiles on first launch:

```bash
uv run python -m scripts.seed_my_history
```

Start the FastAPI server:

```bash
uv run uvicorn app.main:app --reload --port 8000
```

<details>
<summary>Alternative: setup with standard <code>pip</code> + <code>venv</code></summary>

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
python -m app.db.seed_food_db
uvicorn app.main:app --reload --port 8000
```

</details>

### 3. Frontend (Vite Dev Server)

Open a second terminal from the repo root:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. Vite proxies `/api/*` and `/health` to `http://localhost:8000`.

## Environment Variables (`backend/.env`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | No | — | Enables AI meal text parsing & AI coach summaries. Omit or leave placeholder for deterministic offline mode. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model ID used when `GEMINI_API_KEY` is set. |
| `FITNESS_DB_PATH` | No | `data/fitness_tracker.db` | Override path to the SQLite database file. |

## Verification & Checks

- **Backend tests (`backend/`):**
  ```bash
  uv run pytest -v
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
