@echo off
setlocal
set "REPO_ROOT=%~dp0.."
if not exist "D:\temp" mkdir "D:\temp"
set "TEMP=D:\temp"
set "TMP=D:\temp"
set "PYINSTALLER=%REPO_ROOT%\.venv\Scripts\pyinstaller.exe"
if not exist "%PYINSTALLER%" (
  echo PyInstaller is missing from the project virtual environment.
  exit /b 1
)
if not exist "%REPO_ROOT%\src-tauri\binaries" mkdir "%REPO_ROOT%\src-tauri\binaries"
"%PYINSTALLER%" --noconfirm --clean --distpath "%REPO_ROOT%\build\tauri_sidecar" "%REPO_ROOT%\backend_sidecar.spec"
if errorlevel 1 exit /b 1
copy /Y "%REPO_ROOT%\build\tauri_sidecar\gmail_agent_backend.exe" "%REPO_ROOT%\src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe" >nul
if errorlevel 1 exit /b 1
exit /b 0
