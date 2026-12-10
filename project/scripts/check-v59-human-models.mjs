import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const out = path.join(root,'reports/v59-rc3-human-playtest/model-shots');
fs.mkdirSync(out,{recursive:true});
process.env.CHROME_PATH ||= [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(file=>fs.existsSync(file));
assert.ok(process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH), 'Set CHROME_PATH to an installed browser');
const {Client,startRealServer} = await import(pathToFileURL(path.join(engine,'test/e2e/client.mjs')));
const puppeteer = createRequire(path.join(engine,'package.json'))('puppeteer-core');
const forms = Object.values(JSON.parse(fs.readFileSync(path.join(engine,'data/chess.json'),'utf8')))
  .filter(row=>row.charId==='char_4109_baslin').map(row=>({
    id:row.chessId, art:row.assets?.spine ?? row.charId, name:row.name, golden:row.isGolden,
    hp:row.stats.maxHp, skillIndex:row.skill.index, tier:row.tier,
  }));
assert.equal(forms.length,2);
const report = {scenario:'real renderer fixture',forms,scenes:[]};
let server, client;
try {
  server = await startRealServer({env:{SP_ASSET_INDEX:'0',SP_STUDIO:'off',SP_VERSION_DEFAULT:'act2autochess',SP_VERSIONS:'act2autochess'}});
  client = new Client(puppeteer,server.base,'human-models',{w:1600,h:900});
  await client.open();
  for (const board of ['2d','3d']) {
    await client.page.goto(`${server.base}/dev/render-demo.html?scene=prep&paused=1&panel=0&board=${board}`);
    await client.page.waitForFunction(()=>globalThis.__demo?.ready,{timeout:60000});
    await client.page.evaluate(forms=>{
      const view = globalThis.__demo.view;
      const rect = {r0:9,r1:12,c0:0,c1:10};
      const units = [
        ...forms.map((form,index)=>({id:index+1,kind:'op',side:'ally',defId:form.id,
          spine:form.art,avatar:form.art,name:form.name,golden:form.golden,skillIndex:form.skillIndex,
          tier:form.tier,x:2+index*3,y:11,maxHp:form.hp || 2500,dir:index?'UP':'RIGHT',facing:1})),
        {id:3,kind:'enemy',side:'enemy',defId:'enemy_9013_acstmk',spine:'enemy_9013_acstmk',x:8,y:10,facing:-1,maxHp:5000},
        {id:4,kind:'enemy',side:'enemy',defId:'enemy_1007_slime',spine:'enemy_1007_slime',x:7,y:12,facing:-1,maxHp:2000},
      ];
      view.enterBattle({fieldId:'human-test-models',kind:'normal',rect,stageId:'act2autochess_m01',units});
      view.setCamera('normal',{rect,instant:true});
      view.pushSnapshot({t:'b.snap',fieldId:'human-test-models',gt:0,units:units.map(u=>[
        u.id,u.x,u.y,u.maxHp,u.maxHp,0,20,0,0,
      ]),dp:10,killed:0,total:units.length});
      view.debug.interp.snapToNewest();
    },forms);
    await client.page.waitForFunction(()=>{
      const units = [...globalThis.__demo.view.debug.views.values()];
      return units.length === 4 && units.every(v=>v.spineReady&&v.actor?.spine);
    },{timeout:35000});
    const scene = await client.page.evaluate(()=>{
      const view = globalThis.__demo.view;
      const units = [...view.debug.views.values()].map(v=>{
        const actor = v.actor;
        const slotTextures = actor.spine.skeleton.slots.map(slot=>slot.currentSprite || slot.currentMesh)
          .filter(part=>part?.texture);
        actor.attack(1,true);
        actor.update(.1);
        return {defId:v.info.defId,skel:actor.entry.skel,clip:actor.spine.state.tracks[0]?.animation?.name,
          animations:Object.keys(actor.entry.animations),textures:slotTextures.length,
          valid:slotTextures.every(part=>part.texture.baseTexture?.valid)};
      });
      return {view:view.stats(),units};
    });
    assert.match(scene.units[0].skel,/char_4109_baslin\/front\//);
    assert.match(scene.units[1].skel,/char_4109_baslin\/back\//);
    assert.ok(scene.units.every(unit=>unit.valid&&unit.textures>0&&unit.animations.includes(unit.clip)));
    await new Promise(resolve=>setTimeout(resolve,550));
    const active = scene.view.board3d?.on ? '3d' : '2d';
    const filename = `bassline-front-back-${board}${board===active?'':'-fallback'}.png`;
    await client.page.screenshot({path:path.join(out,filename)});
    report.scenes.push({board,active,filename,...scene});
    console.log(JSON.stringify({board,active,scene:scene.view.board3d,spines:scene.units.map(row=>row.skel)}));
  }
  await client.page.goto(`${server.base}/dev/render-demo.html?scene=stress&panel=0&board=2d`);
  await client.page.waitForFunction(()=>globalThis.__demo?.ready&&globalThis.__demo.view.debug.views.size>=100,{timeout:60000});
  report.stress = await client.page.evaluate(async ()=>{
    const deltas = [];
    const start = performance.now();
    let prev = start;
    while (prev-start<5000) {
      const now = await new Promise(requestAnimationFrame);
      deltas.push(now-prev);
      prev = now;
    }
    const units = [...globalThis.__demo.view.debug.views.values()];
    const sorted = deltas.sort((a,b)=>a-b);
    return {durationMs:prev-start,frames:deltas.length,unitViews:units.length,
      spineReady:units.filter(unit=>unit.spineReady).length,
      medianFrameMs:sorted[Math.floor(sorted.length*.5)],p95FrameMs:sorted[Math.floor(sorted.length*.95)]};
  });
  await client.page.screenshot({path:path.join(out,'multi-unit-stress.png')});
  console.log(JSON.stringify({stress:report.stress}));
  report.passed = true;
} catch (err) {
  report.passed = false;
  report.error = err.stack;
  throw err;
} finally {
  report.problems = client?.problems;
  fs.writeFileSync(path.join(out,'browser-models.json'),JSON.stringify(report,null,2)+'\n');
  await client?.close();
  await server?.stop();
}
