# Jobs, Manual Execution and State Machine

## 1. Non-negotiable policy

No job is created from app launch, restart, timer, account connection, screen navigation, message opening, assistant panel opening, settings changes, or model availability changes.

Only a deliberate user action may create import, sync, analysis, indexing, bulk summarization, backup, restore, or attachment processing work.

## 2. Job types

- `gmail_import`
- `gmail_sync`
- `email_analysis`
- `email_indexing`
- `thread_summarization`
- `attachment_processing` (only if enabled)
- `postgres_backup`
- `sqlite_export`
- `backup_verification`
- `backup_restore`

Each type must define allowed trigger, scope schema, cancellation behavior, retry policy, audit requirements, and data side effects.

## 3. State machine

```mermaid
stateDiagram-v2
    [*] --> Queued: explicit user action
    Queued --> Running: worker claims job
    Queued --> Cancelled: user cancels
    Running --> Completed: successful
    Running --> Failed: unrecoverable error
    Running --> Cancelled: cancellation acknowledged
    Running --> Interrupted: app/process exits
    Interrupted --> Queued: user explicitly resumes
    Failed --> Queued: user explicitly retries
```

After restart, queued/running jobs must be marked or displayed as interrupted/awaiting user action; they must not resume automatically. Ensure the exact handling is atomic and tested.

## 4. Worker behavior

- A worker only claims jobs that were created by an authenticated user action.
- Persist job state and progress.
- Use idempotent writes and checkpoints.
- Bound retries and backoff within the active job.
- Cancellation must be cooperative and stop at safe boundaries.
- Do not retry after process restart without explicit user action.
- Do not create child jobs unless the user-visible parent operation explicitly defined them and the policy allows it.
- A job must not broaden scope beyond the original confirmed scope.

## 5. Required tests

- Startup creates zero processing jobs.
- Restart never resumes unfinished jobs.
- Account connection creates zero mail jobs.
- Opening an email creates zero analysis/index jobs.
- Assistant open creates zero jobs.
- Explicit import creates exactly one scoped import job.
- Explicit Sync Now creates one sync job.
- Local-only mode blocks cloud model requests from jobs.
- Cancellation stops work safely and leaves consistent data.
- Duplicate request with same idempotency key does not duplicate effects.
