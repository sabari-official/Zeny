# Codebase Architecture Review and Production Plan

**Review date:** 2026-11-10  
**Scope:** Maintained source and configuration in `backend/`, `apps/desktop/src/`, `src-tauri/src/`, migrations, dependency manifests, and current architecture/readiness documentation. Generated build outputs, `node_modules`, Python environments, and Rust `target` artifacts were excluded.  
**Method:** Static code review, local backend tests, Ruff checks on changed backend files, and Rust sidecar unit tests. No database migrations were applied; no Supabase or Gmail service was contacted. This report distinguishes code-level verification from unverified deployment behavior.

## Executive assessment

This repository is a local-first Windows desktop Gmail assistant under active development. The implemented stack is React + TypeScript + Vite inside Tauri 2, a Rust desktop host that launches a Python/FastAPI sidecar, SQLAlchemy/Alembic over PostgreSQL, Gmail API read-only OAuth, Ollama local inference with a Gemini adapter, and an email/task/AI domain model. The documentation describes a broader product than the live implementation provides.

**Readiness: not production-ready.** The architecture has credible foundations (loopback sidecar, per-launch secret handshake, explicit import endpoint, token encryption abstraction, and local-only default), but high-impact gaps remain in identity/authorization, user-visible data correctness, retrieval, operational packaging, and claim/action semantics. Existing `PRODUCTION_READINESS_AUDIT.md` and `PRODUCTION_IMPLEMENTATION_PLAN.md` are useful historical inputs; this report is the current consolidated view.

**Database deployment decision update:** Supabase-hosted PostgreSQL is now the target instead of a locally installed PostgreSQL service. The backend remains the only database client and uses the existing SQLAlchemy/Alembic layer over TLS. This changes data residency: imported mail, tasks and embeddings are stored in the Supabase project. “Local-only AI” describes inference routing, not database location. Supabase RLS is defense in depth only; this codebase still needs its own stable local-profile authorization, and the current backend does not integrate Supabase Auth.

## 1. Repository map

- `apps/desktop/src/`: React application, layout components, local classification, API client, TypeScript types.
- `src-tauri/src/main.rs`: Rust host, selects ephemeral loopback port, launches `aura_backend`, provides a private stdin startup handshake, proxies allowlisted API routes, and terminates child on exit.
- `backend/app/main.py`: FastAPI app, lifecycle logging, loopback middleware, API routers, optional SPA static serving.
- `backend/app/api/v1/`: accounts/OAuth/import, mail read, assistant, compose, tasks/approvals, backups, model, system, health, brain/status endpoints.
- `backend/app/services/`: Gmail OAuth/sync/parser/outbound; Ollama/Gemini/model routing; assistant orchestration; lexical retrieval; backup; sync ingestion; task extraction/approvals.
- `backend/app/models/`, `db/`, `migrations/`: SQLAlchemy entities, async sessions/repositories, initial Alembic migration.
- `backend/tests/`: backend unit/API tests covering security, sync policy, assistant/RAG, jobs, backup, account scoping, compose, etc.; frontend has a small component test surface.
- `docs/`: product spec, subsystem design docs, readiness audit and implementation plan; `manual-setup/` documents developer/manual dependencies.
- Root launch/build scripts and PyInstaller spec support Windows development and packaging.

## 2. Runtime architecture and data flows

```mermaid
flowchart LR
  UI[React desktop UI] -->|typed invoke api_request| R[Rust Tauri host]
  R -->|loopback HTTP + private session header| F[FastAPI sidecar]
  F --> DB[(PostgreSQL]
  F --> G[Gmail API OAuth read-only]
  F --> O[Ollama local models]
  F -. optional policy gated .-> C[Gemini cloud adapter]
  F --> FS[App data / backups / logs]
```

At startup, Tauri chooses an available loopback port, generates a random secret, starts a named sidecar, and sends the port/secret through stdin. Rust polls `/api/v1/health`, then offers a single `api_request` command. The frontend API client invokes that command, which proxies only selected path prefixes and bounds response bytes. The backend imports routers and constructs an async DB engine from environment/settings. Its application lifespan configures logging; it intentionally does not start jobs.

Gmail OAuth requests `gmail.readonly`; account linking and mail import are separate operations. Sync fetches provider messages, parses MIME, and ingests database records. The frontend loads account and email list data; selecting a message should fetch detail, though the current reader path is not consistently wired to full detail. The assistant API takes context, retrieves rows through `HybridRetrievalService`, serializes evidence to JSON, calls `ModelRouter`, and returns answer plus source candidates. The router enforces `local_only` against known cloud capability and records model-run telemetry. Tasks and approvals are separate API/model flows; outbound send code exists but product policy/tests currently reject sending in this release.

## 3. Subsystem analysis

### Desktop frontend

React provides inbox navigation, row list, reader, task and assistant drawers, brain console, and account controls. State and data loading are primarily organized in `App.tsx`; API access funnels through `secureFetch`, which calls Rust IPC rather than exposing the token to JavaScript. Local classification is a frontend service, not an ML model. Several visible interaction paths must be checked against the backend before representing success: some list actions mutate local state only, pagination is bounded/static, and assistant UI/component reachability has changed over time. Audit current `App.tsx` wiring before considering those features complete. `SafeHtmlViewer` is a trust boundary: any HTML rendering must use parser-backed sanitization and strict isolation; snippets/subjects must remain escaped text.

### Rust shell and API security boundary

The Rust host improves the former shared-token design: it holds the random secret and owns the child process, port and allowlisted proxy. Strengths include exact loopback bind, API prefix checks, method allowlist, response-size limit and process cleanup. Review risks include health readiness currently not visibly authenticated, path validation by string-prefix logic requiring careful route-boundary tests, request bodies without a corresponding size bound, and the proxy acting as a broad API capability for any frontend code able to invoke it. Tauri command authorization/capabilities and production resource paths need a clean-machine audit.

### Backend/API and identity

FastAPI routers define contracts and delegate to services/repositories. SQLAlchemy async sessions and Alembic provide persistence. The desktop shell now persists a random local profile UUID and passes it to the sidecar over its private startup pipe. Account, email, task, approval, compose-context, backup-export, dashboard count/job/audit, and retention paths now apply profile ownership checks. Schema changes are represented by Alembic migrations but have not been applied to any database. Legacy Gmail accounts remain unassigned and excluded until relinked through OAuth; legacy audit rows remain unassigned and excluded from profile views. This is a local ownership boundary, not remote user authentication or protection from a modified desktop client; Supabase Auth/RLS remains a defense-in-depth requirement if the shared database must resist a compromised client.

### Gmail integration

OAuth and ingestion are real code paths. The requested scope is read-only, an appropriate personal-app starting point. Import is explicit and jobs are not resumed at startup. A robust production sync still needs bounded pagination, durable cursors/history IDs, rate-limit/backoff, cancellation/resume policy, duplicate/update semantics, MIME/attachment limits, safe HTML handling, token refresh/revocation recovery, and visible sync outcomes. Sending and mailbox mutations should remain unavailable until scopes, exact confirmation, idempotency and audit are implemented end-to-end.

### Model selection and privacy

`ModelRouter` selects local Ollama versus a cloud adapter based on a capability registry and configured privacy mode. `local_only` is the default and blocks recognized cloud models. Local inference defaults include `llama3.2:3b` and `nomic-embed-text`; capabilities/status views also mention other model choices. Model names and claimed embedding dimensions/context sizes should come from actual capability metadata, not hard-coded UI status. `cloud_allowed` is a backend setting, while request payload also has a privacy field; a client request must never independently grant cloud permission. Cloud credentials currently appear sourced from environment/settings and need an explicit persisted consent/secret lifecycle. Model telemetry should not commit in the same success path in a way that converts telemetry failure into an inference failure.

### RAG and assistant

The service name/docstring claim hybrid lexical/vector retrieval, but current search is account-ID-filtered `ILIKE` over subject/body/sender, newest-first, with all scores `1.0`; it does not use `EmailEmbedding`, PostgreSQL FTS or pgvector. Date bounds/context mode are not applied in visible retrieval. Excerpts are the first 200 body characters instead of matched passages. The engine uses JSON evidence serialization, which is safer than delimiter interpolation, and abstains when there are no matches; however, citations are returned as the candidate result set rather than validated model citations, and nonempty but weak evidence can still yield unsupported claims. Implement FTS/vector fusion, query/date/thread scopes, passage extraction, token budgeting, citation membership validation and evaluation before describing this as production RAG.

### Agent and orchestration

