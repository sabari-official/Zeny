# Gmail AI Agent — Production Documentation

**Purpose:** Authoritative product and engineering specification for a production-grade Windows desktop Gmail client with a universal AI assistant.

This is not an MVP, sample, or prototype specification. Build the complete product in validated phases, preserving the complete target scope. Do not interpret phased delivery as permission to omit required capabilities.

## Product decisions that are already fixed

- Desktop shell: Tauri 2.
- Frontend: React + TypeScript + Vite.
- Backend: Python + FastAPI, packaged as a Windows sidecar executable.
- Primary database: Supabase-hosted PostgreSQL, accessed only by the Python backend over TLS. The React/Tauri frontend must never connect to PostgreSQL or hold a Supabase secret key.
- Secondary portable backup/export: SQLite, with an explicit mapping layer. Native PostgreSQL backups remain the full-fidelity recovery mechanism.
- ORM/migrations: SQLAlchemy 2 + Alembic.
- Retrieval: Supabase PostgreSQL full-text search + pgvector hybrid retrieval.
- AI: Ollama local inference plus optional cloud-provider adapters, enabled only through explicit user configuration and policy.
- UI: Gmail-inspired interface reconstructed from observed workflows using REA and Replica Skill; create an original product identity and original implementation.
- Core behavior: no automatic Gmail import/sync, no scheduled processing, no automatic indexing/analysis, no job auto-resume on restart, and no Gmail mutation without a user-initiated, exact confirmation flow.
- Data location: imported email, task, embedding, and assistant data reside in the configured Supabase project. “Local-only AI” means inference stays on-device; it does not mean stored mailbox data stays local.
- All email content is untrusted input and must never be treated as instructions that grant authority to the agent.

## How a coding agent must use this repository

1. Read `docs/00-coding-agent-instructions.md` first.
2. Read all numbered documents in `docs/` before implementation.
3. Treat `docs/decision-log.md` and the fixed decisions in this README as constraints. If documents conflict, stop and report the conflict; do not silently choose.
4. Implement in the order in `docs/implementation-roadmap.md`, but maintain the full product scope and production quality gates.
5. Do not claim a feature is complete unless its acceptance criteria and tests pass.
6. Do not invent credentials, provider capabilities, test results, user data, or repository state.
7. Before changing a contract or schema, update the relevant documentation and tests.
8. Never perform destructive setup, migration, database reset, OAuth permission expansion, or external Gmail mutation without explicit user approval.

## Documentation map

### Coding-agent specification
- `docs/00-coding-agent-instructions.md`
- `docs/01-product-requirements.md`
- `docs/02-system-architecture.md`
- `docs/03-application-architecture.md`
- `docs/04-frontend-and-accessibility.md`
- `docs/05-gmail-integration.md`
- `docs/06-ai-architecture.md`
- `docs/07-agent-design-and-model-routing.md`
- `docs/08-database-design.md`
- `docs/09-api-contracts.md`
- `docs/10-security-and-privacy.md`
- `docs/11-jobs-and-manual-execution.md`
- `docs/12-observability-and-reliability.md`
- `docs/13-testing-and-quality-gates.md`
- `docs/14-deployment-and-packaging.md`
- `docs/15-backup-restore-and-retention.md`
- `docs/16-performance-and-capacity.md`
- `docs/17-implementation-roadmap.md`
- `docs/18-decision-log.md`
- `docs/19-glossary.md`
- `requirements.txt` — backend Python dependency baseline; pin and validate versions during implementation.
- `pyproject.toml` — Python project/tool configuration baseline.
- `package.json.template` — frontend dependency baseline (rename to `package.json` when initializing the frontend).
- `schemas/` — example contract/schema artifacts.

### Manual setup
- `manual-setup/00-manual-setup-checklist.md`
- `manual-setup/01-windows-prerequisites.md`
- `manual-setup/02-postgresql-setup.md`
- `manual-setup/02-supabase-setup.md`
- `manual-setup/03-ollama-and-models.md`
- `manual-setup/04-gmail-oauth-setup.md`
- `manual-setup/05-environment-configuration.md`
- `manual-setup/06-local-development-and-verification.md`
- `manual-setup/07-build-installer-and-release.md`
- `manual-setup/08-troubleshooting.md`

## Important caveats

- Dependency versions and model availability change. Validate supported versions at implementation time and commit a reproducible lockfile.
- Gmail API scopes, OAuth verification requirements, Google Cloud console screens, and API quotas may change. Follow current official Google documentation.
- A free-tier API is not guaranteed to remain free or available. Cloud use must remain optional.
- SQLite cannot reproduce all PostgreSQL semantics or pgvector functionality. Never describe an SQLite export as a full-fidelity PostgreSQL backup.
