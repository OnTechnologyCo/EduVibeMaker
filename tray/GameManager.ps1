# EduVibeMaker 수업 활동 가져오기·관리 (ArcadeTray.ps1에서 불러서 쓴다)
# - 게임 패키지 = index.html + game.json (+ cover.*, 기타 파일)을 담은 zip 또는 폴더
# - games\import 에 zip을 넣으면 자동으로 등록한다. 결과 zip은 import\done / import\failed 로 옮긴다.
# - 같은 ID가 이미 있으면 기존 폴더를 _backup 으로 옮기고 교체한다.
# - 삭제는 _trash 로 옮긴다(복구 가능).
# 서버는 요청마다 titles 폴더를 다시 읽으므로 재시작이 필요 없다.
# Windows PowerShell 5.1에서 한글이 깨지지 않도록 이 파일은 UTF-8(BOM)으로 저장한다.

$TitlesDir  = Join-Path $GamesDir 'titles'
$ImportDir  = Join-Path $GamesDir 'import'
$ImportDone = Join-Path $ImportDir 'done'
$ImportFail = Join-Path $ImportDir 'failed'
$BackupDir  = Join-Path $GamesDir '_backup'
$TrashDir   = Join-Path $GamesDir '_trash'
$StagingDir = Join-Path $GamesDir '_staging'
$ImportLog  = Join-Path $LogDir 'import.log'
$GameIdPattern = '^[a-z0-9][a-z0-9-]*$'
foreach ($d in $TitlesDir, $ImportDir, $ImportDone, $ImportFail) { New-Item -ItemType Directory -Force $d | Out-Null }
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Write-ImportLog([string]$msg) {
  Write-Log $msg
  try { Add-Content -Path $ImportLog -Value ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8 } catch {}
}

function ConvertTo-GameId([string]$s) {
  if (-not $s) { return '' }
  return (($s.ToLowerInvariant() -replace '[^a-z0-9-]+', '-') -replace '-{2,}', '-').Trim('-')
}

function Read-GameMeta([string]$dir) {
  $f = Join-Path $dir 'game.json'
  if (-not (Test-Path $f)) { return $null }
  $txt = [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8).TrimStart([char]0xFEFF)
  return ($txt | ConvertFrom-Json)
}

# 폴더 이동은 서버가 파일을 읽는 중이면 잠깐 실패할 수 있어서 몇 번 재시도한다
function Move-DirWithRetry([string]$from, [string]$to) {
  for ($i = 0; $i -lt 10; $i++) {
    try { [IO.Directory]::Move($from, $to); return } catch { if ($i -eq 9) { throw }; Start-Sleep -Milliseconds 300 }
  }
}

function Find-GameRoot([string]$dir) {
  if (Test-Path (Join-Path $dir 'index.html')) { return $dir }
  $subs = @(Get-ChildItem -LiteralPath $dir -Directory | Where-Object { $_.Name -ne '__MACOSX' })
  if ($subs.Count -eq 1 -and (Test-Path (Join-Path $subs[0].FullName 'index.html'))) { return $subs[0].FullName }
  return $null
}

# 검사 후 titles\<id> 로 설치. $mode: 'replace'(기존 백업 후 교체) | 'fail'(이미 있으면 실패)
function Get-StudioGameFingerprint([string]$directory) {
  $rootItem = Get-Item -LiteralPath $directory -Force -ErrorAction Stop
  if (-not $rootItem.PSIsContainer -or ($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw '원본 게임은 일반 폴더여야 합니다.' }
  $rootPath = [IO.Path]::GetFullPath($directory).TrimEnd('\')
  $hashes = New-Object 'Collections.Generic.Dictionary[string,string]' ([StringComparer]::Ordinal)
  $pending = New-Object 'Collections.Generic.Stack[string]'
  $pending.Push($rootPath)
  while ($pending.Count -gt 0) {
    foreach ($item in Get-ChildItem -LiteralPath $pending.Pop() -Force) {
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw '링크가 있는 게임은 업데이트할 수 없습니다.' }
      if ($item.PSIsContainer) { $pending.Push($item.FullName); continue }
      $relative = $item.FullName.Substring($rootPath.Length + 1).Replace('\','/')
      $hashes.Add($relative, (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant())
    }
  }
  $names = [string[]]@($hashes.Keys)
  [Array]::Sort($names, [StringComparer]::Ordinal)
  $text = New-Object Text.StringBuilder
  foreach ($name in $names) { [void]$text.Append($name).Append([char]0).Append($hashes[$name]).Append([char]10) }
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text.ToString())))).Replace('-','').ToLowerInvariant() }
  finally { $sha.Dispose() }
}

