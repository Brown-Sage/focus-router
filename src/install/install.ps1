# Focus Router helper installer for Windows. Must run elevated (UAC).
# Usage (from main.ts):
#   powershell -File install.ps1 -ElectronExe <exe> -HelperJs <js> -Token <hex>
param(
  [Parameter(Mandatory = $true)][string]$ElectronExe,
  [Parameter(Mandatory = $true)][string]$HelperJs,
  [Parameter(Mandatory = $true)][string]$Token
)

$ErrorActionPreference = 'Stop'
$ServiceName = 'FocusRouterHelper'
$Dir = Join-Path $env:ProgramData 'Focus Router'

New-Item -ItemType Directory -Force -Path $Dir | Out-Null
Copy-Item $HelperJs (Join-Path $Dir 'helper.js') -Force

# Token file: readable only by SYSTEM and Administrators.
$TokenPath = Join-Path $Dir 'token'
Set-Content -Path $TokenPath -Value $Token -NoNewline
& icacls $TokenPath /inheritance:r /grant:r 'SYSTEM:F' /grant:r 'Administrators:F' | Out-Null

# Idempotent reinstall: remove any previous service first.
& sc.exe stop $ServiceName 2>$null | Out-Null
& sc.exe delete $ServiceName 2>$null | Out-Null
Start-Sleep -Seconds 1

$BinPath = "`"$ElectronExe`" --focus-helper `"$Dir\helper.js`""
& sc.exe create $ServiceName "binPath= $BinPath" start= auto DisplayName= 'Focus Router Helper' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "sc.exe create failed ($($LASTEXITCODE))" }
& sc.exe description $ServiceName 'Focus Router privileged DNS helper' | Out-Null
# Mirror systemd Restart=always: restart on crash, give up counter resets daily.
& sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/5000/restart/10000 | Out-Null
& sc.exe start $ServiceName | Out-Null
if ($LASTEXITCODE -ne 0) { throw "sc.exe start failed ($($LASTEXITCODE))" }

Write-Output 'Focus Router helper service installed and started.'
