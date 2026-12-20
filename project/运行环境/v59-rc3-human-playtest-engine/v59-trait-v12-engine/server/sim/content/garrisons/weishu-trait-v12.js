// Copied into the isolated native garrison directory by the trait build.
import * as S from '../support/index.js';
import { frontOf } from '../../dir.js';

const ids = value => String(value ?? '').split(',').filter(Boolean);
const direct = dmg => (dmg?.isAttack || dmg?.isSkill) && !dmg.tags?.some(tag =>
  ['dot','periodic','addition'].includes(tag) || String(tag).startsWith('custom:'));
const gain = (battle, it, amount=it.bb.bond_add_count, bonds=ids(it.bbStr.bond_id)) => S.gainLayers(battle,{
  playerId:it.unit.ownerId, source:it.unit, bonds, n:amount, reason:'garrison', cap:it.cap, capKey:it.capKey,
});
const isAlly = (unit,target) => S.isOp(target) && S.onField(target) && target.ownerId===unit.ownerId;
const steps = (battle,it) => Math.floor(ids(it.bbStr.bond_id).reduce((n,bond)=>
  n+S.bondLayers(battle,it.unit.ownerId,bond),0)/it.bb.step);

function layerRecipients(battle,list,front){
  const uses=new WeakMap();
  battle.on('weishuLayerSettled', event => {
    const { source, playerId, bondId, amount, reason, group, tile }=event;
    if(!S.isOp(source)||!tile||reason==='trait-v12:copy'||source.ownerId!==playerId||!S.bondActive(battle,playerId,bondId))return;
    for(const it of list){
      const owner=it.unit;
      if(owner===source||!S.onField(owner)||owner.ownerId!==playerId)continue;
      const [r,c]=tile;
      let bonus;
      if(front){
        const [rr,cc]=frontOf(owner.tileR,owner.tileC,owner.dir);
        if(r!==rr||c!==cc||!ids(it.bbStr.bond_id).some(b=>S.unitBonds(source).includes(b)))continue;
        bonus=Math.max(1,Math.floor(amount*it.bb.ratio));
      } else {
        if(Math.max(Math.abs(owner.tileR-r),Math.abs(owner.tileC-c))!==1)continue;
        let bySource=uses.get(owner);
        if(!bySource){bySource=new WeakMap();uses.set(owner,bySource);}
        let use=bySource.get(source);
        if(!use){use={group:null,count:0};bySource.set(source,use);}
        if(group!==use.group){
          if(use.count>=it.bb.opportunities)continue;
          use.group=group;
          use.count++;
        }
        bonus=amount;
      }
      battle.addLayers(playerId,bondId,bonus,'trait-v12:copy',{source:owner});
    }
  });
}

export const TRAIT_INSTALLERS = {
  weishu_trait_first_layer_copy(battle,list){layerRecipients(battle,list,false);},
  weishu_trait_front_layer_bonus(battle,list){layerRecipients(battle,list,true);},
  weishu_trait_skill_layers(battle,list){
    battle.on('skillStart',({unit})=>{for(const it of list)if(it.unit===unit)gain(battle,it);});
  },
  weishu_trait_ally_skill_layers(battle,list){
    battle.on('skillStart',({unit})=>{
      for(const it of list)if(it.unit!==unit&&S.onField(it.unit)&&isAlly(it.unit,unit)&&S.unitBonds(unit).includes('yanShip'))gain(battle,it);
    });
  },
  weishu_trait_knockout_layers(battle,list){
    battle.on('death',({unit,reason,killer})=>{
      if(reason!=='killed')return;
      const credit=killer?.ownerUnit??killer;
      for(const it of list)if(it.unit===unit||it.unit===credit)gain(battle,it);
    });
  },
  weishu_trait_row_skill_layers(battle,list){
    battle.on('skillStart',({unit})=>{
      for(const it of list){
        if(it.unit!==unit)continue;
        const bond=S.topActiveBond(battle,unit.ownerId);
        if(!bond)continue;
        const neighbours=battle.allyUnits.filter(ally=>isAlly(unit,ally)&&ally.tileR===unit.tileR).length;
        const amount=Math.min(it.cap-(it.total??0),(3+neighbours)*it.bb.factor);
        it.total=(it.total??0)+gain(battle,it,amount,[bond]);
      }
    });
  },
  weishu_trait_row_damage(battle,list){
    battle.on('damageCalculate',({source,dmg})=>{
      if(!direct(dmg))return;
      for(const it of list){
        const owner=it.unit;
        if(!owner.skill?.active||!S.onField(owner)||!isAlly(owner,source)||owner.tileR!==source.tileR)continue;
        const layers=S.bondActive(battle,owner.ownerId,'lateranoShip')?S.bondLayers(battle,owner.ownerId,'lateranoShip'):0;
        dmg.mul*=1+it.bb.base+Math.floor(layers/20)*it.bb.per;
      }
    });
  },
  weishu_trait_skill_damage(battle,list){
    battle.on('damageCalculate',({source,dmg})=>{
      if(!dmg?.isSkill||!direct(dmg))return;
      for(const it of list)if(it.unit===source)dmg.mul*=1+steps(battle,it)*it.bb.scale;
    });
  },
  weishu_trait_stats(battle,list){
    const sync=it=>{
      const actor=it.unit, n=steps(battle,it);
      const targets=it.bb.summon?battle.allyUnits.filter(u=>u===actor||(u.kind==='token'&&u.ownerUnit===actor)):[actor];
      for(const unit of targets){
        if(!S.onField(unit))continue;
        const key=`gar:${it.gid}`;
        const mods={atkPct:n*it.bb.atkPct,...(it.bb.defPct?{defPct:n*it.bb.defPct}:{})};
        if(it.bb.skillResist&&unit.skill?.active)mods.dmgTakenMul=1-it.bb.skillResist;
        battle.addBuff(unit,{key,mods,refresh:'replace'});
      }
    };
    battle.on('deploy',({unit})=>{for(const it of list)if(it.unit===unit||(it.bb.summon&&unit.ownerUnit===it.unit))sync(it);});
    battle.on('weishuLayerSettled',({playerId,bondId})=>{for(const it of list)if(it.unit.ownerId===playerId&&ids(it.bbStr.bond_id).includes(bondId))sync(it);});
    for(const event of ['skillStart','skillEnd'])battle.on(event,({unit})=>{
      for(const it of list)if(it.unit===unit&&it.bb.skillResist)sync(it);
    });
  },
};
