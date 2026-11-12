# Production Readiness Audit

**Review date:** 2026-10-24  
**Scope:** Maintained source, project/build configuration, migrations, tests, and product/security/AI documentation. Generated `build/`, `dist/`, `node_modules/`, and virtual-environment artifacts were excluded from source conclusions.  
**Method:** Static code review only. No application tests, builds, migrations, OAuth flows, database operations, or live Gmail actions were run. Findings are tied to visible code; runtime behavior still needs verification after fixes.

## Executive assessment

**This repository is not production-ready.** The specifications describe a Tauri 2 desktop application with strong local privacy, account isolation, full Gmail workflows, hybrid retrieval, explicit processing, and release gates. The checked-in implementation does not yet provide those guarantees. In particular:

1. Untrusted email text can reach `dangerouslySetInnerHTML` through a regex-based sanitizer.
2. The frontend contains a fixed API-token fallback, and the backend does not establish a trusted user identity before exposing account data or performing actions.
3. The assistant UI is a hard-coded simulation; the backend assistant has a separate identity and retrieval path that cannot reliably answer from evidence.
4. Gmail sync, action/task persistence, message rendering, deployment packaging, and privacy reporting do not match the intended product behavior.

Treat the security items below as release blockers. Fix the foundation before tuning AI quality or polishing the UI.

## Severity guide

- **P0 — Release blocker:** credible path to unsafe execution, secret/data exposure, unauthorized action, or fundamental privacy boundary failure.
- **P1 — Core capability blocker:** advertised workflows are nonfunctional, materially incorrect, or unsafe for normal production use.
- **P2 — Reliability/quality gap:** production operation, maintainability, validation, or user experience is materially below the documented bar.

## Findings

### P0 — Release blockers

#### P0.1 — Untrusted email content reaches an unsafe HTML sink

**Evidence:** [ReadingPane.tsx](../apps/desktop/src/components/layout/ReadingPane.tsx:40) uses the Gmail `snippet` as HTML and passes it to [SafeHtmlViewer.tsx](../apps/desktop/src/components/ui/SafeHtmlViewer.tsx:11), which writes the result via `dangerouslySetInnerHTML` at line 51. Its regular expressions only remove a subset of active tags and quoted `on*` attributes. The list API returns the original snippet at [emails.py](../backend/app/api/v1/emails.py:68).

**Impact:** Crafted email content can bypass the regex filters using unquoted handlers or other active markup. In the desktop origin this can run script with access to the app’s browser storage and authenticated loopback API.

**Fix:** Render snippets as text. Render only the backend-sanitized full HTML body, fetched through the account-scoped detail endpoint, inside a restrictive sandboxed frame (scripts disabled, remote content blocked). Use a maintained HTML sanitizer at the final rendering boundary as defense in depth. Add adversarial HTML tests covering SVG/MathML, malformed markup, unquoted handlers, URL schemes, CSS, and nested elements.

#### P0.2 — Frontend API credential is fixed and recoverable

**Evidence:** [apiClient.ts](../apps/desktop/src/services/apiClient.ts:8) falls back to the literal `dev_session_secret_production_ready_32ch`; [security.py](../backend/app/core/security.py:55) accepts the configured session secret and additionally accepts `local_dev_token_default` in development. The session secret is a request header, so the static frontend value is not a protected process handshake.

**Impact:** Anyone who can inspect the frontend bundle or browser storage can obtain the credential. Combined with the local API and the exposed privileged endpoints, this reduces the token check to a discoverable shared secret.

**Fix:** Remove all hard-coded token fallbacks. Create a per-launch authenticated handshake between the desktop shell and sidecar, pass the secret through a protected channel, keep it out of localStorage and the frontend bundle, bind its lifetime to the process, and rotate it on restart. Validate origin and host using exact parsed origins/hosts; do not use prefix matching. Fail closed when the handshake is absent.

#### P0.3 — Backend has no authenticated principal or consistent account authorization

