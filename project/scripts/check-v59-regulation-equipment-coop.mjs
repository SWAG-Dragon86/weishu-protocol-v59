import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync,writeFileSync } from 'node:fs';

process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const engine=new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/',import.meta.url);
const {Client,startRealServer}=await import(new URL('test/e2e/client.mjs',engine));
const puppeteer=createRequire(new URL('package.json',engine))('puppeteer-core');
const items=Object.values(JSON.parse(readFileSync(new URL('data/items.json',engine))));
const record=(name,golden=false)=>items.find(row=>row.name===name && row.isGolden===golden) ??
  items.find(row=>row.name===name);
const fixtures=[
  {give:[record('天马之枪'),record('天马之盔')],wear:[record('天马之耀')]},
  {give:[record('不退者之盾'),record('不退者力场')],wear:[record('不退者卫护系统')]},
  {give:[record('聚合急救箱'),record('莱塔尼亚小鼓')],wear:[record('聚合急救箱'),record('莱塔尼亚小鼓')]},
  {give:[record('M3茧甲',true),record('M3茧甲',true)],wear:[record('M3茧甲',true),record('M3茧甲',true)]},
];
const server=await startRealServer({
  fast:{startRound:1,autoPlace:true,level:6,chess:['chess_char_6_19_a'],timerScale:0.75,combatSpeed:2},
  env:{
    SP_RC3_EQUIPMENT_FIXTURE:JSON.stringify(fixtures.map(row=>row.give.map(item=>item.id))),
    SP_TEST_MODE:'1',SP_VERSIONS:'act2autochess',SP_VERSION_DEFAULT:'act2autochess',
    SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research',
    SP_V59_TEST_SEED:'6',SP_COMBAT:'server',SP_ASSET_INDEX:'0',SP_STUDIO:'off',
  },
});
const clients=Array.from({length:4},(_,i)=>new Client(puppeteer,server.base,'Gear '+(i+1),{w:1200,h:800}));
const [host,...guests]=clients;
const ask=(client,type,args={})=>client.page.evaluate((t,b)=>globalThis.__SP__.net.request(t,b),type,args);
const privateView=client=>client.page.evaluate(()=>globalThis.__SP__.store.get().match.private);
const waitPage=(client,f,...args)=>client.page.waitForFunction(f,{timeout:20000},...args);
const report=[];
try {
  await host.open('?render=fallback&lang=zh');
  await host.enter(host.label);
  await ask(host,'room.create',{mode:'coop',difficulty:'NORMAL',test:true});
  const {room}=await host.waitFor(state=>state.room?.code,'host room');
  for(const client of guests) {
    await client.open('?render=fallback&lang=zh');
    await client.enter(client.label);
    await ask(client,'room.join',{code:room.code,testAck:true});
    await client.waitFor(state=>state.room?.code===room.code,'guest room');
    await ask(client,'room.ready',{ready:true});
  }
  await ask(host,'room.start');
  await Promise.all(clients.map(async client=>{
    await client.waitFor(state=>state.phase==='INFO_CHECK','briefing');
    await ask(client,'g.infoReady');
  }));
  const drafted=new Set();
  const deadline=Date.now()+30000;
  while(drafted.size<4) {
    const states=await Promise.all(clients.map(client=>client.st()));
    const turn=states.findIndex(state=>state.phase==='BAND_DRAFT' && state.draft?.turn===state.me && !drafted.has(state.me));
    if(turn<0) {
      if(states.every(state=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(state.phase)))break;
      if(Date.now()>deadline)throw Error('No player could draft');
      await new Promise(resolve=>setTimeout(resolve,120));
      continue;
    }
    await clients[turn].click('.dband:not(.is-taken)');
    await clients[turn].click('.draft-detail__btns .btn--primary','确认选择');
    drafted.add(states[turn].me);
  }
  await Promise.all(clients.map(async(client,i)=>{
    const state=await client.waitFor(s=>['CUSTOM_CHECK','BATTLE_CHECK','PREP'].includes(s.phase),'before prep');
    if(state.phase==='CUSTOM_CHECK')await ask(client,'g.diyBring',{slots:[]});
    await client.waitFor(s=>s.phase==='PREP' && s.board>0,'operator on board');
    const {wear,give}=fixtures[i];
    const ids=wear.map(item=>item.id).sort();
    await waitPage(client,expected=>{
      const temp=globalThis.__SP__.store.get().match.private.temp.filter(Boolean);
      return expected.every(id=>temp.filter(p=>p.id===id).length===expected.filter(key=>key===id).length);
    },ids);
    const prep=await privateView(client);
    const carrier=prep.board.find(piece=>piece.id==='chess_char_6_19_a');
    const gear=prep.temp.filter(piece=>piece && ids.includes(piece.id));
    assert.equal(gear.length,ids.length);
    if(give.length>wear.length)assert.ok(give.every(item=>!prep.temp.some(piece=>piece?.id===item.id)));
    for(const piece of gear)await ask(client,'g.equip',{itemUid:piece.uid,targetUid:carrier.uid});
    await waitPage(client,(uid,expected)=>{
      const op=globalThis.__SP__.store.get().match.private.board.find(piece=>piece.uid===uid);
      return JSON.stringify(op?.items.map(piece=>piece.id).sort())===JSON.stringify(expected);
    },carrier.uid,ids);
    if(ids.length===1){
      const selector=`.ff-piece[data-uid="${carrier.uid}"]`;
      await waitPage(client,sel=>document.querySelectorAll(sel+' .ff-piece__items i').length===1,selector);
    }
    report[i]={seat:i,player:(await client.st()).me,unitUid:carrier.uid,gear:ids,equipment:wear.map(item=>item.name)};
  }));

  const rejoin=guests.at(-1);
  const before=report.at(-1);
  await rejoin.page.reload({waitUntil:'domcontentloaded'});
  await waitPage(rejoin,({player,unitUid,gear})=>{
    const state=globalThis.__SP__?.store.get();
    if(state?.me?.playerId!==player || state?.match?.public?.phase!=='PREP')return false;
    const op=state.match.private?.board?.find(piece=>piece.uid===unitUid);
    return JSON.stringify(op?.items.map(piece=>piece.id).sort())===JSON.stringify(gear);
  },before);

  await Promise.all(clients.map(async client=>{
    await client.page.evaluate(()=>{
      const capture=globalThis.__equipmentBattle={units:[],frames:[]};
      globalThis.__SP__.net.on('m.field',field=>{
        if(field.live && !field.prep)for(const unit of field.units)capture.units.push({fieldId:field.fieldId,unit});
      });
      globalThis.__SP__.net.on('b.ev',frame=>{
        for(const [type,unit] of frame.ev)if(type==='spawn')capture.units.push({fieldId:frame.fieldId,unit});
      });
      globalThis.__SP__.net.on('b.snap',frame=>capture.frames.push(frame));
    });
    const view=await privateView(client);
    if(view.personalChoice)await ask(client,'g.choice',{choiceId:view.personalChoice.id,idx:0});
    await ask(client,'g.ready',{ready:true});
  }));
  await Promise.all(clients.map(async(client,i)=>{
    await waitPage(client,({unitUid,gear,player})=>{
      const events=globalThis.__equipmentBattle;
      return events.units.some(({unit,fieldId})=>unit.uid===unitUid && unit.ownerId===player &&
        JSON.stringify(unit.items?.map(x=>x?.id??x).sort())===JSON.stringify(gear) &&
        events.frames.some(frame=>frame.fieldId===fieldId && frame.units.some(row=>row[0]===unit.id)));
    },report[i]);
    report[i].nativeFrames=await client.page.evaluate(()=>globalThis.__equipmentBattle.frames.length);
    await client.waitFor(state=>state.phase==='PREP' && state.round===2,'second-round prep');
    assert.deepEqual(client.problems,[]);
  }));
  const result={seats:report,reconnect:true,nextRound:2};
  writeFileSync(new URL('../reports/v59-rc3-human-playtest/regulation-equipment-coop.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
} catch(error) {
  const battle=await Promise.all(clients.map(client=>client.page?.evaluate(()=>{
    const events=globalThis.__equipmentBattle;
    return events && {units:events.units.filter(row=>row.unit.kind==='op').slice(0,8),frames:events.frames.length};
  }).catch(()=>null)));
  console.error(JSON.stringify({states:await Promise.all(clients.map(client=>client.page?client.st().catch(()=>null):null)),
    captured:report,battle,problems:clients.map(client=>client.problems),logs:server.logs.slice(-20)}));
  throw error;
} finally {
  await Promise.all(clients.map(client=>client.close()));
  await server.stop();
}
