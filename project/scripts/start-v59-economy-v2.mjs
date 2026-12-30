import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const engine = path.resolve(import.meta.dirname,'../运行环境/v59-economy-v2-engine');
const configText = fs.readFileSync(path.join(engine,'data/config.json'),'utf8');
const config = JSON.parse(configText);
if (!config.weishuEconomyV2 || config.weishuEconomyV2.cap !== 15 || config.weishuEconomyV2.freeRefreshes !== 5) throw new Error('Incorrect V2 playtest data');
Object.assign(process.env,{SP_TEST_MODE:'0',SP_STUDIO:'off',SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V58_RESEARCH:'0',SP_WEISHU_V59_ROUTES:'research',SP_VERSION_DEFAULT:'act2autochess',SP_VERSIONS:'act2autochess',SP_COMBAT:'server'});
process.env.PORT ||= '27592';
process.env.HOST ||= '0.0.0.0';
const autoOpen = process.platform==='win32' && process.argv.includes('--open-browser');
const port = Number(process.env.PORT);
const url = `http://127.0.0.1:${port}/`;
function openBrowser(address) {
  return new Promise(resolve=>{
    execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command','Start-Process -FilePath $env:V2_PLAY_URL -ErrorAction Stop'],
      {windowsHide:true,env:{...process.env,V2_PLAY_URL:address}},error=>{
        if(error) console.error(`[Playtest] Could not open the browser. Open ${address} manually.`);
        resolve(!error);
      });
  });
}
if (autoOpen && Number.isInteger(port) && port > 0 && port <= 65535) {
  let running;
  try {
    const response = await fetch(new URL('healthz', url), { signal: AbortSignal.timeout(1200) });
    if (response.ok) running = await response.json();
  } catch { /* no reachable game server on the preferred port */ }
  if (running?.ok && running.content?.vanilla) {
    const { computeVanillaContent } = await import(pathToFileURL(path.join(engine, 'server/plugins/identity.js')));
    const { DATA_SHIM_JS } = await import(pathToFileURL(path.join(engine, 'server/http/static.js')));
    const local = computeVanillaContent({
      simDir: path.join(engine, 'server/sim'),
      sharedDir: path.join(engine, 'shared'),
      dataDir: path.join(engine, 'data'),
      shim: DATA_SHIM_JS,
    });
    // The server content hash is captured at boot, unlike a static JSON file read from disk.
    if (running.content.vanilla === local.cs) process.exit(await openBrowser(url) ? 0 : 1);
    console.log('[Playtest] Existing server uses a different content snapshot; starting a new instance.');
  }
}
const {runMain}=await import(pathToFileURL(path.join(engine,'server/http/boot.js')));
const {startServer}=await import(pathToFileURL(path.join(engine,'server/index.js')));
console.log('[WEISHU V1.2.1 METAMORPHOSIS / ECONOMY V2] '+config.weishuEconomyV2.digest);
await runMain(async()=>{
  let server;
  try {
    server = await startServer({});
  } catch (error) {
    if (!autoOpen || error.code !== 'EADDRINUSE') throw error;
    console.log('[Playtest] Preferred port ' + port + ' is occupied. Selecting an available port.');
    server = await startServer({ port: 0 });
  }
  if(autoOpen) await openBrowser(server.host==='0.0.0.0'?`http://127.0.0.1:${server.port}/`:server.url);
  return server;
});
