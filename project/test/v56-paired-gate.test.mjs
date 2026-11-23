import {test} from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {V56_POLICY,buildStrictRoster,countGoldens,targetScore,routeCatalog,buildEconomicReceipt,formalAdmission,maxRefreshes} from '../src/v56-economy-policy.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const parse=n=>JSON.parse(fs.readFileSync(path.join(root,'data',n+'.json')));
const majors=parse('covenants').major,routes=parse('routes').routes,rules=parse('rules');
const gd={chess:id=>({name:id}),goldenIdOf:id=>id+'_G',mergeCount:id=>3,
 isGolden:id=>id.endsWith('_G'),chessPrice:()=>3,
 bondIds:['b1'],bond:id=>id==='b1'?{name:'谢拉格'}:null};
const pool={entries:new Map([['雪猎',{cap:10,tier:3}],['初雪',{cap:10,tier:3}],['极光',{cap:10,tier:3}]])};
test('V5.6 targets the locked V5.0 Kjerag eight (never substitutes)',()=>{
 const roster=buildStrictRoster(gd,pool,'谢拉格',Object.fromEntries(majors.map(x=>[x.name,x])),rules);
 assert.deepEqual(roster.chosen.map(x=>x.id),['雪猎','初雪','极光']);
 assert.equal(roster.missing.length,5);assert.equal(roster.eightMapped,false);
});
test('All 22 evolution routes retained, not automatically activated',()=>{
 const catalog=routeCatalog(routes,majors);assert.equal(catalog.total,22);
 assert.equal(catalog.expected,22);assert.ok(catalog.byMajor.every(x=>x.count===2));
 assert.ok(catalog.routes.every(x=>x.implementedInPinnedMatch===false));
});
test('Third normal is prioritized over first, no purchase of already golden',()=>{
 const x=targetScore({rank:0,normalHeld:2,eliteHeld:false,tier:4,round:20,price:3,funds:9});
 const y=targetScore({rank:0,normalHeld:0,eliteHeld:false,tier:4,round:20,price:3,funds:9});
 assert.ok(x>y);assert.equal(targetScore({rank:0,normalHeld:2,eliteHeld:true,tier:4,round:20,price:3,funds:9}),-Infinity);
});
test('V5.6 preserves round-15 base five, no hard refresh quota changes',()=>{
 assert.equal(V56_POLICY.requiredLayer,300);assert.equal(V56_POLICY.evolutionAt,200);
 assert.ok(maxRefreshes(15)>maxRefreshes(14));
});
test('Economic receipt counts native owned elite and gear without inventing quantities',()=>{
 const ps={playerId:'p0',gd, m:{round:30},layers:{b1:75},_chessLocations:()=>[
  {piece:{uid:5,id:'雪猎_G',items:[{uid:7,id:'itemA'}]}}
 ]};
 const roster={major:'谢拉格',chosen:[{id:'雪猎',name:'雪猎',tier:3}],missing:[]};
 const receipt=buildEconomicReceipt(ps,roster,{seed:2,round:30});
 assert.equal(receipt.targetElite,1);assert.equal(receipt.allEliteCount,1);
 assert.equal(receipt.targetEliteGear,1);assert.equal(receipt.majorLayers,75);
 assert.deepEqual(receipt.roster[0].goldenUids,[5]);
});
test('Formal Boss gate refuses partial builds and unimplemented custom routes',()=>{
 const receipt={player:'p0',round:30,rosterMapped:8,targetElite:8,targetEliteGear:16,majorLayers:300};
 assert.equal(formalAdmission(receipt).eligible,false);
 assert.ok(formalAdmission(receipt).reasons.some(x=>x.includes('module')));
 assert.ok(formalAdmission(receipt,{modulesVerified:true,routesVerified:true,allEquipmentProven:true}).eligible);
 receipt.majorLayers=null;assert.equal(formalAdmission(receipt,{modulesVerified:true,routesVerified:true,allEquipmentProven:true}).eligible,false);
});
test('P1 study does not inject gold, layers, hand cards, or promote units',()=>{
 const script=fs.readFileSync(path.join(root,'scripts/run-v56-natural-bridge.mjs'),'utf8');
 for(const forbidden of ['ps.addFunds(', 'ps.addLayers(', 'ps.acquireChess(', 'ps.promote(', 'm.round=15','ps.funds=','ps.layers='])assert.ok(!script.includes(forbidden),forbidden);
 for(const method of ['ps.buy(', 'ps.equip(', 'ps.sell(', 'ps.refresh(', 'ps.levelUp(', 'h.toPrep(', 'collectViolations(m)'])assert.ok(script.includes(method),method);
});
test('Probes are explicitly natural R30 non-Boss, native Battle, without forced 300 stacks',()=>{
 const script=fs.readFileSync(path.join(root,'scripts/run-v56-native-economic-probes.mjs'),'utf8');
 assert.ok(script.includes('new Battle('));assert.ok(script.includes('admittedTo300Boss!==false'));
 assert.ok(script.includes('boss300NativeCount:0'));
});
test('Paired operating policies are compared by matching seeds and identical strict rosters',()=>{
 const script=fs.readFileSync(path.join(root,'scripts/run-v56-paired-audit.mjs'),'utf8');
 assert.ok(script.includes('mapB.has(k)'));assert.ok(script.includes('p.rosterMapped!==q.rosterMapped'));
});
test('V5.0 locked official data unchanged, all original source statuses retained',()=>{
 const lock=parse('canonical.lock');
 for(const [name,hash]of Object.entries(lock.hashes)){
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'data',name))).digest('hex'),hash,name);
 }
});
