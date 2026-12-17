<#
  Starts the local StayHail development stack, in order:
    1. PostgreSQL 17       127.0.0.1:5432   (portable, %LOCALAPPDATA%\StayHail)
    2. Pending migrations
    3. API                 http://localhost:4000
    4. Admin dashboard     http://localhost:3100
    5. Mobile (Expo)       http://localhost:8081  (press w = web, scan QR = Expo Go)

    powershell -ExecutionPolicy Bypass -File .\start-stayhail.ps1 [-NoMobile] [-NoAdmin] [-Lan]

  -Lan  binds the API to 0.0.0.0 so Expo Go on a phone (same Wi-Fi) can reach it; also set
        mobile/.env EXPO_PUBLIC_API_URL=http://<this PC's IP>:4000.
  Each service opens in its own window (logs are visible there). Stop with .\stop-stayhail.ps1
#>
param([switch]$NoMobile, [switch]$NoAdmin, [switch]$Lan)
$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$Home_ = Join-Path $env:LOCALAPPDATA 'StayHail'
$PgBin = Join-Path $Home_ 'pgsql\bin'
$PgData = Join-Path $Home_ 'pgdata'
$RunDir = Join-Path $Root '.run'
New-Item -ItemType Directory -Force $RunDir | Out-Null

if (-not (Test-Path (Join-Path $PgData 'PG_VERSION')) -or -not (Test-Path (Join-Path $Root 'backend\.env'))) {
  throw 'Not set up yet. Run .\setup-stayhail.ps1 first.'
}

function Start-Postgres {
  # ShellExecute so the server doesn't inherit this console's handles (a piped stdout would never close).
  $psi = New-Object System.Diagnostics.ProcessStartInfo (Join-Path $PgBin 'pg_ctl.exe')
  $psi.Arguments = "-D `"$PgData`" -l `"$(Join-Path $Home_ 'postgres.log')`" -w start"
  $psi.UseShellExecute = $true
  $psi.WindowStyle = 'Hidden'
  $p = [System.Diagnostics.Process]::Start($psi)
  $p.WaitForExit()
  return $p.ExitCode
}
function Test-Port([int]$port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Wait-Http([string]$url, [int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 $url | Out-Null; return $true } catch { Start-Sleep -Milliseconds 800 }
  }
  return $false
}
function Start-Service_([string]$name, [string]$dir, [string]$command, [int]$port) {
  if (Test-Port $port) { Write-Host "  ${name}: port $port already in use - assuming it's running" -ForegroundColor Yellow; return }
  $p = Start-Process powershell -PassThru -WorkingDirectory (Join-Path $Root $dir) `
    -ArgumentList '-NoExit', '-Command', "`$Host.UI.RawUI.WindowTitle = 'StayHail $name'; $command"
  Set-Content -Path (Join-Path $RunDir "$name.pid") -Value $p.Id
  Write-Host "  $name started (window pid $($p.Id))"
}

Write-Host '1/5 PostgreSQL' -ForegroundColor Cyan
& (Join-Path $PgBin 'pg_ctl.exe') -D $PgData status *> $null
if ($LASTEXITCODE -ne 0) {
  if ((Start-Postgres) -ne 0) { throw "PostgreSQL failed to start - see $Home_\postgres.log" }
}
Write-Host '  running on 127.0.0.1:5432'

Write-Host '2/5 Migrations' -ForegroundColor Cyan
Push-Location (Join-Path $Root 'backend'); try { npm run --silent db:migrate; if ($LASTEXITCODE) { throw 'migrations failed' } } finally { Pop-Location }

Write-Host '3/5 API' -ForegroundColor Cyan
$apiLog = Join-Path $RunDir 'api.log'
$apiCmd = "npm run dev 2>&1 | Tee-Object -FilePath '$apiLog'"
if ($Lan) { $apiCmd = "`$env:HOST='0.0.0.0'; $apiCmd" }
Start-Service_ 'api' 'backend' $apiCmd 4000
if (-not (Wait-Http 'http://localhost:4000/health' 60)) { throw 'API did not become healthy - check the "StayHail api" window.' }
Write-Host '  healthy: http://localhost:4000/health'

if (-not $NoAdmin) {
  Write-Host '4/5 Admin dashboard' -ForegroundColor Cyan
  Start-Service_ 'admin' 'admin' 'npm run dev -- -p 3100' 3100
}
if (-not $NoMobile) {
  Write-Host '5/5 Mobile (Expo)' -ForegroundColor Cyan
  Start-Service_ 'mobile' 'mobile' 'npx expo start --port 8081 --offline' 8081
}

if (-not $NoAdmin -and (Wait-Http 'http://localhost:3100/login' 120)) { Start-Process 'http://localhost:3100/login' }
Write-Host "`nStayHail is up:" -ForegroundColor Green
Write-Host '  API     http://localhost:4000   (emails/OTP codes print in the "StayHail api" window)'
if (-not $NoAdmin) { Write-Host '  Admin   http://localhost:3100' }
if (-not $NoMobile) { Write-Host '  Mobile  press w in the "StayHail mobile" window for web, or scan the QR with Expo Go' }
