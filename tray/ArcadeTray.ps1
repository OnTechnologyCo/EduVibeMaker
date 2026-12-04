# EduVibeMaker 교실 서버 트레이
# - server.js(node)를 실행하고 상태를 감시합니다.
# - 트레이 아이콘 색: 초록=실행 중, 주황=시작 중, 회색=중지됨, 빨강=오류
# - Windows PowerShell 5.1 한글 깨짐 방지를 위해 UTF-8(BOM)으로 저장합니다.
param([switch]$Quiet)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$TrayDir   = $PSScriptRoot
$GamesDir  = Split-Path -Parent $TrayDir
if (-not ('BillionArcadeUi.Language' -as [type])) {
  Add-Type -Path (Join-Path $GamesDir 'installer\UiLanguage.cs') -ReferencedAssemblies 'System.dll','System.Core.dll','System.Windows.Forms.dll','System.Drawing.dll','System.Web.Extensions.dll'
}
[BillionArcadeUi.Language]::Initialize($GamesDir, $null, $true)

# 설정: config.json { "port": 18188, "publicUrl": "http://내도메인:18188" }
$Config = $null
try { $Config = [IO.File]::ReadAllText((Join-Path $GamesDir 'config.json'), [Text.Encoding]::UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch {}
$Port = 18188
if ($Config -and [int]$Config.port -gt 0) { $Port = [int]$Config.port }
$LocalUrl  = "http://127.0.0.1:$Port"
$AdminPort = if ($Config -and $Config.adminPort) { [int]$Config.adminPort } elseif ($Port -eq 65535) { 18189 } else { $Port + 1 }
$AdminUrl  = "http://127.0.0.1:$AdminPort"
$TunnelStatusFile = Join-Path $GamesDir 'data\tunnel-status.json'
$LogDir    = Join-Path $GamesDir 'logs'
$DataDir   = Join-Path $GamesDir 'data'
$TrayLog   = Join-Path $LogDir 'tray.log'
$StartupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'EduVibeMaker 교실 서버.lnk'

function Get-LanIPv4 {
  try {
    $ip = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
      Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.PrefixOrigin -ne 'WellKnown' } |
      Sort-Object InterfaceMetric |
      Select-Object -First 1 -ExpandProperty IPAddress
    if ($ip) { return $ip }
  } catch {}
  try {
    $ip = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
      Where-Object { $_.AddressFamily -eq 'InterNetwork' -and $_.IPAddressToString -notmatch '^(127\.|169\.254\.)' } |
      Select-Object -First 1 -ExpandProperty IPAddressToString
    if ($ip) { return $ip }
  } catch {}
  return '127.0.0.1'
}

$LanIp = Get-LanIPv4
$DirectPublicUrl = if ($Config -and $Config.publicUrl) { ([string]$Config.publicUrl).TrimEnd('/') } else { "http://${LanIp}:$Port" }
$PublicUrl = $DirectPublicUrl

# 쓰기 권한 확인 (Program Files 등 읽기 전용 폴더 설치 시 명확히 안내)
$script:isWritable = $true
try {
  New-Item -ItemType Directory -Force $LogDir, $DataDir | Out-Null
  $probe = Join-Path $DataDir '.write-test'
  [IO.File]::WriteAllText($probe, 'ok')
  Remove-Item $probe -Force -ErrorAction SilentlyContinue
} catch {
  $script:isWritable = $false
}

# 트레이는 설치 폴더별로 하나만 실행
$createdNew = $false
$pathKey = [BitConverter]::ToString((New-Object Security.Cryptography.SHA1Managed).ComputeHash([Text.Encoding]::UTF8.GetBytes($GamesDir.ToLowerInvariant()))).Replace('-', '').Substring(0, 12)
$mutex = New-Object System.Threading.Mutex($true, "Local\EduVibeMakerTray-$pathKey", [ref]$createdNew)
if (-not $createdNew) { exit }

function Write-Log([string]$msg) {
  if (-not $script:isWritable) { return }
  try { Add-Content -Path $TrayLog -Value ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8 } catch {}
}

try { . (Join-Path $TrayDir 'GameManager.ps1') } catch { Write-Log "활동 관리자 로드 경고: $($_.Exception.Message)" }

function Get-NodePath {
  $bundled = Join-Path $GamesDir 'runtime\node.exe'
  if (Test-Path $bundled) { return $bundled }
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($p in "$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe") { if (Test-Path $p) { return $p } }
  return $null
}

# ---------- 교육용 상태 아이콘 (학사모 + 상태 색상 원) ----------
function New-StatusIcon([System.Drawing.Color]$color) {
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $bg = New-Object System.Drawing.SolidBrush $color
  $g.FillEllipse($bg, 0, 0, 31, 31)
  $w = [System.Drawing.Brushes]::White
  # 학사모 윗면 다이아몬드
  $cap = [System.Drawing.Point[]]@(
    (New-Object System.Drawing.Point 16, 7),
    (New-Object System.Drawing.Point 27, 13),
    (New-Object System.Drawing.Point 16, 18),
    (New-Object System.Drawing.Point 5, 13)
  )
  $g.FillPolygon($w, $cap)
  # 학사모 아래 테두리
  $g.FillRectangle($w, 10, 18, 12, 5)
  # 술(Tassel)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White, 2)
  $g.DrawLine($pen, 25, 13, 25, 22)
  $pen.Dispose()
  $bg.Dispose()
  $g.Dispose()
  return [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}

$Icons = @{
  running  = New-StatusIcon ([System.Drawing.Color]::FromArgb(16, 185, 129))
  starting = New-StatusIcon ([System.Drawing.Color]::FromArgb(245, 158, 11))
  stopped  = New-StatusIcon ([System.Drawing.Color]::FromArgb(100, 116, 139))
  error    = New-StatusIcon ([System.Drawing.Color]::FromArgb(225, 29, 72))
}
$StateText = @{ running = '실행 중'; starting = '시작 중'; stopped = '중지됨'; error = '오류' }

# ---------- 서버 관리 ----------
$script:proc = $null
$script:wantRunning = $true
$script:startedAt = $null
$script:restartTimes = New-Object System.Collections.ArrayList
$script:restartTotal = 0
$script:state = ''
$script:errorText = ''

function Test-ServerPort {
  $c = New-Object System.Net.Sockets.TcpClient
  try {
    $t = $c.ConnectAsync('127.0.0.1', $Port)
    if ($t.Wait(700)) { return $c.Connected }
    return $false
  } catch { return $false } finally { $c.Close() }
}

function Get-PortOwnerId {
  try { return (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop | Select-Object -First 1).OwningProcess } catch { return $null }
}

function Clear-StrayServer {
  $owner = Get-PortOwnerId
  if (-not $owner) { return $true }
  if ($script:proc -and -not $script:proc.HasExited -and $script:proc.Id -eq $owner) { return $true }
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$owner" -ErrorAction SilentlyContinue
  if ($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -match 'server\.js') {
    Write-Log "기존 교실 서버 프로세스 정리 (PID $owner)"
    Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 20 -and (Get-PortOwnerId); $i++) { Start-Sleep -Milliseconds 150 }
    return $true
  }
  $script:errorText = "포트 $Port 을(를) 다른 프로그램($($p.Name))이 사용 중"
  return $false
}

function Start-ClassroomServer {
  if ($script:proc -and -not $script:proc.HasExited) { return }
  $script:errorText = ''
  if (-not $script:isWritable) {
    $script:wantRunning = $false
    $script:errorText = '설치 폴더 쓰기 권한 없음 (최신 설치 파일로 사용자 폴더에 재설치 필요)'
    Set-TrayState 'error'
    Show-Balloon '교실 서버 쓰기 권한 오류' "설치 폴더($GamesDir)에 데이터를 쓸 수 없습니다. 최신 v1.0.1 설치 파일로 다시 설치해 주세요." 'Error'
    return
  }
  if (-not (Clear-StrayServer)) { Write-Log $script:errorText; Set-TrayState 'error'; return }
  $node = Get-NodePath
  if (-not $node) { $script:errorText = 'node.exe를 찾을 수 없음'; Write-Log $script:errorText; Set-TrayState 'error'; return }
  $out = Join-Path $LogDir 'server.log'
  $err = Join-Path $LogDir 'server.err.log'
  if ((Test-Path $err) -and (Get-Item $err).Length -gt 0) {
    try { Add-Content -Path (Join-Path $LogDir 'server.err.history.log') -Value ("---- {0} ----`r`n{1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), (Get-Content $err -Raw)) -Encoding UTF8 } catch {}
  }
  try {
    $script:proc = Start-Process -FilePath $node -ArgumentList 'server.js' -WorkingDirectory $GamesDir -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
    $null = $script:proc.Handle
    $script:startedAt = Get-Date
    Write-Log "교실 서버 시작 (PID $($script:proc.Id))"
    Set-TrayState 'starting'
  } catch {
    $script:errorText = "서버 실행 실패: $($_.Exception.Message)"
    Write-Log $script:errorText
    Set-TrayState 'error'
  }
}

function Stop-ClassroomServer {
  if ($script:proc -and -not $script:proc.HasExited) {
    Write-Log "교실 서버 중지 (PID $($script:proc.Id))"
    Stop-Process -Id $script:proc.Id -Force -ErrorAction SilentlyContinue
    try { $script:proc.WaitForExit(3000) | Out-Null } catch {}
  }
  $script:proc = $null
}

function Format-Uptime {
  if (-not $script:startedAt -or $script:state -ne 'running') { return '-' }
  $span = (Get-Date) - $script:startedAt
  if ($span.TotalDays -ge 1) { return '{0}일 {1}시간' -f [int][math]::Floor($span.TotalDays), $span.Hours }
  if ($span.TotalHours -ge 1) { return '{0}시간 {1}분' -f [int][math]::Floor($span.TotalHours), $span.Minutes }
  return '{0}분' -f [int][math]::Floor($span.TotalMinutes)
}

# ---------- 간소화된 교육용 트레이 UI ----------
$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = $Icons.starting
$notify.Text = 'EduVibeMaker 교실 서버'
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$miStatus = New-Object System.Windows.Forms.ToolStripMenuItem '상태 확인 중…'
$miStatus.Enabled = $false
$miDetail = New-Object System.Windows.Forms.ToolStripMenuItem ''
$miDetail.Enabled = $false

$miOpenHub = New-Object System.Windows.Forms.ToolStripMenuItem '교실 홈 열기 (학생 수업 포털)'
$miOpenHub.Font = New-Object System.Drawing.Font($miOpenHub.Font, [System.Drawing.FontStyle]::Bold)
$miTeacher = New-Object System.Windows.Forms.ToolStripMenuItem '교사 스튜디오 열기 (성취도 · 리포트)'
$miCommunity = New-Object System.Windows.Forms.ToolStripMenuItem '우리 반 자랑 게시판 열기'
$miCopyUrl = New-Object System.Windows.Forms.ToolStripMenuItem '학생 접속 주소 복사 (같은 Wi-Fi용)'

$miAdminMcp = New-Object System.Windows.Forms.ToolStripMenuItem 'AI MCP 연결 · 관리자 화면 열기'
$miSetupCode = New-Object System.Windows.Forms.ToolStripMenuItem '관리자 설정 코드 · 교사 PIN 확인'
$miManage = New-Object System.Windows.Forms.ToolStripMenuItem '수업 활동 관리 (가져오기·숨김·삭제)…'

$miRestart = New-Object System.Windows.Forms.ToolStripMenuItem '교실 서버 재시작'
$miToggle = New-Object System.Windows.Forms.ToolStripMenuItem '교실 서버 중지'

# 고급 설정 서브메뉴 (상위 메뉴 간소화)
$miAdvanced = New-Object System.Windows.Forms.ToolStripMenuItem '고급 설정 · 폴더'
$miTunnel = New-Object System.Windows.Forms.ToolStripMenuItem '외부 접속 터널 설정 (SSHTunnel)'
$miTunnelState = New-Object System.Windows.Forms.ToolStripMenuItem '터널 상태: 사용 안 함'
$miTunnelState.Enabled = $false
$miInbox = New-Object System.Windows.Forms.ToolStripMenuItem '수업 ZIP 가져오기 폴더 열기'
$miManual = New-Object System.Windows.Forms.ToolStripMenuItem '사용 설명서 열기'
$miLogs = New-Object System.Windows.Forms.ToolStripMenuItem '로그 폴더 열기'
$miFolder = New-Object System.Windows.Forms.ToolStripMenuItem '설치 폴더 열기'
$miAuto = New-Object System.Windows.Forms.ToolStripMenuItem '윈도우 시작 시 자동 실행'
$miAuto.CheckOnClick = $false

[void]$miAdvanced.DropDownItems.Add($miTunnel)
[void]$miAdvanced.DropDownItems.Add($miTunnelState)
[void]$miAdvanced.DropDownItems.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$miAdvanced.DropDownItems.Add($miInbox)
[void]$miAdvanced.DropDownItems.Add($miManual)
[void]$miAdvanced.DropDownItems.Add($miLogs)
[void]$miAdvanced.DropDownItems.Add($miFolder)
[void]$miAdvanced.DropDownItems.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$miAdvanced.DropDownItems.Add($miAuto)

$miExit = New-Object System.Windows.Forms.ToolStripMenuItem '종료 (교실 서버도 중지)'

[void]$menu.Items.Add($miStatus)
[void]$menu.Items.Add($miDetail)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miOpenHub)
[void]$menu.Items.Add($miTeacher)
[void]$menu.Items.Add($miCommunity)
[void]$menu.Items.Add($miCopyUrl)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miAdminMcp)
[void]$menu.Items.Add($miSetupCode)
[void]$menu.Items.Add($miManage)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miRestart)
[void]$menu.Items.Add($miToggle)
[void]$menu.Items.Add($miAdvanced)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miExit)

