#!/usr/bin/env node
/**
 * Build weishu-protocol-v1.0-windows-portable.zip
 * Download-and-play: portable Node.js + current economy V2 runtime + 一键启动游戏.cmd
 * Does not commit the zip. Large binaries stay out of git history.
 * Version: --version=v1.0, RELEASE_VERSION, or a v* tag. Default v1.0.
 */
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const engine = path.join(root, 'project/运行环境/v59-economy-v2-engine');
const outDir = path.join(root, 'project/results/windows-portable');
const stage = path.join(outDir, 'stage');
function releaseId() {
  const flag = process.argv.find((arg) => arg.startsWith('--version='));
  const raw = (flag ? flag.slice('--version='.length) : '') || process.env.RELEASE_VERSION || (process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : '') || 'v1.0';
  const id = String(raw).trim().replace(/^V/i, 'v');
  if (!/^v[0-9]+(?:\.[0-9]+)*$/.test(id)) throw new Error('Release id must look like v1.0, got ' + raw);
  return id;
}
const version = releaseId();
const displayVersion = 'V' + version.slice(1);
const zipName = `weishu-protocol-${version}-windows-portable.zip`;
const zipPath = path.join(outDir, zipName);
const requireAssets = process.argv.includes('--require-assets') || process.env.REQUIRE_ASSETS === '1';
const assetsDir = path.join(engine, 'public/assets');

async function countFiles(dir) {
  let count = 0;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) count += await countFiles(next);
    else if (entry.isFile()) count += 1;
  }
  return count;
}

let assetFileCount = 0;
if (existsSync(assetsDir)) assetFileCount = await countFiles(assetsDir);
if (requireAssets && assetFileCount < 1) {
  throw new Error('public/assets/ is missing or empty; refusing to pack an incomplete portable zip');
}
const nodeVersion = '22.16.0';
const nodeZipName = `node-v${nodeVersion}-win-x64.zip`;
const nodeUrl = `https://nodejs.org/dist/v${nodeVersion}/${nodeZipName}`;

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed ${res.status} ${url}`);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await pipeline(res.body, createWriteStream(dest));
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`);
}

const launcher = `@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "ROOT=%~dp0"
set "NODE=%ROOT%runtime\\node\\node.exe"
set "PORT=27592"
set "HOST=127.0.0.1"
if not exist "%NODE%" (
  echo [FAILED] Portable Node.js is missing.
  pause
  exit /b 3
)
echo 卫戍协议 ${displayVersion}
echo Starting Weishu Protocol ${displayVersion}...
echo Waiting for the game server to start...
"%NODE%" "%ROOT%app\\scripts\\start-portable.mjs"
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" pause
exit /b %EXIT_CODE%
`;

const starter = `import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const engine = path.resolve(import.meta.dirname, '../runtime-engine');
Object.assign(process.env, {
  SP_TEST_MODE: '0', SP_STUDIO: 'off', SP_WEISHU_V54: '1', SP_WEISHU_V57: '1', SP_WEISHU_V58: '1',
  SP_WEISHU_V58_RESEARCH: '0', SP_WEISHU_V59_ROUTES: 'research', SP_VERSION_DEFAULT: 'act2autochess',
  SP_VERSIONS: 'act2autochess', SP_COMBAT: 'server',
});
process.env.PORT ||= '27592';
process.env.HOST ||= '127.0.0.1';
const port = Number(process.env.PORT);
function openBrowser(address) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:V2_PLAY_URL -ErrorAction Stop'],
      { windowsHide: true, env: { ...process.env, V2_PLAY_URL: address } }, (error) => {
        if (error) console.error('[Launch] Could not open the browser. Open ' + address + ' manually.');
        resolve();
      });
  });
}
const { runMain } = await import(pathToFileURL(path.join(engine, 'server/http/boot.js')));
const { startServer } = await import(pathToFileURL(path.join(engine, 'server/index.js')));
await runMain(async () => {
  let server;
  try {
    server = await startServer({ port });
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    console.log('[Launch] Port ' + port + ' is occupied. Selecting an available port.');
    server = await startServer({ port: 0 });
  }
  const url = 'http://127.0.0.1:' + server.port + '/';
  console.log('[Launch] Open ' + url);
  await openBrowser(url);
  const stop = () => { try { server.close?.(); } catch {} process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return server;
});
`;

