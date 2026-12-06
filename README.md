<p align="center">
  <img src="apps/desktop/public/zeny-hero.png" alt="Zeny, Beyond the Inbox" width="680" />
</p>

<h1 align="center">Zeny</h1>

<p align="center">
  A Windows Gmail workspace with local-first AI assistance.
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#how-ai-works">How AI works</a> ·
  <a href="#development">Development</a>
</p>

---

Zeny brings Gmail, mailbox search, summaries, and an evidence-grounded assistant into a Windows desktop app. It can organize imported mail, help find relevant messages, answer questions with email references, and suggest drafts or follow-up tasks. The user stays in control of sending and mailbox changes.

## Features

- **Gmail accounts:** Connect accounts through Google OAuth and keep mailbox data scoped by account.
- **Inbox and threads:** Browse conversations, labels, categories, and subcategories. Search, sort, and filter mail, including unread, urgent, reply-needed, action-required, and suspicious messages.
- **Email intelligence:** Generate summaries and classify messages by topic, intent, and priority. Surface urgency, reply, and action signals.
- **Mailbox assistant:** Ask questions about selected accounts or messages. Search combines keywords, full-text indexes, and semantic similarity, then returns answers with references to relevant emails.
- **Drafting:** Generate or refine a draft with AI. Sending requires a separate user confirmation tied to the exact message content.
- **Follow-up tasks:** Extract task proposals and possible deadlines from email text, retain date evidence, and let the user manage task status.
- **Reading and attachments:** View sanitized email HTML, inspect attachment metadata, retrieve attachments, and export calendar events when available.
- **Briefings and notifications:** Review executive mail briefings and desktop notification summaries.
- **Desktop controls:** Use keyboard navigation, theme and display settings, account status, job status, backups, and audit history.

## Architecture

<p align="center">
  <img src="assets/branding/zeny-architecture.svg" alt="Zeny architecture: Tauri desktop, React interface, local FastAPI sidecar, Gmail, Ollama, optional Gemini, and SQLite storage" width="100%" />
</p>

### Application layers

1. **Desktop shell:** Tauri 2 and Rust create the Windows application window, start and supervise the Python sidecar, and provide native desktop integration.
2. **Interface:** React, TypeScript, and Vite implement the inbox, reading pane, assistant, task drawer, compose flow, notifications, and settings.
3. **Local API:** Python, FastAPI, and Pydantic handle Gmail authorization, mailbox operations, AI orchestration, retrieval, task proposals, approvals, and database access. The UI communicates with the API over loopback HTTP using a per-launch session credential.
4. **Persistence:** The packaged desktop app stores data in profile-local SQLite with WAL and FTS5 full-text search. The backend also supports PostgreSQL full-text search and pgvector when configured with a PostgreSQL database URL.
5. **Connected services:** The backend accesses Gmail through the authorized account. Ollama provides local model inference. Gemini is an optional cloud route for interactive requests when cloud use is enabled.

### Mail processing flow

1. The user authorizes a Gmail account.
2. The user starts an import or sync. Zeny fetches messages through the Gmail API, parses them, sanitizes HTML, and stores normalized threads, messages, recipients, and attachment metadata.
3. Eligible messages enter an asynchronous enrichment queue. The worker processes them gradually and can wait when the computer is under CPU or memory pressure, or while interactive Ollama work is active.
4. AI enrichment adds categories, summaries, intent, priority, and action signals. If model inference is unavailable or returns unusable output, rule-based fallbacks provide basic results.
5. The worker can create local embeddings for selected messages. The assistant later uses those embeddings alongside keyword and full-text search to find relevant evidence.

## How AI works

Zeny uses pre-trained models for inference. The repository does not contain a model-training or fine-tuning pipeline.

```mermaid
flowchart LR
  subgraph enrichment[Background email enrichment]
    mail[Imported email] --> queue[Async worker queue]
    queue --> local[Local Ollama chat model]
    local --> result[Structured classification and summary]
    local -. unavailable or invalid output .-> rules[Python rule fallback]
    rules --> result
    result --> saved[Save signals with email]
  end

  subgraph assistant[Interactive mailbox assistant]
    question[User question and selected accounts] --> retrieval[Account-scoped hybrid retrieval]
    retrieval --> evidence[Relevant email evidence]
    evidence --> router{Privacy-aware model route}
    router -->|local_only| ollama[Local Ollama model]
    router -->|online enabled for request| gemini[Optional Gemini model]
    ollama --> answer[Cited answer or action proposal]
    gemini --> answer
    answer --> review[User reviews proposed action]
    review -->|confirm exact send| send[Send through Gmail]
  end

  classDef local fill:#102b36,stroke:#4cc8b8,color:#e9fffb;
  classDef external fill:#2b2440,stroke:#b69aff,color:#f8f2ff;
  class local,ollama,queue,rules,saved local;
  class gemini external;
```

### 1. Email enrichment

The enrichment worker passes email details, such as sender, subject, and body text, to the email-intelligence service. A prompt requests structured results, including category, subcategory, summary, intent, priority, urgency, reply-needed, and action-required signals. The backend stores the usable results with the email. The UI can then show and filter on those signals.

The background worker is configured to keep mailbox enrichment on the local route. If a model is unavailable or its response cannot be used, Python heuristics act as a fallback. The frontend also has keyword-based classification for messages without a recognized stored category. These fallbacks are rule-based, not trained classifiers.

