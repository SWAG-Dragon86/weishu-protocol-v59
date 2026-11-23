#requires -Version 5.1
[CmdletBinding()]
param([ValidateSet('Custom','Original')][string]$Mode='Custom')
$ErrorActionPreference = 'Stop'
$Project = Split-Path -Parent $PSScriptRoot
$Engine = Join-Path $Project 'Stronghold-Protocol'

function IsNode([string]$Path) {
  if (-not $Path -or -not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
  try {
    $version = & $Path -p 'process.versions.node' 2>$null
    return ($LASTEXITCODE -eq 0 -and [version]([string]$version).Trim() -ge [version]'22.0.0')
  } catch { return $false }
}

try {
  if (-not (Test-Path -LiteralPath (Join-Path $Engine 'server\index.js') -PathType Leaf)) {
    throw 'Private native engine is not installed. Please run the main test launcher first.'
  }
  $Node = $null
  $Hint = Join-Path $Project '运行环境\node-location.txt'
  if (Test-Path -LiteralPath $Hint -PathType Leaf) {
    $Candidate = (Get-Content -LiteralPath $Hint -Raw -Encoding UTF8).Trim().Trim([char]0xFEFF)
    if (IsNode $Candidate) { $Node = $Candidate }
  }
  if (-not $Node) {
    $found = Get-Command 'node.exe' -ErrorAction SilentlyContinue
    if ($found -and (IsNode $found.Source)) { $Node = $found.Source }
  }
  if (-not $Node) {
    foreach ($arch in @('x64', 'arm64')) {
      $candidate = Join-Path $Project ('运行环境\node-v22.16.0-win-' + $arch + '\node.exe')
      if (IsNode $candidate) { $Node = $candidate; break }
    }
  }
  if (-not $Node) { throw 'Node.js 22+ was not found. Please run the main test launcher first.' }
  $env:SP_WEISHU_V54 = if ($Mode -eq 'Custom') { '1' } else { '0' }
  $env:SP_WEISHU_V57 = if ($Mode -eq 'Custom') { '1' } else { '0' }
  $env:SP_WEISHU_V58 = if ($Mode -eq 'Custom') { '1' } else { '0' }
  $env:SP_WEISHU_V58_RESEARCH = '0'
  Write-Host ('[V5.4.2] Starting ' + $Mode + ' engine with Node ' + $Node)
  Push-Location -LiteralPath $Engine
  try {
    $vendorFiles = @('ses.umd.js','acorn.mjs','pixi.min.js','pixi-spine.js','preact.module.js','hooks.module.js','htm.module.js')
    $missingVendor = @($vendorFiles | Where-Object { -not (Test-Path -LiteralPath (Join-Path 'public\vendor' $_) -PathType Leaf) })
    if ($missingVendor.Count -gt 0) {
      $vendorScript = Join-Path $Engine 'tools\vendor.mjs'
      if (-not (Test-Path -LiteralPath $vendorScript -PathType Leaf)) { throw ('Missing upstream vendor script: ' + $vendorScript) }
      & $Node $vendorScript
      if ($LASTEXITCODE -ne 0) { throw ('Browser dependency preparation failed: ' + $vendorScript + '. Check the pinned engine dependencies.') }
      foreach ($file in $missingVendor) {
        if (-not (Test-Path -LiteralPath (Join-Path 'public\vendor' $file) -PathType Leaf)) { throw ('Browser dependency was not generated: public\vendor\' + $file) }
      }
    }
    if ($Mode -eq 'Custom' -and $env:SP_WEISHU_V59_CARDS -eq 'research') {
      & $Node (Join-Path $PSScriptRoot 'start-v59-research-cards.mjs')
    } else {
      & $Node 'server\index.js'
    }
    $code = $LASTEXITCODE
  } finally { Pop-Location }
  if ($code -ne 0) { throw ('Native server exited with code ' + $code) }
  exit 0
} catch {
  Write-Host ('[FAILED] ' + $_.Exception.Message) -ForegroundColor Red
  Write-Host $_.InvocationInfo.PositionMessage
  exit 1
}
