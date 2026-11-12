# Local Development and Verification

Commands below are a starting template. Adapt them to the repository's actual scripts after they are created.

## 1. Python environment

From the repository root:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If PowerShell blocks activation, use the documented organization-approved approach or invoke the virtual environment's Python directly. Do not weaken system execution policy globally just to activate a venv.

## 2. Database migration

After confirming the database URL points to the intended disposable development database:

```powershell
alembic upgrade head
```

Do not run this against a real database until migrations have been reviewed and a native backup exists.

## 3. Frontend dependencies

After `package.json` has been finalized:

```powershell
cd apps/desktop
npm install
npm run typecheck
npm run lint
npm test
```

Use `npm ci` in reproducible CI builds once `package-lock.json` is committed.

## 4. Run services

Start PostgreSQL and, if selected, Ollama manually. Start the backend and Tauri frontend using the project's documented scripts. The app must not start any mail processing just because the services are running.

## 5. Verify before connecting a real account

- API health check works.
- Database health check works.
- App starts with no jobs.
- Restart leaves no auto-resumed jobs.
- Local-only mode has no cloud adapter calls.
- Unit, integration and frontend tests pass.
- Test Gmail OAuth connection does not import mail.
- Explicit import/sync controls show account and scope.
- Logs do not include tokens or email bodies.

## 6. Safe test data

Use a test Gmail account and a disposable PostgreSQL database. Do not use a production mailbox until permission scopes, backup, account isolation, and deletion behavior have been verified.
