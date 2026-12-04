$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot 'sandbox'
if (Test-Path $root) { [IO.Directory]::Delete($root, $true) }
$GamesDir = Join-Path $root 'games'; $LogDir = Join-Path $GamesDir 'logs'
New-Item -ItemType Directory -Force $LogDir | Out-Null
function Write-Log($m) {}
$script:balloons = @()
function Show-Balloon($t, $x, $k = 'Info') { $script:balloons += "$k|$t|$x" }
$Icons = @{}; $PublicUrl = 'http://x'
. "C:\Users\USER\.goclaw\workspace\billionman\games\tray\GameManager.ps1"
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$pass = 0; $fail = 0
function Check($name, $cond) { if ($cond) { $script:pass++; "PASS $name" } else { $script:fail++; "FAIL $name" } }
function New-Pkg($dir, $json, [switch]$NoJson, [switch]$NoIndex) {
  New-Item -ItemType Directory -Force $dir | Out-Null
  if (-not $NoIndex) { [IO.File]::WriteAllText((Join-Path $dir 'index.html'), '<h1>hi</h1>') }
  if (-not $NoJson) { [IO.File]::WriteAllText((Join-Path $dir 'game.json'), $json, (New-Object Text.UTF8Encoding $false)) }
  New-Item -ItemType Directory -Force (Join-Path $dir 'js') | Out-Null
  [IO.File]::WriteAllText((Join-Path $dir 'js\a.js'), 'x')
}
$work = Join-Path $root 'work'
function Zip-Dir($src, $zip, [switch]$IncludeBase) { [IO.Compression.ZipFile]::CreateFromDirectory($src, $zip, 'Optimal', [bool]$IncludeBase) }

# 1 root-level zip with id
New-Pkg "$work\p1" '{"id":"Test-Game","title":"테스트 게임","category":"퍼즐"}'
Zip-Dir "$work\p1" "$work\p1.zip"
$r = Import-GameZip "$work\p1.zip" 'fail'
Check 'zip root install id from json' ($r.Id -eq 'test-game' -and (Test-Path "$TitlesDir\test-game\js\a.js") -and $r.Title -eq '테스트 게임')
Check 'no leftover .importing dirs' (-not (Get-ChildItem $TitlesDir -Directory -Force | Where-Object Name -like '.importing*'))
Check 'staging cleaned' (-not (Get-ChildItem $StagingDir -Force))

# 2 single subfolder, id from folder name
New-Pkg "$work\wrap\my-cool-game" '{"title":"Cool"}'
Zip-Dir "$work\wrap\my-cool-game" "$work\p2.zip" -IncludeBase
$r = Import-GameZip "$work\p2.zip" 'fail'
Check 'zip subfolder id from folder' ($r.Id -eq 'my-cool-game' -and (Test-Path "$TitlesDir\my-cool-game\index.html"))

# 3 missing game.json / index / bad json / no title
New-Pkg "$work\p3" '' -NoJson; Zip-Dir "$work\p3" "$work\p3.zip"
try { Import-GameZip "$work\p3.zip" 'fail' | Out-Null; Check 'missing game.json rejected' $false } catch { Check "missing game.json rejected ($($_.Exception.Message))" ($_.Exception.Message -match 'game.json') }
New-Pkg "$work\p3b" '{"title":"x"}' -NoIndex; Zip-Dir "$work\p3b" "$work\p3b.zip"
try { Import-GameZip "$work\p3b.zip" 'fail' | Out-Null; Check 'missing index rejected' $false } catch { Check "missing index rejected ($($_.Exception.Message))" ($_.Exception.Message -match 'index.html') }
New-Pkg "$work\p3c" '{"title": oops' ; Zip-Dir "$work\p3c" "$work\p3c.zip"
try { Import-GameZip "$work\p3c.zip" 'fail' | Out-Null; Check 'bad json rejected' $false } catch { Check "bad json rejected" ($_.Exception.Message -match '형식') }
New-Pkg "$work\p3d" '{"id":"notitle"}' ; Zip-Dir "$work\p3d" "$work\p3d.zip"
try { Import-GameZip "$work\p3d.zip" 'fail' | Out-Null; Check 'no title rejected' $false } catch { Check "no title rejected" ($_.Exception.Message -match 'title') }

