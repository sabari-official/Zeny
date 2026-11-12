# AI Architecture

## 1. Goals

Use AI to understand and retrieve user-authorized email data while keeping processing explicit, evidence-grounded, cost-conscious, and policy-controlled.

## 2. Pipeline

```mermaid
flowchart LR
    User[User submits request]
    Scope[Validate account and context scope]
    Intent[Classify request / choose bounded operation]
    Retrieve[SQL filters + FTS + vector retrieval]
    Context[Build bounded context with source IDs]
    Route[Model router checks privacy/capability]
    Model[Ollama or explicitly enabled cloud model]
    Validate[Validate structured output and citations]
    Response[Answer with evidence and uncertainty]
    Audit[Redacted model run record]

    User --> Scope --> Intent
    Intent --> Retrieve --> Context --> Route --> Model --> Validate --> Response
    Route --> Audit
    Validate --> Audit
```

## 3. Supported v1 capabilities

- Thread and message summaries.
- Classification and prioritization suggestions.
- Extraction of people, organizations, dates, deadlines, requests, commitments, and project references.
- Natural-language search over imported emails.
- Follow-up task suggestions.
- Draft assistance if implemented, without sending.
- Explain search results and summarize changes across explicitly selected imported records.

## 4. Retrieval

Use hybrid retrieval:
1. Apply account and permission filters first.
2. Apply explicit user filters such as date, sender, labels, and selected thread.
3. Run PostgreSQL full-text search.
4. Run vector similarity search with pgvector when embeddings exist.
5. Combine/rerank results using a documented scoring strategy.
6. Build context with source IDs and bounded excerpts.
7. Return source references with the answer.

Do not use vector similarity to bypass account filters. Vector rows must be scoped to account and message IDs. Retrieval must support a deterministic lexical fallback if the embedding model is unavailable.

## 5. Grounding

- Every extracted date/deadline should include the exact source message and evidence excerpt.
- Distinguish explicit dates from inferred dates.
- Do not infer a deadline from vague wording without marking it as an inference.
- If evidence is absent or conflicting, say so.
- Store model name, model/provider version when available, prompt/schema version, source IDs, and validation outcome.
- Avoid storing full prompts or raw email excerpts in logs by default.

## 6. Embeddings and indexing

- Embedding/indexing is an explicit user-started operation.
- Choose one embedding model initially to control storage and compatibility.
- Store embedding model identifier/version and vector dimensions.
- Changing embedding model requires a migration/reindex plan and explicit user action.
- Indexing must be idempotent and scoped to selected messages.
- Deleting an email must have a defined effect on its embeddings, summaries, entities, and task references.

## 7. Memory

Separate:
- user settings/preferences,
- assistant conversation history,
- derived summaries/extractions,
- source email content.

Memory must be reviewable, editable/deletable, and retention-controlled. Do not store a shadow copy of the whole mailbox as unbounded memory. Never let memory override authorization or user settings.

## 8. Failure behavior

- If Ollama is unavailable, show a clear error and offer a user-controlled retry or explicit provider change.
- Do not silently fall back to cloud.
- If model output fails schema validation, retry only within a bounded user-started request or report failure; do not perform an unbounded retry loop.
- If citations cannot be validated, do not present the answer as source-backed.
- Do not execute model-generated SQL.
