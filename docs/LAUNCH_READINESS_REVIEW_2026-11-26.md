# Launch Readiness Review — 2026-11-26

## Decision

**Do not ship this build as a real Gmail-connected release yet.** The desktop UI, backend, and Rust shell compile, and the current automated suites pass. Several security, privacy, and data-integrity controls still need product-level fixes and real Windows/Gmail validation before launch.

This review covers maintained Python, TypeScript, and Rust source, API routes, local storage/security boundaries, OAuth/send behavior, retrieval, backup preflight, build configuration, and the current worktree. It does not certify a production deployment, inspect the contents of the local `.env` or untracked executable, run a live Google OAuth/Gmail flow, audit third-party CVEs, or validate a signed installer on a clean Windows machine.

## Verification addendum — 28 November 2026

The findings below describe the tree at the original review date. The current worktree has since implemented the code fixes for exact-content send approval, provider-first Gmail mutation handling, fail-fast database startup/readiness, semantic candidate union with bounded SQLite retrieval, truthful backup checksum status, and visible AI draft failures. It also has a hash-pinned Python dependency set, a Windows GitHub Actions quality-gate workflow, and a Windows NSIS package. The local email HTML sanitizer blocks remote images by default and strips CSS.

Current checks: **122 backend tests passed**, **20 frontend tests passed**, backend Ruff passed, frontend lint/build passed, `cargo check` passed, `npm audit` found zero known vulnerabilities, and `pip-audit` found no known vulnerabilities. The Python dependency set, including the audit tool, is hash-pinned in `requirements.lock.txt`. A fresh NSIS installer was built at `src-tauri/target/final-package-cache/release/bundle/nsis/Zeny_0.1.0_x64-setup.exe`. The GitHub Actions workflow has not yet run on GitHub.

The latest work adds user-configurable native Windows email summary toasts, recent-message polling at launch and on an hourly schedule, hidden sign-in startup, and tray residency. Each check emits at most one toast containing the new-mail count, priority counts, and one-line sender/subject/content summaries for up to five urgent and five important emails. It never emits one toast per email. The updated NSIS installer is built at `src-tauri/target/final-package-cache/release/bundle/nsis/Zeny_0.1.0_x64-setup.exe` (56.12 MiB; SHA-256 `F6D9B2B829EB5338C11EFF7015F8CFCE7CE67EDE142C9D733332BC5A449ABD0A`). The current code checks toast permission, deduplicates delivered messages, and offers optional sanitized original excerpts. It still needs verification from the installed app with Windows notifications allowed and a disposable Gmail account. The backend suite (123) and frontend suite (24) passed before this final content redesign; the final frontend production and installer builds compiled successfully after it, but the suites were not rerun. Frontend lint is blocked by a Node `EPERM` resolving the user profile path in this restricted environment.

The installer has not been installed or launched, and no live OAuth/Gmail smoke test or backup restore has been run. Gmail timeout reconciliation, hosted CI confirmation, installer signing, and clean-machine upgrade/uninstall verification remain open. SQLite semantic retrieval intentionally scans only the newest 5,000 messages, so older semantic matches can be missed. Keep the app in pre-release until the personal-use install and recovery checks are complete.

## Findings

### P1 — Sending mail is guarded only by a caller-controlled boolean

`POST /api/v1/compose/send` sends through the live Gmail API once `confirmed=true` is present. That boolean is not bound to the exact account, recipients, subject, body, or an expiry, and it is reusable as an ordinary request field. OAuth asks for both `gmail.modify` and `gmail.send` at initial authorization. A compromised renderer or local API client could therefore send mail without the user approving the exact final message.

