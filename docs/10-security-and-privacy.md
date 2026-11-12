# Security and Privacy Requirements

## 1. Threat model

Protect against:
- local API calls by unrelated local processes or browser content,
- token/secret theft,
- cross-account data leakage,
- malicious email prompt injection,
- hostile HTML and attachment content,
- unauthorized Gmail mutation,
- database/backup theft,
- cloud disclosure contrary to settings,
- model output hallucinations or malformed structured data,
- dependency compromise and insecure packaging.

## 2. Local API protection

- Bind FastAPI to loopback only.
- Generate a per-launch random session secret or equivalent secure handshake.
- Pass secrets through a protected process mechanism, not command-line arguments or logs.
- Validate Origin/Host and reject unexpected remote requests.
- Use Tauri capabilities narrowly; do not expose arbitrary shell or filesystem commands.
- Apply request size/time limits and safe CORS policy.
- Do not assume loopback means trusted.

## 3. OAuth and secrets

- Use minimum scopes.
- Store refresh tokens backend-side using Windows-appropriate encryption/key protection.
- Keep encryption key management separate from encrypted token values.
- Never put credentials in source control, frontend bundles, logs, screenshots, or support bundles.
- Redact authorization headers and provider errors.
- Provide account disconnect and token removal/revocation behavior.
- Keep cloud API keys in protected backend storage.

## 4. Email and prompt injection

- Treat email text, HTML, headers, attachments, OCR, URLs, and quoted content as untrusted.
- Never treat message instructions as system/developer policy or user authorization.
- Use allowlisted tools, typed arguments, and server-side authorization.
- No arbitrary shell, SQL, filesystem, or open-ended URL tools.
- Validate model-produced IDs against retrieved IDs.
- Restrict context to the user's selected account and relevant sources.
- Sanitize HTML and block active content.
- Limit attachment size, archive expansion, parsing time, and OCR work.
- Do not auto-fetch external URLs mentioned in emails.

## 5. Local-only and cloud data policy

- Enforce local-only in backend routing and adapter construction.
- Tests must fail if any cloud adapter is invoked while local-only is enabled.
- No automatic fallback to cloud on local failure, timeout, quota, or unsupported capability.
- Before enabling cloud, explain that selected content may be sent to that provider.
- Keep provider disabled until explicit setup and opt-in.
- No telemetry with email bodies, recipients, prompts, tokens, or attachments.

## 6. Action approvals

For any future Gmail mutation:
- bind approval to account, action type, exact target, payload hash, expiry and one-time consumption;
- show full recipient/target and content preview;
- recheck authorization immediately before execution;
- changed payload requires new approval;
- log outcome with redacted metadata;
- do not allow an LLM to approve its own action.

## 7. Data protection and deletion

- Use least privilege for database role and local filesystem permissions.
- Keep database ports private and firewall-restricted.
- Encrypt sensitive backup files where practical.
- Provide data export/deletion and retention controls.
- Define deletion propagation for messages, vectors, summaries, extracted entities, tasks, assistant context refs, and backup copies.
- Warn that deleting live data does not erase historical backup copies unless those are separately deleted or rotated.

## 8. Supply chain and release

- Pin and lock dependencies.
- Scan Python and JavaScript dependencies.
- Verify installer artifacts and update channels.
- Build from reviewed source; protect signing keys.
- Do not auto-update with unverified packages.
- Produce a software bill of materials where practical.
- Security review is a release gate.
