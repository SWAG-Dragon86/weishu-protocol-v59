#requires -Version 5.1
[CmdletBinding()]
param([ValidateRange(1,200)][int]$Seeds=100)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$Project=Split-Path -Parent $PSScriptRoot
$Package=Split-Path -Parent $Project
$PIN='55f528e9fc4872388360ee85e13eca8594856204'
$Result=Join-Path $Project 'results\v533'
$Logs=Join-Path $Project 'results\v533-launcher-logs'
New-Item -ItemType Directory -Path $Result,$Logs -Force | Out-Null
function Log([string]$s) {Write-Host $s}
function ValidNode([string]$s) {
  if(!$s -or !(Test-Path -LiteralPath $s -PathType Leaf)){return $false}
  try {$v=& $s -p 'process.versions.node' 2>$null; return ($LASTEXITCODE -eq 0 -and [version]([string]$v).Trim() -ge [version]'22.0.0')}
  catch {return $false}
}
function BaseFolders {
  $r=@($Project,$Package,(Split-Path -Parent $Package),[Environment]::GetFolderPath('Desktop'),
    (Join-Path $env:USERPROFILE 'Desktop'),(Join-Path $env:USERPROFILE 'Downloads'),
    (Join-Path $env:USERPROFILE 'Documents'),(Join-Path $env:USERPROFILE 'OneDrive\Desktop'))
  return @($r | Where-Object {$_ -and (Test-Path -LiteralPath $_ -PathType Container)} | Select-Object -Unique)
}
function FindNode {
  foreach($command in @('node.exe','node')){
    $c=Get-Command $command -ErrorAction SilentlyContinue
    if($c -and (ValidNode $c.Source)){return $c.Source}
  }
  foreach($s in @((Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'))){if(ValidNode $s){return $s}}
  foreach($r in @(BaseFolders)) {
    foreach($s in @((Join-Path $r '运行环境\node.exe'),
      (Join-Path $r '运行环境\node-v22.16.0-win-x64\node.exe'),
      (Join-Path $r '运行环境\node-v22.16.0-win-arm64\node.exe'))){if(ValidNode $s){return $s}}
    foreach($d in @(Get-ChildItem -LiteralPath $r -Directory -ErrorAction SilentlyContinue |
      Where-Object {$_.Name -match '卫戍|Weishu|V4\.|V5\.'})) {
      foreach($s in @((Join-Path $d.FullName '运行环境\node-v22.16.0-win-x64\node.exe'),
        (Join-Path $d.FullName '运行环境\node-v22.16.0-win-arm64\node.exe'),
        (Join-Path $d.FullName 'project\运行环境\node-v22.16.0-win-x64\node.exe'))){
        if(ValidNode $s){return $s}
      }
    }
  }
  return $null
}
function NodeInstall {
  $arch=if($env:PROCESSOR_ARCHITECTURE -eq 'ARM64'){'arm64'}else{'x64'}
  $release='node-v22.16.0-win-'+$arch
  $dir=Join-Path $Project '运行环境'
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  $base='https://nodejs.org/dist/v22.16.0/'
  [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
  $sums=(Invoke-WebRequest -Uri ($base+'SHASUMS256.txt') -UseBasicParsing -TimeoutSec 45).Content
  $m=[regex]::Match($sums,'(?m)^([0-9a-fA-F]{64})\s+'+[regex]::Escape($release+'.zip')+'\s*$')
  if(!$m.Success){throw 'Could not verify official Node SHA-256'}
  $archive=Join-Path $dir ($release+'.zip')
  if(!(Test-Path -LiteralPath $archive)){
    $temp=$archive+'.part'
    try {Invoke-WebRequest -Uri ($base+$release+'.zip') -UseBasicParsing -TimeoutSec 240 -OutFile $temp
      if((Get-FileHash $temp -Algorithm SHA256).Hash -ine $m.Groups[1].Value){throw 'Node SHA mismatch'}
      Move-Item -LiteralPath $temp -Destination $archive -Force
    }finally{Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue}
  }
  if((Get-FileHash $archive -Algorithm SHA256).Hash -ine $m.Groups[1].Value){throw 'Node archive SHA mismatch'}
  Expand-Archive -LiteralPath $archive -DestinationPath $dir -Force
  $s=Join-Path (Join-Path $dir $release) 'node.exe'
  if(!(ValidNode $s)){throw 'Portable Node invalid'}
  return $s
}
function RevisionOf([string]$dir) {
  $marker=Join-Path $dir '.yoshu-source-revision'
  $git=Get-Command git.exe -ErrorAction SilentlyContinue
  if($git -and (Test-Path -LiteralPath (Join-Path $dir '.git'))){
    try {$v=& $git.Source -C $dir rev-parse HEAD 2>$null
      if($LASTEXITCODE -eq 0){return ([string]$v).Trim()}}
    catch{}
  }
  if(Test-Path -LiteralPath $marker){return (Get-Content -LiteralPath $marker -Raw).Trim()}
  return $null
}
function IsSource([string]$dir) {
  if(!(Test-Path -LiteralPath (Join-Path $dir 'server\match\Match.js') -PathType Leaf)){return $false}
  if(!(Test-Path -LiteralPath (Join-Path $dir 'server\match\pool.js') -PathType Leaf)){return $false}
  return (RevisionOf $dir) -eq $PIN
}
function FindEngine {
  $local=Join-Path $Project 'Stronghold-Protocol'
  if(IsSource $local){return $local}
  foreach($root in @(BaseFolders)) {
    $q=New-Object 'System.Collections.Generic.Queue[object]'
    $q.Enqueue(@($root,0))
    $seen=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    while($q.Count -gt 0) {
      $item=$q.Dequeue();$dir=[string]$item[0];$depth=[int]$item[1]
      if(!$seen.Add($dir)){continue}
      foreach($test in @($dir,(Join-Path $dir 'Stronghold-Protocol'),(Join-Path $dir 'project\Stronghold-Protocol'))){
        if(IsSource $test){return $test}
      }
      if($depth -ge 4){continue}
      foreach($d in @(Get-ChildItem -LiteralPath $dir -Directory -ErrorAction SilentlyContinue |
        Where-Object {$_.Name -match '卫戍|Weishu|V4\.|V5\.|Stronghold|一键|整合|project' -and
          $_.Name -notin @('node_modules','results','evidence','history','运行环境')})){
        $q.Enqueue(@($d.FullName,($depth+1)))
      }
    }
  }
  return $null
}
function DownloadEngine {
  $dir=Join-Path $Project 'Stronghold-Protocol'
  if(Test-Path -LiteralPath $dir){throw 'Local engine folder exists but has wrong version; will not overwrite'}
  Log '[V5.3.3] No pinned native engine found. Downloading pinned source into this package.'
  $tmp=Join-Path $Project '运行环境\engine-install'
  New-Item -ItemType Directory -Path $tmp -Force | Out-Null
  $archive=Join-Path $tmp 'source.zip'
  Invoke-WebRequest -Uri ('https://codeload.github.com/sganggs/Stronghold-Protocol/zip/'+$PIN) -OutFile $archive -UseBasicParsing -TimeoutSec 300
  Expand-Archive -LiteralPath $archive -DestinationPath $tmp -Force
  $found=@(Get-ChildItem -LiteralPath $tmp -Directory | Where-Object {$_.Name -like ('Stronghold-Protocol-'+$PIN+'*')})
  if($found.Count -ne 1){throw 'Downloaded source folder count unexpected'}
  Move-Item -LiteralPath $found[0].FullName -Destination $dir
  Set-Content -LiteralPath (Join-Path $dir '.yoshu-source-revision') -Value $PIN -Encoding Ascii
  Remove-Item -LiteralPath $tmp -Recurse -Force
  if(!(IsSource $dir)){throw 'Pinned source download validation failed'}
  return $dir
}
function EnsureDeps([string]$repo,[string]$node) {
  # Existing user engine is untouched. No npm installs into the original repository automatically.
  if((Test-Path -LiteralPath (Join-Path $repo 'node_modules\ses\package.json') -PathType Leaf) -and
      (Test-Path -LiteralPath (Join-Path $repo 'node_modules\ws\package.json') -PathType Leaf)){return}
  if($repo -ne (Join-Path $Project 'Stronghold-Protocol')){
    throw 'Existing pinned engine lacks dependencies. Please use a previously runnable engine; no changes were made to it.'
  }
  $npm=Get-Command npm.cmd -ErrorAction SilentlyContinue
  if(!$npm){$s=Join-Path (Split-Path -Parent $node) 'npm.cmd';if(Test-Path -LiteralPath $s){$npm=@{Source=$s}}}
  if(!$npm){throw 'npm.cmd missing. Pinned engine was downloaded but its dependencies cannot be installed.'}
  Push-Location -LiteralPath $repo
  try{& $npm.Source ci --no-audit --no-fund
    if($LASTEXITCODE -ne 0){throw 'Native engine npm ci failed'}}finally{Pop-Location}
}
function ZipEvidence([string]$name) {
  foreach($f in @(Get-ChildItem -LiteralPath $Logs -File -ErrorAction SilentlyContinue)) {
    Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $Result $f.Name) -Force
  }
  $zip=Join-Path $Package $name
  if(Test-Path -LiteralPath $zip){Remove-Item -LiteralPath $zip -Force}
  Compress-Archive -Path (Join-Path $Result '*') -DestinationPath $zip -CompressionLevel Optimal -Force
  Log ('[V5.3.3] Upload: '+$zip)
}
try {
  foreach($f in @(Get-ChildItem -LiteralPath $Result -File -ErrorAction SilentlyContinue)){
    if($f.Name.StartsWith('V5.3.3_')){Remove-Item -LiteralPath $f.FullName -Force}
  }
  $node=FindNode
  if(!$node){Log '[V5.3.3] Node 22 not found. Installing verified portable runtime.';$node=NodeInstall}
  Log ('[V5.3.3] Node: '+$node)
  $repo=FindEngine
  if(!$repo){$repo=DownloadEngine}
  Log ('[V5.3.3] Pinned native engine: '+$repo)
  EnsureDeps $repo $node
  $tests=@(Get-ChildItem -LiteralPath (Join-Path $Project 'test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $tests+=@(Get-ChildItem -LiteralPath (Join-Path $Project 'upstream-adapter\test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $stdout=Join-Path $Logs 'V5.3.3_全部旧新单元回归.log'
  $stderr=Join-Path $Logs 'V5.3.3_回归错误.log'
  $quoted=@($tests | ForEach-Object {'"'+($_.Replace('"','\"'))+'"'})
  $process=Start-Process -FilePath $node -ArgumentList ((@('--test')+$quoted) -join ' ') -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput $stdout -RedirectStandardError $stderr
  if($process.ExitCode -ne 0){throw ('Local regression failed: '+$process.ExitCode)}
  Log '[V5.3.3] Regression passed. Checking native ledger with 12 oversubscription transactions.'
  $script=Join-Path $Project 'scripts\run-v533-native-ledger.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds 12 --out "'+$Result+'"'
  $one=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.3.3_原生库存stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.3.3_原生库存stderr.log')
  if($one.ExitCode -ne 0){throw ('Native signed-stock transaction checks failed: '+$one.ExitCode)}
  Log '[V5.3.3] Native signed-stock checks passed. Starting up to 100 native-Match economic lifecycles.'
  $script=Join-Path $Project 'scripts\run-v533-round15-native.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds '+$Seeds+' --out "'+$Result+'"'
  $two=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.3.3_原生回合stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.3.3_原生回合stderr.log')
  if($two.ExitCode -ne 0){throw ('Native economic lifecycle failed: '+$two.ExitCode)}
  ZipEvidence 'V5.3.3_经济测试结果_发给ChatGPT.zip'
  Log '[SUCCESS] Signed-stock tests and round-15 research extension passed. No real Boss run or 300-layer acceptance.'
} catch {
  Log ('[ERROR] '+$_.Exception.Message)
  Set-Content -LiteralPath (Join-Path $Logs 'V5.3.3_启动失败.txt') -Value ($_ | Out-String) -Encoding UTF8
  foreach($f in @('V5.3.3_原生库存stderr.log','V5.3.3_原生回合stderr.log')){
    $target=Join-Path $Logs $f
    if(Test-Path -LiteralPath $target){Get-Content -LiteralPath $target -Tail 40 | ForEach-Object {Write-Host $_}}
  }
  ZipEvidence 'V5.3.3_失败诊断_发给ChatGPT.zip'
  exit 1
}
