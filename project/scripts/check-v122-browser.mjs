import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const engine=new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL('data/'+name+'.json',engine)));
process.env.CHROME_PATH||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const {Client,startRealServer}=await import(new URL('test/e2e/client.mjs',engine));
const puppeteer=createRequire(new URL('package.json',engine))('puppeteer-core');
const bond='kazimierzShip', kits=read('bonds')[bond].visibleMembers.slice(0,6);
const server=await startRealServer({fast:{startRound:1,kits:[kits],autoPlace:true,level:6},env:{SP_TEST_MODE:'1',SP_VERSIONS:'act2autochess',SP_VERSION_DEFAULT:'act2autochess',SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V58_RESEARCH:'0',SP_WEISHU_V59_ROUTES:'research',SP_COMBAT:'server',SP_ASSET_INDEX:'0',SP_STUDIO:'off'}});
const c=new Client(puppeteer,server.base,'Update persistence',{w:1600,h:900});
const card=read('chess').chess_char_1_01_a;
const skill=card.skills.find(s=>s.index!==card.skill.index);
const ask=(t,b={})=>c.page.evaluate((t,b)=>globalThis.__SP__.net.request(t,b),t,b);
const pref=()=>c.page.evaluate(()=>JSON.parse(localStorage.getItem('sp.pref.loadout')));
const measure=selector=>c.page.$eval(selector,n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,font:getComputedStyle(n.querySelector('h2')||n).fontSize};});
const report={passed:false,checks:{}};
try {
 await c.open('?render=fallback&board=2d&lang=zh');
 // Simulate the actual previous v2 preference format, then reload inside the same browser profile and origin.
 await c.page.evaluate((charId,index)=>localStorage.setItem('sp.pref.loadout',JSON.stringify({v:2,byChar:{[charId]:{skill:index,module:'none'}},ops:{}})),card.charId,skill.index);
 await c.page.reload({waitUntil:'domcontentloaded'});
 await c.enter('Update verification');
 await c.click('.lobby-screen [data-testid="loadout-open"]');
 await c.page.waitForSelector('.lo-search input');
 await c.page.type('.lo-search input',card.name);
 await c.page.waitForFunction(()=>document.querySelectorAll('.lo-card').length===1);
 await c.click('.lo-card__pick');
 await c.page.waitForFunction(n=>!!document.querySelector('.lo-skill.is-on[data-skill="'+n+'"]')&&!!document.querySelector('.lo-mod.is-on[data-module="none"]'),{timeout:10000},skill.index);
 const saved=await pref();assert.deepEqual(saved.byChar[card.charId],{skill:skill.index,module:'none',skillId:skill.skillId});
 report.checks.oldPreference=saved.byChar[card.charId];
 await c.page.reload({waitUntil:'domcontentloaded'});
 await c.page.waitForFunction(()=>globalThis.__SP__?.store.get().connection.status==='online'&&!!document.querySelector('.lobby-screen'),{timeout:30000});
 assert.deepEqual((await pref()).byChar[card.charId],saved.byChar[card.charId]);
 await ask('room.create',{mode:'solo',difficulty:'NORMAL',test:true});await ask('room.start');
 await c.waitFor(s=>s.phase==='INFO_CHECK','briefing');
 await c.page.waitForFunction((id,index)=>globalThis.__SP__.store.get().match.private?.loadout?.[id]?.skill===index&&globalThis.__SP__.store.get().match.private?.loadout?.[id]?.module==='none',{timeout:15000},card.chessId,skill.index);
 report.checks.serverLoadout=await c.page.evaluate(id=>globalThis.__SP__.store.get().match.private.loadout[id],card.chessId);
 await ask('g.infoReady');
 const draft=await c.waitFor(s=>['BAND_DRAFT','CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'draft');
 if(draft.phase==='BAND_DRAFT'){await c.click('.dband:not(.is-taken)');await c.click('.draft-detail__btns .btn--primary','确认选择');}
 const custom=await c.waitFor(s=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'preparation');
 if(custom.phase==='CUSTOM_CHECK')await ask('g.diyBring',{slots:[]});
 await c.waitFor(s=>s.phase==='PREP'&&s.board>=6,'six deployed');
 await ask('g.test',{cmd:'bond',args:{id:bond,layers:300}});
 await c.page.waitForSelector('.ws-evo-modal',{visible:true});
 const evo=[];
 for(const [width,height] of [[1920,1080],[1600,900],[844,390]]){await c.page.setViewport({width,height});await new Promise(r=>setTimeout(r,250));const rect=await measure('.ws-evo-modal');assert.ok(rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,JSON.stringify(rect));evo.push(rect);}
 assert.deepEqual([evo[0].width,evo[0].height,evo[0].font],[1140,760,'32px']);
 assert.deepEqual([evo[1].width,evo[1].height,evo[1].font],[1140,760,'32px']);assert.equal(evo[2].font,'32px');
 report.checks.evolution=evo;
 await c.page.click('.ws-evolution-choice .ws-evo-card-action button:not(:disabled)');
 await c.page.waitForFunction(()=>!document.querySelector('[data-testid="evolution-confirm"]')?.disabled);
 await c.page.click('[data-testid="evolution-confirm"]');
 await c.page.waitForSelector('.ws-evolution-choice',{hidden:true});
 await c.click('.weishu-info-button');
 const detail=[];
 for(const [width,height] of [[1920,1080],[1600,900],[844,390]]){await c.page.setViewport({width,height});await new Promise(r=>setTimeout(r,150));const rect=await measure('.weishu-info-panel');assert.ok(rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,JSON.stringify(rect));detail.push(rect);}
 assert.deepEqual([detail[0].width,detail[0].height],[420,560]);assert.deepEqual([detail[1].width,detail[1].height],[420,560]);assert.equal(detail[2].width,420);assert.ok(detail.every(r=>r.font==="13px"));
 report.checks.detail=detail;report.passed=true;
}catch(e){report.error=e.stack;throw e;}finally{report.problems=c.problems;console.log(JSON.stringify(report,null,2));await c.close();await server.stop();}