There is no general autonomous agent framework visible. The product is better characterized as deterministic service orchestration: assistant engine coordinates retrieval and one model call; model router applies provider policy; task extractor proposes items; approval service/state machine manages user-confirmed actions; job models/routes represent manual processing. This is a positive fit for email safety. Do not grant the model authority over Gmail operations. Keep email content untrusted, produce typed proposals, and require exact user confirmation for any external mutation. Durable worker execution, cancellation, restart recovery and job observability need verification against the desired behavior.

### Data, deployment and operations

The schema includes users, Gmail accounts, OAuth credentials, email/thread/recipient/attachment records, model runs/embeddings/conversations, tasks/jobs/audit. PostgreSQL is the target; tests may use SQLite, which cannot validate pgvector/FTS behavior. Requirements have bounded ranges rather than a fully reproducible Python lock. Release packaging includes PyInstaller/Tauri artifacts and scripts, but successful artifacts in the workspace do not prove a clean install, sidecar resource resolution, app-data configuration, migration lifecycle, signing or recovery. Production config currently has development-oriented defaults and must fail safely when required resources are missing.

## 4. Priority findings

### P0: resolve before personal mailbox use

1. **Profile ownership is implemented in code but not deployed or fully release-verified.** Tauri persists a stable local profile UUID; account, email, task, approval, job, audit, compose, backup and status paths now apply ownership checks and have migrations. Apply and test migrations in disposable PostgreSQL, reconcile legacy data safely, and finish service/UI/RLS authorization review before connecting production Supabase.
2. **Email rendering remains a high-risk trust boundary.** Verify all snippets are text and all HTML passes maintained parser sanitizer plus restrictive sandbox; remove unsafe sinks or constrain them with a minimal allowlist and remote-content blocking.
3. **Unsafe or misleading actions.** Ensure UI cannot report local-only star/archive/delete as persisted success. Keep sending and Gmail mutations disabled until server-side exact confirmation, idempotency, scopes and audit are complete.
4. **Backup filesystem boundaries.** Restrict paths to server-registered files under app data, use server-generated names and atomic no-overwrite writes, and gate restore/delete operations.

### P1: core product correctness

5. Implement true retrieval: PostgreSQL FTS + pgvector, appropriate embedding generation/version/dimension, hybrid ranking, filters and bounded excerpts.
6. Validate answer citations against retrieved evidence, make abstention/uncertainty honest, and add a repeatable RAG evaluation corpus including prompt injection and conflicting evidence.
7. Fetch and render actual message/thread details; support real pagination and explicit selected-account scope.
8. Stabilize OAuth/token recovery and sync as durable, bounded, cancellable, idempotent jobs with progress and provider quota handling.
9. Pass stable principal IDs into model telemetry and isolate telemetry persistence failure from user-visible inference result.
10. Make app-data paths, database lifecycle, migrations, sidecar/resource packaging and clean Windows upgrades/recovery deterministic.

### P2: release hardening

11. Lock/pin dependency inputs and produce CI artifacts with exact versions, SBOM, checksums and code signing.
12. Add structured redacted logs, diagnostics and performance targets; ensure telemetry/status does not leak account data or credentials.
13. Expand frontend-to-backend and clean-install verification. Existing tests are useful but are not evidence of native packaged end-to-end behavior.

## 5. Recommended production target

For personal use, target a **single Windows user profile, single-owner local app, Gmail read-only v1**, with manual import, local-only inference, local PostgreSQL owned/documented by the installer, and no autonomous Gmail actions. Keep assistant responses evidence-linked and allow explicit user-confirmed export/copy. Add cloud inference only after separate opt-in and clear per-query disclosure. Defer send/archive/delete until the read-only app has reliable account isolation, persistence, backups and end-to-end tests.

This scope reduces the most serious failure modes while retaining the core value: a dependable local Gmail reader plus grounded assistant.

## 6. Security, privacy and safety issues with fixes

This section turns the risks above into implementation work. Severity is based on plausible impact to a personal mailbox or local computer. “Observed” means the issue is visible in source; “verify” means static review found a trust boundary that needs end-to-end confirmation.

### Critical security and privacy issues

| Issue | Why it matters here | Required fix |
|---|---|---|
| Missing profile ownership enforcement (observed) | The sidecar token proves a request came through the app process, but does not establish which local owner may access account, mail, jobs, tasks, audits or backups. Caller-supplied UUIDs are identifiers, not authorization. | Create a stable per-Windows-user profile principal. Authenticate it at sidecar startup, derive it server-side for every route, and scope repository queries and foreign keys by owner. Reject cross-owner IDs consistently. |
| Untrusted email HTML and remote content (verify/fix) | Email bodies, quoted replies, sender fields, attachments and snippets are attacker-controlled. Unsafe HTML can execute in the desktop origin or load tracking resources. | Render metadata as escaped text. Sanitize full HTML with a maintained parser and strict tag/attribute/URL allowlist, render in isolated sandbox with scripts/forms/frames disabled, block remote resources by default, and use CSP as defense in depth. Avoid regex-only sanitization and unchecked HTML sinks. |
| Local API confused-deputy/proxy risk (observed boundary) | Any frontend code able to call the generic Rust `api_request` command can ask the privileged sidecar to perform allowlisted API operations. The Rust-held secret alone does not authorize the user or the command. | Replace generic proxy capability with typed, narrow Tauri commands; validate methods, route parameters, body schemas and size limits in Rust and backend. Authenticate exact app origin/session, protect health/readiness endpoints, and test path normalization/encoding bypasses. |
| Backup path and restore abuse (observed in prior audit; re-check current code) | Caller-controlled paths or filenames can expose arbitrary local files, overwrite data or cause destructive restores. | Accept only registered backup IDs, resolve and verify containment under app-data backup root, generate names server-side, use atomic no-overwrite creation, bound file sizes, authenticate owner, and require a separate explicit restore confirmation with pre-restore backup. |
| OAuth/token compromise or loss (partially addressed) | Gmail refresh tokens grant mailbox access; a lost key can strand the user, while weak storage or logs can expose mail. | Keep tokens encrypted with a Windows user-bound OS credential/key store; never derive token encryption from rotating API secrets. Redact credentials/codes, support refresh/revoke/disconnect, validate key recovery/rotation and fail closed when secure storage is unavailable. |

### AI, agent and action safety

| Issue | Why it matters here | Required fix |
|---|---|---|
| Prompt injection in email content | A malicious email can contain instructions to disclose other mail, override policy or induce an action. The model prompt cannot grant authority safely. | Treat all email-derived fields as hostile data. Keep model tools read-only; enforce authorization and privacy in deterministic code; never let email text trigger tools or expand scope. Use structured evidence boundaries and adversarial prompt-injection evaluations. |
| Unsupported AI claims and citations | Current retrieval is lexical/newest-first, excerpts are not match passages, and returned source candidates do not prove each claim. | Implement scoped FTS + vector retrieval, matched passages, stable evidence IDs, schema-validated output and citation membership checks. Abstain on weak/conflicting evidence and show the exact source message/passage for each supported claim. |
| Privacy mode can be misunderstood or misrepresented | Local-only is the default, but model/status UI and cloud adapter configuration can drift; a caller request must not authorize cloud use. | Make backend policy authoritative and fail closed. Cloud requires a separate persisted opt-in with clear data disclosure, selected provider/model and per-query indication. Ensure keys are stored in OS protection and are not surfaced in status/logs. |
| Accidental Gmail mutation or send | A model suggestion, stale UI state or caller boolean must never send/archive/delete mail unintentionally. | Keep Gmail scopes read-only for v1. Disable unsupported actions in UI and reject them server-side. For a later mutation release, require exact action/recipient/content preview, short-lived payload-bound confirmation, idempotency key, owner checks and audit; never auto-execute agent proposals. |
| False success and local-only state | A UI-only star/archive/delete change can look persisted despite not reaching Gmail or database. | Only update durable UI state after a successful backend operation; show pending/error/rollback. Keep unsupported operations unavailable and label AI outputs as suggestions, with explicit uncertainty. |

### Privacy and data lifecycle risks

- **Data minimization and retention:** Define exactly which headers, body text, attachments, embeddings, prompts, model telemetry and logs are stored. Add user-visible retention and deletion controls, account disconnect versus local-data deletion as separate actions, and verify cascading deletion.
- **Cloud data disclosure:** If enabled later, disclose what query/evidence is sent, to which provider, and under what retention configuration. Require opt-in before any email content leaves the device; no silent local-to-cloud fallback.
- **At-rest and backup protection:** Restrict database/app-data ACLs to the Windows user. Encrypt sensitive backups or clearly require a protected destination. Document that PostgreSQL native backup is full-fidelity and SQLite export is not. Test restore and key-loss recovery.
- **Telemetry and diagnostics:** Never log message bodies, prompts, recipients, OAuth tokens/codes, API keys or backup contents. Redact exception text from third-party libraries and let the user inspect a support bundle before export.
- **Third-party/OS exposure:** Document local PostgreSQL and Ollama network bindings, firewall exposure, update source and signed installer. Pin dependencies, scan releases and avoid bundling secrets or developer artifacts.

