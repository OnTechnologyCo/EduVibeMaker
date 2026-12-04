param([Parameter(Mandatory=$true)][string]$Binary, [string]$Metadata = '', [string]$GoExe = '')
$ErrorActionPreference = 'Stop'
if (-not $GoExe) {
  $cmd = Get-Command go.exe -ErrorAction SilentlyContinue
  if ($cmd) { $GoExe = $cmd.Source }
  elseif (Test-Path 'C:\Program Files\Go\bin\go.exe') { $GoExe = 'C:\Program Files\Go\bin\go.exe' }
}
if (-not $GoExe) { throw 'Go is required to inspect the tunnel binary before packaging/deployment.' }
if (-not (Test-Path -LiteralPath $Binary -PathType Leaf)) { throw 'Tunnel binary missing.' }
$info = (& $GoExe version -m $Binary | Out-String)
if ($LASTEXITCODE -ne 0) { throw 'Cannot read tunnel Go build information.' }
if ($info -notmatch '(?m)^.+:\s+(go1\.27\.3)\s*$') { throw 'Tunnel must be rebuilt with the pinned patched Go 1.27.3 toolchain.' }
$version = $Matches[1]
if ($info -notmatch '(?m)^\s*build\s+GOOS=windows\s*$' -or $info -notmatch '(?m)^\s*build\s+GOARCH=amd64\s*$' -or $info -notmatch '(?m)^\s*path\s+ontech/arcade-tunnel\s*$') { throw 'Unexpected tunnel module or platform.' }
$hash = (Get-FileHash -LiteralPath $Binary -Algorithm SHA256).Hash.ToLowerInvariant()
if ($Metadata) {
  $meta = Get-Content -LiteralPath $Metadata -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($meta.sha256 -ne $hash -or $meta.go -ne $version -or $meta.goos -ne 'windows' -or $meta.goarch -ne 'amd64') { throw 'Tunnel metadata does not match the verified binary.' }
}
[PSCustomObject]@{ go=$version; sha256=$hash; text=$info.Trim() }
