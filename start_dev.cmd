@echo off
title Zeny - Beyond the Inbox (Dev Mode)
color 0B
echo ========================================================
echo   ZENY - Beyond the Inbox // Development Environment
echo ========================================================
echo.
set "TEMP=D:\temp"
set "TMP=D:\temp"
cd /d "%~dp0"

echo [1/3] Ensuring temp directory exists at D:\temp...
if not exist "D:\temp" mkdir "D:\temp"

echo [2/3] Checking and cleaning target binary locks...
if exist "src-tauri\target\debug\aura_backend.exe" del /f /q "src-tauri\target\debug\aura_backend.exe" 2>nul

echo [3/3] Launching Tauri Dev Server (Vite + Tauri Sidecar)...
echo.
call npm --prefix apps/desktop run tauri:dev

echo.
echo ========================================================
echo Dev server stopped with code %ERRORLEVEL%.
echo ========================================================
pause

