# System Architecture

## 1. Logical architecture

```mermaid
flowchart TB
    User[User]
    UI[Tauri 2 Desktop Shell]
    React[React + TypeScript UI]
    LocalAPI[FastAPI Sidecar on Loopback]
    Auth[Local Session + Authorization]
    Gmail[Gmail API Adapter]
    Jobs[Explicit Job Service]
    DB[(PostgreSQL)]
    Backup[Backup/Export Service]
    SQLite[(SQLite Export)]
    Orchestrator[AI Orchestrator]
    Retrieval[SQL + Full-text + pgvector]
    Router[Model Router + Privacy Policy]
    Ollama[Local Ollama]
    Cloud[Optional Cloud API]
    Audit[Audit + Redacted Logs]

    User --> UI --> React
    React <--> LocalAPI
    LocalAPI --> Auth
    Auth --> Jobs
    Jobs <--> Gmail
    Jobs <--> DB
    LocalAPI <--> DB
    LocalAPI --> Orchestrator
    Orchestrator --> Retrieval
    Retrieval <--> DB
    Orchestrator --> Router
    Router --> Ollama
    Router -. only if explicitly enabled .-> Cloud
    DB --> Backup --> SQLite
    LocalAPI --> Audit
    Jobs --> Audit
```

## 2. Trust boundaries

1. UI is not trusted to enforce authorization. Backend validates every request.
2. Local loopback API is still a security boundary: require a per-launch secret/session token and validate Origin/Host where applicable.
3. Gmail API is an external provider; credentials remain backend-only.
4. Email content and attachments are untrusted input.
5. Local Ollama is a separate local service; validate endpoint configuration and never treat its output as trusted.
6. Cloud inference is an explicit data-transfer boundary and is disabled in local-only mode.
7. PostgreSQL stores private email content and must not be exposed on public interfaces.
8. Backup files may contain sensitive personal data and require the same protection as the database.

## 3. Deployment topology

- Tauri frontend runs as a Windows desktop process.
- Packaged FastAPI sidecar runs as a child process bound to loopback.
- PostgreSQL runs as a local service/process outside the app executable.
- Ollama runs as a separately installed local service if used.
- Cloud inference is optional and only used through the model router.
- No public-facing server is required for the single-user desktop architecture.
- No Redis/Celery is required initially; use a database-backed job table and a single controlled worker process. Add a separate broker only if measured requirements justify it.

## 4. Startup contract

Startup may:
- Read local configuration.
- Establish a local authenticated UI/backend session.
- Start the packaged API process.
- Check API and database health.
- Display unfinished jobs as interrupted.

Startup must not:
- Create import/sync/analysis/index jobs.
- Resume queued/interrupted jobs.
- Call Gmail list/history endpoints for synchronization.
- Call an LLM or embedding model.
- Contact cloud model providers.
- Perform background retention/deletion jobs.

## 5. Architecture decision records

See `18-decision-log.md`. A change to a fixed decision requires a documented proposal, risk analysis, migration impact, and explicit approval.