await fs.rm(stage, { recursive: true, force: true });
await fs.mkdir(path.join(stage, 'runtime'), { recursive: true });
await fs.mkdir(path.join(stage, 'app/scripts'), { recursive: true });

const cacheZip = path.join(outDir, nodeZipName);
if (!existsSync(cacheZip)) await download(nodeUrl, cacheZip);
const nodeExtract = path.join(outDir, 'node-extract');
await fs.rm(nodeExtract, { recursive: true, force: true });
await fs.mkdir(nodeExtract, { recursive: true });
run('unzip', ['-q', cacheZip, '-d', nodeExtract]);
await fs.cp(path.join(nodeExtract, `node-v${nodeVersion}-win-x64`), path.join(stage, 'runtime/node'), { recursive: true });

const skip = new Set(['node_modules', '.cache', '.git', 'test']);
await fs.cp(engine, path.join(stage, 'app/runtime-engine'), {
  recursive: true,
  filter: (file) => !skip.has(path.basename(file)),
});
if (existsSync(path.join(engine, 'node_modules'))) {
  await fs.cp(path.join(engine, 'node_modules'), path.join(stage, 'app/runtime-engine/node_modules'), { recursive: true });
} else {
  run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], engine);
  await fs.cp(path.join(engine, 'node_modules'), path.join(stage, 'app/runtime-engine/node_modules'), { recursive: true });
}

await fs.writeFile(path.join(stage, '一键启动游戏.cmd'), launcher.replace(/\r?\n/g, '\r\n'));
await fs.writeFile(path.join(stage, 'app/scripts/start-portable.mjs'), starter);
await fs.writeFile(path.join(stage, 'README.txt'), [
  `卫戍协议 ${displayVersion} Windows 免安装包`,
  '1. 解压本压缩包。',
  '2. 双击 一键启动游戏.cmd。',
  '3. 浏览器会打开本地游戏。关闭启动窗口即停止服务。',
  '无需另行安装 Node.js。',
  '',
].join('\n'));

await fs.rm(zipPath, { force: true });
run('zip', ['-qr', zipPath, '.'], stage);

const hash = createHash('sha256').update(await fs.readFile(zipPath)).digest('hex');
const listing = spawnSync('python3', ['-c', 'import zipfile,sys; print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))', zipPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const required = ['一键启动游戏.cmd', 'runtime/node/node.exe', 'app/runtime-engine/server/index.js', 'app/runtime-engine/public/index.html', 'app/runtime-engine/CHANGELOG.md', 'app/scripts/start-portable.mjs'];
const names = listing.stdout.split(/\r?\n/).filter(Boolean);
const nameSet = new Set(names);
const missing = required.filter((name) => !nameSet.has(name));
const packedAssetFiles = names.filter((name) => name.startsWith('app/runtime-engine/public/assets/') && !name.endsWith('/')).length;
if (requireAssets && packedAssetFiles < 1) missing.push('app/runtime-engine/public/assets/');
const report = {
  zip: zipPath,
  sha256: hash,
  bytes: (await fs.stat(zipPath)).size,
  missing,
  hasNode: listing.stdout.includes('runtime/node/node.exe'),
  assetFiles: packedAssetFiles,
  requireAssets,
};
await fs.writeFile(path.join(outDir, 'pack-report.json'), JSON.stringify(report, null, 2) + '\n');
const shaManifest = {
  file: zipName,
  bytes: report.bytes,
  sha256: hash.toUpperCase(),
};
await fs.writeFile(path.join(outDir, `SHA256-${version}.json`), JSON.stringify(shaManifest, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (missing.length) process.exit(1);
