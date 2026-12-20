param(
  [string]$Repo = "",
  [string]$Out = "",
  [switch]$SkipInstall,
  [switch]$InspectOnly
)
$ErrorActionPreference = 'Stop'
$Pin = '55f528e9fc4872388360ee85e13eca8594856204'
$Adapter = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $Repo) { $Repo = Join-Path $Adapter 'Stronghold-Protocol' }
if (-not $Out) { $Out = Join-Path $Adapter 'results\windows-native' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw '需要 Node.js 22+。' }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw '需要 Git。' }
$nodever = [version]((node -p 'process.versions.node').Trim())
if ($nodever.Major -lt 22) { throw 'Node.js 版本必须 >=22。' }
if (-not (Test-Path (Join-Path $Repo 'server\sim\Battle.js'))) {
  if (Test-Path $Repo) { throw "目标目录存在但不是完整的 Stronghold-Protocol 仓库：$Repo" }
  Write-Host '正在从 GitHub 获取完整原生引擎（不下载游戏素材）...'
  git clone https://github.com/sganggs/Stronghold-Protocol.git $Repo
  if ($LASTEXITCODE -ne 0) { throw 'git clone 失败。请检查网络或使用 -Repo 指向已有的完整克隆。' }
  git -C $Repo checkout --detach $Pin
  if ($LASTEXITCODE -ne 0) { throw '未能检出对应上游提交。' }
}
$revision = (git -C $Repo rev-parse HEAD).Trim()
if ($revision -ne $Pin) {
  throw "检测到源码版本 $revision，所需固定版本 $Pin。不会自动修改你已有的工作仓库，请使用新目录克隆或自行检出。"
}
if (-not $SkipInstall) {
  if (-not (Test-Path (Join-Path $Repo 'node_modules'))) {
    Push-Location $Repo
    try { npm ci --ignore-scripts; if ($LASTEXITCODE -ne 0) { throw 'npm ci 失败' } }
    finally { Pop-Location }
  }
}
node (Join-Path $Adapter 'bin\patch-upstream.mjs') --repo $Repo --apply
if ($LASTEXITCODE -ne 0) { throw '源码适配检查未通过，拒绝运行。' }
node --test (Join-Path $Adapter 'test\kjerag-native.test.mjs') (Join-Path $Adapter 'test\kjerag-v40.test.mjs') (Join-Path $Adapter 'test\source-ledger.test.mjs')
if ($LASTEXITCODE -ne 0) { throw '适配器单元测试失败，拒绝运行。' }
node (Join-Path $Adapter 'bin\run-native.mjs') --repo $Repo --inspect --out $Out
if ($LASTEXITCODE -ne 0) {
  Write-Host "原生数据预检存在阻塞。请查看 $Out\上游源码与八精锐接入检查.json" -ForegroundColor Yellow
  exit 2
}
if (-not $InspectOnly) {
  node (Join-Path $Adapter 'bin\run-native.mjs') --repo $Repo --run --out $Out
  if ($LASTEXITCODE -ne 0) { throw "原生运行失败；查看 $Out 下的原因报告。" }
}
Write-Host "运行记录：$Out（仅为来源参考，正式数值验收仍需要自定义机制完整定稿）" -ForegroundColor Green
