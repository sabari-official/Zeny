# API Contracts

## 1. Conventions

- Base path `/api/v1`.
- JSON request/response.
- UTC ISO-8601 timestamps.
- Internal IDs are UUIDs.
- Request authentication is required even on loopback.
- Error shape:
```json
{
  "error": {
    "code": "SAFE_MACHINE_CODE",
    "message": "Human-readable non-sensitive message",
    "request_id": "uuid",
    "details": []
  }
}
```
- Never return stack traces, secrets, refresh tokens, raw provider errors, or unnecessary message body content.
- Use bounded pagination and idempotency keys for job creation.
- Every account-specific route checks ownership and scope on the server.

## 2. Health and app state

- `GET /api/v1/health` — API process health only.
- `GET /api/v1/system/status` — safe DB/Ollama/config status; no processing.
- `GET /api/v1/jobs` — user-visible job history.
- `GET /api/v1/jobs/{job_id}` — status/progress.
- `POST /api/v1/jobs/{job_id}/cancel` — request cancellation if supported.

Health endpoints must not enqueue work or contact cloud inference providers.

## 3. Accounts

- `GET /api/v1/accounts`
- `POST /api/v1/accounts/oauth/start`
- `POST /api/v1/accounts/oauth/callback`
- `POST /api/v1/accounts/{account_id}/disconnect`
- `DELETE /api/v1/accounts/{account_id}/local-data` — destructive, explicit confirmation required.

OAuth start/callback contracts must follow the selected current Google installed-app flow. Do not place refresh tokens in response bodies.

## 4. Email read operations

- `GET /api/v1/emails?account_id=&query=&label=&from=&to=&unread=&cursor=&limit=`
- `GET /api/v1/emails/{email_id}`
- `GET /api/v1/threads/{thread_id}`
- `GET /api/v1/labels?account_id=`
- `GET /api/v1/attachments/{attachment_id}/download` only if attachment download is implemented and authorized.

All read routes are scoped to the authenticated user and account. Query parameters are validated and limits are bounded.

## 5. Explicit import and sync jobs

- `POST /api/v1/accounts/{account_id}/import`
- `POST /api/v1/accounts/{account_id}/sync`

Example import request:
```json
{
  "start_date": "2025-01-01",
  "end_date": "2025-12-31",
  "labels": ["INBOX"],
  "include_attachment_metadata": true,
  "download_attachments": false,
  "idempotency_key": "client-generated-unique-value",
  "confirmed": true
}
```

The backend must validate scope, create a job with `trigger_source=user_action`, and return a job ID. These routes are the only normal paths to begin import/sync. A confirmation boolean is not sufficient alone for high-risk actions; server-side session and scope checks are still required.

## 6. AI operations

- `POST /api/v1/analysis/run`
- `POST /api/v1/indexing/run`
- `POST /api/v1/assistant/query`
- `GET /api/v1/assistant/conversations`
- `GET /api/v1/assistant/conversations/{conversation_id}`
- `DELETE /api/v1/assistant/conversations/{conversation_id}`

Example assistant request:
```json
{
  "message": "Find emails that mention the project deadline",
  "context": {
    "mode": "search_imported_emails",
    "account_ids": ["uuid"],
    "email_ids": []
  },
  "privacy_mode": "local_only"
}
```

Supported context modes are `search_imported_emails` and `selected_email`. Current-page, thread, and date scopes are not implemented and must be rejected rather than treated as a wider search. Backend must validate context IDs, enforce local-only policy independently of the client field, and return answer text, retrieved source references, excerpts, model metadata safe for display, and an uncertainty indicator. Retrieved passages do not prove that every model claim is supported.

## 7. Tasks

- `GET /api/v1/tasks`
- `POST /api/v1/tasks`
- `PATCH /api/v1/tasks/{task_id}`
- `DELETE /api/v1/tasks/{task_id}`

AI-generated tasks start as `suggested`. Acceptance is a user action. Due dates require evidence fields when derived from email.

## 8. Models and settings

- `GET /api/v1/models`
- `GET /api/v1/models/ollama/status`
- `PATCH /api/v1/settings/ai`
- `GET /api/v1/settings/privacy`
- `PATCH /api/v1/settings/privacy`

Never expose provider secrets in these responses. A setting update cannot trigger mail processing.

## 9. Backup

- `POST /api/v1/backups/postgres`
- `POST /api/v1/backups/sqlite-export`
- `GET /api/v1/backups`
- `POST /api/v1/backups/{backup_id}/verify`
- `POST /api/v1/backups/restore/preview`
- `POST /api/v1/backups/restore/execute`

Backup creation and restore are user-initiated. Restore preview must report target database, data loss risk, compatibility, schema version, and whether an existing backup is recommended. Execution requires explicit confirmation and safe recovery planning.

## 10. API contract testing

For every route, test:
- unauthenticated request,
- wrong user/account scope,
- invalid input,
- size/limit boundary,
- repeated idempotency key,
- provider/database failure,
- safe error response,
- audit event where appropriate,
- no side effects on GET,
- no background job from unrelated routes.
