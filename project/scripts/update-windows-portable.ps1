param(
  [string]$GameRoot,
  [string]$LocalManifest
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Find-Install([string]$Dir) {
  if (-not $Dir -or !(Test-Path -LiteralPath $Dir -PathType Container)) { return $null }
  $dir = (Resolve-Path -LiteralPath $Dir).Path
  $layouts = @(
    @{ id='project'; engine='project/运行环境/v59-economy-v2-engine'; node='project/运行环境/node-v22.16.0-win-x64/node.exe'; start='project/scripts/start-v59-economy-v2.mjs' },
    @{ id='portable'; engine='app/runtime-engine'; node='runtime/node/node.exe'; start='app/scripts/start-portable.mjs' }
  )
  $found = @($layouts | Where-Object {
    (Test-Path -LiteralPath (Join-Path $dir ($_.engine + '/server/index.js'))) -and
    (Test-Path -LiteralPath (Join-Path $dir $_.node) -PathType Leaf)
  })
  if ($found.Count -gt 1) { throw '同一目录内找到两个游戏版本，请选择正确的独立游戏目录。' }
  if ($found.Count -eq 0) { return $null }
  return [pscustomobject]@{ root=$dir; id=$found[0].id; engine=Join-Path $dir $found[0].engine; node=Join-Path $dir $found[0].node; start=Join-Path $dir $found[0].start }
}

function Select-Install {
  Add-Type -AssemblyName System.Windows.Forms
  $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
  $dialog.Description = '请选择旧版卫戍协议解压目录（含启动器的目录）'
  try {
    if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { throw '已取消更新。' }
    return Find-Install $dialog.SelectedPath
  } finally { $dialog.Dispose() }
}

function Safe-Path([string]$Base,[string]$Relative) {
  if ($Relative -notmatch '^[^\\/:]+(?:/[^\\/:]+)*$' -or ($Relative.Split('/') | Where-Object { $_ -in @('.','..') })) {
    throw "不安全的更新路径：$Relative"
  }
  $prefix = [IO.Path]::GetFullPath($Base).TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar
  $target = [IO.Path]::GetFullPath((Join-Path $Base $Relative))
  if (!$target.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { throw "路径超出游戏目录：$Relative" }
  return $target
}

function File-Hash([string]$File) {
  if (!(Test-Path -LiteralPath $File -PathType Leaf)) { return $null }
  $hash=[Security.Cryptography.SHA256]::Create()
  $stream=[IO.File]::OpenRead($File)
  try { return ([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
  finally { $stream.Dispose(); $hash.Dispose() }
}

function Target-For([string]$Entry,$Install) {
  if ($Entry.StartsWith('engine/')) {
    $rel = $Entry.Substring(7)
    if ($rel -match '^(public/assets/|node_modules/|\.cache/|\.git/)' -or $rel -match '(^|/)(\.env|\.studio-key|credentials\.json|auth\.json)(/|$)') { throw "更新包包含受保护的本地文件：$Entry" }
    return Safe-Path $Install.engine $rel
  }
  if ($Entry -eq 'project/start.mjs' -and $Install.id -eq 'project') { return $Install.start }
  if ($Entry -eq 'portable/start.mjs' -and $Install.id -eq 'portable') { return $Install.start }
  if ($Entry -in @('project/start.mjs','portable/start.mjs')) { return $null }
  if ($Entry -in @('project/tailscale.cmd','portable/tailscale.cmd')) {
    if (!$Entry.StartsWith($Install.id + '/')) { return $null }
    $target = Safe-Path $Install.root '启动Tailscale联机服务器.cmd'
    # Existing customized server shortcuts keep their original port and settings.
    if (Test-Path -LiteralPath $target) { return $null }
    return $target
  }
  if ($Entry -in @('root/README.md','root/游玩指南.md','root/联机教程.md')) { return Safe-Path $Install.root $Entry.Substring(5) }
  throw "未知的更新文件类型：$Entry"
}

function Assert-Idle($Install) {
  $processes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
    $_.ExecutablePath -and [IO.Path]::GetFullPath($_.ExecutablePath).Equals([IO.Path]::GetFullPath($Install.node),[StringComparison]::OrdinalIgnoreCase)
  })
  if ($processes.Count -gt 0) { throw '此游戏目录中的 Node.js 仍在运行。请先结束对局并关闭游戏服务器，再双击更新工具。' }
}

function GitHub-Client {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $client=New-Object Net.WebClient
  $client.Encoding=[Text.Encoding]::UTF8
  $client.Headers['User-Agent']='Weishu-Portable-Updater/1'
  return $client
}

function Get-Manifest {
  $source='https://raw.githubusercontent.com/SWAG-Dragon86/weishu-protocol-v59/download/updates/latest.json'
  if ($LocalManifest) { return Get-Content -LiteralPath $LocalManifest -Raw -Encoding UTF8 | ConvertFrom-Json }
  $client=GitHub-Client
  try { return $client.DownloadString($source) | ConvertFrom-Json } finally { $client.Dispose() }
}

$install=Find-Install $GameRoot
if (!$install) { $install=Select-Install }
if (!$install) { throw '该文件夹不是受支持的 V5.9 经济V2 / V1.0及以上完整游戏目录。请选择原来解压的完整包。' }
Write-Host "游戏目录：$($install.root)"
Assert-Idle $install

$lockPath = Join-Path $install.root '.weishu-update.lock'
$lock = $null
$work = $null
$backup = $null
$applied = New-Object 'System.Collections.Generic.List[object]'
try {
  $lock = [IO.File]::Open($lockPath,'OpenOrCreate','ReadWrite','None')
  $manifest=Get-Manifest
  if ($manifest.format -ne 1 -or $manifest.version -notmatch '^v[0-9]+(\.[0-9]+)*$' -or
      $manifest.archive.file -notmatch '^weishu-v[0-9.]+-runtime-update\.zip$' -or
      $manifest.archive.sha256 -notmatch '^[a-fA-F0-9]{64}$' -or $manifest.archive.bytes -le 0 -or
      $manifest.packageLockSha256 -notmatch '^[a-fA-F0-9]{64}$' -or !$manifest.files) {
    throw 'GitHub 更新清单格式错误，未修改游戏。'
  }
  if ((File-Hash (Join-Path $install.engine 'package-lock.json')) -ne $manifest.packageLockSha256 -or
      !(Test-Path -LiteralPath (Join-Path $install.engine 'node_modules/ws/package.json')) -or
      !(Test-Path -LiteralPath (Join-Path $install.engine 'public/assets') -PathType Container)) {
    throw '当前安装缺少兼容的运行环境或完整游戏资源。请从 GitHub 下载最新版完整包，并使用原浏览器网址。'
  }
  $nodeVersion = & $install.node --version
  if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(?:2[2-9]|[3-9][0-9])\.') { throw '当前便携 Node.js 版本不兼容。请下载完整包。' }

  $plan=New-Object 'System.Collections.Generic.List[object]'
  $names=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  foreach ($record in $manifest.files) {
    if (!$names.Add([string]$record.path) -or $record.sha256 -notmatch '^[a-fA-F0-9]{64}$' -or $record.bytes -lt 0) { throw '更新清单存在无效或重复的文件记录。' }
    $target=Target-For $record.path $install
    if ($target -and (File-Hash $target) -ne $record.sha256) {
      $plan.Add([pscustomobject]@{path=$record.path;target=$target;expected=$record.sha256;bytes=$record.bytes;remove=$false})
    }
  }
  foreach ($record in @($manifest.obsolete)) {
    if (!$record -or !$record.path -or $names.Contains([string]$record.path) -or !$record.path.StartsWith('engine/')) { continue }
    $target=Target-For $record.path $install
    $digest=File-Hash $target
    if ($digest -and @($record.sha256) -contains $digest) {
      $plan.Add([pscustomobject]@{path=$record.path;target=$target;expected=$digest;bytes=0;remove=$true})
    }
  }
  if ($plan.Count -eq 0) {
    Write-Host "已经是 $($manifest.version)，无需下载更新。请继续使用原游戏网址。" -ForegroundColor Green
    return
  }

  $work=Join-Path ([IO.Path]::GetTempPath()) ('WeishuUpdate-'+[guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $work | Out-Null
  $zipPath=Join-Path $work $manifest.archive.file
  if ($LocalManifest) {
    Copy-Item -LiteralPath (Join-Path (Split-Path -Parent $LocalManifest) $manifest.archive.file) -Destination $zipPath
  } else {
    $url='https://github.com/SWAG-Dragon86/weishu-protocol-v59/releases/download/'+$manifest.version+'/'+$manifest.archive.file
    Write-Host ("正在下载 {0} 增量更新（{1:N1} MB）…" -f $manifest.version,($manifest.archive.bytes/1MB))
    $client=GitHub-Client
    try { $client.DownloadFile($url,$zipPath) } finally { $client.Dispose() }
  }
  if ((Get-Item -LiteralPath $zipPath).Length -ne $manifest.archive.bytes -or (File-Hash $zipPath) -ne $manifest.archive.sha256) {
    throw '更新包 SHA-256 校验失败，未修改游戏。请重新运行更新器。'
  }

  $stage=Join-Path $work 'stage'
  New-Item -ItemType Directory -Path $stage | Out-Null
  $zip=[IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $zipNames=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in $zip.Entries) {
      if (!$zipNames.Add($entry.FullName) -or !$names.Contains($entry.FullName)) { throw '更新包含有清单之外或重复的文件。' }
    }
    if ($zipNames.Count -ne $names.Count) { throw '更新包不完整。' }
    foreach ($item in $plan) {
      if ($item.remove) { continue }
      $entry=$zip.GetEntry($item.path)
      if (!$entry -or $entry.Length -ne $item.bytes) { throw "更新文件缺失或长度错误：$($item.path)" }
      $staged=Safe-Path $stage $item.path
      New-Item -ItemType Directory -Path (Split-Path -Parent $staged) -Force | Out-Null
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$staged)
      if ((File-Hash $staged) -ne $item.expected) { throw "文件 SHA-256 校验失败：$($item.path)" }
      $item | Add-Member -NotePropertyName staged -NotePropertyValue $staged
    }
  } finally { $zip.Dispose() }

  Assert-Idle $install
  $backup=Join-Path (Join-Path $install.root '.weishu-update-backup') ($manifest.version+'-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8))
  New-Item -ItemType Directory -Path $backup -Force | Out-Null
  Write-Host "正在应用 $($plan.Count) 项文件变化…"
  foreach ($item in $plan) {
    $relative=$item.target.Substring($install.root.TrimEnd('\','/').Length+1).Replace('\','/')
    $saved=Safe-Path $backup $relative
    $exists=Test-Path -LiteralPath $item.target -PathType Leaf
    if ($exists) {
      New-Item -ItemType Directory -Path (Split-Path -Parent $saved) -Force | Out-Null
      Copy-Item -LiteralPath $item.target -Destination $saved
    }
    $applied.Add([pscustomobject]@{target=$item.target;saved=$saved;hadFile=$exists})
    if ($item.remove) {
      Remove-Item -LiteralPath $item.target
    } else {
      New-Item -ItemType Directory -Path (Split-Path -Parent $item.target) -Force | Out-Null
      Copy-Item -LiteralPath $item.staged -Destination $item.target -Force
      if ((File-Hash $item.target) -ne $item.expected) { throw "写入后校验失败：$($item.path)" }
    }
  }
  # Verify the complete managed runtime, including every file that was already current.
  foreach ($record in $manifest.files) {
    $target=Target-For $record.path $install
    if ($target -and (File-Hash $target) -ne $record.sha256) { throw "最终校验失败：$($record.path)" }
  }
  Write-Host "已更新至 $($manifest.version)。旧文件备份：$backup" -ForegroundColor Green
  Write-Host '请使用原启动器、原浏览器和原游戏网址；原有技能与模组保存在浏览器中。'
} catch {
  for($i=$applied.Count-1;$i -ge 0;$i--) {
    $change=$applied[$i]
    try {
      if ($change.hadFile) { Copy-Item -LiteralPath $change.saved -Destination $change.target -Force }
      elseif (Test-Path -LiteralPath $change.target -PathType Leaf) { Remove-Item -LiteralPath $change.target }
    } catch { Write-Warning "恢复失败：$($change.target)，原文件备份位于 $backup" }
  }
  throw
} finally {
  if ($lock) { $lock.Dispose(); Remove-Item -LiteralPath $lockPath -ErrorAction SilentlyContinue }
  if ($work -and (Test-Path -LiteralPath $work)) {
    $resolved=(Resolve-Path -LiteralPath $work).Path
    $tempPrefix=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\','/')+'\'
    if ($resolved.StartsWith($tempPrefix,[StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue }
  }
}
