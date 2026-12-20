import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { THORN2_Y as Y } from '../rc3/thorn2-y.mjs';

const root = path.resolve(import.meta.dirname,'..');
const engine = path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const report = path.join(root,'reports/v59-rc3-human-playtest');
const materialRun = process.argv.includes('--materials');
const reportPrefix = materialRun ? 'all-materials-live-thorn2-y' : 'thorn2-y';
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client,startRealServer } = await import(pathToFileURL(path.join(engine,'test/e2e/client.mjs')));
const puppeteer = createRequire(path.join(engine,'package.json'))('puppeteer-core');
const X = 'uniequip_002_thorn2';
const base = 'chess_char_5_15_a';
const elite = 'chess_char_5_15_b';
const server = await startRealServer({
  fast:{ timerScale:0.75, combatSpeed:1, startRound:1, autoPlace:true, chess:[elite,'chess_char_1_02_a'] },
  env:{ SP_COMBAT:'server', SP_VERSIONS:'act2autochess', SP_VERSION_DEFAULT:'act2autochess', SP_ASSET_INDEX:'0', SP_STUDIO:'off' },
});
const c = new Client(puppeteer,server.base,'Thorn2Y',{w:1440,h:900});
try {
  await c.open(`?board=${materialRun?'3d':'2d'}&lang=zh`);
  await c.enter('Thorn2Y');
  await c.click('.lobby-screen [data-testid="loadout-open"]');
  await c.click('.lo-search input');
  await c.page.keyboard.type('引星棘刺');
  await c.page.waitForFunction(() => document.querySelectorAll('.lo-card').length===1);
  await c.click('.lo-card__pick');
  await c.click('.lo-card .lo-q--skill[data-skill="2"]');
  for (const id of [Y,X,Y]) {
    await c.click('.lo-card .lo-q--mod[data-module="'+id+'"]');
    await c.page.waitForFunction(module => {
      const button=document.querySelector('.lo-card .lo-q--mod[data-module="'+module+'"]');
      return button?.getAttribute('aria-pressed')==='true' &&
        !!document.querySelector('.lo-detail .lo-mod.is-on[data-module="'+module+'"]');
    },{timeout:5000},id);
  }
  await c.page.waitForFunction(() => /已同步/.test(document.querySelector('.lo-sync')?.textContent ?? ''),{timeout:8000});
  await c.page.waitForFunction(id=>{
    const button=document.querySelector('.lo-card .lo-q--mod[data-module="'+id+'"]');
    const icon=button?.querySelector('img');
    return icon?.complete && icon.naturalWidth>0 && icon.currentSrc.includes('alc-y.png');
  },{timeout:8000},Y);
  await c.page.screenshot({path:path.join(report,reportPrefix+'-loadout.png')});
  await c.page.keyboard.press('Escape');
  await c.page.waitForFunction(() => !document.querySelector('.lo'));
  await c.page.evaluate(()=>{
    globalThis.thorn2BattleFx=[];
    globalThis.__SP__.net.on('b.ev',message=>{
      for (const row of message.ev??[]) {
        if (row[0]==='fx' && row[1].startsWith('thorn2')) globalThis.thorn2BattleFx.push(row);
      }
    });
  });
  if(materialRun) {
    await c.page.evaluate(async()=>{
      const {OfficialFx}=await import('/js/render/vfx/system.js');
      const spawn=OfficialFx.prototype.spawn;
      globalThis.thorn2MaterialHandles=[];
      OfficialFx.prototype.spawn=function(key,...args) {
        const handle=spawn.call(this,key,...args);
        if(handle&&/^thorn2_token_0[123]_buff$/.test(key)) {
          globalThis.thorn2MaterialHandles.push({key,handle,renderer:this});
        }
        return handle;
      };
    });
  }

  await c.click('.mode-card','独立模拟');
  await c.click('.diff-card','标准模拟');
  await c.click('.create-box button','开始独立模拟');
  await c.waitFor(s=>!!s.room,'solo room');
  if (!(await c.st()).phase) await c.click('.room-bar__right button','开始模拟');
  await c.waitFor(s=>s.phase==='INFO_CHECK','briefing');
  const loadout=await c.page.evaluate(id=>globalThis.__SP__.store.get().match.private.loadout[id],base);
  assert.deepEqual(loadout,{skill:2,module:Y});
  await c.click('.brief__foot .btn--primary','准备就绪');
  await c.waitFor(s=>s.phase==='BAND_DRAFT','strategy');
  await c.click('.dband',null,{nth:1});
  await c.click('.draft-detail__btns .btn--primary','确认选择');
  await c.waitFor(s=>s.phase==='PREP' && s.board>0,'deploy the fixture',45000);
  await c.page.waitForFunction(()=>!document.querySelector('.screen.draft, [data-testid="protocol-boot"]'));
  await c.click('.readybtn');
  await c.waitFor(s=>s.phase==='COMBAT','native server battle');
  await c.page.waitForFunction(()=>globalThis.thorn2BattleFx.some(row=>row[1]==='thorn2AlchemyNode' &&
    row[4].effect==='thorn2_token_03_buff'),{timeout:15000});
  const events = await c.page.evaluate(() => globalThis.thorn2BattleFx.slice(0,12));
  assert.ok(events.some(row=>row[1]==='thorn2BoundaryThrow'));
  let rendered=null;
  if(materialRun) {
    await c.page.waitForFunction(()=>globalThis.thorn2MaterialHandles.some(row=>
      row.key==='thorn2_token_03_buff'&&row.handle.effect&&row.handle.alive&&row.renderer.stats().draws>0
    ),{timeout:15000});
    rendered=await c.page.evaluate(()=>globalThis.thorn2MaterialHandles.filter(row=>row.handle.effect&&row.handle.alive)
      .map(row=>({key:row.key,...row.renderer.stats()})));
    await c.page.screenshot({path:path.join(report,reportPrefix+'-active-fx.png')});
  }
  const art = await c.page.evaluate(async()=>{
    const { FxLibrary }=await import('/js/render/vfx/library.js');
    const lib=new FxLibrary();
    const keys=['thorn2_token_01_buff','thorn2_token_02_buff','thorn2_token_03_buff'];
    return Promise.all(keys.map(async key=>{
      const def=await lib.load(key);
      const images=await Promise.all((def?.textures??[]).map(id=>lib.loadTexture(id,false)));
      return {key,textures:images.length,decoded:images.filter(img=>img?.image?.width>0).length};
    }));
  });
  assert.ok(art.every(row=>row.textures>0 && row.textures===row.decoded),JSON.stringify(art));
  await c.page.waitForFunction(()=>globalThis.thorn2BattleFx.filter(row=>row[1]==='thorn2AlchemyNode').length>=12,{timeout:15000});
  await c.page.screenshot({path:path.join(report,reportPrefix+'-combat.png')});
  const totalEvents=await c.page.evaluate(()=>globalThis.thorn2BattleFx.length);
  fs.writeFileSync(path.join(report,reportPrefix+'-browser.json'),JSON.stringify({ passed:true, loadout, events, totalEvents, art, rendered },null,2)+'\n');
  console.log(JSON.stringify({ loadout, events:events.length, art }));
} finally {
  await c.close();
  await server.stop();
}

