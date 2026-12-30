param(
  [ValidatePattern('^v[0-9]+(\.[0-9]+)*$')]
  [string]$Version = 'v1.0.1'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$root = Split-Path $project -Parent
$runtime = Join-Path $project '运行环境/v59-economy-v2-engine'
$node = Join-Path $project '运行环境/node-v22.16.0-win-x64'
$cloud = Join-Path $project '运行环境/v59-rc3-cloud-r22'
$out = Join-Path $project "运行环境/github-release-stage/$Version-full"
New-Item -ItemType Directory -Path $out -Force | Out-Null
$zipName = "weishu-protocol-$Version-windows-portable.zip"
$updateTool = Join-Path $project "运行环境/github-release-stage/$Version-update/Weishu-Update.cmd"
if (!(Test-Path -LiteralPath $updateTool)) { throw 'Build the one-click update tool before packaging the full release.' }
# The public package uses generated silence for soundtrack slots; existing installations keep their own audio.
$silence = Join-Path $out 'silence-placeholder.mp3'
$ffmpeg = (Get-Command ffmpeg -ErrorAction Stop).Source
& $ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'anullsrc=channel_layout=stereo:sample_rate=44100' -t 1 -codec:a libmp3lame $silence
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $silence)) { throw 'Could not generate silent background-audio placeholder.' }
$zipPath = Join-Path $out $zipName
if (Test-Path -LiteralPath $zipPath) { throw "Archive already exists: $zipPath" }
foreach ($required in @("$runtime/public/assets","$runtime/node_modules/ws","$node/node.exe","$runtime/server/index.js","$runtime/rc1-build.json")) {
  if (!(Test-Path -LiteralPath $required)) { throw "Required runtime file missing: $required" }
}
function Add-File($archive,[string]$file,[string]$entry) {
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file,$entry.Replace('\','/'),[IO.Compression.CompressionLevel]::Fastest) | Out-Null
}
$archive = [IO.Compression.ZipFile]::Open($zipPath,[IO.Compression.ZipArchiveMode]::Create)
try {
  $launcher = Join-Path $root '启动经济V2试玩.cmd'
  Add-File $archive $launcher '一键启动游戏.cmd'
  Add-File $archive $launcher '启动经济V2试玩.cmd'
  Add-File $archive (Join-Path $root '启动Tailscale联机服务器.cmd') '启动Tailscale联机服务器.cmd'
  Add-File $archive $updateTool '一键更新游戏.cmd'
  Add-File $archive (Join-Path $root '联机教程.md') '联机教程.md'
  Add-File $archive (Join-Path $root 'README.md') 'README.md'
  Add-File $archive (Join-Path $root '游玩指南.md') '游玩指南.md'
  Add-File $archive (Join-Path $project 'scripts/start-v59-economy-v2.mjs') 'project/scripts/start-v59-economy-v2.mjs'
  foreach ($file in @('node.exe','LICENSE','README.md')) {
    Add-File $archive (Join-Path $node $file) "project/运行环境/node-v22.16.0-win-x64/$file"
  }
  $count = 0
  foreach ($file in Get-ChildItem -LiteralPath $runtime -File -Recurse -Force) {
    $relative = [IO.Path]::GetRelativePath($runtime,$file.FullName).Replace('\','/')
    if ($relative -match '(^|/)(\.git|\.cache|\.railway|__pycache__|\.venv[^/]*)(/|$)' -or
        $relative -match '(^|/)(\.studio-key|\.env(\.[^/]+)?|auth\.json|credentials\.json|id_rsa|id_ed25519)$' -or
        $relative -match '(^|/)test/e2e/out/' -or $relative -match '\.pyc$') { continue }
    $source = if ($relative -match '^public/assets/audio/bgm/') { $silence } else { $file.FullName }
    Add-File $archive $source "project/运行环境/v59-economy-v2-engine/$relative"
    $count++
    if ($count % 5000 -eq 0) { Write-Output "Packed $count runtime files" }
  }
  foreach ($file in @('LICENSE','NOTICE.md','THIRD-PARTY-NOTICES.md')) {
    if (!(Test-Path -LiteralPath (Join-Path $runtime $file))) {
      Add-File $archive (Join-Path $cloud $file) "project/运行环境/v59-economy-v2-engine/$file"
    }
  }
  Write-Output "Packed $count runtime files"
} finally { $archive.Dispose() }

$read = [IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  foreach ($entry in $read.Entries) {
    if (!$names.Add($entry.FullName)) { throw "Duplicate ZIP entry: $($entry.FullName)" }
  }
  $prefix = 'project/运行环境/v59-economy-v2-engine/'
  foreach ($name in @('一键启动游戏.cmd','一键更新游戏.cmd','联机教程.md','启动Tailscale联机服务器.cmd','project/运行环境/node-v22.16.0-win-x64/node.exe','project/scripts/start-v59-economy-v2.mjs',($prefix+'server/index.js'),($prefix+'public/index.html'),($prefix+'node_modules/ws/package.json'),($prefix+'rc1-build.json'))) {
    if (!$names.Contains($name)) { throw "Missing ZIP entry: $name" }
  }
  $assets = @($read.Entries | Where-Object { $_.FullName.StartsWith($prefix+'public/assets/') }).Count
  $expected = @(Get-ChildItem -LiteralPath "$runtime/public/assets" -File -Recurse -Force).Count
  if ($assets -ne $expected -or $assets -eq 0) { throw "Asset count mismatch: $assets / $expected" }
  $count = $read.Entries.Count
} finally { $read.Dispose() }
$sha = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
$manifest = [pscustomobject]@{file=$zipName;bytes=(Get-Item -LiteralPath $zipPath).Length;sha256=$sha}
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $out "SHA256-$Version.json") -Encoding utf8
[pscustomobject]@{archive=$zipPath;entries=$count;assets=$assets;bytes=$manifest.bytes;sha256=$sha} | ConvertTo-Json

