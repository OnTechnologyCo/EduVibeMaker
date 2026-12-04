# Build EduVibeMaker Windows Installer (.exe) via Inno Setup 6
# Bundles Node.js runtime\node.exe so teachers need ZERO separate runtime installation.
param(
  [string]$Version = '1.0.0'
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Stage = Join-Path $Root 'build-stage'
$Dist = Join-Path $Root 'dist'

$IsccCandidates = @(
  "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
  "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
  "C:\Program Files\Inno Setup 6\ISCC.exe"
)
$Iscc = $IsccCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Iscc) { throw "Inno Setup 6 (ISCC.exe) not found." }

$NodeExe = (Get-Command node -ErrorAction Stop).Source
Write-Host "Using ISCC: $Iscc"
Write-Host "Bundling Node.js: $NodeExe ($(& $NodeExe -v))"

if (Test-Path $Stage) { Remove-Item -Recurse -Force $Stage }
New-Item -ItemType Directory -Force -Path $Stage, $Dist, (Join-Path $Stage 'runtime'), (Join-Path $Stage 'data'), (Join-Path $Stage 'import'), (Join-Path $Stage 'logs') | Out-Null

# Copy bundled Node.js runtime + Node license
Copy-Item $NodeExe (Join-Path $Stage 'runtime\node.exe')
Copy-Item (Join-Path $Root 'installer\NODE-LICENSE.txt') (Join-Path $Stage 'runtime\NODE-LICENSE.txt')

# Copy root runtime files & docs
$RootFiles = @(
  'server.js', 'config.example.json', 'LICENSE', 'LICENSING_POLICY.md',
  'THIRD_PARTY_NOTICES.md', 'README.md', 'README.ko.md', 'MANUAL.html',
  'LESSON_DEV_GUIDE.md', 'CLAUDE.md', 'GEMINI.md', 'AGENTS.md', 'PLATFORM_GUIDE.md'
)
foreach ($f in $RootFiles) {
  $src = Join-Path $Root $f
  if (Test-Path $src) { Copy-Item $src (Join-Path $Stage $f) }
}
# Create default config.json if absent
Copy-Item (Join-Path $Root 'config.example.json') (Join-Path $Stage 'config.json')

# Copy runtime directories (clean, excluding tests/dev scratch)
$Dirs = @('hub', 'teacher', 'community', 'admin', 'account', 'lib', 'ui', 'tray', 'titles', 'manual')
foreach ($d in $Dirs) {
  $src = Join-Path $Root $d
  if (Test-Path $src) { Copy-Item -Recurse -Force $src (Join-Path $Stage $d) }
}
# Copy UiLanguage.cs needed by tray\ArcadeTray.ps1
New-Item -ItemType Directory -Force -Path (Join-Path $Stage 'installer') | Out-Null
Copy-Item (Join-Path $Root 'installer\UiLanguage.cs') (Join-Path $Stage 'installer\UiLanguage.cs')

# Write DEPLOY_INFO.json
@{
  version = $Version
  deployType = 'inno-setup'
  builtAt = (Get-Date).ToString('o')
} | ConvertTo-Json | Set-Content -Path (Join-Path $Stage 'DEPLOY_INFO.json') -Encoding UTF8

# Compile with Inno Setup
Write-Host "Compiling Inno Setup installer..."
& $Iscc "/DMyAppVersion=$Version" (Join-Path $Root 'installer\EduVibeMaker.iss')
if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }

$ExePath = Join-Path $Dist "EduVibeMaker-Setup-v$Version.exe"
if (-not (Test-Path $ExePath)) { throw "Expected installer not found: $ExePath" }

$Hash = (Get-FileHash -Algorithm SHA256 $ExePath).Hash
$SumFile = Join-Path $Dist 'SHA256SUMS.txt'
"$Hash  $(Split-Path -Leaf $ExePath)" | Set-Content -Path $SumFile -Encoding ASCII

# Cleanup staging dir
Remove-Item -Recurse -Force $Stage

Write-Host "BUILD SUCCESS: $ExePath ($((Get-Item $ExePath).Length) bytes)"
Write-Host "SHA256: $Hash"
