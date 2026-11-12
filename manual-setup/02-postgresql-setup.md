# PostgreSQL Setup

## 1. Install or identify PostgreSQL

- Install a currently supported PostgreSQL release using the official Windows distribution guidance, or use an existing compatible local instance.
- Keep the PostgreSQL data directory outside the application installation directory.
- Keep the server bound to localhost for this single-user desktop setup unless a reviewed architecture change requires otherwise.
- Set a strong password and store it securely.
- Do not expose the database port to the public network.

## 2. Create a development database and least-privilege role

Use pgAdmin or `psql` with an administrative account. The following is an illustrative template; replace placeholders locally and do not paste passwords into source control:

```sql
CREATE ROLE gmail_agent_app LOGIN PASSWORD 'REPLACE_WITH_A_STRONG_SECRET';
CREATE DATABASE gmail_ai_agent OWNER gmail_agent_app;
```

Use the actual project's environment secret mechanism. Do not run these commands blindly if a database/role already exists. Inspect first.

## 3. Enable pgvector

Install a pgvector build compatible with the PostgreSQL version and Windows installation. Then, in the intended database, run:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

If the extension is unavailable, stop and install the compatible extension package. Do not continue with migrations that assume it exists.

## 4. Verify connection

Use `psql` or pgAdmin to verify:
- database exists,
- application role can connect,
- application role has only necessary privileges,
- extension exists,
- server listens only on intended interfaces.

Use a dedicated disposable test database for migration tests.

## 5. Migration policy

- Never run destructive migrations against production data without a verified backup and explicit approval.
- Test `alembic upgrade head` on a clean database.
- Test upgrade from the previous supported schema.
- Restore a native backup into a test database before relying on the backup process.
- SQLite export is not a replacement for native PostgreSQL backup.
