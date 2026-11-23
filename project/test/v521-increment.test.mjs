import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {BOSSES,ROUTES,BUILDS,buildJobs,assertPlan,planRows,validateBatch,candidateFor} from '../src/v521-grid.mjs';
import {buildJobs as originalJobs,assertPlan as originalPlan} from '../src/v52-grid.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function mockRows(j){
 const b=candidateFor(j.buildId);
 return BOSSES.flatMap(bossId=>ROUTES.map(route=>({
  bossId,route,seed:j.seed,layer:j.layer,buildId:j.buildId,atkScale:j.atkScale,
  sourceRevision:'55f528e9fc4872388360ee85e13eca8594856204',
  formationVariant:b.formationVariant,actualGearSwapCount:b.gearSwaps.length,actualSkillOverrideCount:0,
  attackAudit:{expectedScale:j.atkScale,valid:true,changedCount:j.atkScale===1?0:8,
    missingExperimentalBuffAtHit:0,modType:j.atkScale===1?null:'atkMul',
    samples:Array.from({length:8},(_,i)=>({uid:i+1,before:100+i*10,after:(100+i*10)*j.atkScale,
      baseAtk:100+i*10,buffApplied:j.atkScale!==1,ratio:j.atkScale}))},
  hitCapAudit:{total:0,break:0,eternal:0,other:0,cancelledRaw:0},
  execStatus:'UPSTREAM_REFERENCE_ONLY',upstreamErrorCount:0,
  formalAccepted:false,allGolden:true,allModules:true,gearRuntimeMatched:true,hasBoss:true,
  share:30,timeGameSeconds:60
 })));
}
test('V5.2.1 is strictly 140 missed gear tests +28 repaired ATK tests, V5.2 plan unchanged',()=>{
 assert.deepEqual(assertPlan(),{batches:12,constructionExtension:140,attributeRepair:28,native:168,priorCompleted:910,combinedIfPassed:1078,formal:0});
 assert.equal(originalPlan().native,938);assert.equal(originalJobs().length,67);
 assert.equal(buildJobs().length,12);assert.equal(planRows().length,168);
 assert.equal(new Set(planRows().map(x=>x.id+'|'+x.bossId+'|'+x.route)).size,168);
});
test('new B7, B8 exactly swap two existing 2-item loadouts, without modifying roster',()=>{
 const gear=JSON.parse(fs.readFileSync(path.join(root,'upstream-adapter/data/V4.3_候选装备_研究用途.json'),'utf8'));
 assert.deepEqual(BUILDS.map(x=>x.id),['B7_GEAR_AD','B8_GEAR_SS']);
 assert.deepEqual(BUILDS.map(x=>x.gearSwaps[0]),[['极光','锏'],['雪猎','圣聆初雪']]);
 for(const b of BUILDS){
  const a=structuredClone(gear.equipment);const old=structuredClone(a);
  for(const [i,j] of b.gearSwaps)[a[i],a[j]]=[a[j],a[i]];
  assert.deepEqual(Object.keys(a).sort(),Object.keys(old).sort());
  assert.deepEqual(Object.values(a).flat().sort(),Object.values(old).flat().sort());
  assert.ok(Object.values(a).every(x=>x.length===2));
  assert.equal(Object.keys(b.skillOverrides).length,0);
 }
});
test('native result schema validates 14 x each configured extension/attribute batch',()=>{
 for(const j of buildJobs())assert.equal(validateBatch(mockRows(j),j),true);
});
test('attribute failures are rejected, including fake after values, missing buffs, missing events',()=>{
 const j=buildJobs().find(x=>x.kind==='attribute-repair');
 const a=mockRows(j);a[0].attackAudit.samples[0].after=a[0].attackAudit.samples[0].before;
 assert.throws(()=>validateBatch(a,j),/ratio/);
 const b=mockRows(j);b[0].attackAudit.missingExperimentalBuffAtHit=1;
 assert.throws(()=>validateBatch(b,j),/native ATK buff/);
 const c=mockRows(j);c[0].attackAudit.samples[0].buffApplied=false;
 assert.throws(()=>validateBatch(c,j),/ratio/);
 const d=mockRows(j);d[0].sourceRevision='mismatched';
 assert.throws(()=>validateBatch(d,j),/pinned/);
});
test('research config cannot turn into formal acceptance or bypass hit cap logging',()=>{
 const j=buildJobs()[0];const a=mockRows(j);a[0].formalAccepted=true;
 assert.throws(()=>validateBatch(a,j),/eight-elite/);
 const b=mockRows(j);b[0].hitCapAudit=null;
 assert.throws(()=>validateBatch(b,j),/hit-cap/);
});
test('native fixed-source ATK formula: atkMul scales full final attack, atkPct does not scale atkFinal',()=>{
 // Same aggregation order as pinned server/sim/units.js; offline algebra contract, not a native engine execution.
 const base=700,flat=30,pct=.2,final=400,cult=1.05;
 const atk=(base+flat)*(1+pct)*cult+final*cult;
 const withPct=(base+flat)*(1+pct+.15)*cult+final*cult;
 const withMul=((base+flat)*(1+pct)+final)*1.15*cult;
 assert.ok(Math.abs(withMul/atk-1.15)<1e-10);
 assert.ok(withPct/atk<1.15);
});
test('source contains isolated new multiplicative native buff and actual damage event audit',()=>{
 const runner=fs.readFileSync(path.join(root,'upstream-adapter/bin/run-native-v52.mjs'),'utf8');
 assert.match(runner,/mods:\{atkMul:atkScale\}/);
 assert.match(runner,/persist:true/);
 assert.match(runner,/missingExperimentalBuffAtHit/);
 assert.match(runner,/combatAttackSamples/);
 assert.doesNotMatch(runner,/mods:\{atkPct:atkScale-1\}/);
});
test('V5.2 historical result is preserved with 910/938, no prior re-execution',()=>{
 const status=JSON.parse(fs.readFileSync(path.join(root,'evidence/V5.2_用户原生910场_20261118/V5.2_实际执行状态.json'),'utf8'));
 assert.equal(status.nativeBattlesExecuted,910);assert.equal(status.buildBattles,490);
 assert.equal(status.layerBattles,420);assert.equal(status.attributeBattles,0);assert.equal(status.errors,1);
 const script=fs.readFileSync(path.join(root,'scripts/run-v521-tests.mjs'),'utf8');
 assert.match(script,/const count=assertPlan\(\),jobs=buildJobs\(\)/);
 assert.match(script,/nativeBattlesPlanned:168/);
 assert.match(script,/path.join\(root,'results','v521'\)/);
});