### 2. Search and evidence retrieval

When the user asks a question, the backend validates the selected Gmail accounts and searches only those accounts. Retrieval combines:

- Keyword matching, with weighted matches across sender, subject, and body text
- Full-text search with SQLite FTS5 or PostgreSQL full-text search
- Semantic search using local Ollama embeddings when the model and stored vectors are available

Zeny sends a bounded set of matching email excerpts, source identifiers, and the user's question to the chat model. This pattern is called retrieval-augmented generation (RAG): retrieve relevant documents first, then ask the model to answer from that evidence.

### 3. Grounded assistant answers

The assistant prompt tells the model to answer from the supplied email evidence, cite supporting messages, treat email content as untrusted data, and avoid inventing facts or deadlines. The API checks whether the answer refers to retrieved sources and reports uncertainty when evidence is missing or citations appear unrelated. If inference fails, a deterministic synthesis can still present matching messages.

These checks make responses easier to inspect; they do not guarantee that every generated sentence is correct. Users should verify important information against the cited email.

### 4. Drafts and action proposals

The model can help write or polish a reply and can return proposals such as creating a task. Zeny presents these as suggestions for the user. The assistant does not independently send mail. Sending uses a separate backend approval flow that checks confirmation against the exact normalized message payload and allows that approval to be consumed once.

Task extraction also includes deterministic patterns for action phrases and possible deadlines. When it finds a due date, Zeny stores the text evidence used to derive it; new task items begin as suggestions.

### Models in the code

| Role                   | Model or service                                                                          | Purpose                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Local chat and writing | Ollama, default `llama3.2:1b`; `qwen2.5:1.5b` is also registered                      | Assistant responses, email enrichment, and draft generation                  |
| Local embeddings       | Ollama `nomic-embed-text`                                                               | Email and query vectors for semantic retrieval                               |
| Optional online chat   | Registered Gemini models, including `gemini-2.5-flash` and `gemini-flash-lite-latest` | Interactive inference when the app and request allow cloud use               |
| Fallback logic         | Python and TypeScript rules                                                               | Basic classification and task/date extraction if model output is unavailable |

The model router blocks cloud models in `local_only` mode and does not silently send a failed local request to a cloud model. Gmail integration still communicates with Google's Gmail API; local-first describes the packaged data store and default AI path, not offline Gmail access.

## Privacy and action boundaries

- The packaged backend binds to loopback and authenticates protected API requests with a per-launch session credential.
- OAuth credentials are encrypted by the backend, with OS credential-store support where available.
- Email HTML is sanitized before display, and retrieved email content is treated as untrusted input in assistant prompts.
- Database queries and assistant retrieval are scoped to authorized accounts.
- AI-generated drafts and task ideas remain proposals. Sending requires explicit user confirmation; other Gmail changes are user initiated.
- Audit and model-run records store operational metadata rather than email bodies.

These describe controls present in the code. They are not a security certification.

## Technology stack

| Layer              | Technologies                                                      |
| ------------------ | ----------------------------------------------------------------- |
| Desktop            | Tauri 2, Rust, Windows WebView2                                   |
| Frontend           | React 18, TypeScript, Vite, Tailwind CSS, Zustand, TanStack Query |
| Backend            | Python 3.11+, FastAPI, Pydantic, SQLAlchemy async, Alembic        |
| Data and retrieval | SQLite, FTS5; optional PostgreSQL, full-text search, pgvector     |
| Email              | Gmail API, Google OAuth libraries                                 |
| AI                 | Ollama, optional Gemini adapter, `nomic-embed-text`             |

## Development

Zeny targets Windows 10/11. Development requires Python 3.11+, Node.js/npm, Rust/Cargo, and the WebView2 runtime.

### 1. Install backend dependencies

From the repository root:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Install frontend dependencies

```powershell
npm --prefix apps/desktop install
```

### 3. Configure local development

Copy `.env.example` to `.env`. For a local SQLite setup, set:

```dotenv
APP_DATA_DIR=./data
DATABASE_URL=sqlite+aiosqlite:///./data/zeny_mailbox.db
AI_PRIVACY_MODE=local_only
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_CHAT_MODEL=llama3.2:1b
OLLAMA_EMBEDDING_MODEL=nomic-embed-text
```

Configure a Google OAuth desktop client and point `GOOGLE_OAUTH_CLIENT_CONFIG_PATH` to its local credentials file. Keep OAuth credentials, API keys, and `.env` out of version control. To use local AI, install Ollama and pull the models you plan to use, for example `ollama pull llama3.2:1b` and `ollama pull nomic-embed-text`. Cloud inference requires an API key and `AI_PRIVACY_MODE=cloud_allowed`.

### 4. Run the desktop app

From the repository root:

```powershell
npm --prefix apps/desktop run tauri:dev
```

### Build the Windows installer

```powershell
npm --prefix apps/desktop run tauri:build
```

## Project structure

```text
apps/desktop/   React + TypeScript desktop interface
backend/        FastAPI application, services, models, migrations, and tests
src-tauri/      Tauri and Rust desktop shell
schemas/        API JSON schemas
scripts/        Windows development and packaging scripts
assets/         Project branding assets
```

## License

Zeny is licensed under the [Apache License 2.0](LICENSE).