**Evidence:** Account listing and credential status return all stored accounts in [accounts.py](../backend/app/api/v1/accounts.py:66) and lines 188–206. Account mutations accept an account UUID and check only existence, e.g. disconnect/import/sync at lines 255–360. The send endpoint accepts any existing account in [compose.py](../backend/app/api/v1/compose.py:94). The loopback token is global to the app and does not establish which local user/account initiated a request.

**Impact:** Any caller able to reach the API with the shared token can read or operate on every account in the database. UUID boundaries alone are not authorization.

**Fix:** Define a local-owner identity and an authorization dependency. Derive the principal from the protected desktop session; scope every account, email, task, backup, approval, and audit query through that principal. Enforce account ownership in the database/repository layer as well as routes. Use consistent 404/403 behavior and test cross-account access for every endpoint.

#### P0.4 — Backup APIs expose filesystem operations to the API caller

**Evidence:** [backups.py](../backend/app/api/v1/backups.py:72) combines a caller-controlled filename with the backup directory without rejecting path separators or resolving/checking containment. [backup/manager.py](../backend/app/services/backup/manager.py:60) deletes an existing output file before writing. Restore preview accepts an arbitrary local path at [backups.py](../backend/app/api/v1/backups.py:101).

**Impact:** A caller with API access may cause files outside the backup folder to be overwritten/deleted or inspect metadata from arbitrary local SQLite files. The token issue above makes this more reachable.

**Fix:** Generate filenames server-side, allow only a strict basename, resolve the destination and assert it remains under the configured backup directory. Use atomic create with no-overwrite semantics. Restore preview should accept only a registered/imported backup under an approved directory and enforce file size/time limits. Require principal authorization and explicit confirmation for destructive operations.

### P1 — Core capability and data correctness blockers

#### P1.1 — The visible assistant is a scripted demo, not the backend assistant

**Evidence:** [AssistantDrawer.tsx](../apps/desktop/src/components/layout/AssistantDrawer.tsx:34) does not call `secureFetch`; lines 47–67 return a fixed deadline and canned result after a timeout. The component is also not imported or rendered by [App.tsx](../apps/desktop/src/App.tsx:1), whose UI flow therefore cannot reach it.

**Impact:** Users cannot query their email through the visible assistant, and a displayed deadline is invented while presented as evidence-backed.

**Fix:** Remove scripted answers. Wire the assistant UI to a typed API client and the backend query endpoint. Build context from the current selection and selected account, show loading/error/uncertainty states, and display only server-validated source references. Add UI-to-API integration coverage.

#### P1.2 — Assistant identity is fabricated and model telemetry violates a foreign key

**Evidence:** [assistant.py](../backend/app/api/v1/assistant.py:61) passes `uuid.uuid4()` as `user_id`; [compose.py](../backend/app/services/gmail/outbound.py:111) does the same for draft model runs. [ModelRouter](../backend/app/services/ai/model_router.py:61) inserts a `ModelRun`, whose `user_id` references `app_users` in [ai.py](../backend/app/models/ai.py:76).

**Impact:** A normal inference can fail when the model-run insert commits because the generated user does not exist. The assistant then catches the error and fabricates a fallback answer; draft generation can fail outright. Telemetry is also unusable for account/user audit.

**Fix:** Pass the authenticated principal’s persisted user ID through the full request path. Never invent identity UUIDs. Separate inference from telemetry persistence so telemetry failure cannot silently replace a valid model response; report persistence failure through observability without changing the answer.

#### P1.3 — “Hybrid RAG” is not implemented; retrieval is weak lexical filtering

**Evidence:** [hybrid_search.py](../backend/app/services/retrieval/hybrid_search.py:43) only filters account IDs, then uses `ILIKE %term%` across text columns at lines 59–75. It never reads `EmailEmbedding`, calculates a vector distance, or performs PostgreSQL full-text search. Every result gets score `1.0`, and results are ordered by newest date rather than relevance. Assistant context fields `mode`, `date_from`, and `date_to` are not used by [assistant.py](../backend/app/api/v1/assistant.py:16).

**Impact:** Semantic queries and requested date/context scopes do not work. Common words can return unrelated recent messages, and a five-result limit can omit the relevant evidence. The UI/docs overstate retrieval quality.

