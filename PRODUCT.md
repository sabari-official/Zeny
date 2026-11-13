# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Privacy-conscious executives, professionals, and knowledge workers managing one or more high-volume authorized Gmail accounts who require deep contextual search, thread summaries, deadline/commitment extraction, and proposed action tracking without exposing sensitive mailbox data to cloud crawlers or uncontrolled background processes.

## Product Purpose

Provide a production-grade, high-craft Windows desktop email workspace combining familiar Gmail ergonomics with an on-demand, universal AI assistant. Zeny eliminates email overwhelm through contextual intelligence while preserving complete user agency, deterministic control, and rigorous local data sovereignty.

## Positioning

"Zeny - Beyond the Inbox". Unlike conventional email clients or automated cloud AI assistants (e.g. Copilot, Gemini for Workspace) that silently ingest, index, and upload mail to remote cloud servers, Zeny operates strictly on explicit user intent: zero automatic background sync, zero processing on startup/restart, local-first inference via Ollama, and mandatory backend-enforced confirmation gates for every mutation or cloud-assisted action. All email content is treated as untrusted input.

## Operating Context

- **Platform & Shell:** Windows desktop application hosted inside a Tauri 2 shell with a React + TypeScript + Vite frontend.
- **Backend Architecture:** Local Python + FastAPI backend packaged as a Windows sidecar binary communicating with the frontend over localhost TLS/IPC.
- **Data Tier:** Live primary Supabase-hosted PostgreSQL with pgvector and full-text search, accessed solely via the authenticated Python backend (frontend never holds PostgreSQL credentials or master keys). Optional portable SQLite export/import for backup.
- **User Environment:** Focused executive and professional knowledge work, multi-window desktop productivity, keyboard-first navigation, executive briefings, and deep reading sessions.

## Capabilities and Constraints

- **Multi-Account Authorization:** Multiple Gmail accounts via OAuth 2.0 PKCE desktop flow with least-privilege read-only scopes.
- **Email Workspace:** Full folder/label navigation, thread conversation view, reading pane, sanitized HTML body rendering with remote image blocking by default, compose modal with recipient validation.
- **Universal Assistant:** Collapsible assistant drawer accessible across all screens with explicit context selectors (`Current page`, `Selected email`, `Selected thread`, `Search imported emails`).
- **Hybrid Retrieval & Intelligence:** PostgreSQL full-text search + pgvector similarity search, on-demand thread summarization, classification, entity/date/commitment extraction, and proposed follow-up tasks drawer.
- **Strict Non-Negotiable Execution Policies:**
  1. No automatic background sync, scheduled processing, polling, or Gmail push notifications.
  2. Launch or restart performs only lightweight health and configuration checks—never triggers sync, indexing, or summarization.
  3. Connecting a Gmail account never automatically imports messages.
  4. Opening an email, thread, or assistant panel never triggers AI processing.
  5. Processing jobs run only upon explicit user trigger with user-confirmed scope and live progress reporting.
  6. Zero autonomous Gmail mutations (sending, trashing, updating labels require explicit user-initiated, backend-enforced single-use approval).
  7. Local-first AI: Ollama on-device inference by default; cloud providers disabled by default and fail closed when local-only mode is active.
  8. Email and attachment content are strictly untrusted and cannot grant agent authority or execute prompt injections.

## Brand Commitments

- **Product Name:** Zeny ("Zeny - Beyond the Inbox")
- **Brand Character:** High-craft calm executive instrument. Restrained, typography-led, precise, uncluttered, feeling like an elite desktop instrument rather than a noisy AI novelty.
- **Visual Assets:** Dedicated custom brand identity assets (`zeny-logo.png`, `zeny-hero.png`, `zeny-icon.png` in `apps/desktop/src/assets/`).

## Evidence on Hand

- Complete 20-chapter architectural and engineering specifications under `docs/` (`00-coding-agent-instructions.md` through `19-glossary.md`).
- Step-by-step manual setup checklists and local verification guides under `manual-setup/`.
- Working desktop frontend application codebase in `apps/desktop/src/`.
- Full packaging, Tauri configuration, and PyInstaller sidecar build specifications (`package_app.ps1`, `src-tauri/tauri.conf.json`, `backend_sidecar.spec`).

## Product Principles

1. **Agency First:** Nothing moves without explicit user intent. No silent sync, no background crawlers, and no unconfirmed mutations.
2. **Absolute Data Sovereignty:** Local Ollama inference by default. Email content is treated as untrusted data, sanitized, and isolated from prompt injection vulnerabilities.
3. **Calm Precision & Dense Legibility:** An executive-tier desktop instrument where information density, typographic clarity, and restrained craft outrank decorative AI noise.
4. **Verifiable Truth:** AI summaries and task extractions must cite exact email/thread evidence and declare uncertainty rather than hallucinating dates or commitments.
5. **Desktop Ergonomics & Accessibility:** Respect Windows desktop standards, instant keyboard shortcut navigation, and comprehensive WCAG 2.2 AA accessibility across both light and dark themes.

## Accessibility & Inclusion

- Target WCAG 2.2 AA compliance across all UI states in both light and dark themes.
- Complete keyboard accessibility for all primary workflows with configurable, conflict-aware shortcuts.
- Screen reader announcements for background job states and assistant completions without disruptive live-region noise.
- Accessible focus management for modals and the assistant drawer with focus return to triggers.
- Support for Windows high-DPI, text scaling, and `prefers-reduced-motion`.

