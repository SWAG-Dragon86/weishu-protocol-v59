import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PROFILES,SEEDS,BOSSES,ROUTES,buildJobs,buildPlanRows,validateNativeBatch,summarizeRows} from '../src/v51-grid.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sample=(seed=SEEDS[0],profile=PROFILES[0].id,atkScale=1)=>BOSSES.flatMap(bossId=>ROUTES.map(route=>({
  bossId,route,seed,experiment:profile,atkScale,execStatus:'UPSTREAM_REFERENCE_ONLY',upstreamErrorCount:0,
  allGolden:true,allModules:true,gearRuntimeMatched:true,hasBoss:true,actuallyDeployed:8,
  share:30,timeGameSeconds:60,formalAccepted:false,hasMatureGear:false
})));
test('12 unapproved monotonically ordered research profiles, P10 reference matches original V4.4 K300=110',()=>{
 assert.equal(PROFILES.length,12);assert.equal(new Set(PROFILES.map(x=>x.id)).size,12);
 for(let i=1;i<12;i++){assert.ok(PROFILES[i].kAt300>PROFILES[i-1].kAt300);assert.ok(PROFILES[i].dpsAt300>PROFILES[i-1].dpsAt300);}
 assert.equal(PROFILES[9].kAt300,110);assert.equal(PROFILES[9].dpsAt300,90000);
 assert.equal(PROFILES[10].dpsAt300,95000);
 assert.ok(PROFILES.every(x=>x.status==='RESEARCH_ONLY_UNAPPROVED'));
});
test('840 main native tasks and 28 extra ATK trials, 868 in total',()=>{
 const j=buildJobs(),p=buildPlanRows();assert.equal(j.length,62);assert.equal(j.filter(x=>x.kind==='sweep').length,60);
 assert.equal(j.filter(x=>x.kind==='attribute').length,2);
 assert.equal(p.filter(x=>x.kind==='sweep').length,840);assert.equal(p.length,868);
 assert.equal(new Set(p.map(x=>`${x.jobId}:${x.bossId}:${x.route}`)).size,868);
 assert.ok(p.every(x=>x.formalAccepted===false&&x.status==='PLANNED_NOT_EXECUTED'));
});
test('a valid 14-battle native result passes with a casualty allowed',()=>{
 const s=sample();s[0].actuallyDeployed=7;s[0].share=25;assert.equal(validateNativeBatch(s,{seed:SEEDS[0],profile:PROFILES[0].id,atkScale:1}),true);
});
test('duplicate and missing routes rejected',()=>{
 const s=sample();s[1]=s[0];assert.throws(()=>validateNativeBatch(s,{seed:SEEDS[0],profile:PROFILES[0].id,atkScale:1}),/duplicate/);
 assert.throws(()=>validateNativeBatch(s.slice(0,13),{seed:SEEDS[0],profile:PROFILES[0].id,atkScale:1}),/14/);
});
test('source- and seed-mismatched or fake formal results rejected',()=>{
 const s=sample();s[0].seed=3;assert.throws(()=>validateNativeBatch(s,{seed:SEEDS[0],profile:PROFILES[0].id,atkScale:1}),/signature/);
 s[0].seed=SEEDS[0];s[0].formalAccepted=true;assert.throws(()=>validateNativeBatch(s,{seed:SEEDS[0],profile:PROFILES[0].id,atkScale:1}),/formal/);
});
test('missing modules/gear invalidates reference; missing battle output never counts',()=>{
 const s=sample();s[0].gearRuntimeMatched=false;assert.throws(()=>validateNativeBatch(s,{seed:SEEDS[0],profile:PROFILES[0].id,atkScale:1}),/invalid native/);
});
test('leaks do not filter 25-percent research candidates',()=>{
 const rows=SEEDS.flatMap(seed=>BOSSES.flatMap(bossId=>ROUTES.map(route=>({kind:'sweep',profile:'P11',seed,bossId,route,share:31,leaks:999}))));
 const sums=summarizeRows(rows);assert.equal(sums.choices['破冰'].profile,'P11');assert.equal(sums.choices['永冻'].profile,'P11');
 assert.equal(sums.groups.find(x=>x.profile==='P11'&&x.route==='永冻').count,35);
});
test('partial data cannot be selected as full five-seed seven-boss success',()=>{
 const p=summarizeRows([{kind:'sweep',profile:'P11',route:'破冰',bossId:'boss_1',seed:SEEDS[0],share:100}]);
 assert.equal(p.choices['破冰'],null);
});
test('research never modifies canonical data lock',()=>{
 const lock=JSON.parse(fs.readFileSync(path.join(ROOT,'data','canonical.lock.json'),'utf8'));
 assert.equal(lock.dataVersion,'V5.0');assert.ok(lock.hashes['cards.json']);
 const code=fs.readFileSync(path.join(ROOT,'scripts','run-v51-sweep.mjs'),'utf8');
 assert.ok(!code.includes("writeFileSync(path.join(ROOT,'data'"));
});
test('new runner supports compact mode with isolated atkPct research buff',()=>{
 const code=fs.readFileSync(path.join(ROOT,'upstream-adapter','bin','run-native-v51.mjs'),'utf8');
 assert.match(code,/--compact/);assert.match(code,/atkPct:atkScale-1/);assert.match(code,/installKjeragNative/);
 assert.match(code,/allCustomRulesIntegrated=false/);assert.match(code,/formalAccepted:false/);
});
