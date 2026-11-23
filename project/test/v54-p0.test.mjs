import test from 'node:test';
import assert from 'node:assert/strict';
import {installWeishuV54,v54Probability,v54Weights} from '../src/weishu-v54-native.mjs';

function fake(){
  const records=[['a',{cap:10,left:10,tier:1}],['b',{cap:10,left:10,tier:1}],['c',{cap:10,left:10,tier:2}]];
  const pool=()=>({entries:new Map(structuredClone(records)),
    roll(rng){return this.entries.keys().next().value},
    take(id,n=1,{overdraw=false}={}){const e=this.entries.get(id);if(!e)return 0;
      const k=overdraw?n:Math.min(Math.max(0,e.left),n);e.left-=k;return k;},
    give(id,n=1){const e=this.entries.get(id);if(!e)return 0;const k=Math.min(n,e.cap-e.left);e.left+=k;return k;},
    tierShares(){return {1:1}}});
  const ps=number=>({playerId:`p${number}`,shop:{freeRefreshes:0,slots:[{kind:'chess',id:'a'}]},funds:50,
    gd:{baseIdOf:id=>id},_pieces:[{uid:number+1,kind:'chess',id:'a'}],
    rollShop(){return this.m.pool.roll(()=>0.4,{maxTier:2})},
    startRound(r){this.round={refreshes:0};},
    refresh(){if(this.shop.freeRefreshes>0)this.shop.freeRefreshes--;else this.funds--;
      this.rollShop();return {ok:true};},
    sell(uid){const i=this._pieces.findIndex(p=>p.uid===uid);if(i<0)return {error:'BAD_TARGET'};
      this._pieces.splice(i,1);return {ok:true};},
    find(uid){const piece=this._pieces.find(p=>p.uid===uid);return piece?{piece}:null;},
    buy(i){if(!this.shop.slots[i]||this.funds<1)return {error:'BAD_TARGET'};
      this.funds--;this._pieces.push({kind:'chess',id:this.shop.slots[i].id,uid:this.playerId+'new'});return {ok:true};},
    pushRewardOffer(){return this.m.pool.roll(()=>0.4,{tier:1})}});
  const p=[ps(0),ps(1)];
  const m={pool:pool(),order:p,phase:'PREP',round:14,
    factions:{schedule:{picks:Array.from({length:16},(_,i)=>i?{round:i,type:i===13?'ELITE':'SPECIAL'}:null)}},
    gd:{hiddenRound:15,roundCfg(r){return {r}},baseEnemyScale(r){return {r}}},
    sched:{now:()=>11},log:{info(){}},BattleClass:class FakeBattle{constructor(o){this.opts=o;}result(){return {reason:'cleared',time:3}}},
    publicView(){return {round:this.round}},startRound(r){this.round=r;this.phase='ROUND_START';for(const x of this.order)x.startRound(r)},
    finish(o){this.ended=true;this.final=o;return o},dispatch(){return null},handle(){return {ok:true}},reportError(){this.errorCount++},
    errorCount:0};
  for(const x of p)x.m=m;
  return {m,p,pool};
}

