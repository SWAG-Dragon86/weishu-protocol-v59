import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const engine = new URL('../运行环境/v59-rc3-sargon-fury-engine/v59-trait-v12-engine/',import.meta.url);
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client, startRealServer } = await import(new URL('test/e2e/client.mjs',engine));
const puppeteer = createRequire(new URL('package.json',engine))('puppeteer-core');
const bonds = JSON.parse(readFileSync(new URL('data/bonds.json',engine),'utf8'));
const members = bonds.sargonShip.visibleMembers.slice(0,6);
const routeId = 'legacy_rule_020';
const server = await startRealServer({
  fast:{ startRound:1, kits:[members], autoPlace:true, level:6, combatSpeed:1 },
  env:{ SP_TEST_MODE:'1', SP_VERSIONS:'act2autochess', SP_VERSION_DEFAULT:'act2autochess',
    SP_WEISHU_V54:'1', SP_WEISHU_V57:'1', SP_WEISHU_V58:'1', SP_WEISHU_V59_ROUTES:'research',
    SP_COMBAT:'server', SP_ASSET_INDEX:'0', SP_STUDIO:'off', SP_V59_TEST_SEED:'1' },
});
const client = new Client(puppeteer,server.base,'Sargon V1',{w:1440,h:900});
const ask = (type,body={}) => client.page.evaluate((t,b)=>globalThis.__SP__.net.request(t,b),type,body);
function collect() {
  const timer = setInterval(() => {
    const net = globalThis.__SP__?.net;
    if (!net) return;
    clearInterval(timer);
    globalThis.furyFrames = [];
    net.on('b.snap',frame => {
      const rows = frame.weishuResearch?.sargonFury;
      if (rows?.length) globalThis.furyFrames.push({fieldId:frame.fieldId,time:frame.gt,rows});
    });
  },20);
}
try {
  await client.open('?render=fallback&board=2d&lang=zh');
  await client.enter('Sargon V1');
  await ask('room.create',{mode:'solo',difficulty:'NORMAL',test:true});
  await ask('room.start');
  await client.waitFor(state=>state.phase==='INFO_CHECK','briefing');
  await ask('g.infoReady');
  const draft = await client.waitFor(state=>['BAND_DRAFT','CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(state.phase),'draft');
  if (draft.phase==='BAND_DRAFT') {
    await client.click('.dband:not(.is-taken)');
    await client.click('.draft-detail__btns .btn--primary','确认选择');
  }
  const setup = await client.waitFor(state=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(state.phase),'setup');
  if (setup.phase==='CUSTOM_CHECK') await ask('g.diyBring',{slots:[]});
  await client.waitFor(state=>state.phase==='PREP'&&state.board>=6,'six Sargon members');
  await ask('g.test',{cmd:'bond',args:{id:'sargonShip',layers:300}});
  await client.page.waitForFunction(id=>globalThis.__SP__.store.get().match.private.weishuEvolution.majors
    .some(major=>major.routes.some(route=>route.id===id&&route.selectable)),{},routeId);
  const panel = `[data-route-detail="${routeId}"]`;
  await client.page.waitForSelector(panel,{visible:true});
  assert.match(await client.page.$eval(panel,node=>node.textContent),/常驻攻速 \+66.*狂暴总加成 \+116/s);
  await client.click(`article:has(${panel}) .ws-evolution-actions button`);
  await client.click('[data-testid="evolution-confirm"]');
  await client.page.evaluate(collect);
  await client.page.evaluateOnNewDocument(collect);
  await ask('g.ready',{ready:true});
  await client.page.waitForFunction(()=>globalThis.furyFrames?.some(frame=>frame.rows.some(row=>row[1]>0||row[2]>0)),{timeout:20000});
  const before = await client.page.evaluate(()=>globalThis.furyFrames.at(-1));
  await client.page.reload({waitUntil:'domcontentloaded'});
  await client.page.waitForFunction(({routeId,before})=>{
    const chosen=globalThis.__SP__?.store.get().match.private?.weishuEvolution?.majors.some(row=>row.chosen?.id===routeId);
    return chosen&&globalThis.furyFrames?.some(frame=>frame.fieldId===before.fieldId&&frame.time>before.time);
  },{timeout:16000},{routeId,before});
  const after = await client.page.evaluate(()=>globalThis.furyFrames.at(-1));
  assert.ok(after.rows.some(row=>before.rows.some(old=>old[0]===row[0])));
  assert.ok(after.rows.some(row=>row[1]>0||row[2]>0));
  assert.deepEqual(client.problems,[]);
  const result={mode:'SARGON_FURY_V1_RESEARCH',routeId,before,after};
  writeFileSync(new URL('../reports/v59-rc3-sargon-fury/browser-reconnect.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({routeId,before:before.time,after:after.time}));
} finally {
  await client.close();
  await server.stop();
}
