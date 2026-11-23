#!/usr/bin/env node
/** P0 remaining edge cases: conditional Hidden Core R15 -> R16, unused base-free expiry,
 * sale/purchase/rebuy labels, real-vs-FakeBattle telemetry. Hidden eligibility uses
 * isolated high layer fixture: this is a transition stress test, NOT legal layer growth. */
import fs from 'node:fs';import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const a=process.argv.slice(2),arg=(k,d)=>{const i=a.indexOf(k);return i<0?d:a[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const engine=path.resolve(arg('--engine','')),out=path.resolve(arg('--out',path.join(root,'results/v55-p1p2')));
process.env.SP_WEISHU_V54='1';
const {makeMatch}=await import(pathToFileURL(path.join(engine,'test/match/harness.js')).href);
const {FakeBattle}=await import(pathToFileURL(path.join(engine,'test/match/fakeBattle.js')).href);
const events=[],errors=[];
function run(seed){
 const h=makeMatch({mode:'coop',difficulty:'NORMAL',seed,humans:4,bots:0,fake:true,
  botRehearsal:0,instant:true,captureFrames:false});
 try{
  const m=h.m,api=m._v54;assert.ok(api,'V5.4 P0 not installed');
  FakeBattle.script=b=>({duration:['boss','hidden'].includes(b.kind)?Infinity:2,
    bossDps:['boss','hidden'].includes(b.kind)?1e12:0,leaks:{},coins:{},layerGains:{}});
  h.start();h.toPrep(1,{maxSteps:500000});
  // Strict sale statistics: an initial purchase MUST NOT be labeled rebuy.
  const ps=m.order[0];ps.addFunds(40);
  const idx=ps.shop.slots.findIndex(s=>s?.kind==='chess'&&!s.sold);
  assert.ok(idx>=0,'No native shop operator at R1');
  const base=ps.shop.slots[idx].id;
  const before=api.sales.length;
  assert.equal(ps.buy(idx)?.ok,true,'Native initial purchase rejected');
  const initial=api.sales.slice(before);
  assert.equal(initial.length,1);
  assert.equal(initial[0].action,'purchase','Initial native buy mislabeled rebuy');
  const owned=ps._chessLocations().find(x=>x.piece.id===base);
  assert.ok(owned,'Initial native buy did not create a piece');
  assert.equal(ps.sell(owned.piece.uid)?.ok,true,'Native sell rejected');
  assert.equal(api.sales.at(-1).action,'sell');
  assert.equal(ps._v54SoldBoosts.has(base),true);
  // Purchase another card is not a rebuy of the sold name; here the shop needs a normal
  // refresh and the actual id is random. Logging check is event-type only, no injection.
  h.toPrep(14,{maxSteps:500000});
  assert.equal(m.gd.hiddenRound,15,'Pinned native NORMAL mode has no R15 Hidden Core');
  assert.ok(m.hiddenBossId,'No real native Hidden Core Boss ID selected');
  // This isolated branch fixture must be installed AFTER the native R14 endPrep()
  // recalculates hiddenLayerSum, but BEFORE the real Final Assault starts. In the pinned
  // engine endPrep() does: hiddenLayerSum = alive.sum(activatedLayers());
  // startFinalAssault(false). A PREP-R14 write gets overwritten and tests nothing.
  // The fixture touches only Hidden Core eligibility, not players' real layers.
  const nativeStartFinalAssault=m.startFinalAssault;
  let hiddenFixtureInjected=0,realLayerSumBeforeFixture=null;
  m.startFinalAssault=function(hidden,...args){
    if(hidden===false && this.round===14){
      assert.equal(hiddenFixtureInjected,0,'Hidden branch fixture must run only once');
      realLayerSumBeforeFixture=this.hiddenLayerSum;
      assert.ok(Number.isFinite(realLayerSumBeforeFixture),'Native R14 layer sum was not calculated');
      this.hiddenLayerSum=999999; // test-only threshold fixture; NOT natural economy or approved stacks
      hiddenFixtureInjected++;
    }
    return nativeStartFinalAssault.call(this,hidden,...args);
  };
  h.toPrep(15,{maxSteps:500000});
  assert.equal(hiddenFixtureInjected,1,'Post-endPrep hidden trigger fixture was never exercised');
  assert.equal(m.hiddenReached,true,`Original hidden unlock did not run; injection=${hiddenFixtureInjected}, before=${realLayerSumBeforeFixture}, current=${m.hiddenLayerSum}, teamLP=${m.teamLp}, phase=${m.phase}, round=${m.round}`);
  assert.equal(m.phase,'PREP');
  assert.equal(m._v54.endlessStarted,false,'Infinite mode should NOT bypass hidden core');
  const p=m.order[0],atStart=p._v54FreeBase;
  assert.equal(atStart,5);
  for(let k=0;k<2;k++){const funds=p.funds;assert.equal(p.refresh()?.ok,true);assert.equal(p.funds,funds);}
  assert.equal(p._v54FreeBase,3,'Two free base clicks were not counted');
  const externalBefore=p.shop.freeRefreshes-p._v54FreeBase;
  h.toPrep(16,{maxSteps:500000});
  assert.equal(m._v54.endlessStarted,true,'Hidden Core settlement did not enter endless R16');
  assert.ok(api.trace.some(x=>x.t==='hidden-core-finished-enter-endless'),'Missing Hidden Core transition telemetry');
  assert.equal(p._v54FreeBase,5,'R16 base free quota is not renewed to 5');
  const grant=p._v54FreeLedger.filter(x=>x.event==='grant'&&x.round===16).at(-1);
  assert.equal(grant?.expired,3,'Unused R15 base free quota failed to expire');
  const externalAfter=p.shop.freeRefreshes-p._v54FreeBase;
  assert.ok(externalAfter>=0&&externalAfter<=externalBefore+50,'External quota invariant failed');
  const audit=api.audit();
  assert.ok(audit.stats.fakeServerConstructed>0,'FakeBattle count missing');
  assert.equal(audit.stats.nativeServerConstructed,0,'FakeBattle mislabeled native real Battle');
  assert.equal(audit.stats.errors,0,'Native Match reported errors');
  return {success:true,seed,hiddenBossId:m.hiddenBossId,r14ToR15Hidden:true,
    hiddenR15ToEndlessR16:true,transition:audit.transitions,
    initialNativeBuyLabel:initial[0].action,unusedBaseExpired:grant.expired,
    externalFreeBefore:externalBefore,externalFreeAfter:externalAfter,
    fakeBattles:audit.stats.fakeServerConstructed,realBattles:audit.stats.nativeServerConstructed,
    hiddenEligibilityFixtureInjected:true,hiddenFixtureTiming:'AFTER_NATIVE_R14_ENDPREP',
    nativeR14LayerSumBeforeFixture:realLayerSumBeforeFixture,economicFormalAcceptance:false};
 }finally{h.m.dispose();}
}
for(const seed of [20261119,20261121,20261123]){
 try{const rec=run(seed);events.push(rec);console.log(`[V5.5 P0] hidden Boss R15 -> endless R16 + base-free expiry PASS seed=${seed}`);}
 catch(e){errors.push({seed,error:String(e?.stack||e)});console.error(`[V5.5 P0] seed ${seed}: ${e.stack||e}`);break;}
}
fs.mkdirSync(out,{recursive:true});
const report={schema:'weishu.v55.p0.edge/1',success:events.length===3&&errors.length===0,
 completed:events.length,planned:3,realBossDamage:0,nativePhaseFlow:events.length===3&&errors.length===0,
 hiddenLayerFixture:events.length===3&&errors.length===0,
 purchasesReportedSeparatelyFromRebuys:events.length===3&&errors.length===0,
 unusedBaseQuotaProven:events.length===3&&errors.length===0,
 clientBrowserEndToEndNotTested:true,events,errors};
fs.writeFileSync(path.join(out,'V5.5_P0_边界补测.json'),JSON.stringify(report,null,2)+'\n');
if(!report.success)process.exitCode=4;
