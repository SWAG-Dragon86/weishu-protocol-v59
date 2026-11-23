import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSSOT,auditSSOT} from '../src/ssot.mjs';
import {makeCatalog,ResearchPool,MODES,saleMultiplier} from '../src/v531-dynamic-pool.mjs';
import {EXPERIMENT,simulateTeam,SCENARIOS} from '../src/v531-economy-sim.mjs';
const d=loadSSOT();
const source={cards:d.cards.cards,covenants:d.covenants.major,rules:d.rules};
const catalog=makeCatalog(source.cards);
const player=(normals={},elites=[])=>({shopLevel:6,normals:new Map(Object.entries(normals)),elites:new Set(elites),saleBoost:new Set()});

test('V5.0 canonical data lock unaffected by research policy',()=>{
  assert.equal(auditSSOT(undefined,{checkLock:true}).ok,true);
  assert.equal(source.rules.economy.endlessFreeRefreshFromRound,15);
});
test('holding zero, one, two normals or one elite does not change drawing weight',()=>{
  const pool=new ResearchPool(catalog,'C_SALE_FEEDBACK');
  const card=catalog.get('灵知');
  const weights=[player(),player({'灵知':1}),player({'灵知':2}),player({},['灵知'])].map(p=>pool.weight(card,p));
  assert.ok(weights.every(x=>x===weights[0]));
});
test('sale feedback is seller-only, positive, nonstacking and cleared by purchase',()=>{
  const pool=new ResearchPool(catalog,'C_SALE_FEEDBACK',{dynamic:{base:1,soldBonus:1.05,minWeight:0.2}});
  const a=player({'灵知':1}),b=player({'灵知':1}),card=catalog.get('灵知');
  const pre=pool.weight(card,a);
  pool.sale('灵知',a);
  assert.equal(pool.weight(card,a),pre*1.05);
  assert.equal(pool.weight(card,b),pre);
  pool.sale('灵知',a);
  assert.equal(pool.weight(card,a),pre*1.05);
  pool.purchase('灵知',a);
  assert.equal(pool.weight(card,a),pre);
  assert.equal(pool.weight(card,b),pre);
});
test('holding no change and sale feedback raises actual probability, not absolute +5 percentage points',()=>{
 const pool=new ResearchPool(catalog,'C_SALE_FEEDBACK');
 const p=player({'灵知':2}),base=pool.probability('灵知',p);
 assert.equal(base,pool.probability('灵知',player()));
 pool.sale('灵知',p);
 const boosted=pool.probability('灵知',p);
 assert.ok(boosted>base&&boosted<base+0.05);
});
test('finite reference and infinite fixed stock remain unchanged in prior research module',()=>{
 const f=new ResearchPool(catalog,'A_FINITE_REFERENCE'),b=new ResearchPool(catalog,'B_INFINITE_FIXED');
 const a=f.pool.get('灵知').left;
 f.purchase('灵知');b.purchase('灵知');
 assert.equal(f.pool.get('灵知').left,a-1);
 assert.equal(b.pool.get('灵知').left,a);
 f.sale('灵知');assert.equal(f.pool.get('灵知').left,a);
});
test('all policies remain deterministic with common 5-free round-15 schedule',()=>{
 for(const mode of MODES){
  const args={freeRefreshes:5,stressSale:true};
  const a=simulateTeam(20261118,mode,'S1_FOUR_KJERAG',source,args);
  assert.deepEqual(a,simulateTeam(20261118,mode,'S1_FOUR_KJERAG',source,args));
  assert.ok(a.elitesTotal<=32&&a.elitesTotal>=0);
  assert.equal(a.players.length,4);
  for(const p of a.players){
   assert.equal(p.refreshAudit.length,30);
   assert.ok(p.refreshAudit.every(x=>x.free>=0 && x.free<=5 && (x.round<15?x.free===0:true)));
  }
 }
});
test('round 15 gets free quota immediately; 5-free cap then paid',()=>{
 const r=simulateTeam(20261118,'B_INFINITE_FIXED','S1_FOUR_KJERAG',source,{freeRefreshes:5});
 const a=r.players[0].refreshAudit;
 assert.ok(a.every(x=>x.round>=15||x.free===0));
 assert.ok(a.some(x=>x.round===15&&x.free>0));
 assert.ok(a.some(x=>x.round>=15 && x.paid>0));
 assert.equal(a.filter(x=>x.round===15).length,1);
});
test('no sales makes dynamic sale policy exactly equal infinite fixed, across multiple scenes',()=>{
 for(const scenario of Object.keys(SCENARIOS)){
  for(const seed of [11,20261118]){
   const fixed=simulateTeam(seed,'B_INFINITE_FIXED',scenario,source,{stressSale:false,freeRefreshes:5});
   const dynamic=simulateTeam(seed,'C_SALE_FEEDBACK',scenario,source,{stressSale:false,freeRefreshes:5});
   // Only the explicit mode label is intentionally different.
   dynamic.mode=fixed.mode;
   assert.deepEqual(dynamic,fixed);
  }
 }
});
test('controlled legal sale has refund, sale event, and reacquisition tracking',()=>{
 const r=simulateTeam(20261118,'C_SALE_FEEDBACK','S1_FOUR_KJERAG',source,{stressSale:true});
 assert.ok(r.sales>0);
 assert.ok(r.reacquiredAfterSale>=0&&r.reacquiredAfterSale<=r.sales);
 assert.equal(r.players.reduce((x,p)=>x+p.sales.length,0),r.sales);
 assert.ok(r.players.every(p=>p.sales.every(x=>x.repurchaseRound===null||x.repurchaseRound>=x.round)));
});
test('invalid free quota, start round and multiplier fail before simulation',()=>{
 assert.throws(()=>simulateTeam(1,'C_SALE_FEEDBACK','S1_FOUR_KJERAG',source,{freeRefreshes:13}),/invalid free quota/);
 assert.throws(()=>simulateTeam(1,'C_SALE_FEEDBACK','S1_FOUR_KJERAG',source,{freeFromRound:16}),/conflicts/);
 assert.throws(()=>simulateTeam(1,'C_SALE_FEEDBACK','S1_FOUR_KJERAG',source,{soldBonus:0.95}),/invalid sale multiplier/);
 assert.throws(()=>saleMultiplier({},'灵知'),/missing player sale state/);
});