**Fix:** Implement account authorization first, then explicit filters, Postgres FTS, vector storage using pgvector, model/dimension/version validation, a documented score fusion/reranker, and deterministic lexical fallback. Enforce date/context mode, selected IDs, and bounded token budgets. Return only retrieved IDs and validate citations against them.

#### P1.4 — Evidence construction and answer validation do not provide grounding guarantees

**Evidence:** [engine.py](../backend/app/services/assistant/engine.py:22) interpolates email subject/date/sender/body into XML without escaping. It truncates every result to the first 200 body characters in [hybrid_search.py](../backend/app/services/retrieval/hybrid_search.py:81), not the matched passage. The answer path marks `uncertainty_flag=False` unconditionally at [engine.py](../backend/app/services/assistant/engine.py:116), does not validate citations, and returns a canned fallback after any model error at lines 90–104.

**Impact:** Email text can break evidence boundaries; the retrieved excerpt may not support the generated claim; failures are disguised as answers with low uncertainty. The system prompt alone cannot prove prompt-injection resistance.

**Fix:** Treat all retrieved content as hostile text; escape or serialize evidence as structured data with stable IDs. Retrieve relevant bounded passages. Add output schema, citation membership, and evidence-support checks; set uncertainty based on retrieval/validation outcomes. On provider or validation failure, return a clear error or bounded abstention, never a confident canned answer.

#### P1.5 — Full email content is not displayed

**Evidence:** [App.tsx](../apps/desktop/src/App.tsx:63) fetches only `/emails?limit=100`, whose response is list metadata. The message detail route is not called. [ReadingPane.tsx](../apps/desktop/src/components/layout/ReadingPane.tsx:40) displays the snippet, or constructs a sample-looking body from the snippet.

**Impact:** Users see a preview rather than the actual message body and cannot reliably review evidence or use the reader for normal mail work.

**Fix:** Fetch full email/thread details when selected, scope each request to the selected account, render sanitized body HTML or plain text, expose recipients/attachments, and distinguish loading/empty/error states.

#### P1.6 — Mailbox controls update React state only

**Evidence:** [App.tsx](../apps/desktop/src/App.tsx:247)–271 toggles star/read state and removes archived/deleted messages only in local state. Batch handlers around lines 391–402 also mutate local arrays. No corresponding Gmail mutation API calls are present in the frontend/API surface.

**Impact:** Changes disappear on refresh and do not reach Gmail. The UI suggests success for actions that never occurred.

**Fix:** Mark unsupported actions disabled/clearly unavailable until the backend implementation exists. Implement each action as a confirmed, account-scoped operation with Gmail API scopes, idempotency, audit records, and correct optimistic rollback/error handling.

#### P1.7 — Send path is misconfigured and bypasses the approval workflow

**Evidence:** [compose.py](../backend/app/api/v1/compose.py:114) constructs Google credentials with literal `YOUR_CLIENT_ID` and `YOUR_CLIENT_SECRET`; it calls Gmail synchronously at lines 121–129. It checks only `confirmed=true`, while [tasks.py](../backend/app/api/v1/tasks.py:214)–307 has a separate approval lifecycle. The OAuth scopes include send access in [sync_service.py](../backend/app/services/gmail/sync_service.py:34).

**Impact:** Live sending is expected to fail with placeholder credentials; a boolean request field is not a cryptographic approval bound to the exact recipient/content. OAuth consent asks for send access during the initial connect flow.

**Fix:** Keep sending disabled until the full approval UX is wired. Use the configured OAuth client and the token’s actual granted scopes. Bind one-time approval to account, recipients, subject/body hash, expiry, and exact preview, then reauthorize immediately before send and audit success/failure. Request send scope only when the user enables compose/send.

#### P1.8 — OAuth encryption key is unstable or falls back to a hard-coded seed

**Evidence:** [auth.py](../backend/app/services/gmail/auth.py:16) derives the token-encryption key from `LOCAL_API_SESSION_SECRET` or a fixed fallback. [config.py](../backend/app/core/config.py:27) creates a random session secret when not configured.

