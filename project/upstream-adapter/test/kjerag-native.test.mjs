import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {installKjeragNative,routeCoefficients,isReadyForFormalValidation} from '../src/kjerag-native.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const standard=JSON.parse(fs.readFileSync(path.join(root,'data','project-rules.json'),'utf8'));
const clone=v=>structuredClone(v);
function unit(name,side='ally',boss=false){const buffs=[];return {
 name,side,isBoss:boss,alive:true,deployed:true,kind:boss?'enemy':'op',defId:boss?'enemy_9013_acstmk':'chess_x',s:{atk:100,flags:{}},buffs,
 findBuff(key){return buffs.find(b=>b.key===key||b.status===key)||null;}
};}
function battleStub(){const boss=unit('假想敌：胄','enemy',true);const g=unit('灵知');const a=unit('锏');
 const b={time:0,dt:1/30,enemies:[boss],allyUnits:[g,a],_hooks:Object.create(null),health:1000000,
 on(name,fn){(this._hooks[name]??=[]).push(fn);},
 emit(name,ctx){for(const h of this._hooks[name]||[])h(ctx);return ctx;},
 addBuff(t,o){const old=t.findBuff(o.key);if(old){Object.assign(old,o,{timeLeft:o.duration});return old;}const nb={...o,timeLeft:o.duration};t.buffs.push(nb);return nb;},
 removeBuff(t,key){const i=t.buffs.findIndex(x=>x.key===key);if(i>=0)t.buffs.splice(i,1);},
 applyStatus(t,key,opts){this.addBuff(t,{key,status:key,duration:opts.duration,source:opts.source,flags:key==='freeze'?{freeze:true,stun:true}:{cold:true}});return true;},
 enemiesInKeys(){return [boss]},applyStrongest(){},
 dealDamage(req){const v=Math.min(this.health,req.amount);this.health-=v;this.emit('damageApplied',{source:req.source,credit:req.credit,target:req.target,dmg:req,hpRemoved:v});return v;},
 tick(){for(const u of [...this.enemies,...this.allyUnits])for(const buff of [...u.buffs]){if(Number.isFinite(buff.timeLeft)){buff.timeLeft-=this.dt;if(buff.timeLeft<=0)this.removeBuff(u,buff.key);}}this.emit('tick',{dt:this.dt});this.time+=this.dt;}
 };return {b,boss,g,a};}

test('baseline rules preserve 11-covenant project constraints as unapproved numeric fields',()=>{
 assert.equal(standard.scope.layer,300);assert.equal(standard.scope.allGolden,true);assert.equal(standard.squad.length,8);
 assert.equal(standard.historicalColdMultiplier.use,false);
 assert.equal(standard.break.damageType,null);assert.equal(standard.break.kAt200,null);
 assert.equal(standard.eternal.dpsAt200,null);assert.equal(isReadyForFormalValidation(standard),false);
});
test('Kjerag major route numeric coefficient is not silently inferred',()=>{
 assert.equal(routeCoefficients(standard,'破冰').enabled,false);
 assert.equal(routeCoefficients(standard,'永冻').enabled,false);
 assert.throws(()=>routeCoefficients(standard,'unknown'));assert.throws(()=>routeCoefficients(standard,'破冰',199));
});
test('second cold makes virtual freeze without native stop flags',()=>{
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules:standard,route:'破冰'});
 b.applyStatus(boss,'cold',{source:a,duration:3});assert.ok(boss.findBuff('cold'));
 b.applyStatus(boss,'cold',{source:a,duration:5});assert.equal(boss.findBuff('cold'),null);
 assert.ok(boss.findBuff('freeze'));assert.equal(boss.findBuff('freeze').mods.resFlat,-15);
 assert.equal(boss.findBuff('freeze').flags.stun,undefined);assert.equal(st.virtualFreezeCreated,1);
});
test('third cold refreshes only, no duplicate freeze entry',()=>{
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules:standard,route:'永冻'});
 b.applyStatus(boss,'cold',{source:a,duration:4});b.applyStatus(boss,'cold',{source:a,duration:3});
 b.applyStatus(boss,'cold',{source:a,duration:6});assert.equal(st.virtualFreezeCreated,1);
 assert.equal(st.virtualFreezeRefreshed,1);assert.equal(boss.buffs.filter(x=>x.key==='freeze').length,1);
 assert.equal(boss.findBuff('freeze').timeLeft,6);
});
test('native direct freeze is converted without bypassing allys statuses',()=>{
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules:standard,route:'永冻'});
 assert.equal(b.applyStatus(boss,'freeze',{source:a,duration:4}),true);assert.equal(st.virtualFreezeCreated,1);
 assert.equal(boss.s.flags.freeze,undefined);b.applyStatus(a,'freeze',{source:boss,duration:1});
 assert.equal(a.findBuff('freeze').flags.stun,true);
});
test('Cold alone never triggers or consumes Break, even on successful direct hit',()=>{
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules:standard,route:'破冰'});
 b.applyStatus(boss,'cold',{source:a,duration:2});
 b.emit('damageApplied',{source:a,target:boss,dmg:{isAttack:true,tags:[]},hpRemoved:100});
 assert.equal(st.directBreakCold,0);assert.equal(st.breakDamage,0);assert.ok(boss.findBuff('cold'));
});
test('a direct hit on virtual frozen boss is full-power, and extra cannot recurse',()=>{
 const rules=clone(standard);rules.break={...rules.break,damageType:'arts',kAt200:2,growthPerLayer:0};
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules,route:'破冰'});
 b.applyStatus(boss,'cold',{source:a,duration:4});b.applyStatus(boss,'cold',{source:a,duration:4});
 b.emit('damageApplied',{source:a,target:boss,dmg:{isSkill:true,tags:[]},hpRemoved:100});
 assert.equal(st.directBreakFrozen,1);assert.equal(st.breakDamage,200);
 assert.equal(st.perOperatorExtra['锏'],200);assert.equal(boss.findBuff('freeze'),null);
});
test('additional damage event with custom tag never triggers state consumption',()=>{
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules:standard,route:'破冰'});
 b.applyStatus(boss,'cold',{source:a,duration:2});
 b.emit('damageApplied',{source:a,target:boss,dmg:{isAttack:true,tags:['custom:kjerag:eternal']},hpRemoved:10});
 assert.equal(st.directBreakCold,0);assert.ok(boss.findBuff('cold'));
});
test('non-direct hit and zero-damage hit never consume cold',()=>{
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules:standard,route:'破冰'});
 b.applyStatus(boss,'cold',{source:a,duration:2});
 b.emit('damageApplied',{source:a,target:boss,dmg:{isAttack:false,tags:[]},hpRemoved:10});
 b.emit('damageApplied',{source:a,target:boss,dmg:{isAttack:true,tags:[]},hpRemoved:0});
 assert.ok(boss.findBuff('cold'));assert.equal(st.directBreakCold,0);
});
test('eternal seconds inherit neither personal damage nor frozen-preference bonus in raw amount',()=>{
 const rules=clone(standard);rules.eternal={...rules.eternal,dpsAt200:100,growthPerLayer:1};
 const {b,boss,a}=battleStub(),st=installKjeragNative(b,{rules,route:'永冻',layer:300});
 b.applyStatus(boss,'freeze',{source:a,duration:6});
 for(let i=0;i<95;i++)b.tick();
 assert.equal(st.eternalDamage,600);assert.equal(st.breakDamage,0);
 assert.equal(st.freezeSeconds>3,true);
});
test('no official passing claim can arise from numeric test parameters alone',()=>{
 const r=clone(standard);r.break.status='已定稿';r.break.damageType='arts';r.break.kAt200=2;r.break.growthPerLayer=.02;
 r.eternal.status='已定稿';r.eternal.dpsAt200=100;r.eternal.growthPerLayer=10;
 assert.equal(isReadyForFormalValidation(r),false);
});

