# REA & Replica Reconnaissance Map: Desktop Gmail AI Agent

## 1. System Scope & Clean-Room Rules
- Target: Gmail Desktop Client experience + Universal AI Assistant.
- Clean-Room Rule: Zero proprietary Google source code or assets. Reconstruct functional UX patterns, keyboard behaviors, typography rhythm, density, and 3-pane split layouts using open-source primitives (React 18, Tailwind, Lucide).

## 2. Screen Inventory (Stable IDs)
- **S01 [Inbox / Main 3-Pane View]**: Top search bar, collapsible left navigation sidebar, email list column, full reading pane, right assistant drawer.
- **S02 [Thread View]**: Chronological conversation history, expandable message cards, sanitized HTML rendering without remote trackers, recipient pills.
- **S03 [Compose Modal]**: Multi-recipient input (To/Cc/Bcc), subject line, draft auto-save, evidence insertion, confirmation-gated send trigger.
- **S04 [Universal Assistant Drawer]**: Collapsible right panel, context mode dropdown (Current Page, Selected Email, Selected Thread, Search Imported Emails), grounded source citations, uncertainty flag.
- **S05 [Job Center Drawer]**: Manual-only background task monitor, progress bars, cancellation controls, audit inspection.
- **S06 [Action Items / Tasks Panel]**: AI-suggested follow-ups, verbatim evidence quotes, due dates, accept/dismiss/complete actions.
- **S07 [AI Model & Privacy Studio]**: Ollama status badge, model selector (llama3.2:1b/3b, nomic-embed-text), local-only fail-closed toggle.
- **S08 [Backup & Recovery Modal]**: PostgreSQL native backup, portable SQLite export generator, preflight restore inspector.
- **S09 [Settings Dialog]**: Account connection manager, keyboard shortcut inspector, retention threshold pruner.

## 3. Core User Flows (F01 - F06)
- **F01 [Read & Inspect Email]**: S01 -> Select item with `j`/`k` -> Reading pane loads sanitized message -> Verify zero remote tracker loads.
- **F02 [Grounded AI Query]**: S01 -> Press `Ctrl+\` -> Focus Assistant S04 -> Select context "Selected Email" -> Ask question -> Receive an answer with retrieved email excerpts for manual verification.
- **F03 [Manual Sync / Import]**: S01 -> Click "Sync Now" / "Import Scope" -> Job created in S05 -> Shows progress bar -> Completes without background polling.
- **F04 [Evidence-Based Task Acceptance]**: S01 -> Open Tasks S06 -> Review suggested task with "Extracted from: ..." evidence quote -> Click "Accept" -> Status transitions to `accepted`.
- **F05 [Safe Compose & Draft]**: S01 -> Press `c` -> Compose dialog S03 opens -> Enter recipients & body -> Auto-save draft -> Send button requires explicit confirmation gate.
- **F06 [Portable SQLite Export]**: S01 -> Open Backup S08 -> Select "Export to SQLite" -> Download portable `.sqlite` + SHA-256 `.json` manifest.
