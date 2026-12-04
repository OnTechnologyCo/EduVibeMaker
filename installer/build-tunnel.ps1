# SSHTunnel SDK 기반 연결 모듈. 실제 인증키/주소 식별키는 빌드에 포함하지 않습니다.
param([string]$Root = '', [string]$GoExe = '')
$ErrorActionPreference = 'Stop'
if (-not $Root) { $Root = Split-Path -Parent $PSScriptRoot }
$source = Join-Path $Root 'tunnel'
$out = Join-Path $Root 'dist\runtime'
New-Item -ItemType Directory -Path $out -Force | Out-Null
if (-not $GoExe) {
  $cmd = Get-Command go.exe -ErrorAction SilentlyContinue
  if ($cmd) { $GoExe = $cmd.Source }
  elseif (Test-Path 'C:\Program Files\Go\bin\go.exe') { $GoExe = 'C:\Program Files\Go\bin\go.exe' }
}
if (-not $GoExe -or -not (Test-Path $GoExe)) { throw 'Go 1.27.3 툴체인을 실행할 수 있는 Go가 필요합니다.' }
$savedEnv = @{}
foreach ($name in @('GOTOOLCHAIN','GOOS','GOARCH','CGO_ENABLED','GOWORK')) { $savedEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
  $env:GOTOOLCHAIN = 'go1.27.3'
  $env:GOOS = 'windows'; $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'; $env:GOWORK = 'off'
  $verify = Join-Path $PSScriptRoot 'verify-tunnel.ps1'
  if (-not (Test-Path (Join-Path $source 'go.mod'))) {
    $installed = Join-Path $Root 'runtime\ArcadeTunnel.exe'
    if (-not (Test-Path $installed)) { throw '터널 모듈 소스 또는 설치된 ArcadeTunnel.exe가 필요합니다.' }
    $null = & $verify -Binary $installed -Metadata (Join-Path $Root 'runtime\tunnel-build.json') -GoExe $GoExe
    Copy-Item -LiteralPath $installed -Destination (Join-Path $out 'ArcadeTunnel.exe') -Force
    foreach ($name in @('tunnel-licenses','tunnel-build.json')) {
      $p = Join-Path $Root ('runtime\' + $name)
      if (-not (Test-Path $p)) { throw ('터널 구성 요소 고지가 없습니다: ' + $name) }
      Copy-Item -LiteralPath $p -Destination $out -Recurse -Force
    }
    return
  }
  Push-Location $source
  try {
    Push-Location (Join-Path $source 'sdk')
    try {
      & $GoExe test ./...
      if ($LASTEXITCODE -ne 0) { throw '중첩 SDK 테스트 실패' }
    } finally { Pop-Location }
    & $GoExe test ./...
    if ($LASTEXITCODE -ne 0) { throw '터널 연결 모듈 테스트 실패' }
    & $GoExe vet ./...
    if ($LASTEXITCODE -ne 0) { throw '터널 연결 모듈 정적 검사 실패' }
    $target = Join-Path $out 'ArcadeTunnel.exe'
    $temp = Join-Path $out ('ArcadeTunnel-' + [Guid]::NewGuid().ToString('N') + '.tmp.exe')
    & $GoExe build -trimpath -buildvcs=false -ldflags '-s -w -H=windowsgui' -o $temp .
    if ($LASTEXITCODE -ne 0) { throw '터널 연결 모듈 빌드 실패' }
    $buildInfo = & $verify -Binary $temp -GoExe $GoExe
    Move-Item -LiteralPath $temp -Destination $target -Force
    $notices = Join-Path $out 'tunnel-licenses'
    New-Item -ItemType Directory -Path $notices -Force | Out-Null
    $goroot = (& $GoExe env GOROOT).Trim()
    Copy-Item -LiteralPath (Join-Path $goroot 'LICENSE') -Destination (Join-Path $notices 'Go-LICENSE.txt') -Force
    $modules = @()
    foreach ($module in @('golang.org/x/crypto','golang.org/x/sys')) {
      $m = (& $GoExe list -m -json $module | Out-String) | ConvertFrom-Json
      if ($LASTEXITCODE -ne 0 -or -not $m.Dir) { throw ('의존 모듈 정보 조회 실패: ' + $module) }
      $license = Join-Path $m.Dir 'LICENSE'
      Copy-Item -LiteralPath $license -Destination (Join-Path $notices (($module -replace '/','-') + '-LICENSE.txt')) -Force
      $modules += @{ module=$m.Path; version=$m.Version; sum=$m.Sum }
    }
    $utf8 = New-Object Text.UTF8Encoding($false)
    $notice = 'SSHTunnel SDK 1.5.0: user-owned project source, derived from the local SSHTunnel project; toolchain metadata updated for security maintenance. No MIT/CC0 license is granted to project code. Go and golang.org/x dependencies retain their own license notices. See docs/SSHTUNNEL.md and tunnel/SDK_PROVENANCE.json.'
    [IO.File]::WriteAllText((Join-Path $notices 'SSHTunnel-NOTICE.txt'), $notice, $utf8)
    $meta = @{ version='1.0.0'; sdkVersion='1.5.0'; builtAt=(Get-Date).ToString('o'); go=$buildInfo.go; goos='windows'; goarch='amd64'; buildInfo=$buildInfo.text; sha256=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant(); modules=$modules }
    [IO.File]::WriteAllText((Join-Path $out 'tunnel-build.json'), ($meta | ConvertTo-Json -Depth 6), $utf8)
    Write-Host ('터널 모듈 빌드 완료: ' + $target)
    Write-Host ('SHA256: ' + $meta.sha256)
  } finally { Pop-Location }

} finally {
  foreach ($name in $savedEnv.Keys) { [Environment]::SetEnvironmentVariable($name, $savedEnv[$name], 'Process') }
}
