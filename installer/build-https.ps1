# 공식 Caddy 배포본을 고정 해시로 검증하고 바이너리의 전체 Go 의존성 고지를 수집합니다.
param([string]$Root = '', [string]$GoExe = '')
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if(!$Root){$Root=Split-Path -Parent $PSScriptRoot}
if(!$GoExe){$GoExe='C:\Program Files\Go\bin\go.exe'}
$version='2.11.7'
$archiveHash='0a1edc0b799512051c57071ce0e798d3f2cf67dc98171366f1d2b326072e3b06'
$download=Join-Path $Root 'dist\https-download'
$out=Join-Path $Root 'dist\runtime'
$notices=Join-Path $out 'https-licenses'
New-Item $download,$out,$notices -ItemType Directory -Force|Out-Null
# Go 모듈 캐시의 읽기 전용 속성이 배포본에 따라오지 않도록 정리합니다.
function Clear-NoticeReadOnly { Get-ChildItem $notices -File -Recurse | Where-Object IsReadOnly | ForEach-Object { $_.IsReadOnly=$false } }
Clear-NoticeReadOnly
$zip=Join-Path $download "caddy_${version}_windows_amd64.zip"
if(!(Test-Path $zip)){Invoke-WebRequest -UseBasicParsing "https://github.com/caddyserver/caddy/releases/download/v$version/caddy_${version}_windows_amd64.zip" -OutFile $zip}
if((Get-FileHash $zip -Algorithm SHA256).Hash -ne $archiveHash){throw 'HTTPS 배포본 SHA256 불일치'}
$extract=Join-Path $download 'extracted'
Expand-Archive $zip $extract -Force
$binary=Join-Path $extract 'caddy.exe'
$binaryHash=(Get-FileHash $binary -Algorithm SHA256).Hash.ToLowerInvariant()
$metadata=Join-Path $out 'https-build.json'
if(Test-Path $metadata){
 $old=Get-Content $metadata -Raw|ConvertFrom-Json
 if($old.sha256 -eq $binaryHash -and $old.inventoryVersion -eq 2 -and $old.licensesComplete -and (Test-Path (Join-Path $notices 'inventory.json'))){Copy-Item $binary (Join-Path $out 'ArcadeHttps.exe') -Force;Write-Output 'HTTPS verified cache ready';return}
}
if(!(Test-Path $GoExe)){throw 'Go가 있어야 HTTPS 의존성 원문 고지를 수집할 수 있습니다.'}
Copy-Item (Join-Path $extract 'LICENSE') (Join-Path $notices 'Caddy-LICENSE.txt') -Force
$info=& $GoExe version -m $binary
if($LASTEXITCODE -ne 0){throw 'HTTPS 바이너리 의존성 조회 실패'}
$goVersion=($info[0] -split ': ')[-1]
Invoke-WebRequest -UseBasicParsing "https://raw.githubusercontent.com/golang/go/$goVersion/LICENSE" -OutFile (Join-Path $notices 'Go-LICENSE.txt')
$inventory=@()
Push-Location $download
try {
 foreach($line in $info){
  if($line -notmatch '^\s+dep\s+(\S+)\s+(\S+)\s+(h1:\S+)'){continue}
  $module=$matches[1];$ver=$matches[2];$sum=$matches[3]
  $result=(& $GoExe mod download -json "$module@$ver"|Out-String)|ConvertFrom-Json
  if($LASTEXITCODE -ne 0 -or !$result.Dir -or $result.Sum -ne $sum){throw "의존성 검증 실패: $module@$ver"}
  $dest=Join-Path $notices (($module -replace '[^A-Za-z0-9._-]','_')+'@'+$ver)
  New-Item $dest -ItemType Directory -Force|Out-Null
  $files=@(Get-ChildItem $result.Dir -File -Recurse | Where-Object {$_.Name -match '^(LICENSE|LICENCE|COPYING|NOTICE|COPYRIGHT)([._-].*)?$'})
  if(!$files.Count){throw "라이선스 원문을 찾을 수 없습니다: $module"}
  foreach($f in $files){$rel=$f.FullName.Substring($result.Dir.Length).TrimStart('\');$to=Join-Path $dest $rel;New-Item (Split-Path $to) -ItemType Directory -Force|Out-Null;Copy-Item $f.FullName $to -Force;(Get-Item -LiteralPath $to).IsReadOnly=$false}
  $proxyModule=[regex]::Replace($module,'[A-Z]',{param($m) '!'+$m.Value.ToLowerInvariant()})
  $inventory+=@{module=$module;version=$ver;sum=$sum;source="https://proxy.golang.org/$proxyModule/@v/$ver.zip";notices=$files.Count}
  Write-Output ('HTTPS notice '+$inventory.Count+': '+$module)
 }
}finally{Pop-Location}
if($inventory.Count -lt 1){throw 'HTTPS 의존성 목록이 비어 있습니다.'}
$utf8=New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $notices 'inventory.json'),($inventory|ConvertTo-Json -Depth 6),$utf8)
[IO.File]::WriteAllText((Join-Path $notices 'NOTICE.txt'),"Caddy $version - https://github.com/caddyserver/caddy/tree/v$version`r`nUnmodified official binary, renamed ArcadeHttps.exe. Caddy and every linked Go module retain their original licenses and notices in this directory. Certificates and ACME account keys are generated on the destination PC and are not included in this package.",$utf8)
Copy-Item $binary (Join-Path $out 'ArcadeHttps.exe') -Force
[IO.File]::WriteAllText($metadata,(@{version=$version;source="https://github.com/caddyserver/caddy/releases/tag/v$version";archiveSha256=$archiveHash;sha256=$binaryHash;go=$goVersion;licensesComplete=$true;inventoryVersion=2;modules=$inventory.Count}|ConvertTo-Json),$utf8)
Write-Output "HTTPS runtime ready: $version ($($inventory.Count) dependencies)"
