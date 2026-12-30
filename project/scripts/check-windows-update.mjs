import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const project=fileURLToPath(new URL('../',import.meta.url));
const engine=path.join(project,'运行环境/v59-economy-v2-engine');
const stage=path.join(project,'运行环境/github-release-stage');
const fixtures=JSON.parse(fs.readFileSync(path.join(stage,'v1.2.2-update-fixtures.json'),'utf8'));
const manifest=path.join(stage,'v1.2.2-update/latest.json');
const installer=path.join(project,'scripts/update-windows-portable.ps1');
const {Client}=await import(pathToFileURL(path.join(engine,'test/e2e/client.mjs')));
const puppeteer=createRequire(path.join(engine,'package.json'))('puppeteer-core');
const {computeVanillaContent}=await import(pathToFileURL(path.join(engine,'server/plugins/identity.js')));
const {DATA_SHIM_JS}=await import(pathToFileURL(path.join(engine,'server/http/static.js')));
const expectedContent=computeVanillaContent({simDir:path.join(engine,'server/sim'),sharedDir:path.join(engine,'shared'),dataDir:path.join(engine,'data'),shim:DATA_SHIM_JS}).cs;
const testEnv={...process.env,HOST:'127.0.0.1',SP_TEST_MODE:'0',SP_STUDIO:'off',SP_ASSET_INDEX:'0',SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V58_RESEARCH:'0',SP_WEISHU_V59_ROUTES:'research',SP_VERSION_DEFAULT:'act2autochess',SP_VERSIONS:'act2autochess',SP_COMBAT:'server'};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const ask=(c,t,b={})=>c.page.evaluate((type,body)=>globalThis.__SP__.net.request(type,body),t,b);
const cardId='chess_char_3_01_a', charId='char_103_angel';
const report={passed:false,expectedContent,cases:[]};

