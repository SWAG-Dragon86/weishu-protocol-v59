import test from 'node:test';
import assert from 'node:assert/strict';
import {installV44Telemetry} from '../src/v44-telemetry.mjs';
import {routeCoefficients,isReadyForFormalValidation} from '../src/kjerag-native.mjs';
import fs from 'node:fs';

const base=JSON.parse(fs.readFileSync(new URL('../data/project-rules.json',import.meta.url),'utf8'));
function stub(){
  const hooks={};
  const op={id:1,name:'锏',side:'ally',kind:'op',alive:true,deployed:true,canAct:true,
    hp:1000,items:['chess_item_5_02_e_b'],skill:{id:'skchr_blkkgt_3',sp:18,active:true},
    s:{atk:740,aspd:100,flags:{}},def:{loadout:{moduleId:'uniequip_002_blkkgt'}},buffs:[]};
  const boss={id:2,name:'测试Boss',side:'enemy',isBoss:true,alive:true,canAct:true,
    hp:10000,x:8,y:4,s:{flags:{virtualFreeze:true,freeze:true,stun:false}}};
  const battle={time:0,allyUnits:[op],enemies:[boss],
    on(k,fn){(hooks[k]??=[]).push(fn)},emit(k,ctx){for(const h of hooks[k]??[])h(ctx)}};
  return {battle,op,boss};
}
test('V4.4 telemetry records genuine boss HP damage and operator attribution',()=>{
  const {battle,op,boss}=stub();const t=installV44Telemetry(battle);
  battle.emit('damageApplied',{source:op,credit:op,target:boss,hpRemoved:390,amount:400,
    dmg:{type:'phys',isSkill:true,attackId:12,tags:['slash','skill']}});
  assert.equal(t.summaries.acceptedDamageByActor['锏'],390);
  assert.equal(t.summaries.damageByActorType['锏:phys'],390);
  assert.equal(t.summaries.damageByActorSkill['锏:skill'],390);
  assert.equal(t.summaries.operatorBossHits['锏'],1);
  assert.equal(t.events.find(x=>x.kind==='damageApplied')?.hpRemoved,390);
});
test('V4.4 telemetry preserves source-less route damage attribution correctly',()=>{
  const {battle,boss}=stub();const t=installV44Telemetry(battle);
  battle.emit('damageApplied',{source:null,credit:null,target:boss,amount:35,hpRemoved:35,
    dmg:{type:'true',tags:['custom:kjerag:eternal'],isSkill:false,isAttack:false}});
  assert.equal(t.summaries.acceptedDamageByActor.UNATTRIBUTED,35);
  assert.equal(t.events[0]?.tags?.[0],'custom:kjerag:eternal');
});
test('V4.4 telemetry tracks skill starts and native unit identity',()=>{
  const {battle,op}=stub();const t=installV44Telemetry(battle);
  battle.emit('skillStart',{unit:op,skill:op.skill,reason:'auto'});
  battle.emit('skillEnd',{unit:op,skill:op.skill,reason:'complete'});
  assert.equal(t.summaries.skillStarts['锏:skchr_blkkgt_3'],1);
  assert.equal(t.summaries.skillEnds['锏:skchr_blkkgt_3'],1);
  const payload=t.finish();
  assert.deepEqual(payload.summaries.itemIdsInstalledAtRuntime.锏,['chess_item_5_02_e_b']);
  assert.equal(payload.summaries.moduleIdsAtRuntime.锏,'uniequip_002_blkkgt');
});
test('V4.4 telemetry distinguishes virtual freeze that still acts from unexpected immobilization',()=>{
  const {battle,boss}=stub();const t=installV44Telemetry(battle,{sampleEvery:0.1});
  battle.time=0; battle.emit('tick',{});
  battle.time=0.12;boss.canAct=false;battle.emit('tick',{});
  assert.equal(t.summaries.bossFreezeCanActSamples,2);
  assert.equal(t.summaries.bossFrozenCannotActSamples,1);
});
test('V4.4 telemetry stores positional data without circular serialization',()=>{
  const {battle,boss}=stub();boss.blockedBy=boss;const t=installV44Telemetry(battle);
  battle.emit('tick',{});
  assert.equal(t.summaries.bossPositionSamples[0].name,'测试Boss');
  assert.equal(t.summaries.bossPositionSamples[0].blockedBy,'测试Boss');
  assert.doesNotThrow(()=>JSON.stringify(t.finish()));
});
test('V4.4 telemetry event quota is enforced without corrupting aggregates',()=>{
  const {battle,op,boss}=stub();const t=installV44Telemetry(battle,{maxEvents:1});
  for(let i=0;i<9;i++)battle.emit('damageApplied',{source:op,credit:op,target:boss,amount:1,hpRemoved:1,dmg:{type:'phys'}});
  assert.equal(t.events.length,1);
  assert.equal(t.summaries.droppedEvents,8);
  assert.equal(t.summaries.acceptedDamageByActor.锏,9);
});
test('unapproved route coefficients are still disabled in the authoritative config',()=>{
  assert.equal(routeCoefficients(base,'破冰',300).enabled,false);
  assert.equal(routeCoefficients(base,'永冻',300).enabled,false);
  assert.equal(isReadyForFormalValidation(base),false);
});
test('experimental route coefficients may be calculated without declaring them canon',()=>{
  const c=structuredClone(base);
  Object.assign(c.break,{status:'研究候选',damageType:'phys',kAt200:35,growthPerLayer:0.25});
  Object.assign(c.eternal,{status:'研究候选',dpsAt200:35000,growthPerLayer:200});
  assert.equal(routeCoefficients(c,'破冰',300).k,60);
  assert.equal(routeCoefficients(c,'永冻',300).perSecond,55000);
  assert.equal(isReadyForFormalValidation(c),false);
});
test('historical 317x break and cold 4.35x remain disabled',()=>{
  assert.equal(base.break.kAt200,null);
  assert.equal(base.historicalColdMultiplier.use,false);
});
test('V4.4 telemetry collects enemy-spawn and attack hooks',()=>{
  const {battle,op,boss}=stub();const t=installV44Telemetry(battle);
  battle.emit('enemySpawn',{enemy:boss});
  battle.emit('attack',{attacker:boss,targets:[op],isSkill:true});
  battle.emit('enemyAttackStart',{enemy:boss,targets:[op]});
  assert.equal(t.summaries.enemySpawns,1);
  assert.equal(t.summaries.bossAttackStarts,1);
  assert.ok(t.events.some(x=>x.kind==='enemyAttackStart'));
});
