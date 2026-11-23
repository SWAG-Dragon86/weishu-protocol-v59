import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installNativeDynamicEconomy, weightsFor, weightedProbability} from '../src/v533-native-economy.mjs';

function mockMatch(){
 const entries=new Map([['A',{cap:10,left:10,tier:6}],['B',{cap:10,left:10,tier:6}],['C',{cap:20,left:20,tier:4}]]);
 const pool={entries,
  roll(rng,opts={}){const list=[...entries].filter(([id,e])=>e.left>0&&e.tier<=(opts.maxTier??6));return list.length?list[Math.floor(rng()*list.length)][0]:null;},
  take(id,n=1,{overdraw=false}={}){const e=entries.get(id);if(!e)return 0;const k=overdraw?Math.floor(n):Math.min(e.left,Math.floor(n));e.left-=k;return k;},
  give(id,n=1){const e=entries.get(id);if(!e)return 0;const k=Math.min(e.cap-e.left,Math.floor(n));e.left+=k;return k;},
  left(id){return Math.max(0,entries.get(id)?.left??0);},
  tierShares(maxTier){return {6:1}}};
 const m={pool,round:1,order:[]};
 for(let i=0;i<4;i++){
  const p={playerId:`p${i}`,m,shop:{freeRefreshes:0,slots:[]},cards:[],funds:50,
   gd:{baseIdOf:id=>id,refreshPrice:1},
   rollShop(){this.shop.slots=[{kind:'chess',id:pool.roll(()=>0.4,{maxTier:6}),sold:false}];},
   startRound(r){this.rollShop();return r;},
   refresh(){if(this.shop.freeRefreshes>0)this.shop.freeRefreshes--;
     else{if(this.funds<1)return {error:'NO_FUNDS'};this.funds--;}
     this.rollShop();return {ok:true};},
   find(uid){const piece=this.cards.find(x=>x.uid===uid);return piece?{piece}:null;},
   sell(uid){const found=this.find(uid);if(!found)return {error:'BAD_TARGET'};
     this.cards=this.cards.filter(x=>x.uid!==uid);pool.give(found.piece.id,1);this.funds++;return {ok:true};},
   buy(idx){const slot=this.shop.slots[idx];if(!slot||slot.sold)return {error:'SOLD_OUT'};
     if(this.funds<1)return {error:'NO_FUNDS'};
     const n=pool.take(slot.id,1,{overdraw:true});if(n<1)return {error:'SOLD_OUT'};
     this.cards.push({uid:i*100+this.cards.length+1,kind:'chess',id:slot.id});slot.sold=true;this.funds--;return {ok:true};}
  };m.order.push(p);
 }
 return m;
}

test('V533 ledger: 12 copies from a 10-copy pool preserve signed native accounting',()=>{
 const m=mockMatch(), pool=m.pool;const originalTake=pool.take,originalGive=pool.give,originalLeft=pool.left;
 const api=installNativeDynamicEconomy(m);
 assert.equal(api.installed,4);
 for(const ps of m.order)for(let k=0;k<3;k++){
  ps.shop.slots=[{kind:'chess',id:'A',sold:false}];assert.equal(ps.buy(0).ok,true);
 }
 const held=m.order.reduce((s,ps)=>s+ps.cards.filter(c=>c.id==='A').length,0);
 assert.equal(held,12);assert.equal(pool.entries.get('A').left,-2);
 assert.equal(pool.entries.get('A').left+held,pool.entries.get('A').cap);
 // left() remains native, clamped, and does not govern infinite research rolls.
 assert.equal(pool.left('A'),0);
 assert.ok(api.probability(m.order[0],'A',{maxTier:6})>0);
 const x=m.order[0].cards[0];assert.equal(m.order[0].sell(x.uid).ok,true);
 const heldAfter=m.order.reduce((s,ps)=>s+ps.cards.filter(c=>c.id==='A').length,0);
 assert.equal(pool.entries.get('A').left+heldAfter,10);
 assert.equal(pool.entries.get('A').left,-1);
 api.uninstall();assert.equal(pool.take,originalTake);assert.equal(pool.give,originalGive);assert.equal(pool.left,originalLeft);
});

