param([string]$Root = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))
$ErrorActionPreference = 'Stop'
$verify = Join-Path $Root 'installer\verify-tunnel.ps1'
$builder = Join-Path $Root 'installer\build-tunnel.ps1'
$binary = Join-Path $Root 'dist\runtime\ArcadeTunnel.exe'
$metadata = Join-Path $Root 'dist\runtime\tunnel-build.json'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('arcade-build-test-' + [Guid]::NewGuid().ToString('N'))
$saved = @{}
foreach ($name in @('GOTOOLCHAIN','GOOS','GOARCH','CGO_ENABLED','GOWORK')) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
function Expect-Rejection([scriptblock]$Action, [string]$Pattern) {
  $rejected = $false
  try { & $Action | Out-Null } catch {
    if ($_.Exception.Message -notmatch $Pattern) { throw }
    $rejected = $true
  }
  if (-not $rejected) { throw ('Expected rejection: ' + $Pattern) }
}
try {
  New-Item -ItemType Directory $temp | Out-Null
  $good = & $verify -Binary $binary -Metadata $metadata
  Write-Host 'PASS patched Windows binary and metadata'
  $meta = Get-Content $metadata -Raw -Encoding UTF8 | ConvertFrom-Json
  $meta.sha256 = '0' * 64
  $badMeta = Join-Path $temp 'bad.json'
  $meta | ConvertTo-Json -Depth 6 | Set-Content $badMeta -Encoding UTF8
  Expect-Rejection { & $verify -Binary $binary -Metadata $badMeta } 'metadata does not match'
  Write-Host 'PASS mismatched metadata rejected'
  $fixture = Join-Path $temp 'old-source'
  New-Item -ItemType Directory $fixture | Out-Null
  [IO.File]::WriteAllText((Join-Path $fixture 'go.mod'), "module ontech/arcade-tunnel`n`ngo 1.26.0`n")
  [IO.File]::WriteAllText((Join-Path $fixture 'main.go'), "package main`nfunc main() {}`n")
  $oldBinary = Join-Path $temp 'old.exe'
  $env:GOTOOLCHAIN='go1.26.1'; $env:GOOS='windows'; $env:GOARCH='amd64'; $env:CGO_ENABLED='0'; $env:GOWORK='off'
  Push-Location $fixture
  try { go build -o $oldBinary .; if ($LASTEXITCODE -ne 0) { throw 'Old-toolchain fixture build failed' } } finally { Pop-Location }
  Expect-Rejection { & $verify -Binary $oldBinary } 'pinned patched Go'
  Write-Host 'PASS actual Go 1.26.1 binary rejected'
  $reuse = Join-Path $temp 'installed-copy'
  New-Item -ItemType Directory $reuse | Out-Null
  Copy-Item (Join-Path $Root 'dist\runtime') (Join-Path $reuse 'runtime') -Recurse
  & $builder -Root $reuse
  if ((Get-FileHash (Join-Path $reuse 'dist\runtime\ArcadeTunnel.exe')).Hash -ne (Get-FileHash $binary).Hash) { throw 'Verified fallback changed the binary' }
  if ($env:GOTOOLCHAIN -ne 'go1.26.1') { throw 'Builder did not restore toolchain environment' }
  Write-Host 'PASS source-less packaging accepts verified binary and restores environment'
  Copy-Item $oldBinary (Join-Path $reuse 'runtime\ArcadeTunnel.exe') -Force
  Expect-Rejection { & $builder -Root $reuse } 'pinned patched Go'
  if ((Get-FileHash (Join-Path $reuse 'dist\runtime\ArcadeTunnel.exe')).Hash -ne (Get-FileHash $binary).Hash) { throw 'Rejected fallback overwrote verified output' }
  Write-Host 'PASS stale fallback rejected without overwriting output'
} finally {
  foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
  if (Test-Path $temp) { Remove-Item $temp -Recurse -Force }
}
