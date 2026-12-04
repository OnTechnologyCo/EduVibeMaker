# 억만 아케이드 게임 서버 트레이
# - games\server.js(node)를 실행하고 감시한다. 서버가 죽으면 다시 켠다.
# - 트레이 아이콘 색: 초록=실행 중, 주황=시작 중, 회색=중지됨, 빨강=오류
# - 윈도우 시작 시 자동 실행: 시작프로그램 폴더의 바로가기(start-tray.vbs)
# Windows PowerShell 5.1에서 한글이 깨지지 않도록 이 파일은 UTF-8(BOM)으로 저장한다.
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
$PublicUrl = if ($Config -and $Config.publicUrl) { ([string]$Config.publicUrl).TrimEnd('/') } else { "http://localhost:$Port" }
$DirectPublicUrl = $PublicUrl
$TunnelStatusFile = Join-Path $GamesDir 'data\tunnel-status.json'
$AdminPortForTunnel = if ($Config -and $Config.adminPort) { [int]$Config.adminPort } elseif ($Port -eq 65535) { 18189 } else { $Port + 1 }
$LogDir    = Join-Path $GamesDir 'logs'
$TrayLog   = Join-Path $LogDir 'tray.log'
$StartupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'EduVibeMaker 교실 서버.lnk'
New-Item -ItemType Directory -Force $LogDir | Out-Null

# 트레이는 하나만
$createdNew = $false
# 설치 폴더별로 하나 (같은 PC에 테스트 설치가 있어도 서로 막지 않게)
$pathKey = [BitConverter]::ToString((New-Object Security.Cryptography.SHA1Managed).ComputeHash([Text.Encoding]::UTF8.GetBytes($GamesDir.ToLowerInvariant()))).Replace('-', '').Substring(0, 12)
$mutex = New-Object System.Threading.Mutex($true, "Local\BillionArcadeTray-$pathKey", [ref]$createdNew)
if (-not $createdNew) { exit }

function Write-Log([string]$msg) {
  try { Add-Content -Path $TrayLog -Value ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8 } catch {}
}

. (Join-Path $TrayDir 'GameManager.ps1')

function Get-NodePath {
  $bundled = Join-Path $GamesDir 'runtime\node.exe'
  if (Test-Path $bundled) { return $bundled }
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($p in "$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe") { if (Test-Path $p) { return $p } }
  return $null
}

