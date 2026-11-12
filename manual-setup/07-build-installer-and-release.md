# Build Installer and Release

## Pre-release checklist

- Pin Python, Node, Rust, Tauri, PostgreSQL and extension compatibility.
- Generate and commit lockfiles.
- Run formatters, lint, type checks, unit/integration/E2E tests.
- Run dependency vulnerability scanning and review findings.
- Run clean database migration and upgrade tests.
- Run native PostgreSQL backup and clean-environment restore.
- Verify SQLite export schema and limitations.
- Verify local-only network behavior.
- Verify manual-only behavior across launch, restart, navigation, OAuth, settings, and model failures.
- Test keyboard, screen reader, focus, contrast, scaling and reduced motion.
- Test on a clean supported Windows environment.
- Build backend sidecar and Tauri installer using the official documented procedure.
- Verify signing/checksum and retain build provenance.
- Test install, upgrade, repair, uninstall, and reinstall.
- Ensure uninstall does not silently delete database/mail data or backups.
- Publish release notes, known issues, migration notes, and recovery instructions.

## Production release gate

Do not label the product production-ready until every critical acceptance test in `docs/13-testing-and-quality-gates.md` passes and unresolved risks are explicitly documented.
