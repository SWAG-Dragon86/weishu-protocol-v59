import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import {V54_POLICY,v54Weights,v54Roll,v54Probability} from '../src/weishu-v54-native.mjs';
import {BUILDS,COEFFICIENTS} from '../src/v52-grid.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const pool={entries:new Map([['A',{cap:10,left:-3,tier:5}],['B',{cap:20,left:20,tier:5}],['C',{cap:6,left:0,tier:2}]])};
const base={_v54SoldBoosts:new Set()},boosted={_v54SoldBoosts:new Set(['A'])};
test('default free quota exactly starts at round 15',()=>assert.deepEqual([V54_POLICY.freeFromRound,V54_POLICY.freePerRound],[15,5]));
test('no owned-normal-card weight factor',()=>assert.equal(v54Weights(pool,{maxTier:5},base).find(x=>x.id==='A').weight,10));
test('negative pool balance still yields positive finite draw probability',()=>assert.ok(v54Probability(pool,'A',{maxTier:5},base)>0));
test('sold feedback only changes selling owner weight',()=>{
 assert.equal(v54Weights(pool,{maxTier:5},boosted).find(x=>x.id==='A').weight,10*V54_POLICY.soldWeight);
 assert.equal(v54Probability(pool,'A',{maxTier:5},base),10/36);
 assert.ok(v54Probability(pool,'A',{maxTier:5},boosted)>10/36);
});
test('sell bonus does not modify another id',()=>assert.equal(v54Weights(pool,{maxTier:5},boosted).find(x=>x.id==='B').weight,20));
test('roll eligible even after oversubscription',()=>assert.equal(v54Roll(pool,()=>0,{maxTier:5},base),'A'));
test('tier gate excludes tier-5 at low shop level',()=>assert.deepEqual(v54Weights(pool,{maxTier:2}).map(x=>x.id),['C']));
test('sold multiplier never stacks merely from Set',()=>assert.equal(v54Weights(pool,{},boosted).find(x=>x.id==='A').weight,10*1.05));
test('fixture includes original V5.0 official eight-Kjerag roster',()=>{
 const j=JSON.parse(fs.readFileSync(path.join(root,'data/rules.json'),'utf8'));
 assert.equal(j.kjerag.squad.length,8);
 assert.deepEqual([j.scope.playerCount,j.scope.squadSize,j.scope.testLayer,j.scope.bossTestSeconds],[4,8,300,60]);
});
test('P2 preserves two existing Kjerag research routes',()=>{
 assert.equal(COEFFICIENTS.break.kAt200,38);
 assert.equal(COEFFICIENTS.eternal.dpsAt200,60000);
 assert.ok(BUILDS.some(x=>x.id==='B0_REF'));
});
test('P1 runner uses native PlayState methods, cannot manually grant gold/layer/elite',()=>{
 const s=fs.readFileSync(path.join(root,'scripts/run-v55-natural-economy.mjs'),'utf8');
 for(const method of ['ps.buy(', 'ps.equip(', 'ps.refresh(', 'ps.levelUp(', 'h.toPrep(', 'collectViolations(m)'])assert.ok(s.includes(method),method);
 assert.ok(!s.includes('m.round=15'));
 assert.ok(!s.includes('p.addFunds(800)'));
 assert.ok(s.includes('formalAcceptance:0'));
});
test('P2 uses actual native Battle and does not count experimental gear as legal',()=>{
 const s=fs.readFileSync(path.join(root,'scripts/run-v55-boss-research.mjs'),'utf8');
 assert.ok(s.includes('run-native-v52.mjs'));
 assert.ok(s.includes('approvedPlayerEconomyProvenance:false'));
 assert.ok(s.includes('formal25PercentAcceptanceCount:0'));
});
test('P0 edge detects legitimate unused 5-free expiry',()=>{
 const s=fs.readFileSync(path.join(root,'scripts/run-v55-p0-edges.mjs'),'utf8');
 for(const x of ['this.hiddenLayerSum=999999','m.startFinalAssault','h.toPrep(15','h.toPrep(16','grant?.expired,3'])assert.ok(s.includes(x));
});
test('sale after sale may log rebuy only after actual prior sale',()=>{
 const s=fs.readFileSync(path.join(root,'src/weishu-v54-native.mjs'),'utf8');
 assert.ok(s.includes("wasBoosted?'rebuy':'purchase'"));
 assert.ok(s.includes("sales.push({action:'sell'"));
});
test('existing official source files are unmodified and sealed',()=>{
 const lock=JSON.parse(fs.readFileSync(path.join(root,'data/canonical.lock.json')));
 for(const f of ['cards.json','covenants.json','rules.json','routes.json']){
  const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'data',f))).digest('hex');
  assert.equal(hash,lock.hashes[f],f);
 }
});

// Regression for V5.5 P0 test failure: R14 endPrep recomputes the snapshot.
// The boundary fixture must hook the native Final Assault start, not mutate
// hiddenLayerSum before the endPrep() computation overwrites the assignment.
test('V5.5.1 hidden branch fixture is injected AFTER native R14 prep-end snapshot',()=>{
 const s=fs.readFileSync(path.join(root,'scripts/run-v55-p0-edges.mjs'),'utf8');
 assert.ok(s.includes('const nativeStartFinalAssault=m.startFinalAssault'));
 assert.ok(s.includes('m.startFinalAssault=function(hidden,...args)'));
 assert.ok(s.includes('this.hiddenLayerSum=999999'));
 assert.ok(s.includes('hiddenFixtureInjected,1'));
 assert.ok(!s.includes('m.hiddenLayerSum=999999;'));
 const intercept=s.indexOf('m.startFinalAssault=function(hidden,...args)');
 const set=s.indexOf('this.hiddenLayerSum=999999');
 const next=s.indexOf('h.toPrep(15,{maxSteps:500000})');
 assert.ok(intercept>0 && set>intercept && next>set);
});
