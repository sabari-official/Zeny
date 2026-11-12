# Gmail Integration

## 1. Integration principles

- Use official Gmail API and OAuth 2.0 for installed applications.
- Follow current Google documentation for desktop OAuth, scopes, verification, testing users, quota, and token handling.
- Start with the minimum read-only scope needed for the chosen features.
- Account authorization and email import are separate operations.
- No Gmail push notifications or automatic sync in this product.

## 2. Account lifecycle

1. User clicks Connect Gmail.
2. App initiates OAuth through the approved installed-app flow.
3. User authorizes the requested scopes.
4. Backend validates OAuth result and stores credentials securely.
5. UI displays connected account and granted scope.
6. No mail is imported at this stage.
7. User separately selects Import Emails and confirms scope.

Disconnect:
- Stop future use of the credentials.
- Offer local-data retention vs deletion.
- Remove local credential material and advise/reliably invoke revocation where supported.
- Record an audit event without secrets.

## 3. Import

- User selects account, date range, labels/folders if applicable, and attachment policy.
- Show estimated scope if the API can provide it without triggering a hidden import.
- Require confirmation.
- Create a durable job with an idempotency key.
- Use Gmail pagination and bounded page sizes.
- Upsert messages by `(gmail_account_id, gmail_message_id)`.
- Persist checkpoints and per-page progress.
- Handle 429/5xx and quota responses with bounded backoff inside the active user-triggered job.
- If the app closes, mark the job interrupted; do not resume until the user clicks Resume/Retry.

## 4. Incremental sync

- Trigger only from Sync Now.
- Use the Gmail history mechanism where supported and store a per-account history checkpoint.
- Detect invalid/expired checkpoints and explain the required recovery/resync.
- Do not create a timer, scheduler, poller, webhook, Gmail watch, or push notification handler.
- Do not automatically sync on app launch, account selection, inbox opening, or assistant query.

## 5. Message/thread model

Store:
- provider message ID and thread ID,
- internal date and headers needed for display/search,
- sender/recipient metadata,
- subject, snippet and selected body representation,
- labels and unread/star state where supported,
- attachment metadata and optional explicitly downloaded content,
- source account and import timestamps.

Preserve raw MIME only if required and justified; define retention and sanitization. Avoid duplicate attachment binary storage unless the feature needs it.

## 6. HTML and attachments

- Parse MIME safely.
- Sanitize HTML with a maintained sanitizer.
- Do not execute scripts, forms, embedded objects, or active content.
- Block remote images by default.
- Treat filenames and attachment content as untrusted.
- Do not automatically OCR/index attachments unless user enables the feature and explicitly starts processing.
- Enforce file-size and decompression limits; handle malformed archives safely.

## 7. Gmail mutations

Disabled by default in initial configuration.
If a later feature supports sending/modifying:
- require the correct OAuth scope,
- preview exact account, recipient(s), subject/body or target state,
- require explicit final confirmation,
- bind approval to exact payload hash and expiration,
- revalidate policy and account scope on the backend,
- use an idempotency strategy where supported,
- log result metadata without sensitive body content.
