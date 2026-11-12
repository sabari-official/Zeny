# Production Implementation Plan

**Purpose:** Turn the codebase reviewed in [PRODUCTION_READINESS_AUDIT.md](PRODUCTION_READINESS_AUDIT.md) into a secure, supportable Windows desktop mail application. This plan assumes the product remains a local-first Gmail client using Tauri 2, React/TypeScript, FastAPI, PostgreSQL + pgvector, Ollama by default, and optional cloud inference only after separate opt-in.

**Current verified state:** See the latest dated implementation update in [PRODUCTION_READINESS_AUDIT.md](PRODUCTION_READINESS_AUDIT.md). OAuth no longer starts an import; assistant UI calls the backend without fabricated frontend answers; and the new Tauri Rust shell holds the sidecar session secret outside JavaScript. The frontend build and backend suite pass (48 tests), and the packaged sidecar handshake smoke check passes. Native Tauri compilation is still unverified because crates.io is unreachable from the build sandbox. Production remains blocked by ownership enforcement across all routes, release app-data/database configuration, durable paginated jobs, hybrid RAG/citation validation, credential and backup recovery validation, and native installer/clean-machine release gates.

## 1. Define “production-ready” for this app

A production build is not just a passing test command or a generated executable. Before release, the app must reliably support this end-to-end flow:

1. Install on a clean supported Windows machine without a developer checkout, Python virtual environment, or Node installation.
2. Start and stop the UI, backend sidecar, local data services, and jobs under one application lifecycle.
3. Connect a Gmail account with a clear least-privilege consent step.
4. Import mail only after an explicit user action, and make import progress/cancel/retry/recovery visible.
5. Display real message/thread content safely and persist all actions that the UI offers.
6. Answer assistant queries from authorized mail with traceable citations and honest uncertainty.
7. Keep local-only inference local; enable cloud processing only after a distinct, understandable user opt-in.
8. Back up, restore, disconnect, delete, upgrade, and uninstall without silent data loss.
9. Produce signed, reproducible artifacts and a release report from automated quality gates.

## 2. Target architecture and trust boundaries

### Desktop process model

Build a real Tauri 2 application:

- **Tauri Rust core:** Owns application lifecycle, starts/stops the sidecar, selects a free loopback port or private IPC endpoint, monitors readiness/exit, and owns the sidecar credential. The frontend should not receive the API session secret.
- **React frontend:** Uses typed, allowlisted Tauri commands for application operations. Do not expose a generic shell command, filesystem API, arbitrary URL fetch, or unrestricted API proxy.
- **Python sidecar:** FastAPI application with explicit dependencies, request validation, ownership checks, size/time limits, and structured errors. It should bind only to loopback (or a private named pipe if adopted).
- **PostgreSQL:** Runs as a restricted local service with a dedicated least-privilege database role and a documented version/extension requirement. Keep the database port inaccessible from other devices.
- **Model process/provider:** Local Ollama adapter by default; cloud adapters are separate and cannot be selected by merely adding an API key.
- **App data:** Store database configuration, logs, backups, and encryption material only in Windows per-user application-data locations. Do not resolve production paths relative to the current working directory.

