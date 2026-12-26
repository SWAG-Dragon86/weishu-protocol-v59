import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {applyFileOverlay,walkOverlay,getPath} from '../Stronghold-Protocol/shared/i18nData.js';
const engine=new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL('data/'+name+'.json',engine),'utf8'));
const han=/\p{Script=Han}/u;
const names={en:['Alliance evolution',"Champion's Path","Knight's Oath"],ko:['맹약 진화','챔피언의 길','기사의 서약'],ja:['盟約進化','王者への道','騎士の誓約'],'zh-TW':['盟約進化','冠軍之路','騎士誓約']};
const skip=new Set(['spec','implFormula','assumed','notes','formula','helperOrder','_why','_doc','algorithm','titleRule']);
const cards=read('chess');
const roster=Object.values(cards).filter(c=>c.weishuRC1Id&&!c.isHidden);
for(const lang of Object.keys(names)){
 const overlay=read('i18n/'+lang);
 let count=0;const values={};
 for(const [file,layer]of Object.entries(overlay.files)){
  const raw=read(file),localized=applyFileOverlay(raw,layer);
  assert.equal(localized.stale,0,lang+' '+file);
  count+=localized.applied;values[file]=localized.value;
  if(['en','ko'].includes(lang))for(const [id,rec]of Object.entries(raw)){
   // Traverse only localizable source leaves; no developer data enters locale overlays.
   const visit=(x,p=[])=>{
    if(typeof x==='string'&&han.test(x)&&!p.some(k=>skip.has(k))&&!['cards','rule','note_dev'].includes(p.at(-1))){
     const t=p.length?getPath(localized.value[id],p):localized.value[id];
     assert.ok(typeof t==='string'&&!han.test(t)&&!t.includes('⁇'),lang+' '+file+' '+id+' '+p.join('.')+' '+String(t).slice(0,100));
    }else if(x&&typeof x==='object')for(const [k,v]of Object.entries(x))visit(v,[...p,k]);
   };
   visit(rec);
  }
 }
 assert.equal(Object.keys(values.config.weishuHumanPlaytest.information.routes).length,22);
 assert.ok(roster.every(c=>values.chess[c.chessId].name));
 console.log(lang,count,'translated game-data leaves');
}
const {createDataStore}=await import(new URL('public/js/data.js',engine));
const liveStore=createDataStore({fetch:async url=>({ok:true,json:async()=>read(String(url).replace(/^.*\/data\//,'').replace(/\.json$/, ''))}),retryDelays:[]});
await liveStore.load('config'); await liveStore.load('chess');
for(const [lang,expected]of Object.entries(names)){
 await liveStore.setLocale(lang);
 assert.equal(liveStore.get('config').weishuHumanPlaytest.information.routes.legacy_rule_026.name,expected[1]);
 assert.notEqual(liveStore.get('config').weishuHumanPlaytest.information.routes.legacy_rule_026.mechanism,read('config').weishuHumanPlaytest.information.routes.legacy_rule_026.mechanism);
}
console.log('Playtest version-marked data applies locale overlays');
if(!process.argv.includes('--browser'))process.exit(0);
process.env.CHROME_PATH||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const {Client,startRealServer}=await import(new URL('test/e2e/client.mjs',engine));
const puppeteer=createRequire(new URL('package.json',engine))('puppeteer-core');
const bond='kazimierzShip',kits=read('bonds')[bond].visibleMembers.slice(0,6);
const server=await startRealServer({fast:{startRound:1,kits:[kits],autoPlace:true,level:6},env:{SP_TEST_MODE:'1',SP_VERSIONS:'act2autochess',SP_VERSION_DEFAULT:'act2autochess',SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V58_RESEARCH:'0',SP_WEISHU_V59_ROUTES:'research',SP_COMBAT:'server',SP_ASSET_INDEX:'0',SP_STUDIO:'off'}});
const c=new Client(puppeteer,server.base,'Localization',{w:1440,h:900});
const ask=(t,b={})=>c.page.evaluate((t,b)=>globalThis.__SP__.net.request(t,b),t,b);
const dialog='.ws-evolution-choice';
const check=(l,t,label)=>{assert.ok(t.trim(),label);if(['en','ko'].includes(l))assert.ok(!han.test(t),l+' '+label+': '+t);};
try{
 await c.open('?render=fallback&board=2d&lang=zh');
 await c.page.waitForFunction(()=>document.querySelector('.title-foot__meta')?.textContent.includes('V1.0'));
 await c.page.click('.release-notes-entry');
 await c.page.waitForFunction(()=>document.querySelector('.release-notes')?.textContent.includes('卫戍协议 V1.0'));
 assert.ok(!(await c.page.$eval('.release-notes',n=>n.textContent)).includes('更新说明加载失败'));
 await c.click('.release-notes button','关闭');
 console.log('V1.0 title and changelog modal verified');
 await c.enter('Localization');
 await ask('room.create',{mode:'solo',difficulty:'NORMAL',test:true});await ask('room.start');
 await c.waitFor(s=>s.phase==='INFO_CHECK','briefing');await ask('g.infoReady');
 const draft=await c.waitFor(s=>['BAND_DRAFT','CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'draft');
 if(draft.phase==='BAND_DRAFT'){await c.click('.dband:not(.is-taken)');await c.click('.draft-detail__btns .btn--primary','确认选择');}
 const custom=await c.waitFor(s=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'preparation');
 if(custom.phase==='CUSTOM_CHECK')await ask('g.diyBring',{slots:[]});
 await c.waitFor(s=>s.phase==='PREP'&&s.board>=6,'six deployed');
 await ask('g.test',{cmd:'bond',args:{id:bond,layers:300}});
 await c.page.waitForSelector(dialog,{visible:true});
 const switchTo=async lang=>{await c.page.evaluate(async l=>{await(await import('/js/ui/lang.js')).switchLang(l);},lang);await c.page.waitForFunction(({lang,title})=>document.documentElement.lang===lang && globalThis.__SP__.data.locale()===lang && document.querySelector('.ws-evolution-choice .spov__title')?.textContent===title,{timeout:15000},{lang,title:names[lang][0]});};
 for(const [lang,expected]of Object.entries(names)){
  if(lang==='zh-TW') await c.page.setViewport({width:844,height:390});
  await switchTo(lang);
  const t=await c.page.$eval(dialog,n=>n.textContent);
  for(const x of expected)assert.ok(t.includes(x),lang+' missing '+x+'; actual: '+t.slice(0,1400));
  check(lang,t,'evolution');
  console.log(lang,'real browser evolution panel',t.slice(0,100).replace(/\s+/g,' '));
 }
 const confirm='[data-testid="evolution-confirm"]';
 assert.equal(await c.page.$eval(confirm,n=>n.disabled),true);
 await c.page.click(dialog+' .ws-evo-card-action button:not(:disabled)');
 await c.page.waitForFunction(sel=>!document.querySelector(sel)?.disabled,{},confirm);
 await c.page.click(confirm);
 await c.page.waitForFunction(()=>globalThis.__SP__.store.get().match.private.weishuEvolution.majors.some(major=>major.major==='卡西米尔'&&major.chosen));
 await c.page.waitForSelector(dialog,{hidden:true});
 console.log('V1.0 evolution pick and permanent server choice verified');
 await c.page.click('.weishu-info-button');
 for(const lang of Object.keys(names)){
  await c.page.evaluate(async l=>{await(await import('/js/ui/lang.js')).switchLang(l);},lang);
  const expected=lang==='en'?'Alliance details':lang==='ko'?'맹약 상세 정보':lang==='ja'?'盟約詳細':'盟約詳情';
  await c.page.waitForFunction(x=>globalThis.__SP__.data.locale()===document.documentElement.lang && document.querySelector('.weishu-info-panel')?.getAttribute('aria-label')===x,{},expected);
  for(const id of ['lethaniaShip','iberiaShip','ursusShip']){
   await c.page.select('.weishu-info-panel select',id);
   const text=await c.page.$eval('.weishu-info-panel',n=>n.textContent);check(lang,text,id);
  }
  console.log(lang,'real browser alliance details');
 }
 await c.page.click('.weishu-info-panel .ws58-heading button');
 await c.page.setViewport({width:1440,height:900});
 const uid=await c.page.evaluate(()=>globalThis.__SP__.store.get().match.private.board.find(p=>p?.kind==='chess')?.uid);
 assert.ok(uid,'deployed operator');
 const selector='.ff-piece[data-uid="'+uid+'"]';
 await c.page.waitForSelector(selector,{visible:true});await c.page.click(selector,{button:'right'});
 await c.page.waitForSelector('.dpanel',{visible:true});
 for(const lang of Object.keys(names)){
  await c.page.evaluate(async l=>{await(await import('/js/ui/lang.js')).switchLang(l);},lang);
  await c.page.waitForFunction(l=>globalThis.__SP__.data.locale()===l,{},lang);
  await c.page.waitForFunction(()=>!!document.querySelector('.dpanel .dpanel__name')||!!document.querySelector('.dpanel')?.textContent,{});
  const text=await c.page.$eval('.dpanel',n=>n.textContent);check(lang,text,'operator details');
  console.log(lang,'real browser operator details');
 }
 const errors=c.problems.filter(x=>/pageerror|console:.*(?:ReferenceError|TypeError|SyntaxError)/.test(x));assert.deepEqual(errors,[]);
}finally{await c.close();await server.stop();}
