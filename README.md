# 100pushups — Fitness & Nutrition Telemetry

Local-first strength, muscle stimulus, and nutrition telemetry application backed by deterministic Python/SQL math, SQLite persistence, and an optional Gemini AI parsing/formatting boundary.

## Frontend Preview

### Today Bento Dashboard (Progression Curve · 7-Day Muscle Heatmap · Macro Rings)

![Today Bento Dashboard](docs/screenshots/today-bento.png)

### Nutrition & Synchronized Meal Logs

![Nutrition Tab and Logged Meals](docs/screenshots/nutrition-tab.png)

### Non-Linear Streak Flame Tiers

![Streak Flame Tiers](docs/screenshots/streak-flame-tiers.png)

## Architecture Overview

- **Backend (`backend/`):** FastAPI + SQLite (`data/fitness_tracker.db`) serving as the single source of truth for user profiles, the 2,416-item food catalog (custom staples including milk variants, IFCT 2017, INDB cooked dishes, and FSSAI packaged foods), meal logs, monotonic workout sessions, and computed analytics (`?date=YYYY-MM-DD` historical date-hopping, streak points & tiers, and `/favicon.ico`).
- **Frontend (`frontend/`):** Vite + React + TypeScript + Tailwind CSS dashboard (`http://localhost:3000`) featuring a global date navigator, backdated meal/workout logging, and `/api` + `/health` proxying to `http://127.0.0.1:8000`.
- **AI Boundary (`backend/app/services/gemini_service.py`):** Uses `google-genai` strictly for natural-language meal entity extraction (`POST /api/meals/parse`) and formatting pre-computed analytics into a Markdown status table + coaching bullets (`POST /api/summary/{user_id}`), with automatic offline deterministic fallback when `GEMINI_API_KEY` is absent or unavailable.

## Quick Launch (Windows One-Click)

Once backend dependencies and frontend `node_modules` are installed (see [Manual Setup](#manual-setup) below):

1. **Start the app:** Double-click `start.bat` (or `100pushups.lnk`).
   - Creates `data/` if missing and generates `100pushups.lnk` with the dumbbell icon (`frontend/public/dumbbell.ico`) if not already present.
   - Launches FastAPI (`127.0.0.1:8000`) in a `FitnessTelemetry-Backend` window and Vite (`port 3000`, `--host`) in a `FitnessTelemetry-Frontend` window.
   - Waits until `http://127.0.0.1:3000` responds and opens your default browser automatically.
2. **Stop the app:** Double-click `stop.bat` to terminate both `FitnessTelemetry-Backend` and `FitnessTelemetry-Frontend` windows cleanly.

### Pin to Windows Taskbar / Desktop

To create or refresh the dumbbell icon shortcut (`100pushups.lnk`) so Windows Explorer lets you pin it to the taskbar:

```powershell
powershell -ExecutionPolicy Bypass -File create-shortcut.ps1
```

Pass `-Desktop` to also place a shortcut on your Desktop:

```powershell
powershell -ExecutionPolicy Bypass -File create-shortcut.ps1 -Desktop
```

- **Windows 11:** Right-click `100pushups.lnk` → **Show more options** (`Shift + F10`) → **Pin to taskbar**.
- **Windows 10:** Right-click `100pushups.lnk` → **Pin to taskbar**.

## Manual Setup

### Prerequisites

- **Python 3.10+** — [`uv`](https://docs.astral.sh/uv/) recommended (or standard `pip` + `venv`)
- **Node.js 20+** and **npm**
- **Optional:** A Google Gemini API key (`GEMINI_API_KEY`) for natural-language **AI Parse** in Log Meal and AI-formatted **Training Notes** summaries. Without a key, all logging, macro calculations, charts, heatmaps, and offline coach summaries work deterministically.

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

Start the FastAPI server manually:

```bash
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

<details>
<summary>Alternative: setup with standard <code>pip</code> + <code>venv</code></summary>

```bash
cd backend
python -m venv ..\.venv
..\.venv\Scripts\activate      # On macOS/Linux: source ../.venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python -m app.db.seed_food_db
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

</details>

### 3. Frontend (Vite Dev Server)

Open a second terminal from the repo root:

```bash
cd frontend
npm install
npm run dev -- --host
```

Open `http://localhost:3000`. Vite proxies `/api/*` and `/health` to `http://127.0.0.1:8000`.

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

Vite binds `host: true` so devices on your Tailnet can connect directly or via `tailscale serve` (with `/api` proxied seamlessly to `127.0.0.1:8000` and `*.ts.net` CORS enabled in FastAPI):

```bash
tailscale serve 3000
```
