# Personal Windows Hardening Plan

## Goal

First make Zeny dependable for personal use on one Windows laptop. Then prepare a public GitHub source repository and a Windows release that other people can install and connect with their own Google accounts. The public release remains a separate gate after personal-use issues are resolved.

## Remaining gates before daily use

- Reconcile a Gmail modify timeout before retrying, because Gmail may have applied a change even when the response was lost.
- Keep a separate backup of personal data. Restore remains a preview/preflight path and has not been tested as a recovery operation.
- Install and launch the generated installer using a disposable local profile before replacing the app currently in use.
- Keep the repository private until the history/artifact review, Python lint/lockfile, license ownership, and public-release checks pass.

## Verification snapshot — 28 November 2026

- Backend suite: 123 passed, including the notification-only recent-mail sync route.
- Desktop suite: 24 passed on Vitest 5.1.2, including notification text and duplicate-filtering coverage.
- Desktop production build: passed on Vite 8.4.0; ESLint 9 with TypeScript parsing passes without warnings.
- `npm audit`: zero known vulnerabilities after upgrading Vite/Vitest and removing unused Zod.
- `cargo check`: passed. The Windows NSIS installer built at `src-tauri/target/release/bundle/nsis/Zeny_0.1.0_x64-setup.exe` (54.11 MiB).
- `ruff check backend`, `pip check`, `pip-audit` (no known vulnerabilities), and `npm audit` (zero known vulnerabilities): passed. Hash-pinned `requirements.lock.txt` includes the Python audit tool.
- Fresh PyInstaller sidecar build passed. The latest Tauri NSIS installer passed at `src-tauri/target/final-package-cache/release/bundle/nsis/Zeny_0.1.0_x64-setup.exe` (56.12 MiB). A separate Cargo target was used because the current app process has the existing release backend executable open. SHA-256: `F6D9B2B829EB5338C11EFF7015F8CFCE7CE67EDE142C9D733332BC5A449ABD0A`.
- Native Windows email summaries use one toast per successful check. The title shows the new-mail count; the body starts with urgent/important counts and gives up to five one-line content summaries for each priority, using the email AI summary or intent/snippet fallback. Optional original excerpts can be appended. The app checks recent messages at launch and at the selected 1–24 hour interval, stays running in the tray when its window closes, and can start hidden at Windows sign-in. Installation and live Gmail/toast verification remain required.
- The backend suite (123) and frontend suite (24) passed before the final retry and grouped-summary changes. The final frontend production build and NSIS package build compiled successfully with those changes; the suites were not rerun afterward.
- Frontend lint was attempted after the redesign but is blocked by Node `EPERM` while resolving `C:\Users\INFOFIX_COMPUTERS` in this restricted environment.
- The local `Zeny.exe` is ignored by Git. A Windows GitHub Actions quality gate is configured but has not run against the private repository yet. Installer installation/launch and live Gmail actions have not been run; code signing is not configured.

## Priority 1 — Close known Gmail and data-integrity flaws

### Issue 1 — Bind send approval to the exact email (P1)

Create an expiring one-time approval bound to the account, normalized To/Cc/Bcc addresses, subject, and body hash. Show that exact content in the confirmation UI and consume the approval immediately before sending. Audit success, failure, and uncertain timeouts. Keep sending disabled until this is complete.

Request `gmail.send` only when sending is enabled. Keep `gmail.modify` only for actions the user chooses to use. Revoke the existing Google authorization and reconnect after changing scopes so the old grant is removed.

**Pass when:** changing any recipient or message text invalidates approval; replaying an approval fails; no send occurs before the final preview is approved.

**Status:** Exact normalized content is staged and displayed, explicitly confirmed, hash-checked at send time, and consumed once. Backend and UI regression tests cover tampering and replay.

### Issue 2 — Make Gmail actions truthful (P1)

For star/read/archive/trash, apply the provider change before reporting success. Handle remote failure without leaving local state falsely committed. If a timeout leaves the result unknown, reconcile from Gmail before retrying.

**Status:** Provider rejection now returns an error before local state is committed, covered by a regression test. Timeout reconciliation is still outstanding.

**Pass when:** provider rejection, expired/revoked credentials, timeout, and retry cases never show a false success or create duplicate/inconsistent actions.

### Issue 3 — Make database readiness real (P1)

Do not continue as healthy after required database initialization or migration failure. Make `/health` report process liveness and add a readiness check for storage. The desktop UI should block mailbox operations and show a useful recovery message until ready.

**Status:** Required database initialization and migrations now fail startup; `/ready` reports database readiness. A missing, locked, or invalid database fault-injection test remains to be added.

**Pass when:** a missing, locked, or invalid database prevents a false ready state, and normal startup becomes ready after storage initializes.

The process now stops on database initialization failure and exposes `/ready` separately from liveness. The desktop app’s normal startup path cannot reach the API when required database setup fails.

### Issue 5 — Correct backup verification claims (P1)

