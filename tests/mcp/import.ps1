$ErrorActionPreference='Stop'
$repo=Split-Path (Split-Path $PSScriptRoot)
$GamesDir=Join-Path $env:TEMP ('arcade-mcp-import-'+[guid]::NewGuid().ToString('N'))
$LogDir=Join-Path $GamesDir 'logs'
New-Item -ItemType Directory -Force $LogDir|Out-Null
function Write-Log($text) {}
. (Join-Path $repo 'tray\GameManager.ps1')
try {
 $zip=(& node (Join-Path $PSScriptRoot 'package-fixture.cjs') $GamesDir new).Trim()
 if($LASTEXITCODE -ne 0){throw 'Fixture generation failed'}
 $result=Import-GameZip $zip 'replace'
 if($result.Id -ne 'mcp-test-fixture'){throw 'Wrong game ID'}
 $blocked=$false
 try{Import-GameZip $zip 'replace'|Out-Null}catch{$blocked=$true}
 if(!$blocked){throw 'New game collision was not blocked'}
 $update=(& node (Join-Path $PSScriptRoot 'package-fixture.cjs') $GamesDir update).Trim()
 if($LASTEXITCODE -ne 0){throw 'Update generation failed'}
 $result=Import-GameZip $update 'replace'
 if(!$result.Backup -or !(Test-Path $result.Backup)){throw 'Backup missing'}
 if([IO.File]::ReadAllText((Join-Path $GamesDir 'titles\mcp-test-fixture\index.html')) -notmatch 'after'){throw 'Update not installed'}
 $blocked=$false
 try{Import-GameZip $update 'replace'|Out-Null}catch{$blocked=$true}
 if(!$blocked){throw 'Stale update was not blocked'}
 Write-Output 'PASS: actual tray ZIP import, new-ID collision, update backup, stale update rejection'
} finally { if(Test-Path $GamesDir){Remove-Item -LiteralPath $GamesDir -Recurse -Force} }
