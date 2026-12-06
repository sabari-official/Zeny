"""Ephemeral live email HTML rendering and non-stored image resolution.

Fetches original email HTML and inline/remote images strictly in memory when
the user opens a message, without persisting remote image bytes or tracking
URLs to SQLite or disk.
"""

from __future__ import annotations

import asyncio
import base64
import html
import ipaddress
import re
import socket
import uuid
from functools import partial
from typing import Any
from urllib.parse import urlsplit

import httpx
from bs4 import BeautifulSoup
from google.auth.transport.requests import Request
from googleapiclient.discovery import build
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.email import Email
from backend.app.observability.logging import get_logger
from backend.app.services.gmail.attachment_cache import get_account_gmail_credentials
from backend.app.services.gmail.parser import (
    ALLOWED_ATTRIBUTES,
    ALLOWED_TAGS,
    MAX_BODY_CHARS,
    MAX_MIME_DEPTH,
    MAX_PARTS_COUNT,
    decode_base64_payload,
)

logger = get_logger("services.gmail.live_render")

MAX_LIVE_IMAGES = 15
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_TOTAL_IMAGE_BYTES = 6 * 1024 * 1024
IMAGE_FETCH_TIMEOUT_SECONDS = 5.0

SAFE_IMAGE_MIME_TYPES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/gif",
    "image/webp",
    "image/avif",
    "image/bmp",
    "image/x-icon",
    "image/vnd.microsoft.icon",
}

LIVE_ALLOWED_TAGS = [*ALLOWED_TAGS, "style", "center", "font"]
LIVE_ALLOWED_ATTRIBUTES = {
    **ALLOWED_ATTRIBUTES,
    "*": ["style", "class", "align", "valign", "dir", "bgcolor", "color"],
    "font": ["color", "face", "size"],
    "table": [*ALLOWED_ATTRIBUTES.get("table", []), "bgcolor", "style", "role"],
    "td": [*ALLOWED_ATTRIBUTES.get("td", []), "bgcolor", "height", "style"],
    "th": [*ALLOWED_ATTRIBUTES.get("th", []), "bgcolor", "height", "style"],
}


def _sanitize_inline_style(style_value: str) -> str:
    """Keep safe visual CSS properties while stripping urls, expressions, and fixed positioning."""
    if not style_value:
        return ""
    lowered = style_value.lower()
    if any(bad in lowered for bad in ("expression(", "javascript:", "vbscript:", "-moz-binding", "behavior:")):
        return ""
    # Strip any url(...) directives so CSS never fetches external tracking resources.
    cleaned = re.sub(r"url\s*\([^)]*\)", "", style_value, flags=re.IGNORECASE)
    cleaned = re.sub(r"position\s*:\s*fixed\b", "position: static", cleaned, flags=re.IGNORECASE)
    return cleaned.strip()


def _sanitize_style_block(css_text: str) -> str:
    """Strip unsafe CSS constructs (@import, url(), expression()) from <style> tags."""
    if not css_text:
        return ""
    cleaned = re.sub(r"@import[^;]*;?", "", css_text, flags=re.IGNORECASE)
    cleaned = re.sub(r"url\s*\([^)]*\)", "none", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"expression\s*\([^)]*\)", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"javascript\s*:", "", cleaned, flags=re.IGNORECASE)
    return cleaned


def _is_safe_public_image_url(url: str) -> bool:
    """Reject non-http(s) URLs and private/loopback/link-local hosts to prevent SSRF."""
    try:
        parsed = urlsplit(url.strip())
    except ValueError:
        return False
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    hostname = parsed.hostname.rstrip(".").lower()
    if hostname == "localhost" or hostname.endswith(".local"):
        return False
    try:
        ip = ipaddress.ip_address(hostname)
        return not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved)
    except ValueError:
        pass
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except OSError:
        return False
    for info in infos:
        addr = info[4][0]
        try:
            ip = ipaddress.ip_address(addr)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
                return False
        except ValueError:
            return False
    return True


async def _fetch_remote_image_data_uri(client: httpx.AsyncClient, url: str) -> str | None:
    """Fetch a single remote image purely in memory and encode as a safe data URI."""
    is_safe = await asyncio.to_thread(_is_safe_public_image_url, url)
    if not is_safe:
        return None
    try:
        resp = await client.get(url)
    except Exception:
        return None
    if resp.status_code != 200:
        return None
    if resp.url and str(resp.url) != url:
        redirect_safe = await asyncio.to_thread(_is_safe_public_image_url, str(resp.url))
        if not redirect_safe:
            return None
    content_type = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
    if content_type not in SAFE_IMAGE_MIME_TYPES:
        return None
    raw_bytes = resp.content
    if not raw_bytes or len(raw_bytes) > MAX_IMAGE_BYTES:
        return None
    encoded = base64.b64encode(raw_bytes).decode("ascii")
    return f"data:{content_type};base64,{encoded}"


