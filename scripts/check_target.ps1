$w = New-Object -ComObject WScript.Shell
$s1 = $w.CreateShortcut("C:\Users\INFOFIX_COMPUTERS\Desktop\Zeny.lnk")
Write-Host "Zeny.lnk Target:" $s1.TargetPath
$s2 = $w.CreateShortcut("C:\Users\INFOFIX_COMPUTERS\Desktop\Zeny - Beyond the Inbox.lnk")
Write-Host "Zeny - Beyond the Inbox.lnk Target:" $s2.TargetPath
