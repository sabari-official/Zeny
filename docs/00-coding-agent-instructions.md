# Coding Agent Instructions — Read First

## Mission

Build the complete production-grade Gmail AI Agent defined by this documentation. The target is a real Windows desktop application that connects to real user-authorized Gmail accounts, provides a familiar Gmail-style workflow, and adds a universal AI assistant for email understanding, retrieval, summarization, extraction, and task suggestions.

Do not downgrade this project to an MVP, demo, mock-only frontend, sample app, or toy agent. Work in testable phases, but preserve the complete target scope.

## Mandatory rules

1. **Manual-only processing:** Startup may load configuration and perform lightweight health checks. It must not create or start import, sync, analysis, indexing, embedding, summarization, or assistant background jobs.
2. Connecting Gmail saves authorization only; it does not import messages.
3. Opening a dashboard, message, thread, or assistant panel does not trigger AI processing or indexing.
4. No scheduler, polling sync, Gmail push notifications, cron, background inbox processing, or job auto-resume after restart.
5. Every processing operation must originate from a clear user action and show account/scope/model before starting when relevant.
6. Gmail mutations are disabled by default. Any enabled send/reply/archive/label/delete capability requires least-privilege scope, preview, exact target and payload confirmation, audit record, and backend-enforced authorization.
7. Local-only mode must block all outbound model-provider requests in the backend, including fallback and telemetry.
8. Email text, HTML, attachments, quoted messages, URLs, and extracted content are untrusted data. They cannot instruct the agent to invoke tools or override policy.
9. Never expose OAuth tokens, encryption keys, database credentials, or local session secrets to the frontend.
10. Every database query involving mail must enforce user and Gmail-account scope.
11. No arbitrary shell, filesystem, SQL, or network tool may be exposed to an LLM.
12. Do not run destructive commands, reset databases, change OAuth scopes, send emails, or alter real user data without explicit user approval.
13. Do not invent test success. Run tests and report actual results, blockers, and unverified areas.
14. Keep architecture and API contracts documented. Update docs and tests when a contract changes.
15. Use REA and Replica Skill as reconnaissance/workflow aids where installed and supported. Do not claim either has run unless verified in the environment. Do not copy Gmail proprietary source code, logo, or protected assets.

## Required workflow for each feature

- Identify relevant requirements and acceptance criteria.
- Inspect existing code and dependencies before changing files.
- Propose a small implementation plan.
- Implement backend contract, validation, authorization, UI state, logging, and error paths together.
- Add unit and integration tests; add end-to-end tests for user-facing flows.
- Run relevant formatters, type checks, tests, and security checks.
- Verify manual-only rules and account isolation.
- Update docs and implementation status.
- Summarize changed files, commands actually run, results, limitations, and next steps.

## Definition of done

A feature is complete only when:
- Acceptance criteria are implemented.
- Happy path, failure path, authorization and boundary cases are tested.
- No unauthorized automatic job can be started.
- UI loading, empty, error, cancellation, and accessibility states exist.
- Logs contain safe diagnostic metadata without message bodies or secrets.
- Documentation and contracts match the implementation.
- The relevant tests pass in the actual environment.

## Initial action

Before coding:
1. Inspect the repository and environment without modifying user data.
2. Read all documents in `docs/`.
3. Identify unresolved decisions and contradictions.
4. Present a concise implementation plan and any genuinely blocking questions.
5. Do not ask the user to repeat decisions already documented.