test('held normal and elite cannot change shop weight',()=>{
  const {m,p}=fake();const api=installWeishuV54(m);
  const first=api.probability(p[0],'a',{maxTier:2});
  p[0]._pieces.push({id:'a',kind:'chess'},{id:'a',kind:'chess',golden:true});
  assert.equal(api.probability(p[0],'a',{maxTier:2}),first);
  assert.equal(first,1/3);
  api.uninstall();
});
test('sale seller only +5%, no stacking, rebuy resets; failed sale no boost',()=>{
  const {m,p}=fake();const api=installWeishuV54(m),a=p[0],b=p[1],before=api.probability(a,'a',{maxTier:2});
  assert.equal(a.sell(1234).error,'BAD_TARGET');assert.equal(api.probability(a,'a',{maxTier:2}),before);
  assert.equal(a.sell(1).ok,true);
  assert.ok(api.probability(a,'a',{maxTier:2})>before);
  assert.equal(api.probability(b,'a',{maxTier:2}),before);
  const boosted=api.probability(a,'a',{maxTier:2});
  a._pieces.push({uid:44,kind:'chess',id:'a'});a.sell(44);
  assert.equal(api.probability(a,'a',{maxTier:2}),boosted,'second sale must not stack');
  assert.equal(a.buy(0).ok,true);assert.equal(api.probability(a,'a',{maxTier:2}),before);
  assert.equal(api.sales.filter(x=>x.action==='sell').length,2);api.uninstall();
});
test('native signed stock ledger overdraws while preserving copy identity',()=>{
  const {m}=fake();const api=installWeishuV54(m),entry=m.pool.entries.get('a');
  assert.equal(m.pool.take('a',12),12);
  assert.equal(entry.left,-2);assert.equal(entry.left+12,entry.cap);
  assert.equal(m.pool.give('a',12),12);assert.equal(entry.left,10);
  api.uninstall();assert.equal(m.pool.take('a',12),10);
});
test('pool rebuild remains infinite and sale boost follows the player',()=>{
  const {m,p,pool}=fake();const api=installWeishuV54(m);
  p[0].sell(1);const old=m.pool;
  m.pool=pool();assert.notEqual(m.pool,old);
  assert.ok(api.probability(p[0],'a',{maxTier:2})>api.probability(p[1],'a',{maxTier:2}));
  assert.equal(m.pool.take('a',12),12);
  api.uninstall();assert.equal(m.pool.take('a',12),0,'remaining balance after uninstall is still negative');
});
test('R15 grants five base free, R16 expires unused quota, trait-free charges remain intact',()=>{
  const {m,p}=fake();const api=installWeishuV54(m),ps=p[0];
  ps.startRound(14);assert.equal(ps._v54FreeBase,0);
  ps.shop.freeRefreshes=2; // Native effect grant before R15
  ps.startRound(15);assert.equal(ps._v54FreeBase,5);assert.equal(ps.shop.freeRefreshes,7);
  const gold=ps.funds;ps.refresh();assert.equal(ps._v54FreeBase,4);assert.equal(ps.funds,gold);
  ps.startRound(16);assert.equal(ps._v54FreeBase,5);assert.equal(ps.shop.freeRefreshes,7,'2 external +5 new base, old base expires');
  for(let j=0;j<5;j++)ps.refresh();
  assert.equal(ps._v54FreeBase,0);assert.equal(ps.shop.freeRefreshes,2);
  ps.refresh();ps.refresh();assert.equal(ps.funds,gold);
  ps.refresh();assert.equal(ps.funds,gold-1);
  const snap=api.audit();assert.ok(snap.players[0].freeLedger.some(x=>x.expired===4));
  api.uninstall();
});
test('native Boss R14 victory enters endless R15; a defeat stays defeat',()=>{
  for(const victory of [true,false]){
    const {m}=fake(),api=installWeishuV54(m);m.phase='FINAL_ASSAULT';m.bossPool={hp:victory?0:20};
    m.finish({victory,reason:victory?'victory':'defeat'});
    if(victory){assert.equal(m.round,15);assert.equal(m.phase,'ROUND_START');assert.equal(m.gd.hiddenRound,null);
      assert.equal(m.gd.roundCfg(15).r,13);assert.equal(m.publicView().weishuEndlessActive,true);
      assert.ok(api.trace.some(x=>x.t==='boss14-cleared-enter-endless'));}
    else {assert.equal(m.ended,true);assert.equal(m.round,14);}
    api.uninstall();
  }
});
test('endless normal waves get a legal faction pick after the original 15-slot schedule',()=>{
  const {m}=fake(),api=installWeishuV54(m);
  m.phase='FINAL_ASSAULT';m.finish({victory:true,reason:'victory'});
  assert.equal(m.factions.schedule.picks[15].type,'ELITE');
  m.startRound(17);
  assert.equal(m.factions.schedule.picks[17].type,'ELITE');
  assert.equal(m.factions.schedule.picks[17].round,17);
  api.uninstall();
});
test('hidden core path reaches 16, preserving its R15 boss while active',()=>{
  const {m}=fake(),api=installWeishuV54(m);
  m.round=15;m.phase='HIDDEN_CORE';assert.equal(m.gd.hiddenRound,15);assert.equal(m.gd.roundCfg(15).r,15);
  m.finish({victory:true,hiddenCleared:false,reason:'victory'});
  assert.equal(m.round,16);assert.equal(m.gd.hiddenRound,null);
  assert.ok(api.trace.some(x=>x.t==='hidden-core-finished-enter-endless'));
  api.uninstall();
});
test('FakeBattle actually counted and never mislabeled as native Boss',()=>{
  const {m}=fake(),api=installWeishuV54(m);
  const b=new m.BattleClass({kind:'boss',fieldId:'x'});assert.equal(b.result().reason,'cleared');
  const a=api.audit();assert.equal(a.stats.fakeServerConstructed,1);assert.equal(a.stats.nativeServerConstructed,0);
  assert.equal(a.stats.fakeResultCalls,1);assert.equal(a.fights[0].battleType,'boss');
  m.handle('p0',{t:'b.result'});assert.equal(api.audit().stats.clientReportsAccepted,1);
  api.uninstall();
});
test('original player and Match methods restored on uninstall',()=>{
  const {m,p}=fake();const original=m.finish,oldRoll=m.pool.roll,oldStart=p[0].startRound;
  const api=installWeishuV54(m);api.uninstall();
  assert.equal(m.finish,original);assert.equal(m.pool.roll,oldRoll);assert.equal(p[0].startRound,oldStart);
  assert.equal(m.gd.hiddenRound,15);assert.equal(m._v54,undefined);
});