def _extract_raw_html_and_cid_refs(
    payload: dict[str, Any],
) -> tuple[str, dict[str, tuple[str, str | None, str | None]]]:
    """Walk MIME parts in memory to extract raw HTML and Content-ID inline image references."""
    html_parts: list[str] = []
    cid_refs: dict[str, tuple[str, str | None, str | None]] = {}
    visited = 0

    def _walk(part: dict[str, Any], depth: int = 0) -> None:
        nonlocal visited
        if depth > MAX_MIME_DEPTH or visited >= MAX_PARTS_COUNT:
            return
        visited += 1

        mime_type = str(part.get("mimeType", "")).lower()
        body = part.get("body", {}) or {}
        data = body.get("data")
        att_id = body.get("attachmentId")
        headers = {str(h.get("name", "")).lower(): str(h.get("value", "")) for h in (part.get("headers") or [])}
        content_id = headers.get("content-id", "").strip().strip("<>")

        if mime_type == "text/html" and data and not html_parts:
            decoded = decode_base64_payload(data)
            if decoded:
                html_parts.append(decoded[:MAX_BODY_CHARS])

        if content_id and mime_type in SAFE_IMAGE_MIME_TYPES:
            cid_refs[content_id] = (mime_type, data, att_id)

        for subpart in part.get("parts") or []:
            if isinstance(subpart, dict):
                _walk(subpart, depth + 1)

    _walk(payload)
    return (html_parts[0] if html_parts else ""), cid_refs


DANGEROUS_DROP_TAGS = (
    "script",
    "iframe",
    "object",
    "embed",
    "form",
    "input",
    "button",
    "textarea",
    "select",
    "meta",
    "link",
    "base",
    "svg",
    "math",
)


def _sanitize_live_html(raw_html: str) -> str:
    """Sanitize untrusted email HTML while keeping safe styling and image attributes for live viewing."""
    if not raw_html:
        return ""

    soup = BeautifulSoup(raw_html, "html.parser")
    for dangerous in soup.find_all(DANGEROUS_DROP_TAGS):
        dangerous.decompose()

    allowed_tags = set(LIVE_ALLOWED_TAGS)
    global_attrs = set(LIVE_ALLOWED_ATTRIBUTES.get("*", []))

    for tag in list(soup.find_all(True)):
        name = (tag.name or "").lower()
        if name not in allowed_tags:
            tag.unwrap()
            continue

        allowed_for_tag = set(LIVE_ALLOWED_ATTRIBUTES.get(name, [])) | global_attrs
        new_attrs: dict[str, Any] = {}
        for attr_name, attr_val in list(tag.attrs.items()):
            attr_lower = attr_name.lower()
            if attr_lower.startswith("on"):
                continue
            val_str = " ".join(attr_val) if isinstance(attr_val, list) else str(attr_val)
            if attr_lower == "src":
                if val_str.strip().lower().startswith(("https://", "http://", "cid:", "data:image/")):
                    new_attrs["src"] = val_str
                continue
            if attr_lower == "href":
                if val_str.strip().lower().startswith(("https://", "http://", "mailto:")):
                    new_attrs["href"] = val_str
                continue
            if attr_lower not in allowed_for_tag:
                continue
            if attr_lower == "style":
                cleaned_style = _sanitize_inline_style(val_str)
                if cleaned_style:
                    new_attrs["style"] = cleaned_style
            else:
                new_attrs[attr_name] = attr_val

        tag.attrs = new_attrs
        if name == "a":
            tag["target"] = "_blank"
            tag["rel"] = "noopener noreferrer"

    for style_tag in soup.find_all("style"):
        if style_tag.string:
            style_tag.string.replace_with(_sanitize_style_block(style_tag.string))

    return str(soup)


