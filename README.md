# Zeny

A local-first Windows desktop Gmail client with an integrated AI assistant, built on Tauri 2, React + TypeScript, and a Python FastAPI sidecar.

## Stack

- **Desktop Shell:** Tauri 2 (Rust + Windows WebView2)
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Zustand, TanStack Query
- **Backend Sidecar:** Python 3.11+, FastAPI, SQLAlchemy 2, Alembic
- **Database & Retrieval:** PostgreSQL with full-text search and `pgvector` hybrid retrieval (plus SQLite portable export)
- **AI Inference:** Local inference via Ollama by default (`AI_PRIVACY_MODE=local_only`), with optional cloud adapters when explicitly configured

## Core Principles

- **Explicit user control:** No automatic background Gmail import/sync, no scheduled processing, and no job auto-resume on restart.
- **Confirmation before mutation:** Outbound or mailbox-mutating Gmail actions require explicit user confirmation.
- **Strict loopback isolation:** The Python backend binds to `127.0.0.1` with session secret verification, and secrets stay outside the frontend.

## Project Structure

- `apps/desktop/` — React + TypeScript + Vite desktop UI (`apps/desktop/package.json`)
- `backend/` — FastAPI backend, database models, Alembic migrations, and pytest suite
- `src-tauri/` — Tauri 2 native host configuration and Rust entrypoint
- `scripts/` — Windows sidecar, Vite dev, and packaging helper scripts
- `schemas/` — JSON schemas for API contracts

## Development Setup (Windows)

1. **Python environment**
   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
2. **Frontend dependencies**
   ```powershell
   cd apps/desktop
   npm install
   ```
3. **Environment configuration**
   Copy `.env.example` to `.env` and fill in your `DATABASE_URL`, local API, and OAuth/AI settings.
4. **Database migrations**
   ```powershell
   alembic upgrade head
   ```

## Running the Desktop App

From the repository root:

```powershell
.\start_dev.cmd
```

Or directly via npm:

```powershell
npm --prefix apps/desktop run tauri:dev
```

## Building the Windows Installer

```powershell
npm --prefix apps/desktop run tauri:build
```

## Verification

- **Backend tests & lint:**
  ```powershell
  python -m ruff check backend
  python -m pytest backend/tests -q
  ```
- **Frontend lint, tests & build:**
  ```powershell
  cd apps/desktop
  npm run lint
  npm run test
  npm run build
  ```
- **Rust check:**
  ```powershell
  cargo check --locked --manifest-path src-tauri/Cargo.toml
  ```

## License

Licensed under the [Apache License 2.0](LICENSE).
