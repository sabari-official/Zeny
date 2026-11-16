@echo off
title Zeny - Beyond the Inbox (Dev Mode)
color 0B
echo ========================================================
echo   ZENY - Beyond the Inbox // Development Environment
echo ========================================================
echo.
set "TEMP=D:\temp"
set "TMP=D:\temp"
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
cd /d "%~dp0"

echo [1/3] Ensuring temp directory exists at D:\temp...
if not exist "D:\temp" mkdir "D:\temp"

echo [2/3] Checking and cleaning target binary locks and ports...
taskkill /F /IM gmail-ai-agent.exe >nul 2>&1
taskkill /F /IM Zeny.exe >nul 2>&1
taskkill /F /IM aura_backend.exe >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5173') do taskkill /F /PID %%a >nul 2>&1
if not exist "src-tauri\target\debug" mkdir "src-tauri\target\debug" 2>nul
if exist "src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe" (
  copy /Y "src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe" "src-tauri\target\debug\aura_backend.exe" >nul 2>&1
)

echo [3/3] Launching Tauri Dev Server (Vite + Tauri Sidecar)...
echo.
call npm --prefix apps/desktop run tauri:dev

echo.
echo ========================================================
echo Dev server stopped with code %ERRORLEVEL%.
echo ========================================================
pause

