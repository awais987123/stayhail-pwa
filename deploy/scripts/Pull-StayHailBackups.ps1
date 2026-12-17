<#
.SYNOPSIS
  Copies StayHail backups from the VPS to this PC (an off-server copy), verifying every file.

.DESCRIPTION
  Pull model: this PC connects to the server over SSH and downloads. The server has no access to this
  PC, so a hacked, wiped or deleted VPS cannot delete or encrypt these copies.

  - Downloads only backup files it does not have yet; never overwrites or deletes a file because the
    server removed it.
  - Verifies each file against the .sha256 written by the backup service; a mismatch is discarded and
    reported (exit code 1).
  - Marks downloaded files read-only.
  - Local retention: deletes copies older than -KeepDays, but always keeps the newest -KeepMin of each kind.

  Uses the OpenSSH client built into Windows (ssh/scp). Schedule it daily with Task Scheduler
  (see docs/BACKUPS.md). Nothing is uploaded anywhere.

.EXAMPLE
  .\Pull-StayHailBackups.ps1 -Server deploy@203.0.113.10 -Destination D:\StayHail-backups
#>
[CmdletBinding()]
param(
  [string]$Server,                                   # user@host of the VPS (SSH key login)
  [string]$RemoteDir = '/opt/stayhail/backups',
  [Parameter(Mandatory)][string]$Destination,
  [int]$KeepDays = 90,
  [int]$KeepMin = 14,
  [string]$LocalSource                               # testing only: copy from a local folder instead of SSH
)
$ErrorActionPreference = 'Stop'
if (-not $Server -and -not $LocalSource) { throw 'Give -Server user@host (or -LocalSource for a local test).' }
$log = Join-Path $Destination 'pull-log.txt'
New-Item -ItemType Directory -Force -Path (Join-Path $Destination 'db'), (Join-Path $Destination 'files') | Out-Null
function Write-Log([string]$m) { $line = "$(Get-Date -Format s) $m"; Write-Host $line; Add-Content -Path $log -Value $line -Encoding utf8 }

# 1. What the server has: every data file that has a checksum (only finished, verified backups get one).
if ($LocalSource) {
  $remote = Get-ChildItem -Path (Join-Path $LocalSource 'db'), (Join-Path $LocalSource 'files') -Filter '*.sha256' |
    ForEach-Object { '{0}/{1}' -f $_.Directory.Name, $_.Name }
} else {
  $remote = & ssh -o BatchMode=yes $Server "cd '$RemoteDir' && ls -1 db/*.sha256 files/*.sha256 2>/dev/null"
  if ($LASTEXITCODE -ne 0 -and -not $remote) { throw "Cannot list $RemoteDir on $Server (SSH key, path or permissions)." }
}

$new = 0; $bad = 0
foreach ($sumRel in $remote) {
  $sumRel = $sumRel.Trim(); if (-not $sumRel) { continue }
  $dataRel = $sumRel -replace '\.sha256$', ''
  $target = Join-Path $Destination $dataRel
  if (Test-Path $target) { continue }                       # already have it: never overwrite
  $tmp = "$target.part"; $tmpSum = "$target.sha256.part"
  try {
    if ($LocalSource) {
      Copy-Item (Join-Path $LocalSource $dataRel) $tmp; Copy-Item (Join-Path $LocalSource $sumRel) $tmpSum
    } else {
      & scp -q -o BatchMode=yes "${Server}:$RemoteDir/$dataRel" $tmp; if ($LASTEXITCODE) { throw "scp failed: $dataRel" }
      & scp -q -o BatchMode=yes "${Server}:$RemoteDir/$sumRel" $tmpSum; if ($LASTEXITCODE) { throw "scp failed: $sumRel" }
    }
    $expected = ((Get-Content $tmpSum -Raw).Trim() -split '\s+')[0].ToLowerInvariant()
    $actual = (Get-FileHash -Algorithm SHA256 $tmp).Hash.ToLowerInvariant()
    if ($expected -ne $actual) { throw "checksum mismatch for $dataRel" }
    Move-Item $tmp $target; Move-Item $tmpSum "$target.sha256"
    Set-ItemProperty -Path $target, "$target.sha256" -Name IsReadOnly -Value $true
    Write-Log "copied and verified $dataRel ($((Get-Item $target).Length) bytes)"; $new++
  } catch {
    Remove-Item $tmp, $tmpSum -Force -ErrorAction SilentlyContinue
    Write-Log "FAILED $dataRel : $($_.Exception.Message)"; $bad++
  }
}

# 2. Local retention (this PC's copies only).
foreach ($kind in @(@{ Dir = 'db'; Filter = '*.dump' }, @{ Dir = 'files'; Filter = '*.tar.gz' })) {
  $all = Get-ChildItem (Join-Path $Destination $kind.Dir) -Filter $kind.Filter | Sort-Object LastWriteTime -Descending
  foreach ($f in ($all | Select-Object -Skip $KeepMin | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) })) {
    foreach ($p in @($f.FullName, "$($f.FullName).sha256")) {
      if (Test-Path $p) { Set-ItemProperty -Path $p -Name IsReadOnly -Value $false; Remove-Item $p -Force }
    }
    Write-Log "retention: removed $($kind.Dir)/$($f.Name)"
  }
}

$latest = Get-ChildItem (Join-Path $Destination 'db') -Filter '*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
Write-Log "done: $new new, $bad failed; newest database copy: $(if ($latest) { $latest.Name } else { 'none' })"
if ($bad) { exit 1 }
