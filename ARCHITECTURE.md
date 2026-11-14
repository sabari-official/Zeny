# Zeny: Technical Architecture Documentation

**System:** Zeny — Beyond the Inbox Desktop Application  
**Version:** 0.1.0  
**Classification:** Production Engineering Specification  
**Architecture Style:** Desktop Native Host + Managed Sidecar Microservice + Secure Local Storage

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart TD
    subgraph HostOS["Windows 10 / 11 OS"]
        subgraph TauriNativeShell["Tauri v2 Native Host (Zeny.exe)"]
            TauriCore["Tauri Core Runtime (Rust)"]
            WebView2["Microsoft Edge WebView2 Engine"]
            Watchdog["Sidecar Process Watchdog & Supervisor"]
            IPCBridge["Tauri IPC Bridge (Isolated IPC)"]
        end

        subgraph EmbeddedFrontend["Compiled Frontend Bundle"]
            ReactApp["React 18 + TypeScript"]
            Tailwind["The Obsidian Dispatch (Tailwind CSS)"]
            Stores["Zustand State Stores (Account, Mailbox, UI)"]
            DOMPurify["Client-side DOMPurify Sanitizer"]
        end

        subgraph ManagedSidecar["Managed Python Backend Sidecar (aura_backend.exe)"]
            FastAPI["FastAPI 0.115+ ASGI Engine"]
            Uvicorn["Uvicorn Server on Private Dynamic Loopback"]
            HMACAuth["HMAC-SHA256 Session Middleware"]
            SQLAlchemy["SQLAlchemy 2.0 Async ORM"]
            SyncEngine["Gmail Ingestion & Sync Engine"]
            EnrichmentWorker["AI Background Enrichment Worker (Paced 15 RPM)"]
            ModelRouter["Privacy-Enforcing ModelRouter"]
        end

        subgraph Persistence["Storage & External Providers"]
            SQLite["Local SQLite / WAL Mode (.data/zeny_mailbox.db)"]
            SupabasePG["Supabase Hosted PostgreSQL + pgvector (TLS)"]
            GoogleOAuth["Google Identity & Gmail REST API"]
            GeminiAPI["Google Gemini AI Studio API (Flash Latest)"]
            OllamaLocal["Local Ollama Daemon (http://127.0.0.1:11434)"]
        end
    end

    WebView2 --> EmbeddedFrontend
    EmbeddedFrontend -- "Tauri IPC (tauri://invoke)" --> IPCBridge
    IPCBridge --> TauriCore
    TauriCore -- "Supervises Child Process (PID)" --> Watchdog
    Watchdog --> ManagedSidecar
    TauriCore -- "Authenticated HTTP (X-Session-Token)" --> FastAPI
    FastAPI --> HMACAuth
    HMACAuth --> SQLAlchemy
    SQLAlchemy --> SQLite
    SQLAlchemy --> SupabasePG
    SyncEngine --> GoogleOAuth
    EnrichmentWorker --> ModelRouter
    ModelRouter --> GeminiAPI
    ModelRouter --> OllamaLocal
