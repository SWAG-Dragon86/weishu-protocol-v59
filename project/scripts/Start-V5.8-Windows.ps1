#requires -Version 5.1
[CmdletBinding()]
param([ValidateRange(1,200)][int]$Seeds=24,[ValidateRange(1,10)][int]$BossSeeds=2)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$Project=Split-Path -Parent $PSScriptRoot
$Package=Split-Path -Parent $Project
$PIN='55f528e9fc4872388360ee85e13eca8594856204'
$RunRoot=Join-Path $Project 'results\v58-runs'
$RunId=[guid]::NewGuid().ToString('N').Substring(0,12)
$Run=Join-Path $RunRoot $RunId
$Result=Join-Path $Run 'results'
$Logs=Join-Path $Run 'logs'
$SuccessFlag=Join-Path $Package 'v58-success.flag'
$RunLock=$null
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
  Log '[V5.6] No pinned native engine found. Downloading pinned source into this package.'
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
  $zip=Join-Path $Run $name
  Compress-Archive -Path (Join-Path $Result '*') -DestinationPath $zip -CompressionLevel Optimal
  return $zip
}
try {
  New-Item -ItemType Directory -Path $RunRoot -Force | Out-Null
  # Both the private engine patch and the package-root ZIP are shared within this package.
  try {
    $RunLock=[IO.File]::Open((Join-Path $RunRoot 'launcher.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
  } catch {
    throw ('Cannot acquire the V5.8 launcher lock. Another test may be running. '+$_.Exception.Message)
  }
  New-Item -ItemType Directory -Path $Result,$Logs -Force | Out-Null
  Log ('[V5.8] Run directory: '+$Run)
  if(Test-Path -LiteralPath $SuccessFlag){Remove-Item -LiteralPath $SuccessFlag -Force}
  $node=FindNode
  if(!$node){Log '[V5.6] Node 22 not found. Installing verified portable runtime.';$node=NodeInstall}
  Log ('[V5.6] Node: '+$node)
  $repo=FindEngine
  $local=Join-Path $Project 'Stronghold-Protocol'
  if(!$repo){$repo=DownloadEngine}
  elseif($repo -ne $local) {
    # Never mutate the owner's engine from an earlier version. Make a private copy under this project.
    if(Test-Path -LiteralPath $local){throw 'Private engine path already exists with incompatible content; abort without overwriting'}
    Log ('[V5.6] Copying pinned engine from '+$repo+' into private project engine; original untouched.')
    Copy-Item -LiteralPath $repo -Destination $local -Recurse -Force
    $repo=$local
  }
  if(!(IsSource $repo)){throw 'Private native engine copy validation failed'}
  Log ('[V5.6] Pinned native engine private copy: '+$repo)
  EnsureDeps $repo $node
  $patch=Join-Path $Project 'scripts\patch-v54-engine.mjs'
  $pcmd='"'+$patch+'" --engine "'+$repo+'"'
  $p=Start-Process -FilePath $node -ArgumentList $pcmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.4_P0_补丁stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.4_P0_补丁stderr.log')
  if($p.ExitCode -ne 0){throw ('V5.4 source integration patch failed: '+$p.ExitCode)}
  # V5.7 only adds a guarded transaction layer. The 22 battle effects have no approved numbers.
  $addon=Join-Path $Project 'scripts\patch-v57-engine.mjs'
  $pcmd='"'+$addon+'" --engine "'+$repo+'"'
  $a=Start-Process -FilePath $node -ArgumentList $pcmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.7_补丁stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.7_补丁stderr.log')
  if($a.ExitCode -ne 0){throw ('V5.7 route shell patch failed: '+$a.ExitCode)}
  # V5.8 adds a real native route-choice C2S transport, state projection and browser overlay.
  # No experimental battle effect is silently promoted to formal mode.
  $addon58=Join-Path $Project 'scripts\patch-v58-engine.mjs'
  $patchArgs='"'+$addon58+'" --engine "'+$repo+'"'
  $v58patch=Start-Process -FilePath $node -ArgumentList $patchArgs -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.8_补丁stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.8_补丁stderr.log')
  if($v58patch.ExitCode -ne 0){throw ('V5.8 private engine and client patch failed: '+$v58patch.ExitCode)}
  $layerPatch=Join-Path $Project 'scripts\patch-v59-layers.mjs'
  $patchArgs='"'+$layerPatch+'"'
  $v59patch=Start-Process -FilePath $node -ArgumentList $patchArgs -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.9_layer_patch_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.9_layer_patch_stderr.log')
  if($v59patch.ExitCode -ne 0){throw ('V5.9 layer policy patch failed: '+$v59patch.ExitCode)}
  $freezePatch=Join-Path $Project 'upstream-adapter\bin\patch-upstream.mjs'
  $patchArgs='"'+$freezePatch+'" --repo "'+$repo+'" --apply'
  $freeze=Start-Process -FilePath $node -ArgumentList $patchArgs -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.9_freeze_patch_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.9_freeze_patch_stderr.log')
  if($freeze.ExitCode -ne 0){throw ('Virtual freeze compatibility patch failed: '+$freeze.ExitCode)}
  $evolutionPatch=Join-Path $Project 'scripts\patch-v59-evolutions.mjs'
  $patchArgs='"'+$evolutionPatch+'" --engine "'+$repo+'"'
  $evolution=Start-Process -FilePath $node -ArgumentList $patchArgs -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.9_evolution_patch_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.9_evolution_patch_stderr.log')
  if($evolution.ExitCode -ne 0){throw ('V5.9 research evolution patch failed: '+$evolution.ExitCode)}
  $env:SP_WEISHU_V58='1'
  $env:SP_WEISHU_V58_RESEARCH='0'
  $env:SP_WEISHU_V59_ROUTES=''
  $env:SP_WEISHU_V57='1'
  $smoke=Join-Path $Project 'scripts\run-v57-native-patch-smoke.mjs'
  $pcmd='"'+$smoke+'" --engine "'+$repo+'" --out "'+$Result+'"'
  $a=Start-Process -FilePath $node -ArgumentList $pcmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.7_原生壳stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.7_原生壳stderr.log')
  if($a.ExitCode -ne 0){throw ('V5.7 native route-shell invariant failed: '+$a.ExitCode)}

  # Real pinned Match and exact shared C2S protocol validation (no browser click assertion).
  $script58=Join-Path $Project 'scripts\run-v58-native-transport.mjs'
  $args58='"'+$script58+'" --engine "'+$repo+'" --out "'+$Result+'"'
  $trans=Start-Process -FilePath $node -ArgumentList $args58 -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.8_原生路由交互stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.8_原生路由交互stderr.log')
  if($trans.ExitCode -ne 0){throw ('V5.8 native route protocol test failed: '+$trans.ExitCode)}

  New-Item -ItemType Directory -Path (Join-Path $Project '运行环境') -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $Project '运行环境\node-location.txt') -Value $node -Encoding UTF8
  # All old and new regression tests run before any Match study.
  $tests=@(Get-ChildItem -LiteralPath (Join-Path $Project 'test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $tests+=@(Get-ChildItem -LiteralPath (Join-Path $Project 'upstream-adapter\test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
  $quoted=@($tests | ForEach-Object {'"'+($_.Replace('"','\"'))+'"'})
  $process=Start-Process -FilePath $node -ArgumentList ((@('--test')+$quoted) -join ' ') -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_全部回归.log') -RedirectStandardError (Join-Path $Logs 'V5.6_回归错误.log')
  if($process.ExitCode -ne 0){throw ('V5.6 regressions failed: '+$process.ExitCode)}
  Log '[V5.6] Regression tests passed. Running native stock and P0 boundary controls.'
  $script=Join-Path $Project 'scripts\run-v54-native-ledger.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds 12 --out "'+$Result+'"'
  $one=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_库存stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.6_库存stderr.log')
  if($one.ExitCode -ne 0){throw ('Native stock/invariants test failed: '+$one.ExitCode)}
  $script=Join-Path $Project 'scripts\run-v55-p0-edges.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --out "'+$Result+'"'
  $edge=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_P0_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.6_P0_stderr.log')
  if($edge.ExitCode -ne 0){throw ('P0 Hidden Core/refresh edge test failed: '+$edge.ExitCode)}

  $Standard=Join-Path $Result 'standard'
  $Efficient=Join-Path $Result 'efficient'
  New-Item -ItemType Directory -Path $Standard,$Efficient -Force | Out-Null
  # Same strict V5.0 roster, same seeds, same native Match; only research operating policy differs.
  $script=Join-Path $Project 'scripts\run-v56-natural-bridge.mjs'
  Log ('[V5.6] P1 standard policy: '+$Seeds+' four-player native Match games to R30.')
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds '+$Seeds+' --strategy standard --end-round 30 --out "'+$Standard+'"'
  $s=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_P1_standard_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.6_P1_standard_stderr.log')
  if($s.ExitCode -ne 0){throw ('P1 standard economic paths failed: '+$s.ExitCode)}
  Log ('[V5.6] P1 efficient policy: '+$Seeds+' paired four-player native Match games to R30.')
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds '+$Seeds+' --strategy efficient --end-round 30 --out "'+$Efficient+'"'
  $s=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_P1_efficient_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.6_P1_efficient_stderr.log')
  if($s.ExitCode -ne 0){throw ('P1 efficient economic paths failed: '+$s.ExitCode)}
  $script=Join-Path $Project 'scripts\run-v56-paired-audit.mjs'
  $cmd='"'+$script+'" --out "'+$Result+'" --standard "'+$Standard+'" --efficient "'+$Efficient+'"'
  $paired=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_配对统计stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.6_配对统计stderr.log')
  if($paired.ExitCode -ne 0){throw ('Paired economic comparison failed: '+$paired.ExitCode)}

  # Replays the organically acquired R30 lineup into native Battle, not a predefined 300-layer Boss.
  Log '[V5.6] P1 economy -> native normal-wave Battle evidence bridge (8 reference probes).'
  $script=Join-Path $Project 'scripts\run-v56-native-economic-probes.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --input "'+$Efficient+'" --out "'+$Result+'"'
  $probe=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_原生桥接stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.6_原生桥接stderr.log')
  if($probe.ExitCode -ne 0){throw ('Native economy-owned lineup probe failed: '+$probe.ExitCode)}

  # The old 300-layer experimental Kjerag benchmark is retained and explicitly disjoint.
  Log ('[V5.6] P2: '+(14*$BossSeeds)+' original native 60-game-second Boss research trials, no formal acceptance.')
  $script=Join-Path $Project 'scripts\run-v55-boss-research.mjs'
  $cmd='"'+$script+'" --engine "'+$repo+'" --seeds '+$BossSeeds+' --out "'+$Result+'"'
  $p2=Start-Process -FilePath $node -ArgumentList $cmd -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.6_P2_stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.6_P2_stderr.log')
  if($p2.ExitCode -ne 0){throw ('P2 original native Boss research failed: '+$p2.ExitCode)}
  foreach($f in @('V5.4_P0_事务执行状态.json','V5.5_P0_边界补测.json','V5.6_同种子经营策略统计.json','V5.6_P1真实经济到原生普通战斗_桥接审计.json','V5.5_P2_执行状态.json')){
    $q=Join-Path $Result $f
    if(!(Test-Path -LiteralPath $q -PathType Leaf)){throw ('Missing mandatory report: '+$f)}
    $v=Get-Content -LiteralPath $q -Raw -Encoding UTF8 | ConvertFrom-Json
    if($v.success -ne $true){throw ('Failed mandatory report: '+$f)}
  }
  foreach($d in @($Standard,$Efficient)){
    $v=Get-Content -LiteralPath (Join-Path $d 'V5.6_P1_执行状态.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if($v.success -ne $true -or $v.completed -ne $Seeds){throw ('Incomplete native economic research in '+$d)}
  }
  $compare=Get-Content -LiteralPath (Join-Path $Result 'V5.6_同种子经营策略统计.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $bridge=Get-Content -LiteralPath (Join-Path $Result 'V5.6_P1真实经济到原生普通战斗_桥接审计.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $p2Status=Get-Content -LiteralPath (Join-Path $Result 'V5.5_P2_执行状态.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $combined=@{
    schema='weishu.v56.p1p2.combined/1'; success=$true
    p0Transactions=12;p0HiddenBranchScenarios=3
    p1PairedMatchPaths=(2*$Seeds);p1PairedPlayers=$compare.pairedPlayers;endRound=30
    p1EconomicBattleLinkProbes=$bridge.nativeBattleCount;bridgeType='R30 ordinary native Battle, natural Match inventory'
    nativeBossResearchBattles=$p2Status.completedNative;bossResearchInput='predefined, unlinked experimental 300-layer builds'
    formalNatural300BossAccepted=0;custom22RouteEffectsImplemented=0
    p1CombatUsedFakeBattle=$true;pilotEconomicBattleUsedNative=$true
    note='ALL modules executed, but bespoke routes, real PvE survival and 300 natural layers remain unverified. Do not claim formal balance acceptance.'
  }
  $combined | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $Result 'V5.6_统一执行状态.json') -Encoding UTF8
  # V5.7 P0-P2 definitive evidence review: transform freshly-produced native reports,
  # not stale copies from the previous user's ZIP. This never asserts formal acceptance.
  $EvidenceInput=Join-Path $Result 'v57-current-evidence-input'
  New-Item -ItemType Directory -Path $EvidenceInput -Force | Out-Null
  $copies=@(
    @{Source=(Join-Path $Efficient 'V5.6_P1_严格经营审计.json'); Dest=(Join-Path $EvidenceInput 'P1_efficient.json')}
    @{Source=(Join-Path $Standard 'V5.6_P1_严格经营审计.json'); Dest=(Join-Path $EvidenceInput 'P1_standard.json')}
    @{Source=(Join-Path $Result 'V5.6_P1真实经济到原生普通战斗_桥接审计.json'); Dest=(Join-Path $EvidenceInput 'P1_native_bridge.json')}
    @{Source=(Join-Path $Result 'V5.5_P2_300层Boss研究审计.json'); Dest=(Join-Path $EvidenceInput 'P2_experimental_boss.json')}
    @{Source=(Join-Path $Result 'V5.6_统一执行状态.json'); Dest=(Join-Path $EvidenceInput 'Combined_Status.json')}
  )
  foreach($pair in $copies){
    if(!(Test-Path -LiteralPath $pair.Source)){throw ('V57 evidence source missing: '+$pair.Source)}
    Copy-Item -LiteralPath $pair.Source -Destination $pair.Dest -Force
  }
  $review=Join-Path $Project 'scripts\run-v57-integrated-audit.mjs'
  $args='"'+$review+'" --input "'+$EvidenceInput+'" --out "'+$Result+'"'
  $a=Start-Process -FilePath $node -ArgumentList $args -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.7_联合审计stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.7_联合审计stderr.log')
  if($a.ExitCode -ne 0){throw ('V5.7 evidence audit failed: '+$a.ExitCode)}
  $verdict=Join-Path $Result 'V5.7_P0_P1_P2_最终验收结论.json'
  if(!(Test-Path -LiteralPath $verdict)){throw 'Missing V5.7 official acceptance verdict'}
  $audit=Get-Content -LiteralPath $verdict -Raw -Encoding UTF8 | ConvertFrom-Json
  if($audit.formalAcceptances -ne 0 -or $audit.result -ne 'BLOCKED_UNAPPROVED_SOURCE_AND_UNIMPLEMENTED_MECHANISMS'){
    throw 'V5.7 formal acceptance flags inconsistent with approved V5.0 sources'
  }
  Log ('[V5.7] Native research suite completed; official blockers remaining: '+$audit.unresolved.Count)
  Log '[V5.7] No invented 122-card stats and no invented 22 battle effects. Official 300-layer boss acceptance is BLOCKED.'
  # P1: genuine server-side native Battle through the first three rounds. It may end early.
  Log '[V5.8] Checking four-player native-combat source (short baseline, no FakeBattle).'
  $flow58=Join-Path $Project 'scripts\run-v58-real-flow.mjs'
  $args58='"'+$flow58+'" --engine "'+$repo+'" --out "'+$Result+'"'
  $flow=Start-Process -FilePath $node -ArgumentList $args58 -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.8_真实战斗stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.8_真实战斗stderr.log')
  if($flow.ExitCode -ne 0){throw ('V5.8 native early-combat baseline failed: '+$flow.ExitCode)}
  # One strict P0-P2 gate over new original-Match evidence and the freshly collected P1 study.
  $gate58=Join-Path $Project 'scripts\run-v58-final-gate.mjs'
  $args58='"'+$gate58+'" --out "'+$Result+'" --p1 "'+(Join-Path $Efficient 'V5.6_P1_严格经营审计.json')+'"'
  $gate=Start-Process -FilePath $node -ArgumentList $args58 -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput (Join-Path $Logs 'V5.8_正式准入stdout.log') -RedirectStandardError (Join-Path $Logs 'V5.8_正式准入stderr.log')
  if($gate.ExitCode -ne 0){throw ('V5.8 formal source audit failed: '+$gate.ExitCode)}
  $final58=Get-Content -LiteralPath (Join-Path $Result 'V5.8_最终正式验收状态.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  if($final58.formalBossAcceptance -ne 0 -or $final58.ssotValid -ne $true){throw 'V5.8 formal admission report has inconsistent evidence'}
  Log '[V5.8] Route GUI/protocol patch and native smoke executed; unfinished battle effects are explicitly blocked.'

  $Name='V5.8_P0P2_RESULTS.zip'
  $BuiltZip=ZipEvidence $Name
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive=[IO.Compression.ZipFile]::OpenRead($BuiltZip)
  try {
    $entry=$archive.GetEntry('V5.8_最终正式验收状态.json')
    if(!$entry -or $entry.Length -le 0){throw ('Verified verdict missing from ZIP: '+$BuiltZip)}
  } finally {$archive.Dispose()}
  Copy-Item -LiteralPath $BuiltZip -Destination (Join-Path $Package $Name) -Force
  Log ('[V5.8] Upload: '+(Join-Path $Package $Name))
  Set-Content -LiteralPath $SuccessFlag -Value ('V5.8_RESEARCH_EXECUTION_OK_' + (Get-Date -Format o)) -Encoding Ascii
  Log '[EXECUTED] Native P0 regression, P1 economy, and P2 candidate research passed the run criteria.'
  Log '[LIMIT] Formal 300-layer boss admission remains BLOCKED until V5.0 routes, natural stacks and skill/module audit are completed.'
} catch {
  $failure=$_
  Log ('[ERROR] '+$failure.Exception.Message)
  Log $failure.InvocationInfo.PositionMessage
  if($RunLock -and (Test-Path -LiteralPath $Logs -PathType Container)){
    try {
      ($failure | Out-String) | Set-Content -LiteralPath (Join-Path $Logs 'V5.8_启动失败.txt') -Encoding UTF8
      foreach($file in @(Get-ChildItem -LiteralPath $Logs -File | Where-Object {$_.Name -match 'stderr|错误'})){
        if($file.Length -gt 0){
          Log ('[LOG] '+$file.FullName)
          Get-Content -LiteralPath $file.FullName -Tail 35 | ForEach-Object {Write-Host $_}
        }
      }
      $name='V5.8_P0P2_DIAGNOSTICS.zip'
      $diagnostics=ZipEvidence $name
      Log ('[V5.8] Diagnostics: '+$diagnostics)
      Copy-Item -LiteralPath $diagnostics -Destination (Join-Path $Package $name) -Force
    } catch {
      Log ('[ERROR] Could not package diagnostics: '+$_.Exception.Message)
    }
  }
  exit 1
} finally {
  if($RunLock){$RunLock.Dispose()}
}