test('Holding ordinary or elite (without selling) cannot alter base shop weight',()=>{
 const m=mockMatch(),api=installNativeDynamicEconomy(m);const ps=m.order[0],id='A';
 const p0=api.probability(ps,id);
 ps.cards.push({uid:999,kind:'chess',id:'A'},{uid:1000,kind:'chess',id:'A_b'});
 assert.equal(api.probability(ps,id),p0);
 assert.equal(m.pool.entries.get('A').cap,10);
 api.uninstall();
});

test('Seller-specific +5%, repeated sales do not compound; a legitimate re-buy clears boost',()=>{
 const m=mockMatch(),api=installNativeDynamicEconomy(m);const a=m.order[0],b=m.order[1];
 const p0=api.probability(a,'A');const friend=api.probability(b,'A');
 a.shop.slots=[{kind:'chess',id:'A',sold:false}];assert.equal(a.buy(0).ok,true);
 assert.equal(api.probability(a,'A'),p0);
 assert.equal(a.sell(a.cards[0].uid).ok,true);
 const p1=api.probability(a,'A');assert.ok(p1>p0);assert.equal(api.probability(b,'A'),friend);
 // A boost stays at exactly 1.05 for this base id, independent of the number of sales.
 a.shop.slots=[{kind:'chess',id:'A',sold:false}];assert.equal(a.buy(0).ok,true);
 assert.equal(api.probability(a,'A'),p0);
 assert.equal(a.sell(a.cards[0].uid).ok,true);assert.equal(api.probability(a,'A'),p1);
 assert.equal(a.sell(404040).error,'BAD_TARGET');assert.equal(api.probability(a,'A'),p1);
 api.uninstall();
});

test('Native static weights stay constant even with negative ledger',()=>{
 const m=mockMatch(),api=installNativeDynamicEconomy(m);
 const a=api.probability(m.order[0],'A');m.pool.take('A',14);assert.equal(m.pool.entries.get('A').left,-4);
 assert.equal(api.probability(m.order[0],'A'),a);
 const weights=weightsFor(m.pool,{maxTier:6});assert.equal(weights.find(x=>x.id==='A').weight,10);
 api.uninstall();
});

test('Each player gets five free refreshes from round 15 and unused charges do not carry over',()=>{
 const m=mockMatch(),api=installNativeDynamicEconomy(m);const a=m.order[0],b=m.order[1];
 for(const ps of m.order){ps.startRound(14);assert.equal(ps.shop.freeRefreshes,0);
  for(let j=0;j<3;j++)assert.equal(ps.refresh().ok,true);
  ps.startRound(15);assert.equal(ps.shop.freeRefreshes,5);}
 // Only 2 spent this round: the remaining 3 expire before the following round's 5 charges.
 for(let j=0;j<2;j++)a.refresh();assert.equal(a.shop.freeRefreshes,3);
 a.startRound(16);assert.equal(a.shop.freeRefreshes,5);
 for(let j=0;j<5;j++){const f=a.funds;assert.equal(a.refresh().ok,true);assert.equal(a.funds,f);}
 const f=a.funds;assert.equal(a.refresh().ok,true);assert.equal(a.funds,f-1);
 assert.equal(b.shop.freeRefreshes,5);
 api.uninstall();
});

test('Additional native free charges remain after V5.3.3 quota reset',()=>{
 const m=mockMatch(),api=installNativeDynamicEconomy(m),p=m.order[0];
 p.shop.freeRefreshes=2;p.startRound(15);assert.equal(p.shop.freeRefreshes,7);
 p.startRound(16);assert.equal(p.shop.freeRefreshes,7);api.uninstall();
});

test('Disabled adapter never modifies vanilla Match methods or probabilities; no double install',()=>{
 const m=mockMatch(),roll=m.pool.roll;const ps=m.order[0],refresh=ps.refresh;
 const api=installNativeDynamicEconomy(m);
 assert.throws(()=>installNativeDynamicEconomy(m),/already installed/);
 api.uninstall();assert.equal(m.pool.roll,roll);assert.equal(ps.refresh,refresh);
 const api2=installNativeDynamicEconomy(m);api2.uninstall();
});
