# Zeny: Product Roadmap & Operational Status

**Product:** Zeny — Beyond the Inbox  
**Release:** 0.1.0 Production Milestone  
**Updated:** November 14, 2026

---

## 1. Release Milestones & Status

| Milestone | Target | Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| **M1: Core Client & Ingestion** | Gmail OAuth 2.0 PKCE, sync engine, token encryption | **Completed** | `backend/tests/test_oauth_token_encryption.py` (6/6 passed) |
| **M2: Safe Email Sandbox** | SafeHtmlViewer, Bleach sanitization, plain text toggle | **Completed** | `apps/desktop/src/components/ui/SafeHtmlViewer.test.tsx` (5/5 passed) |
| **M3: The Obsidian Dispatch UI** | Monastic design system, unboxed Executive Briefing, high-density ledger | **Completed** | Impeccable detect: 0 anti-patterns (`[]`) |
| **M4: Hybrid AI Intelligence** | Gemini Flash latest, Ollama local fallback, heuristic rule engine | **Completed** | `backend/tests/test_model_router_and_privacy.py` (4/4 passed) |
| **M5: Keyboard Accessibility** | `?` Overlay modal, `j`/`k` ledger navigation, triage keys (`e`,`s`,`#`) | **Completed** | `apps/desktop/src/components/layout/KeyboardShortcutsModal.test.tsx` (4/4 passed) |
| **M6: Native Desktop Packaging** | Tauri v2 shell, PyInstaller sidecar, Windows NSIS installer | **Completed** | `Zeny_0.1.0_x64-setup.exe` (54.03 MiB) verified |
| **M7: Commitment & Calendar Export** | RFC-5545 iCal `.ics` generation & 1-click Google Calendar scheduling | **Completed** | `backend/tests/test_calendar_export.py` (1/1 passed) |
| **M8: Offline Attachment Cache** | Background PDF/image pre-caching, path-traversal sanitization & offline badging | **Completed** | `backend/tests/test_attachment_cache.py` (4/4 passed) |

---

## 2. Known Limitations (v0.1.0)

1. **Google AI Studio Free Tier Quota (15 RPM):**
   - *Behavior:* Background AI enrichment operates under Google's 15 Requests Per Minute limit.
   - *Mitigation:* Background calls are automatically paced with a 4.0-second delay between emails. If the daily quota is exhausted, Zeny transparently switches to the deterministic heuristic engine without user intervention or error popups.
2. **Microsoft Windows SmartScreen Notice:**
   - *Behavior:* Windows SmartScreen may show an untrusted binary warning on first launch.
   - *Mitigation:* Standard for newly released binaries prior to establishing global cryptographic code-signing reputation. Users can click "More info" → "Run anyway".
3. **Single Platform Availability:**
   - *Behavior:* Version 0.1.0 targets Windows 10/11 64-bit systems. macOS (Universal DMG) and Linux (AppImage/Deb) builds are planned for v0.2.0.

---

## 3. Future Roadmap

### Version 0.2.0 (Cross-Platform & Offline Cache Expansion)
- [x] **Calendar & Meeting Scheduler:** Integrated commitment detection that links directly to Google Calendar and Microsoft Outlook events (`.ics` generation & Google Calendar quick template).
- [ ] **macOS Native Release:** Apple Silicon (M1/M2/M3) and Intel universal binary packaging.
- [ ] **Linux AppImage & Deb Packages:** Ubuntu, Fedora, and Arch distributions.
- [x] **Offline Attachment Cache:** Automatic local encrypted caching of PDF and image attachments for offline viewing.

### Version 0.3.0 (Advanced Intelligence & Multi-Provider Sync)
- [ ] **Microsoft 365 / Outlook Support:** Native Exchange Web Services and Microsoft Graph OAuth support.
- [ ] **Custom Local Embeddings:** One-click in-app download and management of embedded Hugging Face embedding models without requiring an external Ollama installation.

### Version 1.0.0 (Enterprise Fleet Management)
- [ ] **Corporate EV Code Signing:** Extended Validation hardware token certificate attestation for zero-warning Windows SmartScreen launches.
- [ ] **Team Sharing & Delegation:** Shared executive inbox triage and comment threads with end-to-end encryption.
- [ ] **Automated Silent Background Updates:** Signed delta updates via Tauri Updater CDN.
