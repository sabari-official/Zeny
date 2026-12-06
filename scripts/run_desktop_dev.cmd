@echo off
setlocal
set "REPO_ROOT=%~dp0.."
if not exist "D:\temp" mkdir "D:\temp"
set "TEMP=D:\temp"
set "TMP=D:\temp"
rem A failed Tauri window startup can leave Vite alive without its HTTP listener.
rem Remove only this project's stale Vite lock before starting a new dev session.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%REPO_ROOT%\scripts\clear_stale_vite.ps1"
if errorlevel 1 exit /b 1
for %%I in (node.exe) do set "NODE_EXE=%%~$PATH:I"
if not defined NODE_EXE (
  echo Node.js is required to run the desktop frontend.
  exit /b 1
)
for %%I in ("%NODE_EXE%") do set "NODE_DIR=%%~dpI"
set "NPM_CLI=%NODE_DIR%node_modules\npm\bin\npm-cli.js"
if not exist "%NPM_CLI%" (
  echo Could not locate npm-cli.js beside Node.js.
  exit /b 1
)
"%NODE_EXE%" "%NPM_CLI%" --prefix "%REPO_ROOT%\apps\desktop" run dev -- --host 127.0.0.1
exit /b %ERRORLEVEL%