**Impact:** With the default random session secret, tokens encrypted during one process run cannot be decrypted after restart. If the fallback is used, stored tokens are protected by a source-known key. Rotating the API session secret also breaks token decryption.

**Fix:** Use Windows DPAPI/Credential Manager or a separately generated, persistently protected encryption key with versioned rotation. Fail startup or OAuth save if secure key storage is unavailable. Do not reuse the request-session secret or a source constant.

#### P1.9 — OAuth start endpoint can return a nonfunctional authorization URL

**Evidence:** [auth.py](../backend/app/services/gmail/auth.py:53) returns a URL containing `PLACEHOLDER_CLIENT_ID` when no config is present and hardcodes a callback path. There is no `/accounts/oauth/callback` route in the API route inventory. The UI’s other OAuth path uses `InstalledAppFlow` instead.

**Impact:** The exposed `/oauth/start` flow cannot complete and conflicts with the installed-app flow, leaving two inconsistent OAuth designs.

**Fix:** Keep one supported Installed App flow; remove the placeholder URL endpoint or implement its complete PKCE/state callback lifecycle. Validate OAuth state, use loopback redirect handling, and test cancellation, denial, token refresh, and revocation.

#### P1.10 — Sync imports on OAuth and only reads the latest 30 messages

**Evidence:** [sync_service.py](../backend/app/services/gmail/sync_service.py:142) immediately calls sync after OAuth. The fetch at lines 187–204 requests at most `max_results` (normally 30), makes no page-token loop, and does not use Gmail history IDs or `SyncCheckpoint`. The manual sync route in [accounts.py](../backend/app/api/v1/accounts.py:343) runs the sync inline.

**Impact:** This violates the documented “connect does not import” policy; most mailbox history is never imported, and subsequent updates/deletions/label changes are not tracked. Large API calls block request handling.

**Fix:** Separate connect from import. Make import/sync explicit jobs with paging, Gmail history checkpoints, retry/backoff, cancellation, resumable progress, and exactly-once/idempotent upserts. Keep the event loop responsive and show per-account job state.

#### P1.11 — Job endpoints create records without a production worker lifecycle

**Evidence:** Historical import only creates a job in [accounts.py](../backend/app/api/v1/accounts.py:279)–317; no endpoint dispatches that job to `execute_manual_import_job`. The sync route performs work synchronously. [ingestion.py](../backend/app/services/sync/ingestion.py:116) implements an import function over an already-provided in-memory list but no Gmail fetch/job consumer. UI job drawer accepts callbacks, while its usage/API wiring is absent from [App.tsx](../apps/desktop/src/App.tsx:1).

**Impact:** Imports can remain queued forever; jobs are not a dependable source of progress, cancellation, retries, or recovery.

**Fix:** Add a single-process durable worker/queue appropriate to the desktop app. Define lease/claim semantics, transitions, crash recovery, cancellation, and explicit resume. Wire the UI to real job list/detail/cancel/resume endpoints. Never auto-resume on startup, per the product policy.

#### P1.12 — Direct account registration marks unverified Gmail as active

**Evidence:** [accounts.py](../backend/app/api/v1/accounts.py:120) creates or activates a GmailAccount from an arbitrary email string and assigns read/send scopes at lines 151–159 without OAuth. The UI reports “connected successfully.”

**Impact:** UI state and authorization metadata claim a connected account even though Google ownership and tokens are absent; this also widens displayed scopes beyond consent.

**Fix:** Remove this registration path or rename it as an unverified local profile with no granted scopes. An account becomes active only after successful OAuth identity verification and the actual granted scopes are stored.

#### P1.13 — Cloud privacy state is coupled to API-key entry and status claims do not match routing

**Evidence:** [brain.py](../backend/app/api/v1/brain.py:269)–284 changes `ai_privacy_mode` to `cloud_allowed` as soon as a Gemini key is set. The status payload hardcodes `gemini-2.5-flash` as active at lines 231–239, while [assistant.py](../backend/app/api/v1/assistant.py:68) always requests the configured Ollama model. The adapter call in [gemini_adapter.py](../backend/app/services/ai/gemini_adapter.py:56) uses a synchronous SDK method inside an async function.

