---
name: Zeny - Beyond the Inbox
description: High-craft calm executive desktop instrument for local-first email intelligence
colors:
  primary: "#2563eb"
  primary-hover: "#1d4ed8"
  primary-foreground: "#f8fafc"
  neutral-bg: "#f8fafc"
  neutral-fg: "#181c24"
  neutral-dark-bg: "#0a0f1d"
  neutral-dark-fg: "#f8fafc"
  muted-bg: "#e2e8f0"
  muted-fg: "#64748b"
  border-line: "#e2e8f0"
  card-bg: "#ffffff"
  card-dark-bg: "#0d1527"
  status-urgent: "#dc2626"
  status-reply: "#2563eb"
  status-action: "#16a34a"
typography:
  display:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  headline:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0em"
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.025em"
rounded:
  sm: "4px"
  md: "8px"
  lg: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.neutral-fg}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  input-field:
    backgroundColor: "{colors.neutral-bg}"
    textColor: "{colors.neutral-fg}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  card-surface:
    backgroundColor: "{colors.card-bg}"
    textColor: "{colors.neutral-fg}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: Zeny - Beyond the Inbox

## Overview

**Creative North Star: "The Obsidian Dispatch"**

Zeny is built as an executive-grade precision desktop instrument for processing high-volume communications with zero distraction. The interface deliberately eschews theatrical AI gradients, neon glows, and decorative ornamentation in favor of crisp typography, structural hairline dividers, and disciplined spatial rhythm.

Information density is tuned for rapid triage: compact email rows, clear typographic contrast between read and unread messages, and immediate visual indication of verified action items. The AI presence is quiet and deferential—surfacing contextual briefings, summaries, and proposed follow-ups only when summoned, rather than competing for visual dominance.

**Key Characteristics:**
- **Restrained Executive Palette:** Deep carbon obsidian and cool paper grounds punctuated by single-origin cobalt accents and semantic status indicators.
- **Hairline Precision:** Flat tonal elevation grounded by crisp 1px borders rather than heavy blur shadows.
- **Calm Density:** High information throughput with generous tap/click targets and robust keyboard accessibility.
- **Zero AI Theatrics:** Banned purple-violet gradients and glowing neon meshes; intelligence is signaled through structured data, evidence pills, and clean typography.

## Colors

The palette is engineered for prolonged desktop focus across both light and dark environments, prioritizing high legibility and calm contrast.

