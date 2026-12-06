from backend.app.services.gmail.parser import (
    compute_content_hash,
    parse_gmail_payload,
    sanitize_email_html,
)


def test_sanitize_html_removes_scripts_and_hostile_tags() -> None:
    """Verifies complete neutralization of active tags and scripts."""
    hostile = """
    <div>
        <p>Legitimate notice</p>
        <script>window.location='http://attacker.com';</script>
        <iframe src="http://evil.com/embed"></iframe>
        <object data="exploit.swf"></object>
        <form action="/steal"><input name="token"/></form>
        <a href="javascript:alert(1)">Click me</a>
    </div>
    """
    clean = sanitize_email_html(hostile)

    assert "<script" not in clean
    assert "<iframe" not in clean
    assert "<object" not in clean
    assert "<form" not in clean
    assert "javascript:" not in clean
    assert "Legitimate notice" in clean


def test_sanitize_html_blocks_remote_images_by_default() -> None:
    clean = sanitize_email_html('<img src="https://tracker.example/pixel" alt="receipt">')

    assert "tracker.example" not in clean
    assert 'alt="receipt"' in clean


def test_sanitize_html_allows_remote_images_only_when_requested() -> None:
    clean = sanitize_email_html(
        '<img src="https://images.example/receipt.png" alt="receipt">',
        allow_remote_images=True,
    )

    assert 'src="https://images.example/receipt.png"' in clean


def test_sanitize_html_removes_unsafe_css_properties() -> None:
    clean = sanitize_email_html(
        '<p style="color: red; background-image: url(https://tracker.example/pixel)">Notice</p>'
    )

    assert "style=" not in clean
    assert "color: red" not in clean
    assert "background-image" not in clean
    assert "tracker.example" not in clean


def test_deterministic_content_hash() -> None:
    """Fingerprint generation must be reproducible across imports."""
    date_str = "2026-10-23T10:00:00Z"
    hash1 = compute_content_hash("alice@test.com", "Meeting", "Discuss plans", date_str)
    hash2 = compute_content_hash("alice@test.com", "Meeting", "Discuss plans", date_str)
    hash3 = compute_content_hash("alice@test.com", "Meeting", "Different body", date_str)

    assert hash1 == hash2
    assert hash1 != hash3


def test_parse_gmail_payload_extracts_attachments_and_text() -> None:
    """Verifies recursive MIME traversal and attachment metadata extraction."""
    # Base64 for "Hello everyone, please find report attached."
    b64_text = "SGVsbG8gZXZlcnlvbmUsIHBsZWFzZSBmaW5kIHJlcG9ydCBhdHRhY2hlZC4="
    payload = {
        "mimeType": "multipart/mixed",
        "parts": [
            {
                "mimeType": "text/plain",
                "body": {"data": b64_text},
            },
            {
                "mimeType": "application/pdf",
                "filename": "Q4_Report.pdf",
                "body": {
                    "attachmentId": "att_xyz_789",
                    "size": 1048576,
                },
            },
        ],
    }

    result = parse_gmail_payload(payload)
    assert "Hello everyone, please find report attached." in result["body_text"]
    assert len(result["attachments"]) == 1
    assert result["attachments"][0]["filename"] == "Q4_Report.pdf"
    assert result["attachments"][0]["size_bytes"] == 1048576


def test_sanitize_attachment_filename_strips_path_traversal() -> None:
    """Verifies that attachment filenames are sanitized against traversal and control characters."""
    from backend.app.services.gmail.parser import sanitize_attachment_filename

    assert sanitize_attachment_filename("../../secret.txt") == "secret.txt"
    assert sanitize_attachment_filename("..\\..\\windows\\cmd.exe") == "cmd.exe"
    assert sanitize_attachment_filename("/etc/shadow") == "shadow"
    assert sanitize_attachment_filename("evil\x00file.pdf") == "evilfile.pdf"
    assert sanitize_attachment_filename("") == "unnamed_attachment"
    assert sanitize_attachment_filename("   ") == "unnamed_attachment"

    long_name = "a" * 300 + ".docx"
    sanitized_long = sanitize_attachment_filename(long_name)
    assert len(sanitized_long) <= 255
    assert sanitized_long.endswith(".docx")


def test_parse_gmail_payload_bounds_recursion_depth() -> None:
    """Verifies that nested MIME parts beyond MAX_MIME_DEPTH do not cause RecursionError."""
    # Build a 25-level deep payload
    current: dict = {"mimeType": "text/plain", "body": {"data": "SGVsbG8="}}
    for _ in range(25):
        current = {"mimeType": "multipart/mixed", "parts": [current]}

    result = parse_gmail_payload(current)
    assert isinstance(result, dict)
    assert "body_text" in result


def test_parse_gmail_payload_bounds_part_count() -> None:
    """Verifies that payloads exceeding MAX_PARTS_COUNT terminate traversal safely."""
    # Build a payload with 150 parts
    parts = [
        {
            "mimeType": "application/octet-stream",
            "filename": f"part_{i}.bin",
            "body": {"attachmentId": f"att_{i}", "size": 10},
        }
        for i in range(150)
    ]
    payload = {"mimeType": "multipart/mixed", "parts": parts}

    result = parse_gmail_payload(payload)
    # Must be bounded by MAX_ATTACHMENTS (50) and MAX_PARTS_COUNT
    assert len(result["attachments"]) <= 50
