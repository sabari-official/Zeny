$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [Environment]::GetFolderPath('Desktop')
$Shortcut = $WshShell.CreateShortcut("$DesktopPath\AURA - Cognitive Mail.lnk")
$Shortcut.TargetPath = "wscript.exe"
$Shortcut.Arguments = '""D:\Gmail_AI_Agent_Production_Docs\AURA_Desktop.vbs""'
$Shortcut.WorkingDirectory = "D:\Gmail_AI_Agent_Production_Docs"
$Shortcut.Description = "AURA Cognitive Mail Workstation"
$Shortcut.Save()
Write-Output "SUCCESS: Created desktop shortcut at $DesktopPath\AURA - Cognitive Mail.lnk"
