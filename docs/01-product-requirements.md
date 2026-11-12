# Product Requirements Specification

## 1. Product summary

A Windows desktop email workspace using the Gmail API, with a Gmail-inspired inbox and conversation experience plus a universal context-aware AI assistant. The product must be secure, accessible, recoverable, maintainable, and production-grade.

## 2. Personas and use cases

- Individual user managing one or more authorized Gmail accounts.
- User who needs search across historical email, thread summaries, deadlines, decisions, commitments, and follow-up suggestions.
- Privacy-conscious user preferring local AI and local data.
- User who optionally enables a cloud model provider after understanding the data-sharing implications.

## 3. Functional requirements

### Accounts and authorization
- FR-ACC-001: Support multiple Gmail accounts, each with independent OAuth credentials, sync checkpoint, labels, data, and error state.
- FR-ACC-002: Use OAuth 2.0 authorization-code flow appropriate for an installed desktop app; use current Google recommendations.
- FR-ACC-003: Begin with least-privilege read-only Gmail scopes. Do not request modify/send scope until that feature is explicitly designed and enabled.
- FR-ACC-004: Account connection must not import or analyze mail.
- FR-ACC-005: User can disconnect an account, revoke/remove stored credentials, and choose whether to retain or delete imported local data.

### Email experience
- FR-MAIL-001: Display inbox and available folders/labels, sent mail, drafts, starred/unread state where supported, and conversation/thread views.
- FR-MAIL-002: Provide sender, recipients, subject, timestamp, snippet, labels, attachment indicators, unread state, sorting, pagination, and filters.
- FR-MAIL-003: Render message bodies safely; sanitize HTML and do not execute scripts or silently load remote content.
- FR-MAIL-004: Provide a reading pane and a dedicated thread view.
- FR-MAIL-005: Support message selection and bulk selection with explicit scope visibility.
- FR-MAIL-006: Support compose/draft UI; sending remains unavailable unless separately authorized and confirmed.
- FR-MAIL-007: Support keyboard navigation and shortcuts with a settings page to inspect/disable conflicting shortcuts.
- FR-MAIL-008: Use a real Gmail API integration for authorized data; do not present hardcoded fake email as live account data.

### Import and sync
- FR-SYNC-001: Historical import begins only after user selects Import and confirms account, time range, labels/scope, and any available attachment options.
- FR-SYNC-002: Sync Now is the only normal incremental sync trigger.
- FR-SYNC-003: Use pagination, idempotent upserts, checkpoints, rate-limit handling, and resumable user-triggered jobs.
- FR-SYNC-004: No Gmail push notifications, scheduled sync, polling, automatic retry after restart, or silent background fetch.
- FR-SYNC-005: Expired history checkpoints must be reported and handled through a user-confirmed resync plan.
- FR-SYNC-006: Every job has status, progress, start/end time, scope, safe error details, and cancellation where technically supported.

### Search and AI
- FR-AI-001: Provide deterministic filters and full-text search over imported data.
- FR-AI-002: Provide hybrid retrieval combining SQL filters, PostgreSQL full-text search, and pgvector similarity.
- FR-AI-003: Provide thread/email summaries, classification, entity/date/deadline/commitment extraction, and follow-up suggestions.
- FR-AI-004: AI answers about email facts include source email/thread references and evidence excerpts when available.
- FR-AI-005: If evidence is insufficient, say so; do not fabricate dates, deadlines, or commitments.
- FR-AI-006: Provide a universal assistant accessible from every major screen, with explicit context selector.
- FR-AI-007: Assistant questions may retrieve from already-imported local data but may not silently sync or import.
- FR-AI-008: Support local Ollama models and optional configurable cloud provider adapters.
- FR-AI-009: Local-only mode blocks cloud calls at backend policy level.
- FR-AI-010: Model selection, provider status, context limits, and cloud/local policy are visible to the user.
- FR-AI-011: Model outputs are schema-validated before being stored or used for downstream actions.
- FR-AI-012: The assistant cannot autonomously execute Gmail mutation tools.

### Tasks and actions
- FR-TASK-001: Create proposed follow-up tasks with title, due date (if evidence-backed), source references, confidence/evidence, and status.
- FR-TASK-002: User can edit, accept, dismiss, complete, and delete tasks.
- FR-TASK-003: Do not automatically accept AI task suggestions or send reminders externally.
- FR-ACT-001: Gmail mutations disabled by default.
- FR-ACT-002: If later enabled, require exact-target/payload approval, expiration, single-use approval, audit event, and backend enforcement.

### Assistant and memory
- FR-MEM-001: Store assistant conversations locally with configurable retention and user deletion.
- FR-MEM-002: Separate user preferences from inferred facts and from source email content.
- FR-MEM-003: Allow inspection, correction, and deletion of stored user memory.
- FR-MEM-004: Do not retain unlimited raw email content as assistant memory.
- FR-MEM-005: Memory must not bypass account permissions or local-only policy.

### Data management
- FR-DATA-001: PostgreSQL is the live source of truth.
- FR-DATA-002: Provide native PostgreSQL backup and a separately labeled SQLite export.
- FR-DATA-003: Verify backup checksums/format/schema compatibility and record backup metadata.
- FR-DATA-004: Restore requires a user-selected file, preflight report, explicit confirmation, and recovery plan.
- FR-DATA-005: Support retention and deletion of emails, attachments, embeddings, summaries, assistant history, logs, and credentials according to documented policy.

### Settings and accessibility
- FR-SET-001: Settings for accounts, theme, accessibility, models, privacy, storage, retention, keyboard shortcuts, diagnostics, and backup.
- FR-ACCX-001: Keyboard access to all essential workflows.
- FR-ACCX-002: Screen-reader labels and announcements for state changes.
- FR-ACCX-003: Contrast, visible focus, scalable text, reduced motion, and non-color-only status indication.
- FR-ACCX-004: Focus management for dialogs and assistant panel.

## 4. Non-functional requirements

- NFR-SEC: Least privilege, secret protection, account isolation, safe rendering, prompt-injection defense, and audited privileged actions.
- NFR-REL: Idempotent sync, checkpointing, explicit recovery, bounded retries only within the active user-triggered job, and no auto-resume after restart.
- NFR-PERF: UI remains responsive during long operations; work runs in backend jobs; progress is streamed/polled only while a user-started job is active.
- NFR-PRIV: Local-only means no cloud model requests. No telemetry containing email content. Diagnostics are opt-in and redacted.
- NFR-MAINT: Typed API contracts, migrations, modular services, versioned prompts/schemas, and reproducible dependency locks.
- NFR-ACCESS: Keyboard, screen-reader, contrast, reduced-motion, and scaling requirements are tested.
- NFR-RECOVERY: Documented, tested backup/restore procedures.
- NFR-OBS: Structured redacted logs, safe error codes, health checks, and job history.
- NFR-COMPAT: Supported Windows versions and dependency matrix must be declared before release and verified on clean test machines.
- NFR-COST: No required paid AI API; local mode must be functional. Free-tier services are optional and subject to changing quotas/terms.
- NFR-TEST: Unit, integration, E2E, security, accessibility, migration, backup/restore, and manual-only policy tests.

## 5. Release gates

The release is blocked if any of these fail:
- Launch/restart triggers processing.
- Local-only mode can call a cloud provider.
- Account boundary test fails.
- A Gmail mutation can happen without exact confirmation.
- An AI email answer presents an unsupported deadline as fact.
- Backup restore has not been tested.
- Critical keyboard/screen-reader workflow fails.
- Secrets or raw email bodies appear in logs.
