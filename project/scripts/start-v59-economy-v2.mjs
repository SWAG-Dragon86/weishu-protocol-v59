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
if(autoOpen && Number.isInteger(port) && port>0 && port<=65535){
  let running;
  try {
    const response=await fetch(new URL('data/config.json',url),{signal:AbortSignal.timeout(1200)});
    if(response.ok) running=await response.text();
  } catch { /* no reachable existing server */ }
  if(running!==undefined){
    if(running===configText) process.exit(await openBrowser(url)?0:1);
    console.error(`[Playtest] Port ${port} is serving a different game configuration. Close that server before launching V2.`);
    process.exit(1);
  }
}
const {runMain}=await import(pathToFileURL(path.join(engine,'server/http/boot.js')));
const {startServer}=await import(pathToFileURL(path.join(engine,'server/index.js')));
console.log('[V5.9 ECONOMY V2 RESEARCH] '+config.weishuEconomyV2.digest);
await runMain(async()=>{
  const server=await startServer({});
  if(autoOpen) await openBrowser(server.host==='0.0.0.0'?`http://127.0.0.1:${server.port}/`:server.url);
  return server;
});
