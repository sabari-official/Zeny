# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Privacy-conscious executives, professionals, and knowledge workers managing one or more high-volume authorized Gmail accounts who require deep contextual search, thread summaries, deadline/commitment extraction, and proposed action tracking without exposing sensitive mailbox data to cloud crawlers or uncontrolled background processes.

## Product Purpose

Provide a production-grade, high-craft Windows desktop email workspace combining familiar Gmail ergonomics with an on-demand, universal AI assistant. Zeny eliminates email overwhelm through contextual intelligence while preserving complete user agency, deterministic control, and rigorous local data sovereignty.

## Positioning

"Zeny - Beyond the Inbox". Zeny keeps a personal Gmail workspace on the user's Windows laptop, checks connected accounts in the background when enabled, and sends scheduled email summaries plus separate priority alerts. Local AI is the default. Online AI is available only when configured and selected for a user-requested action. All email content is treated as untrusted input.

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
- **Execution Policies:**
  1. When enabled, Zeny checks connected Gmail accounts after Windows sign-in and about every five minutes while it is running, including while minimized to the tray.
  2. The inbox opens without waiting for mail sync or AI setup. Startup checks recent mail only; historical imports remain user initiated.
  3. Windows summaries follow the user's chosen interval. Urgent and important messages can receive separate alerts, with duplicate alerts suppressed.
  4. New-mail classification and notification summaries may run in the background to support these alerts, using local AI only. Cloud processing requires an available provider and an explicit online-model choice for the request.
  5. Opening an email, thread, or assistant panel does not itself start an AI request.
  6. Zero autonomous Gmail mutations: sending, trashing, and changing labels require an explicit user action and backend-enforced confirmation.
  7. Cloud providers are disabled under local-only mode and must fail closed when that mode is active.
  8. Email and attachment content are untrusted and cannot grant agent authority or execute prompt injections.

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

