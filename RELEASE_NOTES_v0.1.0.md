# Release Notes: Zeny — Beyond the Inbox (v0.1.0)

**Version:** `0.1.0`  
**Date:** November 14, 2026  
**Platform:** Windows 10 / 11 (x64)  
**Architecture:** Tauri v2 Native Shell + PyInstaller FastMCP/Uvicorn Python Sidecar + React 18 / Tailwind CSS  
**Design System:** The Obsidian Dispatch (`DESIGN.md`)

---

## Highlights

Zeny v0.1.0 is the inaugural production release of the local-first, privacy-respecting executive email client. Designed according to "The Obsidian Dispatch", Zeny replaces cognitive email fatigue with distilled, verified intelligence.

### 1. Executive Daily Briefing
- **Unboxed Intelligence Dossier:** Replaces container clutter with typography-driven hierarchy (`EXECUTIVE DISPATCH`, `VERIFIED ANALYSIS`).
- **Tri-Fold Triage Grid:** Automatically analyzes and organizes your inbox into **Urgent Inquiries**, **Pending Commitments**, and **Inactive Threads**.
- **Evidence Verification:** Direct clickable links to backing email threads with account scoping.

### 2. High-Density Email Stream Ledger
- **Cobalt Ink Unread Pip:** Clear visual contrast without loud banner fills.
- **Single Priority Badge Policy:** Eliminates badge soup by surfacing only the dominant operational priority (`[FILTERED]`, `[URGENT]`, `[REPLY DUE]`, `[ACTION]`, or `[CATEGORY]`).
- **Tabular Monospace Timestamps:** Aligned, scannable reading cadence.

### 3. Reading Pane & Safe Sandbox
- **SafeHtmlViewer Sandbox:** Sanitizes untrusted HTML using Bleach/DOMPurify with an instantaneous Plain Text toggle.
- **Executive Synthesis:** AI-generated summary and suggested quick replies with full keyboard and click controls.
- **One-Click Action Triggers:** Quick reply generation and commitment tracking.

### 4. Commitment Inspector (Tasks Drawer)
- **Active Counter Pill:** Live tracking of open action items (`03 ACTIVE`).
- **Due Date Evidence:** Monospace timestamps and direct thread navigation for every extracted commitment.

### 5. Keyboard Navigation & Accessibility
- **Global Shortcuts Overlay:** Press `?` anywhere to inspect full navigation, triage, and intelligence keybindings.
- **Navigation:** `j` / `k` (ledger navigation), `Enter` (open thread), `Escape` (clear focus).
- **Triage:** `e` (archive), `s` (star/unstar), `#` (trash), `!` (spam).
- **Intelligence:** `c` (compose), `a` (AI assistant), `t` (commitments inspector), `/` (search).

### 6. Privacy & Security
- **Local-First Processing:** FastMCP and local Uvicorn sidecar manage encryption, SQLite caching, and token storage locally.
- **Explicit User Confirmation:** AI-drafted replies and outbound emails require explicit human consent prior to dispatch.
- **Encrypted Credentials:** Fernet-encrypted OAuth tokens with account-level isolation.

---

## Distribution Assets & Checksums

| Asset | File Size | SHA-256 Checksum |
| :--- | :--- | :--- |
| **`Zeny_0.1.0_x64-setup.exe`** | 54.03 MiB (56,656,597 bytes) | `40B17B76ACCD4FF7903F191881DCE57E320764C305F56242FD5A49F7D85CA179` |
| **`Zeny.exe`** | 14.59 MiB (15,303,680 bytes) | `028672A921A52AD8325140A09B38173800343FC8BC7F30F27BE52319E9AE513B` |

---

## Verification & Quality Gates

- **Vitest Frontend Suites:** `20 / 20 passed` (6 suites).
- **Pytest Backend Suites:** `94 / 94 passed` across 17 modules.
- **TypeScript Typecheck:** `tsc --noEmit` exited `0`.
- **Impeccable Anti-Pattern Detection:** `[]` (0 anti-patterns detected).
- **Sidecar Binary:** Compiled with PyInstaller standalone (53 MB) with all Uvicorn, Bleach, and FastAPI dependencies bundled.

---

## Installation & Getting Started

1. Download and run `Zeny_0.1.0_x64-setup.exe`.
2. Follow the NSIS setup wizard (installs to `%LOCALAPPDATA%\Programs\Zeny` with Start Menu & Desktop shortcuts).
3. Launch Zeny and authenticate your Gmail account via secure OAuth.
4. Use `?` at any time to explore keyboard shortcuts.