### Production security acceptance gates

Before personal mailbox use, require all of these:

1. Cross-account and cross-profile authorization tests cover every API route, including list, detail, assistant, task/job, audit, system status, backup and restore.
2. A malicious-email corpus (HTML/SVG/MathML, event attributes, unsafe URLs, tracking pixels, CSS, prompt injections and hostile attachments) causes no script execution, remote fetch, scope expansion or unauthorized action.
3. Local-only mode has network-level verification that no model request leaves the machine; cloud mode is impossible without explicit stored consent and displays the provider/data disclosure.
4. No Gmail mutation or send can occur from model output, UI-only state, stale confirmation or replayed request. Read-only OAuth scopes are verified in the granted token.
5. Backup traversal, overwrite, arbitrary restore path, oversized file, malformed file and interrupted restore cases fail safely; recovery from a valid backup succeeds.
6. Logs, database exports, support bundles and UI status contain no secrets or unnecessary mail content; retention and account deletion behavior are verified.
7. Release artifact is signed, dependency inputs are reproducible, and install/upgrade/uninstall/recovery are exercised under a non-admin Windows user.

## 7. Phased implementation plan and exit criteria

### Phase 0 — establish reproducible baseline

- Reconcile architecture docs with live behavior and mark implemented/partial/not implemented per feature.
- Remove credentials and generated binaries from release inputs; verify ignore rules and rotate any credential that was distributed.
- Define supported Windows version, PostgreSQL ownership/version/pgvector extension, app-data layout and recovery semantics.
- Pin Python/toolchain dependencies and add CI checks (backend, frontend build/typecheck, native shell compile, dependency scan).

**Exit:** clean checkout builds deterministically; no secret or developer path is needed for runtime.

### Phase 1 — trust, identity and data safety

- Create stable local profile at install/first run and authenticated profile-bound sidecar session.
- Enforce principal ownership at every endpoint/repository; test cross-account and cross-profile access.
- Secure backup path/import/restore and apply strict request size/time limits.
- Audit HTML rendering, API proxy capabilities, CSP and Tauri permissions; sanitize/block remote content.
- Remove frontend success states for unsupported mutations and enforce send-disabled policy in backend.
- Complete the security acceptance gates in section 6: malicious email rendering/prompt-injection cases, path traversal and restore safety, strict local-only network checks, redacted diagnostics, and account-data deletion verification.
- Write a short threat model covering desktop UI, Rust IPC, loopback API, PostgreSQL, OAuth credentials, Gmail content, local models and optional cloud provider; map every threat to a control and test.

**Exit:** threat-focused security review passes; every data/action route is owner scoped; UI has no false-success paths; security acceptance gates 1–6 pass.

### Phase 2 — reliable mail foundation

- Make selected account explicit; add robust list pagination, full message/thread detail and safe reader states.
- Harden OAuth refresh, disconnect/revoke, import pagination/cancel/retry, cursor persistence, idempotence and rate-limit handling.
- Add durable job state/progress and safe interrupted-job behavior without automatic restart unless the product explicitly chooses it.
- Define retention, attachment handling and backup/restore behavior; exercise clean recovery.

**Exit:** manual connect → import → browse/search → backup/restore succeeds on a clean supported machine with no data loss or silent mutation.

### Phase 3 — grounded AI and retrieval

- Add FTS indexes and pgvector migration; version embedding model/dimension and provide explicit manual indexing.
- Implement hybrid rank fusion and selected account/date/thread/email constraints; produce matched passages within token budgets.
- Validate structured model output/citation IDs, display citations linked to exact messages, and abstain on weak/conflicting evidence.
- Evaluate retrieval recall/ranking, citation correctness, abstention, prompt-injection resistance, latency and privacy policy.
- Keep provider choice explicit; expose actual model status and prevent UI claims from drifting from backend capability data.

**Exit:** documented eval thresholds pass on representative personal-mail cases; no unsupported answer is presented as confirmed.

### Phase 4 — release readiness

- Verify native Tauri sidecar lifecycle, migrations, PostgreSQL/pgvector prerequisite, upgrade/uninstall and app-data permissions in clean Windows VM.
- Add reproducible release pipeline, signed installer, checksums, SBOM, crash diagnostics and redacted support bundle.
- Set startup, import, query latency and resource targets; test offline Ollama/database failure and recovery.
- Produce release report listing versions, exact verification commands/results, known limitations and restore instructions.
- Verify signed artifact and supply-chain controls; review permissions, network bindings, data retention/deletion, secret redaction, local/cloud inference disclosure and update integrity.

**Exit:** all required product flows pass on a clean machine; signed artifact installs/upgrades/recovers; all security acceptance gates pass; no open P0/P1 findings.

### Phase 5 — optional controlled mutations

Only after phases 0–4: design least-privilege Gmail scopes per operation, show exact recipient/content/action preview, cryptographically bind confirmation to payload, enforce idempotency and audit, then test real Gmail mutations on a dedicated test account. Keep assistant-generated actions as proposals, never autonomous execution.

## 8. First engineering sequence

1. Establish current state and current tests/build status without modifying user data.
2. Implement stable owner identity and propagate it through all API, repository, audit and model-run paths.
3. Close HTML/backup/API capability/security gaps.
4. Make read-only mail workflows correct and durable.
5. Implement actual vector+FTS retrieval and evidence validation.
6. Complete packaging, operations and clean-machine release gates.

## 9. Complete application transformation roadmap

This roadmap combines defect remediation with the product features needed for a useful daily email application. Feature work is sequenced after the security and data foundations it depends on. “Production-ready” means the exit gates below are met for the supported Windows release; it does not mean every optional feature is enabled.

### Release target

**Production v1:** single Windows user profile; one or more Gmail accounts; read-only Gmail permissions; explicit manual import; dependable inbox/search/thread reading; local-only AI by default; evidence-linked summaries and question answering; task suggestions that never act on Gmail; protected backup, restore, disconnect and deletion; signed installer with tested upgrade and recovery.

**After v1:** user-reviewed drafts and Gmail mutations, cloud inference, advanced automation/rules, calendar integrations, and attachment content indexing. Each requires its own privacy and safety review.

### Requested feature backlog

After the foundations and gates below, add these user-facing capabilities in dependency order:

1. Threaded conversations, full message metadata, robust search/filtering, labels, keyboard shortcuts and multiple-account switching.
2. Privacy and data controls: remote-image blocking with deliberate per-message opt-in, local/cloud processing indicator, per-request cloud consent if enabled, retention/deletion controls, audit history, encrypted backup and restore preview.
3. Evidence-linked AI: thread summaries, natural-language search, unanswered-question detection, deadline/follow-up suggestions, and reply drafting for user review.
4. Productivity tools: VIP senders, snooze, waiting-for-reply reminders, local rules and calendar event suggestions.
5. Attachment metadata and safe download/preview, followed by optional content indexing only after file type/size/malware policy is defined.
6. Reliability/accessibility: offline access to imported mail, visible import recovery/diagnostics, keyboard and screen-reader support, adjustable text size and high-DPI behavior.
7. User-confirmed Gmail actions and external integrations only after the read-only release gates pass; show exact target/payload, require explicit confirmation, audit, and provide retry/rollback-safe feedback.

Do not implement a feature as a visual mock. Each item needs an API contract, persistence behavior, failure state, privacy impact, and acceptance tests before it is exposed in the UI.

### Workstream A — product behavior and UI correctness

- Establish a capability matrix mapping each visible button/menu to an implemented backend operation. Remove, disable, or label unavailable functions; never simulate persistence.
- Finish account switching and explicit account scope. Add inbox, sent/drafts only if supported by scope, unread/starred, labels, and search filters consistent with Gmail permissions.
- Fetch full selected message/thread details; show recipients, dates, labels, attachment metadata, safe body, and loading/error/empty states.
- Add real pagination/infinite loading, keyboard navigation, accessible focus behavior, adjustable text size, and narrow-window handling.
- Add autosaved local drafts only after defining encryption, retention, and whether drafts sync to Gmail. Defer Gmail draft sync until mutation authorization is complete.
- Add snooze, rules, VIP, follow-up reminders, and calendar suggestions only as local suggestions until their provider-side effects are explicitly implemented and confirmed.

**Gate:** every displayed control has an end-to-end contract and failure state; no fake pagination, sample message content, mock AI response, or local-only success indication remains.

