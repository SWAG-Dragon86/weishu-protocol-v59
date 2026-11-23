import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {V57_CATALOG} from '../src/v57-catalog.mjs';
import {V57EvolutionLedger,validateRouteCatalog,getRouteEligibility,installV57RouteShell} from '../src/v57-route-runtime.mjs';
import {v57ApprovalAudit,v57EconomicAdmission} from '../src/v57-ssot-blockers.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const example=V57_CATALOG.find(x=>x.covenant==='谢拉格');
test('V57: exactly eleven majors with two mutually exclusive routes',()=>{
 assert.deepEqual(validateRouteCatalog(),{majors:11,routes:22,complete:true});
});
test('V57: 199 layers insufficient even with six members',()=>{
 assert.equal(getRouteEligibility({phase:'PREP',majorMembers:6,majorLayers:199}).eligible,false);
});
test('V57: six members needed even at 999 layers',()=>{
 assert.equal(getRouteEligibility({phase:'PREP',majorMembers:5,majorLayers:999}).eligible,false);
});
test('V57: 200 layers and six members are eligible in PREP',()=>{
 assert.equal(getRouteEligibility({phase:'PREP',majorMembers:6,majorLayers:200}).eligible,true);
});
test('V57: cannot select in COMBAT or once READY',()=>{
 assert.equal(getRouteEligibility({phase:'COMBAT',majorMembers:6,majorLayers:300}).eligible,false);
 assert.equal(getRouteEligibility({phase:'PREP',ready:true,majorMembers:6,majorLayers:300}).eligible,false);
});
test('V57: in live mode all numeric-incomplete battle routes fail closed',()=>{
 const led=new V57EvolutionLedger();const r=led.choose({player:'a',routeId:example.id,majorMembers:6,majorLayers:200});
 assert.equal(r.error,'UNIMPLEMENTED_BATTLE_EFFECT');assert.equal(led.snapshot().choices.length,0);
});
test('V57: research shell choice permanent, opposite route unavailable even at 999',()=>{
 const led=new V57EvolutionLedger({allowResearchShell:true});
 const ids=V57_CATALOG.filter(x=>x.covenant==='谢拉格');
 assert.equal(led.choose({player:'a',routeId:ids[0].id,majorMembers:6,majorLayers:200}).ok,true);
 const b=led.choose({player:'a',routeId:ids[1].id,majorMembers:6,majorLayers:999});
 assert.equal(b.error,'PERMANENT_ROUTE_LOCKED');assert.equal(led.snapshot().choices.length,1);
 assert.equal(led.snapshot().choices[0].researchOnly,true);
});
test('V57: selection is isolated per seat and per major',()=>{
 const led=new V57EvolutionLedger({allowResearchShell:true});
 const ids=V57_CATALOG.filter(x=>x.covenant==='谢拉格');
 assert.equal(led.choose({player:'a',routeId:ids[0].id,majorMembers:6,majorLayers:200}).ok,true);
 assert.equal(led.choose({player:'b',routeId:ids[1].id,majorMembers:6,majorLayers:200}).ok,true);
 const another=V57_CATALOG.find(x=>x.covenant!=='谢拉格');
 assert.equal(led.choose({player:'a',routeId:another.id,majorMembers:6,majorLayers:200}).ok,true);
 assert.equal(led.snapshot().choices.length,3);
});
test('V57: rejected handler does not commit a route',()=>{
 const led=new V57EvolutionLedger({handlers:{[example.id]:{install:()=>false}}});
 const r=led.choose({player:'a',routeId:example.id,majorMembers:6,majorLayers:200});
 assert.equal(r.error,'HANDLER_REJECTED');assert.equal(led.snapshot().choices.length,0);
});
test('V57: approved callback can commit route only when it successfully installs',()=>{
 let num=0;const led=new V57EvolutionLedger({handlers:{[example.id]:{install:()=>{num++;return true;}}}});
 const r=led.choose({player:'a',routeId:example.id,majorMembers:6,majorLayers:200});
 assert.equal(r.ok,true);assert.equal(r.selection.effectsActive,true);assert.equal(num,1);
});
test('V57: exception from handler cannot leave a half-selected route',()=>{
 const led=new V57EvolutionLedger({handlers:{[example.id]:{install:()=>{throw Error('invalid effect');}}}});
 assert.equal(led.choose({player:'a',routeId:example.id,majorMembers:6,majorLayers:200}).error,'HANDLER_ERROR');
 assert.equal(led.snapshot().choices.length,0);
});
test('V57: runtime shell can read native-like bond state without injecting a layer or piece',()=>{
 const ps={playerId:'p0',alive:true,left:false,ready:false,bonds:{kjeragShip:{active:true,count:6}},layers:{kjeragShip:200}};
 const m={gd:{bondIds:['kjeragShip'],bond:id=>({name:'谢拉格'})},phase:'PREP',round:20,players:new Map([['p0',ps]])};
 const hook=installV57RouteShell(m,{allowResearchShell:true});
 assert.equal(hook.status('p0','谢拉格').eligibility.eligible,true);
 const res=hook.choose('p0',example.id);assert.equal(res.ok,true);
 assert.equal(ps.layers.kjeragShip,200);assert.equal(ps.bonds.kjeragShip.count,6);
 assert.strictEqual(installV57RouteShell(m),hook);
});
test('V57: cannot select with unknown original major mapping',()=>{
 const ps={playerId:'p0',alive:true,left:false,ready:false,bonds:{},layers:{}};
 const m={gd:{bondIds:['other'],bond:()=>({name:'OTHER'})},phase:'PREP',players:new Map([['p0',ps]])};
 assert.equal(installV57RouteShell(m,{allowResearchShell:true}).choose('p0',example.id).error,'UNKNOWN_PLAYER_OR_BOND');
});
test('V57: source audit derives 122 cards and 22 unique official routes, retains unknowns',()=>{
 const a=v57ApprovalAudit(root);
 assert.equal(a.cards.declared,122);assert.equal(a.routes.declared,22);
 assert.ok(a.cards.approvalGaps.tier_not_approved>0);
 assert.equal(a.complete,false);
 assert.ok(a.routes.rows.every(x=>x.hasEffectImplementation===false));
});
test('V57: 96 original PlayerState histories are read as actual earlier evidence',()=>{
 const b=fs.readFileSync(path.join(root,'evidence/v56-user-results/P1_efficient.json'),'utf8');
 const a=v57EconomicAdmission(JSON.parse(b));assert.equal(a.players,96);
 assert.equal(a.cannotProveRealSurvival,true);assert.equal(a.formallyAdmitted,0);
});
test('V57: duplicate 22-route registry is rejected before runtime install',()=>{
 const invalid=V57_CATALOG.map(x=>({...x}));invalid[0].id=invalid[1].id;
 assert.throws(()=>validateRouteCatalog(invalid),/duplicate/);
});
