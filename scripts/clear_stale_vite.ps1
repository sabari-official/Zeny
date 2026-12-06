$ErrorActionPreference = "Stop"

$desktopRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\apps\desktop")).TrimEnd("\")
$lockDirectory = Join-Path $desktopRoot "node_modules\.vite\lock"
if (-not (Test-Path -LiteralPath $lockDirectory)) {
    exit 0
}

foreach ($lockFile in Get-ChildItem -LiteralPath $lockDirectory -Filter "*.json" -File) {
    try {
        $record = Get-Content -LiteralPath $lockFile.FullName -Raw | ConvertFrom-Json
        $lockRoot = [System.IO.Path]::GetFullPath([string]$record.root).TrimEnd("\")
        if ($record.command -ne "dev" -or $lockRoot -ine $desktopRoot) { continue }
        if ($record.pid -notmatch '^\d+$') { continue }

        $process = Get-Process -Id ([int]$record.pid) -ErrorAction SilentlyContinue
        $portIsOpen = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue |
            Where-Object { $_.OwningProcess -eq [int]$record.pid }

        if ($process -and $process.ProcessName -eq "node" -and -not $portIsOpen) {
            Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath $lockFile.FullName -Force -ErrorAction SilentlyContinue
            Write-Host "Removed a leftover Zeny development server lock."
        } elseif (-not $process) {
            Remove-Item -LiteralPath $lockFile.FullName -Force -ErrorAction SilentlyContinue
            Write-Host "Removed an expired Zeny development server lock."
        }
    } catch {
        Write-Warning "Could not check Vite's saved launch state: $($_.Exception.Message)"
        exit 1
    }
}

exit 0
