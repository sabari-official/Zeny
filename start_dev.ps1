$Host.UI.RawUI.WindowTitle = "Zeny - Beyond the Inbox (Dev Mode)"
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   ZENY - Beyond the Inbox // Development Environment" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

$env:TEMP = "D:\temp"
$env:TMP = "D:\temp"
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
Set-Location "D:\Gmail_AI_Agent_Production_Docs"

Write-Host "[1/3] Verifying temp directory (D:\temp)..." -ForegroundColor Yellow
if (-not (Test-Path "D:\temp")) { 
    New-Item -ItemType Directory -Path "D:\temp" -Force | Out-Null 
}
Write-Host "      Temp path ready: D:\temp" -ForegroundColor Green

Write-Host "[2/3] Checking file locks on sidecar binary and ports..." -ForegroundColor Yellow
Stop-Process -Name "gmail-ai-agent", "Zeny", "aura_backend" -Force -ErrorAction SilentlyContinue
Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
$sourceBin = "src-tauri\binaries\aura_backend-x86_64-pc-windows-msvc.exe"
$targetDebugBin = "src-tauri\target\debug\aura_backend.exe"
if (Test-Path $sourceBin) {
    if (-not (Test-Path "src-tauri\target\debug")) {
        New-Item -ItemType Directory -Path "src-tauri\target\debug" -Force | Out-Null
    }
    Copy-Item $sourceBin -Destination $targetDebugBin -Force -ErrorAction SilentlyContinue
}

Write-Host "[3/3] Launching Tauri Desktop Dev Server..." -ForegroundColor Yellow
Write-Host "      - Step A: PyInstaller Sidecar compilation (aura_backend.exe)" -ForegroundColor Gray
Write-Host "      - Step B: Vite frontend server (http://127.0.0.1:5173)" -ForegroundColor Gray
Write-Host "      - Step C: Tauri Rust client & Desktop App Window" -ForegroundColor Gray
Write-Host ""

npm --prefix apps/desktop run tauri:dev

