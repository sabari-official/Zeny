@echo off
title Zeny - Beyond the Inbox // Building Application
color 0A
echo ========================================================
echo   ZENY - Beyond the Inbox // Production Packaging
echo ========================================================
echo.
set "TEMP=D:\temp"
set "TMP=D:\temp"
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
cd /d "%~dp0"

echo [1/4] Ensuring build environment and temp storage...
if not exist "D:\temp" mkdir "D:\temp"

echo [2/4] Cleaning old release locks...
taskkill /F /IM aura_backend.exe >nul 2>&1
taskkill /F /IM gmail-ai-agent.exe >nul 2>&1
taskkill /F /IM Zeny.exe >nul 2>&1
if exist "src-tauri\target\release\aura_backend.exe" del /f /q "src-tauri\target\release\aura_backend.exe" 2>nul
if exist "src-tauri\target\release\gmail-ai-agent.exe" del /f /q "src-tauri\target\release\gmail-ai-agent.exe" 2>nul
if exist "src-tauri\target\release\Zeny.exe" del /f /q "src-tauri\target\release\Zeny.exe" 2>nul

echo [3/4] Running Full Production Build (PyInstaller + Vite + Cargo release + NSIS)...
echo This will take approximately 3-4 minutes. Please wait...
echo.
call npm --prefix apps/desktop run tauri:build

if errorlevel 1 (
    echo.
    echo ========================================================
    echo Build failed. Check errors above.
    echo ========================================================
    pause
    exit /b 1
)

if exist "src-tauri\target\release\gmail-ai-agent.exe" (
    copy /Y "src-tauri\target\release\gmail-ai-agent.exe" "src-tauri\target\release\Zeny.exe" >nul 2>&1
)
powershell -ExecutionPolicy Bypass -File "%~dp0scripts\create_shortcut.ps1"

echo.
echo ========================================================
echo BUILD SUCCESSFUL! Windows Installer created.
echo ========================================================
echo.
explorer "%~dp0src-tauri\target\release\bundle\nsis"
pause

