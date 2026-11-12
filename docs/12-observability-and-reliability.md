# Observability and Reliability

## 1. Logging

Use structured logs with:
- timestamp, severity, component, request ID, job ID, safe account internal ID, event code, duration, result.
- redaction for tokens, API keys, database credentials, message bodies, full prompts, and sensitive attachment data.
- configurable local log retention and user-controlled diagnostic export.
- safe exception mapping; raw provider exception details stay out of user-facing output.

## 2. Health checks

- API process health.
- PostgreSQL connection and migration version.
- pgvector availability.
- Ollama reachability and installed model list only when requested or when settings screen is explicitly opened; do not run model inference as a health check.
- Gmail authorization status based on stored credential metadata; do not call Gmail to sync as a health check.
- Disk space/storage path checks for backup actions.

Health checks must be lightweight and side-effect-free.

## 3. Reliability

- Idempotent import/upsert.
- Checkpoints for long jobs.
- Explicit interrupted state after crash/restart.
- Bounded retries only during the user-started operation.
- Clear recovery path for expired OAuth, Gmail quota/rate limit, database unavailability, Ollama failure, and invalid history checkpoint.
- Transactions around related writes.
- Do not hold DB transactions open during slow LLM calls.
- Store job progress at safe intervals.
- Use cancellation tokens and timeout budgets.
- Avoid duplicate model work by recording content hash and model/schema version where appropriate.

## 4. Diagnostics

The user can generate a diagnostic bundle containing versions, safe config status, migration version, recent redacted errors, and environment checks. It must exclude secrets and email content by default and require explicit export.