test('R15 refresh trait grants an extra free click during five base clicks, sixth must be free',()=>{
  const {m,p}=fake();const api=installWeishuV54(m),ps=p[0];
  ps.startRound(15);
  const nativeRoll=ps.rollShop.bind(ps);
  let draws=0;
  ps.rollShop=function(...args){
    const value=nativeRoll(...args);
    if(++draws===5)this.shop.freeRefreshes+=1; // onRefresh trait adds a new free charge
    return value;
  };
  const startFunds=ps.funds;
  for(let i=0;i<5;i++){
    assert.equal(ps.refresh().ok,true);
    assert.equal(ps._v54FreeBase,4-i);
    assert.equal(ps.funds,startFunds);
  }
  assert.equal(ps._v54FreeBase,0);
  assert.equal(ps.shop.freeRefreshes,1,'extra free charge must not be lost');
  assert.equal(ps.refresh().ok,true,'the sixth native refresh succeeds');
  assert.equal(ps.funds,startFunds,'the sixth click uses the extra charge, not funds');
  assert.equal(api.audit().players[0].freeLedger.at(-1).source,'external');
  assert.equal(ps.refresh().ok,true);
  assert.equal(ps.funds,startFunds-1,'only the seventh click is paid');
  assert.equal(api.audit().players[0].freeLedger.at(-1).source,'paid');
  api.uninstall();
});
test('R15 external-free charge generated mid-refresh is carried into R16, base is reset',()=>{
  const {m,p}=fake();const api=installWeishuV54(m),ps=p[0];
  ps.startRound(15);
  const nativeRoll=ps.rollShop.bind(ps);
  let draws=0;
  ps.rollShop=function(...args){
    const value=nativeRoll(...args);
    if(++draws===3)this.shop.freeRefreshes+=2;
    return value;
  };
  for(let i=0;i<5;i++)ps.refresh();
  assert.equal(ps._v54FreeBase,0);
  assert.equal(ps.shop.freeRefreshes,2);
  ps.startRound(16);
  assert.equal(ps._v54FreeBase,5);
  assert.equal(ps.shop.freeRefreshes,7);
  const cash=ps.funds;
  for(let i=0;i<7;i++)ps.refresh();
  assert.equal(ps.funds,cash,'both external and five new base clicks are free');
  assert.equal(ps._v54FreeBase,0);
  assert.equal(ps.shop.freeRefreshes,0);
  api.uninstall();
});
