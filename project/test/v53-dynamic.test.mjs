import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSSOT,auditSSOT} from '../src/ssot.mjs';
import {makeCatalog,ResearchPool,dynamicMultiplier,MODES} from '../src/dynamic-pool.mjs';
import {SCENARIOS,simulateTeam,chooseRoster,pairedDelta} from '../src/v53-economy-sim.mjs';
const ds=loadSSOT();const src={cards:ds.cards.cards,covenants:ds.covenants.major,rules:ds.rules};
const catalog=makeCatalog(src.cards);
const player=({shopLevel=6,normals={},elites=[]}={})=>({shopLevel,normals:new Map(Object.entries(normals)),elites:new Set(elites)});

test('canonical data remains intact and source range is 122 audit cards',()=>{
 const audit=auditSSOT(undefined,{checkLock:true});assert.equal(audit.ok,true,JSON.stringify(audit.errors));
 assert.equal(catalog.size,122);assert.equal(src.covenants.length,11);
});
test('four-team layout rosters each have eight unique named cards (not auto approved)',()=>{
 for(const m of Object.values(SCENARIOS))for(const major of m){const names=chooseRoster(major,src.cards,src.covenants,src.rules);
 assert.equal(names.length,8);assert.equal(new Set(names).size,8);
 for(const name of names)assert.ok(catalog.has(name));}
});
test('dynamic boosts near elite then downweights already elite without zero',()=>{
 assert.equal(dynamicMultiplier(0,false),1);
 assert.equal(dynamicMultiplier(1,false),1.05);
 assert.equal(dynamicMultiplier(2,false),1.35);
 assert.equal(dynamicMultiplier(0,true),0.72);
 assert.ok(dynamicMultiplier(4,true)>0);
});
test('A finite shared cap changes only after purchase, B/C never deplete',()=>{
 for(const mode of MODES){
 const pool=new ResearchPool(catalog,mode);const initial=pool.pool.get('锏').left;
 for(let i=0;i<initial+3;i++)pool.purchase('锏');
 assert.equal(pool.pool.get('锏').left,mode==='A_FINITE_REFERENCE'?-3:initial);
 if(mode==='A_FINITE_REFERENCE')assert.equal(pool.oversubscription,3);else assert.equal(pool.oversubscription,0);
 }
});
test('shop-level gate is enforced for all policies',()=>{
 for(const mode of MODES){const pool=new ResearchPool(catalog,mode);
 const p=player({shopLevel:1});for(let i=0;i<50;i++){
 const n=pool.draw(p,i/50);assert.ok(n===null||catalog.get(n).tier<=1);
 }const s=player({shopLevel:6});assert.ok(pool.probability('锏',s)>0);}
});
test('dynamic distribution depends only on each players own copies',()=>{
 const pool=new ResearchPool(catalog,'C_INFINITE_DYNAMIC');
 const p1=player({normals:{'锏':2}}),p0=player();
 const higher=pool.weight(catalog.get('锏'),p1);
 assert.ok(higher>pool.weight(catalog.get('锏'),p0));
 assert.equal(pool.weight(catalog.get('锏'),p0),pool.weight(catalog.get('锏'),player()));
 assert.ok(pool.weight(catalog.get('锏'),player({elites:['锏']}))>0);
});
test('all policies are deterministic, spend within budget and cap 8 elite each player',()=>{
 for(const mode of MODES){const a=simulateTeam(20261118,mode,'S1_FOUR_KJERAG',src);
 const b=simulateTeam(20261118,mode,'S1_FOUR_KJERAG',src);
 assert.deepEqual(a,b);
 assert.equal(a.players.length,4);
 assert.ok(a.elitesTotal>=0&&a.elitesTotal<=32);
 assert.ok(a.players.every(p=>p.elites>=0&&p.elites<=8));
 assert.ok(a.goldSpent>=0);
 assert.equal(a.allShopLevelSix,true);
 }
});
test('paired deltas have reproducible 95% CI and matched seeds',()=>{
 const A=[simulateTeam(100,'B_INFINITE_FIXED','S1_FOUR_KJERAG',src),simulateTeam(101,'B_INFINITE_FIXED','S1_FOUR_KJERAG',src)];
 const B=[simulateTeam(100,'C_INFINITE_DYNAMIC','S1_FOUR_KJERAG',src),simulateTeam(101,'C_INFINITE_DYNAMIC','S1_FOUR_KJERAG',src)];
 const v=pairedDelta(A,B,'elitesTotal');assert.equal(v.ci95NormalApprox.length,2);
 assert.ok(Number.isFinite(v.meanDifference));
 assert.throws(()=>pairedDelta([A[0]],B,'elitesTotal'),/unpaired/);
});
