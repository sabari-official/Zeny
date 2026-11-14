# PyInstaller Build Specification for Gmail AI Agent Backend Sidecar
# -*- mode: python ; coding: utf-8 -*-

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

block_cipher = None

# Collect all SQLAlchemy, FastAPI, Pydantic, Bleach, and Psycopg hidden imports
hiddenimports = [
    'uvicorn',
    'uvicorn.logging',
    'uvicorn.loops',
    'uvicorn.loops.auto',
    'uvicorn.loops.asyncio',
    'asyncio',
    'asyncio.windows_events',
    'uvicorn.protocols',
    'uvicorn.protocols.http',
    'uvicorn.protocols.http.auto',
    'uvicorn.protocols.websockets',
    'uvicorn.protocols.websockets.auto',
    'uvicorn.lifespan',
    'uvicorn.lifespan.on',
    'psycopg_binary',
    'psycopg',
    'psycopg.pq',
    'psycopg.types',
    'psycopg.types.json',
    'aiosqlite',
    'cryptography',
    'bleach',
    'dateutil',
    'pydantic',
    'pydantic_settings',
    'backend.app.api.v1.health',
    'backend.app.api.v1.system',
    'backend.app.main',
    'backend.app.api.v1.accounts',
    'backend.app.api.v1.emails',
    'backend.app.api.v1.models',
    'backend.app.api.v1.assistant',
    'backend.app.api.v1.tasks',
    'backend.app.api.v1.backups',
    'backend.app.api.v1.brain',
    'backend.app.api.v1.compose',
    'backend.app.services.ai.enrichment_worker',
    'backend.app.services.ai.briefing_service',
    'backend.app.services.gmail.attachment_cache',
    'backend.app.services.audit.audit_service',
]

datas = collect_data_files('bleach')

a = Analysis(
    ['backend/entrypoint.py'],
    pathex=['.'],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter', 'matplotlib', 'numpy', 'scipy', 'pandas'],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='gmail_agent_backend',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
