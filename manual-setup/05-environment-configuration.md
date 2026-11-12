# Environment Configuration

Create a local `.env` file from a reviewed `.env.example`. Never commit `.env`.

Example template only:

```dotenv
APP_ENV=development
APP_LOG_LEVEL=INFO
APP_DATA_DIR=
LOCAL_API_HOST=127.0.0.1
LOCAL_API_PORT=8765

DATABASE_URL=postgresql+psycopg://postgres.PROJECT_REF:REPLACE_ME@POOLER_HOST:5432/postgres?sslmode=require

AI_PRIVACY_MODE=local_only
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_CHAT_MODEL=
OLLAMA_EMBEDDING_MODEL=

GOOGLE_OAUTH_CLIENT_CONFIG_PATH=
TOKEN_ENCRYPTION_KEY_REFERENCE=
```

Rules:
- Values in this file are placeholders; fill them locally.
- For the production target, copy the PostgreSQL connection string from the Supabase Dashboard **Connect** panel. Use the session pooler when direct IPv6 connectivity is unavailable. URL-encode reserved characters in the database password.
- The Python backend and Alembic use this connection string; the frontend must never connect directly to Postgres or contain a Supabase secret/service-role key.
- Supabase-hosted Postgres connections require TLS. The app rejects Supabase URLs that explicitly disable TLS and defaults to `sslmode=require` when no SSL mode is specified. For certificate verification, configure the Supabase CA and `sslmode=verify-full` according to the official connection instructions.
- This sends imported email data, tasks, embeddings, and related records to your Supabase project. Local-only AI keeps inference on-device; it does not keep database content local.
- Keep a separate development/test Supabase project. Do not point tests or exploratory migrations at your production project.
- Do not store raw encryption keys in the repository.
- Prefer Windows-protected secret storage for sensitive production credentials.
- If a URL contains a password, ensure it is redacted from logs and diagnostics.
- Local-only is the default and must be enforced in backend code.
- Cloud API keys should be added only after the user deliberately enables a cloud provider, and must be stored securely.
- Do not use environment variables as the only production secret-storage mechanism if a safer OS-backed mechanism is available.
