# Database Design

## 1. Database strategy

- PostgreSQL is the live source of truth.
- Use SQLAlchemy 2 and Alembic migrations.
- Use pgvector for embeddings and PostgreSQL full-text search for lexical retrieval.
- SQLite is a secondary portable export/import format, not a drop-in replacement for PostgreSQL.
- Native PostgreSQL backups are required for full-fidelity recovery.
- Use UUID internal primary keys and separate provider IDs.

## 2. Entity groups

### Identity and settings
- `app_users`
- `user_sessions` (if a distinct session table is required by the selected auth design)
- `user_preferences`
- `privacy_settings`

### Gmail accounts
- `gmail_accounts`
- `oauth_credentials`
- `sync_checkpoints`

### Source data
- `email_threads`
- `emails`
- `email_recipients`
- `email_labels`
- `email_attachments`

### AI and retrieval
- `email_classifications`
- `extracted_entities`
- `thread_summaries`
- `email_embeddings`
- `assistant_conversations`
- `assistant_messages`
- `assistant_context_refs`
- `model_runs`

### Tasks, jobs and approvals
- `action_items`
- `processing_jobs`
- `action_approvals`
- `action_executions` (only needed if later enabling approved mutations)

### Governance
- `audit_events`
- `backup_records`
- `retention_records` (or equivalent retention job metadata)

## 3. Important columns (logical design)

### gmail_accounts
- `id UUID PK`
- `user_id UUID FK`
- `email_address CITEXT or normalized text`
- `provider` (gmail)
- `status`
- `granted_scopes` (JSONB or normalized table)
- `created_at`, `updated_at`, `disconnected_at`
- unique `(user_id, normalized_email_address)` where appropriate

### oauth_credentials
- `id UUID PK`
- `gmail_account_id UUID FK UNIQUE`
- `encrypted_refresh_token`
- `encrypted_access_token` only if persisted/needed
- `access_token_expires_at`
- `encryption_key_version`
- timestamps
- Never return credential columns from normal API schemas.

### sync_checkpoints
- `id UUID PK`
- `gmail_account_id UUID FK UNIQUE`
- `history_id` or provider checkpoint
- `last_successful_sync_at`
- `last_attempt_at`
- `last_error_code`
- `updated_at`

### email_threads
- `id UUID PK`
- `gmail_account_id UUID FK`
- `gmail_thread_id TEXT`
- `subject_normalized TEXT`
- `last_message_at TIMESTAMPTZ`
- timestamps
- unique `(gmail_account_id, gmail_thread_id)`

### emails
- `id UUID PK`
- `gmail_account_id UUID FK`
- `thread_id UUID FK`
- `gmail_message_id TEXT`
- `internal_date TIMESTAMPTZ`
- `from_name`, `from_address`
- `subject`, `snippet`
- `body_text` and/or sanitized `body_html`
- `provider_labels JSONB` or normalized relation
- `is_unread`, `is_starred`
- `message_headers JSONB` with an allowlist
- `content_hash`
- `imported_at`, `updated_at`, `deleted_at` (soft-delete only if policy requires)
- unique `(gmail_account_id, gmail_message_id)`

### email_recipients
- `id UUID PK`
- `email_id UUID FK`
- `recipient_type` enum (`to`, `cc`, `bcc`)
- `display_name`, `email_address`

### email_attachments
- `id UUID PK`
- `email_id UUID FK`
- `gmail_attachment_id TEXT`
- `filename`, `mime_type`, `size_bytes`
- `download_status`
- `local_storage_ref` nullable
- content hash, timestamps
- Do not store attachment bytes in DB by default.

### email_embeddings
- `id UUID PK`
- `gmail_account_id UUID FK`
- `email_id UUID FK`
- `model_id`, `model_version`, `dimensions`
- `embedding VECTOR(n)` where n is fixed per configured embedding model
- `content_hash`, `created_at`
- unique `(email_id, model_id, content_hash)`
- Index strategy depends on vector dimension and measured data size.

### processing_jobs
- `id UUID PK`
- `user_id UUID FK`
- `gmail_account_id UUID nullable FK`
- `job_type`
- `status` enum (`queued`, `running`, `completed`, `failed`, `cancelled`, `interrupted`)
- `trigger_source` (must be a user action)
- `scope_json JSONB`
- `idempotency_key`
- `progress_current`, `progress_total`
- `created_at`, `started_at`, `finished_at`
- `cancel_requested_at`
- `safe_error_code`, `safe_error_message`
- `worker_instance_id`
- unique `(user_id, idempotency_key)` where appropriate

### action_items
- `id UUID PK`
- `user_id UUID FK`
- `gmail_account_id UUID FK`
- `source_email_id UUID FK`
- `title`, `description`
- `due_at TIMESTAMPTZ nullable`
- `due_date_evidence TEXT nullable`
- `status` (`suggested`, `accepted`, `dismissed`, `in_progress`, `completed`)
- `confidence` nullable with calibration caveat
- timestamps

### assistant_conversations / assistant_messages
- local conversation title, user-owned timestamps, message role/type, text, provider metadata, source refs, retention status.
- Do not store secrets or raw message data beyond necessary user-visible conversation content.

### action_approvals
- `id UUID PK`
- `user_id UUID FK`
- `gmail_account_id UUID FK`
- `action_type`
- `target_reference`
- `payload_hash`
- `expires_at`
- `approved_at`
- `consumed_at`
- `status`
- No broad, indefinite approvals.

### audit_events
- actor, action, target type/id, result, timestamp, request ID, safe metadata.
- Never log OAuth token values, API keys, or full message bodies.

## 4. Indexes and constraints

- Unique `(gmail_account_id, gmail_message_id)`.
- Unique `(gmail_account_id, gmail_thread_id)`.
- Index emails by `(gmail_account_id, internal_date DESC)`.
- Index emails by `(gmail_account_id, thread_id)`.
- Index job status/created_at and account scope.
- Index task user/status/due date.
- Full-text GIN index on an explicitly chosen searchable text representation.
- pgvector index chosen after dimension/volume/recall testing.
- Foreign keys and cascade behavior must be explicit and tested.
- Account scoping belongs in repository/service code; consider PostgreSQL row-level security only if correctly configured and tested, not as a substitute for application authorization.

## 5. Migration policy

- Every schema change uses Alembic.
- Never edit an already-applied production migration in place.
- Test upgrade from prior schema and clean install.
- Destructive data migration requires backup, explicit plan, and user approval.
- Test migrations on a disposable database before real data.
- Keep model/embedding version metadata to plan reindexing.

## 6. SQLite export mapping

Create a versioned mapping:
- UUID → TEXT
- timestamps → normalized ISO-8601 TEXT or documented integer epoch format
- JSONB → JSON TEXT
- enums → TEXT with check constraints where appropriate
- vectors → omitted, exported as metadata, or serialized only if explicitly required; do not imply SQLite can run pgvector search
- PostgreSQL-specific full-text indexes → export searchable text and rebuild a separate SQLite FTS index only if supported by the implementation.

Export must include schema version, export time, record counts, checksums, and account/data scope. Import must validate versions and avoid silent overwrites.
