# Manual Setup Checklist

This guide describes setup that the user should perform or explicitly approve. The coding agent must not silently install software, create cloud credentials, change security settings, or run destructive database operations.

## Checklist

- [ ] Confirm supported Windows version and available disk/RAM.
- [ ] Install Git.
- [ ] Install Node.js LTS (includes npm).
- [ ] Install Python version supported by the chosen FastAPI/dependency matrix.
- [ ] Install Rust toolchain and required Windows C++ build tools for Tauri.
- [ ] Install PostgreSQL for Windows or identify a compatible existing local instance.
- [ ] Verify PostgreSQL service, database, role and permissions.
- [ ] Install pgvector extension compatible with that PostgreSQL build.
- [ ] Install Ollama if local inference is desired.
- [ ] Download a chat model and embedding model manually after reviewing size, license and hardware requirements.
- [ ] Create Google Cloud project and configure Gmail API/OAuth consent for development.
- [ ] Configure OAuth client using the current Google-recommended installed-app flow.
- [ ] Store OAuth client configuration securely in local development secrets; never commit secrets.
- [ ] Configure local environment file from `.env.example`.
- [ ] Install backend dependencies in a virtual environment.
- [ ] Install frontend dependencies using npm.
- [ ] Run migrations against a disposable development database first.
- [ ] Run health checks and manual-only tests.
- [ ] Verify startup creates no processing jobs.
- [ ] Verify local-only mode makes no cloud requests.
- [ ] Perform a test backup and restore before using real mail data.

## Do not do automatically

- Do not connect a real mailbox until OAuth scopes and privacy settings are understood.
- Do not import the entire mailbox as a first test.
- Do not enable Gmail send/modify scopes during initial setup.
- Do not place credentials in Git, issue trackers, screenshots, or logs.
- Do not reset or overwrite an existing PostgreSQL database to resolve a migration error.
