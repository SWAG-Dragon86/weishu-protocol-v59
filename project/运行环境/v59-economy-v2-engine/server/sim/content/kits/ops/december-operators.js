import { ROWS, COLS } from '../../../constants.js';
import { skillBbOf, talentBb, traitBb } from '../shared/tier1.js';
import { genericSkillSpec } from '../../generic.js';

function jieyun(bb,chess) {
  const focus = skillBbOf(chess,'skchr_bdhkgt_1');
  const wheel = skillBbOf(chess,'skchr_bdhkgt_2');
  const talent = talentBb(chess);
  let travel, repeat;
  return {
    install(battle,unit) {
      const penetration = traitBb(chess).def_penetrate_fixed ?? 0;
      if (penetration) battle.addBuff(unit,{key:'jieyun:penetration',mods:{defIgnoreFlat:penetration},persist:true,allowDead:true});
      const cost = unit.base.cost;
      if (!unit.deployed) unit.base.cost = Math.max(0,cost+talent.runtime_cost);
      battle.on('deploy',event=>{
        if(event.unit !== unit || unit.deploySeq !== 1) return;
        unit.base.cost = cost;
        battle.addBuff(unit,{key:'jieyun:first-deploy',mods:{atkPct:talent.atk}});
      },{owner:unit});
    },
    skills:{
      skchr_bdhkgt_1:{kind:'duration',mods:{atkPct:focus.atk,aspd:focus.attack_speed}},
      skchr_bdhkgt_2:{
        kind:'duration', attack:{noAttack:true},
        onStart({battle,unit,skill}) {
          const [dr,dc] = unit.fwd;
          const x = Math.max(0,Math.min(COLS-1,unit.tileC+3*dc));
          const y = Math.max(0,Math.min(ROWS-1,unit.tileR+3*dr));
          const distance = Math.abs(unit.tileC-x)+Math.abs(unit.tileR-y);
          const pulse = () => {
            if (!unit.alive || !unit.deployed || unit.skill !== skill || !skill.active) return;
            for(const target of battle.enemiesInRadius(x,y,wheel.projectile_range,true)){
              battle.applyStrongest(target,'jieyun:wheel:slow',{duration:wheel.slow_down_duration,
                value:wheel.move_speed,mods:value=>({moveMul:1+value}),source:unit});
              battle.dealDamage({source:unit,target,amount:unit.s.atk*wheel.atk_scale,type:'phys',isSkill:true,
                attackType:'BUFF',tags:['periodic','jieyun:wheel']});
            }
          };
          travel=battle.after(distance/11,()=>{
            if (!unit.alive || !skill.active) return;
            pulse();
            repeat=battle.every(wheel.interval,pulse,{owner:unit});
          },{owner:unit});
        },
        onEnd() { travel?.cancel(); repeat?.cancel(); },
      },
    },
  };
}

function caledo(bb,chess) {
  const cut = skillBbOf(chess,'skchr_caledo_1');
  const mirror = skillBbOf(chess,'skchr_caledo_2');
  const talent = talentBb(chess);
  const moduleScale = traitBb(chess).ep_damage_scale ?? 1;
  function rampage(battle,unit,target,amount) {
    return battle.dealElementDamage({source:unit,target,element:'rampage',
      amount:amount*(unit.blocking.length ? moduleScale : 1),attackType:'ADDITION',
      tags:unit===target ? ['caledo:conversion'] : ['caledo:attack']});
  }
  function rider(ratio) {
    return ({battle,unit,target,dealt})=>{
      if(dealt>0) rampage(battle,unit,target,unit.s.atk*ratio);
    };
  }
  return {
    install(battle,unit) {
      battle.on('beforeAttack',event=>{
        if (event.attacker!==unit || !event.isSkill || !unit.blocking.length) return;
        event.targets=unit.blocking.filter(target=>target.alive && target.blockedBy===unit);
      },{owner:unit});
      battle.on('hpDamage',event=>{
        if (event.target!==unit || !unit.skill?.active || unit.skill.id!=='skchr_caledo_2' ||
            !['phys','arts'].includes(event.dmg.type)) return;
        rampage(battle,unit,unit,event.amount*mirror.ep_damage_ratio);
        event.amount*=1-mirror.damage_resistance;
      },{owner:unit});
      battle.every(1,()=>{
        if (!unit.alive || !unit.deployed || !unit.s.flags.burstLock) return;
        const ratio=unit.findBuff('rampageBurst') ? talent.hp_ratio_2 : talent.hp_ratio_1;
        battle.heal({source:unit,target:unit,amount:unit.s.maxHp*ratio,mode:'regen'});
      },{owner:unit});
    },
    skills:{
      skchr_caledo_1:{kind:'instant',attack:{atkScale:cut.atk_scale,onEachHit:rider(cut.ep_damage_ratio)}},
      skchr_caledo_2:{kind:'duration',mods:{atkPct:mirror.atk,hpPct:mirror.max_hp},
        attack:{onEachHit:rider(mirror['attack@ep_damage_ratio'])}},
    },
  };
}

function bassline(bb,chess,def) {
  const heal = skillBbOf(chess,'skchr_baslin_1');
  const grid = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,0],[0,1],[1,-1],[1,0],[1,1]];
  return {skills:{
    skchr_baslin_1:{
      kind:chess.isGolden ? 'charges' : 'instant',
      trigger:{rule:'DEFAULT',grid,allies:true,hpAtMost:0.5},
      targeting:{rangeGrid:grid},
      attack:{dmgType:'heal',heal:{mode:'single',hpAtMost:0.5},healScale:heal?.heal_scale,projectile:'none'},
    },
    skchr_baslin_2:genericSkillSpec(def.skill,bb,def),
  }};
}

export default {char_4078_bdhkgt:jieyun,char_4169_caledo:caledo,char_4109_baslin:bassline};
