$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [Environment]::GetFolderPath('Desktop')
$RepoRoot = Split-Path -Parent $PSScriptRoot

$Shortcut = $WshShell.CreateShortcut("$DesktopPath\Zeny - Beyond the Inbox.lnk")

$installedExe = Join-Path $env:LOCALAPPDATA "Programs\Zeny\Zeny.exe"
$releaseExe = Join-Path $RepoRoot "src-tauri\target\release\Zeny.exe"

if (Test-Path $installedExe) {
    $Shortcut.TargetPath = $installedExe
    $Shortcut.WorkingDirectory = (Split-Path -Parent $installedExe)
} elseif (Test-Path $releaseExe) {
    $Shortcut.TargetPath = $releaseExe
    $Shortcut.WorkingDirectory = (Split-Path -Parent $releaseExe)
} else {
    Write-Warning "Zeny.exe has not been built or installed yet. Please run package_app.cmd to create the production desktop application and installer."
    exit 1
}
$Shortcut.Description = "Zeny - Beyond the Inbox Desktop Application"

$iconPath = Join-Path $RepoRoot "src-tauri\icons\icon.ico"
if (Test-Path $iconPath) {
    $Shortcut.IconLocation = "$iconPath,0"
}

$Shortcut.Save()
Write-Output "SUCCESS: Created desktop shortcut at $DesktopPath\Zeny - Beyond the Inbox.lnk"