### Workstream B — secure identity, storage and privacy

- Complete phase 1 from section 7, including owner scoping and a threat model.
- Define app-data layout and ACLs; ensure database, OAuth credentials, indexes, logs, temporary files, and backups stay in the Windows user profile.
- Define data inventory and retention for headers, bodies, attachments, embeddings, prompts, model telemetry, task suggestions, logs, and exports.
- Add account disconnect, revoke, local mailbox deletion, profile deletion, and backup deletion as separate understandable operations with previews and audit records.
- Protect secrets with OS facilities; document recovery/key loss. Encrypt portable backups or require a protected destination and state the limitations clearly.
- Make local-only inference observable and verifiable. Cloud mode requires explicit separate opt-in, provider/model disclosure, data categories sent, and per-request visibility.
- Add settings for remote-image loading, retention, backup location, and optional cloud use with privacy-preserving defaults.

**Gate:** no unapproved content leaves the device; deletion and retention behavior is demonstrated; secrets and mail content are absent from logs/diagnostics.

### Workstream C — Gmail and mail data reliability

- Stabilize OAuth consent, callback state validation, token refresh, expiry/revocation handling, reconnect, and least-privilege scopes.
- Build import as a durable, bounded job: explicit start, progress, pause/cancel policy, retries/backoff, pagination, history cursor, idempotent upsert, and clear partial-failure reporting.
- Parse MIME defensively with limits on message size, nesting, part count, decoding, attachment count and attachment size. Do not execute or auto-open attachments.
- Implement provider label/thread mapping and local search indexes. Preserve Gmail IDs/history IDs and handle updates/deletions without duplicate rows.
- Offer attachment metadata first; add download/view/index only with file type allowlists, size limits, safe storage, malware-handling policy, and user action.
- Add a robust local cache/offline mode for imported mail with explicit last-sync timestamps and stale-data indicators.

**Gate:** on a clean profile, connect → import → stop/restart → resume/retry → browse/search produces correct, duplicate-free local data and never mutates Gmail.

### Workstream D — search and AI assistant

- Implement deterministic lexical search first (PostgreSQL FTS, filters, date ranges, sender, labels), then embeddings and pgvector with versioned model/dimension metadata.
- Make indexing explicit and observable; batch it, persist progress, and support rebuild after model changes.
- Hybrid-rank candidates, extract matched passages, deduplicate threads, obey selected account/date/thread scope, and enforce context/token limits.
- Make assistant outputs typed: summary/answer, evidence references, uncertainty, model/provider, and failure state. Validate citations against retrieved messages and show a click-through source.
- Add thread summaries, “what needs a reply?”, deadline/follow-up extraction, and tone-controlled reply suggestions as non-sending features.
- Keep every task/action as a user-reviewed suggestion. No model-generated tool call can expand account scope, access unrelated mail, change Gmail, or enable cloud inference.
- Create a representative evaluation set with relevant/irrelevant queries, conflicting messages, no-answer cases, dates, multiple accounts, prompt injection, malformed model output, and provider failure.
- Report retrieval recall/ranking, citation validity, abstention, latency and privacy-mode compliance; reject release if agreed thresholds fail.

**Gate:** assistant claims link to supporting passages; unsupported questions abstain; scope and privacy tests pass; model failure is visible and never replaced by invented content.

### Workstream E — jobs, orchestration and user-approved actions

- Keep orchestration deterministic: explicit job types, state transitions, cancellation, bounded retries and idempotency. Do not add a general autonomous agent with Gmail authority.
- Persist job progress, safe checkpoints, errors and audit events; on restart mark interrupted jobs and require explicit resume where appropriate.
- Separate proposal generation from execution. For future actions, store a canonical payload, show exact preview, bind confirmation to a short-lived payload hash, and reject changed/replayed payloads.
- Add job center filters, progress, retry/cancel controls, and clear distinction between suggested, awaiting approval, executed, failed and cancelled.
- Add audit history that records actor/profile, operation, target IDs, result and timestamp without storing message bodies or secrets.

**Gate:** repeated requests/retries do not duplicate work or actions; restart/cancel/failure transitions are predictable; only explicit user confirmation can initiate a future Gmail mutation.

### Workstream F — backend/API and data architecture

- Establish one stable profile principal and pass it through API dependencies, service calls, repositories, model telemetry and audit.
- Add schema constraints/indexes and migrations for ownership, Gmail IDs/history cursors, full-text search, embedding versions, job idempotency, and retention metadata.
- Use explicit transaction boundaries; isolate telemetry failures from primary operations; add bounded DB connection/pool/timeouts and health/readiness distinction.
- Version API contracts, validate all request fields and payload sizes, use consistent error formats, and remove production debug/docs exposure unless intentionally protected.
- Keep filesystem work behind a dedicated service that accepts IDs, not arbitrary paths. Run migrations with backup/preflight and rollback/recovery guidance.
- Configure production settings from app-data paths; reject unsafe defaults and placeholder credentials on startup.

**Gate:** migrations work from both clean install and each supported prior version; API authorization, bounds, errors and transaction behavior have route-level coverage.

### Workstream G — release engineering and operations

- Pin Python dependencies and toolchains; use lockfiles and reproducible frontend/Rust builds. Exclude credentials, local data, generated executables and developer caches from source/release inputs.
- Build a clean Windows CI/release pipeline: typecheck/lint, backend tests, frontend tests, security tests, migration checks, Tauri compilation, packaged sidecar smoke test, dependency scan and SBOM.
- Verify app resources, sidecar startup/shutdown, ephemeral port, authenticated readiness, database availability, offline Ollama, and crash handling on a clean non-admin Windows VM.
- Sign installer and update artifacts; provide checksums, version metadata, release notes, rollback/repair, uninstall behavior, and backup-before-upgrade policy.
- Define performance targets for launch, inbox load, import throughput, search, assistant response, memory, and maximum supported mailbox size; measure on stated minimum hardware.
- Add redacted logs, crash reporting opt-in, diagnostic export preview, and operational instructions for backup, restore, migration failure and support.

**Gate:** clean install, first run, upgrade, interrupted upgrade recovery, backup/restore and uninstall pass on supported Windows; release artifact is signed and reproducible from recorded inputs.

### Delivery sequence and dependencies

| Order | Deliverable | Depends on | Completion evidence |
|---|---|---|---|
| 0 | Freeze v1 scope; capability matrix; threat model; supported platform and data ownership decisions | None | Reviewed product decisions and route/feature inventory |
| 1 | Stable profile identity, complete authorization, secure storage and safe HTML/API/backup boundaries | 0 | Security gates 1–6 in section 6 pass |
| 2 | Correct read-only UI, message details, search, pagination, account scope and accessible states | 1 | UI-to-API flows work with error/retry behavior; no fake actions |
| 3 | Durable OAuth/import/jobs, offline cache, retention, backup/restore and deletion | 1–2 | Recovery and data-integrity scenarios pass |
| 4 | FTS then vector retrieval, grounded assistant, task suggestions and evaluation suite | 1–3 | Agreed retrieval/citation/abstention/privacy thresholds pass |
| 5 | Installer, migration/upgrade path, signed release, diagnostics and clean-machine verification | 1–4 | Release gates pass and release report is complete |
| 6 | Optional cloud inference and/or Gmail mutations, each behind separate opt-in and review | 5 | Dedicated privacy/safety gates pass for each capability |

### Definition of production ready

Do not call the application production-ready until all statements below are true:

- Supported product scope and platform are documented, and every exposed feature works end to end.
- There are no open critical/high security findings; all account data is owner-scoped; email and attachments are treated as hostile input.
- Gmail remains read-only unless a later separately reviewed mutation feature is enabled; AI never acts autonomously.
- Local/cloud data movement is explicit, enforceable and visible; local-only behavior has network-level verification.
- Core mail workflows survive disconnects, restarts, provider limits, database errors and partial imports without silent data loss.
- Backups restore correctly, account/profile deletion is complete, and retention behavior matches the product disclosure.
- Assistant responses have validated sources and honest abstention; evaluation results are recorded for each release.
- The signed app installs, upgrades, repairs, restores and uninstalls on a clean supported Windows machine without developer tooling.
- Release verification records exact source revision, dependency versions, commands, outcomes, skips and known limitations.

## 10. Evidence and limits

This review is static. It did not execute the application or inspect live Gmail/PostgreSQL/Ollama services. The repository includes historical readiness notes and test files; their stated pass counts and dates are not revalidated here. Where code and product docs disagree, treat the behavior described above as unverified until exercised end-to-end. The report deliberately favors the personal, single-owner, read-only v1 defined in section 5.

## 11. Implementation progress

### 2026-11-09 — cloud inference consent guard

