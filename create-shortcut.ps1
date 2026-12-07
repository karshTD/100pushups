param(
    [switch]$Desktop
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetBat = Join-Path $Root 'start.bat'
$IconPath = Join-Path $Root 'frontend\public\dumbbell.ico'

if (-not (Test-Path $TargetBat)) {
    throw "Missing launcher script: $TargetBat"
}
if (-not (Test-Path $IconPath)) {
    throw "Missing icon file: $IconPath"
}

$Shell = New-Object -ComObject WScript.Shell

$CmdExe = Join-Path $env:SystemRoot 'System32\cmd.exe'

function New-AppShortcut {
    param([string]$LinkPath)
    $Shortcut = $Shell.CreateShortcut($LinkPath)
    # Target cmd.exe so Windows Explorer allows "Pin to taskbar" (blocked for raw .bat targets).
    $Shortcut.TargetPath = $CmdExe
    $Shortcut.Arguments = "/c `"$TargetBat`""
    $Shortcut.WorkingDirectory = $Root
    $Shortcut.IconLocation = "$IconPath,0"
    $Shortcut.WindowStyle = 7
    $Shortcut.Description = 'Launch 100pushups Fitness Telemetry (Backend + Frontend)'
    $Shortcut.Save()
    Write-Host "Created shortcut: $LinkPath"
}

New-AppShortcut -LinkPath (Join-Path $Root '100pushups.lnk')

if ($Desktop) {
    $DesktopDir = [Environment]::GetFolderPath('Desktop')
    New-AppShortcut -LinkPath (Join-Path $DesktopDir '100pushups.lnk')
}