```

---

## 2. Component Descriptions

### 2.1 Native Desktop Shell (Tauri v2 / Rust)
- **Executable:** `src-tauri\target\release\Zeny.exe` (14.59 MiB).
- **Responsibilities:**
  - Native window creation, hardware-accelerated rendering via WebView2.
  - Sidecar child process spawning with dynamic OS-assigned loopback port binding (`127.0.0.1:0`).
  - Cryptographic session secret generation (32-byte OsRng random secret).
  - Secure startup challenge/proof verification using HMAC-SHA256 before showing the main window.
  - Process watchdog: attaches an asynchronous event listener to the child process stdout/stderr and automatically triggers an exponential backoff supervisor restart (up to 5 attempts) if the sidecar terminates unexpectedly.
  - Clean shutdown: intercepts OS window close events (`RunEvent::ExitRequested`) and gracefully terminates the Python sidecar before process exit, preventing zombie background processes.

### 2.2 Python Sidecar Engine (PyInstaller / FastAPI)
- **Executable:** `src-tauri\target\release\aura_backend.exe` (50.60 MiB).
- **Responsibilities:**
  - Packaged via PyInstaller into a standalone zero-dependency Windows executable.
  - Runs FastAPI on Uvicorn with Windows selector event loop policies.
  - Validates all incoming loopback API requests against the active session HMAC-SHA256 signature to prevent local unauthorized processes from accessing the user's email API.
  - Manages asynchronous database pools, Alembic/SQLAlchemy self-healing schema migrations, and transaction rollbacks.
  - Houses the background AI enrichment worker, Google OAuth 2.0 PKCE flow, and outbound message dispatch.

### 2.3 Desktop Frontend (React 18 / TypeScript / Vite)
- **Bundle:** Bundled into `apps/desktop/dist/` (348 KB JS gzipped, 31 KB CSS).
- **Design System:** Strictly implements "The Obsidian Dispatch" (`DESIGN.md`).
- **State Management:** Zustand stores with account scoping (`accountStore.ts`, `mailboxStore.ts`, `uiStore.ts`).
- **Safety:** Multi-layer sanitization with `SafeHtmlViewer` and standard React DOM property escaping.

---

## 3. Database Architecture & Self-Healing Migrations

Zeny supports a dual-tier storage strategy:
1. **Primary Database (Cloud / Multi-Device):** Supabase-hosted PostgreSQL with `pgvector` and `psycopg` async driver over mandatory TLS (`sslmode=require`).
2. **Local-First Database (Air-Gapped / Offline):** Local SQLite file (`zeny_mailbox.db`) configured with WAL mode (`PRAGMA journal_mode=WAL`), `PRAGMA synchronous=NORMAL`, and `PRAGMA busy_timeout=30000` to prevent write contention.

### Self-Healing Migration Engine (`session.py`)
To prevent `UndefinedColumn` errors during application updates without requiring complex manual SQL migrations by end users, `init_db()` executes an automated schema inspection:
```python
email_columns = [
    ("ai_category", "VARCHAR(50)"),
    ("ai_subcategory", "VARCHAR(50)"),
    ("ai_priority", "VARCHAR(20)"),
    ("ai_intent", "VARCHAR(255)"),
    ("ai_summary", "TEXT"),
    ("is_urgent", "BOOLEAN DEFAULT FALSE"),
    ("needs_reply_soon", "BOOLEAN DEFAULT FALSE"),
    ("is_action_required", "BOOLEAN DEFAULT FALSE"),
    ("ai_enriched_at", "TIMESTAMPTZ"),
    ("ai_confidence", "FLOAT"),
]
```
The engine inspects existing table metadata (`PRAGMA table_info` on SQLite or `ALTER TABLE emails ADD COLUMN IF NOT EXISTS` on PostgreSQL) and patches missing columns atomically during boot.

---

## 4. AI Orchestration & Rate-Limiting Protection

The AI subsystem operates under a strict three-tier hierarchy:

1. **Google Gemini Cloud Inference (`gemini-flash-latest` / `gemini-flash-lite-latest`):**
   - Active when `AI_PRIVACY_MODE=cloud_allowed` and a valid API key is present.
   - **Pacing:** Background enrichment calls are paced at 4.0-second intervals to guarantee strict compliance with Google's free-tier 15 Requests Per Minute (RPM) ceiling.
   - **Dynamic Model Fallback:** If `gemini-flash-latest` returns 503 (high demand), the adapter transparently falls back to `gemini-flash-lite-latest`.
   - **Circuit Breaker:** If a 429 quota exhaustion is received, a 300-second cooldown is engaged.
2. **Local Ollama Daemon (`llama3.2:1b`, `nomic-embed-text`):**
   - Active when `AI_PRIVACY_MODE=local_only` or during cloud fallback.
   - Operates fully air-gapped on `http://127.0.0.1:11434`.
3. **Deterministic Heuristic Engine:**
   - Active if both Cloud and Local models are unreachable or during rate-limit cooldowns.
   - Uses zero-latency regex and keyword pattern matching to extract urgency, intent, categorization, and action items with 100% reliability and zero network calls.

---

## 5. Security & Threat Model

| Threat | Mitigation | Implementation Location |
| :--- | :--- | :--- |
| **Malicious Local Process Snooping** | Dynamic loopback port assignment + HMAC-SHA256 handshake and per-request verification | `src-tauri/src/main.rs`, `backend/app/core/security.py` |
| **Untrusted Email Exploits (XSS, Tracker Pings)** | Server-side Bleach HTML sanitization + Client-side DOMPurify sandboxing + Instantaneous Plain Text toggle | `backend/app/services/sync/ingestion.py`, `SafeHtmlViewer.tsx` |
| **Accidental Outbound AI Dispatch** | Mandatory human-in-the-loop confirmation modal before sending emails | `ComposeModal.tsx`, `outbound.py` |
| **Credential Theft from Disk** | OAuth refresh tokens encrypted with local machine-bound AES/Fernet encryption keys | `backend/app/core/security.py`, `backend/app/services/gmail/auth.py` |
| **Cross-Account Data Leakage** | All database queries strictly scoped by `account_id` | `backend/app/api/v1/emails.py`, `backend/tests/test_account_scoping.py` |
