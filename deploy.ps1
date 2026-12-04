# 억만 아케이드 배포: 소스(<repo-root>) → 실행 중인 설치 폴더
#   powershell -NoProfile -ExecutionPolicy Bypass -File deploy.ps1                  # 바뀐 것 전부
#   ... -File deploy.ps1 -Games runner,idle-hero                                      # 특정 게임만
#   ... -File deploy.ps1 -PortalOnly | -GamesOnly | -DryRun | -NoRestart
# - 게임은 숨김 이름(.swap-<id>)으로 복사한 뒤 한 번에 교체한다. 옛 버전은 _backup 에 남는다(실패하면 되돌림).
# - 소스에 없는 게임(설치 폴더에서 AI가 만든 게임 등)은 절대 지우지 않는다. 가져오려면 pull-game.ps1.
# - server.js 또는 tray 파일이 바뀌면 트레이를 다시 시작한다(서버도 같이 재시작, 몇 초 끊김).
# Windows PowerShell 5.1에서 한글이 깨지지 않도록 이 파일은 UTF-8(BOM)으로 저장한다.
param(
  [string]$Target = '',
  [string[]]$Games = @(),
  [string[]]$PortalPaths = @(),
  [switch]$PortalOnly,
  [switch]$GamesOnly,
  [switch]$NoRestart,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$Src = $PSScriptRoot
$IdPattern = '^[a-z0-9][a-z0-9-]*$'

if (-not $Target) {
  try { $Target = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\BillionArcade' -ErrorAction Stop).InstallLocation } catch {}
  if (-not $Target) { $Target = Join-Path $env:LOCALAPPDATA 'BillionArcade' }
}
if (-not (Test-Path (Join-Path $Target 'server.js'))) { throw "설치 폴더를 찾을 수 없어요: $Target (먼저 설치 파일로 설치하세요)" }
Write-Host "소스: $Src"
Write-Host "대상: $Target$(if ($DryRun) { '  [미리보기: 실제로 바꾸지 않음]' })"

# 검증 실패로 기존 서비스가 멈추지 않도록 파일을 복사하기 전에 확인한다.
$licenseGateSource = Join-Path $Src 'dist\runtime\LicenseGate.exe'
if (-not $GamesOnly -and -not $DryRun) {
  if (-not (Test-Path $licenseGateSource)) { throw '먼저 installer\build.ps1로 라이선스 검증기를 빌드하세요.' }
  & $licenseGateSource --check (Join-Path $Target 'license.key')
  if ($LASTEXITCODE -ne 0) { throw '설치본의 라이선스 인증이 필요합니다. 기존 설치본은 변경하지 않았습니다. Setup에서 키를 입력한 뒤 배포하세요.' }
}

function Get-Hash([string]$f) { (Get-FileHash -LiteralPath $f -Algorithm SHA1).Hash }
function Get-GitRevision {
  try {
    $rev = (& git -C $Src rev-parse --short HEAD 2>$null).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $rev) { return '' }
    if (& git -C $Src status --porcelain 2>$null) { $rev += '-dirty' }
    return $rev
  } catch { return '' }
}
function Write-DeploymentMetadata([string]$version) {
  $meta = [ordered]@{
    app = 'BillionArcade'
    version = $version
    deployType = 'source'
    deployedAt = (Get-Date).ToString('o')
    gitCommit = (Get-GitRevision)
  }
  $utf8 = New-Object Text.UTF8Encoding $false
  $nl = [Environment]::NewLine
  [IO.File]::WriteAllText((Join-Path $Target 'DEPLOY_INFO.json'), (($meta | ConvertTo-Json) + $nl), $utf8)
  [IO.File]::WriteAllText((Join-Path $Target 'VERSION.txt'), ("억만 아케이드 $version" + $nl), (New-Object Text.UTF8Encoding $true))
  try {
    $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\BillionArcade'
    if (Test-Path $key) { Set-ItemProperty -Path $key -Name DisplayVersion -Value $version }
  } catch { Write-Warning "프로그램 목록의 버전 갱신 실패: $($_.Exception.Message)" }
}
function Get-DirFingerprint([string]$dir) {
  if (-not (Test-Path $dir)) { return '' }
  $sb = New-Object Text.StringBuilder
  foreach ($f in Get-ChildItem -LiteralPath $dir -Recurse -File | Sort-Object FullName) {
    [void]$sb.Append($f.FullName.Substring($dir.Length)).Append('|').Append((Get-Hash $f.FullName)).Append(';')
  }
  return $sb.ToString()
}
function Move-DirWithRetry([string]$from, [string]$to) {
  for ($i = 0; $i -lt 30; $i++) {
    try { [IO.Directory]::Move($from, $to); return } catch { if ($i -eq 29) { throw }; Start-Sleep -Milliseconds 400 }
  }
}

$changed = New-Object Collections.ArrayList
$needRestart = $false

# ---------- 포털 파일 ----------
if (-not $GamesOnly) {
  $portalFiles = @('server.js', 'MANUAL.html', 'GAME_DEV_GUIDE.md', 'AGENTS.md', 'CLAUDE.md', 'README.md', 'LICENSING_POLICY.md', 'PORTAL_DEV_GUIDE.md', 'PLATFORM_GUIDE.md', 'GEMINI.md', 'README.en.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'SECURITY.md', 'PRIVACY.md', 'CONTRIBUTING.md', 'public-release.json')
  $portalDirs = @('hub', 'admin', 'lib', 'account', 'ui', 'docs', 'manual', 'tray', 'installer')
  $pairs = @()
  $tunnelBinary = Join-Path $Src 'dist\runtime\ArcadeTunnel.exe'
  if (Test-Path -LiteralPath $tunnelBinary) { $pairs += ,@($tunnelBinary, (Join-Path $Target 'runtime\ArcadeTunnel.exe')) }
  $httpsBinary = Join-Path $Src 'dist\runtime\ArcadeHttps.exe'
  if (Test-Path -LiteralPath $httpsBinary) { $pairs += ,@($httpsBinary, (Join-Path $Target 'runtime\ArcadeHttps.exe')) }
  foreach ($extra in @('tunnel-build.json','tunnel-licenses','https-build.json','https-licenses')) {
    $from = Join-Path $Src ('dist\runtime\' + $extra)
    if (Test-Path -LiteralPath $from -PathType Leaf) { $pairs += ,@($from, (Join-Path $Target ('runtime\' + $extra))) }
    elseif (Test-Path -LiteralPath $from -PathType Container) { foreach ($item in Get-ChildItem -LiteralPath $from -Recurse -File) { $pairs += ,@($item.FullName, (Join-Path $Target ('runtime\' + $extra + $item.FullName.Substring($from.Length)))) } }
  }
  if (Test-Path $licenseGateSource) { $pairs += ,@($licenseGateSource, (Join-Path $Target 'runtime\LicenseGate.exe')) }
  foreach ($f in $portalFiles) { if (Test-Path (Join-Path $Src $f)) { $pairs += ,@((Join-Path $Src $f), (Join-Path $Target $f)) } }
  foreach ($d in $portalDirs) {
    $sd = Join-Path $Src $d
    if (-not (Test-Path $sd)) { continue }
    foreach ($f in Get-ChildItem -LiteralPath $sd -Recurse -File) { $pairs += ,@($f.FullName, (Join-Path $Target ($d + $f.FullName.Substring($sd.Length)))) }
  }
  if ($PortalPaths.Count) {
    if (-not $PortalOnly) { throw 'PortalPaths는 PortalOnly와 함께 사용하세요.' }
    $known = @($pairs | ForEach-Object { $_[1].Substring($Target.Length).TrimStart('\').Replace('\','/') })
    foreach ($selected in $PortalPaths) { if ($selected.Replace('\','/') -notin $known) { throw ('알 수 없는 포털 배포 경로: ' + $selected) } }
    $wanted = @($PortalPaths | ForEach-Object { $_.Replace('\','/') })
    $pairs = @($pairs | Where-Object { $_[1].Substring($Target.Length).TrimStart('\').Replace('\','/') -in $wanted })
  }
  # 설치본을 변경하기 전에 실제 바이너리의 툴체인/대상/메타데이터를 검증한다.
  if (@($pairs | Where-Object { $_[0] -eq $tunnelBinary }).Count -gt 0) {
    $null = & (Join-Path $Src 'installer\verify-tunnel.ps1') -Binary $tunnelBinary -Metadata (Join-Path $Src 'dist\runtime\tunnel-build.json')
  }
  # 실행 중인 EXE 교체가 중간에 실패하지 않도록 파일 쓰기 전에 검사한다.
  foreach ($pair in $pairs) {
    if ($pair[1] -eq (Join-Path $Target 'runtime\ArcadeHttps.exe') -and (Test-Path $pair[1]) -and (Get-Hash $pair[0]) -ne (Get-Hash $pair[1])) {
      $active = Get-CimInstance Win32_Process -Filter "Name='ArcadeHttps.exe'" | Where-Object { $_.ExecutablePath -eq $pair[1] }
      if ($active -and -not $DryRun) { throw 'HTTPS 모듈 업데이트 전에 관리자 HTTPS 설정에서 직접 접속 사용을 끄세요. 기존 파일은 변경하지 않았습니다.' }
    }
    if ($pair[1] -eq (Join-Path $Target 'runtime\ArcadeTunnel.exe') -and (Test-Path $pair[1]) -and (Get-Hash $pair[0]) -ne (Get-Hash $pair[1])) {
      $active = Get-CimInstance Win32_Process -Filter "Name='ArcadeTunnel.exe'" | Where-Object { $_.ExecutablePath -eq $pair[1] }
      if ($active -and -not $DryRun) { throw '연결 모듈 업데이트 전에 관리자 터널 설정에서 터널 사용을 끄세요. 기존 파일은 변경하지 않았습니다.' }
    }
  }
  foreach ($p in $pairs) {
    $from = $p[0]; $to = $p[1]
    if ((Test-Path $to) -and (Get-Hash $from) -eq (Get-Hash $to)) { continue }
    $rel = $to.Substring($Target.Length).TrimStart('\')
    [void]$changed.Add("포털: $rel")
    if ($rel -eq 'server.js' -or $rel -like 'tray\*' -or $rel -like 'lib\*' -or $rel -eq 'runtime\LicenseGate.exe' -or $rel -eq 'runtime\ArcadeTunnel.exe' -or $rel -eq 'runtime\ArcadeHttps.exe') { $needRestart = $true }
    if (-not $DryRun) {
      New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
      for ($i = 0; $i -lt 10; $i++) { try { Copy-Item -LiteralPath $from -Destination $to -Force; (Get-Item -LiteralPath $to).IsReadOnly = $false; break } catch { if ($i -eq 9) { throw }; Start-Sleep -Milliseconds 300 } }
    }
  }
}

# ---------- 게임 ----------
if (-not $PortalOnly) {
  $srcTitles = Join-Path $Src 'titles'; $dstTitles = Join-Path $Target 'titles'
  $ids = if ($Games.Count) { $Games } else { (Get-ChildItem -LiteralPath $srcTitles -Directory | Where-Object { $_.Name -match $IdPattern }).Name }
  foreach ($id in $ids) {
    if ($id -notmatch $IdPattern) { throw "잘못된 게임 ID: $id" }
    $sd = Join-Path $srcTitles $id; $td = Join-Path $dstTitles $id
    if (-not (Test-Path $sd)) { throw "소스에 없는 게임: $id" }
    if ((Get-DirFingerprint $sd) -eq (Get-DirFingerprint $td)) { continue }
    [void]$changed.Add("게임: $id$(if (Test-Path $td) { ' (업데이트)' } else { ' (새로 추가)' })")
    if ($DryRun) { continue }
    $stage = Join-Path $dstTitles ".swap-$id"
    if (Test-Path $stage) { [IO.Directory]::Delete($stage, $true) }
    Copy-Item -LiteralPath $sd -Destination $stage -Recurse
    $backup = $null
    try {
      if (Test-Path $td) {
        New-Item -ItemType Directory -Force (Join-Path $Target '_backup') | Out-Null
        $backup = Join-Path $Target ('_backup\{0}-{1}' -f $id, (Get-Date -Format 'yyyyMMdd-HHmmss'))
        Move-DirWithRetry $td $backup
      }
      Move-DirWithRetry $stage $td
    } catch {
      if (-not (Test-Path $td) -and $backup -and (Test-Path $backup)) { Move-DirWithRetry $backup $td }
      if (Test-Path $stage) { [IO.Directory]::Delete($stage, $true) }
      throw "게임 교체 실패($id): $($_.Exception.Message) — 기존 버전은 그대로예요"
    }
  }
}

$metadataMissing = -not (Test-Path (Join-Path $Target 'DEPLOY_INFO.json'))
if (-not $changed.Count -and -not $metadataMissing) { Write-Host '바뀐 것이 없어요.'; exit 0 }
if ($metadataMissing) { [void]$changed.Add('버전 메타데이터: DEPLOY_INFO.json / VERSION.txt') }
$changed | ForEach-Object { Write-Host "  - $_" }

if (-not $DryRun) {
  $deployVersion = (Get-Date).ToString('yyyy.MM.dd.HHmm')
  Write-DeploymentMetadata $deployVersion
  Write-Host "배포 버전: $deployVersion"
}

# ---------- 트레이/서버 재시작 ----------
if ($needRestart -and -not $NoRestart -and -not $DryRun) {
  Write-Host '서버·트레이 파일이 바뀌어서 트레이를 다시 시작해요…'
  $trayPs1 = (Join-Path $Target 'tray\ArcadeTray.ps1').ToLower()
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($trayPs1) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Start-Sleep -Milliseconds 800
  Start-Process -FilePath (Join-Path ([Environment]::SystemDirectory) 'wscript.exe') -ArgumentList ('"' + (Join-Path $Target 'tray\start-tray.vbs') + '"') -WorkingDirectory (Join-Path $Target 'tray') -WindowStyle Hidden
  $port = 18188
  try { $cfg = [IO.File]::ReadAllText((Join-Path $Target 'config.json'), [Text.Encoding]::UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json; if ([int]$cfg.port -gt 0) { $port = [int]$cfg.port } } catch {}
  $ok = $false
  for ($i = 0; $i -lt 30 -and -not $ok; $i++) { Start-Sleep -Seconds 1; try { $ok = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://127.0.0.1:$port/healthz").Content -eq 'ok' } catch {} }
  Write-Host $(if ($ok) { "서버 정상 (포트 $port)" } else { "주의: 서버가 30초 안에 응답하지 않았어요. 트레이 아이콘과 logs\server.err.log를 확인하세요." })
} elseif ($needRestart) {
  Write-Host '참고: 서버·트레이 파일이 바뀌었어요. 적용하려면 트레이 메뉴에서 서버 재시작(트레이 파일은 트레이 재시작)을 하세요.'
}
Write-Host '완료'

