import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
const project=fileURLToPath(new URL('../',import.meta.url));
const compiled=path.join(project,'运行环境/v59-economy-v2-engine');
const full=path.join(project,'运行环境/github-release-stage/v1.2.2-full');
const extracted=fs.readFileSync(path.join(full,'smoke-path.txt'),'utf8').trim();
const engine=path.join(extracted,'project/运行环境/v59-economy-v2-engine');
const node=path.join(extracted,'project/运行环境/node-v22.16.0-win-x64/node.exe');
const starter=path.join(extracted,'project/scripts/start-v59-economy-v2.mjs');
for(const f of ['一键启动游戏.cmd','一键更新游戏.cmd','启动Tailscale联机服务器.cmd','联机教程.md','游玩指南.md'])assert.ok(fs.existsSync(path.join(extracted,f)),f);
const {Client}=await import(pathToFileURL(path.join(compiled,'test/e2e/client.mjs')));
const puppeteer=createRequire(path.join(compiled,'package.json'))('puppeteer-core');
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const base='http://127.0.0.1:'+port;
const child=spawn(node,[starter],{cwd:extracted,env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},windowsHide:true});
const logs=[];child.stdout.on('data',b=>logs.push(String(b)));child.stderr.on('data',b=>logs.push(String(b)));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let c;const report={passed:false};
try{
 for(let i=0;i<150;i++){
  if(child.exitCode!==null)throw Error(logs.join(''));
  try{const response=await fetch(base+'/healthz');if(response.ok){report.health=await response.json();break;}}catch{}
  await wait(200);
 }
 assert.ok(report.health?.ok);
 c=new Client(puppeteer,base,'Fresh V1.2.2',{w:1440,h:900,prefix:'portable-full'});
 await c.open('?render=fallback&board=2d&lang=zh');await c.enter('Fresh tester');
 const ask=(t,b={})=>c.page.evaluate((type,body)=>globalThis.__SP__.net.request(type,body),t,b);
 assert.match(await c.page.title(),/蜕变/);
 await ask('room.create',{mode:'solo',difficulty:'NORMAL'});await ask('room.start');
 await c.waitFor(s=>s.phase==='INFO_CHECK','fresh briefing');
 await ask('g.infoReady');
 const draft=await c.waitFor(s=>['BAND_DRAFT','CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'draft');
 if(draft.phase==='BAND_DRAFT'){await c.click('.dband:not(.is-taken)');await c.click('.draft-detail__btns .btn--primary','确认选择');}
 const custom=await c.waitFor(s=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'preparation');
 if(custom.phase==='CUSTOM_CHECK')await ask('g.diyBring',{slots:[]});
 const prep=await c.waitFor(s=>s.phase==='PREP'&&s.round===1,'natural round one');assert.equal(prep.funds,6);
 await c.click('.shopbar__cards .scard:not(.scard--sold):not(.is-disabled)');
 await c.page.waitForSelector('.scard.is-armed');
 await c.click('.scard.is-armed');
 const bought=await c.waitFor(s=>s.funds===3&&s.hand===1,'first purchase');
 report.roundOne={before:prep.funds,after:bought.funds,hand:bought.hand};
 report.problems=c.problems;assert.deepEqual(c.problems,[]);
 await c.page.evaluate(async()=>{const {quitMatch}=await import('/js/ui/matchChrome.js');await quitMatch();});
 report.passed=true;
}catch(e){report.error=e.stack;report.problems=c?.problems;throw e;}
finally{console.log(JSON.stringify(report,null,2));fs.writeFileSync(path.join(full,'fresh-smoke.json'),JSON.stringify(report,null,2)+'\n');await c?.close();if(child.exitCode===null){await new Promise(resolve=>{const t=setTimeout(resolve,4000);child.once('exit',()=>{clearTimeout(t);resolve();});child.kill();});}}
