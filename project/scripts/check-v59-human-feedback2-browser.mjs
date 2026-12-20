import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const engine = new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/', import.meta.url);
const out = new URL('../reports/v59-rc3-human-playtest/', import.meta.url);
const december=process.argv.includes('--december-roster');
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client,startRealServer } = await import(new URL('test/e2e/client.mjs',engine));
const puppeteer = createRequire(new URL('package.json',engine))('puppeteer-core');
const read = name => JSON.parse(readFileSync(new URL('data/'+name+'.json',engine),'utf8'));
const bondId = 'kazimierzShip';
const degen = 'chess_char_6_19_a';
const candidates = [degen,...read('bonds')[bondId].visibleMembers.filter(id=>id!==degen).slice(0,5)];
assert.equal(candidates.length,6);
const pepe = 'chess_char_6_06_a';
if (december) candidates.push(pepe);
const server = await startRealServer({
  fast:{startRound:1,kits:[candidates],autoPlace:true,level:6},
  env:{SP_TEST_MODE:'1',SP_VERSIONS:'act2autochess',SP_VERSION_DEFAULT:'act2autochess',
    SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V58_RESEARCH:'0',
    SP_WEISHU_V59_ROUTES:'research',SP_COMBAT:'server',SP_ASSET_INDEX:'0',SP_STUDIO:'off',SP_V59_TEST_SEED:'1'},
});
const client = new Client(puppeteer,server.base,'Playtest feedback',{w:1440,h:900});
const ask = (type, body={}) => client.page.evaluate((t,b)=>globalThis.__SP__.net.request(t,b),type,body);
const dialog = '.ws-evolution-choice';
const confirm = '[data-testid="evolution-confirm"]';
try {
  await client.open('?render=fallback&board=2d&lang=zh');
  await client.enter('Playtest feedback');
  await ask('room.create',{mode:'solo',difficulty:'NORMAL',test:true});
  await ask('room.start');
  await client.waitFor(state=>state.phase==='INFO_CHECK','briefing');
  await ask('g.infoReady');
  const draft = await client.waitFor(state=>['BAND_DRAFT','CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(state.phase),'draft');
  if (draft.phase==='BAND_DRAFT') {
    await client.click('.dband:not(.is-taken)');
    await client.click('.draft-detail__btns .btn--primary','确认选择');
  }
  const custom = await client.waitFor(state=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(state.phase),'preparation');
  if (custom.phase==='CUSTOM_CHECK') await ask('g.diyBring',{slots:[]});
  await client.waitFor(state=>state.phase==='PREP' && state.board>=6,'six deployed operators');
  const pepeBonds = [];
  if (december) {
    const uid = await client.page.evaluate(id=>globalThis.__SP__.store.get().match.private.board
      .find(piece=>piece?.id===id)?.uid,pepe);
    assert.ok(uid,'佩佩已部署');
    await client.page.click(`.ff-piece[data-uid="${uid}"]`,{button:'right'});
    await client.page.waitForFunction(()=>document.querySelector('.dpanel')?.textContent.includes('佩佩'));
    pepeBonds.push(...await client.page.$$eval('.dpanel .dbonds .dbond__name',nodes=>nodes.map(n=>n.textContent)));
    assert.deepEqual(pepeBonds,['萨尔贡','灵巧']);
    await client.page.keyboard.press('Escape');
  }
  for (const id of ['chess_char_3_01_a','chess_char_3_19_a']) await ask('g.test',{cmd:'chess',args:{id}});
  const popup = '.bpop[role="dialog"]';
  const bondPopups = [];
  for (const [id,name] of [[bondId,'卡西米尔'],['miraShip','奇迹']]) {
    await client.click(`.bslot[data-bond="${id}"] button`);
    await client.page.waitForFunction(({popup,name})=>document.querySelector(popup+' .bpop__name')?.textContent===name,{}, {popup,name});
    const text = await client.page.$eval(popup,node=>node.textContent);
    assert.doesNotMatch(text,/CORE BOND|ADD-ON BOND/);
    if (id==='miraShip') {
      assert.match(text,/10%/);
      assert.doesNotMatch(text,/18%|100层|下次刷新/);
    }
    await client.click(popup+' .bpop__close');
    bondPopups.push(name);
  }
  const [lance,helm]=['chess_item_6_01_e_a','chess_item_5_09_e_a'];
  await ask('g.test',{cmd:'item',args:{id:helm}});
  const glory=read('items')[lance].fuseResult;
  await ask('g.test',{cmd:'item',args:{id:lance}});
  await client.page.waitForFunction(id=>{
    const view=globalThis.__SP__.store.get().match.private;
    return view.temp.some(piece=>piece?.id===id) && document.querySelectorAll('[data-drop=temp]').length===5;
  },{},glory);
  const {uid,itemUid}=await client.page.evaluate(({degen,glory})=>{
    const view=globalThis.__SP__.store.get().match.private;
    return {uid:view.board.find(piece=>piece.id===degen).uid,itemUid:view.temp.find(piece=>piece?.id===glory).uid};
  },{degen,glory});
  await ask('g.equip',{itemUid,targetUid:uid});
  const pieceSelector=`.ff-piece[data-uid="${uid}"]`;
  await client.page.waitForFunction(selector=>document.querySelectorAll(selector+' .ff-piece__items i').length===1,{},pieceSelector);
  await client.page.click(pieceSelector,{button:'right'});
  await client.page.waitForFunction(()=>document.querySelector('.dpanel')?.textContent?.includes('天马之耀'));
  const trait=await client.page.$eval('.dgarrison[data-garrison="weishu_playtest_degen_normal"]',node=>node.textContent);
  assert.match(trait,/终结斩/);
  assert.match(trait,/0\.05%.*1\.5秒寒冷/);
  await client.page.keyboard.press('Escape');
  await ask('g.test',{cmd:'bond',args:{id:bondId,layers:300}});
  await client.page.waitForFunction(()=>globalThis.__SP__.store.get().match.private.weishuEvolution?.majors
    .some(major=>major.major==='卡西米尔' && major.routes.some(route=>route.selectable)),{timeout:6000});
  await client.page.waitForSelector(dialog,{visible:true});
  const values = await client.page.$$eval(dialog+' [data-route-value]', nodes=>nodes.map(node=>({ text:node.textContent, value:Number(node.dataset.routeValue) })));
  assert.equal(values.length,2);
  assert.ok(values.every(row=>Number.isFinite(row.value)));
  assert.equal(await client.page.$eval(dialog+' select',node=>node.options.length),11);
  assert.equal(await client.page.$eval(confirm,node=>node.disabled),true);
  await client.hookRequests();
  await client.click(dialog+' .ws-evolution-actions button:not(:disabled)');
  assert.deepEqual(await client.requests('g.weishu.route'),[]);
  assert.equal(await client.page.$eval(confirm,node=>node.disabled),false);
  await client.page.$eval(confirm,async node=>{
    getComputedStyle(node).backgroundColor;
    await Promise.all(node.getAnimations().map(animation=>animation.finished.catch(()=>{})));
  });
  const preview=fileURLToPath(new URL(december?'december-evolution-confirm.png':'feedback2-evolution-confirm.png',out));
  await client.page.screenshot({path:preview});
  await client.click(confirm);
  await client.page.waitForFunction(()=>globalThis.__SP__.store.get().match.private.weishuEvolution.majors
    .some(major=>major.major==='卡西米尔' && !!major.chosen));
  const requests=await client.requests('g.weishu.route');
  assert.equal(requests.length,1);
  if (december) {
    for (let copy=0;copy<2;copy++) await ask('g.test',{cmd:'chess',args:{id:degen}});
    const eliteUid=await client.page.waitForFunction(id=>{
      const view=globalThis.__SP__.store.get().match.private;
      return view.board.find(piece=>piece?.id===id)?.uid ?? false;
    },{},'chess_char_6_19_b').then(handle=>handle.jsonValue());
    const eliteSelector=`.ff-piece[data-uid="${eliteUid}"]`;
    await client.page.waitForSelector(eliteSelector,{visible:true});
    await client.page.click(eliteSelector,{button:'right'});
    await client.page.waitForSelector('.dgarrison[data-garrison="weishu_playtest_degen_elite"]');
    assert.equal(await client.page.$$eval('.dgarrison[data-garrison="weishu_playtest_degen_elite"]',nodes=>nodes.length),1);
    await client.page.keyboard.press('Escape');
  }
  const files=await client.page.evaluate(async()=>{
    const {enemyIconUrl}=await import('/js/assets.js');
    const art=globalThis.__SP__.data.get('assets');
    return await Promise.all(['enemy_9017_achunt','enemy_9017_achunt_2'].map(async key=>{
      const url=enemyIconUrl(art,key);
      const img=new Image();
      img.src=url;
      await img.decode();
      return {key,url,width:img.naturalWidth};
    }));
  });
  assert.ok(files.every(row=>row.width>0));
  assert.deepEqual(client.problems,[]);
  const result={values,equipmentRackSlots:5,requests,bossIcons:files,bondPopups,preview,
    ...(december?{degenForms:['normal','elite'],pepeBonds}:{})};
  writeFileSync(new URL(december?'december-browser.json':'feedback2-browser.json',out),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
} catch(error) {
  console.error(JSON.stringify({state:client.page ? await client.st().catch(()=>null) : null,problems:client.problems,logs:server.logs.slice(-12)}));
  throw error;
} finally {
  await client.close();
  await server.stop();
}