- Removed the Brain Console API-key entry flow that changed `ai_privacy_mode` to `cloud_allowed` merely because a provider key was entered.
- The backend now rejects the legacy `set_gemini_key` command and keeps local-only mode unchanged.
- The status response identifies the configured Ollama model as the active chat model and marks Gemini disabled under local-only policy.
- The UI now explains that cloud inference is unavailable until a separate consent and secure key-storage flow exists.

This is one narrow safety improvement, not completion of the production roadmap. Profile/account authorization, secure backup boundaries, HTML/mail behavior audit, durable sync, grounded retrieval, and clean-machine release work remain outstanding. No tests or builds were run for this increment.

### 2026-11-09 — Supabase PostgreSQL configuration

- `DATABASE_URL` is now required instead of silently defaulting to a placeholder local database.
- SQLAlchemy and Alembic require TLS for Supabase direct/pooler hostnames and default to `sslmode=require`; explicit TLS disabling is rejected.
- `.env.example` and manual setup guidance now describe backend-only credentials, development/production project separation, password URL encoding, TLS, migration caution, RLS limitations, and the fact that mailbox data is hosted remotely.
- No Supabase credentials were supplied, so no live connection, migration, or data transfer was run. The PostgreSQL connection path has not been dynamically validated.

### 2026-11-10 — persisted task UI and requested feature backlog

- Added the requested feature backlog covering threaded mail/search, privacy controls, evidence-linked AI, productivity tools, attachment handling, offline/reliability/accessibility, and later confirmed Gmail actions.
- Replaced frontend-generated synthetic task IDs/statuses with records loaded from `GET /tasks`.
- Task accept/dismiss/complete now call `PATCH /tasks/{id}` and update the UI only on successful API response.
- Verification: `npm.cmd run build` passed; `.venv\Scripts\python.exe -m pytest -q` passed (48 tests).
- Remaining security limitation: the task endpoints are not yet bound to a stable authenticated local-profile principal. Do not treat UI persistence as authorization hardening or use a shared database across untrusted profiles until that work is complete.

### 2026-11-10 — model routing hardening

- Model routing now rejects identifiers absent from the backend capability registry before calling any provider.
- Model telemetry persistence is best-effort and rolled back independently, so a telemetry write failure does not discard a successful inference result.
- Provider errors log the exception type rather than raw provider exception text.
- Added a regression test proving an unknown model is rejected without invoking Ollama.
- Verification: focused model/RAG tests passed (7); complete backend suite passed (49).
- Still outstanding: stable profile authorization, Supabase TLS connection validation, PostgreSQL integration/migration checks, full RAG and UI feature completion, and packaged Windows validation.

### 2026-11-10 — idempotent email re-ingestion

- Re-ingesting an existing Gmail message now refreshes its subject, snippet, body, sanitized body, provider labels, unread/starred flags, recipients, attachments, content hash and thread association instead of updating only labels/hash.
- Thread latest-message comparisons now normalize SQLite-naive timestamps to UTC, avoiding aware/naive comparison failures; latest thread subject follows the newest message.
- Added an offline regression test that ingests then updates a message and verifies child metadata replacement and state flags.
- The test initially exposed the SQLite timezone comparison failure; after correction, the focused test passed and full backend suite passed (50 tests).
- Gmail itself was not contacted. Remaining risks include remote pagination/checkpointing, provider refresh-token persistence, owner authorization and PostgreSQL/Supabase integration behavior.

### 2026-11-10 — migration URL and partial-sync safety

- Escaped percent signs when passing `DATABASE_URL` through Alembic's ConfigParser layer, preserving percent-encoded passwords without interpolation errors.
- A Gmail message fetch failure now aborts the batch with a safe error instead of silently skipping that message and reporting a partial sync as successful; provider exception text is not logged.
- Validation: a local ConfigParser round-trip preserved a percent-encoded URL; the full backend suite passed (50 tests).
- No Supabase or Gmail service was contacted. Gmail pagination/checkpointing and provider refresh-token persistence remain unimplemented.

### 2026-11-10 — AI draft account boundary

- Draft requests now constrain message context by both selected account ID and message ID; a message outside that account returns 404 before any model call.
- Draft tone is restricted to the supported professional/friendly/concise/formal values.
- Added a regression test proving cross-account context is not sent to the draft service.
- Verification: focused compose tests passed (3), full backend suite passed (51), and Ruff passed for the changed API/test files.
- This is account-boundary validation only; the application still lacks a stable authenticated local-profile principal, so it is not complete authorization.

### 2026-11-10 — Tauri proxy request bounds

- The Tauri-to-FastAPI proxy now caps serialized JSON request bodies at 1 MiB before forwarding, complementing its response cap.
- Endpoint allowlisting now parses path and query boundaries separately and rejects percent-encoded paths, fragments, control characters, traversal, and unsupported query characters while preserving current UUID/limit/idempotency query formats.
- Added Rust unit tests for oversized request bodies and ambiguous/encoded paths.
- Verification: `cargo test --manifest-path src-tauri\Cargo.toml --bin gmail-ai-agent` passed (2 tests); `cargo fmt --manifest-path src-tauri\Cargo.toml -- --check` passed.
- This does not replace the broader typed-command design or backend owner authorization; those remain release blockers.

### 2026-11-10 — authenticated sidecar readiness

- Replaced the Tauri readiness check that trusted any HTTP 200 response on its selected loopback port with a fresh random challenge and HMAC-SHA256 proof under the per-launch sidecar secret.
- The backend emits proof only for a well-formed 256-bit challenge; Tauri verifies it in constant time. A process occupying the port without the launch secret cannot pass readiness.
- Added backend tests for valid and malformed challenges and a Rust test that binds proof to both secret and nonce.
- Verification: complete backend suite passed (53 tests); focused Ruff checks passed; `cargo test --offline --manifest-path src-tauri\Cargo.toml --bin gmail-ai-agent` passed (3 tests); `cargo fmt --manifest-path src-tauri\Cargo.toml --check` passed. An initial Cargo network attempt failed because network access was unavailable; offline build succeeded using cached dependencies.
- No live services, Gmail, or Supabase were contacted. Port reservation still has a bind-after-selection race, but an unrelated process can no longer impersonate a ready sidecar; secure socket activation/port handoff remains a future hardening item.

### 2026-11-10 — explicit account scope for mail listing

- Removed the email-list API fallback that silently selected the first active Gmail account; `account_id` is now required by the route contract.
- The frontend now requests up to 100 emails separately for every active account and combines only those explicitly scoped results for the “all accounts” view.
- Added API tests that reject an omitted account scope and verify a scoped request does not return another account's message.
- Verification: full backend suite passed (55 tests); Ruff passed for changed backend files; `npm.cmd run build` passed from `apps/desktop`.
- The UI still needs server-side search, pagination beyond the first 100 per account, and explicit per-account load/error reporting. No live services were contacted.

### 2026-11-10 — manual sync job state and error safety

- Fixed a confirmed runtime defect: the manual sync route called a nonexistent `JobRepository.update_job_status` method. Added validated queued/running-to-terminal transitions with start/finish timestamps and bounded error metadata.
- Manual sync now returns the persisted completed/failed state. Provider exception text is no longer exposed in API results, logs, or persisted job error messages; failures use a generic safe message and `SYNC_FAILED` code.
- Added regression coverage for a successful sync and a simulated provider exception containing a fake token value; verified that sensitive exception text is not persisted or returned.
- Verification: full backend suite passed (57 tests); Ruff passed for changed backend files. Only local test fixtures were used; no Gmail or Supabase service was contacted.
- Sync execution remains inline in the HTTP request and capped to the existing small fetch size. A durable worker, checkpointed pagination, cancellation and truthful progress remain incomplete.
- Manual sync now checks that the account is active and has OAuth credentials before creating a job; this avoids orphaned queued records. Reusing a job idempotency key returns the saved result without repeating provider work.
- The UI now syncs every active account in the selected scope (instead of only the first account in “all”), checks each returned terminal status, refreshes data, and shows an accessible success/failure summary.
- Verification after these changes: focused manual sync tests passed (7); full backend suite passed (57); Ruff and frontend production build passed. Frontend Vitest could not start because Node receives `EPERM` resolving `C:\Users\INFOFIX_COMPUTERS`; no frontend test assertions ran.

### 2026-11-10 — server-side mail search and paging

