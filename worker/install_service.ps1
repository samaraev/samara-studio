param(
  [string]$Root = "C:\SamaraWorker",
  [string]$Python = "C:\Python312\python.exe",
  [string]$Config = "C:\SamaraWorker\config.json"
)

$ErrorActionPreference = "Stop"
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this script as Administrator."
}

New-Item -ItemType Directory -Force -Path $Root | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root "work") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root "logs") | Out-Null

$worker = Join-Path $Root "samara_worker.py"
if (-not (Test-Path $worker)) {
  Copy-Item -Path (Join-Path $PSScriptRoot "samara_worker.py") -Destination $worker
}
if (-not (Test-Path $Config)) {
  Copy-Item -Path (Join-Path $PSScriptRoot "config.example.json") -Destination $Config
  Write-Host "Created $Config. Fill in your engine paths, then run this script again." -ForegroundColor Yellow
}

if (-not $env:SAMARA_WORKER_TOKEN -and -not [Environment]::GetEnvironmentVariable("SAMARA_WORKER_TOKEN", "Machine")) {
  Write-Host "Set the token first:  setx /M SAMARA_WORKER_TOKEN `"<WORKER_TOKEN secret>`"" -ForegroundColor Yellow
}

& $Python -m pip install --upgrade pip | Out-Null
& $Python -m pip install -r (Join-Path $PSScriptRoot "requirements.txt") | Out-Null

$nssm = Get-Command nssm -ErrorAction SilentlyContinue
if ($nssm) {
  & nssm stop SamaraWorker 2>$null | Out-Null
  & nssm remove SamaraWorker confirm 2>$null | Out-Null
  & nssm install SamaraWorker $Python "`"$worker`" `"$Config`""
  & nssm set SamaraWorker AppDirectory $Root
  & nssm set SamaraWorker AppStdout (Join-Path $Root "logs\service.out.log")
  & nssm set SamaraWorker AppStderr (Join-Path $Root "logs\service.err.log")
  & nssm set SamaraWorker Start SERVICE_AUTO_START
  & nssm set SamaraWorker AppExit Default Restart
  & nssm set SamaraWorker AppRestartDelay 15000
  & nssm start SamaraWorker
  Write-Host "Installed the SamaraWorker service with NSSM." -ForegroundColor Green
} else {
  $action = "`"$Python`" `"$worker`" `"$Config`""
  schtasks /Create /TN "SamaraWorker" /SC ONSTART /RU "SYSTEM" /RL HIGHEST /TR $action /F | Out-Null
  schtasks /Run /TN "SamaraWorker" | Out-Null
  Write-Host "Installed the SamaraWorker startup task (NSSM not found)." -ForegroundColor Green
}

Write-Host "Worker installed. Check $Root\logs\worker.log and the app's Processing page."