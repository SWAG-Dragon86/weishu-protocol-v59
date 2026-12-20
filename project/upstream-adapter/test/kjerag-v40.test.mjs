import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {installKjeragNative,isReadyForFormalValidation} from '../src/kjerag-native.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base=JSON.parse(fs.readFileSync(path.join(root,'data/project-rules.json'),'utf8'));
const deepcopy=x=>structuredClone(x);
function entity(name,side='ally',boss=false){
 const buffs=[];const out={name,side,isBoss:boss,alive:true,deployed:true,kind:boss?'enemy':'op',defId:boss?'enemy_9013_acstmk':'mock-op',buffs,
 s:{atk:200,flags:{}},mem:{},rangeKeys:['1,2'],profile:{},
 findBuff(id){return buffs.find(x=>x.key===id || x.status===id)||null;}, markDirty(){}};
 return out;
}
function stub(){const boss=entity('假想敌：胄','enemy',true),other=entity('普通敌人','enemy',false),degen=entity('锏');
 const battle={time:0,enemies:[boss,other],allyUnits:[degen],_hooks:{},
 on(k,fn,opt){(this._hooks[k]??=[]).push({fn,priority:opt?.priority??0});this._hooks[k].sort((a,b)=>b.priority-a.priority);},
 emit(k,x){for(const {fn} of this._hooks[k]||[])fn(x);return x;},
 addBuff(target,b){const x={...b,timeLeft:b.duration};target.buffs.push(x);if(target.isBoss&&b.flags?.virtualFreeze){target.s.flags.freeze=true;target.s.flags.stun=false;}return x;},
 removeBuff(target,k){const i=target.buffs.findIndex(b=>b.key===k);if(i>=0)target.buffs.splice(i,1);if(k==='freeze')target.s.flags.freeze=false;},
 applyStatus(target,key,options={}){this.addBuff(target,{key,status:key,duration:options.duration,source:options.source});return true;},
 enemiesInKeys(){return [boss,other]},
 dealDamage({target,amount}){return target.alive ? amount:0;},
 };
 return {battle,boss,other,degen};
}

test('virtual freeze exposes native frozen flag but keeps Boss action enabled',()=>{
 const {battle,boss,degen}=stub();const state=installKjeragNative(battle,{rules:base,route:'永冻'});
 battle.applyStatus(boss,'cold',{source:degen,duration:3});battle.applyStatus(boss,'cold',{source:degen,duration:4});
 assert.equal(boss.s.flags.freeze,true);
 assert.equal(boss.s.flags.stun,false);
 assert.equal(boss.findBuff('freeze').flags.virtualFreeze,true);
 assert.equal(boss.findBuff('freeze').flags.freeze,true);
 assert.equal(state.virtualFreezeCreated,1);
});

test('incompatible native engine is rejected rather than freezing a Boss',()=>{
 const {battle,boss,degen}=stub();const add=battle.addBuff.bind(battle);
 battle.addBuff=(target,b)=>{const x=add(target,b);if(b.flags?.virtualFreeze)target.s.flags.stun=true;return x;};
 installKjeragNative(battle,{rules:base,route:'永冻'});
 battle.applyStatus(boss,'cold',{source:degen,duration:3});
 assert.throws(()=>battle.applyStatus(boss,'cold',{source:degen,duration:3}),/Unit virtualFreeze patch/);
});

test('upstream Gnosis receives native freeze flag without invented manual 1.5 buff',()=>{
 const {battle,boss,degen}=stub();let called=0;
 battle.applyStrongest=()=>{called++};
 installKjeragNative(battle,{rules:base,route:'永冻'});
 battle.applyStatus(boss,'freeze',{source:degen,duration:5});
 battle.emit('tick',{dt:1/30});
 assert.equal(called,0);
 assert.equal(boss.s.flags.freeze,true);
});

test('Aurora native frozen damage is handled once by the upstream kit',()=>{
 const {battle,boss,degen}=stub();
 const aur=entity('极光');aur.skill={active:true,id:'skchr_aurora_2'};aur.def={skill:{bb:{atk:0.5,atk_scale:4}}};
 installKjeragNative(battle,{rules:base,route:'永冻'});
 battle.applyStatus(boss,'freeze',{source:degen,duration:5});
 const dmg={isAttack:true,mul:2};battle.emit('hit',{source:aur,target:boss,dmg});
 assert.equal(dmg.mul,2); // upstream native kit will apply actual modifier once
});

test('锏 finisher chills every ranged enemy before its hit when duration explicitly supplied',()=>{
 const rules=deepcopy(base);rules.virtualFreeze.degenFinisherColdSeconds=2.75;
 const {battle,boss,other,degen}=stub();
 degen.mem.dgbFinale=true;
 const events=[];installKjeragNative(battle,{rules,route:'破冰',audit:events});
 battle.applyStatus(boss,'cold',{source:degen,duration:1});
 battle.emit('hit',{source:degen,target:boss,dmg:{isSkill:true}});
 assert.equal(boss.s.flags.freeze,true);
 assert.ok(other.findBuff('cold'));
 const count=events.filter(x=>x.kind==='锏终结斩前施寒').length;
 battle.emit('hit',{source:degen,target:other,dmg:{isSkill:true}});
 assert.equal(events.filter(x=>x.kind==='锏终结斩前施寒').length,count);
 assert.equal(count,2);
});

test('finisher with undetermined duration is logged and cannot silently assign cold seconds',()=>{
 const {battle,boss,degen}=stub(),events=[];
 degen.mem.dgbFinale=true;
 installKjeragNative(battle,{rules:base,route:'破冰',audit:events});
 battle.emit('hit',{source:degen,target:boss,dmg:{isSkill:true}});
 assert.equal(boss.findBuff('cold'),null);
 assert.equal(events.filter(x=>x.kind==='锏终结斩施寒未准入').length,1);
 assert.equal(isReadyForFormalValidation(base),false);
});

test('patch tool detects both exact upstream anchor points without editing the repository',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'yoshu-v40-patchtest-'));
 try{
  const units=path.join(d,'server/sim/units.js');
  const effects=path.join(d,'server/sim/attack/effects.js');
  const hit=path.join(d,'server/sim/attack/hit.js');
  fs.mkdirSync(path.dirname(units),{recursive:true});fs.mkdirSync(path.dirname(effects),{recursive:true});
  const originalUnits='class Unit { x(){const s={flags:{}}; s.flags.stun = !!(flags.stun || flags.freeze || flags.sleep || flags.levitate); return s;} }';
  const originalEffects="const buffs = target.buffs.filter(b => typeof b.injury === 'function' || b.mods?.[takenKey] != null).sort((a,b)=>0);";
  const originalHit='const estimate = estimateTargetDamage(final, type, ts);';
  fs.writeFileSync(units,originalUnits);fs.writeFileSync(effects,originalEffects);fs.writeFileSync(hit,originalHit);
  const output=execFileSync(process.execPath,[path.join(root,'bin/patch-upstream.mjs'),'--repo',d],{encoding:'utf8'});
  const r=JSON.parse(output);
  assert.equal(r.changes.length,3);
  assert.equal(r.changes.every(x=>x.status==='ready'),true);
  assert.equal(fs.readFileSync(units,'utf8'),originalUnits);
  assert.equal(fs.readFileSync(effects,'utf8'),originalEffects);
  assert.equal(fs.readFileSync(hit,'utf8'),originalHit);
 }finally{fs.rmSync(d,{recursive:true,force:true});}
});