test('Aurora on virtually frozen Boss gets source blackboard damage rule without stopping Boss',()=>{
 const {b,boss,a}=battleStub();const aur=unit('极光');aur.def={skill:{bb:{atk:0.6,atk_scale:3}}};
 aur.skill={id:'skchr_aurora_2',active:true};b.allyUnits.push(aur);
 const st=installKjeragNative(b,{rules:standard,route:'永冻'});
 b.applyStatus(boss,'freeze',{source:a,duration:4});
 const ctx={source:aur,target:boss,dmg:{isAttack:true,mul:1,tags:[]}};
 b.emit('hit',ctx);
 assert.ok(Math.abs(ctx.dmg.mul-1.875)<1e-12);
 assert.equal(st.auroraFrozenHitsAdjusted,1);
 assert.equal(boss.s.flags.stun,undefined);
});
test('Aurora virtual-frozen hit never invents missing blackboard',()=>{
 const {b,boss,a}=battleStub();const aur=unit('极光');aur.def={skill:{bb:{}}};aur.skill={id:'skchr_aurora_2',active:true};
 const st=installKjeragNative(b,{rules:standard,route:'永冻'});b.applyStatus(boss,'freeze',{source:a,duration:4});
 const ctx={source:aur,target:boss,dmg:{isAttack:true,mul:1}};b.emit('hit',ctx);
 assert.equal(ctx.dmg.mul,1);assert.equal(st.auroraFrozenHitsSkippedMissingBlackboard,1);
});
test('Eternal true pulse excludes Gnosis only during pulse and restores exact buff',()=>{
 const rules=clone(standard);rules.eternal={...rules.eternal,dpsAt200:100,growthPerLayer:0};
 const {b,boss,a}=battleStub();
 rules.virtualFreeze.nativeAllyBuffBypass=false; // explicitly verify retained V3.9 fallback shim
 const nativeDeal=b.dealDamage.bind(b);
 b.dealDamage=req=>{const frag=boss.findBuff('gnosis:fragile');
    if(frag&&req.tags?.includes('custom:kjerag:eternal'))throw new Error('fragile leaked into Eternal');
    return nativeDeal(req);
 };
 const st=installKjeragNative(b,{rules,route:'永冻'});
 b.applyStatus(boss,'freeze',{source:a,duration:5});
 const frozenFrag={key:'gnosis:fragile',timeLeft:10,mods:{dmgTakenMul:1.5}};boss.buffs.push(frozenFrag);
 for(let i=0;i<70;i++)b.tick();
 assert.equal(boss.findBuff('gnosis:fragile'),frozenFrag);
 assert.equal(st.eternalDamage,200);assert.equal(st.gnosisBuffTemporarilyBypassed,2);
});
