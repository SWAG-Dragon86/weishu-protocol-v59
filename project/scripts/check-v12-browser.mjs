import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const engine=new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const out=new URL('../reports/v1.2-transformation/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL('data/'+name+'.json',engine)));
process.env.CHROME_PATH||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const {Client,startRealServer}=await import(new URL('test/e2e/client.mjs',engine));
const puppeteer=createRequire(new URL('package.json',engine))('puppeteer-core');
const cards=Object.values(read('chess')).filter(c=>c.visible&&!c.isGolden&&!c.isHidden&&c.weishuRC1Id);
const kit=['荒芜拉普兰德','纯烬艾雅法拉','遥','早露','蕾缪安','圣约送葬人'].map(name=>cards.find(c=>c.name===name).chessId);
const server=await startRealServer({fast:{startRound:1,kits:[kit],autoPlace:true,level:6},env:{
  SP_TEST_MODE:'1',SP_VERSIONS:'act2autochess',SP_VERSION_DEFAULT:'act2autochess',SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',
  SP_WEISHU_V58:'1',SP_WEISHU_V58_RESEARCH:'0',SP_WEISHU_V59_ROUTES:'research',SP_COMBAT:'server',SP_ASSET_INDEX:'0',SP_STUDIO:'off',
}});
const client=new Client(puppeteer,server.base,'V1.2 Gear and Strategy',{w:1600,h:900});
const ask=(t,b={})=>client.page.evaluate((t,b)=>globalThis.__SP__.net.request(t,b),t,b);
const report={passed:false,checks:{}};
try{
  await client.open('?board=3d&lang=zh');
  await client.enter('V1.2 verification');
  assert.match(await client.page.title(),/蜕变/);
  await ask('room.create',{mode:'solo',difficulty:'NORMAL',test:true});
  await ask('room.start');
  await client.waitFor(s=>s.phase==='INFO_CHECK','briefing');
  await ask('g.infoReady');
  const draft=await client.waitFor(s=>['BAND_DRAFT','CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'strategy');
  if(draft.phase==='BAND_DRAFT'){
    await client.click('.dband:not(.is-taken)');
    await client.click('.draft-detail__btns .btn--primary','确认选择');
  }
  const custom=await client.waitFor(s=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'preparation');
  if(custom.phase==='CUSTOM_CHECK')await ask('g.diyBring',{slots:[]});
  await client.waitFor(s=>s.phase==='PREP'&&s.board>=6,'six operators');
  await client.page.waitForFunction(()=>globalThis.__SP_VIEW__?.raw?.debug?.ctx?.layers?.items,{timeout:30000});
  const state=()=>client.page.evaluate(()=>globalThis.__SP__.store.get().match.private);
  const old=(await state()).bandId;
  await ask('g.test',{cmd:'item',args:{id:'chess_item_reg_5_06_e_a'}});
  await client.page.waitForFunction(()=>globalThis.__SP__.store.get().match.private.temp.some(p=>p?.id==='chess_item_reg_5_06_e_a'));
  const priv=await state(),item=priv.temp.find(p=>p?.id==='chess_item_reg_5_06_e_a'),target=priv.board.find(p=>p?.id===kit[0]);
  assert.ok(item&&target);
  const point=await client.piecePoint(item.uid,.55);
  const hit=await client.page.evaluate(({uid,point})=>{
    const raw=globalThis.__SP_VIEW__.raw,d=raw.debug;
    const v=[...d.views.values()].find(v=>v.uid===uid);
    const cr=d.app.view.getBoundingClientRect();
    return {itemLayer:v?.root.parent===d.ctx.layers.items,aboveUnits:d.ctx.layers.items.parent.getChildIndex(d.ctx.layers.items)>d.ctx.layers.units.parent.getChildIndex(d.ctx.layers.units),hit:raw.pieceAtClientPoint(point.x,point.y),bounds:v?.bounds(),board3d:raw.stats().board3d};
  },{uid:item.uid,point});
  assert.equal(hit.hit,item.uid);assert.equal(hit.itemLayer,true);assert.equal(hit.aboveUnits,true);
  report.checks.equipment=hit;
  await client.page.screenshot({path:fileURLToPath(new URL('gear-before.png',out))});
  const dest=await client.piecePoint(target.uid,.92);
  assert.ok(dest);
  await client.drag(point,dest,{retarget:()=>client.piecePoint(target.uid,.92)});
  await client.page.waitForSelector('.command-draft__card',{timeout:15000});
  const choices=await client.page.$$eval('.command-draft__card',els=>els.map(e=>e.textContent.trim()));
  assert.equal(choices.length,3);assert.ok(choices.every(s=>s.length>5));
  const choice=(await state()).commandDraft.cards[0].effectId;
  await client.page.click('.command-draft__card button');
  await client.page.waitForFunction(id=>globalThis.__SP__.store.get().match.private.bandId===id,{timeout:10000},choice);
  assert.notEqual(choice,old);
  report.checks.dice={old,choice,choices};
  await client.page.reload({waitUntil:'domcontentloaded'});
  await client.page.waitForFunction(id=>globalThis.__SP__?.store.get().match.private?.bandId===id,{timeout:30000},choice);
  report.checks.reconnect=true;
  report.passed=true;
}catch(e){report.error=e.stack;throw e;}
finally{
  report.problems=client.problems;
  fs.writeFileSync(new URL('browser.json',out),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
  await client.close();
  await server.stop();
}

