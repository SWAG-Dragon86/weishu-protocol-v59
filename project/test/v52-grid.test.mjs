import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {BOSSES,ROUTES,LAYERS,BUILDS,SEEDS,COEFFICIENTS,buildJobs,planRows,assertPlan,candidateFor,validateBatch} from '../src/v52-grid.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const job=buildJobs()[0];
const sample=(j=job)=>BOSSES.flatMap(bossId=>ROUTES.map(route=>({bossId,route,seed:j.seed,layer:j.layer,buildId:j.buildId,
  atkScale:j.atkScale,formationVariant:candidateFor(j.buildId).formationVariant,
  actualGearSwapCount:candidateFor(j.buildId).gearSwaps.length,actualSkillOverrideCount:Object.keys(candidateFor(j.buildId).skillOverrides).length,
  attackAudit:{expectedScale:j.atkScale,samples:SEEDS.slice(0,0),changedCount:0},
  hitCapAudit:{total:0,break:0,eternal:0,other:0},execStatus:'UPSTREAM_REFERENCE_ONLY',upstreamErrorCount:0,
  formalAccepted:false,allGolden:true,allModules:true,gearRuntimeMatched:true,hasBoss:true,share:30,timeGameSeconds:60})));
test('V5.2 has exactly 490 construction+420 layer+28 attack, 938 native, 30 synthetic',()=>{assert.deepEqual(assertPlan(),{batches:67,construction:490,layer:420,attribute:28,native:938,economy:30,total:968})});
test('seven unique reversible builds each preserve 8 operators and 16 items',()=>{
 const gear=JSON.parse(fs.readFileSync(path.join(root,'upstream-adapter/data/V4.3_候选装备_研究用途.json'),'utf8'));
 assert.equal(BUILDS.length,7);assert.equal(new Set(BUILDS.map(x=>x.id)).size,7);
 for(const b of BUILDS){const x=structuredClone(gear.equipment);for(const [a,c] of b.gearSwaps)[x[a],x[c]]=[x[c],x[a]];
  assert.deepEqual(Object.keys(x).sort(),Object.keys(gear.equipment).sort());assert.ok(Object.values(x).every(a=>a.length===2));
  assert.ok(['reference','aurora-silver','aurora-degen'].includes(b.formationVariant));
  assert.ok(Object.keys(b.skillOverrides).length<=1);
 }
});
test('layer coefficients use exact separate research candidates, with no SSOT write',()=>{
 assert.equal(COEFFICIENTS.break.kAt200+100*COEFFICIENTS.break.growthPerLayer,65);
 assert.equal(COEFFICIENTS.eternal.dpsAt200+100*COEFFICIENTS.eternal.growthPerLayer,90000);
 assert.deepEqual(LAYERS,[200,300,500]);assert.ok(!fs.readFileSync(path.join(root,'scripts/run-v52-tests.mjs'),'utf8').includes("writeFileSync(path.join(root,'data'"));
});
test('plan includes 7×5 and 3×2×5 and 2×1 batches',()=>{
 const jobs=buildJobs();assert.equal(jobs.length,67);assert.equal(jobs.filter(x=>x.kind==='construction').length,35);
 assert.equal(jobs.filter(x=>x.kind==='layer').length,30);assert.equal(jobs.filter(x=>x.kind==='attribute').length,2);
 assert.equal(new Set(planRows().map(x=>x.id+x.bossId+x.route)).size,938);
});
test('replay metadata exact and zero cap counted as valid',()=>assert.equal(validateBatch(sample(),job),true));
test('reject duplicate/absent boss or fabricated acceptance',()=>{
 const x=sample();x[0].formalAccepted=true;assert.throws(()=>validateBatch(x,job));x[0].formalAccepted=false;
 x[1].bossId=x[0].bossId;x[1].route=x[0].route;assert.throws(()=>validateBatch(x,job));
});
test('reject source/fixture mismatch, missing observations and silent ATK no-op',()=>{
 const x=sample();x[0].layer=500;assert.throws(()=>validateBatch(x,job));x[0].layer=300;
 x[0].hitCapAudit=null;assert.throws(()=>validateBatch(x,job));
 const atk=buildJobs().find(x=>x.kind==='attribute');const s=sample(atk);assert.throws(()=>validateBatch(s,atk),/ATK buff NOT/);
});
test('V5.2 runner injects atk probe on tick and captures actual hitCap from native fx',()=>{
 const code=fs.readFileSync(path.join(root,'upstream-adapter/bin/run-native-v52.mjs'),'utf8');
 assert.match(code,/buildSkillChoices/);assert.match(code,/alt.index===row.skillIndex/);
 assert.match(code,/battle\.on\('tick',\(\)=>\{for\(const u of \(battle\.allyUnits/);
 assert.match(code,/battle\.fx=\(kind,detail\)=>/);
 assert.match(code,/damageTags\.at\(-1\)/);assert.match(code,/attackSamples/);
 assert.match(code,/bossGrowthStatus/);assert.match(code,/actualGearSwapCount/);
});
test('economic fixtures cannot be counted as real odds or formal trials',()=>{
 const p=path.join(root,'results/v52/V5.2_30种经济约束回放_明确合成.json');const s=JSON.parse(fs.readFileSync(p));
 assert.equal(s.fixtureCount,30);assert.equal(s.realEconomyTests,0);assert.equal(s.formalReadyCount,0);
 assert.ok(s.results.every(x=>x.smokeComplete&&x.formalReady===false&&x.blockers.length>0));
});
test('every alternative main skill exists in V5.1 native full-elite source record',()=>{
 const x=JSON.parse(fs.readFileSync(path.join(root,'reports/V5.1_八精锐原生技能备选来源核验.json'),'utf8'));
 const op=new Map(x.actualEliteSkillOptions.map(r=>[r.name,r.skillOptions]));
 for(const b of BUILDS)for(const [name,id] of Object.entries(b.skillOverrides))assert.ok(op.get(name)?.includes(id),name+' alternative ID not sourced');
 assert.ok(op.get('灵知').includes('skchr_gnosis_2'));assert.ok(op.get('圣聆初雪').includes('skchr_sbell2_3'));
});