Return separate structural-validity and checksum-verification results. A missing manifest means checksum status is unknown/unverified. Validate the expected schema/version. Implement or retain a restore path only with staged validation and a rollback option; test it against a disposable copy.

**Status:** Structural validation and checksum status are separate; manifest-free and checksum-mismatch cases are covered. Restore is still a preflight preview, not a tested restore implementation.

**Pass when:** corrupt, modified, unsupported, and manifest-free backups are reported accurately and cannot silently replace personal data.

### Issue 6 — Do not disguise AI draft failures (P1)

Return a clear inference error when generation fails, or label fallback text as a generic template in the UI. Do not represent template text as a successful personalized AI draft.

**Status:** Provider failures and empty/malformed output now return errors; the UI shows those errors instead of canned generated text.

**Pass when:** provider unavailable, timeout, and malformed output are visible to the user and never look like generated results.

## Priority 2 — Fix search quality and mailbox-scale behavior

### Issue 4 — Make semantic search return semantic matches efficiently (P1 in the review; next work batch for personal use)

Combine lexical and vector candidate IDs before ranking so a relevant email can appear without exact query words. PostgreSQL uses indexed top-k; SQLite JSON vectors use a bounded scan of the newest 5,000 messages and keep the top 50 candidates in memory. A native SQLite vector index remains future work.

**Status:** Semantic-only matches are covered on SQLite. The local SQLite scan is bounded but can miss older semantic matches outside its 5,000-message window.

**Pass when:** exact-term, synonym, account/date scope, empty-index, and larger-mailbox cases return sensible bounded results.

The semantic-only SQLite case passes. The 5,000-message cap trades older-message recall for bounded local work; PostgreSQL uses indexed top-k.

## Priority 3 — Verify personal Windows launch

### Issue 9 — Deliver new mail as Windows notifications while Zeny is in the tray

Use one grouped Windows toast per successful check, not one toast per email. The title gives the new-message count. The first body line gives urgent and important counts. Each of up to five urgent and five important messages gets one line with sender, subject, and what the email contains, using its AI summary or intent/snippet fallback; additional flagged items are counted. An optional setting appends the original snippet. If no messages are flagged, say so. Show no toast when there is no new mail. Check recent Gmail at app startup and at the chosen hourly interval. At first enablement, use the most recent interval as the baseline to avoid a mailbox-wide notification flood. Start hidden at Windows sign-in when enabled; closing the window keeps Zeny in the tray, while Exit Zeny stops background checks. Windows controls the outer toast appearance; Zeny controls the title and message content.

**Status:** Implemented in the app and settings. The updated grouped-summary installer is built. Windows toast delivery still needs an installed-app smoke check. Windows notification permission and system notification settings must allow Zeny.

**Pass when:** after enabling alerts and sign-in launch, a check with new mail produces one grouped toast with accurate one-line content summaries for flagged emails, no per-email toasts are sent, no duplicate summary appears on the next poll, and scheduled checks continue with the window closed.

### Issue 7 — Make build checks repeatable (P2)

Keep backend tests, frontend tests, frontend production build, Rust checks, Python lint, and frontend lint runnable from the repository. Fix failures and record results before replacing the app used day to day. Add dependency scanning when practical; Python dependencies currently lack a reproducible lockfile.

**Status:** 123 backend tests, 24 frontend tests, frontend lint/build, backend Ruff, `cargo check`, NSIS package build, `npm audit`, and `pip-audit` pass on this laptop. The Python environment and frontend report no known vulnerable packages. Python dependencies have a hash-pinned lockfile. A Windows GitHub Actions quality gate now runs these checks on pushes and pull requests; its first hosted run is still pending.

**Pass when:** all required checks complete successfully in a repeatable local or CI run.

### Issue 8 — Build and smoke-test the Windows app (P2)

Build the Tauri application and local NSIS installer with the repository scripts. Verify that the frontend and Python sidecar are bundled; install it; create/use the desktop shortcut; launch and close it; and confirm the database reaches ready state. Use a separate test profile and disposable Gmail account. Preserve the current personal profile and untracked `Zeny.exe` until the replacement package is validated.

Test connect, sync, read, enabled modify actions, send approval, disconnect/reconnect, backup preview, and any implemented restore path. Do not test destructive restore against the only copy of personal data.

**Status:** NSIS installer builds successfully. It has not been installed or launched, and live Gmail smoke checks are pending.

**Pass when:** the installed app launches from the Windows desktop and completes the personal-use smoke checks without relying on development tools.

## Public GitHub and open-source release track

Start this after the personal-use gates pass. A public source repository and an installable app are separate deliverables: public source alone does not give users a tested Windows installer, OAuth access, or safe defaults.

GitHub visibility is set to **private during preparation**. Do not publish or push the repository until the release checks pass. The project license selected for preparation is **Apache-2.0**; the root `LICENSE` file has been added. Confirm the copyright holder and rights to license all first-party code before making the repository public.

