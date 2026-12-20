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
const december = process.argv.includes('--december-roster');
const artIds = december ? ['char_4078_bdhkgt','char_4169_caledo'] : ['char_4109_baslin'];
const forms = Object.values(JSON.parse(fs.readFileSync(path.join(engine,'data/chess.json'),'utf8')))
  .filter(row=>artIds.includes(row.charId)).map(row=>({
    id:row.chessId, art:row.assets?.spine ?? row.charId, name:row.name, golden:row.isGolden,
    hp:row.stats.maxHp, skillIndex:row.skill.index, tier:row.tier,
  }));
assert.equal(forms.length,artIds.length*2);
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
          tier:form.tier,x:2+index*2,y:11,maxHp:form.hp || 2500,dir:form.golden?'UP':'RIGHT',facing:1})),
        {id:forms.length+1,kind:'enemy',side:'enemy',defId:'enemy_9013_acstmk',spine:'enemy_9013_acstmk',x:8,y:10,facing:-1,maxHp:5000},
        {id:forms.length+2,kind:'enemy',side:'enemy',defId:'enemy_1007_slime',spine:'enemy_1007_slime',x:7,y:12,facing:-1,maxHp:2000},
      ];
      view.enterBattle({fieldId:'human-test-models',kind:'normal',rect,stageId:'act2autochess_m01',units});
      view.setCamera('normal',{rect,instant:true});
      view.pushSnapshot({t:'b.snap',fieldId:'human-test-models',gt:0,units:units.map(u=>[
        u.id,u.x,u.y,u.maxHp,u.maxHp,0,20,0,0,
      ]),dp:10,killed:0,total:units.length});
      view.debug.interp.snapToNewest();
    },forms);
    await client.page.waitForFunction(count=>{
      const units = [...globalThis.__demo.view.debug.views.values()];
      return units.length === count && units.every(v=>v.spineReady&&v.actor?.spine);
    },{timeout:35000},forms.length+2);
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
    for (const form of forms) {
      const {skel} = scene.units.find(unit=>unit.defId===form.id);
      assert.ok(skel.includes(`/${form.art}/${form.golden?'back':'front'}/`),skel);
    }
    assert.ok(scene.units.every(unit=>unit.valid&&unit.textures>0&&unit.animations.includes(unit.clip)));
    await new Promise(resolve=>setTimeout(resolve,550));
    const active = scene.view.board3d?.on ? '3d' : '2d';
    const filename = `${december?'december-operators':'bassline'}-front-back-${board}${board===active?'':'-fallback'}.png`;
    await client.page.screenshot({path:path.join(out,filename)});
    report.scenes.push({board,active,filename,...scene});
    console.log(JSON.stringify({board,active,scene:scene.view.board3d,spines:scene.units.map(row=>row.skel)}));
  }
  if (december) {
    for (const form of forms) {
      const art = await client.page.evaluate(async (id,e2)=>{
        const {avatarUrl,portraitUrl} = await import('/js/assets.js');
        const manifest = await fetch('/data/assets.json').then(response=>response.json());
        return await Promise.all([avatarUrl(manifest,id,{e2}),portraitUrl(manifest,id,{e2})].map(async url=>{
          const img = new Image();
          img.src = url;
          await img.decode();
          return {url,width:img.naturalWidth,height:img.naturalHeight};
        }));
      },form.art,form.golden);
      assert.ok(art.every(image=>image.width>0 && image.height>0));
      form.images = art;
    }
  } else {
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
  }
  report.passed = true;
} catch (err) {
  report.passed = false;
  report.error = err.stack;
  throw err;
} finally {
  report.problems = client?.problems;
  fs.writeFileSync(path.join(out,december?'december-browser-models.json':'browser-models.json'),JSON.stringify(report,null,2)+'\n');
  await client?.close();
  await server?.stop();
}
