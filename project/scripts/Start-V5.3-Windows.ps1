#requires -Version 5.1
# V5.3 research-only economic test. One launcher, no manual folder copying. No old sources modified.
[CmdletBinding()]
param([ValidateRange(1,1000)][int]$Seeds=200)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$Project=Split-Path -Parent $PSScriptRoot
$Package=Split-Path -Parent $Project
$Results=Join-Path $Project 'results\v53'
New-Item -ItemType Directory -Path $Results -Force | Out-Null
$Node=$null
function ValidNode([string]$p) {
  if([string]::IsNullOrWhiteSpace($p) -or !(Test-Path -LiteralPath $p -PathType Leaf)) {return $false}
  try {
    $v=(& $p -p 'process.versions.node' 2>$null)
    return ($LASTEXITCODE -eq 0 -and [version]([string]$v).Trim() -ge [version]'22.0.0')
  } catch {return $false}
}
foreach($commandName in @('node.exe','node')) {
  $c=Get-Command $commandName -ErrorAction SilentlyContinue
  if($c -and (ValidNode $c.Source)){$Node=$c.Source;break}
}
if(!$Node){
  foreach($p in @((Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
    (Join-Path $env:USERPROFILE 'scoop\apps\nodejs\current\node.exe'),
    (Join-Path $env:USERPROFILE 'scoop\apps\nodejs-lts\current\node.exe'),
    (Join-Path $Package '运行环境\node-v22.16.0-win-x64\node.exe'),
    (Join-Path $Package '运行环境\node-v22.16.0-win-arm64\node.exe'))){
    if(ValidNode $p){$Node=$p;break}
  }
}
if(!$Node){
  $roots=@($Package,(Split-Path -Parent $Package),
    [Environment]::GetFolderPath('Desktop'),(Join-Path $env:USERPROFILE 'Downloads'),
    (Join-Path $env:USERPROFILE 'Documents'))
  $candidates=New-Object 'System.Collections.Generic.List[string]'
  foreach($root in $roots){
    if(!(Test-Path -LiteralPath $root -PathType Container)){continue}
    $candidates.Add($root)
    foreach($d in @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue |
      Where-Object {$_.Name -match '卫戍|Stronghold|V5\.2|V4\.'})){
      $candidates.Add($d.FullName)
      foreach($d2 in @(Get-ChildItem -LiteralPath $d.FullName -Directory -ErrorAction SilentlyContinue |
        Where-Object {$_.Name -match '卫戍|Stronghold|V5\.2|V4\.'})){$candidates.Add($d2.FullName)}
    }
  }
  foreach($root in $candidates){
    foreach($relative in @('node.exe','运行环境\node.exe',
        '运行环境\node-v22.16.0-win-x64\node.exe',
        '运行环境\node-v22.16.0-win-arm64\node.exe')){
      $p=Join-Path $root $relative
      if(ValidNode $p){$Node=$p;break}
    }
    if($Node){break}
  }
}
if(!$Node){
  # Official Node.js download with SHA-256 verification; the economic-only test needs no original GitHub repository.
  $arch=if($env:PROCESSOR_ARCHITECTURE -eq 'ARM64'){'arm64'}else{'x64'}
  $release='node-v22.16.0-win-'+$arch
  $runtime=Join-Path $Package '运行环境';$archive=Join-Path $runtime ($release+'.zip')
  New-Item -ItemType Directory -Path $runtime -Force | Out-Null
  $Node=Join-Path (Join-Path $runtime $release) 'node.exe'
  Write-Host '[V5.3] Node22 was not found. Fetching official verified portable Node.'
  [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
  $baseUrl='https://nodejs.org/dist/v22.16.0/'
  $sums=(Invoke-WebRequest -Uri ($baseUrl+'SHASUMS256.txt') -UseBasicParsing -TimeoutSec 45).Content
  $entry=[regex]::Match($sums,'(?m)^([a-fA-F0-9]{64})\s+'+[regex]::Escape($release+'.zip')+'\s*$')
  if(!$entry.Success){throw 'Could not verify portable Node SHA256 from official site.'}
  if(!(Test-Path -LiteralPath $archive)){
    $part=$archive+'.part'
    try {
      Invoke-WebRequest -Uri ($baseUrl+$release+'.zip') -UseBasicParsing -TimeoutSec 180 -OutFile $part
      if((Get-FileHash -LiteralPath $part -Algorithm SHA256).Hash -ine $entry.Groups[1].Value){throw 'SHA256 mismatch'}
      Move-Item -LiteralPath $part -Destination $archive -Force
    } finally {Remove-Item -LiteralPath $part -Force -ErrorAction SilentlyContinue}
  }
  if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ine $entry.Groups[1].Value){throw 'Portable Node archive SHA256 mismatch'}
  Expand-Archive -LiteralPath $archive -DestinationPath $runtime -Force
  if(!(ValidNode $Node)){throw 'Portable Node could not start'}
}
Write-Host ('[V5.3] Node: '+$Node)
$Tests=@(Get-ChildItem -LiteralPath (Join-Path $Project 'test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
$Tests+=@(Get-ChildItem -LiteralPath (Join-Path $Project 'upstream-adapter\test') -Filter '*.test.mjs' -File | Sort-Object Name | ForEach-Object {$_.FullName})
$stdout=Join-Path $Results 'V5.3_全部单元回归.log'
$stderr=Join-Path $Results 'V5.3_回归错误.log'
$quotedTests=@($Tests | ForEach-Object {'"'+($_.Replace('"','\"'))+'"'})
$ps=Start-Process -FilePath $Node -ArgumentList ((@('--test')+$quotedTests) -join ' ') -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput $stdout -RedirectStandardError $stderr
if($ps.ExitCode -ne 0){throw ('V5.3 unit regression failed. See: '+$stdout+' / '+$stderr)}
Write-Host ('[V5.3] All unit tests passed; running '+$Seeds+' matched seeds per scenario.')
$out2=Join-Path $Results 'V5.3_模拟执行日志.log'
$err2=Join-Path $Results 'V5.3_模拟错误.log'
$runFile=Join-Path $Project 'scripts\run-v53-dynamic.mjs'
$ps2=Start-Process -FilePath $Node -ArgumentList ('"'+$runFile+'" --seeds '+$Seeds) -Wait -PassThru -NoNewWindow -WorkingDirectory $Project -RedirectStandardOutput $out2 -RedirectStandardError $err2
if($ps2.ExitCode -ne 0){throw ('V5.3 simulation failed. See '+$err2)}
$zip=Join-Path $Package 'V5.3_动态卡池测试结果_发给ChatGPT.zip'
if(Test-Path -LiteralPath $zip){Remove-Item -LiteralPath $zip -Force}
Compress-Archive -Path (Join-Path $Results '*') -DestinationPath $zip -CompressionLevel Optimal -Force
Write-Host '[V5.3] Research finished. Native Match trials: 0, native Boss battles: 0.'
Write-Host ('[V5.3] Upload this file: '+$zip)
