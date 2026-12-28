import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(process.env, {SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research',SP_COMBAT:'server'});
const engine = new URL('../运行环境/v59-economy-v2-engine/', import.meta.url);
const load = file => import(new URL(file, engine));
const {makeMatch} = await load('test/match/harness.js');
const {startServer} = await load('server/index.js');
const {TestClient} = await load('test/helpers/wsClient.js');
const {Match} = await load('server/match/Match.js');
const {getData} = await load('server/data.js');
const {buildRecord} = await load('public/js/ui/stats.js');

function enterEndless(m) {
  // Controlled phase fixture: the production boss-clear transition itself is exercised.
  m.round = 14;
  m.phase = 'FINAL_ASSAULT';
  m.finish({victory:true});
  assert.equal(m.round,15);
  assert.equal(m._v54.endlessStarted,true);
}

test('R14 before its boss clear and involuntary removal do not settle as wins', t => {
  for (const involuntary of [false,true]) {
    const h=makeMatch({mode:'solo',seed:6,fake:false}).start();
    t.after(()=>h.m.dispose());
    h.toPrep(1);
    const m=h.m, ps=m.order[0];
    if(involuntary) enterEndless(m);
    else {m.round=14;m.phase='FINAL_ASSAULT';}
    if(!involuntary)m.settleEndlessRetirement(ps.playerId);
    m.onLeave(ps.playerId);
    assert.equal(h.lastTo(ps.playerId,'m.result'),null);
    assert.equal(m.outcome.victory,false);
    assert.equal(ps._weishuEndlessRetired,undefined);
  }
});

test('native solo retirement records the completed rounds and stops the next Boss loop', t => {
  const h=makeMatch({mode:'solo',seed:6,fake:false}).start();
  t.after(()=>h.m.dispose());
  h.toPrep(1);
  const m=h.m, ps=m.order[0];
  enterEndless(m);
  m.startRound(21);
  m.phase='FINAL_ASSAULT';
  m.settleEndlessRetirement(ps.playerId);
  m.settleEndlessRetirement(ps.playerId);
  const result=h.lastTo(ps.playerId,'m.result');
  assert.equal(h.allTo(ps.playerId,'m.result').length,1);
  assert.equal(result.roundsPassed,20);
  assert.equal(result.players[0].victory,true);
  assert.equal(buildRecord(result,{myId:ps.playerId}).players[0].victory,true);
  m.onLeave(ps.playerId);
  assert.equal(m.ended,true);
  assert.equal(m.round,21);
  assert.equal(m.outcome.reason,'endless-retired');
});

test('four real websocket clients can retire individually while the remaining seats continue', async t => {
  class RealMatch extends Match { constructor(o){super({...o,timerScale:1,clientCombat:false});} }
  const errors=[];
  const srv=await startServer({port:0,host:'127.0.0.1',MatchClass:RealMatch,seedFn:()=>6,log:{info(){},warn(){},debug(){},error(...a){errors.push(a.map(String).join(' '));}}});
  const clients=[];
  t.after(async()=>{for(const c of clients)await c.terminate().catch(()=>{});await srv.close();});
  for(let i=0;i<4;i++){
    const c=await TestClient.connect('ws://127.0.0.1:'+srv.port+'/ws');
    const welcome=await c.hello('Retire'+i);c.id=welcome.playerId;clients.push(c);
  }
  const ok=async(c,msg)=>{const r=await c.request(msg);assert.equal(r.t,'ok',JSON.stringify(r));return r;};
  const [a,...others]=clients;
  await ok(a,{t:'room.create',mode:'coop',difficulty:'NORMAL'});
  const state=await a.waitFor('room.state');
  for(const c of others){await ok(c,{t:'room.join',code:state.code});await ok(c,{t:'room.ready',ready:true});}
  await ok(a,{t:'room.start'});
  for(const c of clients)await c.waitFor('m.public',p=>p.phase==='INFO_CHECK');
  for(const c of clients)await ok(c,{t:'g.infoReady'});
  const pending=new Map(clients.map(c=>[c.id,c]));
  const data=getData();
  while(pending.size){
    const frame=await a.waitFor('m.public',p=>p.phase==='BAND_DRAFT'&&pending.has(p.draft?.turn));
    const used=new Set(Object.values(frame.draft.picks));
    const band=Object.values(data.bands).find(b=>(!Array.isArray(b.modeTypeList)||b.modeTypeList.includes('MULTI'))&&!used.has(b.bandId));
    assert.ok(band);
    await ok(pending.get(frame.draft.turn),{t:'g.band',bandId:band.bandId});
    pending.delete(frame.draft.turn);
  }
  await a.waitFor('m.public',p=>p.phase==='PREP'&&p.round===1,15000);
  const m=srv.lobby.getRoom(state.code).match;
  enterEndless(m);
  for(let i=0;i<clients.length;i++){
    const c=clients[i];
    if(i===2){m.round=18;m.phase='SETTLE';}
    const completed=i<2?14:18;
    await ok(c,{t:i%2?'room.leave':'g.leave'});
    const result=await c.waitFor('m.result',p=>p.reason==='endless-retired');
    assert.equal(result.roundsPassed,completed);
    const own=result.players.find(p=>p.playerId===c.id);
    assert.equal(own.victory,true);
    const local=buildRecord(result,{myId:c.id});
    assert.equal(local.end,'settled');
    assert.equal(local.roundsPassed,completed);
    assert.equal(local.players.find(p=>p.playerId===c.id).victory,true);
    assert.equal(c.log.filter(p=>p.t==='m.result').length,1);
    assert.equal(clients.slice(i+1).every(other=>!other.log.some(p=>p.t==='m.result')),true);
    if(i<3){assert.equal(m.ended,false);assert.equal(m.alivePlayers().length,3-i);}
  }
  assert.equal(m.outcome.reason,'endless-retired');
  assert.equal(m.ended,true);
  assert.deepEqual(errors,[]);
});

