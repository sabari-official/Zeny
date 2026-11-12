# Application Architecture

## 1. Frontend module boundaries

Recommended frontend structure:

```text
apps/desktop/src/
  app/                 # router, app shell, providers, global error boundary
  components/
    layout/            # top bar, sidebar, reading pane, assistant panel
    ui/                # reusable accessible primitives
    feedback/           # toasts, empty states, error states, job status
  features/
    accounts/
    dashboard/
    inbox/
    threads/
    compose/
    ai-search/
    assistant/
    tasks/
    ai-studio/
    backup/
    settings/
    job-center/
  services/             # typed API client; no direct DB/Gmail access
  hooks/
  schemas/              # Zod API/form schemas
  types/
```

Frontend must not:
- Hold OAuth refresh tokens.
- Connect directly to PostgreSQL.
- call Gmail APIs directly.
- Enforce policy only in the UI.
- Execute shell commands or arbitrary filesystem operations.

## 2. Backend modules

```text
backend/app/
  api/v1/               # route handlers only; validation and service calls
  core/                 # settings, session auth, error types, policy
  db/                   # engine, session, repositories, migrations integration
  models/               # SQLAlchemy models
  schemas/              # Pydantic request/response contracts
  services/
    accounts/
    gmail/               # OAuth, messages, history, labels, safe MIME parsing
    sync/                # explicit import/sync jobs and checkpoints
    ai/                  # model adapters, prompts, output validation
    retrieval/            # SQL, FTS, vector search, citations
    assistant/            # context, conversations, intent, allowlisted tools
    tasks/
    approvals/
    backup/
    retention/
  jobs/                  # state machine, worker, cancellation, idempotency
  security/              # secret handling, HTML sanitization policy, redaction
  observability/
  main.py
```

Route handlers should remain thin. Business logic belongs in services. SQL access belongs in repositories or explicit service-layer queries with enforced account scoping.

## 3. API conventions

- Prefix: `/api/v1`.
- JSON requests/responses except streamed progress where a documented protocol is chosen.
- Use UUIDs for internal IDs; preserve Gmail provider IDs separately.
- UTC timestamps in ISO 8601.
- Consistent error object: `code`, safe `message`, `request_id`, optional field details.
- Pagination with explicit page token/cursor and bounded page size.
- Idempotency key for create-job requests.
- Optimistic concurrency or version fields for mutable user-managed records.
- No stack traces, token values, or message body snippets in error responses.

## 4. UI state model

Every major view must handle:
- Loading
- Empty
- Success
- Partial result
- Error/retry
- Offline/backend unavailable
- Permission denied
- Cancelled operation
- Stale data indicator

## 5. Universal assistant integration

The assistant is a shared feature, not a separate application. It receives an explicit context descriptor from the UI:
- current screen identifier,
- selected account ID if any,
- selected message/thread IDs if explicitly selected,
- user-selected retrieval scope.

The backend validates all referenced IDs and permissions. Do not pass hidden page data or entire email bodies to the model unless needed and permitted.