$notify.ContextMenuStrip = $menu

function Show-Balloon([string]$title, [string]$text, [string]$kind = 'Info') {
  if ($Quiet) { return }
  $notify.BalloonTipTitle = $title
  $notify.BalloonTipText = $text
  $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::$kind
  $notify.ShowBalloonTip(4000)
}

function Update-TunnelMenu {
  $script:PublicUrl = $DirectPublicUrl
  $miTunnelState.Text = '터널 상태: 사용 안 함'
  try {
    if (-not (Test-Path -LiteralPath $TunnelStatusFile)) { return }
    $info = [IO.File]::ReadAllText($TunnelStatusFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
    if (-not $info.enabled) { return }
    $age = ([DateTimeOffset]::Now - [DateTimeOffset]::Parse($info.updatedAt)).TotalSeconds
    if ($age -gt 35 -or $age -lt -10) { $miTunnelState.Text = '터널 상태: 확인 필요'; return }
    $st = [string]$info.services.games.state
    $miTunnelState.Text = '터널 상태: ' + $st
    if ($st -eq 'connected') {
      $url = [Uri]([string]$info.services.games.url)
      if ($url.Scheme -eq 'https' -and -not $url.UserInfo -and $url.IsDefaultPort) {
        $script:PublicUrl = $url.GetLeftPart([UriPartial]::Authority)
      }
    }
  } catch { $miTunnelState.Text = '터널 상태: 오류' }
}

function Update-MenuText {
  Update-TunnelMenu
  $label = $StateText[$script:state]
  $miStatus.Text = "● 교실 서버 $label · 포트 $Port"
  switch ($script:state) {
    'running'  { $miDetail.Text = "가동 $(Format-Uptime) · 학생 접속: $PublicUrl" }
    'starting' { $miDetail.Text = '교실 서버를 켜는 중입니다…' }
    'stopped'  { $miDetail.Text = '아래 메뉴에서 교실 서버를 시작할 수 있어요' }
    'error'    { $miDetail.Text = $(if ($script:errorText) { $script:errorText } else { '서버가 응답하지 않습니다 (로그 확인)' }) }
  }
  $miToggle.Text = $(if ($script:wantRunning) { '교실 서버 중지' } else { '교실 서버 시작' })
  $miAuto.Checked = Test-Path $StartupLnk
}

function Set-TrayState([string]$s) {
  if ($script:state -ne $s) {
    $script:state = $s
    $notify.Icon = $Icons[$s]
    $tip = "EduVibeMaker 교실 서버 - $($StateText[$s]) ($Port)"
    if ($tip.Length -gt 63) { $tip = $tip.Substring(0, 63) }
    $notify.Text = $tip
  }
  Update-MenuText
}

function Set-AutoStart([bool]$on) {
  if ($on) {
    $sh = New-Object -ComObject WScript.Shell
    $lnk = $sh.CreateShortcut($StartupLnk)
    $lnk.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
    $lnk.Arguments = '"' + (Join-Path $TrayDir 'start-tray.vbs') + '"'
    $lnk.WorkingDirectory = $TrayDir
    $lnk.Description = 'EduVibeMaker 교실 서버 트레이'
    $lnk.Save()
    Write-Log '자동 실행 켬'
  } else {
    if (Test-Path $StartupLnk) { [System.IO.File]::Delete($StartupLnk) }
    Write-Log '자동 실행 끔'
  }
  Update-MenuText
}

$miOpenHub.Add_Click({ Start-Process $LocalUrl })
$miTeacher.Add_Click({ Start-Process ($LocalUrl + '/teacher') })
$miCommunity.Add_Click({ Start-Process ($LocalUrl + '/community') })
$miCopyUrl.Add_Click({
  [System.Windows.Forms.Clipboard]::SetText($PublicUrl)
  Show-Balloon '학생 접속 주소 복사됨' "같은 Wi-Fi 학생 기기에서 접속: $PublicUrl"
})
$miAdminMcp.Add_Click({ Start-Process $AdminUrl })
$miSetupCode.Add_Click({
  $codeFile = Join-Path $DataDir 'admin-setup.txt'
  $adminJson = Join-Path $DataDir 'admin.json'
  $hasPwd = $false
  try {
    if (Test-Path $adminJson) {
      $aj = [IO.File]::ReadAllText($adminJson, [Text.Encoding]::UTF8) | ConvertFrom-Json
      if ($aj.password) { $hasPwd = $true }
    }
  } catch {}

  if (Test-Path $codeFile) {
    $code = ([IO.File]::ReadAllText($codeFile, [Text.Encoding]::UTF8)).Trim()
    try { [System.Windows.Forms.Clipboard]::SetText($code) } catch {}
    $msg = "1) AI MCP 관리자 최초 설정 코드 (클립보드에 자동 복사됨):`r`n   $code`r`n   접속: $AdminUrl`r`n`r`n2) 교사 스튜디오 기본 PIN:`r`n   1234`r`n   접속: $LocalUrl/teacher`r`n`r`n메모장으로도 파일을 열까요?"
    $ans = [System.Windows.Forms.MessageBox]::Show($msg, 'EduVibeMaker 관리자 코드 · 교사 PIN', [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Information)
    if ($ans -eq [System.Windows.Forms.DialogResult]::Yes) {
      Start-Process notepad.exe -ArgumentList ('"' + $codeFile + '"')
    }
  } elseif ($hasPwd) {
    [void][System.Windows.Forms.MessageBox]::Show("1) AI MCP 관리자 비밀번호는 이미 설정되어 있습니다.`r`n   접속: $AdminUrl`r`n`r`n2) 교사 스튜디오 기본 PIN:`r`n   1234`r`n   접속: $LocalUrl/teacher", 'EduVibeMaker 관리자 · 교사 안내', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information)
  } else {
    $hint = if (-not $script:isWritable) { "설치 폴더($GamesDir)에 쓰기 권한이 없어 코드를 만들지 못했습니다.`r`n최신 v1.0.1 설치 파일로 다시 설치해 주세요." } else { "교실 서버가 아직 시작되지 않았습니다.`r`n서버 실행 후 잠시 뒤 다시 확인해 주세요.`r`n`r`n(교사 스튜디오 기본 PIN: 1234)" }
    [void][System.Windows.Forms.MessageBox]::Show($hint, 'EduVibeMaker 관리자 코드', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Warning)
  }
})
$miManage.Add_Click({ if (Get-Command Show-GameManager -ErrorAction SilentlyContinue) { Show-GameManager } })
$miTunnel.Add_Click({ Start-Process ("$AdminUrl/tunnel.html") })
$miInbox.Add_Click({ if ($ImportDir -and (Test-Path $ImportDir)) { Start-Process explorer.exe $ImportDir } else { Start-Process explorer.exe (Join-Path $GamesDir 'import') } })
$miManual.Add_Click({
  $m = Join-Path $GamesDir 'MANUAL.html'
  if (Test-Path $m) { Start-Process $m } else { Show-Balloon '사용 설명서' 'MANUAL.html 파일을 찾을 수 없습니다.' 'Warning' }
})
$miLogs.Add_Click({ Start-Process explorer.exe $LogDir })
$miFolder.Add_Click({ Start-Process explorer.exe $GamesDir })
$miAuto.Add_Click({ Set-AutoStart (-not (Test-Path $StartupLnk)) })

$miRestart.Add_Click({
  Write-Log '메뉴: 교실 서버 재시작'
  $script:wantRunning = $true
  $script:restartTimes.Clear()
  Stop-ClassroomServer
  Start-ClassroomServer
})
$miToggle.Add_Click({
  if ($script:wantRunning) {
    Write-Log '메뉴: 교실 서버 중지'
    $script:wantRunning = $false
    Stop-ClassroomServer
    Set-TrayState 'stopped'
  } else {
    Write-Log '메뉴: 교실 서버 시작'
    $script:wantRunning = $true
    $script:restartTimes.Clear()
    Start-ClassroomServer
  }
})
$miExit.Add_Click({
  Write-Log '트레이 종료'
  $timer.Stop()
  Stop-ClassroomServer
  $notify.Visible = $false
  $notify.Dispose()
  [System.Windows.Forms.Application]::Exit()
})
$notify.Add_MouseDoubleClick({ Start-Process $LocalUrl })
$menu.Add_Opening({ Update-MenuText })

# ---------- 서버 상태 감시 ----------
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
  try { if ($script:isWritable -and (Get-Command Invoke-ImportInbox -ErrorAction SilentlyContinue)) { Invoke-ImportInbox } } catch { Write-Log "가져오기 감시 오류: $($_.Exception.Message)" }
  try {
    if (-not $script:wantRunning) { if ($script:state -ne 'stopped') { Set-TrayState 'stopped' }; return }

    if (-not $script:proc -or $script:proc.HasExited) {
      if ($script:proc) {
        $code = $null; try { $code = $script:proc.ExitCode } catch {}
        Write-Log "교실 서버가 종료됨 (코드 $code)"
        $now = Get-Date
        [void]$script:restartTimes.Add($now)
        while ($script:restartTimes.Count -gt 0 -and ($now - $script:restartTimes[0]).TotalSeconds -gt 60) { $script:restartTimes.RemoveAt(0) }
        if ($script:restartTimes.Count -ge 5) {
          $script:wantRunning = $false
          $script:proc = $null
          $script:errorText = '서버가 반복 종료되어 자동 재시작을 멈췄습니다 (로그 확인)'
          Write-Log $script:errorText
          Set-TrayState 'error'
          Show-Balloon 'EduVibeMaker 교실 서버 오류' $script:errorText 'Error'
          return
        }
        $script:restartTotal++
        Show-Balloon '교실 서버 재시작' "서버가 중지되어 자동으로 다시 시작했습니다 (코드 $code)" 'Warning'
      }
      $script:proc = $null
      Start-ClassroomServer
      return
    }

    if (Test-ServerPort) {
      if ($script:state -ne 'running') {
        $first = ($script:state -eq 'starting' -and $script:restartTotal -eq 0 -and -not $script:shownReady)
        Set-TrayState 'running'
        if ($first) { $script:shownReady = $true; Show-Balloon 'EduVibeMaker 교실 서버 실행 중' "교실 홈: $LocalUrl (학생 접속: $PublicUrl)" }
      } else { Update-MenuText }
    } elseif (((Get-Date) - $script:startedAt).TotalSeconds -gt 15) {
      $script:errorText = '서버 프로세스는 실행 중이나 포트가 응답하지 않음'
      Set-TrayState 'error'
    }
  } catch {
    Write-Log "감시 오류: $($_.Exception.Message)"
  }
})

Write-Log "트레이 시작 (PID $PID)"
Set-TrayState 'starting'
Start-ClassroomServer
$timer.Start()

$ctx = New-Object System.Windows.Forms.ApplicationContext
[System.Windows.Forms.Application]::Run($ctx)
$mutex.ReleaseMutex()
