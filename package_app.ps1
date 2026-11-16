$Host.UI.RawUI.WindowTitle = "Zeny - Building Production Windows Application"
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   ZENY - Beyond the Inbox // Production Packaging" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

$env:TEMP = "D:\temp"
$env:TMP = "D:\temp"
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
Set-Location "D:\Gmail_AI_Agent_Production_Docs"

Write-Host "[1/4] Ensuring build environment and temp storage..." -ForegroundColor Yellow
if (-not (Test-Path "D:\temp")) { New-Item -ItemType Directory -Path "D:\temp" -Force | Out-Null }
Write-Host "      Temp path ready: D:\temp" -ForegroundColor Green

Write-Host "[2/4] Cleaning old release locks..." -ForegroundColor Yellow
Stop-Process -Name "aura_backend", "gmail-ai-agent", "Zeny" -Force -ErrorAction SilentlyContinue
$releaseLocks = @(
    "src-tauri\target\release\aura_backend.exe",
    "src-tauri\target\release\gmail-ai-agent.exe",
    "src-tauri\target\release\Zeny.exe"
)
foreach ($file in $releaseLocks) {
    if (Test-Path $file) {
        Remove-Item -Force $file -ErrorAction SilentlyContinue
    }
}
Write-Host "      Release directory clean and unlocked." -ForegroundColor Green

Write-Host "[3/4] Running Full Production Build..." -ForegroundColor Yellow
Write-Host "      - Compiling Python sidecar (PyInstaller)..." -ForegroundColor Gray
Write-Host "      - Compiling React frontend (Vite production bundle)..." -ForegroundColor Gray
Write-Host "      - Compiling Rust native shell (Cargo release)..." -ForegroundColor Gray
Write-Host "      - Generating NSIS Windows Setup Installer (.exe)..." -ForegroundColor Gray
Write-Host ""

npm --prefix apps/desktop run tauri:build

if ($LASTEXITCODE -eq 0) {
    if (Test-Path "src-tauri\target\release\gmail-ai-agent.exe") {
        Copy-Item "src-tauri\target\release\gmail-ai-agent.exe" -Destination "src-tauri\target\release\Zeny.exe" -Force
    }
    if (Test-Path "src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe") {
        Copy-Item "src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe" -Destination "src-tauri\target\release\aura_backend.exe" -Force
        Copy-Item "src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe" -Destination "src-tauri\target\release\aura_backend-x86_64-pc-windows-msvc.exe" -Force
    }

    & "$PSScriptRoot\scripts\create_shortcut.ps1"

    Write-Host ""
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "   BUILD SUCCESSFUL! PRODUCTION DESKTOP APP READY" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host ""
    
    $installerPath = "D:\Gmail_AI_Agent_Production_Docs\src-tauri\target\release\bundle\nsis"
    Write-Host "Windows Setup Installer (.exe):" -ForegroundColor Cyan
    Write-Host "  $installerPath\Zeny_0.1.0_x64-setup.exe" -ForegroundColor White
    Write-Host ""
    Write-Host "Opening installer folder in File Explorer..." -ForegroundColor Yellow
    Invoke-Item $installerPath
} else {
    Write-Host ""
    Write-Host "==========================================================" -ForegroundColor Red
    Write-Host "   BUILD FAILED - Check errors above." -ForegroundColor Red
    Write-Host "==========================================================" -ForegroundColor Red
}

