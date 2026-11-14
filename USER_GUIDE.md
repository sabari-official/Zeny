# Zeny: Commercial Product User Guide

**Product:** Zeny — Beyond the Inbox  
**Philosophy:** The Obsidian Dispatch (`DESIGN.md`)  
**Version:** 0.1.0 (Windows Production Release)

---

## 1. Introducing Zeny

Welcome to **Zeny**. Unlike traditional email clients that subject you to cognitive fatigue, infinite unread counters, and generic card-based dashboard widgets, Zeny is built as a high-density, privacy-first **intelligence dispatch**.

Zeny treats your mailbox as a structured ledger of commitments and communications:
- **Instantaneous Triaging:** Filtered, prioritized, and grouped by executive urgency.
- **Privacy Guaranteed:** AI processing is local-first. Cloud inference requires your explicit permission.
- **Human-in-the-Loop:** No email is ever sent, deleted, or mutated without your conscious, explicit confirmation.
- **Sandboxed Security:** Untrusted HTML emails cannot execute scripts, load cross-site exploits, or trigger remote trackers.

---

## 2. Getting Started & Account Connection

### Step 1: Initial Launch & Telemetry
When you launch Zeny for the first time, you will see the **Aura Intro Sequence**. This screen verifies your local database status, secure session secret, and local encryption keys.

### Step 2: Connect Your Google Account
1. In the left navigation sidebar, click **Add Account** (or open Settings).
2. Click **Connect Gmail via OAuth 2.0**.
3. A secure browser window opens directly to Google's authentication page.
4. Review the requested permissions:
   - Read email messages and metadata.
   - Send emails on your behalf (strictly with your explicit approval per draft).
   - Manage drafts and labels.
5. Click **Allow**. Your tokens are immediately encrypted with AES-128/Fernet keys on your local machine and stored in `%APPDATA%\com.santhosh.zeny\`.
6. Return to Zeny. Your account is active, and inbox synchronization begins.

---

## 3. The Executive Daily Briefing

At the top of your workspace sits the **Executive Daily Briefing**. 

Unlike decorative dashboards, the Executive Briefing is an unboxed, high-contrast intelligence digest synthesized from your last 72 hours of incoming mail:

- **Daily TL;DR:** A 2-sentence executive synthesis of your current inbox status and dominant priority.
- **Urgent Inquiries:** Direct links to messages requiring immediate reply, high-stakes executive decisions, or critical operational alerts.
- **Pending Commitments:** Extracted action items with associated due dates and evidence sentences.
- **Inactive / Background Threads:** Newsletters, automated transaction receipts, and bulk notifications quietly summarized so you don't need to open them.

---

## 4. The Email Stream Ledger

The central pane is the **Email Stream Ledger**—a high-density, tabular inbox designed for rapid scanning:

- **Cobalt Ink Unread Pip:** A high-contrast blue indicator (`bg-primary`) marks unread messages without screaming banner backgrounds.
- **Single Dominant Priority Badge:** To prevent visual clutter, each message displays only its single most critical operational signal:
  - `[FILTERED]`: Automated newsletters or promotions filtered out of your immediate attention.
  - `[URGENT]`: Explicit deadline, emergency, or high-priority correspondence.
  - `[REPLY DUE]`: Direct questions or inquiries awaiting your response.
  - `[ACTION]`: Requires a task, review, or approval.
  - `[CATEGORY]`: General categorization (Finance, Commerce, Updates).
- **Tabular Monospace Timestamps:** Exact receipt times rendered in aligned tabular monospace (`font-mono`) for quick chronological scanning.

---

## 5. The Reading Pane & Safe Sandbox

Selecting any message in the Ledger opens the **Reading Pane** in the right inspector:

### Executive Synthesis & Smart Replies
- **Executive Summary:** A 2-3 bullet point summary synthesized from the email body, highlighting what was requested, key dates, and core context.
- **Suggested Quick Replies:** Context-aware reply prompts that you can click or activate via keyboard. Clicking a suggested reply opens the Compose modal pre-populated with a polished draft.

### Security Sandbox (`SafeHtmlViewer`)
Email bodies from unknown or external senders frequently contain dangerous tracking pixels, malicious scripts, and malicious link redirects.
- **Formatted Sandbox:** By default, HTML is parsed through a strict whitelist sanitizer (Bleach & DOMPurify). Scripts, object tags, and embedded frames are eliminated.
- **Plain Text Toggle:** Click **View Plain Text** in the header to instantaneously strip all HTML styling, images, and formatting to inspect the raw message text safely.

---

## 6. The Commitment Inspector (Tasks Drawer)

Zeny continuously extracts action items from your communications and surfaces them in the **Commitment Inspector**:

1. Press **`t`** or click **Tasks** in the header to open the Commitment Inspector.
2. Every task contains:
   - The proposed **Action Title** (e.g. *"Review and sign vendor NDA"*).
   - **Due Date Evidence:** Monospace quote extracted directly from the email indicating the deadline.
   - **Source Thread:** Clickable link that immediately navigates to and highlights the backing email thread.
   - **Status Actions:** Toggle between *Pending*, *In Progress*, or *Completed*.

---

## 7. Composing & AI Outbound Drafting

Press **`c`** or click **Compose** in the sidebar to open the focused Compose window:

### The Human-in-the-Loop Safety Guarantee
Zeny enforces strict ethical AI boundaries:
- The AI can suggest text, draft replies, or polish your writing.
- **The AI can NEVER send an email on its own.**
- When you click **Send**, a final confirmation dialog explicitly presents the recipients, subject, and message content for your final sign-off.

---

## 8. Global Keyboard Navigation Reference

Zeny is built for power users. Press **`?`** anywhere in the application to bring up the Keyboard Shortcuts Overlay:

### Navigation
| Key | Action | Description |
| :--- | :--- | :--- |
| `j` / `↓` | Next Email | Move selection down the Ledger |
| `k` / `↑` | Previous Email | Move selection up the Ledger |
| `Enter` | Open Thread | Focus the selected thread in the Reading Pane |
| `Escape` | Clear Selection | Close drawers, modals, or clear active focus |

### Triage Actions
| Key | Action | Description |
| :--- | :--- | :--- |
| `e` | Archive | Archive the active email thread |
| `s` | Star / Unstar | Toggle favorite/star status |
| `#` | Move to Trash | Soft-delete message to trash folder |
| `!` | Report Spam | Flag sender and message as spam |

### Intelligence & Tools
| Key | Action | Description |
| :--- | :--- | :--- |
| `c` | Compose | Open a fresh message composer |
| `a` | AI Assistant | Toggle the universal AI assistant drawer |
| `t` | Tasks | Open the Commitment Inspector |
| `/` | Search | Focus the omnibox search input |
| `?` | Shortcuts Help | Toggle the keyboard shortcuts cheat-sheet |

---

## 9. Privacy Modes & AI Configuration

Open **Settings** → **AI Privacy Mode** to customize how AI runs on your system:

- **Local Only (Offline):** All inference and vector search run exclusively through your local Ollama daemon on your PC. No data ever leaves your machine. (Requires Ollama running on `http://127.0.0.1:11434`).
- **Cloud Allowed (Default):** Heavy semantic categorization and executive briefings use Google AI Studio's high-speed Gemini Flash models (`gemini-flash-latest` and `gemini-flash-lite-latest`) using your configured API key. Requests are politely paced at 4-second intervals to permanently stay within free-tier quotas.
- **Fail-Safe Heuristic Mode:** If you are offline, or if your cloud API quota is reached, Zeny's built-in rule engine automatically takes over, providing zero-latency categorization and summaries without throwing errors.