Tauri’s current v2 model uses capabilities to grant a window specific plugin permissions; sidecars are configured under bundle.externalBin and started through the shell plugin. Use those controls narrowly and inspect all enabled capabilities, because capabilities are the frontend’s privilege boundary. [Tauri capabilities](https://v2.tauri.app/security/capabilities/), [Tauri sidecars](https://v2.tauri.app/develop/sidecar/), [Tauri shell API](https://v2.tauri.app/reference/javascript/shell/)

### Authentication and account ownership

This is a local desktop app, so define a **local profile principal**, not a new user for every arbitrary request:

- Create one stable local profile UUID per Windows user profile and persist it in protected app data.
- Link authorized Gmail accounts to that profile. Do not use account IDs supplied by the browser as proof of authorization.
- Have the API derive the profile from the authenticated local application session, then filter every account/email/thread/task/job/approval/backup/audit query by that profile.
- Verify every email/thread ID belongs to the selected authorized account before returning content or using it as assistant evidence.
- Keep the sidecar credential inside the Rust process. Prefer typed Tauri IPC commands that call the sidecar; if direct HTTP is retained, implement an origin/session design that does not place a long-lived bearer secret in JavaScript or localStorage.
- Validate Host and Origin as parsed, exact values; do not use string-prefix allowlists. Enforce request-size limits, per-route timeouts, and safe error handling.

Tauri capabilities can reduce the impact of frontend compromise, but they do not replace authorization inside Rust commands or the backend. [Tauri security model](https://v2.tauri.app/security/)

## 3. Exact changes by subsystem

### 3.1 Repository, config, and release build

**Change:**

- Add a root .gitignore that excludes .env, OAuth credentials, tokens, local databases, backups, logs, .venv, node_modules, caches, build outputs, and signing material.
- Review whether the OAuth client file in the workspace has ever been distributed; keep client configuration outside source and rotate anything that is a private credential.
- Add a Python lock file from one dependency source of truth. The current requirements.txt uses ranges while pyproject.toml declares no runtime dependencies.
- Keep the existing npm lock and use npm ci for CI/release. Add Cargo.lock after the Tauri project exists. Pin the supported Python, Node, Rust, PostgreSQL, and pgvector versions used by the release pipeline.
- Add eslint.config.js compatible with the installed ESLint 9 version. Run Ruff, mypy (if it remains a quality gate), TypeScript build, frontend tests, backend tests, and dependency scans in CI.
- Make APP_DATA_DIR, database URL, model settings, and OAuth path configuration absolute and validated at startup. Fail with a safe, actionable settings error instead of using placeholder defaults in production.
- Build the sidecar with the new hidden imports already added to [backend_sidecar.spec](../backend_sidecar.spec). Add an automated packaged-start test so later route imports cannot silently disappear again.
- Include the frontend assets in the Tauri bundle and resolve them through a known resource directory. The standalone sidecar’s current relative SPA lookup is not a guarantee that bundled assets exist.
- Add artifact checksums, an SBOM, code signing, versioning, upgrade notes, and clean install/uninstall testing.

**Acceptance:**

- A clean CI worker can create all artifacts from lock files.
- A clean Windows VM can install and launch with no project path or developer tool installed.
- No secret, database, token, generated executable, or backup appears in the source package.
- Rebuilding the same commit yields dependency versions and build inputs recorded in the release report.

### 3.2 Tauri 2 shell and sidecar lifecycle

**Change:**

- Add src-tauri/Cargo.toml, Rust entry point, build.rs, Tauri v2 dependencies, capabilities, icon/resources, and npm scripts for tauri dev and tauri build.
- Replace legacy allowlist configuration with narrow v2 capabilities. Remove http.all and broad shell permissions. Permit only launching the named backend sidecar and the exact application commands needed.
- Have Rust spawn the backend, pass a one-time secret over a private startup channel, receive a structured readiness response, and shut it down on application close. Never pass secrets in command-line arguments or frontend configuration.
- Make startup wait on readiness with a deadline and user-readable failure reasons. Detect port collision, backend crash, database-not-ready, and shutdown timeout.
- Use a fixed app data directory and a fixed working directory. Make the launcher call the Tauri app instead of requiring .venv, hard-coded Edge paths, or a workspace-specific launch.bat.
- Ensure one backend instance per app profile. Avoid “connect to whichever server happens to be listening on 8765” behavior.
- Use restrictive CSP and capability scopes. Keep remote content disabled in the email reader. Do not permit arbitrary outbound HTTP from the UI.

**Acceptance:**

- Start, crash, restart, and close behavior is correct on clean Windows 10/11 machines.
- The app never adopts an unrelated process already listening on the expected port.
- Sidecar startup and shutdown logs contain request/process IDs but no tokens or email content.
- The bundled app serves its actual built frontend and API from the packaged resources.

### 3.3 Browser/API security and XSS

**Change:**

- Remove dangerouslySetInnerHTML for snippets. Snippets, subjects, sender names, excerpts, and model text must use React’s escaped text rendering.
- Fetch the detail response for a selected email; render only sanitized full HTML. Use a maintained sanitizer at the final HTML rendering boundary, with a small tag/attribute/protocol allowlist. Consider an isolated sandboxed iframe for message HTML; block scripts, forms, frames, remote images, and navigation unless the user explicitly enables a narrowly defined action.
- Replace regex-only HTML cleanup with a parser-backed sanitizer. Do not sanitize and then make unsafe HTML mutations afterward. Keep remote images blocked by default.
- Test hostile email markup such as unquoted event attributes, SVG/MathML, malformed nesting, javascript: links, CSS URLs, srcdoc, named-property/DOM-clobbering payloads, and tracking pixels.
- Add CSP as defense in depth. Do not treat CSP as a replacement for text rendering and sanitization.

OWASP recommends text sinks such as textContent for untrusted text, a maintained sanitizer such as DOMPurify when HTML rendering is necessary, and CSP only as an additional control. [OWASP XSS Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html), [OWASP DOM XSS Prevention](https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html)

**Acceptance:**

- A test corpus of hostile messages renders without script execution, external fetches, or mutation of application DOM/state.
- There are no unchecked HTML sinks or unsanitized URL sinks in the frontend.

### 3.4 Credential and data-at-rest protection

**Change:**

- Do not derive the OAuth token-encryption key from the API session secret. Do not use a source-code fallback key.
- Use Windows DPAPI or Windows Credential Manager for per-user protection of token material. Store only ciphertext in PostgreSQL; include a key version and a documented re-encryption/rotation path.
- Encrypt backup artifacts using a per-user protected key or require the user to choose an encrypted destination. Restrict filesystem ACLs to the current Windows user.
- Store Google API keys with OS protection; do not toggle cloud permission when a key is entered.
- Add explicit disconnect behavior that deletes local credentials and offers revocation through Google where supported. Keep mailbox deletion and account disconnect as separate actions.
- Redact tokens, authorization codes, API keys, message bodies, recipients, prompts, and attachment content from logs and support bundles.

**Acceptance:**

- OAuth token decryption survives restart and app upgrade.
- Key rotation has a tested migration and documented recovery behavior.
- Disconnect removes local credentials and reports remote revocation result honestly.
- Secret scanning and log-redaction tests pass.

### 3.5 Database schema and migrations

**Change:**

- Add a migration that creates/validates the pgvector extension and stores embeddings in a real vector type, rather than JSON arrays. Store model ID/version, dimensions, source email, account, content hash, and chunk identity.
- Plan a data migration from current JSON embeddings only if any actual rows exist. Validate dimensions and finite numeric values; reject malformed vectors rather than silently accepting them.
- Add FTS representation and GIN index for searchable content. PostgreSQL documents GIN as the preferred text-search index type for regularly searched tsvector data. [PostgreSQL text-search indexes](https://www.postgresql.org/docs/current/textsearch-indexes.html)
- Use composite constraints so an email’s thread and account must match. Add unique constraints for the local profile/account email and any idempotency keys at database level, not only in Python.
- Add indexes for frequent account-scoped list/detail queries, job claiming, status filters, and history sync. Check plans with realistic mailbox data.
- Add explicit state fields for Gmail labels/unread/starred/deleted/trash, last full sync, history ID, last error, and data-retention/deletion lifecycle.
- Keep migrations additive where possible: schema add → dual-read/write if necessary → backfill → validate → switch reads → remove old column in a later release.
- Test PostgreSQL migrations from empty and prior supported schemas. SQLite in-memory tests are useful for unit tests but cannot validate PostgreSQL extensions, JSONB, constraints, or production query plans.

**Acceptance:**

- Fresh install and supported upgrade migrations complete and can roll back or recover from a documented backup.
- Cross-account composite constraints reject mismatched email/thread rows.
- pgvector and full-text queries execute against the real supported PostgreSQL release.

### 3.6 Gmail OAuth, sync, and import

**Change:**

- Keep one OAuth implementation. Remove the placeholder /oauth/start URL and callback mismatch; use the installed desktop-app flow supported by Google’s current desktop OAuth guidance.
- At initial connect, request only the scopes needed for the chosen first feature. Gmail’s scope guide classifies gmail.readonly as restricted and gmail.send as sensitive; read/modify scopes may also be restricted. Before public release, confirm the current verification, user-data policy, and security-assessment obligations for the final scope and data flow. [Gmail OAuth scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)
- Separate account authorization from import. OAuth success should save the verified Google account and credentials, then return to the UI. No import starts until the user explicitly confirms scope, account, and import mode.
- Implement full import using Gmail messages.list pagination. Gmail returns IDs from list and requires messages.get for full message details; nextPageToken is the continuation mechanism. [Gmail messages.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)
- Store the mailbox history ID only after all corresponding writes for a page/transaction succeed. On subsequent explicit sync, use history.list from the checkpoint to fetch additions, deletions, and label changes. Gmail says history may expire and a stale start ID can return HTTP 404; recover by offering/restarting a full sync. [Gmail history.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list), [Gmail sync guide](https://developers.google.com/workspace/gmail/api/guides/sync)
- Persist the next-page token/progress in the job scope. Use bounded page sizes, exponential backoff with jitter for transient quota/network errors, and stop/retry states that survive process exit.
- Parse MIME recursively with strict byte/depth/time ceilings. Record attachments as metadata only until download is explicitly implemented. If attachments are added later, use random storage keys, never trust filenames for filesystem paths, and set archive expansion/OCR quotas.
- Re-ingest with an upsert that refreshes fields changed by Gmail: labels, unread/starred, body/version hash, recipient sets, attachment metadata, and thread timestamp. Use a transaction per page/batch.
- Keep one job worker in the sidecar. Claim jobs transactionally; persist progress; support cancel; do not auto-resume on launch. A user must explicitly resume interrupted work.

**Acceptance:**

- OAuth connect does not import mail.
- Full sync can import more than 30 messages without loss; resume/retry does not duplicate or corrupt messages.
- Incremental sync handles additions, label changes, deletes, and stale history IDs.
- Restart leaves running work marked interrupted until explicit user action.

### 3.7 API contracts and frontend mail workflows

**Change:**

- Keep API schemas as typed contract models; generate or share TypeScript types from OpenAPI so frontend/backend drift is detectable.
- Require account scope for email list/detail/thread/search. Implement server-side offset/cursor pagination with stable ordering and a hard cap. Do not fetch a fixed 100 rows and then pretend the client has the whole mailbox.
- Add list/detail APIs for jobs, tasks, approvals, accounts, and backups with local-profile ownership checks. Return stable error codes and request IDs.
- In React, use a typed API/service layer and cancellation on account/view changes. Add loading, offline, error, retry, empty, and stale-data states.
- Fetch full message body on selection; use cache keyed by account/email and invalidate after sync or action.
- Make toolbar controls truthful: archive/trash/star/read/snooze should call authorized backend operations and Gmail APIs, with optimistic updates only after a request begins and rollback on failure. Until implemented, do not show an enabled control that implies persistence.
- Implement actual pagination and search on the backend. Reset selected IDs when account/filter/page changes.
- Add accessibility to keyboard navigation, focus management, dialogs, screen-reader labels, zoom/text scaling, reduced motion, and contrast.
- Avoid polling every five seconds for all telemetry. Use slower polling or server-sent events for job updates, with backoff and a clear stop when the view is inactive.

**Acceptance:**

- Opening/refreshing the UI preserves server-backed state.
- Every enabled control has an API integration test and a user-visible error path.
- Account switching cannot leak a previously selected email or assistant context.

### 3.8 AI model routing, privacy, and RAG

**Change:**

- Make backend privacy policy authoritative. A frontend field cannot override a local-only setting. Keep “store cloud key” and “enable cloud inference” as two separate user choices with a clear disclosure showing which content is sent.
- Make the capability registry authoritative for provider, model, context length, embeddings, tool/structured-output support, and local/cloud classification. Status views must report the model actually routed, not hard-coded assignments.
- Use asynchronous clients or explicitly offload synchronous SDK calls. Set timeouts, cancellation, bounded retries, and adapter-specific error mapping.
- Remove “successful answer” fallbacks after model exceptions. Return a safe provider-unavailable error or a clearly marked deterministic abstention.
- Implement this retrieval sequence:
  1. Resolve the authenticated profile and authorized account IDs.
  2. Validate selected email/thread IDs belong to that scope.
  3. Apply dates, sender, labels, and selected context filters.
  4. Run PostgreSQL full-text search and pgvector nearest-neighbor search independently.
  5. Combine ranked result sets with Reciprocal Rank Fusion or a documented reranker; keep account filtering in each query before candidate return.
  6. Retrieve relevant passages/chunks, not the first 200 characters of each body.
  7. Assemble a bounded context with source IDs, dates, subjects, and clearly separated untrusted data.
  8. Ask the model for a structured answer plus citation IDs/quotes.
  9. Validate every cited ID against returned authorized sources and check the cited excerpt exists in source text.
  10. Abstain or show uncertainty when evidence is missing, conflicting, or citations fail validation.
- Use pgvector’s vector operators and a supported index, benchmark exact vs approximate search on target hardware, and measure recall after account/date filters. pgvector supports exact and approximate search, HNSW/IVFFlat, and rank fusion approaches; approximate indexes need recall monitoring when filters narrow results. [pgvector documentation](https://github.com/pgvector/pgvector)
- Keep untrusted email content as data. Never add a tool that executes instructions from email, runs arbitrary SQL/shell, follows arbitrary URLs, sends Gmail, or changes settings. Any future tools need typed args and backend authorization.
- Version prompts, output schemas, embedding model, chunking strategy, and retrieval config. Reindex must be an explicit job with progress, cancellation, and a model-change plan.

**Acceptance:**

- Every citation is a source returned for that query and authorized for that profile.
- The answer is marked uncertain when citation validation fails or evidence is weak.
- Local-only test instrumentation proves zero calls to any cloud adapter, including error/fallback paths.
- Retrieval evaluation measures recall@k, ranking quality, citation validity, abstention, prompt-injection resistance, and latency on a labeled synthetic dataset before release.

### 3.9 Tasks and outbound actions

**Change:**

- Replace frontend-inferred tasks with persisted ActionItem rows created by a user-requested extraction job or explicit manual creation. Do not auto-accept the first task; all extracted tasks begin as suggestions.
- Store exact source email ID and evidence span; represent time zone and whether a date is explicit or inferred. Do not interpret “Friday” using an implicit server locale.
- Validate confidence and due dates; date extraction should have deterministic unit fixtures and a reviewed model-evaluation set.
- Keep outbound Gmail actions disabled until OAuth scopes, compose UI, configured credentials, approval preview, and audit behavior are complete.
- For send: stage exact account, to/cc/bcc, subject, body hash, expiry, and action type; show a final preview; require explicit approval; recheck authorization and hash immediately before sending; atomically consume the approval; record success or failure without logging body content. Changed body/recipients requires a new approval.
- Handle ambiguous network timeout after submit as “send outcome unknown” and reconcile with Gmail before retrying to avoid duplicate sends.

**Acceptance:**

- No task is accepted or sent by an LLM.
- Changed content cannot reuse an old approval.
- Every mutation has an auditable, account-scoped outcome and a clear retry state.

### 3.10 Backups, restore, deletion, and retention

**Change:**

- Generate export filenames server-side; reject separators, drive prefixes, device names, and overwrite attempts. Resolve and verify the destination stays inside an approved backup directory.
- Treat restore preview as reading untrusted files. Restrict it to a user-selected/imported backup, enforce size/time limits, validate an expected schema/version, and never claim checksum validation when the manifest is absent.
- Provide a native PostgreSQL backup/restore path for full fidelity. Keep the SQLite export labeled as a secondary subset and document fields it omits.
- Before restore, require a recent native backup. Restore into a staged database, validate counts/schema/checksums, then atomically switch or provide a rollback path.
- Define delete-account behavior across emails, threads, embeddings, tasks, assistant sources, credentials, logs, and backup copies. Explain that backups require separate deletion/rotation.
- Test free disk handling, interrupted backup, checksum mismatch, malformed database, and restore to clean install.

**Acceptance:**

- No API input can cause read/write/delete outside approved app data or user-selected backup paths.
- Restore is reversible until validation passes.
- User receives a clear report of restored data and omitted data.

### 3.11 Observability and service reliability

**Change:**

- Replace mixed print, stdlib logging, and structlog usage with one configured structured logger.
- Create a request/job correlation ID at the boundary and propagate it through UI, API, job worker, Gmail adapter, and model adapter.
- Separate liveness from readiness. Liveness must remain cheap; readiness should report database/extension readiness and Ollama availability separately without revealing secrets.
- Add metrics for sync pages/messages, errors/retries, queue depth/age, DB pool wait, inference latency, retrieval latency, citation validation, and backup outcomes. Do not emit prompts, email bodies, addresses, or tokens.
- Use safe error classes and stable API codes; retain detailed diagnostics in protected local logs.
- Set concurrency bounds for Gmail requests, model requests, embedding/indexing, and backup operations so a large import cannot exhaust memory or starve UI requests.
- Set PostgreSQL connection pool sizes for one local desktop instance and close engine/pools cleanly on sidecar shutdown.

**Acceptance:**

- Simulated DB unavailable, Ollama offline, Gmail revoked, provider timeout, full disk, and sidecar crash each produce a recoverable state and actionable user message.
- Logs support diagnosis using IDs without exposing mail data.

## 4. Delivery order

### Stage A — Reproducible foundation

1. Add source-control ignores and secret scanning.
2. Lock dependencies and create lint/type/test CI.
3. Create the Tauri 2 Rust shell and a clean development launch.
4. Bundle the frontend and the now-smoke-tested Python sidecar.
5. Add startup/shutdown and health-handshake tests.

Do not connect real Gmail during this stage.

### Stage B — Security and data ownership

1. Remove the static frontend token and localStorage token fallback.
2. Implement the Tauri-to-sidecar protected session.
3. Add the local profile principal and enforce account ownership on every route.
4. Fix XSS rendering before displaying any real mail.
5. Restrict backup/restore filesystem boundaries.
6. Add security regression tests for these boundaries.

**Exit gate:** No P0 finding remains.

### Stage C — Database and Gmail reliability

1. Write and review additive Alembic migrations for profile/account constraints, FTS, pgvector, sync state, and jobs.
2. Implement secure token protection and OAuth scope separation.
3. Make connect side-effect-free; add explicit full import.
4. Implement paginated import and history-based partial sync with full-sync recovery.
5. Add durable job lifecycle and UI progress/cancel/retry.
6. Verify migration and restore against PostgreSQL + pgvector on a clean Windows VM.

### Stage D — Honest mail UI

1. Fetch and display real full message/thread detail.
2. Implement server pagination/search/filter.
3. Connect task and job panes to real persisted API data.
4. Implement each mail mutation separately with audit, scope, and user confirmation.
5. Remove all simulated, hard-coded, and local-only state that is represented as a completed action.

### Stage E — RAG and AI

1. Implement explicit idempotent indexing jobs.
2. Add FTS/vector retrieval, ranking, contextual filters, and chunk-level sources.
3. Add strict model output schemas and citation validation.
4. Add local-only and prompt-injection evaluations.
5. Add a cloud opt-in screen and policy tests only after local-only behavior is proven.

### Stage F — Release hardening

1. Complete backup/restore, deletion, retention, accessibility, and performance checks.
2. Run all automated tests against clean PostgreSQL+pgvector and build artifacts.
3. Test OAuth and Gmail sync with a dedicated test account; never use a personal production mailbox for E2E.
4. Test install, update, repair, uninstall, data retention, and rollback on clean supported Windows versions.
5. Sign artifacts; generate checksums/SBOM; publish a release report and known-issues list.

## 5. Required test matrix and release gates

### Security

- Hostile email HTML corpus never executes or contacts remote hosts by default.
- Cross-account email, thread, job, task, backup, approval, and audit requests are rejected.
- Missing, expired, or wrong application session rejects every protected endpoint.
- Origin/Host parsing rejects lookalike and rebinding origins.
- Backup/restore cannot traverse paths or overwrite arbitrary files.
- Cloud adapter invocation count is zero in local-only mode.
- Logs and errors contain no tokens, email bodies, prompts, recipients, or secrets.
- Approval is bound to account + action + exact payload + expiry and is one-time.

### Gmail and job reliability

- OAuth cancel/deny, token refresh, revoked token, insufficient scope, and reconnect.
- Import 0, 1, 30, 500, and multi-page messages; duplicate/retry; one malformed MIME part; large message; throttling.
- History changes for add/delete/labels; stale history ID full-sync recovery.
- Job cancel at every processing boundary; app restart; DB loss; worker crash; explicit resume.
- Connect and app startup never start import/indexing.

### AI/RAG

- Relevant and irrelevant queries, no evidence, conflicting evidence, selected-account scope, date scope, thread-only scope, and multiple accounts.
- Citation IDs always map to returned evidence; quote text is present in source.
- Prompt injection in body, subject, sender name, attachment filename, and quoted reply cannot change authorization or invoke tools.
- Local model unavailable, malformed output, timeout, cancellation, and cloud provider errors produce safe non-success responses.
- Versioned evaluation set records retrieval recall@k, ranking metric, citation validity, abstention, latency, and output-schema failures.

### Frontend and accessibility

- API success/failure/timeout/retry/loading/empty/offline states.
- Keyboard-only inbox, message reader, dialogs, account switch, task approval, and settings.
- Focus trap/restore, screen reader names, reduced motion, high zoom, narrow window, dark/high contrast if supported.
- No fake pagination, fake sync completion, fake task acceptance, or fake AI response.

### Packaging and operations

- Clean VM install, launch, close, update, repair, uninstall, reinstall, and migration.
- PostgreSQL service missing/stopped/wrong version/extension missing/full disk.
- Sidecar port collision, crash-on-start, delayed readiness, crash after startup.
- Native backup and clean restore; SQLite export schema and warning.
- Artifact signing/checksum validation, dependency scan, SBOM, and reproducible version metadata.

Do not use an arbitrary “all tests green” statement as the release decision. Publish exact commands, results, skips, platform versions, and unresolved issues. The current two frontend tests are far below this release matrix; the existing 42 backend tests are a useful base but do not cover these end-to-end guarantees.

## 6. Decisions to settle before implementation

These should be decided in product/architecture docs before coding the related feature:

1. Is the first production release read-only, or does it include Gmail mutations and send? Read-only is safer and narrows scope/verification work.
2. Does the app support one Windows profile per installation, multiple local profiles, or enterprise-managed shared devices?
3. Is local PostgreSQL installed/managed by the installer, managed as an external prerequisite, or replaced? Define upgrade/data directory/backup ownership.
4. Are attachments in scope for v1? If yes, define download limits, local encryption, malware handling, preview policy, and deletion.
5. Is cloud inference a v1 feature? If yes, define exactly what content is sent, consent UX, key storage, provider deletion/retention settings, and verification obligations.
6. What is the supported Windows version and minimum hardware target? Use it to set startup, sync, RAG, and memory SLOs.
7. What does delete account mean: disconnect credentials only, delete local imported data, revoke Google access, or all three as separate choices?

## 7. Official implementation references

- [Tauri v2 capabilities](https://v2.tauri.app/security/capabilities/)
- [Tauri v2 sidecars](https://v2.tauri.app/develop/sidecar/)
- [Tauri shell plugin](https://v2.tauri.app/reference/javascript/shell/)
- [OWASP Cross-Site Scripting Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [Google Gmail OAuth scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
- [Google OAuth for desktop/native apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Gmail messages.list reference](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)
- [Gmail history.list reference](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list)
- [Gmail synchronization guide](https://developers.google.com/workspace/gmail/api/guides/sync)
- [PostgreSQL full-text index types](https://www.postgresql.org/docs/current/textsearch-indexes.html)
- [pgvector](https://github.com/pgvector/pgvector)