### A. Choose and apply a project license

The chosen license is Apache-2.0. The root `LICENSE` contains the standard license terms. Verify the copyright holder and ownership before publication ([GitHub licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)).

Options, depending on what rights you want to grant:

- **MIT** if you want a short, permissive license that allows broad reuse with attribution ([summary](https://choosealicense.com/licenses/mit/)).
- **Apache-2.0** if you want permissive reuse plus an express patent grant and notice requirements ([summary](https://choosealicense.com/licenses/apache-2.0/)).
- **GPL-3.0** if you want redistributed derivative versions to remain under the same copyleft terms.

You do not obtain a license from GitHub: choose the terms, add the license text to a root `LICENSE` file, and make sure you have the rights to license the code. Without a license, default copyright applies and people do not receive general reuse, modification, or distribution rights ([GitHub guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)). A root license does not replace third-party dependency or asset licenses.

Confirm that you own or have permission to license all first-party code. Inventory images, fonts, icons, model files, and third-party dependencies; preserve their separate notices. A project license does not grant rights to Google, Gmail, or Zeny trademarks. The Apache-2.0 selection applies to the project only after the owner confirms the right to license the included first-party work. It does not relicense third-party dependencies or assets.

### B. Prepare the repository for public inspection

1. Review the full Git history and current working tree for `.env` values, OAuth client JSON, API keys, access/refresh tokens, mailbox databases, logs, real-message test fixtures, and build artifacts. If a secret was committed previously, rotate it; deleting it from the latest tree alone is not enough.
2. `Zeny.exe` is excluded from Git. Prefer publishing verified release artifacts separately from source. Scan every artifact before uploading.
3. Add a README with supported Windows versions, source build and install steps, required software, setup and troubleshooting, data locations, uninstall/data deletion, and known limitations.
4. Add `SECURITY.md` with a private vulnerability-reporting contact and supported-version policy. Add a privacy notice describing what stays on-device and what leaves the device when optional cloud AI is enabled.
5. Enable CI for tests, typecheck, lint, builds, secret scanning, dependency/license inventory, and dependency vulnerability scanning. Publish checksums and a software bill of materials with each release.

**Pass when:** a new contributor can inspect the repo without finding personal data or secrets, understand the license and third-party notices, build from source, and report a security issue privately.

### C. Make installation and credentials safe for other people

1. Confirm each Windows user gets a separate database, profile identity, OAuth tokens, encryption key, logs, and backups under that Windows user’s application-data/credential-store context. Test separate Windows accounts and separate app profiles; neither should see the other’s mail or credentials.
2. Do not bundle your Google account credentials, OAuth client configuration, API keys, local database, or tokens. Each installer user must authorize their own Google account and configure their own optional provider keys.
3. Create a production OAuth consent configuration for the published app, document requested scopes and data use, and complete any Google verification required for the chosen scopes and distribution model. Google classifies Gmail read/modify scopes as restricted and send as sensitive; public apps using applicable scopes may need verification. Review its current [Gmail scope guide](https://developers.google.com/workspace/gmail/api/auth/scopes), [OAuth verification guidance](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification), and [user-data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy).
4. Decide whether cloud AI is supported in the public build. Explain the provider and data sent before opt-in. Review the data flow against Google’s policy; restricted-scope data stored on or transmitted to servers can trigger additional security-assessment requirements.
5. Build, sign, and test the Windows installer and update/uninstall behavior on clean Windows machines. Publish it as a GitHub Release with version, checksums, change log, and security contact. Document WebView2, sidecar, firewall, and OAuth setup.

**Pass when:** another person can install from the documented release, authorize only their own account, see the actual requested scopes, use local-only mode without sending message content to a remote model, and uninstall without exposing another user’s credentials or data.

## Can wait before the public release

Code signing, public OAuth verification, vulnerability reporting, release CI, multi-user isolation checks, and broad clean-machine compatibility are not required to keep using a validated local build, but are required or strongly advisable before inviting others to install it. Hosted deployment and multi-user server authorization remain out of scope if the app stays fully local on each person’s laptop.

## Already addressed in the current worktree

- Email star/read/archive/trash/summary routes now check active-profile ownership, with cross-profile regression tests.
- Ollama endpoints are restricted to loopback addresses, with tests for local and remote URLs.
- Untrusted email HTML blocks remote images by default and strips inline/style-tag CSS; remote images require explicit opt-in. Regression tests cover tracking pixels and unsafe CSS.
- Unused UI props/imports that blocked the frontend TypeScript build were removed.

## Completion standard

Call Zeny ready for personal use after Priority 1 passes, search limitations are acceptable or Priority 2 passes, and the installed Windows app passes Priority 3. Call it ready for a public GitHub/Windows release only after the public-release track also passes, the license ownership is confirmed, and the repository is intentionally switched to public. These gates close known issues in this plan; they cannot prove that no defects exist.
