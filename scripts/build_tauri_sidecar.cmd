@echo off
setlocal
set "REPO_ROOT=%~dp0.."
if not exist "D:\temp" mkdir "D:\temp"
set "TEMP=D:\temp"
set "TMP=D:\temp"

set "TARGET_BIN=%REPO_ROOT%\src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe"

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$repo = [System.IO.Path]::GetFullPath('%REPO_ROOT%\src-tauri\target\debug'); " ^
  "Get-Process -Name 'aura_backend','gmail-ai-agent' -ErrorAction SilentlyContinue | " ^
  "Where-Object { $_.Path -and $_.Path.StartsWith($repo, [System.StringComparison]::OrdinalIgnoreCase) } | " ^
  "Stop-Process -Force -ErrorAction SilentlyContinue" >nul 2>&1

if "%~1"=="--if-needed" (
  if exist "%TARGET_BIN%" (
    echo [Sidecar] Reusing compiled sidecar binary at %TARGET_BIN%
    if exist "%REPO_ROOT%\src-tauri\target\debug" (
      copy /Y "%TARGET_BIN%" "%REPO_ROOT%\src-tauri\target\debug\aura_backend.exe" >nul 2>&1
    )
    exit /b 0
  )
)

set "VENV_PYTHON=%REPO_ROOT%\.venv\Scripts\python.exe"
if not exist "%VENV_PYTHON%" (
  echo Project virtual environment Python is missing at %VENV_PYTHON%.
  exit /b 1
)
"%VENV_PYTHON%" -m PyInstaller --version >nul 2>&1
if errorlevel 1 (
  echo PyInstaller is missing from the project virtual environment.
  exit /b 1
)
if not exist "%REPO_ROOT%\src-tauri\binaries" mkdir "%REPO_ROOT%\src-tauri\binaries"
"%VENV_PYTHON%" -m PyInstaller --noconfirm --clean --distpath "%REPO_ROOT%\build\tauri_sidecar" "%REPO_ROOT%\backend_sidecar.spec"
if errorlevel 1 exit /b 1
copy /Y "%REPO_ROOT%\build\tauri_sidecar\gmail_agent_backend.exe" "%TARGET_BIN%" >nul
if errorlevel 1 exit /b 1
if exist "%REPO_ROOT%\src-tauri\target\debug" (
  copy /Y "%TARGET_BIN%" "%REPO_ROOT%\src-tauri\target\debug\aura_backend.exe" >nul 2>&1
)
exit /b 0