- Added account-scoped server search over subject, sender name/address, snippet, and imported plain-text body; `%` and `_` are escaped so search input is treated literally.
- Added a debounced UI search and previous/next paging (50 messages per active account per page). “All accounts” continues to query each account separately, preserving explicit account boundaries.
- Updated the Tauri endpoint validator to accept well-formed percent-encoded query values required for search while continuing to reject encoded paths, malformed escapes, and encoded control bytes.
- Verification: focused account-scope/search tests passed (3); full backend suite passed (57); changed-file Ruff checks passed; Tauri unit tests passed (3); Rust formatting and desktop production build passed. A repo-wide Ruff check surfaced 27 pre-existing findings in unrelated files; the changed backend files are clean. Frontend Vitest remains unable to start due to Node `EPERM` on the user profile path.
- Search is currently `ILIKE` against message text. PostgreSQL/Supabase query plans and indexes have not been verified; long mail histories may need a dedicated FTS/trigram migration. Pagination is per-account batch offset, not a global merged cursor. Stale responses are ignored and per-account load errors are now visible with retry; native request cancellation remains open.
- OAuth connection UI now tells the user that connecting does not import mail, removes the misleading email-address field (Google account selection is authoritative), and avoids writing supplied email hints into application logs. The UI no longer claims mail was synced during OAuth or that the database itself is “synced.”
- Mail loads now use a monotonically increasing request generation so responses from earlier account/search/page selections cannot replace the latest view. Selecting an account fetches only that account; failures identify the affected account and provide a reload action rather than silently presenting partial data.
- Verification for this follow-up: `npm.cmd run build` passed after the stale-response/error-state changes. Frontend unit tests remain unavailable in this environment because Node fails with `EPERM` while resolving the user profile directory.

### 2026-11-10 — assistant context and citation truthfulness

- Removed the unsupported “Current Page” assistant context control and unsupported thread/date request fields. The backend now accepts only imported-mail search and selected-email context, rejects extra context fields, enforces exactly one email for selected-email mode, and rejects email IDs in broad-search mode.
- The assistant drawer resets to selected-email context when opened with a selected message and filters disconnected accounts from broad search. Source cards are labeled “Retrieved Email Excerpts,” and introductory copy tells users to verify answers against messages because claim-level citation support is not implemented.
- Updated the JSON Schema and API contract example to match runtime requests, and corrected stale feature/recon descriptions.
- Verification: assistant/RAG tests passed (3); schema JSON parsed successfully; changed-file Ruff checks passed; desktop production build passed; frontend Vitest passed (2 tests) using the local `vitest.mjs` entrypoint. No AI model, Gmail, or Supabase service was contacted.
- Retrieval still returns lexical candidates with the first 200 body characters; model claims are not parsed or tied to cited passages. Accurate UI labeling does not constitute citation verification.
- Retrieved source references now include their owning account ID. The UI exposes each excerpt as an “Open source email” action, and the parent fetches the full message through the account-scoped detail endpoint before opening it.
- Added a frontend test verifying the source action passes the exact account and email IDs to navigation. Verification: full backend suite passed (57), changed-file Ruff checks passed, desktop production build passed, and frontend Vitest passed (3 tests across 2 files). No live AI/Gmail/Supabase access.
- Message details now display To/CC/BCC recipient metadata and attachment name/type/size; the UI explicitly states attachment content is not opened. The decorative star control is disabled because mailbox mutation is not implemented under the read-only scope. Added a reading-pane regression test.
- Latest frontend verification: production build passed; Vitest passed (4 tests across 3 files). A targeted ESLint invocation fails before linting because ESLint 9 is installed without an `eslint.config.*` file or TypeScript parser. No frontend lint assertions ran.

### 2026-11-10 — task source account integrity

- Task creation now verifies that an optional `source_email_id` belongs to the same Gmail account as the task. A mismatch returns not-found without creating a task.
- Added a route-level regression test attempting to bind an email from account B to a task for account A.
- Verification: full backend suite passed (58 tests); Ruff passed on the modified task route/test. No live services were contacted.
- Task list, update/delete, and approval routes still lack a stable local-profile principal and remain in the ownership migration release gate.

## 12. Deep architecture issue register

The following findings come from tracing implementation paths across the maintained source. “Confirmed” means directly visible in the reviewed code; it does not claim exploitability was exercised. “Verify” marks a runtime/deployment question requiring a targeted test. Severity: **Critical** can expose mailbox data or cause unauthorized actions; **High** blocks safe, correct daily use; **Medium** affects reliability, supportability, or completeness.

### Frontend and UI/API contract

| Severity | Finding and evidence | Required correction |
|---|---|---|
| High | `App.tsx` uses explicit account scope, debounced server search, 50-item batches per account, ignores stale responses, and reports per-account failures with retry. Batches are not a global merged cursor, counts cover the visible page, native requests cannot be cancelled, and PostgreSQL search plans remain unverified. | Add cursor/global ordering semantics, native request cancellation, and PostgreSQL FTS/index integration; add UI-to-API coverage. |
| High | Email detail now displays body, recipient groups, and attachment metadata; attachment content remains inaccessible by design, and full thread/history views and detail load-error states are not implemented. | Add thread conversations, explicit detail failure/retry state, and attachment operations only after content-bound security/size checks exist. |
| High | `App.tsx` loads persisted tasks and updates their state through `/tasks`. Task creation validates source email/account consistency, and task/approval APIs now filter by local profile. | Verify task presentation end to end and keep negative cross-profile API tests for list, update, delete and approvals. |
| High | Manual sync now runs inline for an active account with OAuth, records the actual terminal status, avoids re-running an idempotent job, and reports account-level success/failure in the UI. The inline HTTP operation can still time out or leave a job running if the process is interrupted; there is no durable worker, checkpointed paging, progress or resume. | Move sync to a durable user-triggered worker with bounded paging, checkpoints, cancellation, recoverable state, and status polling only during the user-started operation. |
| Medium | Assistant now offers only imported-mail search and selected-email context; the backend enforces selected-email ID cardinality and rejects unsupported context fields. Retrieved excerpts link to their source email. Claim-level citation validation is still absent. | Add typed model citations with membership and claim-support validation before presenting any citation as verified. |
| Medium | UI has no central typed contract layer beyond generic `secureFetch<T>`; caller parses arbitrary body JSON and path strings are assembled at call sites. | Introduce generated/shared schemas or Zod-validated request/response functions per operation; centralize path encoding, timeout, abort, and error mapping. |
| Medium | Frontend package declares ESLint 9 but has no flat configuration or TypeScript parser; `eslint` exits before checking source files. TypeScript build succeeds, but lint coverage is absent. | Add a maintained ESLint 9 flat config with TypeScript parser/plugin, or align ESLint and its config/dependencies; require lint to run in release CI. |

### Tauri/Rust desktop shell and sidecar

| Severity | Finding and evidence | Required correction |
|---|---|---|
| High | `api_request` is a generic frontend-callable proxy for a broad set of API prefixes. The Rust process owns the secret, but any compromised/injected frontend code with invoke access can ask it to use that authority. | Replace generic proxy with narrowly typed Rust commands and per-operation validation; avoid forwarding arbitrary methods/bodies. Keep backend authorization regardless of shell checks. |
| High | Rust chooses a free port by binding and immediately dropping a listener before sidecar bind; another process can still race to claim it. Readiness now requires a fresh HMAC proof under the per-launch secret, so a foreign HTTP service cannot impersonate readiness. | Reserve port through child startup or use private IPC; retain authenticated readiness and fail closed on port collision. |
| High | Request and response size caps are now enforced in the proxy. Timeout remains 45 seconds for all operations, with no frontend cancellation or typed request/response schema validation. | Add route-specific timeouts, cancellation, content-type/schema checks, and safe structured errors. |
| Medium | `allowed_endpoint` now separates path/query, rejects encoded paths, traversal, fragments and control bytes, and permits only bounded query characters plus valid encoded values. Allowlisting is still based on route prefixes rather than exact route templates/query keys. | Move to typed Rust commands or exact route templates and per-route query validation; keep adversarial tests for URL normalization and redirects. |
| Medium | Production app-data handling and bundled frontend/backend resource resolution are not proven by source-level artifact presence. | Resolve resources through Tauri resource APIs, not workspace-relative paths; test install/upgrade on a clean non-admin Windows profile. Confirm sidecar shutdown on crash/forced exit and no orphan process. |

### FastAPI, API contracts and authorization

