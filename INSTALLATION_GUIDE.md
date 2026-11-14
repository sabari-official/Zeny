# Zeny: Commercial Installation & Deployment Guide

**Application:** Zeny — Beyond the Inbox  
**Target Operating System:** Windows 10 / 11 (64-bit Architecture, x64)  
**Release Version:** 0.1.0  
**Package Format:** Microsoft Windows NSIS Standalone Setup Installer (`.exe`)  
**Package Name:** `Zeny_0.1.0_x64-setup.exe` (54.03 MiB / 56,656,597 bytes)  
**SHA-256 Checksum:** `40B17B76ACCD4FF7903F191881DCE57E320764C305F56242FD5A49F7D85CA179`

---

## 1. Executive Summary & Runtime Architecture

Zeny is packaged as an entirely self-contained commercial Windows desktop software application. It requires **no prerequisite development tools** on the end-user's workstation:
- **No Python runtime or virtual environments required.**
- **No Node.js, npm, or JavaScript package managers required.**
- **No Rust, Cargo, or C++ build tools required.**
- **No Git or developer environment variables required.**

The application bundles:
1. The **Tauri v2 Native Host Executable** (`gmail-ai-agent.exe` / `Zeny.exe`), providing native Windows windowing, hardware-accelerated WebView2 rendering, memory-safe OS integration, and secure loopback supervision.
2. The **PyInstaller Python Backend Sidecar** (`aura_backend.exe`), packaging FastAPI, Uvicorn, SQLAlchemy ORM, cryptographic engines, sanitizers, and AI model adapters into a single native binary.
3. The **Pre-compiled React 18 / Tailwind CSS Production Bundle** embedded directly inside the native shell.

---

## 2. System Requirements

### Hardware Requirements
- **Processor:** 64-bit Intel / AMD dual-core processor (x86_64 / x64 architecture) or higher.
- **Memory (RAM):** 4 GB minimum (8 GB recommended for heavy mailboxes).
- **Disk Storage:** 250 MB free drive storage for application binaries and local caching.
- **Display Resolution:** 1280 × 800 minimum screen resolution (supports high-DPI and multi-monitor scaling).

### Operating System Requirements
- Windows 10 (Version 1903 or higher, 64-bit) or Windows 11.
- **Microsoft Edge WebView2 Runtime:** Pre-installed on Windows 11 and all modern Windows 10 installations. (If missing on legacy LTSC builds, Windows will automatically prompt to install the evergreen WebView2 redistributable from Microsoft).

---

## 3. Standard End-User Installation

1. **Download the Installer:**
   Download [Zeny_0.1.0_x64-setup.exe](file:///d:/Gmail_AI_Agent_Production_Docs/src-tauri/target/release/bundle/nsis/Zeny_0.1.0_x64-setup.exe).

2. **Run Setup:**
   Double-click `Zeny_0.1.0_x64-setup.exe` to launch the Windows Setup wizard.
   > **Note on Windows SmartScreen:** If SmartScreen displays *"Windows protected your PC"*, click **More info** followed by **Run anyway**. (Standard for newly released software prior to organizational code-signing certificate attestation).

3. **Follow the On-Screen Prompts:**
   The installer automatically installs Zeny to the per-user application directory:
   ```
   %LOCALAPPDATA%\Zeny\
   ```
   This ensures installation requires **zero Administrator privileges** and does not alter system-wide Windows directories.

4. **Launch Application:**
   Upon installation completion, setup creates:
   - A **Desktop Shortcut:** `Zeny - Beyond the Inbox`
   - A **Start Menu Item:** `Zeny` inside the Windows Start Menu programs list.
   Launch Zeny by double-clicking either shortcut.

---

## 4. Silent & Enterprise IT Deployment

For enterprise system administrators deploying Zeny across managed workstations using Microsoft Intune, SCCM, or Group Policy Scripts:

### Silent Installation Flag
Execute the setup installer with the `/S` switch (case-sensitive):
```powershell
Start-Process -FilePath ".\Zeny_0.1.0_x64-setup.exe" -ArgumentList "/S" -Wait
```

### Installation Targets & Directory Layout
| Component | Path | Purpose |
| :--- | :--- | :--- |
| **Application Executable** | `%LOCALAPPDATA%\Zeny\gmail-ai-agent.exe` | Main native Tauri desktop binary |
| **Backend Sidecar** | `%LOCALAPPDATA%\Zeny\aura_backend.exe` | Compiled Python engine |
| **Uninstaller** | `%LOCALAPPDATA%\Zeny\uninstall.exe` | Clean uninstallation wizard |
| **Start Menu Shortcut** | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Zeny.lnk` | Windows Start Menu integration |
| **User Data & Secrets** | `%APPDATA%\com.santhosh.zeny\` | Encrypted tokens, local SQLite DB, and configurations |
| **WebView2 Cache** | `%LOCALAPPDATA%\com.santhosh.zeny\EBWebView\` | Isolated browser cache and session state |

---

## 5. Upgrade Safety & Data Preservation

Upgrades are designed to be strictly non-destructive:
- Running a newer setup installer (`Zeny_0.1.x_x64-setup.exe`) safely updates the binaries in `%LOCALAPPDATA%\Zeny\` without touching existing user databases, cached emails, or OAuth credentials.
- Application state and authentication keys reside in `%APPDATA%\com.santhosh.zeny\` and are preserved across updates and restarts.
- Automatic self-healing database migrations execute transparently upon first launch after an upgrade.

---

## 6. Uninstallation

To remove Zeny from your computer:
1. Open Windows **Settings** → **Apps** → **Installed Apps**.
2. Locate **Zeny** and select **Uninstall**.
3. Alternatively, execute the bundled uninstaller:
   ```powershell
   & "$env:LOCALAPPDATA\Zeny\uninstall.exe"
   ```
   Or silently via IT automation:
   ```powershell
   Start-Process -FilePath "$env:LOCALAPPDATA\Zeny\uninstall.exe" -ArgumentList "/S" -Wait
   ```
*(Note: To protect against accidental data loss, uninstallation removes application binaries while retaining your encrypted database in `%APPDATA%\com.santhosh.zeny` unless explicitly purged).*
