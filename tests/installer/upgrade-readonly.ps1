# 실제 Setup의 압축 해제 경로로 읽기 전용 파일이 있는 업데이트를 재현합니다.
# 임시 디렉터리만 사용하며 설치/레지스트리/방화벽/실행 중 서버를 변경하지 않습니다.
param([Parameter(Mandatory=$true)][string]$SetupExe)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
Add-Type @'
using System;
using System.Reflection;
public static class ArcadeSetupUpgradeProbe {
    public static void Extract(MethodInfo method, string target) {
        method.Invoke(null, new object[] { target, new Action<int,string>((p, m) => {}) });
    }
}
'@
$fixture=Join-Path $env:TEMP ('arcade-upgrade-readonly-'+[Guid]::NewGuid().ToString('N'))
$utf8=New-Object Text.UTF8Encoding $false
try {
 $assembly=[Reflection.Assembly]::LoadFile([IO.Path]::GetFullPath($SetupExe))
 $method=$assembly.GetType('BillionArcadeSetup.Installer').GetMethod('ExtractPayload',[Reflection.BindingFlags]'NonPublic,Static')
 if(!$method){throw 'Setup extraction method missing'}
 $notice=Join-Path $fixture 'runtime\https-licenses\cel.dev_cel-go@v0.32.0\LICENSE'
 $private=Join-Path $fixture 'data\admin.json'
 New-Item (Split-Path $notice),(Split-Path $private) -ItemType Directory -Force|Out-Null
 [IO.File]::WriteAllText($notice,'old license fixture',$utf8)
 [IO.File]::WriteAllText($private,'{"fixture":"private data must survive"}',$utf8)
 $privateHash=(Get-FileHash $private -Algorithm SHA256).Hash
 (Get-Item $notice).IsReadOnly=$true
 [ArcadeSetupUpgradeProbe]::Extract($method,$fixture)
 if((Get-Item $notice).IsReadOnly -or [IO.File]::ReadAllText($notice) -eq 'old license fixture'){throw 'Read-only license was not replaced'}
 $notices=@(Get-ChildItem (Join-Path $fixture 'runtime\https-licenses') -File -Recurse)
 if($notices.Count -lt 180){throw 'Missing bundled license notices'}
 $hashes=@{}
 foreach($f in $notices){$hashes[$f.FullName]=(Get-FileHash $f.FullName -Algorithm SHA256).Hash;$f.IsReadOnly=$true}
 [ArcadeSetupUpgradeProbe]::Extract($method,$fixture)
 foreach($f in $notices){$f.Refresh();if($f.IsReadOnly -or (Get-FileHash $f.FullName -Algorithm SHA256).Hash -ne $hashes[$f.FullName]){throw ('Notice mismatch: '+$f.Name)}}
 if((Get-FileHash $private -Algorithm SHA256).Hash -ne $privateHash){throw 'Private data changed'}
 Write-Output ('PASS: existing read-only LICENSE replaced; repeated upgrade of '+$notices.Count+' notices; original contents and private data preserved')
} finally {
 if(Test-Path $fixture){Get-ChildItem $fixture -File -Recurse|Where-Object IsReadOnly|ForEach-Object {$_.IsReadOnly=$false};Remove-Item $fixture -Recurse -Force}
}
