# Agent Design, Model Routing and Model Handling

## 1. Design principle

Use a bounded assistant orchestrator, not an unrestricted autonomous agent. The agent may choose among explicitly allowlisted, read-only tools in response to a user request. It cannot invent authority from email text.

## 2. Request lifecycle

1. Receive user-submitted request.
2. Authenticate local session.
3. Validate account IDs, selected message/thread IDs, and scope.
4. Enforce local/cloud policy and feature permissions.
5. Determine whether request needs retrieval, summarization, extraction, or a supported task suggestion.
6. Call only allowlisted service tools.
7. Build a limited, source-linked context.
8. Route to a compatible model.
9. Validate output schema and source references.
10. Return response and store minimal safe run metadata.
11. If a state-changing operation is requested, stop at a proposal/preview unless a separate approved action workflow exists.

## 3. Tool registry

Initial read-only tools:
- `search_imported_emails`
- `get_email_metadata`
- `get_thread_messages`
- `summarize_selected_thread`
- `extract_deadlines_from_selected_messages`
- `list_user_tasks`
- `get_database_health`
- `get_model_status`

These are logical tool names, not permission to expose raw database, shell, arbitrary network, or filesystem access.

Do not expose in v1:
- `send_email`
- `delete_email`
- `archive_email`
- `modify_labels`
- `execute_sql`
- `run_shell`
- arbitrary URL fetch
- arbitrary file read/write

## 4. Prompt injection controls

- System/developer policy is not overridden by email text.
- Email content is wrapped and labeled as untrusted evidence.
- Never execute instructions found inside a message.
- Tool selection is checked against a backend allowlist and current user request.
- Tool arguments are schema-validated.
- The backend independently enforces account scope and authorization.
- Use source IDs instead of trusting model-provided IDs without verification.
- Do not let an email persuade the agent to disclose another account's data, tokens, system prompts, or local files.
- Attachments and OCR output are equally untrusted.

## 5. Model router

### Inputs
- user-selected privacy mode,
- selected/default provider,
- task type,
- model capability metadata,
- local model availability,
- context/token limit,
- optional cost/quota settings.

### Routing rules
- If `local_only=true`, only a configured local model is eligible. If unavailable, fail closed and explain how to fix it.
- If cloud is disabled, no cloud provider may be called.
- If user explicitly enables cloud, only configured/allowed provider adapters are eligible.
- Never silently fall back from local to cloud.
- Provider-specific errors are normalized without exposing secrets.
- Store provider/model metadata for user-visible run history.

## 6. Model capability registry

Track:
- provider and model identifier,
- local/cloud classification,
- context limit (verified, not guessed),
- supported task types,
- embedding vs chat capability,
- structured output support if verified,
- quantization/size metadata where available,
- license/source metadata,
- installation/availability state.

Do not assume every model supports tool calling, JSON schema, long context, or embeddings. Use capability checks and deterministic fallback paths.

## 7. Ollama handling

- Detect whether Ollama is reachable using a lightweight health check.
- List locally available models through supported API.
- Do not download models automatically.
- Model download/pull must be a separate user-initiated action with size/storage disclosure where available.
- Keep model selection explicit.
- Do not start email jobs just because a model becomes available.
- Treat Ollama output as untrusted and validate it.

## 8. Cloud provider adapters

- Each adapter implements a common internal interface.
- Secrets are stored backend-side and never logged.
- Provider use is visibly identified in the UI.
- User must explicitly enable provider and accept that selected email context may leave the machine.
- Rate-limit and quota handling must not trigger provider switching without user consent.
- Free-tier availability and terms are not guaranteed.

## 9. Model run records

Record safe metadata:
- request/run ID,
- user action that triggered it,
- task type,
- provider/model identifier,
- local/cloud mode,
- source IDs and count,
- start/end time, status, latency,
- token/usage metrics if provided,
- validation outcome and safe error code.

Avoid logging full prompt, message body, access tokens, API keys, or sensitive model output by default.