| Severity | Finding and evidence | Required correction |
|---|---|---|
| Critical | Session middleware authenticates a per-process token, while local profile identity is supplied by the desktop shell. Sensitive account, email, task, approval, job, audit, compose-context, backup, and status routes now scope by that profile. This is not remote user authentication and migrations remain unapplied. | Validate profile ownership after migrations on disposable PostgreSQL; add Supabase Auth/RLS or another server-verifiable principal if the shared database must resist a modified client. |
| High | Task list/update/delete and approval access now filter by profile; source email/account consistency is enforced at creation. | Keep uniform not-found behavior for foreign IDs and maintain cross-profile tests across all task and approval operations. |
| High | Account linking still derives `AppUser` from Gmail email, but account ownership is now a separate `LocalProfile` foreign key and linking rejects an account assigned to another profile. | Over time replace provider-derived AppUser identity with profile-scoped ownership throughout remaining services; preserve explicit legacy relinking and rollback. |
| High | `brain/status` counts and recent jobs/audits now filter by active profile. Process/system/model capability status remains globally visible but does not include mailbox records. | Keep globally visible diagnostics minimal and verify no personal data is added to system or model status responses. |
| High | `update_credentials_path` accepts a local filesystem path from API and mutates runtime settings; configuration path/status surfaces internal paths. | Configure OAuth client path only through trusted app settings/resource picker; do not expose arbitrary server path access through a generic API. Return configured/not configured rather than absolute path. |
| High | Request sizes/timeouts/rate limits are not consistently applied across JSON APIs and model/OAuth operations. | Add global body-size limit, per-route limits/timeouts, bounded concurrency and safe cancellation; apply rate limits to expensive inference/import/backup endpoints. |

### Gmail OAuth, import, MIME and mail integrity

| Severity | Finding and evidence | Required correction |
|---|---|---|
| Critical | The active account-link route uses `InstalledAppFlow.run_local_server(port=0)` with the minimum read-only scope. The stale `/oauth/start` route with a fixed callback and no matching callback handler has been removed. Provider behavior, state/PKCE guarantees and callback-host behavior have not been exercised end to end. | Verify the installed-app library's state and PKCE behavior against a mocked callback, then qualify OAuth on a clean desktop with a test Google account before release. |
| High | `fetch_and_ingest_messages` calls `messages.list` once with `max_results` (default 30), does not follow `nextPageToken`, and sync and import behavior are not clearly separated in UI/API. It fetches each message serially. | Implement explicit bounded import pages, durable history cursor, resumable/cancellable job, backoff on quota/transient errors, checkpoint transaction semantics, idempotent upsert, and clear partial failures. Keep sync manual per product decision. |
| High | OAuth access-token expiry is now stored at link time; sync proactively refreshes missing/expired access tokens with a bounded token-endpoint request, persists rotated credentials before ingestion, and returns a safe reconnect error on refresh failure. Per-message fetch failures log only exception type and abort the batch. | Preserve refresh persistence and add provider-level integration checks on a test account; implement durable refresh/backoff semantics for long-running paginated imports. |
| High | Disconnect now attempts a bounded HTTPS token-revocation request, clears local credentials regardless, and returns an explicit `not_confirmed` result if provider revocation fails. The UI tells the user when local disconnection succeeded but remote revocation could not be confirmed. | Keep revocation time-bounded and test provider success, rejection, timeout, and local key failure without exposing tokens. |
| High | MIME parser recursively walks parts with no depth/part/decoded-size limits; the attachment branch may capture metadata but there is no clear enforced size cap. | Bound nesting, part count, total decoded bytes, header length, filename length, attachment count and parser time; sanitize filenames and never auto-open files. |
| High | HTML body is sanitized with Bleach allowlists server-side but UI currently renders `body_text` as literal text; `allow_remote_images` is unused. Link handling allows external navigation in sanitized HTML output if later rendered. | Keep current text-only display until a dedicated isolated renderer exists. If HTML rendering is added, strict allowlist, link confirmation, no remote fetch, restrictive sandbox/CSP and hostile corpus tests. |
| Medium | Sync list labels only handle `To`; CC/BCC/thread participants, Gmail history/deletions and label updates are not comprehensively synchronized. | Define supported message fields and thread semantics; preserve provider IDs/history; test updates, deletions, duplicate imports, quoted content and malformed headers. |

### AI providers, models and privacy

| Severity | Finding and evidence | Required correction |
|---|---|---|
| Critical | `ModelRouter` treats an unrecognized model capability as non-cloud (`capability is None` makes `is_cloud_model` false), then routes it to Ollama. This avoids cloud leakage but accepts unsupported model IDs rather than rejecting. | Fail closed on unknown model IDs; validate capability/provider/task compatibility; allow only models discovered/configured by trusted backend settings. |
| High | `MODEL_REGISTRY` hard-codes model claims/context/hardware and static names; Ollama installed model inventory is separate. Brain UI had hard-coded provider/status claims; active model is now settings-based for chat, but all rows still need consistency. | Make runtime backend discovery the source of truth; distinguish configured, installed, reachable and policy-allowed; remove unsupported claims and stale model IDs. |
| Critical | Cloud mode remains selectable through `AI_PRIVACY_MODE=cloud_allowed` and adapter config, while persistent explicit consent/data disclosure is not modeled. The prior UI key action was disabled in the preceding increment, but environment configuration still needs policy semantics. | Keep cloud disabled for v1, or add stored consent tied to profile/provider/data scope with revocation and per-request disclosure. No key alone may enable it; no silent fallback. |
| High | Model telemetry insert/commit remains in the inference success path but is wrapped as best effort with rollback and safe error-type logging, so telemetry failure does not replace a successful inference response. | Preserve this failure isolation and test database failure injection; never log prompts, message content, or provider secrets. |
| High | Ollama/cloud request timeout, response-size bounds, schema validation, cancellation and retry policy need review across adapters. | Bound connect/read/total time, output tokens and response bytes; validate structured output; cancellation and provider errors must produce safe errors/abstention. |
| High | `brain/status` may expose provider-key presence/masked fragments and process/database details; this is unnecessary for ordinary app flow. | Minimize diagnostics, keep secrets out of responses entirely, and protect admin-only diagnostics with profile permission. |

### Retrieval, RAG and assistant correctness

| Severity | Finding and evidence | Required correction |
|---|---|---|
| High | `hybrid_search.py` uses `ILIKE` terms and newest-first ordering, assigns every result score 1.0, and never queries `EmailEmbedding`; no FTS or vector ranking. | Implement Postgres FTS + pgvector with migrations, model/dimension/version checks, rank fusion, deterministic tie-breaking, account/date/thread/label filters and query plans/indexes. |
| High | Excerpt is first 200 body characters, not a matched passage. Supported query contexts are now explicit and enforced, but date/current-page/thread modes are not implemented. | Extract relevant bounded passages with source offsets; add further context filters only when their end-to-end behavior is implemented and tested. |
| Critical | Assistant returns all retrieved candidates as sources; no model citation parsing/membership check or per-claim support validation. UI labels them as retrieved excerpts and retains the uncertainty warning. | Require typed answer with citation IDs; validate IDs against retrieval; map each factual claim to cited passage; abstain when unsupported. |
| High | Evidence text is JSON-serialized (good delimiter safety), but model can still follow malicious content semantically; system prompt is not a security boundary. | Keep tools absent/read-only, isolate evidence, bound each source, detect prompt-injection patterns as defense in depth, and test that email content cannot alter authorization or provider policy. |
| High | No repeatable RAG evaluation dataset/threshold was found in reviewed source. | Maintain versioned eval cases and score recall@k, ranking, citation membership/quality, abstention, injection resistance, latency and regression by model/version. |

### Agent, tasks, approvals and orchestration

| Severity | Finding and evidence | Required correction |
|---|---|---|
| High | The app is deterministic service orchestration, not a general agent. Task, approval and job APIs now scope by local profile, but UI still needs end-to-end confirmation that derived tasks are presented truthfully. | Keep this deterministic architecture. Separate proposal from persisted task; maintain profile scoping on task/approval/job paths; have no model tool for Gmail mutation. |
| High | Approval API can stage/approve/consume payload hashes, but the execution endpoint only consumes an approval record and does not execute a Gmail action (send route rejects). UI/product language must not imply it did. | Rename “execute” to consume/authorize until real action exists; when implemented, bind account/action/target/canonical payload, recheck scope, use one-time atomic consume, execute idempotently and audit. |
| High | Manual sync endpoint may perform provider work inline after job creation; this risks long request timeouts and job state inconsistency. | Make job semantics explicit and durable; for personal v1 prefer bounded user-triggered worker with checkpointing, cancellation and no automatic restart. Never return completed until data is committed. |
| Medium | `active_workers=1` and job progress/status presentation may be static or not reflect actual worker execution. | Derive telemetry from real worker/job state and display unknown/unavailable honestly. |

### Database, migrations and backup/data lifecycle

