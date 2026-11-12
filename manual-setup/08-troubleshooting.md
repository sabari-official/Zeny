# Troubleshooting

## PostgreSQL unavailable
- Confirm the PostgreSQL service is running.
- Verify host/port/database/role without exposing the password.
- Check the server version and required extensions.
- Do not reset or delete the data directory to troubleshoot a connection error.

## pgvector extension missing
- Confirm extension package matches the installed PostgreSQL version and architecture.
- Install compatible extension using trusted instructions.
- Run `CREATE EXTENSION vector` in the intended database.
- Test in a disposable database first.

## Ollama unavailable
- Confirm Ollama is installed and running.
- Check configured local endpoint.
- Confirm selected model exists using `ollama list`.
- Do not switch to cloud automatically.
- Model download remains a manual action.

## Gmail OAuth errors
- Verify Gmail API is enabled.
- Verify OAuth consent/test-user setup and client type.
- Confirm redirect/installed-app flow matches current Google guidance.
- Check requested scopes and account consent.
- Never paste token contents into bug reports.

## Gmail quota or history checkpoint errors
- Show a safe actionable message.
- Allow user to retry the same explicitly requested operation.
- If checkpoint is invalid, offer a controlled resync plan.
- Never start a background resync automatically.

## Database migration fails
- Stop before retrying destructive changes.
- Capture redacted error and migration version.
- Verify target database.
- Restore/test on a copy before repair.
- Do not manually edit production migration history without a documented recovery plan.

## Sidecar fails to start
- Check packaged binary exists and matches architecture.
- Check port conflict and permissions.
- Inspect redacted application logs.
- Confirm backend binds to loopback.
- Do not open the service to the public network as a workaround.