### Primary
- **Cobalt Ink** (#2563eb / dark: #3b82f6): Used sparingly for primary interactive buttons, active navigation selections, and verified focus rings.

### Neutral
- **Paper Canvas (Light)** (#f8fafc): Clean, neutral off-white surface minimizing eye strain during daytime reading.
- **Void Midnight (Dark)** (#0a0f1d): Deep, slate-infused dark ground preventing high-contrast glare.
- **Carbon Foreground** (#181c24 / dark: #f8fafc): High-contrast ink for body copy, subjects, and primary headings.
- **Graphite Slate** (#64748b / dark: #94a3b8): Secondary text, timestamps, sender addresses, and quiet metadata.
- **Hairline Border** (#e2e8f0 / dark: #232c3d): 1px structural boundary dividing panels, rows, and cards.

### Semantic Status
- **Critical Urgency** (#dc2626): Reserved exclusively for urgent, time-sensitive emails.
- **Action Required** (#16a34a): Confirmed tasks, verified safe states, and accepted follow-ups.
- **Awaiting Reply** (#2563eb): Threads requiring outbound correspondence.

### Named Rules
**The Rarity Rule.** Primary cobalt accent is limited to ≤8% of any viewport. If everything glows, nothing is important.
**The No-AI-Gradient Rule.** Purple-to-cyan gradients and pulsing aura meshes are strictly forbidden. AI functionality is communicated through structured cards and clear typography.

## Typography

**Display & Body Font:** Apple System / Segoe UI Variable (`-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`)
**Monospace Font:** Cascadia Code / Segoe UI Mono (`"Cascadia Code", "Segoe UI Mono", Menlo, Consolas, monospace`)

**Character:** Neutral, razor-sharp system typography engineered for maximum legibility at compact desktop scales.

### Hierarchy
- **Display** (700, 1.75rem / 28px, line-height 1.25): Executive briefing headings and intro screens.
- **Headline** (600, 1.25rem / 20px, line-height 1.3): Modal titles and major drawer headers.
- **Title** (600, 0.875rem / 14px, line-height 1.4): Email subject lines, account selectors, card titles.
- **Body** (400, 0.8125rem / 13px, line-height 1.5): Email snippet previews, assistant conversation, message bodies.
- **Label** (600, 0.6875rem / 11px, line-height 1.2, uppercase/tracked): Badges, category tags, timestamp markers.

### Named Rules
**The Unread Contrast Rule.** Unread messages use bold title typography with full carbon foreground; read messages shift to normal weight with graphite slate snippets.
**The Monospace Evidence Rule.** Task confidence ratings, timestamps, IDs, and raw citations must render in monospace figures.

## Layout

Zeny utilizes an ergonomic 3-pane desktop workspace tailored for 1280x800 desktop windows with a hard minimum width of 960px:
- **Navigation Sidebar (Left):** 256px expanded (w-64) or 72px collapsed (w-18), hosting account scopes, category folders, and quick filters.
- **Message List (Center):** Virtualized message stream (`@tanstack/react-virtual`) spanning 360px–480px in split view or full width in list-only view.
- **Reading Pane (Right):** Fluid remaining viewport displaying sanitized message threads, attachment trays, and draft actions.
- **Overlay Drawers (Right):** 420px–440px right-docked sliding drawers for Assistant, Tasks, and Brain Console with backdrop dimming and ESC key dismissal.

## Elevation & Depth

Surfaces are flat-by-default, relying on 1px hairline boundaries (`border-border`) and subtle 2-3% background tonal shifts rather than heavy cast shadows.

### Shadow Vocabulary
- **Drawer Float** (`box-shadow: -4px 0 24px rgba(0, 0, 0, 0.15)`): Applied exclusively to sliding overlay drawers to separate them from the email workspace.
- **Dropdown Overlay** (`box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)`): Applied to account switchers and filter popups.

### Named Rules
**The Flat-By-Default Rule.** Content cards and list rows rest flat on the canvas. Shadows appear only on floating overlays (modals, drawers, dropdowns).

## Shapes

Form geometry favors subtle, rounded corners that feel friendly yet professional:
- **Panels & Viewport Shell:** Sharp 0px outer viewport with internal 12px (`rounded-xl`) interactive containers.
- **Buttons & Inputs:** 8px (`rounded-lg`) corner radius with consistent 1px borders.
- **Badges & Category Pills:** 9999px (`rounded-full`) pill shape for tags, status indicators, and account dots.

## Components

### Buttons
- **Shape:** Rounded-lg (8px radius)
- **Primary:** Cobalt background (#2563eb) with white text, 8px 16px padding. Active state scales down by 0.98.
- **Ghost / Icon:** Transparent background with subtle hover background (`hover:bg-black/5 dark:hover:bg-white/10`), 36x36px bounding box.

### Inputs / Search Bar
- **Style:** Pill or 12px rounded container with subtle border (`border-border`), placeholder in graphite slate.
- **Focus:** 2px ring in primary cobalt (`outline: 2px solid #2563eb; outline-offset: 2px`).

### Email Rows
- **Structure:** 48px fixed height virtual row. Left avatar/unread dot, middle sender + subject + snippet, right labels + timestamp.
- **Hover/Selected:** Selected state displays 2px left accent border and 4% tint overlay.

### Action Drawers
- **Style:** Fixed right-side panel, 420px width, hairline left border, slide-in animation (200ms cubic-bezier(0.16, 1, 0.3, 1)).

## Do's and Don'ts

### Do:
- **Do** use semantic CSS variables (`bg-background`, `text-foreground`, `border-border`) across all components instead of raw hex values.
- **Do** respect `prefers-reduced-motion` by providing instant state transitions when motion reduction is requested.
- **Do** ensure all interactive icon buttons provide an `aria-label` or visible label for screen readers.
- **Do** maintain a minimum 4.5:1 contrast ratio for all secondary metadata text against the active background.

### Don't:
- **Don't** use purple, violet, or cyan gradients to signify AI functionality.
- **Don't** use Google Material Blue (#0B57D0) as a hardcoded accent; use the design token `{colors.primary}` (#2563eb).
- **Don't** allow overlay drawers to open without keyboard trap and ESC dismiss handling.
- **Don't** introduce shadows on flat list items or reading pane containers.