async function availablePort(){
  const s=net.createServer();
  await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});
  const port=s.address().port;
  await new Promise(resolve=>s.close(resolve));return port;
}
async function runServer(f,port,updated){
  const starter=updated?(f.name.startsWith('legacy')?path.join(f.root,'app/scripts/start-portable.mjs'):path.join(f.root,'project/scripts/start-v59-economy-v2.mjs')):path.join(f.engine,'server/index.js');
  const args=[starter,...(updated&&f.name.startsWith('legacy')?['--server-only']:[])];
  const child=spawn(f.node,args,{cwd:f.engine,env:{...testEnv,PORT:String(port)},windowsHide:true});
  const logs=[];child.stdout.on('data',b=>logs.push(String(b)));child.stderr.on('data',b=>logs.push(String(b)));
  const base='http://127.0.0.1:'+port;
  try{
    for(let i=0;i<100;i++){
      if(child.exitCode!==null)throw Error('server exited '+child.exitCode+'\n'+logs.join(''));
      try{const r=await fetch(base+'/healthz',{signal:AbortSignal.timeout(800)});if(r.ok){const health=await r.json();return {child,base,health,logs};}}catch{}
      await delay(200);
    }
    throw Error('server start timeout '+logs.join(''));
  }catch(e){await stop({child});throw e;}
}
async function stop(s){
  if(!s||s.child.exitCode!==null||s.child.signalCode!==null)return;
  await new Promise(resolve=>{const timer=setTimeout(resolve,5000);s.child.once('exit',()=>{clearTimeout(timer);resolve();});s.child.kill();});
}
async function apply(f, twice=false){
  const command="$ErrorActionPreference='Stop';try{$t=[IO.File]::ReadAllText($env:WEISHU_LOCAL_SCRIPT,[Text.Encoding]::UTF8);&([scriptblock]::Create($t)) -GameRoot $env:WEISHU_LOCAL_ROOT -LocalManifest $env:WEISHU_LOCAL_MANIFEST;exit 0}catch{Write-Host $_.Exception.Message;exit 1}";
  const child=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-Command',command],{env:{...process.env,WEISHU_LOCAL_SCRIPT:installer,WEISHU_LOCAL_ROOT:f.root,WEISHU_LOCAL_MANIFEST:manifest},windowsHide:true});
  let output='';child.stdout.on('data',b=>output+=String(b));child.stderr.on('data',b=>output+=String(b));
  const code=await new Promise((resolve,reject)=>{child.on('exit',resolve);child.on('error',reject);});
  if(code!==0)throw Error('update failed '+code+' '+output);
  console.log(f.name+(twice?' again':'')+' updater exit 0: '+output.trim().slice(-320));
  return output;
}
async function choose(c, existing=false){
  await c.click('.lobby-screen [data-testid="loadout-open"]');
  await c.page.waitForSelector('.lo-search input',{visible:true});
  await c.page.type('.lo-search input','能天使');
  const selector='.lo-card[data-chess="'+cardId+'"] .lo-card__pick';
  await c.page.waitForSelector(selector,{visible:true,timeout:15000});
  const pick=await c.page.$(selector);await pick.click();await pick.dispose();
  if(!existing){
    for(const selector of ['.lo-detail .lo-skill[data-skill="0"]','.lo-detail .lo-mod[data-module="none"]']){
      const handle=await c.page.waitForSelector(selector,{visible:true});
      await handle.evaluate(n=>n.scrollIntoView({block:'center'}));await handle.click();await handle.dispose();
    }
  }
  await c.page.waitForFunction(()=>document.querySelector('.lo-skill.is-on[data-skill="0"]')&&document.querySelector('.lo-mod.is-on[data-module="none"]'),{timeout:10000});
  await c.page.waitForFunction(()=>/已同步/.test(document.querySelector('.lo-sync')?.textContent||''),{timeout:15000});
  const saved=await c.page.evaluate(id=>JSON.parse(localStorage.getItem('sp.pref.loadout')).byChar[id],charId);
  assert.equal(saved.skill,0);assert.equal(saved.module,'none');
  await c.click('.lo-back');await c.page.waitForSelector('.lo',{hidden:true});
  return saved;
}
try{
  for(const f of fixtures){
    const port=await availablePort();
    const assetSentinel=path.join(f.engine,'public/assets/ui/common');
    const assetsBefore=fs.realpathSync(path.join(f.engine,'public/assets'));
    const launcher=path.join(f.root,'一键启动游戏.cmd');
    const launcherHash=sha(launcher);
    const nodeHash=sha(f.node);
    let oldServer,updatedServer,c;
    try{
      oldServer=await runServer(f,port,false);
      console.log(f.name+' old server '+oldServer.health.content.vanilla);
      c=new Client(puppeteer,oldServer.base,'Update-'+f.name,{w:1600,h:900,prefix:'v122-portable-update'});
      await c.open('?render=fallback&board=2d&lang=zh');await c.enter('Upgrade test');
      const before=await choose(c);
      await c.page.goto('about:blank');await stop(oldServer);
      await apply(f);
      const backups=fs.readdirSync(path.join(f.root,'.weishu-update-backup')).length;
      assert.ok(backups>=1);
      assert.equal(sha(launcher),launcherHash,'original launcher stays');assert.equal(sha(f.node),nodeHash,'portable runtime stays');
      assert.equal(fs.realpathSync(path.join(f.engine,'public/assets')),assetsBefore,'art directory remains unchanged');
      await apply(f,true);
      assert.equal(fs.readdirSync(path.join(f.root,'.weishu-update-backup')).length,backups,'repeat update does not create another backup');
      updatedServer=await runServer(f,port,true);
      assert.equal(updatedServer.health.content.vanilla,expectedContent,'updated runtime content equals current server');
      // Simulate Ctrl+F5 without deleting this browser profile's site storage.
      await c.page.setCacheEnabled(false);
      await c.page.goto(updatedServer.base+'/?render=fallback&board=2d&lang=zh',{waitUntil:'domcontentloaded'});
      await c.page.waitForFunction(()=>globalThis.__SP__?.store.get().connection.status==='online'&&!!document.querySelector('.lobby-screen'),{timeout:30000});
      const migrated=await c.page.evaluate(id=>JSON.parse(localStorage.getItem('sp.pref.loadout'))?.byChar?.[id],charId);
      assert.equal(migrated.skill,0);assert.equal(migrated.module,'none');
      const after=await choose(c,true);
      assert.equal(after.skillId,'skchr_angel_1');
      await ask(c,'room.create',{mode:'solo',difficulty:'NORMAL'});await ask(c,'room.start');
      await c.waitFor(s=>s.phase==='INFO_CHECK','updated match briefing');
      await c.page.waitForFunction(id=>globalThis.__SP__.store.get().match.private?.loadout?.[id]?.skill===0&&globalThis.__SP__.store.get().match.private?.loadout?.[id]?.module==='none',{timeout:15000},cardId);
      const match=await c.page.evaluate(id=>globalThis.__SP__.store.get().match.private.loadout[id],cardId);
      await c.page.evaluate(async()=>{const {quitMatch}=await import('/js/ui/matchChrome.js');await quitMatch();});
      assert.deepEqual(c.problems,[]);
      report.cases.push({layout:f.name,oldContent:oldServer.health.content.vanilla,newContent:updatedServer.health.content.vanilla,before,after,match,launcherPreserved:true,nodePreserved:true,assetDirectoryPreserved:true,backupCount:backups,repeatedUpdate:true,problems:c.problems});
      console.log(f.name+' actual old-to-new browser selection retained');
    }catch(err){
      if(c?.page){try{report.diagnostic={label:f.name,problems:c.problems,visibleText:(await c.page.evaluate(()=>document.body.innerText)).slice(0,2800),url:c.page.url()};}catch{}}
      throw err;
    }finally{await c?.close();await stop(oldServer);await stop(updatedServer);}
  }
  report.passed=true;
}catch(e){report.error=e.stack;throw e;}
finally{
  const output=path.join(stage,'v1.2.2-update/old-package-verification.json');
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}
