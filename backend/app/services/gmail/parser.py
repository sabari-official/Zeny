import base64
import hashlib
import os
import re
from collections.abc import MutableMapping
from typing import Any

import bleach

# Defensive MIME bounds
MAX_MIME_DEPTH = 10
MAX_PARTS_COUNT = 100
MAX_BODY_CHARS = 500_000
MAX_ATTACHMENTS = 50
MAX_FILENAME_LEN = 255

# Allowed HTML tags for rendering email bodies safely
ALLOWED_TAGS = [
    "a",
    "abbr",
    "b",
    "blockquote",
    "br",
    "code",
    "div",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "img",
    "li",
    "ol",
    "p",
    "pre",
    "small",
    "span",
    "strong",
    "sub",
    "sup",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
]

# Allowed attributes per tag
ALLOWED_ATTRIBUTES = {
    "a": ["href", "title", "target", "rel"],
    "img": ["src", "alt", "title", "width", "height"],
    "td": ["colspan", "rowspan", "align", "valign", "width"],
    "th": ["colspan", "rowspan", "align", "valign", "width"],
    "table": ["width", "border", "cellpadding", "cellspacing", "align"],
    "div": ["class", "align"],
    "span": ["class"],
    "p": ["class", "align"],
    "style": ["type"],
}
def _set_target_and_rel(
    attrs: MutableMapping[tuple[str | None, str], str],
    new: bool = False,
) -> MutableMapping[tuple[str | None, str], str]:
    attrs[(None, "rel")] = "noopener noreferrer"
    attrs[(None, "target")] = "_blank"
    return attrs


def _allowed_email_attribute(tag: str, name: str, value: str, *, allow_remote_images: bool) -> bool:
    """Apply the per-tag allowlist and block remote image loads by default."""
    if tag == "img" and name == "src" and not allow_remote_images:
        return False
    return name in ALLOWED_ATTRIBUTES.get(tag, [])


def sanitize_email_html(raw_html: str, allow_remote_images: bool = False) -> str:
    """
    Sanitizes untrusted email HTML using an explicit allowlist.
    Neutralizes scripts, forms, frames, and inline handlers.
    Blocks remote image tracking by default.
    """
    if not raw_html:
        return ""

    # 1. Clean HTML structure with bleach
    cleaned: str = bleach.clean(
        raw_html,
        tags=ALLOWED_TAGS,
        attributes=lambda tag, name, value: _allowed_email_attribute(
            tag,
            name,
            value,
            allow_remote_images=allow_remote_images,
        ),
        protocols=["http", "https", "mailto"],
        strip=True,
    )

    # 2. Bleach linkify to ensure safe rel="noopener noreferrer"
    linked: str = bleach.linkify(
        cleaned,
        callbacks=[_set_target_and_rel],
    )
    return linked


def compute_content_hash(from_addr: str, subject: str, body_text: str, internal_date: str) -> str:
    """Computes a deterministic SHA-256 fingerprint for deduplication and versioning."""
    data = f"{from_addr}|{subject}|{body_text}|{internal_date}".encode()
    return hashlib.sha256(data).hexdigest()


def decode_base64_payload(data_str: str) -> str:
    """Decodes standard or URL-safe base64 string."""
    try:
        # Standardize URL-safe padding
        padded = data_str + "=" * (-len(data_str) % 4)
        return base64.urlsafe_b64decode(padded).decode("utf-8", errors="replace")
    except Exception:
        return ""


def sanitize_attachment_filename(filename: str) -> str:
    """Sanitizes attachment filename to prevent path traversal, control chars, or malformed names."""
    if not filename or not filename.strip():
        return "unnamed_attachment"

    # Remove null bytes and control characters
    sanitized = re.sub(r"[\x00-\x1f\x7f-\x9f]", "", filename)
    # Extract basename only to strip directory paths (e.g. ../../../etc/passwd)
    sanitized = os.path.basename(sanitized).strip()
    # Strip dangerous prefix characters like leading dots or slashes
    sanitized = re.sub(r"^[.\s/\\]+", "", sanitized)
    if not sanitized:
        sanitized = "attachment"

    if len(sanitized) > MAX_FILENAME_LEN:
        name_parts = sanitized.rsplit(".", 1)
        if len(name_parts) == 2:
            ext = "." + name_parts[1][:10]
            sanitized = name_parts[0][: MAX_FILENAME_LEN - len(ext)] + ext
        else:
            sanitized = sanitized[:MAX_FILENAME_LEN]

    return sanitized


def parse_gmail_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """
    Recursively extracts plain text, HTML body, and attachment metadata
    from a Gmail message payload with strict defensive limits against
    MIME bombs, deep recursion, oversized bodies, and traversal filenames.
    """
    body_text = ""
    body_html = ""
    attachments: list[dict[str, Any]] = []
    parts_visited = 0

    def _walk_parts(part: dict[str, Any], depth: int = 0) -> None:
        nonlocal body_text, body_html, parts_visited
        if depth > MAX_MIME_DEPTH:
            return

        parts_visited += 1
        if parts_visited > MAX_PARTS_COUNT:
            return

        mime_type = str(part.get("mimeType", "")).lower()
        body = part.get("body", {})
        data = body.get("data")
        raw_filename = part.get("filename", "")

        if raw_filename and len(attachments) < MAX_ATTACHMENTS:
            sanitized_name = sanitize_attachment_filename(raw_filename)
            size = body.get("size", 0)
            if not isinstance(size, int) or size < 0:
                size = 0
            attachments.append(
                {
                    "gmail_attachment_id": str(body.get("attachmentId", "")),
                    "filename": sanitized_name,
                    "mime_type": mime_type,
                    "size_bytes": size,
                }
            )
        elif mime_type == "text/plain" and data and not body_text:
            decoded = decode_base64_payload(data)
            if len(decoded) > MAX_BODY_CHARS:
                decoded = decoded[:MAX_BODY_CHARS]
            body_text = decoded
        elif mime_type == "text/html" and data and not body_html:
            decoded = decode_base64_payload(data)
            if len(decoded) > MAX_BODY_CHARS:
                decoded = decoded[:MAX_BODY_CHARS]
            body_html = decoded

        subparts = part.get("parts", [])
        if isinstance(subparts, list):
            for subpart in subparts:
                if isinstance(subpart, dict):
                    _walk_parts(subpart, depth + 1)

    _walk_parts(payload, depth=0)

    # If only HTML exists, create a plain text fallback with scripts and styles stripped
    if not body_text and body_html:
        cleaned_for_text = re.sub(r"<(style|script)[\s\S]*?</\1>", "", body_html, flags=re.IGNORECASE)
        body_text = bleach.clean(cleaned_for_text, tags=[], strip=True)

    return {
        "body_text": body_text[:MAX_BODY_CHARS].strip(),
        "body_html_sanitized": sanitize_email_html(body_html[:MAX_BODY_CHARS]),
        "attachments": attachments,
    }
