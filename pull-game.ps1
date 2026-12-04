# 설치 폴더에서 만든(또는 AI가 고친) 게임을 소스로 가져온다
#   powershell -NoProfile -ExecutionPolicy Bypass -File pull-game.ps1 -Games swish-shot
#   ... -File pull-game.ps1 -Games runner,idle-hero -Force   # 소스에 이미 있어도 덮어쓰기
# 가져온 뒤에는 git으로 변경 내용을 확인하고 커밋한다.
# Windows PowerShell 5.1에서 한글이 깨지지 않도록 이 파일은 UTF-8(BOM)으로 저장한다.
param(
  [Parameter(Mandatory = $true)][string[]]$Games,
  [string]$Target = '',
  [switch]$Force
)
$ErrorActionPreference = 'Stop'
$Src = $PSScriptRoot
if (-not $Target) {
  try { $Target = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\BillionArcade' -ErrorAction Stop).InstallLocation } catch {}
  if (-not $Target) { $Target = Join-Path $env:LOCALAPPDATA 'BillionArcade' }
}
foreach ($id in $Games) {
  if ($id -notmatch '^[a-z0-9][a-z0-9-]*$') { throw "잘못된 게임 ID: $id" }
  $from = Join-Path $Target "titles\$id"; $to = Join-Path $Src "titles\$id"
  if (-not (Test-Path $from)) { throw "설치 폴더에 없는 게임: $id" }
  if ((Test-Path $to) -and -not $Force) { throw "소스에 이미 있어요: $id (덮어쓰려면 -Force)" }
  $meta = [IO.File]::ReadAllText((Join-Path $from 'game.json'), [Text.Encoding]::UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json
  if ($meta.hidden) { Write-Host "주의: $id 는 아직 숨김(hidden:true) 상태예요." }
  if (Test-Path $to) { [IO.Directory]::Delete($to, $true) }
  Copy-Item -LiteralPath $from -Destination $to -Recurse
  Write-Host "가져옴: $id ($($meta.title))"
}
Write-Host '완료 — git status로 확인한 뒤 커밋하세요.'
