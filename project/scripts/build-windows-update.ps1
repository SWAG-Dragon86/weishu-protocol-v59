param(
  [ValidatePattern('^v[0-9]+(\.[0-9]+)*$')]
  [string]$Version='v1.2.2',
  [switch]$ToolOnly
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$project=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$root=Split-Path $project -Parent
$engine=Join-Path $project '运行环境/v59-economy-v2-engine'
$out=Join-Path $project "运行环境/github-release-stage/$Version-update"
New-Item -ItemType Directory -Path $out -Force | Out-Null
$archiveName="weishu-$Version-runtime-update.zip"
$zipPath=Join-Path $out $archiveName


$files=New-Object 'System.Collections.Generic.List[object]'
$managed=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
function Is-Managed([string]$Relative) {
  if ($Relative -match '^(public/assets/|node_modules/|test/|\.cache/|\.git/)') { return $false }
  if ($Relative -match '(^|/)(\.git|\.cache|\.railway|__pycache__|\.venv[^/]*|\.env(\.[^/]+)?|\.studio-key|credentials\.json|auth\.json)(/|$)') { return $false }
  if ($Relative -match '^(data|server|shared|public|packs|plugins|schemas|tools)/') { return $true }
  return $Relative -in @('.yoshu-source-revision','CHANGELOG.md','package.json','package-lock.json','rc1-build.json')
}
function Add-Payload([string]$File,[string]$Entry) {
  if (!$managed.Add($Entry)) { throw "Duplicate update entry $Entry" }
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$File,$Entry,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
  $files.Add([pscustomobject]@{path=$Entry;bytes=(Get-Item -LiteralPath $File).Length;sha256=(Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant()})
}

# Generate the single-file updater. Its embedded PowerShell is read as UTF-8,
# so it also works in Windows PowerShell 5.1 without a separate script.
$body=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'update-windows-portable.ps1') -Raw -Encoding UTF8
$bootstrap=@'
@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "WEISHU_UPDATE_FILE=%~f0"
set "WEISHU_UPDATE_ROOT=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $t=[IO.File]::ReadAllText($env:WEISHU_UPDATE_FILE,[Text.Encoding]::UTF8); $m=[regex]::Match($t,'(?m)^# WEISHU_UPDATE_PAYLOAD\r?$'); if (!$m.Success) { throw 'Updater body missing' }; & ([scriptblock]::Create($t.Substring($m.Index+$m.Length))) -GameRoot $env:WEISHU_UPDATE_ROOT; exit 0 } catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" echo Update failed. Your existing installation and backups are retained.
pause
exit /b %RESULT%
# WEISHU_UPDATE_PAYLOAD
'@
$updaterPath=Join-Path $out 'Weishu-Update.cmd'
[IO.File]::WriteAllText($updaterPath,($bootstrap+[Environment]::NewLine+$body),[Text.UTF8Encoding]::new($false))
if ($ToolOnly) { Write-Output "Updater generated: $updaterPath"; return }
if (Test-Path -LiteralPath $zipPath) { throw "Update archive already exists: $zipPath" }

$projectStarter=Join-Path $project 'scripts/start-v59-economy-v2.mjs'
$legacyStarter=Join-Path $out 'start-legacy.mjs'
$starterText=Get-Content -LiteralPath $projectStarter -Raw -Encoding UTF8
$legacy=$starterText.Replace('../运行环境/v59-economy-v2-engine','../runtime-engine').Replace("process.argv.includes('--open-browser')","!process.argv.includes('--server-only')")
[IO.File]::WriteAllText($legacyStarter,$legacy,[Text.UTF8Encoding]::new($false))
$legacyServer=Join-Path $out 'start-legacy-server.cmd'
$legacyServerText=@'
@echo off
setlocal
chcp 65001 >nul
set "NODE=%~dp0runtime\node\node.exe"
set "TAILSCALE=%ProgramFiles%\Tailscale\tailscale.exe"
if not exist "%TAILSCALE%" (
  echo Please install and sign in to Tailscale first.
  pause
  exit /b 1
)
"%TAILSCALE%" ip -4
if not defined HOST set "HOST=0.0.0.0"
if not defined PORT set "PORT=27592"
echo Server port: %PORT%
"%NODE%" "%~dp0app\scripts\start-portable.mjs" --server-only
pause
'@
[IO.File]::WriteAllText($legacyServer,$legacyServerText,[Text.UTF8Encoding]::new($false))

$zip=[IO.Compression.ZipFile]::Open($zipPath,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($dir in @('data','server','shared','packs','plugins','schemas','tools')) {
    $base=Join-Path $engine $dir
    if (!(Test-Path -LiteralPath $base)) { continue }
    foreach ($f in Get-ChildItem -LiteralPath $base -File -Recurse -Force) {
      $rel=[IO.Path]::GetRelativePath($engine,$f.FullName).Replace('\','/')
      if (Is-Managed $rel) { Add-Payload $f.FullName ("engine/"+$rel) }
    }
  }
  foreach ($entry in Get-ChildItem -LiteralPath (Join-Path $engine 'public') -Force) {
    if ($entry.Name -eq 'assets') { continue }
    $contents=if ($entry.PSIsContainer) { @(Get-ChildItem -LiteralPath $entry.FullName -File -Recurse -Force) } else { @($entry) }
    foreach ($f in $contents) {
      $rel=[IO.Path]::GetRelativePath($engine,$f.FullName).Replace('\','/')
      if (Is-Managed $rel) { Add-Payload $f.FullName ("engine/"+$rel) }
    }
  }
  foreach ($name in @('.yoshu-source-revision','CHANGELOG.md','package.json','package-lock.json','rc1-build.json')) {
    Add-Payload (Join-Path $engine $name) ("engine/"+$name)
  }
  Add-Payload $projectStarter 'project/start.mjs'
  Add-Payload $legacyStarter 'portable/start.mjs'
  Add-Payload (Join-Path $root '启动Tailscale联机服务器.cmd') 'project/tailscale.cmd'
  Add-Payload $legacyServer 'portable/tailscale.cmd'
  foreach ($name in @('README.md','游玩指南.md','联机教程.md')) { Add-Payload (Join-Path $root $name) ("root/"+$name) }
} finally { $zip.Dispose() }

# Only remove obsolete managed paths whose SHA-256 matches a known original
# portable release. User-created files and both public assets and dependencies stay.
$obsolete=[ordered]@{}
$hasher=[Security.Cryptography.SHA256]::Create()
try {
  $baseArchives=Get-ChildItem -LiteralPath (Join-Path $project '运行环境/github-release-stage') -Filter '*.zip' -File -Recurse | Where-Object {
    $_.Name -match '(Weishu-V5.9-Economy-V2-Windows\.zip|weishu-protocol-v[0-9.]+-windows-portable\.zip)$' -and $_.DirectoryName -notlike '*v1.0-smoke*' -and $_.Name -ne "weishu-protocol-$Version-windows-portable.zip"
  }
  foreach ($base in $baseArchives) {
    $old=[IO.Compression.ZipFile]::OpenRead($base.FullName)
    try {
      $index=$old.Entries | Where-Object {$_.FullName -match '/server/index\.js$'} | Select-Object -First 1
      if (!$index) { continue }
      $prefix=$index.FullName.Substring(0,$index.FullName.Length-'server/index.js'.Length)
      foreach ($entry in $old.Entries) {
        if (!$entry.FullName.StartsWith($prefix) -or $entry.FullName.EndsWith('/')) { continue }
        $rel=$entry.FullName.Substring($prefix.Length)
        $key='engine/'+$rel
        if (!(Is-Managed $rel) -or $managed.Contains($key)) { continue }
        $stream=$entry.Open()
        try { $hash=[Convert]::ToHexString($hasher.ComputeHash($stream)).ToLowerInvariant() } finally { $stream.Dispose() }
        if (!$obsolete.Contains($key)) { $obsolete[$key]=New-Object 'System.Collections.Generic.HashSet[string]' }
        [void]$obsolete[$key].Add($hash)
      }
    } finally { $old.Dispose() }
  }
} finally { $hasher.Dispose() }
$removed=@(foreach ($key in $obsolete.Keys) { [pscustomobject]@{path=$key;sha256=@($obsolete[$key])} })
$archive=[pscustomobject]@{file=$archiveName;bytes=(Get-Item -LiteralPath $zipPath).Length;sha256=(Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()}
$manifest=[pscustomobject]@{
  format=1;version=$Version;packageLockSha256=(Get-FileHash -LiteralPath (Join-Path $engine 'package-lock.json') -Algorithm SHA256).Hash.ToLowerInvariant()
  archive=$archive;files=$files;obsolete=$removed
}
$manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $out 'latest.json') -Encoding utf8NoBOM
[pscustomobject]@{version=$Version;archive=$archive;files=$files.Count;obsolete=$removed.Count;updater=$updaterPath}|ConvertTo-Json -Depth 4