# 4 conflict
New-Pkg "$work\p4" '{"id":"test-game","title":"테스트 게임 v2"}'; Zip-Dir "$work\p4" "$work\p4.zip"
try { Import-GameZip "$work\p4.zip" 'fail' | Out-Null; Check 'conflict fail mode' $false } catch { Check 'conflict fail mode' ($_.Exception.Message -match '이미 같은 ID') }
$r = Import-GameZip "$work\p4.zip" 'replace'
Check 'replace creates backup' ($r.Backup -and (Test-Path "$($r.Backup)\index.html"))
Check 'replace installed v2' ((Read-GameMeta "$TitlesDir\test-game").title -eq '테스트 게임 v2')

# 5 hidden toggle
Set-GameHidden 'test-game' $true
Check 'hidden inserted' ((Read-GameMeta "$TitlesDir\test-game").hidden -eq $true)
Set-GameHidden 'test-game' $false
Check 'hidden toggled false' ((Read-GameMeta "$TitlesDir\test-game").hidden -eq $false)
Check 'hidden key not duplicated' (([regex]::Matches([IO.File]::ReadAllText("$TitlesDir\test-game\game.json"), '"hidden"')).Count -eq 1)
Check 'title preserved utf8' ((Read-GameMeta "$TitlesDir\test-game").title -eq '테스트 게임 v2')

# 6 list + remove
$list = Get-GameList
Check 'list has 2 games' ($list.Count -eq 2)
$to = Remove-GameToTrash 'my-cool-game'
Check 'removed to trash' ((Test-Path "$to\index.html") -and -not (Test-Path "$TitlesDir\my-cool-game"))
try { Remove-GameToTrash '..\evil' | Out-Null; Check 'bad id remove rejected' $false } catch { Check 'bad id remove rejected' $true }

# 7 zip slip
$slip = "$work\slip.zip"
$fs = [IO.File]::Open($slip, 'Create'); $za = New-Object IO.Compression.ZipArchive($fs, 'Create')
foreach ($e in 'index.html','game.json','../../evil.txt') { $en = $za.CreateEntry($e); $w = New-Object IO.StreamWriter($en.Open()); $w.Write($(if ($e -eq 'game.json') { '{"id":"slip","title":"s"}' } else { 'x' })); $w.Dispose() }
$za.Dispose(); $fs.Dispose()
try { Import-GameZip $slip 'fail' | Out-Null; Check 'zip slip rejected' $false } catch { Check "zip slip rejected ($($_.Exception.Message))" (-not (Test-Path "$root\evil.txt") -and -not (Test-Path "$GamesDir\evil.txt")) }

# 8 inbox
Copy-Item "$work\p2.zip" "$ImportDir\good.zip"; Copy-Item "$work\p3.zip" "$ImportDir\bad.zip"
(Get-Item "$ImportDir\good.zip").LastWriteTime = (Get-Date).AddSeconds(-10)
(Get-Item "$ImportDir\bad.zip").LastWriteTime = (Get-Date).AddSeconds(-10)
Invoke-ImportInbox
Check 'inbox good imported' (Test-Path "$TitlesDir\my-cool-game\index.html")
Check 'inbox good moved to done' ((@(Get-ChildItem $ImportDone -Filter 'good-*.zip')).Count -eq 1)
Check 'inbox bad moved to failed with reason' ((@(Get-ChildItem $ImportFail -Filter 'bad-*.zip')).Count -eq 1 -and (@(Get-ChildItem $ImportFail -Filter 'bad-*.txt')).Count -eq 1)
Check 'inbox emptied' (-not (Get-ChildItem $ImportDir -File))
Check 'balloons shown' ($balloons.Count -eq 2)
# fresh zip (just written) should wait
Copy-Item "$work\p1.zip" "$ImportDir\fresh.zip"
Invoke-ImportInbox
Check 'fresh zip waits' (Test-Path "$ImportDir\fresh.zip")
$balloons | ForEach-Object { "  balloon: $_" }
"RESULT pass=$pass fail=$fail"
