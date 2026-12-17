<#
  Stops the local StayHail stack started by start-stayhail.ps1 (service windows + PostgreSQL).
  Data is kept: the database stays in %LOCALAPPDATA%\StayHail\pgdata, uploads in backend\storage-data.

    powershell -ExecutionPolicy Bypass -File .\stop-stayhail.ps1 [-KeepDatabase]
#>
param([switch]$KeepDatabase)
$Root = $PSScriptRoot
$RunDir = Join-Path $Root '.run'
$Home_ = Join-Path $env:LOCALAPPDATA 'StayHail'

foreach ($name in 'mobile', 'admin', 'api') {
  $pidFile = Join-Path $RunDir "$name.pid"
  if (Test-Path $pidFile) {
    $id = Get-Content $pidFile
    if (Get-Process -Id $id -ErrorAction SilentlyContinue) {
      taskkill /PID $id /T /F | Out-Null   # the window and every process it started
      Write-Host "stopped $name"
    }
    Remove-Item $pidFile
  }
}

if (-not $KeepDatabase) {
  $pgCtl = Join-Path $Home_ 'pgsql\bin\pg_ctl.exe'
  if (Test-Path $pgCtl) {
    & $pgCtl -D (Join-Path $Home_ 'pgdata') status *> $null
    if ($LASTEXITCODE -eq 0) { & $pgCtl -D (Join-Path $Home_ 'pgdata') -m fast stop | Out-Null; Write-Host 'stopped PostgreSQL' }
  }
}
Write-Host 'StayHail stopped.'