**Impact:** Key configuration silently changes privacy policy, status is misleading, cloud model routing is not consistently reachable, and cloud calls can block the event loop.

**Fix:** Treat key storage and cloud opt-in as separate explicit settings with clear disclosure. Make model assignment/capabilities authoritative and have status reflect the actual selected provider. Use the async SDK or offload blocking calls, with timeouts and bounded retries. Test local-only behavior across every adapter path.

#### P1.14 — Account/email/task query boundaries are inconsistent

**Evidence:** `list_emails` chooses the first active account globally when no account is supplied at [emails.py](../backend/app/api/v1/emails.py:52), while thread/detail require a caller-provided account UUID. Task list is unfiltered when no account is supplied at [tasks.py](../backend/app/api/v1/tasks.py:76). The assistant accepts caller-supplied account/email/thread UUIDs but does not verify ownership.

**Impact:** Results can depend on insertion order and expose or mix data across accounts; IDs are treated as authorization.

**Fix:** Require a selected authorized account or an explicitly authorized multi-account scope. Validate that selected email/thread IDs belong to the same authorized account before retrieval. Centralize scoping in repositories and cover all read/write routes with cross-account tests.

#### P1.15 — Existing email re-ingestion does not refresh message content or metadata

**Evidence:** [ingestion.py](../backend/app/services/sync/ingestion.py:69) updates only labels and content hash for an existing message, then returns. It does not update body, subject, recipients, attachments, unread/starred state, or thread membership.

**Impact:** Re-sync can leave stale message content and state indefinitely.

**Fix:** Implement a transaction-safe upsert keyed by account/message ID that refreshes provider-owned fields and replaces dependent recipients/attachment metadata safely. Use Gmail history deltas and test updates/deletions/label changes.

### P2 — Production operations and experience gaps

#### P2.1 — Product shell and release configuration disagree

**Evidence:** README declares Tauri 2, but [tauri.conf.json](../src-tauri/tauri.conf.json:13) uses the old allowlist configuration. There is no Rust `Cargo.toml` in `src-tauri`. The checked-in launcher [desktop_launcher.py](../desktop_launcher.py:8) requires a project-local `.venv` and a hard-coded Edge installation path, while [launch.bat](../launch.bat:8) hardcodes this workspace location. The Tauri config is not used by these launchers.

**Impact:** The documented shell is not the shell being launched, and a clean user machine cannot rely on workspace paths, a pre-existing venv, or one Edge install path.

**Fix:** Choose and implement one supported desktop architecture. For Tauri 2, add the complete Rust project/capability model and launch the packaged Python sidecar from Tauri. Create a signed installer that owns app data/config paths, process lifecycle, prerequisites, upgrades, and uninstall behavior. Verify on a clean Windows VM.

#### P2.2 — Packaging/dependency setup is not reproducible

**Evidence:** [requirements.txt](../requirements.txt:1) uses broad version ranges; there is no Python lock file. [pyproject.toml](../pyproject.toml:5) declares no runtime dependencies. The sidecar spec packages only a PyInstaller build from the developer environment.

**Impact:** Clean builds can resolve different dependency versions or omit required dependencies when installed through the project metadata. A local build directory is not release evidence.

**Fix:** Choose one dependency source of truth, generate and commit a tested lock, declare runtime dependencies consistently, add repeatable clean builds and artifact hashes, scan both Python and npm dependencies, and keep generated artifacts out of release/source review.

#### P2.3 — Frontend pagination and loading/error handling are misleading

**Evidence:** [App.tsx](../apps/desktop/src/App.tsx:63) always fetches at most 100 rows and performs filtering client-side. Toolbar pagination buttons have no handlers in [Toolbar.tsx](../apps/desktop/src/components/layout/Toolbar.tsx:142). Network/load errors are swallowed at [App.tsx](../apps/desktop/src/App.tsx:127), leaving empty/stale-looking views.

