# Backup, Restore and Retention

## 1. Backup types

### Native PostgreSQL backup
Required for full-fidelity recovery. Use PostgreSQL-supported backup tooling appropriate to the installed version. Include database/schema data and document extension prerequisites. Validate exit code, file size, checksum, and backup metadata.

### SQLite export
Portable secondary copy for supported records. Use a versioned export schema and explicit mapping. Clearly state that pgvector indexes, PostgreSQL types, and full-text behavior are not reproduced exactly.

## 2. Manual trigger

- User clicks Create Backup.
- User chooses native PostgreSQL or SQLite export.
- UI displays target path, expected scope, approximate size if available, and sensitivity warning.
- User confirms.
- Job reports progress and result.
- No scheduled backup in initial product unless separately designed and explicitly enabled in a future approved change.

## 3. Restore

- User selects a backup.
- Verify format, checksum, schema/export version, and compatibility.
- Show preview: target, records, version, overwrite/data-loss risks, and recovery options.
- Require explicit confirmation.
- Recommend a fresh native backup before overwriting an existing database.
- Restore into a staging database where practical, validate, then switch/merge according to documented strategy.
- Restore must not trigger Gmail sync or AI processing.
- Test restoration on a clean environment before release.

## 4. Retention and deletion

Define separate retention settings for:
- imported email bodies/metadata,
- attachment files,
- embeddings,
- summaries and extracted entities,
- assistant conversations,
- audit logs,
- backups and exports,
- OAuth credentials.

Deletion must specify propagation across dependent records. Backup copies may continue to contain deleted data until the backup is deleted/expired; explain this to the user. No automatic destructive retention job may run at startup. Any future scheduled retention feature requires explicit product decision and user-visible configuration.