| Severity | Finding and evidence | Required correction |
|---|---|---|
| Critical | Account, audit, job, assistant conversation and model telemetry tables now have profile ownership migrations; child mail/task records derive ownership through Gmail accounts. Migrations are unapplied and legacy rows intentionally remain unassigned. | Apply and validate migrations on disposable PostgreSQL, create a non-destructive legacy ownership preflight/relink flow, and audit remaining service/UI/RLS access. |
| High | Embeddings use JSON/JSONB `embedding_data`, not a pgvector column; current migration does not establish vector index/operator class. | Add pgvector extension/type and dimension-versioned migration; backfill only on explicit indexing action; support rebuild and rollback. |
| High | SQLite tests cannot validate PostgreSQL FTS, pgvector, JSONB or production migration behavior. | Retain fast unit tests but add disposable PostgreSQL integration tests with required extensions and migration upgrade/rollback checks. |
| High | Audit, job, assistant conversation and model telemetry tables now have nullable profile FKs/indexes; new records default to the active profile, while legacy rows intentionally remain unassigned. | Validate migrations and all producers/consumers; keep profile identity stable and audit metadata secret-free. |
| High | SQLite export is secondary and intentionally lossy; restore preview accepts a filesystem path (contained under app backup folder in current route) but there is no restore execution route shown. | Use backup IDs/manifests, verify checksum and schema, bound parser resources, require explicit restore plan/confirmation, pre-backup DB, and test full native PostgreSQL restore separately. Never present SQLite export as full recovery. |
| Medium | Foreign keys/uniqueness are present for provider messages and threads, but transaction boundaries and concurrent duplicate ingestion need race tests. | Use upsert/unique-conflict handling and atomic checkpoint/data commits; test simultaneous retries and interrupted transactions. |

### Packaging, configuration, testing and support

| Severity | Finding and evidence | Required correction |
|---|---|---|
| High | Settings default to relative `./data` and a placeholder PostgreSQL URL; release sidecar changes working directory but a production-ready config validation/migration bootstrap is not evident. | Resolve all paths under per-user app data, validate required settings at startup, remove placeholder prod defaults, show actionable prerequisite errors and manage DB lifecycle explicitly. |
| High | Dependency manifests have version ranges; Python reproducible lock and complete CI gates are not established by reviewed manifests. | Lock Python and toolchains; use clean CI for Python/frontend/Rust tests, static analysis, migration checks, dependency scan, SBOM and packaged-sidecar smoke test. |
| High | Native shell compile, OAuth on installed app, clean-machine install, upgrade, rollback, PostgreSQL setup and restore are not proven by source artifacts. | Create release qualification matrix and run on clean supported Windows VMs/non-admin profile; capture exact versions and logs. |
| Medium | Logging redaction needs central enforcement; current Gmail per-message error includes exception detail. | Use structured safe error codes, scrub known secrets and content centrally, avoid logging bodies/prompts/addresses, and inspect diagnostic bundle before export. |
| Medium | Existing tests cover many services but do not by themselves prove UI-to-backend or packaged end-to-end behavior; this review did not run them. | Add contract, browser/UI, PostgreSQL, security adversarial, fault-injection and packaged lifecycle checks; record actual outcomes per release. |

## 13. Complete fix program and release gates

### Current validation snapshot (2026-11-10)

- Backend tests: 72 passed. Three upstream warnings remain (Starlette 422 deprecation x2; Google API Python 3.11 support horizon).
- Ruff checks passed for changed backend modules after formatting.
- Rust sidecar tests: 4 passed, including persistent/validated desktop profile ID behavior.
- Frontend production build passed (`npm.cmd run build`); frontend component tests passed (4 tests via local Vitest entry point; the npm test shim itself hit a sandbox EPERM resolving the user profile path).
- Alembic history and offline PostgreSQL SQL generation succeeded for the complete linear migration chain. No migration was applied and no PostgreSQL server, clean-install package test, OAuth flow, Gmail request, or Supabase connection was used.
- Disabled the legacy standalone OAuth/import script because it bypassed profile assignment and explicit import consent; the desktop OAuth flow remains the supported path.
- Profile enforcement also runs inside Gmail sync and account-local deletion services, not only at their current API callers; cross-profile denial tests cover both.
- Profile FK/index DDL was confirmed in generated PostgreSQL SQL; this does not prove execution against PostgreSQL. Legacy rows remain unassigned and excluded pending safe reconciliation.
- Account disconnect now commits local credential removal before attempting a five-second-bounded Google token revocation; the result distinguishes confirmed provider revocation from local-only disconnection. Endpoint and mocked HTTP tests cover success/failure paths without network access.
- The unused OAuth URL endpoint with a fixed callback and no callback handler was removed; the desktop `InstalledAppFlow` path remains the sole account-link flow.
- OAuth access-token expiry is persisted on linking and refresh; sync uses Google auth's expected naive-UTC expiry representation, refreshes missing/expired tokens before Gmail calls, and commits token rotation before email ingestion. Mocked tests cover expiry normalization, refresh success/failure, persistence and safe API feedback.
- Profile isolation is in progress, not a release gate pass: migrations are pending, legacy records are intentionally excluded, and full service/UI/RLS coverage remains to verify.

### Gate 0 — freeze design and protect existing data

- Confirm v1 remains Windows single-profile, multiple Gmail identities, read-only, manual-only, local inference, and define whether cloud is excluded entirely.
- Inventory local databases, OAuth tokens, backups, OAuth config files and built artifacts. No database reset or destructive migration.
- Specify legacy account ownership mapping and create backup/rollback plan before schema changes.

### Gate 1 — identity and security foundation

- Implement stable local-profile identity in Tauri app data and authenticated startup handshake; bind every backend request to it.
- Add a profile ownership model and migration; safely map existing Gmail users/accounts and child records, with preflight report and rollback.
- Add shared authorization dependency and repository scoping for all account, mail, task, job, approval, assistant, audit and backup routes.
- Replace generic Tauri API proxy, bound request/response sizes, authenticate readiness, and harden path/host/origin validation.
- Keep email body text-only; validate sanitizer/parser and external navigation boundaries. Secure backup IDs/restore confirmation.

**Gate:** route matrix shows every route’s principal, account scope and mutability; cross-profile attempts return no data; hostile local requests cannot invoke unrelated sidecar operations.

### Gate 2 — truthful read-only email product

- Remove synthetic tasks, false sync completion and UI-only Gmail actions; connect UI to persisted, scoped task/job state.
- Implement true account switch, server pagination/search, full details/thread, safe content, attachment metadata, and accessible failure states.
- Complete OAuth state/PKCE/refresh/revoke lifecycle; implement paginated explicit import with durable cursor, retries, limits and cancellation.

**Gate:** clean profile supports connect → explicit import → restart/recovery → browse/search/thread → disconnect/delete; Gmail read-only token is verified; data is consistent and UI never claims uncommitted work succeeded.

### Gate 3 — durable data and recovery

- Add Postgres integration environment and migrations for ownership, pgvector, FTS, embedding versions and indexes.
- Define retention, local deletion, profile deletion and backup semantics; protect backup artifacts and test native PostgreSQL recovery plus documented SQLite export limitations.
- Add concurrency/idempotency/failure tests around ingestion, job transitions, backup creation and OAuth refresh.

**Gate:** upgrade from supported prior schema, migration interruption, duplicate sync, backup verification and restore all pass without loss outside documented behavior.

### Gate 4 — grounded local AI

- Reject unknown model IDs; synchronize actual installed models and capabilities; set output/token/latency limits.
- Implement scoped FTS/vector retrieval and passage extraction, then typed answer/citation validation and abstention.
- Keep local-only enforced in backend and verify network egress. Remove cloud configuration UI until explicit consent/key handling exists.
- Add deterministic task proposal review and a versioned evaluation suite; no automatic analysis/indexing on startup/open.

**Gate:** no cloud adapter call under local-only; every cited ID is retrieved and in selected scope; no-evidence/conflict/injection/provider-failure cases yield safe abstention/error; evaluation thresholds are recorded.

### Gate 5 — production package and operations

- Lock dependencies; create CI and signed release with SBOM/checksum; verify frontend resources, sidecar handshake, DB migration/bootstrap and shutdown.
- Test clean install, non-admin operation, offline/missing dependencies, upgrade/rollback, backup/restore, deletion and uninstall.
- Establish performance, accessibility, support, privacy/retention documentation and incident recovery procedures.

**Gate:** no open critical/high findings; all product and security gates pass on a clean supported machine; release report includes exact revision, commands, results and known limitations.

### Ongoing validation rule

A code review can identify likely bugs and vulnerabilities but cannot establish that the application has “no errors” or “no vulnerabilities.” After each gate, run the specified unit, PostgreSQL integration, frontend, security, end-to-end and packaged-app checks; review all failures and repeat until the gate passes. Record residual risks and accepted limitations rather than claiming absolute safety.