**Impact:** Large mailboxes are incomplete; pagination appears interactive but does not navigate; backend failures look like an empty inbox.

**Fix:** Implement server pagination and server-scoped search; wire pagination controls. Provide explicit disconnected/loading/empty/error states and retry actions. Clear selection safely when account/results change.

#### P2.4 — Logging and errors can expose provider/internal details

**Evidence:** [model_router.py](../backend/app/services/ai/model_router.py:77) logs `str(e)`; [sync_service.py](../backend/app/services/gmail/sync_service.py:201) logs provider exception text and message IDs. [compose.py](../backend/app/api/v1/compose.py:130) places raw exception text into an API error.

**Impact:** Provider errors can contain sensitive request context or operational details; error behavior is inconsistent with the documented redaction standard.

**Fix:** Map provider failures to stable safe error codes, retain sanitized diagnostic details server-side, redact tokens/addresses/content, and include a request correlation ID. Review every error/logging path for prompt and message leakage.

#### P2.5 — No repository/release evidence is available in this workspace

**Evidence:** This workspace has no Git metadata, no CI workflow, and no root-level ignore/lock/release manifest visible in the maintained tree. The docs themselves describe release gates in [testing-and-quality-gates](../docs/13-testing-and-quality-gates.md:1), but no release report is present.

**Impact:** Source provenance, reviewed diff, reproducible build, and release quality status cannot be established from this checkout.

**Fix:** Establish version control with a real `.gitignore` for secrets, virtual environments, node modules, caches, and generated binaries. Add CI for lint/type/security/migration/unit/integration checks, plus a documented Windows packaging and restore validation report. Keep OAuth client files and `.env` outside source control and rotate credentials if any were previously shared.

## Cross-cutting documentation mismatches

The target specification is notably stronger than the implementation:

- [README.md](../README.md:1) says Tauri 2, PostgreSQL, pgvector hybrid search, and explicit user-initiated import/sync.
- [docs/10-security-and-privacy.md](../docs/10-security-and-privacy.md:1) requires a protected per-launch handshake, scoped authorization, and secure credential storage.
- [docs/06-ai-architecture.md](../docs/06-ai-architecture.md:1) requires FTS + vector retrieval, citation validation, explicit indexing, and abstention on unsupported claims.
- [docs/13-testing-and-quality-gates.md](../docs/13-testing-and-quality-gates.md:1) requires security, cross-account, restore, packaging, accessibility, and performance verification.

These documents should remain acceptance criteria. The audit did not execute tests; test files exist, but their presence alone does not establish that these guarantees pass.

## Recommended repair strategy

### Phase 0 — Secure the local boundary

1. Stop using the current UI with real Gmail data until P0.1–P0.4 are fixed.
2. Replace the HTML sink and verify hostile-email test cases.
3. Replace the static token with a per-launch protected desktop/sidecar handshake.
4. Add a real principal and enforce account ownership on every API endpoint.
5. Constrain backup/restore operations to approved directories and prevent overwrite/path traversal.

**Exit criteria:** Security tests prove an injected email cannot execute, an unauthenticated/local unrelated caller cannot use privileged APIs, one account cannot access another, and backup inputs cannot escape their approved directory.

### Phase 1 — Make the core mail product truthful

1. Complete one OAuth flow, secure token storage, and disconnect/revocation.
2. Separate account connection from user-triggered import.
3. Build durable paginated sync/import jobs with Gmail history checkpoints.
4. Fetch and render full sanitized message/thread details.
5. Replace fake assistant/task flows and make every visible mail action either persist through Gmail or clearly unavailable.
6. Disable outbound send until exact-content approval and configured credentials are in place.

**Exit criteria:** Clean install → OAuth → explicit import → browsable full message → sync update → disconnect works without mock data or silent state loss.

### Phase 2 — Make RAG and AI evidence-grounded

