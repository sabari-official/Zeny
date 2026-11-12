# Deployment, Packaging and Windows Release

## 1. Local deployment components

- Tauri 2 app with bundled frontend assets.
- FastAPI backend packaged as a Windows executable/sidecar.
- Local PostgreSQL service installed separately or detected if already installed.
- Ollama optionally installed separately.
- Local configuration and application data in Windows-appropriate per-user locations.
- No public server required for the single-user desktop product.

## 2. Backend sidecar lifecycle

- Tauri starts the sidecar as an application service, not a processing job.
- Backend binds to loopback only.
- Use a secure per-launch local API session mechanism.
- Detect startup failure, occupied port, missing binary, and crash.
- Stop sidecar gracefully on app exit; handle abrupt exit by marking active jobs interrupted.
- Never resume interrupted jobs automatically.

## 3. PostgreSQL

- Do not bundle a live PostgreSQL data directory inside the installer.
- First-run setup detects a compatible local server or guides installation/configuration.
- Create a least-privilege database role and dedicated database.
- Apply migrations after explicit setup confirmation.
- Verify required extension availability.
- Do not expose PostgreSQL to the public network.
- Provide a documented upgrade and backup-before-migration plan.

## 4. Installer

- Build a signed installer for the supported Windows versions.
- Include app assets and backend sidecar.
- Detect prerequisites and give actionable errors.
- Preserve user data during app upgrade.
- Uninstall must clearly distinguish removing the app from deleting database/mail data.
- Do not silently delete PostgreSQL data or backups.
- Validate install, upgrade, repair, uninstall, and reinstall paths.

## 5. Updates and configuration

- Version app, API, DB schema, prompts, and data exports independently where needed.
- Verify update integrity/signature.
- Run migrations only through a controlled upgrade process with backup and recovery plan.
- Never launch processing jobs as part of app upgrade.
- Document configuration migration and rollback limits.

## 6. Release artifacts

- Installer and version.
- Checksums and signature metadata.
- Release notes.
- Dependency/SBOM report where practical.
- Migration notes.
- Backup/restore guide.
- Known issues and supported environment matrix.