async def render_live_email_html(
    db: AsyncSession,
    account_id: uuid.UUID,
    email: Email,
) -> dict[str, Any]:
    """Fetch original HTML & inline/remote images in memory without persisting any image data."""
    fallback_html = email.body_html_sanitized or ""
    try:
        creds = await get_account_gmail_credentials(account_id, db)
    except Exception:
        return {
            "email_id": str(email.id),
            "html_content": fallback_html,
            "images_loaded": 0,
            "images_total": 0,
            "source": "local_cache",
        }

    def _fetch_message_sync() -> dict[str, Any]:
        if creds.expiry is None or creds.expired:
            creds.refresh(partial(Request(), timeout=8))
        service = build("gmail", "v1", credentials=creds)
        raw_msg = service.users().messages().get(userId="me", id=email.gmail_message_id, format="full").execute()
        raw_html, cid_refs = _extract_raw_html_and_cid_refs(raw_msg.get("payload", {}))

        # Resolve inline cid attachments in memory (never written to disk).
        resolved_cids: dict[str, str] = {}
        for cid, (mime_type, inline_data, att_id) in list(cid_refs.items())[:MAX_LIVE_IMAGES]:
            if inline_data:
                raw_bytes = base64.urlsafe_b64decode(inline_data + "=" * (-len(inline_data) % 4))
            elif att_id:
                att_resp = (
                    service.users()
                    .messages()
                    .attachments()
                    .get(userId="me", messageId=email.gmail_message_id, id=att_id)
                    .execute()
                )
                att_data = att_resp.get("data", "")
                raw_bytes = base64.urlsafe_b64decode(att_data + "=" * (-len(att_data) % 4)) if att_data else b""
            else:
                raw_bytes = b""
            if raw_bytes and len(raw_bytes) <= MAX_IMAGE_BYTES:
                resolved_cids[cid] = f"data:{mime_type};base64,{base64.b64encode(raw_bytes).decode('ascii')}"

        return {"raw_html": raw_html, "resolved_cids": resolved_cids}

    try:
        fetched = await asyncio.to_thread(_fetch_message_sync)
    except Exception as exc:
        logger.debug("live_render_gmail_fetch_fallback", email_id=str(email.id), error=type(exc).__name__)
        return {
            "email_id": str(email.id),
            "html_content": fallback_html,
            "images_loaded": 0,
            "images_total": 0,
            "source": "local_cache",
        }

    raw_html = fetched["raw_html"]
    if not raw_html:
        return {
            "email_id": str(email.id),
            "html_content": fallback_html,
            "images_loaded": 0,
            "images_total": 0,
            "source": "local_cache",
        }

    sanitized_html = _sanitize_live_html(raw_html)
    resolved_cids: dict[str, str] = fetched["resolved_cids"]

    soup = BeautifulSoup(sanitized_html, "html.parser")
    img_tags = soup.find_all("img")
    remote_urls: list[str] = []
    images_loaded = 0

    for img in img_tags:
        src = str(img.get("src") or "").strip()
        if src.lower().startswith("cid:"):
            cid_key = src[4:].strip()
            if cid_key in resolved_cids:
                img["src"] = resolved_cids[cid_key]
                images_loaded += 1
            else:
                img.attrs.pop("src", None)
        elif src.lower().startswith(("http://", "https://")):
            if len(remote_urls) < MAX_LIVE_IMAGES and src not in remote_urls:
                remote_urls.append(src)
        elif src.lower().startswith("data:image/"):
            images_loaded += 1
        else:
            img.attrs.pop("src", None)

    url_to_data_uri: dict[str, str] = {}
    if remote_urls:
        async with httpx.AsyncClient(
            timeout=IMAGE_FETCH_TIMEOUT_SECONDS,
            follow_redirects=True,
            headers={"User-Agent": "ZenyMailClient/1.0"},
        ) as client:
            results = await asyncio.gather(
                *[_fetch_remote_image_data_uri(client, url) for url in remote_urls],
                return_exceptions=True,
            )
        total_bytes = 0
        for url, result in zip(remote_urls, results, strict=True):
            if isinstance(result, str):
                estimated_bytes = len(result) * 3 // 4
                if total_bytes + estimated_bytes <= MAX_TOTAL_IMAGE_BYTES:
                    url_to_data_uri[url] = result
                    total_bytes += estimated_bytes

    for img in img_tags:
        src = str(img.get("src") or "").strip()
        if src.lower().startswith(("http://", "https://")):
            if src in url_to_data_uri:
                img["src"] = url_to_data_uri[src]
                images_loaded += 1
            else:
                img.attrs.pop("src", None)
                if not img.get("alt"):
                    img["alt"] = html.escape("Image unavailable")

    return {
        "email_id": str(email.id),
        "html_content": str(soup),
        "images_loaded": images_loaded,
        "images_total": len(img_tags),
        "source": "live_gmail",
    }