1. Implement FTS and actual pgvector storage/retrieval, including scoped filters and reindex policy.
2. Pass authenticated user/account context through routing and telemetry.
3. Use structured, escaped evidence; retrieve relevant passages; validate source IDs and output schema.
4. Replace canned success fallbacks with explicit abstention/error behavior.
5. Separate API-key configuration from cloud consent and verify local-only calls never invoke cloud adapters.

**Exit criteria:** A retrieval evaluation set measures recall/ranking; citations always resolve to authorized returned evidence; prompt-injection cases cannot broaden tools or scope; local-only tests assert zero cloud calls.

### Phase 3 — Production operations and release

1. Align the architecture to a complete Tauri 2 app plus sidecar, or formally choose another supported shell.
2. Lock dependencies and make clean Windows builds reproducible.
3. Add migration/restore, packaging, accessibility, security, and performance gates.
4. Add redacted structured logs, health/readiness checks, user-facing errors, and safe upgrade/uninstall/data-retention flows.
5. Run the documented release checklist on a clean Windows VM and publish a release report with exact results.

**Exit criteria:** Clean VM install/update/uninstall, DB migration/restore, OAuth, explicit sync, and critical E2E/security flows pass; no unresolved P0/P1 issues remain.

## Review limits

This is a broad review of the maintained tree, not a proof that every possible defect has been found. Runtime-only issues, dependency CVEs, live OAuth/Gmail behavior, database migration compatibility, and clean-machine packaging behavior still require the Phase 3 checks.

## Verification update — 2026-10-24

The follow-up verification request authorized running the existing tests and building available artifacts. Results:

- **Backend:** `.venv\\Scripts\\python.exe -m pytest backend/tests -q` — 42 passed, 1 Python 3.11 support warning.
- **Frontend build:** `npm.cmd run build` from `apps/desktop` — TypeScript build and Vite production bundle passed. Output: `apps/desktop/dist`.
- **Frontend tests:** `node.exe .\\node_modules\\vitest\\vitest.mjs run --reporter=dot` from `apps/desktop` — 1 test file, 2 tests passed. The npm test shim itself failed in this sandbox while resolving `C:\\Users\\INFOFIX_COMPUTERS`; direct Node invocation completed the suite successfully.
- **Backend lint:** `ruff check backend` — failed with 17 findings (import ordering, unused imports, long lines, and datetime style).
- **Frontend lint:** ESLint 9 cannot run because the frontend has no `eslint.config.js`/ESM/CJS configuration. The npm shim also hits the same sandbox profile-path error; direct ESLint invocation confirmed the missing config.
- **Initial sidecar build:** PyInstaller completed, but packaged launch failed because the spec omitted the dynamically loaded ASGI module. I updated [backend_sidecar.spec](../backend_sidecar.spec:34) to include `backend.app.main`, `brain`, and `compose` as hidden imports.
- **Corrected sidecar build:** PyInstaller completed to `build/audit_dist_fixed`. Packaged process smoke test returned `/api/v1/health` with `{"status":"ok","app_env":"test"}`; it was run on an alternate loopback port and shut down afterward.
- **Full desktop installer:** Not buildable from this checkout. `src-tauri` contains only `tauri.conf.json`; it has no `Cargo.toml`, and Rust/Tauri build tools are unavailable. The frontend and sidecar artifacts are not a signed or installable desktop product.

The sidecar spec change fixes packaging imports only. It does not resolve the P0/P1 security, behavior, privacy, sync, RAG, or release gaps listed above. No live Gmail account or configured production database was accessed.

## Read-only implementation update — 2026-10-24

The user selected a read-only first release. The following changes have since been implemented and verified:

