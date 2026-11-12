# Testing Strategy and Quality Gates

## 1. Test layers

- Unit: policy decisions, parsers, output schemas, account scoping, model routing, job transitions.
- Integration: PostgreSQL, migrations, Gmail API adapter using controlled test doubles, Ollama adapter, backup/export.
- Contract: API request/response schemas and error shapes.
- E2E: OAuth connect (test environment), import, inbox, message reader, assistant query, task review, backup UI.
- Security: cross-account access, prompt injection, HTML sanitization, secret redaction, local-only enforcement, approval bypass.
- Accessibility: keyboard-only flows, screen-reader labels, focus handling, contrast, reduced motion, text scaling.
- Performance: large message lists, large threads, retrieval latency, long-running jobs, UI responsiveness.
- Recovery: interrupted job, DB restart, backup restore, migration upgrade.
- Packaging: clean Windows VM install, upgrade, uninstall, missing dependency, no admin rights where supported.

## 2. Mandatory manual-only tests

1. Launch with connected Gmail account: no Gmail list/history calls for synchronization, no processing job.
2. Restart with queued/running job: no automatic resume.
3. Connect Gmail: no import.
4. Open dashboard/message/thread/assistant: no AI call or indexing.
5. Switch model or privacy setting: no email processing.
6. Local-only mode: assert zero cloud adapter calls across all paths.
7. Only explicit user action creates a processing job with trigger metadata.
8. UI action cannot bypass backend scope checks.

## 3. Quality gates

- Formatting and linting pass.
- Type checking passes.
- Unit and integration tests pass.
- Critical E2E tests pass.
- Dependency vulnerability scan reviewed.
- Database migrations tested from clean and previous schema.
- Restore test passes.
- No known critical/high security issue without explicit documented acceptance.
- Accessibility critical flows pass.
- Performance targets established and measured on declared reference hardware.
- Installer and uninstall/data retention tested.
- Documentation and actual implementation agree.

## 4. Release report

Report exact commands, environment, pass/fail counts, skipped tests and reasons, known defects, security review, restore result, and build artifact hashes. Never label the release production-ready merely because it builds.