# ---------- 아이콘 ----------
function New-StatusIcon([System.Drawing.Color]$color) {
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $bg = New-Object System.Drawing.SolidBrush $color
  $g.FillEllipse($bg, 0, 0, 31, 31)
  $w = [System.Drawing.Brushes]::White
  $g.FillEllipse($w, 4, 10, 11, 13)
  $g.FillEllipse($w, 17, 10, 11, 13)
  $g.FillRectangle($w, 9, 10, 14, 11)
  $g.FillRectangle($bg, 7, 15, 6, 2)
  $g.FillRectangle($bg, 9, 13, 2, 6)
  $g.FillEllipse($bg, 19, 13, 3, 3)
  $g.FillEllipse($bg, 22, 16, 3, 3)
  $g.Dispose()
  return [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}
$Icons = @{
  running  = New-StatusIcon ([System.Drawing.Color]::FromArgb(34, 170, 90))
  starting = New-StatusIcon ([System.Drawing.Color]::FromArgb(240, 150, 30))
  stopped  = New-StatusIcon ([System.Drawing.Color]::FromArgb(130, 130, 140))
  error    = New-StatusIcon ([System.Drawing.Color]::FromArgb(220, 60, 60))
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

# 트레이가 관리하지 않는 서버(예: 수동으로 켠 것)가 포트를 쓰고 있으면 정리하고 넘겨받는다.
function Clear-StrayServer {
  $owner = Get-PortOwnerId
  if (-not $owner) { return $true }
  if ($script:proc -and -not $script:proc.HasExited -and $script:proc.Id -eq $owner) { return $true }
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$owner" -ErrorAction SilentlyContinue
  if ($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -match 'server\.js') {
    Write-Log "기존 서버 프로세스 정리 (PID $owner)"
    Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 20 -and (Get-PortOwnerId); $i++) { Start-Sleep -Milliseconds 150 }
    return $true
  }
  $script:errorText = "포트 $Port 을(를) 다른 프로그램($($p.Name))이 사용 중"
  return $false
}

function Start-GameServer {
  if ($script:proc -and -not $script:proc.HasExited) { return }
  $script:errorText = ''
  if (-not (Clear-StrayServer)) { Write-Log $script:errorText; Set-TrayState 'error'; return }
  $node = Get-NodePath
  if (-not $node) { $script:errorText = 'node.exe를 찾을 수 없음'; Write-Log $script:errorText; Set-TrayState 'error'; return }
  $out = Join-Path $LogDir 'server.log'
  $err = Join-Path $LogDir 'server.err.log'
  # 직전 실행의 오류 로그는 기록으로 남긴다
  if ((Test-Path $err) -and (Get-Item $err).Length -gt 0) {
    try { Add-Content -Path (Join-Path $LogDir 'server.err.history.log') -Value ("---- {0} ----`r`n{1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), (Get-Content $err -Raw)) -Encoding UTF8 } catch {}
  }
  try {
    $script:proc = Start-Process -FilePath $node -ArgumentList 'server.js' -WorkingDirectory $GamesDir -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
    $null = $script:proc.Handle  # 핸들을 잡아둬야 종료 코드를 읽을 수 있다
    $script:startedAt = Get-Date
    Write-Log "서버 시작 (PID $($script:proc.Id))"
    Set-TrayState 'starting'
  } catch {
    $script:errorText = "서버 실행 실패: $($_.Exception.Message)"
    Write-Log $script:errorText
    Set-TrayState 'error'
  }
}

function Stop-GameServer {
  if ($script:proc -and -not $script:proc.HasExited) {
    Write-Log "서버 중지 (PID $($script:proc.Id))"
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

# ---------- 트레이 UI ----------
$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = $Icons.starting
$notify.Text = [BillionArcadeUi.Language]::Text('억만 아케이드 서버')
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$miStatus = New-Object System.Windows.Forms.ToolStripMenuItem '상태 확인 중…'
$miStatus.Enabled = $false
$miDetail = New-Object System.Windows.Forms.ToolStripMenuItem ''
$miDetail.Enabled = $false
$miOpen = New-Object System.Windows.Forms.ToolStripMenuItem '게임 사이트 열기'
$miOpen.Font = New-Object System.Drawing.Font($miOpen.Font, [System.Drawing.FontStyle]::Bold)
$miOpenLocal = New-Object System.Windows.Forms.ToolStripMenuItem '이 PC에서 열기 (127.0.0.1)'
$miCopy = New-Object System.Windows.Forms.ToolStripMenuItem '사이트 주소 복사'
$miRestart = New-Object System.Windows.Forms.ToolStripMenuItem '서버 재시작'
$miToggle = New-Object System.Windows.Forms.ToolStripMenuItem '서버 중지'
$miTeacher = New-Object System.Windows.Forms.ToolStripMenuItem '교사 스튜디오 열기 (성취도 · 리포트)'
$miCommunity = New-Object System.Windows.Forms.ToolStripMenuItem '우리 반 자랑 게시판 열기'
$miManage = New-Object System.Windows.Forms.ToolStripMenuItem '수업 활동 관리 (가져오기·숨김·삭제)…'
$miStudio = New-Object System.Windows.Forms.ToolStripMenuItem '관리자 · AI MCP 연결'
$miTunnel = New-Object System.Windows.Forms.ToolStripMenuItem 'SSHTunnel 외부 접속 설정 / Tunnel'
$miTunnelState = New-Object System.Windows.Forms.ToolStripMenuItem 'SSHTunnel: 사용 안 함 / Disabled'
$miTunnelState.Enabled = $false
$miSetupCode = New-Object System.Windows.Forms.ToolStripMenuItem '최초 관리자 설정 코드'
$miInbox = New-Object System.Windows.Forms.ToolStripMenuItem '가져오기 폴더 열기 (zip 넣으면 자동 등록)'
$miManual = New-Object System.Windows.Forms.ToolStripMenuItem '사용 설명서'
$miLogs = New-Object System.Windows.Forms.ToolStripMenuItem '로그 폴더 열기'
$miFolder = New-Object System.Windows.Forms.ToolStripMenuItem '게임 폴더 열기'
$miAuto = New-Object System.Windows.Forms.ToolStripMenuItem '윈도우 시작 시 자동 실행'
$miAuto.CheckOnClick = $false
$miExit = New-Object System.Windows.Forms.ToolStripMenuItem '종료 (서버도 중지)'

[void]$menu.Items.Add($miStatus)
[void]$menu.Items.Add($miDetail)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miOpen)
[void]$menu.Items.Add($miOpenLocal)
[void]$menu.Items.Add($miTeacher)
[void]$menu.Items.Add($miCommunity)
[void]$menu.Items.Add($miCopy)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miManage)
[void]$menu.Items.Add($miStudio)
[void]$menu.Items.Add($miTunnel)
[void]$menu.Items.Add($miTunnelState)
[void]$menu.Items.Add($miSetupCode)
[void]$menu.Items.Add($miInbox)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miRestart)
[void]$menu.Items.Add($miToggle)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miManual)
[void]$menu.Items.Add($miLogs)
[void]$menu.Items.Add($miFolder)
[void]$menu.Items.Add($miAuto)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($miExit)
$languageMenu = New-Object System.Windows.Forms.ToolStripMenuItem 'Language / 언어'
$languageMenu.Tag = 'ui-language-picker'
$languageKo = New-Object System.Windows.Forms.ToolStripMenuItem '한국어'
$languageEn = New-Object System.Windows.Forms.ToolStripMenuItem 'English'
$languageKo.Tag = $languageEn.Tag = 'ui-language-picker'
$languageKo.Add_Click({ [BillionArcadeUi.Language]::Select('ko') })
$languageEn.Add_Click({ [BillionArcadeUi.Language]::Select('en') })
[void]$languageMenu.DropDownItems.Add($languageKo)
[void]$languageMenu.DropDownItems.Add($languageEn)
$menu.Items.Insert($menu.Items.Count - 1, $languageMenu)
[BillionArcadeUi.Language]::AttachItems($menu.Items)
$languageKo.Checked = [BillionArcadeUi.Language]::Locale -eq 'ko'
$languageEn.Checked = [BillionArcadeUi.Language]::Locale -eq 'en'
[BillionArcadeUi.Language]::add_Changed({
  $languageKo.Checked = [BillionArcadeUi.Language]::Locale -eq 'ko'
  $languageEn.Checked = [BillionArcadeUi.Language]::Locale -eq 'en'
  $script:state = ''; Set-TrayState $(if ($script:proc -and -not $script:proc.HasExited) { 'running' } else { 'stopped' })
  if ($script:mgrForm -and -not $script:mgrForm.IsDisposed) { Update-GameManagerList }
})
$notify.ContextMenuStrip = $menu

function Show-Balloon([string]$title, [string]$text, [string]$kind = 'Info') {
  if ($Quiet) { return }
  $notify.BalloonTipTitle = [BillionArcadeUi.Language]::Text($title)
  $notify.BalloonTipText = [BillionArcadeUi.Language]::Text($text)
  $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::$kind
  $notify.ShowBalloonTip(4000)
}

function Update-TunnelMenu {
  $script:PublicUrl = $DirectPublicUrl
  $miTunnelState.Text = 'SSHTunnel: 사용 안 함 / Disabled'
  try {
    if (-not (Test-Path -LiteralPath $TunnelStatusFile)) { return }
    $info = [IO.File]::ReadAllText($TunnelStatusFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
    if (-not $info.enabled) { return }
    $age = ([DateTimeOffset]::Now - [DateTimeOffset]::Parse($info.updatedAt)).TotalSeconds
    if ($age -gt 35 -or $age -lt -10) { $miTunnelState.Text = 'SSHTunnel: 상태 확인 필요 / Stale'; $script:PublicUrl = $LocalUrl; return }
    $state = [string]$info.services.games.state
    $miTunnelState.Text = 'SSHTunnel: ' + $state
    $script:PublicUrl = $LocalUrl
    if ($state -eq 'connected') {
      $url = [Uri]([string]$info.services.games.url)
      if ($url.Scheme -eq 'https' -and -not $url.UserInfo -and $url.IsDefaultPort) { $script:PublicUrl = $url.GetLeftPart([UriPartial]::Authority) }
    }
  } catch { $miTunnelState.Text = 'SSHTunnel: 상태 오류 / Error' }
}
function Update-MenuText {
  Update-TunnelMenu
  $label = $StateText[$script:state]
  $miStatus.Text = "● 서버 $label · 포트 $Port"
  switch ($script:state) {
    'running'  { $miDetail.Text = "가동 $(Format-Uptime) · 자동 재시작 $($script:restartTotal)회" }
    'starting' { $miDetail.Text = '서버를 켜는 중이에요' }
    'stopped'  { $miDetail.Text = '메뉴에서 서버를 시작할 수 있어요' }
    'error'    { $miDetail.Text = $(if ($script:errorText) { $script:errorText } else { '서버가 응답하지 않아요' }) }
  }
  $miToggle.Text = $(if ($script:wantRunning) { '서버 중지' } else { '서버 시작' })
  $miAuto.Checked = Test-Path $StartupLnk
}

function Set-TrayState([string]$s) {
  if ($script:state -ne $s) {
    $script:state = $s
    $notify.Icon = $Icons[$s]
    $tip = [BillionArcadeUi.Language]::Text("EduVibeMaker 교실 서버 - $($StateText[$s]) ($Port)")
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

$miOpen.Add_Click({ Start-Process ([BillionArcadeUi.Language]::Url($PublicUrl)) })
$miOpenLocal.Add_Click({ Start-Process ([BillionArcadeUi.Language]::Url($LocalUrl)) })
$miTeacher.Add_Click({ Start-Process ($LocalUrl + '/teacher') })
$miCommunity.Add_Click({ Start-Process ($LocalUrl + '/community') })
$miCopy.Add_Click({ [System.Windows.Forms.Clipboard]::SetText($PublicUrl); Show-Balloon '주소 복사됨' $PublicUrl })
$miManage.Add_Click({ Show-GameManager })
$miInbox.Add_Click({ Start-Process explorer.exe $ImportDir })
$miStudio.Add_Click({ Start-Process ([BillionArcadeUi.Language]::Url($LocalUrl + '/admin')) })
$miTunnel.Add_Click({ Start-Process ("http://127.0.0.1:$AdminPortForTunnel/tunnel.html") })
$miSetupCode.Add_Click({
  $codeFile = Join-Path $GamesDir 'data\admin-setup.txt'
  if (Test-Path $codeFile) { Start-Process notepad.exe -ArgumentList ('"' + $codeFile + '"') }
  else { [void][BillionArcadeUi.Messages]::Show('최초 설정이 이미 완료되었거나 서버가 아직 시작되지 않았습니다. 관리자 화면에 로그인하세요.', '관리자 설정') }
})
$miManual.Add_Click({ $m = Join-Path $GamesDir 'MANUAL.html'; if (Test-Path $m) { Start-Process ([BillionArcadeUi.Language]::Url(([Uri]$m).AbsoluteUri)) } else { Show-Balloon '사용 설명서' 'MANUAL.html을 찾을 수 없어요' 'Warning' } })
$miLogs.Add_Click({ Start-Process explorer.exe $LogDir })
$miFolder.Add_Click({ Start-Process explorer.exe $GamesDir })
$miAuto.Add_Click({ Set-AutoStart (-not (Test-Path $StartupLnk)) })
$miRestart.Add_Click({
  Write-Log '메뉴: 서버 재시작'
  $script:wantRunning = $true
  Stop-GameServer
  Start-GameServer
})
$miToggle.Add_Click({
  if ($script:wantRunning) {
    Write-Log '메뉴: 서버 중지'
    $script:wantRunning = $false
    Stop-GameServer
    Set-TrayState 'stopped'
  } else {
    Write-Log '메뉴: 서버 시작'
    $script:wantRunning = $true
    $script:restartTimes.Clear()
    Start-GameServer
  }
})
$miExit.Add_Click({
  Write-Log '트레이 종료'
  $timer.Stop()
  Stop-GameServer
  $notify.Visible = $false
  $notify.Dispose()
  [System.Windows.Forms.Application]::Exit()
})
$notify.Add_MouseDoubleClick({ Start-Process ([BillionArcadeUi.Language]::Url($PublicUrl)) })
$menu.Add_Opening({ Update-MenuText })

# ---------- 감시 ----------
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
  try { Invoke-ImportInbox } catch { Write-Log "가져오기 감시 오류: $($_.Exception.Message)" }
  try {
    if (-not $script:wantRunning) { if ($script:state -ne 'stopped') { Set-TrayState 'stopped' }; return }

    if (-not $script:proc -or $script:proc.HasExited) {
      if ($script:proc) {
        $code = $null; try { $code = $script:proc.ExitCode } catch {}
        Write-Log "서버가 종료됨 (코드 $code)"
        $now = Get-Date
        [void]$script:restartTimes.Add($now)
        while ($script:restartTimes.Count -gt 0 -and ($now - $script:restartTimes[0]).TotalSeconds -gt 60) { $script:restartTimes.RemoveAt(0) }
        if ($script:restartTimes.Count -ge 5) {
          # 1분에 5번 넘게 죽으면 재시작을 멈추고 알린다
          $script:wantRunning = $false
          $script:proc = $null
          $script:errorText = '1분 안에 5번 멈춰서 자동 재시작을 중단했어요. 로그를 확인하세요'
          Write-Log $script:errorText
          Set-TrayState 'error'
          Show-Balloon '게임 서버 오류' $script:errorText 'Error'
          return
        }
        $script:restartTotal++
        Show-Balloon '게임 서버 재시작' "서버가 멈춰서 다시 켰어요 (코드 $code)" 'Warning'
      }
      $script:proc = $null
      Start-GameServer
      return
    }

    if (Test-ServerPort) {
      if ($script:state -ne 'running') {
        $first = ($script:state -eq 'starting' -and $script:restartTotal -eq 0 -and -not $script:shownReady)
        Set-TrayState 'running'
        if ($first) { $script:shownReady = $true; Show-Balloon '억만 아케이드 서버 실행 중' $PublicUrl }
      } else { Update-MenuText }
    } elseif (((Get-Date) - $script:startedAt).TotalSeconds -gt 15) {
      $script:errorText = '서버 프로세스는 있는데 포트가 응답하지 않아요'
      Set-TrayState 'error'
    }
  } catch {
    Write-Log "감시 오류: $($_.Exception.Message)"
  }
})

Write-Log "트레이 시작 (PID $PID)"
Set-TrayState 'starting'
Start-GameServer
$timer.Start()

$ctx = New-Object System.Windows.Forms.ApplicationContext
[System.Windows.Forms.Application]::Run($ctx)
$mutex.ReleaseMutex()
