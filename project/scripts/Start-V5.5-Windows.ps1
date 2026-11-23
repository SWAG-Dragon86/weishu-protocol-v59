#requires -Version 5.1
[CmdletBinding()]
param([ValidateRange(1,200)][int]$Seeds=24,[ValidateRange(1,10)][int]$BossSeeds=2)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$Project=Split-Path -Parent $PSScriptRoot
$Package=Split-Path -Parent $Project
$PIN='55f528e9fc4872388360ee85e13eca8594856204'
$Result=Join-Path $Project 'results\v55-p1p2'
$Logs=Join-Path $Project 'results\v55-launcher-logs'
$SuccessFlag=Join-Path $Package 'v551-success.flag'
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
  Log '[V5.5.1] No pinned native engine found. Downloading pinned source into this package.'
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
  Log ('[V5.5.1] Upload: '+$zip)
}
try {
  foreach($f in @(Get-ChildItem -LiteralPath $Result -File -ErrorAction SilentlyContinue)){
    if($f.Name.StartsWith('V5.4_P0_')){Remove-Item -LiteralPath $f.FullName -Force}
  }
  $node=FindNode
  if(!$node){Log '[V5.5.1] Node 22 not found. Installing verified portable runtime.';$node=NodeInstall}
  Log ('[V5.5.1] Node: '+$node)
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
  # Previous full V5.4.2 regression suite + new V5.5 P0/P1/P2 unit tests.
  $tests=@(Get-ChildItem -LiteralPath (Join-Path $Project 'test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $tests+=@(Get-ChildItem -LiteralPath (Join-Path $Project 'upstream-adapter\test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $quoted=@($tests | ForEach-Object {'"'+($_.Replace('"','\"'))+'"'})
  $process=Start-Process -FilePath $node -ArgumentList ((@('--test')+$quoted) -join ' ') -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.5_全部回归.log') -RedirectStandardError (Join-Path $Logs 'V5.5_回归错误.log')
  if($process.ExitCode -ne 0){throw ('V5.5 regressions failed: '+$process.ExitCode)}
  Log '[V5.5.1] 158+ unit regressions OK; native inventory balance guard.'
  $script=Join-Path $Project 'scripts\run-v54-native-ledger.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds 12 --out "'+$Result+'"'
  $one=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.5_库存stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.5_库存stderr.log')
  if($one.ExitCode -ne 0){throw ('Native stock/invariants test failed: '+$one.ExitCode)}
  # P0 remaining branch and free-quota expiration tests. Hidden trigger deliberately uses a fixture.
  Log '[V5.5.1] Testing Hidden Core R15->R16, free quota expiration and corrected purchase labels.'
  $script=Join-Path $Project 'scripts\run-v55-p0-edges.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --out "'+$Result+'"'
  $edge=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.5_P0_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.5_P0_stderr.log')
  if($edge.ExitCode -ne 0){throw ('P0 Hidden Core/refresh edge test failed: '+$edge.ExitCode)}
  # P1: organic, seeded native Match shop/rerolls/currency/merges/equipment, 4 real PlayerStates.
  # FakeBattle supplies only combat results. No artificial card/funds/equipment/layer grants.
  Log ('[V5.5.1] P1: '+$Seeds+' native four-player Match economic paths to R30.')
  $script=Join-Path $Project 'scripts\run-v55-natural-economy.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds '+$Seeds+' --end-round 30 --out "'+$Result+'"'
  $p1=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.5_P1_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.5_P1_stderr.log')
  if($p1.ExitCode -ne 0){throw ('P1 native Match economic study failed: '+$p1.ExitCode)}
  # P2: actual native Battle simulations; the gold/modules/gear/300-layer state is injected and separately labeled.
  Log ('[V5.5.1] P2: '+(14*$BossSeeds)+' native 60-game-second Boss fights, separate RESEARCH-only construct.')
  $script=Join-Path $Project 'scripts\run-v55-boss-research.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds '+$BossSeeds+' --out "'+$Result+'"'
  $p2=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.5_P2_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.5_P2_stderr.log')
  if($p2.ExitCode -ne 0){throw ('P2 native 300-layer Boss research failed: '+$p2.ExitCode)}
  $paths=@('V5.4_P0_事务执行状态.json','V5.5_P0_边界补测.json','V5.5_P1_执行状态.json','V5.5_P2_执行状态.json')
  foreach($file in $paths){
    $q=Join-Path $Result $file
    if(!(Test-Path -LiteralPath $q -PathType Leaf)){throw ('Missing required result: '+$file)}
    $obj=Get-Content -LiteralPath $q -Raw -Encoding UTF8 | ConvertFrom-Json
    if($obj.success -ne $true){throw ('Required result not successful: '+$file)}
  }
  # Separate execution success from non-zero FORMAL acceptance. This avoids false claims.
  $p1Status=Get-Content -LiteralPath (Join-Path $Result 'V5.5_P1_执行状态.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $p2Status=Get-Content -LiteralPath (Join-Path $Result 'V5.5_P2_执行状态.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $combined=@{
    schema='weishu.v551.p1p2.integrated/1'; success=$true; unitRegressionExit=0
    originalNativeStockTrials=12; p0EdgeScenarios=3
    nativeEconomicMatchPaths=$p1Status.completed; finalRound=30
    p2NativeBossBattles=$p2Status.completedNative; p2Model='native Battle with predefined candidate builds'
    p1FakeBattleOnly=$true; fullNatural300StackRuns=0; formalApprovedBossRuns=0
    note='P1 and P2 are executed together but their economic provenance is NOT connected. No formal 300-stack acceptance.'
  }
  $combined | ConvertTo-Json -Depth 7 | Set-Content -LiteralPath (Join-Path $Result 'V5.5.1_统一执行状态.json') -Encoding UTF8
  ZipEvidence 'V5.5.1_P1P2_测试结果_发给ChatGPT.zip'
  $BuiltZip=Join-Path $Package 'V5.5.1_P1P2_测试结果_发给ChatGPT.zip'
  if(!(Test-Path -LiteralPath $BuiltZip -PathType Leaf)){throw 'Integrated result ZIP missing'}
  if((Get-Item -LiteralPath $BuiltZip).Length -lt 1024){throw 'Integrated result ZIP unexpectedly empty'}
  Set-Content -LiteralPath $SuccessFlag -Value ('V5.5.1_EXECUTION_OK_' + (Get-Date -Format o)) -Encoding Ascii
  Log '[SUCCESS] V5.5 P0 edges + P1 economic research + P2 native Boss research all executed.'
  Log '[NOTE] FORMAL 300-layer economic-to-Boss acceptance remains 0 until the bespoke SSOT is implemented.'
} catch {
  if(Test-Path -LiteralPath $SuccessFlag){Remove-Item -LiteralPath $SuccessFlag -Force -ErrorAction SilentlyContinue}
  Log ('[ERROR] '+$_.Exception.Message)
  Set-Content -LiteralPath (Join-Path $Logs 'V5.5.1_启动失败.txt') -Value ($_ | Out-String) -Encoding UTF8
  foreach($f in @('V5.4_P0_补丁stderr.log','V5.5_库存stderr.log','V5.5_P0_stderr.log','V5.5_P1_stderr.log','V5.5_P2_stderr.log')){
    $target=Join-Path $Logs $f
    if(Test-Path -LiteralPath $target){Get-Content -LiteralPath $target -Tail 30 | ForEach-Object {Write-Host $_}}
  }
  ZipEvidence 'V5.5.1_P1P2_失败诊断_发给ChatGPT.zip'
  exit 1
}
