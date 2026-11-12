# Implementation Roadmap — Complete Product

This roadmap divides delivery into verifiable work packages. It does not reduce the final product scope.

## Phase 0 — Specification and reconnaissance
- Read all docs and reconcile decisions.
- Use REA/Replica workflows where installed and supported.
- Produce screen map, feature matrix, design tokens, threat model, API contracts, schema review, test plan.
- Exit gate: no unresolved blocking architecture decisions.

## Phase 1 — Engineering foundation
- Monorepo/workspace, frontend shell, Tauri, FastAPI, configuration, logging, error handling, test harness.
- Secure local API handshake and sidecar lifecycle.
- Exit gate: launch/exit tests prove no processing jobs are created.

## Phase 2 — Database and policy foundation
- PostgreSQL connection, Alembic, initial schema, account scoping, job state machine, audit events.
- Exit gate: migration, account-isolation, and manual-only tests pass.

## Phase 3 — Complete UI shell and accessibility
- Navigation, global search, inbox layout, reader, assistant panel, job center, themes, keyboard/focus semantics.
- Exit gate: component, accessibility and visual-state tests pass.

## Phase 4 — Gmail account lifecycle and email data
- OAuth, token protection, multi-account model, explicit import, manual incremental sync, message/thread rendering, labels and attachment metadata.
- Exit gate: connect does not import; sync/import only start after explicit action; checkpoint recovery tested.

## Phase 5 — AI/model infrastructure
- Ollama adapter, model capability registry, optional cloud adapters, local-only enforcement, model run records, output schemas.
- Exit gate: provider failure handling and zero-cloud local-only tests pass.

## Phase 6 — Search, RAG and assistant
- Full-text search, pgvector, hybrid retrieval, context selection, citations, summaries, extraction, conversation retention.
- Exit gate: citations validated and account scope tests pass.

## Phase 7 — Tasks and approved actions
- Evidence-backed follow-up suggestions, task management, approval framework, audit UI.
- If Gmail mutations are implemented, separately review scopes and safety; otherwise keep disabled.
- Exit gate: no action bypasses backend policy.

## Phase 8 — Backup, restore and data lifecycle
- Native PostgreSQL backup, SQLite export, verify, restore preview/execution, retention/deletion.
- Exit gate: clean-environment restore drill passes.

## Phase 9 — Hardening and production packaging
- Performance tests, security review, accessibility, Windows installer, upgrade/uninstall, diagnostics, docs, release process.
- Exit gate: all release gates in `13-testing-and-quality-gates.md` pass.

## Change control
A phase may be reordered only if dependencies remain valid and the decision is documented. Do not skip a quality gate because a later feature is ready.