function Assert-StudioUpdateBase($meta, [string]$destination) {
  if ($meta.studioCreate -and -not $meta.studioUpdate -and (Test-Path -LiteralPath $destination)) { throw 'MCP 신규 등록 ID가 기존 게임과 충돌합니다. 기존 게임은 유지됩니다.' }
  if (-not $meta.studioUpdate) { return }
  if ($meta.studioUpdate.format -ne 1 -or $meta.studioUpdate.baseHash -notmatch '^[a-f0-9]{64}$') { throw 'AI 업데이트의 원본 확인 정보가 잘못됐습니다.' }
  if (-not (Test-Path -LiteralPath $destination) -or (Get-StudioGameFingerprint $destination) -ne $meta.studioUpdate.baseHash) { throw '원본 게임이 변경되었거나 삭제되었습니다. MCP에서 현재 게임을 다시 불러오세요. 기존 파일은 유지됩니다.' }
}

function Install-GamePackage([string]$srcRoot, [string]$fallbackName, [string]$mode) {
  if (-not (Test-Path (Join-Path $srcRoot 'index.html'))) { throw 'index.html이 없어요' }
  try { $meta = Read-GameMeta $srcRoot } catch { throw "game.json 형식이 잘못됐어요 ($($_.Exception.Message))" }
  if (-not $meta) { throw 'game.json이 없어요' }
  if (-not $meta.title) { throw 'game.json에 title이 없어요' }
  $id = if ($meta.id) { ConvertTo-GameId ([string]$meta.id) } else { ConvertTo-GameId $fallbackName }
  if ($id -notmatch $GameIdPattern) { throw '게임 ID를 정할 수 없어요. game.json에 "id"(영문 소문자·숫자·하이픈)를 넣어주세요' }

  $dest = Join-Path $TitlesDir $id
  if ((Test-Path $dest) -and $mode -eq 'fail') { throw "이미 같은 ID($id)의 게임이 있어요" }
  Assert-StudioUpdateBase $meta $dest

  # 먼저 숨은 임시 이름으로 복사한 다음 한 번에 이름을 바꾼다(반쯤 복사된 게임이 서비스되지 않게)
  $tmp = Join-Path $TitlesDir (".importing-$id-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
  Copy-Item -LiteralPath $srcRoot -Destination $tmp -Recurse
  $replaced = $null
  try {
    # Recheck after staging too: the original may have changed while the ZIP was queued/copied.
    Assert-StudioUpdateBase $meta $dest
    if (Test-Path $dest) {
      New-Item -ItemType Directory -Force $BackupDir | Out-Null
      $replaced = Join-Path $BackupDir ('{0}-{1}-{2}' -f $id, (Get-Date -Format 'yyyyMMdd-HHmmss'), [guid]::NewGuid().ToString('N').Substring(0,8))
      Move-DirWithRetry $dest $replaced
    }
    Move-DirWithRetry $tmp $dest
  } catch {
    if ((Test-Path $tmp) -and -not (Test-Path $dest) -and $replaced -and (Test-Path $replaced)) { Move-DirWithRetry $replaced $dest }
    if (Test-Path $tmp) { [IO.Directory]::Delete($tmp, $true) }
    throw
  }
  return [pscustomobject]@{ Id = $id; Title = [string]$meta.title; Hidden = [bool]$meta.hidden; Backup = $replaced }
}

function Import-GameZip([string]$zipPath, [string]$mode) {
  New-Item -ItemType Directory -Force $StagingDir | Out-Null
  $tmp = Join-Path $StagingDir ([guid]::NewGuid().ToString('N').Substring(0, 8))
  try {
    try { [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $tmp) }
    catch { throw "zip을 풀 수 없어요 ($($_.Exception.Message))" }
    $root = Find-GameRoot $tmp
    if (-not $root) { throw 'zip 안에서 index.html을 찾지 못했어요 (zip 최상위나 폴더 하나 안에 있어야 해요)' }
    $fallback = if ($root -ne $tmp) { Split-Path $root -Leaf } else { [IO.Path]::GetFileNameWithoutExtension($zipPath) }
    return Install-GamePackage $root $fallback $mode
  } finally {
    if (Test-Path $tmp) { [IO.Directory]::Delete($tmp, $true) }
  }
}

function Import-GameFolder([string]$folder, [string]$mode) {
  $root = Find-GameRoot $folder
  if (-not $root) { throw '폴더 안에서 index.html을 찾지 못했어요' }
  return Install-GamePackage $root (Split-Path $root -Leaf) $mode
}

function Get-GameList {
  $items = @()
  foreach ($d in Get-ChildItem -LiteralPath $TitlesDir -Directory | Where-Object { $_.Name -match $GameIdPattern }) {
    $row = [pscustomobject]@{ Id = $d.Name; Title = $d.Name; Category = ''; Hidden = $false; Added = ''; Problem = ''; Path = $d.FullName }
    if (-not (Test-Path (Join-Path $d.FullName 'index.html'))) { $row.Problem = 'index.html 없음' }
    try {
      $m = Read-GameMeta $d.FullName
      if ($m) { $row.Title = if ([BillionArcadeUi.Language]::Locale -eq 'en' -and $m.i18n -and $m.i18n.en -and $m.i18n.en.title) { [string]$m.i18n.en.title } else { [string]$m.title }; $row.Category = [string]$m.category; $row.Hidden = [bool]$m.hidden; $row.Added = [string]$m.added }
      elseif (-not $row.Problem) { $row.Problem = 'game.json 없음' }
    } catch { $row.Problem = 'game.json 오류' }
    $items += $row
  }
  return $items | Sort-Object Category, Title
}

function Set-GameHidden([string]$id, [bool]$hidden) {
  if ($id -notmatch $GameIdPattern) { throw "잘못된 ID: $id" }
  $f = Join-Path (Join-Path $TitlesDir $id) 'game.json'
  $txt = [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8).TrimStart([char]0xFEFF)
  $val = if ($hidden) { 'true' } else { 'false' }
  $re = [regex]'"hidden"\s*:\s*(true|false)'
  if ($re.IsMatch($txt)) { $txt = $re.Replace($txt, '"hidden": ' + $val, 1) }
  else { $txt = ([regex]'\{').Replace($txt, "{`n  `"hidden`": $val,", 1) }
  $null = $txt | ConvertFrom-Json   # 저장 전에 JSON이 온전한지 확인
  [IO.File]::WriteAllText($f, $txt, (New-Object Text.UTF8Encoding $false))
  Write-ImportLog ("{0} → {1}" -f $id, $(if ($hidden) { '숨김' } else { '공개' }))
}

function Remove-GameToTrash([string]$id) {
  if ($id -notmatch $GameIdPattern) { throw "잘못된 ID: $id" }
  $src = Join-Path $TitlesDir $id
  if (-not (Test-Path $src)) { throw "게임이 없어요: $id" }
  New-Item -ItemType Directory -Force $TrashDir | Out-Null
  $to = Join-Path $TrashDir ('{0}-{1}' -f $id, (Get-Date -Format 'yyyyMMdd-HHmmss'))
  Move-DirWithRetry $src $to
  Write-ImportLog "삭제: $id → $to"
  return $to
}

# ---------- 가져오기 폴더 감시 (트레이 타이머에서 호출) ----------
$script:importBusy = $false
function Invoke-ImportInbox {
  if ($script:importBusy) { return }
  $zips = @(Get-ChildItem -LiteralPath $ImportDir -File -Filter '*.zip' -ErrorAction SilentlyContinue | Where-Object { ((Get-Date) - $_.LastWriteTime).TotalSeconds -ge 3 })
  if (-not $zips.Count) { return }
  $script:importBusy = $true
  try {
    foreach ($z in $zips) {
      # 아직 복사 중인 파일은 건너뛴다
      try { $fs = [IO.File]::Open($z.FullName, 'Open', 'Read', 'None'); $fs.Close() } catch { continue }
      $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
      $base = [IO.Path]::GetFileNameWithoutExtension($z.Name)
      try {
        $r = Import-GameZip $z.FullName 'replace'
        Move-Item -LiteralPath $z.FullName -Destination (Join-Path $ImportDone "$base-$stamp.zip")
        $how = if ($r.Backup) { '업데이트' } else { '새로 추가' }
        $vis = if ($r.Hidden) { ' (숨김 상태)' } else { '' }
        Write-ImportLog "가져오기 성공: $($z.Name) → $($r.Id) [$how]$vis"
        Show-Balloon "게임 $how" "$($r.Title)$vis"
      } catch {
        $reason = $_.Exception.Message
        try {
          Move-Item -LiteralPath $z.FullName -Destination (Join-Path $ImportFail "$base-$stamp.zip")
          [IO.File]::WriteAllText((Join-Path $ImportFail "$base-$stamp.txt"), $reason, (New-Object Text.UTF8Encoding $true))
        } catch {}
        Write-ImportLog "가져오기 실패: $($z.Name) - $reason"
        Show-Balloon '게임 가져오기 실패' "$($z.Name): $reason" 'Error'
      }
    }
  } finally {
    $script:importBusy = $false
    if ($script:mgrForm -and -not $script:mgrForm.IsDisposed) { Update-GameManagerList }
  }
}

# ---------- 게임 관리 창 ----------
$script:mgrForm = $null
$script:mgrList = $null

function Update-GameManagerList {
  $list = $script:mgrList
  $sel = if ($list.SelectedItems.Count) { $list.SelectedItems[0].Tag.Id } else { $null }
  $list.BeginUpdate()
  $list.Items.Clear()
  foreach ($g in Get-GameList) {
    $status = if ($g.Problem) { $g.Problem } elseif ($g.Hidden) { '숨김' } else { '공개' }
    $it = New-Object System.Windows.Forms.ListViewItem($g.Title)
    [void]$it.SubItems.Add($g.Id)
    [void]$it.SubItems.Add([BillionArcadeUi.Language]::Text($g.Category))
    [void]$it.SubItems.Add([BillionArcadeUi.Language]::Text($status))
    [void]$it.SubItems.Add($g.Added)
    $it.Tag = $g
    if ($g.Problem) { $it.ForeColor = [System.Drawing.Color]::Firebrick }
    elseif ($g.Hidden) { $it.ForeColor = [System.Drawing.Color]::Gray }
    [void]$list.Items.Add($it)
    if ($g.Id -eq $sel) { $it.Selected = $true }
  }
  $list.EndUpdate()
  $script:mgrCount.Text = "게임 $($list.Items.Count)개 · 가져오기 폴더: $ImportDir (zip을 넣으면 자동 등록)"
}

function Get-SelectedGame {
  if ($script:mgrList.SelectedItems.Count -eq 0) {
    [void][BillionArcadeUi.Messages]::Show($script:mgrForm, '목록에서 수업 활동을 먼저 선택하세요.', '수업 활동 관리')
    return $null
  }
  return $script:mgrList.SelectedItems[0].Tag
}

function Invoke-ManualImport([scriptblock]$importer, [string]$path, [string]$label) {
  try {
    try { $r = & $importer $path 'fail' }
    catch {
      if ($_.Exception.Message -notmatch '이미 같은 ID') { throw }
      $ans = [BillionArcadeUi.Messages]::Show($script:mgrForm, "$($_.Exception.Message).`n기존 버전은 _backup 폴더에 보관하고 교체할까요?", '게임 교체', 'YesNo', 'Question')
      if ($ans -ne 'Yes') { return }
      $r = & $importer $path 'replace'
    }
    $how = if ($r.Backup) { '업데이트' } else { '새로 추가' }
    Write-ImportLog "가져오기 성공(수동): $label → $($r.Id) [$how]"
    Update-GameManagerList
    [void][BillionArcadeUi.Messages]::Show($script:mgrForm, "'$($r.Title)' 게임을 $how 했어요.`n메인 페이지에 바로 반영돼요.", '가져오기 완료', 'OK', 'Information')
  } catch {
    Write-ImportLog "가져오기 실패(수동): $label - $($_.Exception.Message)"
    [void][BillionArcadeUi.Messages]::Show($script:mgrForm, $_.Exception.Message, '가져오기 실패', 'OK', 'Error')
  }
}

function Show-GameManager {
  if ($script:mgrForm -and -not $script:mgrForm.IsDisposed) { Update-GameManagerList; $script:mgrForm.Activate(); return }

  $form = New-Object System.Windows.Forms.Form
  $form.Text = 'EduVibeMaker - 수업 활동 관리'
  $form.ClientSize = New-Object System.Drawing.Size(820, 460)
  $form.MinimumSize = New-Object System.Drawing.Size(640, 360)
  $form.StartPosition = 'CenterScreen'
  $form.Font = New-Object System.Drawing.Font('Malgun Gothic', 9.5)
  $form.Icon = $Icons.running

  $top = New-Object System.Windows.Forms.Label
  $top.Dock = 'Top'; $top.Height = 30; $top.Padding = New-Object System.Windows.Forms.Padding(10, 8, 10, 0)
  $top.ForeColor = [System.Drawing.Color]::DimGray

  $list = New-Object System.Windows.Forms.ListView
  $list.View = 'Details'; $list.FullRowSelect = $true; $list.MultiSelect = $false; $list.HideSelection = $false; $list.GridLines = $true
  $list.Dock = 'Fill'
  foreach ($c in @(@('제목', 230), @('ID', 150), @('카테고리', 90), @('상태', 110), @('추가일', 100))) { [void]$list.Columns.Add($c[0], $c[1]) }

  $bar = New-Object System.Windows.Forms.FlowLayoutPanel
  $bar.Dock = 'Bottom'; $bar.Height = 48; $bar.Padding = New-Object System.Windows.Forms.Padding(8, 8, 8, 6)
  function New-Btn([string]$text) {
    $b = New-Object System.Windows.Forms.Button
    $b.Text = $text; $b.AutoSize = $true; $b.Height = 30; $b.Margin = New-Object System.Windows.Forms.Padding(0, 0, 6, 0)
    [void]$bar.Controls.Add($b); return $b
  }
  $bZip = New-Btn 'zip 가져오기…'
  $bDir = New-Btn '폴더 가져오기…'
  $bVis = New-Btn '공개/숨김 전환'
  $bDel = New-Btn '삭제'
  $bOpen = New-Btn '사이트에서 열기'
  $bFolder = New-Btn '폴더 열기'
  $bInbox = New-Btn '가져오기 폴더'
  $bRefresh = New-Btn '새로고침'

  $form.Controls.Add($list)
  $form.Controls.Add($bar)
  $form.Controls.Add($top)
  $script:mgrForm = $form
  $script:mgrList = $list
  $script:mgrCount = $top

  $bZip.Add_Click({
    $dlg = New-Object System.Windows.Forms.OpenFileDialog
    $dlg.Title = [BillionArcadeUi.Language]::Text('수업 활동 zip 선택'); $dlg.Filter = '수업 패키지 (*.zip)|*.zip'; $dlg.Multiselect = $true
    if ($dlg.ShowDialog($script:mgrForm) -eq 'OK') {
      foreach ($f in $dlg.FileNames) { Invoke-ManualImport ${function:Import-GameZip} $f ([IO.Path]::GetFileName($f)) }
    }
  })
  $bDir.Add_Click({
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.Description = [BillionArcadeUi.Language]::Text('index.html과 game.json이 들어 있는 게임 폴더를 선택하세요')
    if ($dlg.ShowDialog($script:mgrForm) -eq 'OK') { Invoke-ManualImport ${function:Import-GameFolder} $dlg.SelectedPath $dlg.SelectedPath }
  })
  $bVis.Add_Click({
    $g = Get-SelectedGame; if (-not $g) { return }
    try { Set-GameHidden $g.Id (-not $g.Hidden); Update-GameManagerList }
    catch { [void][BillionArcadeUi.Messages]::Show($script:mgrForm, $_.Exception.Message, '전환 실패', 'OK', 'Error') }
  })
  $bDel.Add_Click({
    $g = Get-SelectedGame; if (-not $g) { return }
    $ans = [BillionArcadeUi.Messages]::Show($script:mgrForm, "'$($g.Title)' 게임을 삭제할까요?`n(games\_trash 폴더로 옮겨서 나중에 복구할 수 있어요)", '게임 삭제', 'YesNo', 'Warning')
    if ($ans -ne 'Yes') { return }
    try { [void](Remove-GameToTrash $g.Id); Update-GameManagerList }
    catch { [void][BillionArcadeUi.Messages]::Show($script:mgrForm, $_.Exception.Message, '삭제 실패', 'OK', 'Error') }
  })
  $bOpen.Add_Click({ $g = Get-SelectedGame; if ($g) { Start-Process "$PublicUrl/$($g.Id)/" } })
  $bFolder.Add_Click({ $g = Get-SelectedGame; if ($g) { Start-Process explorer.exe $g.Path } })
  $bInbox.Add_Click({ Start-Process explorer.exe $ImportDir })
  $bRefresh.Add_Click({ Update-GameManagerList })
  $list.Add_DoubleClick({ $g = Get-SelectedGame; if ($g) { Start-Process "$PublicUrl/$($g.Id)/" } })
  $form.Add_FormClosed({ $script:mgrForm = $null })

  Update-GameManagerList
  [BillionArcadeUi.Language]::Attach($form)
  [BillionArcadeUi.Language]::AttachColumns($list.Columns)
  $form.Show()
  $form.Activate()
}