- Email snippets and fetched message bodies render as literal text; the React HTML injection path and regex sanitizer are gone.
- Email selection fetches the message detail endpoint and uses its stored plaintext body rather than constructing fake markup from the snippet.
- The static API token and local-storage token fallback were removed. The backend now creates a per-process session token and emits it in a no-store HTML meta tag. This is an interim improvement only: JavaScript can read the token, so a Rust/Tauri-owned IPC boundary is still required before production.
- Every Gmail authorization path in the application requests only `gmail.readonly`; the send and compose scopes and outbound sender service were removed. The send API now returns 403 for both confirmed and unconfirmed requests.
- Direct account registration is rejected; the UI directs account connection through Google OAuth. OAuth setup now returns a clear policy error instead of a placeholder client ID URL when credentials are missing.
- Local-only star/archive/delete/read/snooze controls and fake pagination were removed from the email UI. Star state remains display-only.
- Backup export rejects unsafe names and collisions without deleting existing files. Restore preflight only accepts regular files under the configured backup directory and rejects files larger than 1 GiB.
- OAuth token encryption no longer derives from the per-launch API session token or a hard-coded fallback. It uses a configured key or a stable OS credential-store key and fails closed if secure storage is unavailable.
- The Gemini SDK import is lazy so the API can start when the optional cloud adapter is unused; `google-genai` is now included in the Python requirements for deployments that use that adapter.

Latest verification after these changes:

- **Backend:** 48 tests passed (`python -m pytest backend/tests -q`).
- **Frontend:** production TypeScript/Vite build passed (`npm.cmd run build`); Vitest passed (1 file, 2 tests) using `node_modules/.bin/vitest.cmd run`.
- **Python syntax:** `python -m compileall -q backend/app backend/tests` passed.
- **Scope/action scan:** no `gmail.send`, `gmail.compose`, fake sent IDs, placeholder OAuth client credentials, or local-only mail mutation controls remain in maintained backend/frontend source.

This does not make the application production-ready. The major unresolved release blockers remain: an authenticated local principal and account ownership checks across every route; a protected Tauri/Rust-to-sidecar session instead of a JavaScript-readable token; complete Tauri lifecycle/installer; validation of the real Windows credential-store backend in a clean packaged build; backup authorization/restore lifecycle; real hybrid RAG retrieval and citation validation; durable paginated sync jobs; migration/deployment/clean-machine validation; and lint/security/release gates. Backup export failure cleanup still needs a recovery review.

## Follow-up implementation update — 2026-10-24

- Gmail OAuth now saves the authorization and returns `import_required`; it no longer performs the first bounded sync.
- The assistant drawer is mounted and sends queries to the backend. The previous hard-coded simulated deadline and canned success message were removed.
- The assistant API rejects missing/inactive account IDs and mixed account owners, and passes a persisted owner ID into model telemetry rather than generating an invalid UUID.
- Evidence is serialized as JSON so email text cannot break XML delimiters. Model-provider failure returns an explicit 503 instead of a fabricated answer. Answers remain marked uncertain because citation membership and entailment validation are not implemented.
- Verification after these changes: frontend production build passed; backend tests passed (48 passed). This does not exercise live Ollama, Gmail OAuth, PostgreSQL/pgvector, packaged Windows credential storage, Tauri IPC, or installer behavior.

## Desktop shell implementation update — 2026-10-24

- Added a Tauri 2 Rust application project, capability file, NSIS configuration, and a restricted Rust API bridge. React now invokes that bridge; the session token is no longer placed in HTML or sent by JavaScript.
- The Rust shell starts the bundled Python sidecar on an ephemeral loopback port and sends the generated session secret over the child process stdin pipe. The Python entry point validates that handshake before starting FastAPI.
- Switched the PyInstaller sidecar spec to a single executable and added a build script that places the target-suffixed binary where Tauri expects it.
- Verification: TypeScript/Vite production build passed; backend tests passed (48 passed); the packaged sidecar smoke check verified startup handshake, liveness, rejection without the session header, and success with it.
- Native Tauri compilation and installer generation remain unverified because this workspace cannot reach crates.io. The installed npm CLI also resolves to Tauri CLI 2.0.0, while current Tauri 2 releases are newer. Rust compiler and Windows build tools are installed on the user's machine; dependency resolution/build still needs to run in a network-enabled shell.
- Release blockers remain: full local-owner/account authorization across all routes, production app-data/database configuration, durable paginated sync/import, hybrid RAG and citation validation, credential-store and backup recovery tests, native Tauri/NSIS build, signing, and clean-machine install validation.

