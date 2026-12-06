import base64
import uuid
from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.models.account import AppUser, GmailAccount
from backend.app.models.email import Email, EmailThread
from backend.app.services.gmail.live_render import _is_safe_public_image_url, _sanitize_live_html
from backend.app.services.retrieval.hybrid_search import clean_passage_text


def test_clean_passage_text_strips_tracking_urls() -> None:
    raw = (
        "Data Analyst opening https://www.linkedin.com/comm/jobs/view/123?lipi=urn%3Ali%3Apage%3Aemail "
        "&midToken=AQF1234567890abcdef Apply before Friday."
    )
    cleaned = clean_passage_text(raw)
    assert "https://" not in cleaned
    assert "lipi=" not in cleaned
    assert "Data Analyst opening" in cleaned
    assert "Apply before Friday." in cleaned


def test_live_html_sanitization_keeps_safe_styles_and_strips_scripts_and_css_urls() -> None:
    raw = """
    <style>
      @import url("https://evil.example/a.css");
      .btn { background-color: #2563eb; color: #ffffff; background-image: url(https://tracker.example/p.png); }
    </style>
    <div style="padding: 16px; color: #111111; background-image: url(https://tracker.example/bg.png)">
      <p>Hello world</p>
      <img src="https://cdn.example/banner.png" alt="Banner" />
      <script>alert(1)</script>
    </div>
    """
    cleaned = _sanitize_live_html(raw)
    assert "<script" not in cleaned
    assert "tracker.example" not in cleaned
    assert "@import" not in cleaned
    assert "background-color: #2563eb" in cleaned
    assert "padding: 16px" in cleaned
    assert 'src="https://cdn.example/banner.png"' in cleaned


def test_live_render_ssrf_blocks_loopback_and_private_hosts() -> None:
    assert _is_safe_public_image_url("http://127.0.0.1:8080/secret.png") is False
    assert _is_safe_public_image_url("http://localhost/secret.png") is False
    assert _is_safe_public_image_url("http://192.168.1.10/secret.png") is False
    assert _is_safe_public_image_url("http://169.254.169.254/latest/meta-data/") is False
    assert _is_safe_public_image_url("file:///C:/Windows/win.ini") is False


@pytest.mark.asyncio
async def test_live_render_endpoint_falls_back_without_storing_images(
    client: AsyncClient,
    auth_headers: dict[str, str],
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = AppUser(email="live_render@test.com")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    account = GmailAccount(
        user_id=user.id,
        email_address="live_render@gmail.com",
        profile_id=settings.local_profile_id,
        status="active",
    )
    db_session.add(account)
    await db_session.commit()
    await db_session.refresh(account)

    thread = EmailThread(
        gmail_account_id=account.id,
        gmail_thread_id="th_live_1",
        subject_normalized="Newsletter",
        last_message_at=datetime.now(UTC),
    )
    db_session.add(thread)
    await db_session.commit()
    await db_session.refresh(thread)

    stored_html = "<p>Stored clean fallback</p>"
    email = Email(
        gmail_account_id=account.id,
        thread_id=thread.id,
        gmail_message_id="msg_live_1",
        internal_date=datetime.now(UTC),
        from_name="Newsletter",
        from_address="news@example.com",
        subject="Newsletter",
        snippet="Stored clean fallback",
        body_text="Stored clean fallback",
        body_html_sanitized=stored_html,
        content_hash="hash_live_1",
    )
    db_session.add(email)
    await db_session.commit()
    await db_session.refresh(email)

    sample_png = base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode("ascii")

    async def mock_render_live_email_html(**kwargs: object) -> dict[str, object]:
        return {
            "email_id": str(email.id),
            "html_content": f'<p>Live HTML</p><img src="data:image/png;base64,{sample_png}" />',
            "images_loaded": 1,
            "images_total": 1,
            "source": "live_gmail",
        }

    monkeypatch.setattr(
        "backend.app.services.gmail.live_render.render_live_email_html",
        mock_render_live_email_html,
    )

    resp = await client.get(
        f"/api/v1/emails/{email.id}/live-render?account_id={account.id}",
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store"
    data = resp.json()
    assert data["images_loaded"] == 1
    assert "data:image/png;base64," in data["html_content"]

    # Stored database HTML must remain untouched (no image data stored).
    await db_session.refresh(email)
    assert email.body_html_sanitized == stored_html

    # Another profile/account cannot access it.
    other_resp = await client.get(
        f"/api/v1/emails/{email.id}/live-render?account_id={uuid.uuid4()}",
        headers=auth_headers,
    )
    assert other_resp.status_code == 404
