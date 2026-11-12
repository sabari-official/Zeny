# Supabase PostgreSQL Setup

Supabase replaces the locally installed PostgreSQL server as the hosted database. The app still uses PostgreSQL through SQLAlchemy and Alembic. Only the Python backend connects to it; the Tauri/React frontend must never receive database credentials or a Supabase secret/service-role key.

## Create and configure the project

1. Create a Supabase project for development first. Keep production and development projects separate.
2. In the Dashboard, open **Connect** and copy a PostgreSQL connection string. Use the session pooler for networks that cannot reach the direct endpoint (for example, IPv4-only access without a direct IPv4 option).
3. Replace the password placeholder. URL-encode reserved characters in the password.
4. Set `DATABASE_URL` in the untracked local `.env` file. Use `sslmode=require` at minimum; use `verify-full` with the Supabase CA certificate for server identity verification.
5. Keep the database password out of source control, frontend settings, logs, screenshots, and support bundles. Never use Supabase secret/service-role keys in the frontend.
6. Enable the `vector` extension in the Supabase database only when the reviewed pgvector migration is ready. Do not run migrations against production as an initial connectivity check.

## Database roles and access model

- Use a dedicated least-privilege database role for the application and a separate migration role where practical. Do not use the project `postgres` owner credential as the long-lived runtime credential.
- The backend currently uses direct SQLAlchemy/PostgreSQL access. Supabase Row Level Security does not automatically protect a direct server connection; application authorization remains mandatory. If the runtime role bypasses RLS, policies will not constrain it. Treat RLS as defense in depth only after policies and runtime-role behavior are verified.
- The application does not currently integrate Supabase Auth. Do not put a publishable key in the UI as a substitute for the missing local-profile/account authorization model.

## Migrations and data

- Run Alembic only against a disposable development project until migration scripts and ownership mapping are reviewed.
- Back up any existing local PostgreSQL database before a migration or copy. Plan and rehearse a one-time local-to-Supabase migration separately; this setup does not copy existing mail data.
- Keep native PostgreSQL backup/restore as the full-fidelity recovery method. Verify Supabase backup/restore options and retention for the chosen project plan before storing real mailbox data.
- Confirm the project region, access controls, retention, backup policy, and data-processing terms meet your privacy requirements. Mailbox content and embeddings will leave the device when imported.

## Connection verification

Use a development project and verify the backend can connect over TLS, query the database, run reviewed migrations, and perform a backup/restore drill. Do not use real Gmail data until account authorization, retention, deletion, and recovery have been verified.

Official connection guidance: <https://supabase.com/docs/guides/database/connecting-to-postgres>
