#requires -Version 5.1
# One-folder offline-first installer for V5.2.2. No manual merging or moving files.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Project = Split-Path -Parent $PSScriptRoot
$Package = Split-Path -Parent $Project
$Pin = '55f528e9fc4872388360ee85e13eca8594856204'
$Engine = Join-Path $Project 'Stronghold-Protocol'
$Runtime = Join-Path $Project '运行环境'
$ResultZip = Join-Path $Project 'V5.2.2_增量测试结果_发给ChatGPT.zip'
$PublicZip = Join-Path $Package 'V5.2.2_增量测试结果_发给ChatGPT.zip'
$PublicLog = Join-Path $Package '启动日志.txt'
New-Item -ItemType Directory -Force -Path $Runtime | Out-Null
Set-Content -LiteralPath $PublicLog -Value ('V5.2.2 start: ' + (Get-Date -Format s)) -Encoding UTF8
function Log([string]$msg) {
    Write-Host $msg
    Add-Content -LiteralPath $PublicLog -Value $msg -Encoding UTF8
}
function ValidNode([string]$candidate) {
    if (-not $candidate -or !(Test-Path -LiteralPath $candidate -PathType Leaf)) {return $false}
    try {
        $v = (& $candidate -p 'process.versions.node' 2>$null)
        if ($LASTEXITCODE -ne 0) {return $false}
        return ([version]([string]$v).Trim()) -ge [version]'22.0.0'
    } catch {return $false}
}
function SearchBases {
    $roots = New-Object 'System.Collections.Generic.List[string]'
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $bases = @($Project,$Package,(Split-Path -Parent $Package),
      [Environment]::GetFolderPath('Desktop'), (Join-Path $env:USERPROFILE 'Desktop'),
      (Join-Path $env:USERPROFILE 'Downloads'), (Join-Path $env:USERPROFILE 'Documents'),
      (Join-Path $env:USERPROFILE 'OneDrive\Desktop'))
    foreach ($base in $bases) {
        if ($base -and (Test-Path -LiteralPath $base -PathType Container)) {
            $full = [IO.Path]::GetFullPath($base)
            if ($seen.Add($full)) {$roots.Add($full)}
        }
    }
    return $roots.ToArray()
}
function ResolveNode {
    foreach ($candidate in @((Join-Path $Runtime 'node.exe'),
      (Join-Path $Runtime 'node-v22.16.0-win-x64\node.exe'),
      (Join-Path $Runtime 'node-v22.16.0-win-arm64\node.exe'))) {
        if (ValidNode $candidate) {return $candidate}
    }
    foreach ($cmdName in @('node.exe','node')) {
        $cmd = Get-Command $cmdName -ErrorAction SilentlyContinue
        if ($cmd -and (ValidNode $cmd.Source)) {return $cmd.Source}
    }
    foreach ($candidate in @(
      (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
      (Join-Path $env:APPDATA 'npm\node.exe'),
      (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'))) {
        if (ValidNode $candidate) {return $candidate}
    }
    foreach ($r in @(SearchBases)) {
        $candidates = @((Join-Path $r '运行环境\node.exe'),
          (Join-Path $r '运行环境\node-v22.16.0-win-x64\node.exe'),
          (Join-Path $r 'node-v22.16.0-win-x64\node.exe'))
        foreach ($candidate in $candidates) {if (ValidNode $candidate) {return $candidate}}
        foreach($d in @(Get-ChildItem -LiteralPath $r -Directory -ErrorAction SilentlyContinue |
            Where-Object {$_.Name -match '卫戍|Weishu|V4\.|V5\.|Stronghold'})) {
            foreach($candidate in @((Join-Path $d.FullName '运行环境\node-v22.16.0-win-x64\node.exe'),
                (Join-Path $d.FullName '运行环境\node.exe'))) {
                if (ValidNode $candidate) {return $candidate}
            }
        }
    }
    # Search two levels into prior V4.x/V5.x project folders, including redirected desktops.
    foreach ($r in @(SearchBases)) {
        foreach ($d1 in @(Get-ChildItem -LiteralPath $r -Directory -ErrorAction SilentlyContinue |
          Where-Object {$_.Name -match '卫戍|Weishu|V4\.|V5\.|Stronghold'})) {
            foreach ($d2 in @($d1) + @(Get-ChildItem -LiteralPath $d1.FullName -Directory -ErrorAction SilentlyContinue |
              Where-Object {$_.Name -match '卫戍|Weishu|V4\.|V5\.|Stronghold'})) {
                foreach ($candidate in @((Join-Path $d2.FullName '运行环境\node.exe'),
                  (Join-Path $d2.FullName 'project\运行环境\node.exe'),
                  (Join-Path $d2.FullName 'project\运行环境\node-v22.16.0-win-x64\node.exe'),
                  (Join-Path $d2.FullName '运行环境\node-v22.16.0-win-x64\node.exe'),
                  (Join-Path $d2.FullName '运行环境\node-v22.16.0-win-arm64\node.exe'))) {
                    if (ValidNode $candidate) {return $candidate}
                }
            }
        }
    }
    return $null
}
function DownloadNode {
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {'arm64'} else {'x64'}
    $release = 'node-v22.16.0-win-' + $arch
    $base = 'https://nodejs.org/dist/v22.16.0/'
    $archive = Join-Path $Runtime ($release + '.zip')
    $sums = (Invoke-WebRequest -Uri ($base+'SHASUMS256.txt') -UseBasicParsing -TimeoutSec 60).Content
    $pattern = '(?m)^([0-9a-fA-F]{64})\s+' + [regex]::Escape($release+'.zip') + '\s*$'
    $entry = [regex]::Match($sums,$pattern)
    if (!$entry.Success) {throw 'Node.js官方SHA256不存在，已停止自动安装'}
    if (!(Test-Path -LiteralPath $archive)) {
        Invoke-WebRequest -Uri ($base+$release+'.zip') -UseBasicParsing -TimeoutSec 240 -OutFile $archive
    }
    $actual = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
    if ($actual -ine $entry.Groups[1].Value) {throw 'Node.js压缩包SHA256不匹配，拒绝使用'}
    Expand-Archive -LiteralPath $archive -DestinationPath $Runtime -Force
    $node = Join-Path (Join-Path $Runtime $release) 'node.exe'
    if (!(ValidNode $node)) {throw 'Node.js解压后无法执行'}
    return $node
}
function GetCommit([string]$repo) {
    $marker = Join-Path $repo '.yoshu-source-revision'
    # Verify a checkout through Git when present; otherwise use the pinned-source marker.
    if (Test-Path -LiteralPath (Join-Path $repo '.git')) {
        $git = Get-Command git.exe -ErrorAction SilentlyContinue
        if ($git) {
            try {
                $sha = (& $git.Source -C $repo rev-parse HEAD 2>$null)
                if ($LASTEXITCODE -eq 0) {return ([string]$sha).Trim()}
            } catch {}
        }
    }
    if (Test-Path -LiteralPath $marker) {return (Get-Content -LiteralPath $marker -Raw -Encoding UTF8).Trim()}
    return $null
}
function IsPinnedSource([string]$repo) {
    if (!(Test-Path -LiteralPath (Join-Path $repo 'server\sim\Battle.js') -PathType Leaf)) {return $false}
    return (GetCommit $repo) -eq $Pin
}
function FindPriorEngine {
    $roots = @(SearchBases)
    foreach ($base in $roots) {
        $queue = New-Object 'System.Collections.Generic.Queue[object]'
        $queue.Enqueue(@($base,0))
        $visited=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
        while ($queue.Count -gt 0) {
            $item = $queue.Dequeue()
            $dir = [string]$item[0]; $depth = [int]$item[1]
            if (!$visited.Add($dir)) {continue}
            if ($dir -ne $Engine -and (IsPinnedSource $dir)) {return $dir}
            $direct = Join-Path $dir 'Stronghold-Protocol'
            if ($direct -ne $Engine -and (IsPinnedSource $direct)) {return $direct}
            # The previous one-folder release stores its engine inside project/Stronghold-Protocol.
            # Inspect that known path without traversing large project/results/node_modules trees.
            $oldOneFolder = Join-Path $dir 'project\Stronghold-Protocol'
            if ($oldOneFolder -ne $Engine -and (IsPinnedSource $oldOneFolder)) {return $oldOneFolder}
            if ($depth -ge 3) {continue}
            foreach ($entry in @(Get-ChildItem -LiteralPath $dir -Directory -ErrorAction SilentlyContinue |
              Where-Object {$_.Name -match '卫戍|Weishu|V4\.|V5\.|Stronghold|一键|整合' -and
                $_.Name -notin @('node_modules','运行环境','project','results','history','evidence')})) {
                $queue.Enqueue(@($entry.FullName,($depth+1)))
            }
        }
    }
    return $null
}
function CopyExistingEngine([string]$source) {
    Log ('[1/4] 已发现原生引擎，自动复制到本工程：' + $source)
    if (Test-Path -LiteralPath $Engine) {throw '项目内引擎目录已存在但版本不符，请检查启动日志，程序不会覆盖它'}
    New-Item -ItemType Directory -Path $Engine -Force | Out-Null
    # Preserve an installed node_modules; exclude only Git history to reduce duplication.
    $null = & robocopy.exe $source $Engine /E /R:1 /W:1 /XD '.git' /NFL /NDL /NJH /NJS /NP
    $copyCode = $LASTEXITCODE
    if ($copyCode -ge 8) {throw ('复制上游引擎失败，robocopy错误码=' + $copyCode)}
    Set-Content -LiteralPath (Join-Path $Engine '.yoshu-source-revision') -Value $Pin -Encoding Ascii
    if (!(IsPinnedSource $Engine)) {throw '复制后固定提交核验失败'}
}
function DownloadEngine {
    Log '[1/4] 旧工程中没有找到完整引擎，首次运行自动下载固定提交源码。'
    if (Test-Path -LiteralPath $Engine) {throw '项目内有不完整的Stronghold-Protocol目录，拒绝覆盖'}
    $url = 'https://codeload.github.com/sganggs/Stronghold-Protocol/zip/' + $Pin
    $work = Join-Path $Runtime '引擎安装临时文件'
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    $archive = Join-Path $work 'fixed-engine.zip'
    Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 300 -OutFile $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $work -Force
    $found = @(Get-ChildItem -LiteralPath $work -Directory | Where-Object {
      $_.Name -like ('Stronghold-Protocol-'+$Pin+'*') -and
      (Test-Path -LiteralPath (Join-Path $_.FullName 'server\sim\Battle.js') -PathType Leaf)})
    if ($found.Count -ne 1) {throw '下载源码目录异常，未发现固定版本Battle.js'}
    Move-Item -LiteralPath $found[0].FullName -Destination $Engine
    Set-Content -LiteralPath (Join-Path $Engine '.yoshu-source-revision') -Value $Pin -Encoding Ascii
    Remove-Item -LiteralPath $work -Recurse -Force
    if (!(IsPinnedSource $Engine)) {throw '下载后固定版本身份校验失败'}
}
function EnsurePackages([string]$node) {
    $modules = Join-Path $Engine 'node_modules'
    if ((Test-Path -LiteralPath (Join-Path $modules 'ses\package.json') -PathType Leaf) -and
        (Test-Path -LiteralPath (Join-Path $modules 'ws\package.json') -PathType Leaf)) {
        Log '[2/4] 已检测到引擎依赖，跳过重复安装。'
        return
    }
    Log '[2/4] 安装引擎依赖（首次运行可能需要联网）。'
    $npm = $null
    foreach ($candidate in @((Join-Path (Split-Path -Parent $node) 'npm.cmd'),
                            (Join-Path $Runtime 'node-v22.16.0-win-x64\npm.cmd'),
                            (Join-Path $Runtime 'node-v22.16.0-win-arm64\npm.cmd'))) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {$npm=$candidate;break}
    }
    if (!$npm) {$cmd = Get-Command npm.cmd -ErrorAction SilentlyContinue; if($cmd){$npm=$cmd.Source}}
    if (!$npm) {throw '未发现npm.cmd，无法自动安装依赖，请确保可使用Node.js官方完整压缩包'}
    Push-Location -LiteralPath $Engine
    try {
        & $npm ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) {throw ('npm ci安装失败: '+$LASTEXITCODE)}
    } finally {Pop-Location}
    if (!(Test-Path -LiteralPath (Join-Path $modules 'ses\package.json'))) {throw 'npm执行后缺少ses依赖'}
}
function EnsurePatch([string]$node) {
    Log '[3/4] 校验原生战斗引擎及虚拟冻结补丁。'
    $patch = Join-Path $Project 'upstream-adapter\bin\patch-upstream.mjs'
    & $node $patch --repo $Engine --apply
    if ($LASTEXITCODE -ne 0) {throw ('原生补丁校验或应用失败: '+$LASTEXITCODE)}
    foreach ($p in @(
      @('server\sim\units.js','YOSHU_V40_VIRTUAL_FREEZE'),
      @('server\sim\attack\effects.js','custom:kjerag:eternal'),
      @('server\sim\attack\hit.js','YOSHU_V40_ETERNAL_CAP'))) {
        if (!(Select-String -LiteralPath (Join-Path $Engine $p[0]) -Pattern $p[1] -SimpleMatch -Quiet)) {
            throw ('补丁检查失败：'+$p[0])
        }
    }
}
$globalCode=1
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Log '卫戍协议 V5.2.2 单文件夹版启动；无需移动、复制或合并任何文件。'
    $node = ResolveNode
    if (!$node) {
        Log '[0/4] 没有找到Node.js 22+，正在自动下载官方便携版。'
        $node = DownloadNode
    }
    Log ('[0/4] Node.js '+(& $node -p 'process.versions.node'))
    if (!(IsPinnedSource $Engine)) {
        if (Test-Path -LiteralPath $Engine) {throw '项目内Stronghold-Protocol存在但不是固定版本；已阻止覆盖以保护现有数据'}
        $existing = FindPriorEngine
        if ($existing) {CopyExistingEngine $existing} else {DownloadEngine}
    } else {Log '[1/4] 已有项目内部固定引擎，直接复用。'}
    EnsurePackages $node
    # Persist the Windows Node executable inside this same project folder for later runs.
    $keptNode = Join-Path $Runtime 'node.exe'
    if ($node -ne $keptNode -and !(Test-Path -LiteralPath $keptNode -PathType Leaf)) {
        Copy-Item -LiteralPath $node -Destination $keptNode -Force
        if (!(ValidNode $keptNode)) {Remove-Item -LiteralPath $keptNode -Force; throw '将Node复制到本工程时校验失败'}
        Log '[2/4] 已将可执行Node.js保存在项目文件夹内。'
    }
    EnsurePatch $node
    Log '[4/4] 启动V5.2.2的28场原生增量测试，旧版本记录保持不变。'
    $runner = Join-Path $Project 'scripts\Start-V5.2.2-Windows.ps1'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $runner -Mode All -RepoPath $Engine
    $globalCode = $LASTEXITCODE
    if ($null -eq $globalCode) {$globalCode=2}
    if (Test-Path -LiteralPath $ResultZip -PathType Leaf) {
        Copy-Item -LiteralPath $ResultZip -Destination $PublicZip -Force
        Log ('[OUTPUT] 结果压缩包放在开始测试.cmd旁边：'+$PublicZip)
    }
    if ($globalCode -eq 0) {Log '[DONE] 本轮脚本以成功状态结束，请上传结果ZIP。'}
    else {Log ('[INCOMPLETE] 返回码 '+$globalCode+'，请上传结果ZIP和启动日志以继续排错。')}
} catch {
    if ($globalCode -eq 0) {$globalCode=2}
    Log ('[BLOCKED] '+$_.Exception.Message)
    Log '所有已存在的正式数据保持不变。可将本目录的启动日志.txt发来排错，无需手动移动文件。'
} finally {
    Log ('结束时间：'+(Get-Date -Format s))
}
exit $globalCode
