import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const playtest=process.argv.includes('--human-playtest');
const engine=new URL(playtest?'../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/':'../运行环境/v59-rc1-engine/',import.meta.url);
const require=createRequire(new URL('package.json',engine));
const puppeteer=require('puppeteer-core');
process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { Client,startRealServer }=await import(new URL('test/e2e/client.mjs',engine));
const file=new URL(playtest?'../reports/v59-rc3-human-playtest/rosa-live-browser.json':'../reports/v59-rc2/rosa-browser.json',import.meta.url);
const report={scope:'CONTROLLED_ROSA_BATTLE_RECONNECT',passed:false,events:[]};
const clients=[];
let server;
const request=(client,type,body={})=>client.page.evaluate((t,opts)=>globalThis.__SP__.net.request(t,opts),type,body);
const state=(client)=>client.page.evaluate(()=>{
  const match=globalThis.__SP__.store.get().match;
  const row=match?.private?.bonds?.find(item=>item.bondId==='ursusShip');
  return {phase:match?.public?.phase,round:match?.public?.round,
    layers:row?.layers??0,text:document.querySelector('[data-bond="ursusShip"]')?.innerText??null};
});

async function briefing(){
  await Promise.all(clients.map(async client=>{
    await client.waitFor(s=>s.phase==='INFO_CHECK','briefing',30000);
    await request(client,'g.infoReady');
  }));
  const until=Date.now()+45000;
  const picked=new Set();
  while(Date.now()<until){
    const states=await Promise.all(clients.map(c=>c.st()));
    if(states.every(s=>s.phase==='PREP'))return;
    const index=states.findIndex(s=>s.phase==='BAND_DRAFT'&&s.draft?.turn===s.me&&!picked.has(s.me));
    if(index<0) {await new Promise(r=>setTimeout(r,100));continue;}
    const client=clients[index];
    await client.click('.dband:not(.is-taken)');
    await client.click('.draft-detail__btns .btn--primary','确认选择');
    picked.add(states[index].me);
  }
  throw Error('RC2 Rosa room did not reach PREP');
}

async function room(){
  const [host,...guests]=clients;
  await request(host,'room.create',{mode:'coop',difficulty:'NORMAL',test:true});
  const {room}=await host.waitFor(s=>Boolean(s.room?.code),'test room');
  for(const guest of guests){
    await request(guest,'room.join',{code:room.code,testAck:true});
    await guest.waitFor(s=>s.room?.code===room.code,'joined room');
    await request(guest,'room.ready',{ready:true});
  }
  await request(host,'room.start');
  await briefing();
  return room.code;
}

const ready=()=>Promise.all(clients.map(c=>request(c,'g.ready',{ready:true})));
async function thirdRound(){
  const until=Date.now()+60000;
  while(Date.now()<until){
    const states=await Promise.all(clients.map(c=>c.st()));
    if(states.every(s=>s.round===3&&s.phase==='PREP'))return;
    const picker=states.findIndex(s=>s.phase==='SP_DRAFT'&&s.sp?.turn===s.me);
    if(picker>=0){
      const client=clients[picker];
      await client.click('.spcard.is-pickable');
      await client.click('.spcard.is-armed');
      await client.waitFor(s=>s.phase!=='SP_DRAFT'||s.sp?.turn!==s.me,'机变结算',10000);
    } else await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('Four clients did not reach round 3 PREP');
}
try{
  server=await startRealServer({env:{SP_TEST_MODE:'1',SP_V59_TEST_SEED:'20261124',
    SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_RC2_ROSA_PROBE:'1',
    SP_VERSION_DEFAULT:'act2autochess', SP_VERSIONS:'act2autochess',SP_COMBAT:'server',
    SP_ASSET_INDEX:'0',SP_STUDIO:'off',SP_FINISH_AFTER:'3'},
    fast:{startRound:'2',autoPlace:true,timerScale:1,combatSpeed:6,
      kits:[['chess_x_weishu_rc1_op_063_a','chess_char_2_17_b','chess_x_weishu_rc1_op_010_b'],
        ['chess_x_weishu_rc1_op_063_b','chess_char_2_17_b','chess_x_weishu_rc1_op_010_b'],
        ['chess_char_4_17_b'],['chess_char_4_17_b']]}});
  for(let n=0;n<4;n++){
    const client=new Client(puppeteer,server.base,'Rosa'+n,{prefix:'v59-rc2-rosa',w:1440,h:900});
    clients.push(client);
    await client.open(); await client.enter(client.label);
  }
  const [host,elite]=clients;
  const firstRoom=await room();
  const start=await Promise.all([host,elite].map(state));
  assert.ok(start.every(s=>s.round===2&&s.phase==='PREP'));
  await ready();
  if(playtest){
    const live=await Promise.all([host,elite].map(async (client,i)=>{
      await client.page.waitForFunction(base=>{
        const pub=globalThis.__SP__?.store.get().match.public;
        const chip=document.querySelector('.bslot[data-bond="ursusShip"]');
        return pub?.phase==='COMBAT' && Number(chip?.innerText.trim().split('\n')[0])>=base+2;
      },{timeout:20000},start[i].layers);
      return await state(client);
    }));
    report.events.push({type:'server-battle-layers-visible',live});
  }
  await thirdRound();
  const after=await Promise.all([host,elite].map(state));
  for(let i=0;i<2;i++){
    assert.ok(after[i].layers>=start[i].layers+2,JSON.stringify({start,after}));
    assert.ok(after[i].text?.includes(String(after[i].layers)),JSON.stringify(after[i]));
  }
  report.events.push({type:'native-settle-and-visible-layers',firstRoom,start,after});
  for(const client of [host,elite]){
    await client.page.reload({waitUntil:'domcontentloaded'});
    await client.page.waitForFunction(()=>Boolean(globalThis.__SP__?.store),{timeout:30000});
    await client.waitFor(s=>s.round===3&&s.phase==='PREP','recovered room',30000);
    await client.page.waitForSelector('[data-bond="ursusShip"]',{timeout:15000});
  }
  const restored=await Promise.all([host,elite].map(state));
  assert.deepEqual(restored.map(e=>e.layers),after.map(e=>e.layers));
  report.events.push({type:'reconnect',restored});
  await ready();
  await Promise.all(clients.map(c=>c.waitFor(s=>s.phase==='RESULT','end old match',60000)));
  for(const client of [...clients].reverse()){
    await client.page.waitForSelector('.settle__next, .settle__back',{timeout:20000});
    if(await client.exists('.settle__next'))await client.click('.settle__next');
    await client.click('.settle__back');
    const leftMatch=await client.waitFor(s=>!s.phase,'returned from result');
    if(leftMatch.room){
      await client.click('.rs-exit');
      await client.click('.modal__actions button','离开',{optional:true,timeout:1000});
    }
    await client.waitFor(s=>!s.room&&!s.phase,'returned to lobby');
  }
  const secondRoom=await room();
  const fresh=await Promise.all([host,elite].map(state));
  assert.notEqual(firstRoom,secondRoom);
  assert.deepEqual(fresh.map(s=>s.layers),start.map(s=>s.layers));
  report.events.push({type:'new-match-initialization',secondRoom,fresh});
  report.passed=true;
} catch(error){
  report.error=error.stack;process.exitCode=1;
} finally {
  fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n'); console.log(JSON.stringify(report));
  await Promise.allSettled(clients.map(c=>c.close()));
  if(server)await server.stop();
}
