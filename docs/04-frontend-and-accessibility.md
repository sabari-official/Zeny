# Frontend, UI/UX and Accessibility

## 1. Design direction

Create an original desktop app identity with familiar Gmail-inspired patterns: top search, left navigation, message list, reading pane, labels, thread view, and compose dialog/window. Use REA for evidence-based observation and Replica Skill to organize reconstruction, design, implementation, and visual comparison.

Do not copy proprietary Gmail source code, logo, brand assets, or protected visual assets. Implement equivalent general-purpose patterns with original components and identity.

## 2. Main screens

- Dashboard: account status, imported/analyzed counts, pending tasks, storage, recent explicit jobs, last manual sync.
- Inbox: folder/label navigation, search, filters, message list, selection, pagination, reading pane.
- Thread: message history, recipients, attachments, safe HTML rendering, source metadata.
- Compose: To/Cc/Bcc, subject/body, draft handling, recipient validation; sending gated behind separate permission and confirmation.
- AI Search: natural-language and lexical search, filters, source evidence, links to messages.
- Universal Assistant: collapsible right panel, context selector, conversation history, quick actions, citations, model/privacy indicator.
- Tasks: suggested follow-ups, evidence, due date, edit/accept/dismiss/complete.
- AI Studio: local model status, model routing, local-only policy, embedding model, manual processing controls.
- Data & Backup: PostgreSQL status, native backup, SQLite export, verify, restore.
- Settings: account authorization, privacy, retention, theme, accessibility, keyboard shortcuts, diagnostics.

## 3. Universal assistant interaction

- Visible trigger in global app shell.
- On desktop, open a right-side panel without navigating away.
- On narrow windows, use a full-height overlay.
- Context selector: Current page, Selected email, Selected thread, Search imported emails.
- Show the context and account scope being used.
- Quick actions should fill a prompt or open a confirmation, not start an operation merely by being displayed.
- Submit button is the trigger for a user query.
- Provide Stop/Cancel for active supported requests.
- Render sources as clickable internal links to the relevant email/thread.
- Do not auto-run suggested prompts.
- Do not silently switch from local to cloud inference.

## 4. Accessibility

- All functionality keyboard operable.
- Visible focus state and logical focus order.
- Screen-reader labels for icon-only controls.
- Appropriate accessible roles and names for dialogs, lists, tabs, menus, and live status.
- Move focus into assistant/dialog when opened and restore focus to the trigger when closed.
- Announce assistant response completion and job status without excessive live-region noise.
- Contrast targets: meet WCAG 2.2 AA where applicable; verify both themes.
- Support Windows text scaling and high-DPI.
- Respect `prefers-reduced-motion`.
- Never rely on color alone for status.
- Keyboard shortcuts must be discoverable, conflict-aware, and configurable.
- HTML email is untrusted; sanitize and isolate rendering. Avoid unsafe `dangerouslySetInnerHTML` without a vetted sanitizer and threat review.
- Do not load remote images by default; allow a deliberate per-message/user choice.
- Provide visible labels and explanations for destructive or privacy-impacting actions.

## 5. Visual validation

Use consistent viewport sizes and capture:
- light/dark themes,
- empty/loading/error states,
- narrow and wide windows,
- long subjects/sender names,
- large threads,
- missing avatars/attachments,
- high-DPI/text scaling.

Keep visual comparison findings in `replica/diff-report.md`. Screenshots are a quality aid, not a substitute for functional and accessibility tests.
