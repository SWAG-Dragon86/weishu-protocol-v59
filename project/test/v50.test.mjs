import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {getRoot,loadSSOT,auditSSOT} from '../src/ssot.mjs';
import {reconcileV44,auditV44} from '../src/audit-v44.mjs';
import {createRun,apply,eligibility} from '../src/economy.mjs';
import {installV50NativeLedger} from '../src/native-ledger.mjs';

const root=getRoot();
const rules=loadSSOT().rules;
const run=()=>createRun(rules);
const bbus=()=>{const handlers=new Map();return{time:0,on(k,fn){handlers.set(k,[...(handlers.get(k)||[]),fn])},emit(k,x){for(const fn of handlers.get(k)||[])fn(x)}}};
const ally={name:'锏',side:'ally',ownerId:'P1'};
const boss={name:'假想敌：胄',side:'enemy',isBoss:true,bossPool:{hp:14000000}};

test('SSOT checksums and all known records',()=>{
 const r=auditSSOT();assert.equal(r.ok,true);assert.equal(r.counts.cards,122);assert.equal(r.counts.routes,22);assert.equal(r.counts.major,11);assert.equal(r.counts.minor,16);
});
test('four states are explicitly present across separate record classes',()=>{
 const s=loadSSOT();
 assert.equal(s.cards.cards.find(x=>x.name==='锏').status,'已定稿');
 assert.equal(s.cards.cards.find(x=>x.name==='锏').customElite.status,'待讨论');
 assert.equal(s.rejections.history.find(x=>x.name==='望').status,'候选');
 assert.equal(s.rejections.history.find(x=>x.name==='缄默德克萨斯').status,'废弃');
});
test('retired and replaced cards never reappear',()=>{
 const s=loadSSOT();
 const names=new Set(s.cards.cards.map(x=>x.name));
 for(const x of s.rejections.history.filter(x=>x.status==='废弃'))assert.equal(names.has(x.name),false,x.name);
});
test('dual-allegiance identity preserved for 锏 and 安哲拉',()=>{
 const s=loadSSOT();const by=n=>s.cards.cards.find(x=>x.name===n);
 assert.deepEqual(by('锏').membership.major.sort(),['卡西米尔','谢拉格'].sort());
 assert.deepEqual(by('安哲拉').membership.major.sort(),['伊比利亚','阿戈尔'].sort());
});
test('break coefficients may not silently become approved',()=>{
 assert.equal(rules.kjerag.break.kAt200,null);assert.equal(rules.kjerag.eternal.dpsAt200,null);
 assert.equal(rules.kjerag.break.coldCanTrigger,false);assert.equal(rules.kjerag.break.deprecatedHalfColdProposal.status,'废弃/替换');
});
test('V4.4 112 cases have exact three-account arithmetic after explicit source labels',()=>{
 const r=auditV44();assert.equal(r.cases,112);assert.equal(r.arithmeticReconciled,112);assert.equal(r.inferredDrone2Pct,16);assert.equal(r.uncreditedEternal,49);assert.equal(r.formalAccepted,0);
});
test('V4.4 drone death in boss1 is distinct from direct damage events',()=>{
 const r=auditV44().records.find(x=>x.bossId==='boss_1'&&x.route==='破冰'&&x.scenario==='00_original');
 assert.equal(r.inferredLifeLoss,288000);assert.equal(r.uncredited,0);assert.equal(r.actualHpChangedTraceCaptured,false);
});
test('V4.4 eternal true damage uncredited to player is explicit',()=>{
 const r=auditV44().records.find(x=>x.bossId==='boss_1'&&x.route==='永冻'&&x.scenario==='03_true_high');
 assert.equal(r.uncredited,4860000);assert.equal(r.inferredLifeLoss,288000);assert.equal(r.arithmeticReconciled,true);
});
test('new native HP ledger records ordinary damage once, hpLoss once, owner credit properly',()=>{
 const b=bbus(),l=installV50NativeLedger(b);
 b.emit('hpChanged',{target:boss,source:ally,credit:ally,delta:-100,kind:'damage',dmg:{type:'phys'}});
 b.emit('damageApplied',{target:boss,source:ally,credit:ally,hpRemoved:100,kind:'damage'});
 b.emit('hpChanged',{target:boss,source:null,credit:ally,delta:-288000,kind:'hpLoss',dmg:{type:'true',tags:['droneLink']}});
 const r=l.finish({poolBefore:14400000,poolAfter:14111900,creditedByEngine:288100});
 assert.equal(r.status,'RECONCILED');assert.equal(r.ordinaryDamage,100);assert.equal(r.nonDamageHpLoss,288000);assert.equal(r.credited,288100);assert.equal(r.events.filter(x=>x.event==='bossHpChanged').length,2);
});
test('uncredited Eternal true damage separated from player credit',()=>{
 const b=bbus(),l=installV50NativeLedger(b);
 b.emit('hpChanged',{target:boss,source:null,credit:null,delta:-90000,kind:'damage',dmg:{type:'true',tags:['custom:kjerag:eternal']}});
 b.emit('damageApplied',{target:boss,source:null,credit:null,hpRemoved:90000,kind:'damage'});
 const r=l.finish({poolBefore:100000,poolAfter:10000,creditedByEngine:0});
 assert.equal(r.status,'RECONCILED');assert.equal(r.unattributed,90000);assert.equal(r.credited,0);
});
test('native ledger detects missing ordinary damageApplied',()=>{
 const b=bbus(),l=installV50NativeLedger(b);
 b.emit('hpChanged',{target:boss,source:ally,credit:ally,delta:-10,kind:'damage',dmg:{type:'phys'}});
 const r=l.finish({poolBefore:100,poolAfter:90,creditedByEngine:10});assert.equal(r.status,'NEEDS_REVIEW');
});
test('economy starts at 6, caps at 19, resets without carrying',()=>{
 const st=run();apply(st,{type:'newRound',round:1});assert.equal(st.gold,6);
 apply(st,{type:'setShopOffers',offers:['雪猎']});apply(st,{type:'buy',name:'雪猎'});assert.equal(st.gold,3);
 for(let n=2;n<=15;n++)apply(st,{type:'newRound',round:n});
 assert.equal(st.gold,19);assert.equal(st.round,15);
});
test('endless refresh is free at and after round15',()=>{
 const st=run();for(let i=1;i<=15;i++)apply(st,{type:'newRound',round:i});
 apply(st,{type:'refreshShop'});assert.equal(st.gold,19);
});
test('insufficient money prevents purchase',()=>{
 const st=run();apply(st,{type:'newRound',round:1});apply(st,{type:'setShopOffers',offers:['雪猎','雪猎','雪猎']});
 apply(st,{type:'buy',name:'雪猎'});apply(st,{type:'buy',name:'雪猎'});assert.throws(()=>apply(st,{type:'buy',name:'雪猎'}),/not enough gold/);
});
test('three copy merge, double merge denied',()=>{
 const st=run();for(let r=1;r<=2;r++){
  apply(st,{type:'newRound',round:r});apply(st,{type:'setShopOffers',offers:['雪猎','雪猎']});
  apply(st,{type:'buy',name:'雪猎'});if(r===1)apply(st,{type:'buy',name:'雪猎'});
 }
 apply(st,{type:'mergeElite',name:'雪猎'});assert.equal(st.elites['雪猎'],true);
 assert.throws(()=>apply(st,{type:'mergeElite',name:'雪猎'}));
});
test('gear never exceeds two slots',()=>{
 const st=run();st.elites['锏']=true;for(let i=0;i<2;i++)apply(st,{type:'grantGear',name:'锏',itemId:`chess_item_1_0${i+1}_e_b`});
 assert.throws(()=>apply(st,{type:'grantGear',name:'锏',itemId:'chess_item_1_03_e_b'}),/slot/);
});
test('stacking de-duplicates events and blocks extra-damage recursion',()=>{
 const st=run();apply(st,{type:'stack',eventId:'x',amount:150});apply(st,{type:'stack',eventId:'x',amount:150});
 assert.equal(st.layer,150);assert.throws(()=>apply(st,{type:'stack',eventId:'z',amount:1,origin:'extraDamage'}),/extra damage/);
});
test('evolution requires layer 200 and six deployed major operators',()=>{
 const st=run();assert.throws(()=>apply(st,{type:'chooseEvolution',route:'破冰'}));
 apply(st,{type:'stack',eventId:'a',amount:200});assert.throws(()=>apply(st,{type:'chooseEvolution',route:'永冻'}),/6 effective/);
});
test('evolution permanently locks after selection',()=>{
 const st=run();for(const x of rules.kjerag.squad.slice(0,6)){st.elites[x]=true;apply(st,{type:'deploy',name:x});}
 apply(st,{type:'stack',eventId:'a',amount:200});apply(st,{type:'chooseEvolution',route:'破冰'});
 assert.throws(()=>apply(st,{type:'chooseEvolution',route:'永冻'}),/permanently/);
});
test('synthetic 300-layer ensemble does not acquire false formal approval',()=>{
 const st=run();rules.kjerag.squad.forEach(name=>{st.elites[name]=true;st.itemsByUnit[name]=[{id:'test1',receipt:'TEST_ONLY'},{id:'test2',receipt:'TEST_ONLY'}];apply(st,{type:'deploy',name});});
 apply(st,{type:'stack',eventId:'a',amount:300});apply(st,{type:'chooseEvolution',route:'破冰'});
 const res=eligibility(st);assert.equal(res.smokeComplete,true);assert.equal(res.status,'BLOCKED_FORMAL');assert.equal(res.battleRequest.requested,false);
});
test('bonus acceleration ceases at 200 while ordinary stacking still continues',()=>{
 const st=run();st.elites=Object.fromEntries(rules.kjerag.squad.slice(0,6).map(x=>[x,true]));for(const x of rules.kjerag.squad.slice(0,6))apply(st,{type:'deploy',name:x});apply(st,{type:'activateBonusStacking',stackerIds:['雪猎','灵知']});apply(st,{type:'stack',eventId:'b',origin:'bonusAcceleration',amount:250});
 assert.equal(st.layer,200);
 assert.throws(()=>apply(st,{type:'stack',eventId:'b2',origin:'bonusAcceleration',amount:30}),/stopped/);
 apply(st,{type:'stack',eventId:'normal',origin:'normalApprovedLater',amount:100});assert.equal(st.layer,300);
});
test('failed additional-damage recursion does not consume de-duplication key',()=>{
 const st=run();assert.throws(()=>apply(st,{type:'stack',eventId:'x',origin:'extraDamage',amount:1}));
 assert.equal(st.seen.has('x'),false);apply(st,{type:'stack',eventId:'x',origin:'ordinary',amount:1});
 assert.equal(st.layer,1);
});
test('two identical IDs cannot activate pre-200 stacking acceleration',()=>{
 const st=run();st.rules.kjerag.squad.slice(0,6).forEach(n=>{st.elites[n]=true;apply(st,{type:'deploy',name:n});});
 assert.throws(()=>apply(st,{type:'activateBonusStacking',stackerIds:['灵知','灵知']}));
});
test('source harvesting can extract E2 elite and module alternatives without approving them',async()=>{
 const {extractCandidates}=await import('../src/source-harvest.mjs');
 const sample={'chess_char_4_13_b':{name:'灵知',isGolden:true,tier:4,stats:{atk:500},skills:[{skillId:'S2',spCost:7}],modules:[{uniEquipId:'modX',level:1}]},
  'chess_char_4_13_a':{name:'灵知',isGolden:false,tier:4}, 'chess_char_4_14_b':{name:'其他'}};
 const out=extractCandidates('灵知',sample,'test');assert.equal(out.length,2);
 const elite=out.find(x=>x.isGolden);assert.equal(elite.skillOptions[0].cost,7);
 assert.equal(elite.moduleOptions[0].id,'modX');assert.equal(elite.version,'test');
});
test('Harmony contributes one effective major member without adding a physical operator',async()=>{
 const {effectiveMajorCount}=await import('../src/economy.mjs');
 const st=run();for(const name of rules.kjerag.squad.slice(0,5)){st.elites[name]=true;apply(st,{type:'deploy',name});}
 assert.equal(effectiveMajorCount(st),5);
 apply(st,{type:'setHarmonyContribution',value:1,evidence:'UNVERIFIED'});
 assert.equal(effectiveMajorCount(st),6);assert.equal(st.deployed.length,5);
 apply(st,{type:'stack',eventId:'x',amount:200});apply(st,{type:'chooseEvolution',route:'永冻'});
 assert.equal(eligibility(st).status,'BLOCKED_FORMAL');
});
test('V5.0 canonical lock detects unsanctioned edit without mutating source data',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'weishu-v5-lock-'));
 try{
  const data=path.join(temp,'data');fs.mkdirSync(data);
  for(const f of fs.readdirSync(path.join(root,'data')).filter(x=>x.endsWith('.json')))fs.copyFileSync(path.join(root,'data',f),path.join(data,f));
  const target=path.join(data,'rules.json');fs.appendFileSync(target,' ');
  const report=auditSSOT(temp);assert.equal(report.ok,false);
  assert.match(report.errors.join(';'),/未授权更改/);
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
});
