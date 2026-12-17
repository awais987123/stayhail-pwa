<#
  One-time local development setup for StayHail on Windows (no admin rights, no Docker).
  Safe to re-run: every step skips work that is already done and never deletes data.

    powershell -ExecutionPolicy Bypass -File .\setup-stayhail.ps1

  What it does:
    1. Downloads portable PostgreSQL 17 (official EnterpriseDB binaries) to %LOCALAPPDATA%\StayHail
    2. Creates a local cluster (127.0.0.1:5432, SCRAM passwords) - skipped if it exists
    3. Creates backend/.env with random secrets - skipped if it exists
    4. Creates mobile/.env and admin/.env.local - skipped if they exist
    5. npm ci in backend, admin, mobile
    6. Creates DB roles + database and runs all migrations
#>
$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$PgVersion = '17.12-1'
$Home_ = Join-Path $env:LOCALAPPDATA 'StayHail'
$PgBin = Join-Path $Home_ 'pgsql\bin'
$PgData = Join-Path $Home_ 'pgdata'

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
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function New-Secret([int]$bytes = 48) { node -e "console.log(require('crypto').randomBytes($bytes).toString('base64url'))" }

Step 'Checking prerequisites'
foreach ($cmd in 'node', 'npm', 'git') {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "$cmd is not installed. Install Node.js 20+ (https://nodejs.org) and Git first." }
}
$nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) { throw "Node.js 20+ required (found $(node --version))." }
Write-Host "node $(node --version), npm $(npm --version)"

Step 'PostgreSQL 17 (portable)'
New-Item -ItemType Directory -Force $Home_ | Out-Null
if (-not (Test-Path (Join-Path $PgBin 'postgres.exe'))) {
  $zip = Join-Path $Home_ 'pg17.zip'
  Write-Host "Downloading PostgreSQL $PgVersion binaries (~380 MB)..."
  curl.exe -fSL -o $zip "https://get.enterprisedb.com/postgresql/postgresql-$PgVersion-windows-x64-binaries.zip"
  Write-Host 'Extracting (takes a few minutes)...'
  Expand-Archive -Path $zip -DestinationPath $Home_ -Force
  Remove-Item $zip
}
& (Join-Path $PgBin 'postgres.exe') --version

$envFile = Join-Path $Root 'backend\.env'
$superPw = $null
if (-not (Test-Path (Join-Path $PgData 'PG_VERSION'))) {
  Step 'Initialising local database cluster'
  $superPw = New-Secret 24
  $pwFile = Join-Path $env:TEMP "stayhail-pw-$PID.txt"
  Set-Content -Path $pwFile -Value $superPw -NoNewline -Encoding ascii
  try {
    & (Join-Path $PgBin 'initdb.exe') -D $PgData -U postgres --pwfile=$pwFile --auth=scram-sha-256 --encoding=UTF8 --locale=C | Out-Null
  } finally { Remove-Item $pwFile -ErrorAction SilentlyContinue }
  Add-Content -Path (Join-Path $PgData 'postgresql.conf') -Value "`nlisten_addresses = '127.0.0.1'`nport = 5432`n"
} else { Write-Host 'Cluster already exists - keeping it.' }

Step 'backend/.env'
if (-not (Test-Path $envFile)) {
  if (-not $superPw) { throw "backend/.env is missing but the cluster already exists. Restore backend/.env (it holds the DB passwords) or see TROUBLESHOOTING.md." }
  $owner = New-Secret 24; $app = New-Secret 24
  (Get-Content (Join-Path $Root 'backend\.env.example')) |
    Where-Object { $_ -notmatch '^\s*#' -and $_.Trim() -ne '' } |
    ForEach-Object { ($_ -replace '\s+#.*$', '') } |
    ForEach-Object { $_ -replace 'CHANGE_ME_OWNER', $owner -replace 'CHANGE_ME_APP', $app } |
    ForEach-Object {
      if ($_ -like 'JWT_SECRET=*') { "JWT_SECRET=$(New-Secret)" }
      elseif ($_ -like 'OTP_SECRET=*') { "OTP_SECRET=$(New-Secret)" }
      elseif ($_ -like 'SUPERUSER_DATABASE_URL=*') { "SUPERUSER_DATABASE_URL=postgres://postgres:$superPw@127.0.0.1:5432/postgres" }
      else { $_ }
    } | Set-Content -Encoding ascii $envFile
  Write-Host 'Created backend/.env with fresh random secrets.'
} else { Write-Host 'backend/.env exists - keeping it.' }

Step 'Frontend env files'
$mobileEnv = Join-Path $Root 'mobile\.env'
if (-not (Test-Path $mobileEnv)) { 'EXPO_PUBLIC_API_URL=http://localhost:4000' | Set-Content -Encoding ascii $mobileEnv; Write-Host 'Created mobile/.env' }
$adminEnv = Join-Path $Root 'admin\.env.local'
if (-not (Test-Path $adminEnv)) { 'NEXT_PUBLIC_API_URL=http://localhost:4000' | Set-Content -Encoding ascii $adminEnv; Write-Host 'Created admin/.env.local' }

foreach ($dir in 'backend', 'admin', 'mobile') {
  Step "Installing $dir dependencies (npm ci)"
  Push-Location (Join-Path $Root $dir)
  try { npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw "npm ci failed in $dir" } } finally { Pop-Location }
}

Step 'Starting PostgreSQL'
& (Join-Path $PgBin 'pg_ctl.exe') -D $PgData status *> $null
if ($LASTEXITCODE -ne 0) { if ((Start-Postgres) -ne 0) { throw "PostgreSQL failed to start - see $Home_\postgres.log" } }

Step 'Database roles + migrations'
Push-Location (Join-Path $Root 'backend')
try {
  npm run db:bootstrap; if ($LASTEXITCODE) { throw 'db:bootstrap failed' }
  npm run db:migrate; if ($LASTEXITCODE) { throw 'db:migrate failed' }
} finally { Pop-Location }

Write-Host "`nSetup complete. Start everything with:  .\start-stayhail.ps1" -ForegroundColor Green
