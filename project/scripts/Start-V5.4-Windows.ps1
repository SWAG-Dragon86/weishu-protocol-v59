#requires -Version 5.1
[CmdletBinding()]
param([ValidateRange(1,150)][int]$Seeds=100)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$Project=Split-Path -Parent $PSScriptRoot
$Package=Split-Path -Parent $Project
$PIN='55f528e9fc4872388360ee85e13eca8594856204'
$Result=Join-Path $Project 'results\v54-p0'
$Logs=Join-Path $Project 'results\v54-p0-launcher-logs'
$SuccessFlag=Join-Path $Package 'v542-success.flag'
if(Test-Path -LiteralPath $SuccessFlag){Remove-Item -LiteralPath $SuccessFlag -Force}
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
  Log '[V5.4_P0] No pinned native engine found. Downloading pinned source into this package.'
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
  Log ('[V5.4_P0] Upload: '+$zip)
}
try {
  foreach($f in @(Get-ChildItem -LiteralPath $Result -File -ErrorAction SilentlyContinue)){
    if($f.Name.StartsWith('V5.4_P0_')){Remove-Item -LiteralPath $f.FullName -Force}
  }
  $node=FindNode
  if(!$node){Log '[V5.4_P0] Node 22 not found. Installing verified portable runtime.';$node=NodeInstall}
  Log ('[V5.4_P0] Node: '+$node)
  $repo=FindEngine
  $local=Join-Path $Project 'Stronghold-Protocol'
  if(!$repo){$repo=DownloadEngine}
  elseif($repo -ne $local) {
    # Never mutate the owner's engine from an earlier version. Make a private copy under this project.
    if(Test-Path -LiteralPath $local){throw 'Private engine path already exists with incompatible content; abort without overwriting'}
    Log ('[V5.4] Copying pinned engine from '+$repo+' into private project engine; original untouched.')
    Copy-Item -LiteralPath $repo -Destination $local -Recurse -Force
    $repo=$local
  }
  if(!(IsSource $repo)){throw 'Private native engine copy validation failed'}
  Log ('[V5.4] Pinned native engine private copy: '+$repo)
  EnsureDeps $repo $node
  $patch=Join-Path $Project 'scripts\patch-v54-engine.mjs'
  $pcmd='"'+$patch+'" --engine "'+$repo+'"'
  $p=Start-Process -FilePath $node -ArgumentList $pcmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.4_P0_补丁stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.4_P0_补丁stderr.log')
  if($p.ExitCode -ne 0){throw ('V5.4 source integration patch failed: '+$p.ExitCode)}
  New-Item -ItemType Directory -Path (Join-Path $Project '运行环境') -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $Project '运行环境\node-location.txt') -Value $node -Encoding UTF8
  $tests=@(Get-ChildItem -LiteralPath (Join-Path $Project 'test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $tests+=@(Get-ChildItem -LiteralPath (Join-Path $Project 'upstream-adapter\test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $stdout=Join-Path $Logs 'V5.4_P0_全部旧新单元回归.log'
  $stderr=Join-Path $Logs 'V5.4_P0_回归错误.log'
  $quoted=@($tests | ForEach-Object {'"'+($_.Replace('"','\"'))+'"'})
  $process=Start-Process -FilePath $node -ArgumentList ((@('--test')+$quoted) -join ' ') -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput $stdout -RedirectStandardError $stderr
  if($process.ExitCode -ne 0){throw ('Local regression failed: '+$process.ExitCode)}
  Log '[V5.4.1] Full regressions passed, including mid-refresh bonus-free case; running 12 native Match stock/merge/invariant scenarios.'
  $script=Join-Path $Project 'scripts\run-v54-native-ledger.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds 12 --out "'+$Result+'"'
  $one=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.4_P0_原生库存stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.4_P0_原生库存stderr.log')
  if($one.ExitCode -ne 0){throw ('V5.4 native stock transaction/invariant regression failed: '+$one.ExitCode)}
  Log ('[V5.4.1] Native ledger passed; starting '+$Seeds+' complete native phase/economy runs through original R14 Boss.')
  $script=Join-Path $Project 'scripts\run-v54-p0-native.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds '+$Seeds+' --end-round 17 --out "'+$Result+'"'
  $two=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.4_P0_原生无尽stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.4_P0_原生无尽stderr.log')
  if($two.ExitCode -ne 0){throw ('Native R14 Boss -> R15 endless testing failed: '+$two.ExitCode)}
  ZipEvidence 'V5.4.2_P0_TEST_RESULTS.zip'
  $BuiltZip=Join-Path $Package 'V5.4.2_P0_TEST_RESULTS.zip'
  if(!(Test-Path -LiteralPath $BuiltZip -PathType Leaf)){throw 'Result ZIP was not created'}
  if((Get-Item -LiteralPath $BuiltZip).Length -lt 1024){throw 'Result ZIP size is unexpectedly small'}
  Set-Content -LiteralPath $SuccessFlag -Value ('V5.4.2_OK_' + (Get-Date -Format o)) -Encoding Ascii
  Log '[SUCCESS] V5.4.2 P0 native stock + R14 boss transition tests passed (FakeBattle combat); 300-layer acceptance is pending.'
} catch {
  if(Test-Path -LiteralPath $SuccessFlag){Remove-Item -LiteralPath $SuccessFlag -Force -ErrorAction SilentlyContinue}
  Log ('[ERROR] '+$_.Exception.Message)
  Set-Content -LiteralPath (Join-Path $Logs 'V5.4_P0_启动失败.txt') -Value ($_ | Out-String) -Encoding UTF8
  foreach($f in @('V5.4_P0_补丁stderr.log','V5.4_P0_原生库存stderr.log','V5.4_P0_原生无尽stderr.log')){
    $target=Join-Path $Logs $f
    if(Test-Path -LiteralPath $target){Get-Content -LiteralPath $target -Tail 40 | ForEach-Object {Write-Host $_}}
  }
  ZipEvidence 'V5.4.2_P0_DIAGNOSTICS.zip'
  exit 1
}
