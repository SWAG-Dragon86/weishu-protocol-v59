import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { engine, prepareRc1, rc3HumanPlaytest } from './prepare-v59-rc1.mjs';
import { HUMAN_PLAYTEST_REVISION } from '../rc3/human-playtest.mjs';

const autoOpen = rc3HumanPlaytest && process.platform === 'win32' && process.argv.includes('--open-browser');

function openBrowser(url) {
  return new Promise(resolve => {
    execFile('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:WEISHU_PLAY_URL -ErrorAction Stop',
    ], {windowsHide:true, env:{...process.env, WEISHU_PLAY_URL:url}}, error => {
      if (error) {
        console.error(`[Playtest] Could not open the browser. Open ${url} manually.`);
      }
      resolve(!error);
    });
  });
}

async function existingPlaytest(url) {
  try {
    const response = await fetch(new URL('data/config.json', url), {signal:AbortSignal.timeout(1200)});
    return response.ok ? (await response.json()).weishuHumanPlaytest : null;
  } catch {
    return null;
  }
}

if (autoOpen) {
  const port = Number(process.env.PORT ?? 27591);
  if (Number.isInteger(port) && port > 0 && port <= 65535) {
    const url = `http://127.0.0.1:${port}/`;
    const running = await existingPlaytest(url);
    if (running?.economyDigest) {
      if (running.feedbackRevision === HUMAN_PLAYTEST_REVISION) process.exit(await openBrowser(url) ? 0 : 1);
      console.error('[Playtest] 请先关闭旧版真人试玩的启动窗口，再打开桌面快捷方式。');
      process.exit(1);
    }
  }
}

const build=prepareRc1();
process.env.SP_WEISHU_V54='1';
process.env.SP_WEISHU_V57='1';
process.env.SP_WEISHU_V58='1';
process.env.SP_WEISHU_V58_RESEARCH='0';
process.env.SP_WEISHU_V59_ROUTES='research';
process.env.SP_VERSION_DEFAULT='act2autochess';
process.env.SP_VERSIONS='act2autochess';
process.env.SP_COMBAT='server';
const { runMain }=await import(pathToFileURL(path.join(engine,'server/http/boot.js')));
const { startServer,roomCodeFromArgv }=await import(pathToFileURL(path.join(engine,'server/index.js')));
console.log(build.humanPlaytest?'[V5.9 RC3 HUMAN PLAYTEST] '+build.candidateDigest+' / economy '+build.economyDigest:
  build.internalPlaytest?'[V5.9 RC3 INTERNAL PLAYTEST / TEMPORARY ART] '+build.candidateDigest:
  build.scope==='RC3_RESEARCH_ONLY'?'[V5.9 RC3 research] '+build.candidateDigest:
  build.traitDigest?'[V5.9 Trait V1.2 research] '+build.traitDigest:
  build.candidateDigest?'[V5.9 RC2 research] '+build.candidateDigest:'[V5.9 RC1] '+build.rcDigest);
await runMain(async () => {
  const server = await startServer({roomCode:roomCodeFromArgv()});
  if (autoOpen) await openBrowser(server.host === '0.0.0.0' ? `http://127.0.0.1:${server.port}/` : server.url);
  return server;
});
