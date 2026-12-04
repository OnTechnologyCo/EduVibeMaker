# 억만 아케이드 설치 파일 빌드
#   powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1
# 결과: dist\BillionArcade-Setup-<버전>.exe
# Windows 기본 .NET Framework 컴파일러(csc.exe)만 쓰므로 따로 설치할 도구가 없다.
param([string]$NodeExe = '')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.IO.Compression, System.IO.Compression.FileSystem

$Here  = $PSScriptRoot
$Games = Split-Path -Parent $Here
# Node.js 탐색: 소스 runtime → 기존 설치본 runtime → PATH → Program Files
if (-not $NodeExe) {
  $candidates = New-Object Collections.Generic.List[string]
  [void]$candidates.Add((Join-Path $Games 'runtime\node.exe'))
  try {
    $installed = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\BillionArcade' -ErrorAction Stop).InstallLocation
    if ($installed) { [void]$candidates.Add((Join-Path $installed 'runtime\node.exe')) }
  } catch {}
  try {
    $cmd = Get-Command node -ErrorAction Stop
    if ($cmd.Source) { [void]$candidates.Add($cmd.Source) }
  } catch {}
  if ($env:ProgramFiles) { [void]$candidates.Add((Join-Path $env:ProgramFiles 'nodejs\node.exe')) }
  if (${env:ProgramFiles(x86)}) { [void]$candidates.Add((Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe')) }
  $NodeExe = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
$Dist  = Join-Path $Games 'dist'
$Work  = Join-Path $env:TEMP 'arcade-build'      # 경로 길이 제한을 피하려고 짧은 임시 폴더를 쓴다
$Stage = Join-Path $Work 'payload'
$WindowsDir = if ($env:WINDIR) { $env:WINDIR } elseif ($env:SystemRoot) { $env:SystemRoot } else { Split-Path ([Environment]::SystemDirectory) -Parent }
$csc   = Join-Path $WindowsDir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $WindowsDir 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe(.NET Framework 4)를 찾을 수 없어요' }
if (-not (Test-Path $NodeExe)) { throw "node.exe를 찾을 수 없어요: $NodeExe" }
& $NodeExe -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(':memory:', { timeout: 5000 }); db.exec('CREATE TABLE runtime_check(id TEXT)'); db.close();"
if ($LASTEXITCODE -ne 0) { throw '회원 서비스용 node:sqlite를 지원하는 Node.js 런타임이 필요합니다. 이 릴리스는 Node.js 24.14.0으로 검증했습니다.' }

$now = Get-Date
$Version = $now.ToString('yyyy.MM.dd.HHmm')
$AsmVersion = '1.{0}.{1}.{2}' -f $now.ToString('yy'), [int]$now.ToString('MMdd'), [int]$now.ToString('HHmm')
$GitRevision = ''
try {
  $GitRevision = (& git -C $Games rev-parse --short HEAD 2>$null).Trim()
  if ($LASTEXITCODE -ne 0) { $GitRevision = '' }
  elseif (& git -C $Games status --porcelain 2>$null) { $GitRevision += '-dirty' }
} catch { $GitRevision = '' }

$resolvedWork = [IO.Path]::GetFullPath($Work).TrimEnd('\')
$expectedWork = [IO.Path]::GetFullPath((Join-Path $env:TEMP 'arcade-build')).TrimEnd('\')
if ($resolvedWork -ne $expectedWork -or (Split-Path $resolvedWork -Leaf) -ne 'arcade-build') { throw '빌드 임시 경로 확인 실패' }
if (Test-Path -LiteralPath $resolvedWork) { Remove-Item -LiteralPath $resolvedWork -Recurse -Force }
New-Item -ItemType Directory -Force $Stage, $Dist | Out-Null

$rightsReport = & $NodeExe (Join-Path $Here 'verify-games.js')
if ($LASTEXITCODE -ne 0) { throw '기본 게임 권리 기록 검증 실패' }
$helpReport = & $NodeExe (Join-Path $Here 'verify-help.js')
if ($LASTEXITCODE -ne 0) { throw '도움말 개인정보/캡처 검증 실패' }

& (Join-Path $Here 'build-tunnel.ps1') -Root $Games
if (-not (Test-Path (Join-Path $Dist 'runtime\ArcadeTunnel.exe'))) { throw '터널 연결 모듈 빌드가 필요합니다.' }
& (Join-Path $Here 'build-https.ps1') -Root $Games
if (-not (Test-Path (Join-Path $Dist 'runtime\ArcadeHttps.exe'))) { throw 'HTTPS 모듈 준비가 필요합니다.' }

# ---------- 1. 설치 데이터 모으기 ----------
Write-Host '설치 데이터 모으는 중…'
foreach ($f in 'server.js', 'README.md', 'GAME_DEV_GUIDE.md', 'AGENTS.md', 'CLAUDE.md', 'MANUAL.html', 'LICENSING_POLICY.md', 'PORTAL_DEV_GUIDE.md', 'PLATFORM_GUIDE.md', 'GEMINI.md', 'config.example.json') { Copy-Item (Join-Path $Games $f) $Stage }
foreach ($f in 'README.ko.md','LICENSE','THIRD_PARTY_NOTICES.md','SECURITY.md','PRIVACY.md','CONTRIBUTING.md','public-release.json') { if (Test-Path (Join-Path $Games $f)) { Copy-Item (Join-Path $Games $f) $Stage } }
if (Test-Path (Join-Path $Games 'docs')) { Copy-Item (Join-Path $Games 'docs') $Stage -Recurse }
if (Test-Path (Join-Path $Games 'manual')) { Copy-Item (Join-Path $Games 'manual') $Stage -Recurse }
Copy-Item (Join-Path $Games 'hub') $Stage -Recurse
Copy-Item (Join-Path $Games 'admin') $Stage -Recurse
if (-not (Test-Path (Join-Path $Games 'lib\image-codecs\node_modules\@jsquash\webp\codec\dec\webp_dec.wasm'))) { throw 'Run npm ci --prefix lib/image-codecs --ignore-scripts before building.' }
if (-not (Test-Path (Join-Path $Games 'lib\model-codecs\node_modules\gltf-validator\index.js'))) { throw 'Run npm ci --prefix lib/model-codecs --ignore-scripts before building.' }
Copy-Item (Join-Path $Games 'lib') $Stage -Recurse
Copy-Item (Join-Path $Games 'account') $Stage -Recurse
Copy-Item (Join-Path $Games 'ui') $Stage -Recurse
$hubHash = (Get-FileHash (Join-Path $Stage 'hub\index.html') -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText((Join-Path $Stage 'hub\.installed.sha256'), $hubHash)
New-Item -ItemType Directory -Force (Join-Path $Stage 'tray') | Out-Null
foreach ($f in 'ArcadeTray.ps1', 'GameManager.ps1', 'start-tray.vbs') { Copy-Item (Join-Path $Games "tray\$f") (Join-Path $Stage 'tray') }
# 설치된 PC에서도 설치 파일을 다시 만들 수 있게 빌드 도구를 함께 넣는다
New-Item -ItemType Directory -Force (Join-Path $Stage 'installer') | Out-Null
foreach ($f in 'Setup.cs', 'UiLanguage.cs', 'build.ps1', 'build-tunnel.ps1', 'verify-tunnel.ps1', 'build-https.ps1', 'app.manifest', 'NODE-LICENSE.txt', 'default-games.json', 'verify-games.js', 'verify-help.js') { Copy-Item (Join-Path $Here $f) (Join-Path $Stage 'installer') }

# 공개 상태인 게임만 넣는다
$gameCount = 0
New-Item -ItemType Directory -Force (Join-Path $Stage 'titles') | Out-Null
$defaultGames = Get-Content -LiteralPath (Join-Path $Here 'default-games.json') -Raw | ConvertFrom-Json
foreach ($id in $defaultGames) {
  $d = Get-Item -LiteralPath (Join-Path $Games ('titles\' + $id))
  $gj = Join-Path $d.FullName 'game.json'
  if (-not (Test-Path (Join-Path $d.FullName 'index.html')) -or -not (Test-Path $gj)) { throw "필수 게임 누락: $id" }
  $meta = [IO.File]::ReadAllText($gj, [Text.Encoding]::UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json
  if ($meta.hidden) { throw "기본 게임이 숨김 상태입니다: $id" }
  Copy-Item $d.FullName (Join-Path $Stage 'titles') -Recurse
  $gameCount++
}

New-Item -ItemType Directory -Force (Join-Path $Stage 'runtime') | Out-Null
Copy-Item $NodeExe (Join-Path $Stage 'runtime\node.exe')
foreach ($component in @('ArcadeTunnel.exe','tunnel-build.json','tunnel-licenses')) { Copy-Item -LiteralPath (Join-Path $Dist ('runtime\' + $component)) -Destination (Join-Path $Stage 'runtime') -Recurse -Force }
foreach ($component in @('ArcadeHttps.exe','https-build.json','https-licenses')) { Copy-Item -LiteralPath (Join-Path $Dist ('runtime\' + $component)) -Destination (Join-Path $Stage 'runtime') -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $Dist 'runtime') | Out-Null
[IO.File]::WriteAllText((Join-Path $Stage 'BUNDLE_REVIEW.json'), ($rightsReport -join [Environment]::NewLine), (New-Object Text.UTF8Encoding $false))
$nodeVer = (& $NodeExe --version).Trim()
$lic = Join-Path $Here 'NODE-LICENSE.txt'
if (Test-Path $lic) { Copy-Item $lic (Join-Path $Stage 'runtime\LICENSE.txt') }
[IO.File]::WriteAllText((Join-Path $Stage 'runtime\VERSION.txt'), "Node.js $nodeVer (https://nodejs.org) - MIT License`r`n", (New-Object Text.UTF8Encoding $false))
[IO.File]::WriteAllText((Join-Path $Stage 'VERSION.txt'), "억만 아케이드 $Version`r`n", (New-Object Text.UTF8Encoding $true))
$deployInfo = [ordered]@{
  app = 'BillionArcade'
  version = $Version
  deployType = 'installer'
  builtAt = $now.ToString('o')
  gitCommit = $GitRevision
}
[IO.File]::WriteAllText((Join-Path $Stage 'DEPLOY_INFO.json'), (($deployInfo | ConvertTo-Json) + [Environment]::NewLine), (New-Object Text.UTF8Encoding $false))

# ---------- 2. 아이콘 (16~256px PNG를 담은 ICO) ----------
function New-IconBitmap([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.Clear([System.Drawing.Color]::Transparent)
  $r = New-Object System.Drawing.RectangleF 0, 0, $size, $size
  $rad = $size * 0.24; $dd = $rad * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, $dd, $dd, 180, 90); $path.AddArc($size - $dd, 0, $dd, $dd, 270, 90)
  $path.AddArc($size - $dd, $size - $dd, $dd, $dd, 0, 90); $path.AddArc(0, $size - $dd, $dd, $dd, 90, 90); $path.CloseFigure()
  $br = New-Object System.Drawing.Drawing2D.LinearGradientBrush $r, ([System.Drawing.Color]::FromArgb(124, 58, 237)), ([System.Drawing.Color]::FromArgb(236, 72, 153)), 45
  $g.FillPath($br, $path)
  $w = [System.Drawing.Brushes]::White
  $s = $size / 32.0
  $g.FillEllipse($w, 4 * $s, 10 * $s, 11 * $s, 13 * $s)
  $g.FillEllipse($w, 17 * $s, 10 * $s, 11 * $s, 13 * $s)
  $g.FillRectangle($w, 9 * $s, 10 * $s, 14 * $s, 11 * $s)
  $c = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(124, 58, 237))
  $g.FillRectangle($c, 6.5 * $s, 15 * $s, 7 * $s, 2.4 * $s)
  $g.FillRectangle($c, 8.8 * $s, 12.7 * $s, 2.4 * $s, 7 * $s)
  $g.FillEllipse($c, 19 * $s, 12.5 * $s, 3.4 * $s, 3.4 * $s)
  $g.FillEllipse($c, 22.3 * $s, 16 * $s, 3.4 * $s, 3.4 * $s)
  $g.Dispose()
  return $bmp
}
function Save-Ico([string]$file) {
  $sizes = 16, 24, 32, 48, 64, 128, 256
  $pngs = foreach ($sz in $sizes) { $b = New-IconBitmap $sz; $ms = New-Object IO.MemoryStream; $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose(); , $ms.ToArray() }
  $fs = [IO.File]::Create($file); $bw = New-Object IO.BinaryWriter $fs
  $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$sizes.Count)
  $offset = 6 + 16 * $sizes.Count
  for ($i = 0; $i -lt $sizes.Count; $i++) {
    $sz = $sizes[$i]; $bw.Write([byte]$(if ($sz -ge 256) { 0 } else { $sz })); $bw.Write([byte]$(if ($sz -ge 256) { 0 } else { $sz }))
    $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([UInt16]1); $bw.Write([UInt16]32)
    $bw.Write([UInt32]$pngs[$i].Length); $bw.Write([UInt32]$offset); $offset += $pngs[$i].Length
  }
  foreach ($p in $pngs) { $bw.Write($p) }
  $bw.Close()
}
$ico = Join-Path $Work 'app.ico'
Save-Ico $ico
Copy-Item $ico (Join-Path $Stage 'tray\arcade.ico')

# ---------- 3. 압축 ----------
Write-Host '압축 중…'
$payloadBytes = (Get-ChildItem $Stage -Recurse -File | Measure-Object Length -Sum).Sum
$zip = Join-Path $Work 'payload.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($Stage, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)

# ---------- 4. 컴파일 ----------
Write-Host '컴파일 중…'
$src = [IO.File]::ReadAllText((Join-Path $Here 'Setup.cs'), [Text.Encoding]::UTF8)
$src = $src.Replace('__VERSION__', $Version).Replace('__ASMVERSION__', $AsmVersion).Replace('__GAMECOUNT__', [string]$gameCount).Replace('__PAYLOADMB__', [string][math]::Ceiling($payloadBytes / 1MB))
$srcOut = Join-Path $Work 'Setup.cs'
[IO.File]::WriteAllText($srcOut, $src, (New-Object Text.UTF8Encoding $true))
$fwDir = Split-Path $csc
$exe = Join-Path $Dist "BillionArcade-Setup-$Version.exe"
$cscArgs = @(
  '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001',
  "/win32icon:$ico", "/win32manifest:$(Join-Path $Here 'app.manifest')",
  "/resource:$zip,payload.zip", "/resource:$(Join-Path $Games 'ui\strings.json'),ArcadeStrings",
  '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll', '/reference:System.Web.Extensions.dll',
  "/reference:$fwDir\System.IO.Compression.dll", "/reference:$fwDir\System.IO.Compression.FileSystem.dll", '/reference:System.Management.dll',
  "/out:$exe", $srcOut, (Join-Path $Here 'UiLanguage.cs')
)
& $csc @cscArgs
if ($LASTEXITCODE -ne 0) { throw "컴파일 실패 (코드 $LASTEXITCODE)" }

# 최신 빌드를 고정 이름으로도 복사
Copy-Item $exe (Join-Path $Dist 'BillionArcade-Setup.exe') -Force
$hash = (Get-FileHash $exe -Algorithm SHA256).Hash
[IO.File]::WriteAllText(($exe + '.sha256'), ($hash + ' *' + [IO.Path]::GetFileName($exe) + [Environment]::NewLine))
[IO.File]::WriteAllText((Join-Path $Dist 'BillionArcade-Setup.exe.sha256'), ($hash + ' *BillionArcade-Setup.exe' + [Environment]::NewLine))
Write-Host ''
Write-Host "완료: $exe"
Write-Host ("크기: {0:N1} MB · 게임 {1}개 · Node.js {2} · 설치 후 {3:N0} MB" -f ((Get-Item $exe).Length / 1MB), $gameCount, $nodeVer, ($payloadBytes / 1MB))
Write-Host "SHA256: $hash"

