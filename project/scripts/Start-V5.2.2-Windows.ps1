#requires -Version 5.1
# V5.2.2 Windows launcher. Preserves V5.0 SSOT, historical data, JavaScript and UI.
# Detects portable Node from earlier V4.1~V4.4 packages before downloading anything.
[CmdletBinding()]
param(
  [ValidateSet('All','Local','Native')][string]$Mode='All',
  [string]$RepoPath=''
)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$Root=Split-Path -Parent $PSScriptRoot
$Pin='55f528e9fc4872388360ee85e13eca8594856204'
$Out=Join-Path $Root 'results'
New-Item -ItemType Directory -Path $Out -Force | Out-Null
$Log=Join-Path $Out 'V5.2.2_Windows_启动日志.txt'
Set-Content -LiteralPath $Log -Value ('Windows run started: '+(Get-Date -Format 's')) -Encoding UTF8
function Say([string]$s) {
  Write-Host $s
  Add-Content -LiteralPath $Log -Value $s -Encoding UTF8
}
function Get-SearchRoots {
  $seen=[System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  $list=New-Object 'System.Collections.Generic.List[string]'
  function AddOne([string]$d) {
    if (-not [string]::IsNullOrWhiteSpace($d) -and (Test-Path -LiteralPath $d -PathType Container)) {
      $full=[IO.Path]::GetFullPath($d)
      if ($seen.Add($full)) { $list.Add($full) }
    }
  }
  $bases=@($Root,(Split-Path -Parent $Root),(Split-Path -Parent (Split-Path -Parent $Root)),
    [Environment]::GetFolderPath('Desktop'),(Join-Path $env:USERPROFILE 'Desktop'),
    (Join-Path $env:USERPROFILE 'Downloads'),(Join-Path $env:USERPROFILE 'Documents'))
  foreach($base in $bases) {
    AddOne $base
    if (-not (Test-Path -LiteralPath $base -PathType Container)) {continue}
    # Only traverse recognizable prior project folders, never an entire disk or node_modules tree.
    $first=@(Get-ChildItem -LiteralPath $base -Directory -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -match 'Weishu|卫戍|YOSHU|Stronghold' })
    foreach($d in $first) {
      AddOne $d.FullName
      foreach($d2 in @(Get-ChildItem -LiteralPath $d.FullName -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'Weishu|卫戍|YOSHU|Stronghold' })) {AddOne $d2.FullName}
    }
  }
  return $list.ToArray()
}
function ValidNode([string]$p) {
  if ([string]::IsNullOrWhiteSpace($p) -or !(Test-Path -LiteralPath $p -PathType Leaf)) {return $false}
  try {
    $raw=(& $p -p 'process.versions.node' 2>$null)
    if($LASTEXITCODE -ne 0){return $false}
    return ([version]([string]$raw).Trim()) -ge [version]'22.0.0'
  } catch {return $false}
}
function LocateNode([string[]]$roots) {
  foreach($commandName in @('node.exe','node')) {
    $cmd=Get-Command $commandName -ErrorAction SilentlyContinue
    if ($cmd -and (ValidNode $cmd.Source)) {return $cmd.Source}
  }
  foreach($q in @(
    (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
    (Join-Path $env:APPDATA 'npm\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\node.exe'),
    (Join-Path $env:USERPROFILE 'scoop\apps\nodejs\current\node.exe'),
    (Join-Path $env:USERPROFILE 'scoop\apps\nodejs-lts\current\node.exe')
  )) { if (ValidNode $q) {return $q} }
  if ($env:NVM_SYMLINK -and (ValidNode (Join-Path $env:NVM_SYMLINK 'node.exe'))) { return (Join-Path $env:NVM_SYMLINK 'node.exe') }
  foreach($r in $roots) {
    foreach($q in @((Join-Path $r 'node.exe'),(Join-Path $r '运行环境\node.exe'),
        (Join-Path $r 'node-v22.16.0-win-x64\node.exe'),(Join-Path $r 'node-v22.16.0-win-arm64\node.exe'))) {
      if (ValidNode $q) {return $q}
    }
    $runtime=Join-Path $r '运行环境'
    if (Test-Path -LiteralPath $runtime -PathType Container) {
      foreach($d in @(Get-ChildItem -LiteralPath $runtime -Directory -ErrorAction SilentlyContinue |
            Where-Object {$_.Name -match '^node-v2[2-9]'})) {
        $q=Join-Path $d.FullName 'node.exe'
        if(ValidNode $q){return $q}
      }
    }
  }
  return $null
}
function DownloadPortableNode {
  # Only if no existing compatible Node was found. Official release and official SHA256 are checked.
  $arch=if($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {'arm64'} else {'x64'}
  $release='node-v22.16.0-win-'+$arch
  $runtime=Join-Path $Root '运行环境'
  New-Item -ItemType Directory -Path $runtime -Force | Out-Null
  $exe=Join-Path (Join-Path $runtime $release) 'node.exe'
  if(ValidNode $exe){return $exe}
  $url='https://nodejs.org/dist/v22.16.0/'+$release+'.zip'
  $sumsUrl='https://nodejs.org/dist/v22.16.0/SHASUMS256.txt'
  $archive=Join-Path $runtime ($release+'.zip')
  $tmp=$archive+'.part'
  Say ('[V5.0] Existing Node.js 22+ not found. Attempting official portable Node: '+$release)
  [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
  try {
    $shaText=(Invoke-WebRequest -Uri $sumsUrl -UseBasicParsing -TimeoutSec 40).Content
    $pattern='(?m)^([a-fA-F0-9]{64})\s+'+[regex]::Escape($release+'.zip')+'\s*$'
    $m=[regex]::Match($shaText,$pattern)
    if(!$m.Success){throw 'Official SHA256 entry was not found'}
    if(Test-Path -LiteralPath $archive){
      $existing=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
      if($existing -ine $m.Groups[1].Value){Remove-Item -LiteralPath $archive -Force}
    }
    if(!(Test-Path -LiteralPath $archive)) {
      if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -Force}
      Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 180 -OutFile $tmp
      $actual=(Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash
      if($actual -ine $m.Groups[1].Value){throw 'Portable Node SHA256 mismatch'}
      Move-Item -LiteralPath $tmp -Destination $archive -Force
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $runtime -Force
    if(!(ValidNode $exe)){throw 'Downloaded Node.js could not be executed'}
    return $exe
  } catch {
    Say ('[BLOCKED] Portable Node download failed: '+$_.Exception.Message)
    Say '[HELP] Original V4.4 package usually contains 运行环境\node-v22.16.0-win-x64\node.exe'
    Say '[HELP] Or install the official Node.js 22+ and retry. No source files were changed.'
    return $null
  } finally {
    if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue}
  }
}
function ValidRepo([string]$p) {
  if ([string]::IsNullOrWhiteSpace($p) -or !(Test-Path -LiteralPath (Join-Path $p 'server\sim\Battle.js') -PathType Leaf)) {return $false}
  if(!(Test-Path -LiteralPath (Join-Path $p 'node_modules') -PathType Container)){return $false}
  $marker=Join-Path $p '.yoshu-source-revision'
  $rev=$null
  if(Test-Path -LiteralPath $marker){$rev=(Get-Content -LiteralPath $marker -Raw).Trim()}
  else {
    $git=Get-Command git.exe -ErrorAction SilentlyContinue
    if($git){try {$rev=(& $git.Source -C $p rev-parse HEAD 2>$null).Trim()}catch{}}
  }
  if($rev -ne $Pin){return $false}
  foreach($match in @(@('server\sim\units.js','YOSHU_V40_VIRTUAL_FREEZE'),
    @('server\sim\attack\effects.js','custom:kjerag:eternal'),
    @('server\sim\attack\hit.js','YOSHU_V40_ETERNAL_CAP'))) {
    $file=Join-Path $p $match[0]
    if(!(Test-Path -LiteralPath $file)){return $false}
    if(!(Select-String -LiteralPath $file -Pattern $match[1] -SimpleMatch -Quiet)){return $false}
  }
  return $true
}
function LocateRepo([string[]]$roots) {
  foreach($p in @($RepoPath,$env:STRONGHOLD_REPO)){
    if(ValidRepo $p){return $p}
    if(-not [string]::IsNullOrWhiteSpace($p)){Say ('[WARN] Supplied repository is missing, unpatched, or not pinned: '+$p)}
  }
  foreach($r in $roots){
    if(ValidRepo $r){return $r}
    $p=Join-Path $r 'Stronghold-Protocol'
    if(ValidRepo $p){return $p}
  }
  return $null
}
function InvokeNode([string]$node,[string[]]$arguments,[string]$logName) {
  $path=Join-Path $Out $logName
  Say ('[RUN] node '+($arguments -join ' '))
  # Tee-Object emits each stdout/stderr line into the PowerShell success pipeline.
  # If those lines escape this function, `$localCode` becomes an array instead of
  # the integer exit code and `if ($localCode -ne 0)` incorrectly reports failure.
  # Out-Host displays output in the console but DOES NOT return pipeline objects.
  # Windows PowerShell 5.1 can escalate stderr from a failed node process into a
  # terminating error before $LASTEXITCODE is read. Always capture the real exit code.
  $originalErrorAction = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $node @arguments 2>&1 | Tee-Object -FilePath $path | Out-Host
    $exit=$LASTEXITCODE
  } finally { $ErrorActionPreference = $originalErrorAction }
  if($null -eq $exit){$exit=1}
  Say (('PASS' * [int]($exit -eq 0))+('FAIL' * [int]($exit -ne 0))+' exit='+$exit+' log='+$path)
  return [int]$exit
}
$exitCode=0
$localCode=$null
$economyCode=$null
$nativeCode=$null
$nativeAttempted=$false
$nativeSkipReason=$null
$locatedRepo=$null
$planned=28
try {
  Say '=================================================='
  Say ('Weishu V5.2.2 / 28 ATK only; prior 910 + 140 native records archived.  Mode: '+$Mode)
  Say '=================================================='
  $roots=@(Get-SearchRoots)
  Say ('[SCAN] Candidate roots: '+$roots.Count)
  $node=LocateNode $roots
  if(!$node){$node=DownloadPortableNode}
  if(!$node){throw 'Node.js 22+ unavailable; tests not started'}
  Say ('[NODE] '+$node+' | '+(& $node -p 'process.versions.node'))
  Set-Location -LiteralPath $Root
  if($Mode -ne 'Native'){
    $localCode=InvokeNode -node $node -arguments @('scripts\run-all.mjs') -logName 'V5.2.2_Windows_本地回归日志.txt'
    if([int]$localCode -ne 0){$exitCode=[int]$localCode}
  }
  $economyCode=InvokeNode -node $node -arguments @('scripts\run-v52-economy.mjs') -logName 'V5.2.2_Windows_30次合成经济约束日志.txt'
  if([int]$economyCode -ne 0){$exitCode=[int]$economyCode}
  $planCode=InvokeNode -node $node -arguments @('scripts\run-v522-attr.mjs','--plan','--out','results\v522') -logName 'V5.2.2_Windows_任务清单生成日志.txt'
  if([int]$planCode -ne 0){$exitCode=[int]$planCode}
  if($Mode -ne 'Local'){
    if($exitCode -eq 0){
      $repo=LocateRepo $roots
      if($repo){
        $locatedRepo=$repo
        $nativeAttempted=$true
        Say ('[REPO] Pinned patched native source: '+$repo)
        Say '[V5.2.2] Running 2 batches / 28 native battles. Resume-safe checkpoint per 14 battles.'
        $nativeCode=InvokeNode -node $node -arguments @('scripts\run-v522-attr.mjs','--repo',$repo,'--out','results\v522') -logName 'V5.2.2_Windows_28场原生测试日志.txt'
        if([int]$nativeCode -ne 0){$exitCode=[int]$nativeCode}
      } else {
        $nativeSkipReason='PINNED_PATCHED_REPO_NOT_FOUND'
        Say '[BLOCKED] Full original engine not found. No native result was fabricated.'
        Say '[HELP] Move this V5.2 folder near your earlier V5.0.1/Stronghold-Protocol folder, or provide -RepoPath.'
        if($exitCode -eq 0){$exitCode=3}
      }
    } else {$nativeSkipReason='LOCAL_CHECK_FAILED'; Say '[BLOCKED] Local checks failed. Native scan will not start.'}
  }
} catch {
  if($exitCode -eq 0){$exitCode=2}
  Say ('[ERROR] '+$_.Exception.Message)
} finally {
  $sFile=Join-Path $Out 'v522\V5.2.2_实际执行状态.json'
  $s=$null
  if(Test-Path -LiteralPath $sFile){
    try {$s=Get-Content -LiteralPath $sFile -Raw -Encoding UTF8 | ConvertFrom-Json} catch {}
  }
  $verified=($nativeAttempted -and $null -ne $nativeCode -and [int]$nativeCode -eq 0 -and $null -ne $s -and $s.allNativeComplete -eq $true -and $s.nativeBattlesExecuted -eq 28 -and $exitCode -eq 0)
  $status=[ordered]@{
    version='V5.2.2'
    mode=$Mode
    plannedNativeBattles=$planned
    actuallyExecutedNativeBattles=if($s){[int]$s.nativeBattlesExecuted}else{0}
    allNativeCompleted=$verified
    syntheticEconomicFixtures=30
    economicConstraintExitCode=if($null -eq $economyCode){$null}else{[int]$economyCode}
    realEconomicRuns=0
    localCheckExitCode=if($null -eq $localCode){$null}else{[int]$localCode}
    nativeAttempted=$nativeAttempted
    nativeExitCode=if($null -eq $nativeCode){$null}else{[int]$nativeCode}
    nativeSkipReason=$nativeSkipReason
    actualSource=$locatedRepo
    formalBalanceAccepted=0
    leakIgnoredForNumericScoringOnly=$true
  }
  $statusFile=Join-Path $Out 'V5.2.2_Windows_最终执行状态.json'
  try {$status | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $statusFile -Encoding UTF8} catch{}
  $zip=Join-Path $Root 'V5.2.2_增量测试结果_发给ChatGPT.zip'
  try {
    if(Test-Path -LiteralPath $zip){Remove-Item -LiteralPath $zip -Force}
    # Include V5.2.2 incremental data and relevant startup logs, not older 112-event evidence.
    $send=Join-Path $Out 'v522'
    if(!(Test-Path -LiteralPath $send)){New-Item -ItemType Directory -Path $send -Force | Out-Null}
    Copy-Item -LiteralPath $statusFile -Destination (Join-Path $send 'V5.2.2_Windows_最终执行状态.json') -Force
    Copy-Item -LiteralPath $Log -Destination (Join-Path $send 'V5.2.2_Windows_启动日志.txt') -Force
    foreach($entry in @('V5.2.2_Windows_28场原生测试日志.txt','V5.2.2_Windows_30次合成经济约束日志.txt','V5.2.2_Windows_本地回归日志.txt', 'V5.2.2_Windows_任务清单生成日志.txt')){
      $fp=Join-Path $Out $entry
      if(Test-Path -LiteralPath $fp){Copy-Item -LiteralPath $fp -Destination (Join-Path $send $entry) -Force}
    }
    Compress-Archive -LiteralPath $send -DestinationPath $zip -CompressionLevel Optimal -Force
    Say ('[RESULT] '+$zip)
  } catch {Say ('[WARN] Unable to archive results: '+$_.Exception.Message)}
  if($verified){Say '[DONE] 28/28 native trials verified. Research numbers remain unapproved.'}
  elseif($Mode -eq 'Local' -and $exitCode -eq 0){Say '[DONE] Local checks only. 28 incremental native battles NOT executed.'}
  else {Say ('[INCOMPLETE] Real native battles not all completed. Exit='+$exitCode)}
}
exit $exitCode