**Required before launch:** bind a one-time approval to the account, normalized recipients, subject/body hash, and expiry; show that exact preview; consume the approval atomically immediately before send; audit the result; and request send scope only when the user enables sending. See [compose.py](../backend/app/api/v1/compose.py#L106) and [sync_service.py](../backend/app/services/gmail/sync_service.py#L43).

### P1 — Gmail mutation success can be reported when Gmail rejected the change

Star/read/archive/trash routes commit the new local state before calling `modify_remote_gmail_labels`. That helper catches every exception and returns `False`, while callers ignore the result and return `status: ok`. The UI can show success even though Gmail remains unchanged; a refresh or later sync can reverse the apparent action.

**Required before launch:** execute the provider mutation before committing local state or use a durable pending state with rollback/reconciliation. Return a stable error when Gmail rejects the change, and cover expired credentials, revoked scopes, and network timeouts. See [emails.py](../backend/app/api/v1/emails.py#L356) and [outbound.py](../backend/app/services/gmail/outbound.py#L175).

### P1 — Startup can continue after database initialization fails, while health says OK

The lifespan logs a database initialization error and continues serving. `/health` then always reports `status="ok"`; there is no readiness endpoint to distinguish a process that is alive from one that can safely serve mailbox requests. This can produce a launch that appears healthy but cannot access or persist user data.

**Required before launch:** fail startup when required storage or migrations are unavailable, or report `degraded` and fail readiness until recovery. Keep liveness cheap and separate. See [main.py](../backend/app/main.py#L57) and [health.py](../backend/app/api/v1/health.py#L14).

### P1 — Semantic retrieval cannot return semantic-only matches and scans all embeddings

The search computes vector similarity, but the final email query is still constrained by an OR of lexical `ILIKE` terms. A message that is semantically relevant but shares none of the query terms cannot be returned. The vector query also loads every embedding for the selected accounts into application memory before scoring, which will grow with mailbox size.

**Required before launch:** union lexical and vector candidate IDs before ranking, push vector distance/top-k into the database with an index, and validate model/dimension versions. Add recall/ranking and large-mailbox performance gates. See [hybrid_search.py](../backend/app/services/retrieval/hybrid_search.py#L98).

### P1 — Backup preview can claim a checksum was verified when no manifest exists

Restore preflight checks the checksum only when a companion manifest is present, then always returns `"verified": true`. A backup with no manifest is structurally inspected but has no trusted expected checksum, so that status overstates what was validated.

**Required before launch:** return separate fields for structural validity and checksum verification; use `false`/`unknown` when no trusted manifest exists, validate schema/version, and ensure restore itself is staged and reversible. See [manager.py](../backend/app/services/backup/manager.py#L288) and [its current verification result](../backend/app/services/backup/manager.py#L326).

### P1 — AI draft failure is hidden behind canned generated text

When model generation fails, the draft service returns a keyword-selected template. The API does not identify it as a fallback. A user can mistake generic text for a model-written response tailored to the prompt or source message.

**Required before launch:** return a clear inference error or visibly label a template as a template. Never report failed generation as a successful AI draft. See [outbound.py](../backend/app/services/gmail/outbound.py#L269).

### P2 — Python dependencies are not locked to a reproducible release set

`requirements.txt` uses version ranges, while the frontend and Rust projects have lockfiles. A rebuild can resolve different Python dependencies and behavior over time.

**Required before launch:** produce and check in a Python lockfile from the tested Windows environment, generate an SBOM, and run dependency vulnerability scanning in CI.

### P2 — Build and lint checks do not yet form a release gate

Frontend lint currently fails in this environment because the npm/Node launcher cannot resolve the user profile path (`EPERM`). Ruff reports existing import-order, line-length, and style findings in `emails.py` and its tests. The frontend build, TypeScript compile, and Vitest suite do pass.

**Required before launch:** make lint deterministic in CI, resolve current Ruff findings, and block release on build, typecheck, lint, tests, migrations, security checks, and packaging.

### P2 — Installer, signing, and upgrade behavior remain unverified

`cargo check` validates the Rust crate, not the NSIS installer, bundled Python sidecar, WebView2 install path, code signing, upgrade, uninstall, or data migration on a clean machine. No live Gmail or OS credential-store flow was exercised in this review.

**Required before launch:** build the signed installer in clean Windows CI/VMs and test fresh install, upgrade, OAuth, account disconnect, backup/restore, data retention, and uninstall behavior with disposable accounts.

## Fixes made during this review

- Added active-profile ownership checks to email star, read, archive, trash, and summary routes. Added regression coverage for cross-profile access.
- Made Ollama endpoints loopback-only so `local_only` inference cannot send email content to a LAN or public host. Added endpoint validation tests.
- Removed unused UI imports/props and a stale variable that caused the current TypeScript production build to fail.
- Confirmed `.env` is ignored by Git and is not tracked; only variable names were inspected.

## Verification

- Backend tests: **114 passed**.
- Frontend: `npm.cmd run build` passed after the TypeScript fixes.
- Frontend tests: **20 passed** across 6 files.
- Rust: `cargo check` passed.
- Python syntax: `compileall` passed.
- Frontend lint: blocked by the Node `EPERM` profile-path error.
- Ruff: failed on existing findings in the inspected email API/test files.

## Release gate

Keep this build in pre-release until P1 findings are closed and the P2 release checks pass. The earlier [production readiness audit](PRODUCTION_READINESS_AUDIT.md) contains broader architecture and product gaps; this review verifies current source paths and adds current-tree findings, but does not replace clean-machine, OAuth, Gmail, or installer validation.
