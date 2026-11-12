# Decision Log

| ID | Decision | Status | Notes |
|---|---|---|---|
| ADR-001 | Windows desktop application | Fixed | Tauri 2 shell. |
| ADR-002 | Frontend stack | Fixed | React + TypeScript + Vite. |
| ADR-003 | Backend packaging | Fixed | Python FastAPI bundled as Windows sidecar executable. |
| ADR-004 | Primary database | Fixed | Local PostgreSQL. |
| ADR-005 | Secondary backup/export | Fixed | SQLite portable copy; native PostgreSQL backup for full fidelity. |
| ADR-006 | AI provider strategy | Fixed | Ollama local plus optional configurable cloud API. |
| ADR-007 | Manual-only execution | Fixed | No automatic sync/import/analysis/indexing/scheduled processing or auto-resume. |
| ADR-008 | Gmail UI reconstruction workflow | Fixed | REA + Replica Skill as workflow aids; clean-room implementation. |
| ADR-009 | Initial Gmail scope | Recommended | Start read-only; do not enable mutations by default. |
| ADR-010 | Job broker | Recommended | PostgreSQL-backed jobs and controlled worker first; add broker only after measured need. |
| ADR-011 | Graph RAG | Deferred | Not required without a validated use case. |
| ADR-012 | Gmail push notifications | Rejected | Conflicts with manual-only policy. |
| ADR-013 | Cloud fallback | Rejected | No silent local-to-cloud fallback. |

## Change process

For any change:
1. State the reason and user benefit.
2. Describe security/privacy and data migration impact.
3. Describe compatibility and rollback impact.
4. Update affected documents and tests.
5. Obtain explicit approval for changes to fixed decisions or user-data handling.
