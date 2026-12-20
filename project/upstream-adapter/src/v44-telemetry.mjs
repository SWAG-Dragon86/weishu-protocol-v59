/**
 * V4.4: read-only battle telemetry. Does NOT replace upstream targeting, movement,
 * damage, skill or item logic. Hooks attach to the actual Stronghold Battle instance.
 * Use low serialization depth: native unit objects are cyclic and must never be JSON-stringified.
 */
const round = v => Number.isFinite(v) ? Number(v.toFixed(5)) : null;
const text = v => typeof v === 'string' ? v : v?.name ?? v?.defId ?? v?.id ?? null;
const isBoss = u => !!(u?.side === 'enemy' && u?.isBoss);
const simpleTags = x => Array.isArray(x) ? x.map(String).slice(0,12) : [];
const arr = x => Array.isArray(x) ? x : [];
const flags = u => ({freeze:!!u?.s?.flags?.freeze,virtualFreeze:!!u?.s?.flags?.virtualFreeze,
  stun:!!u?.s?.flags?.stun,cold:!!u?.s?.flags?.cold,canAct:!!u?.canAct});
function add(o,k,v=1){o[k]=(o[k]??0)+v;}
export function installV44Telemetry(battle,{maxEvents=25000,sampleEvery=0.5}={}){
  if(!battle || typeof battle.on!=='function')throw new TypeError('installV44Telemetry requires native Battle hooks');
  const events=[], summaries={
    acceptedDamageByActor:{}, damageByActorType:{}, damageByActorSkill:{}, skillStarts:{},skillEnds:{},
    operatorDamageByTarget:{}, operatorBossHits:{}, bossDamageEvents:0,
    bossSkillStarts:0,bossAttackStarts:0,allyDeaths:[],enemySpawns:0,
    bossPositionSamples:[],allySamples:[],perTargetDamageTotals:{},
    bossFreezeCanActSamples:0,bossFrozenCannotActSamples:0,
    capturedEvents:0,droppedEvents:0,attackCountByActor:{},
    itemIdsInstalledAtRuntime:{},moduleIdsAtRuntime:{},
  };
  function stamp(kind,extra={}){
    summaries.capturedEvents++;
    if(events.length >= maxEvents){summaries.droppedEvents++;return;}
    events.push({t:round(battle.time??0),kind,...extra});
  }
  battle.on('skillStart',({unit,skill,reason}={})=>{
    if(!unit)return;
    const name=text(unit),id=skill?.id??unit.skill?.id??'unknown';
    add(summaries.skillStarts,`${name}:${id}`);
    if(isBoss(unit))summaries.bossSkillStarts++;
    stamp('skillStart',{unit:name,side:unit.side,skill:id,reason,sp:round(skill?.sp??unit.skill?.sp)});
  });
  battle.on('skillEnd',({unit,skill,reason}={})=>{
    if(!unit)return;
    add(summaries.skillEnds,`${text(unit)}:${skill?.id??unit.skill?.id??'unknown'}`);
    stamp('skillEnd',{unit:text(unit),side:unit.side,skill:skill?.id??unit.skill?.id??null,reason});
  });
  battle.on('attack',({attacker,targets,isSkill}={})=>{
    if(!attacker)return;
    add(summaries.attackCountByActor,text(attacker));
    if(isBoss(attacker))summaries.bossAttackStarts++;
    stamp('attack',{attacker:text(attacker),side:attacker.side,isBoss:isBoss(attacker),
      isSkill:!!isSkill,targets:arr(targets).slice(0,8).map(text)});
  });
  battle.on('enemyAttackStart',({enemy,targets}={})=>{
    stamp('enemyAttackStart',{enemy:text(enemy),isBoss:isBoss(enemy),targets:arr(targets).map(text)});
  });
  battle.on('enemySpawn',({enemy}={})=>{
    summaries.enemySpawns++;
    stamp('enemySpawn',{enemy:text(enemy),isBoss:isBoss(enemy),row:round(enemy?.row),col:round(enemy?.col)});
  });
  battle.on('death',args=>{
    const unit=args?.unit??args?.victim??null;
    if(unit?.side==='ally')summaries.allyDeaths.push({name:text(unit),t:round(battle.time)});
    stamp('death',{unit:text(unit),side:unit?.side??null,source:text(args?.source??args?.killer),isBoss:isBoss(unit)});
  });
  battle.on('statusApplied',({source,target,status,duration,virtual}={})=>{
    if(!target || !(isBoss(target)||target.side==='ally'))return;
    if(!['cold','freeze','stun','sleep','levitate','necrosisBurst','burnBurst','erosionBurst'].includes(status))return;
    stamp('statusApplied',{target:text(target),status,duration:round(duration),source:text(source),virtual:!!virtual,
      snapshot:isBoss(target)?flags(target):undefined});
  });
  battle.on('damageApplied',ctx=>{
    const target=ctx?.target, actor=ctx?.credit??ctx?.source;
    if(!target)return;
    const actual=Number(ctx?.hpRemoved??0);
    const damageInfo=ctx?.dmg??{};
    const actorName=text(actor)??'UNATTRIBUTED';
    const targetName=text(target)??'unknown';
    const t=damageInfo?.type??'unknown';
    const isLeader=isBoss(target);
    const actionId=Array.isArray(damageInfo.tags)? damageInfo.tags.filter(x=>String(x).includes('custom:kjerag:')) : [];
    if(actual>0){
      add(summaries.operatorDamageByTarget,`${actorName}→${targetName}`,actual);
      add(summaries.perTargetDamageTotals,targetName,actual);
      if(isLeader){
        add(summaries.acceptedDamageByActor,actorName,actual);
        add(summaries.damageByActorType,`${actorName}:${t}`,actual);
        add(summaries.damageByActorSkill,`${actorName}:${damageInfo.isSkill?'skill':damageInfo.isAttack?'attack':'extra'}`,actual);
        if(actor?.side==='ally')add(summaries.operatorBossHits,actorName);
        summaries.bossDamageEvents++;
      }
    }
    if(isLeader || target?.side==='ally')stamp('damageApplied',{
      actor:actorName,source:text(ctx?.source),target:targetName,targetSide:target.side,isBoss:isLeader,
      amount:round(ctx?.amount??0),hpRemoved:round(actual),type:t,
      isSkill:!!damageInfo.isSkill,isAttack:!!damageInfo.isAttack,
      skillId:ctx?.source?.skill?.id??null,tags:simpleTags(damageInfo.tags),
      actionId,attackId:damageInfo.attackId??null,position:{x:round(target.x),y:round(target.y)},
    });
  });
  let nextSample=0;
  battle.on('tick',()=>{
    const time=battle.time??0;
    if(time+1e-8<nextSample)return;
    nextSample=time+sampleEvery;
    for(const b of (battle.enemies??[]).filter(u=>u.alive&&isBoss(u))){
      const f=flags(b);
      if(f.virtualFreeze){summaries.bossFreezeCanActSamples++;if(!f.canAct)summaries.bossFrozenCannotActSamples++;}
      summaries.bossPositionSamples.push({t:round(time),id:b.id,name:text(b),x:round(b.x),y:round(b.y),
        hp:round(b.hp),active:f.canAct,freeze:f.freeze,virtualFreeze:f.virtualFreeze,
        stun:f.stun,blockedBy:text(b.blockedBy),routeIndex:b.routeIndex??null});
    }
    if(Math.floor(time*2)%10===0 || time>58.5){
      for(const u of (battle.allyUnits??[]).filter(u=>u.kind==='op')){
        summaries.allySamples.push({t:round(time),name:text(u),hp:round(u.hp),alive:!!u.alive,
          deployed:!!u.deployed,x:round(u.x),y:round(u.y),sp:round(u.skill?.sp),
          skillActive:!!u.skill?.active,atk:round(u.s?.atk),aspd:round(u.s?.aspd),
          items:arr(u.items).map(v=>typeof v==='string'?v:v?.id??null),
          buffs:arr(u.buffs).map(b=>b.key).filter(Boolean).slice(0,60)});
      }
    }
  });
  const finish=()=>{
    for(const u of (battle.allyUnits??[]).filter(u=>u.kind==='op')){
      summaries.itemIdsInstalledAtRuntime[text(u)]=arr(u.items).map(v=>typeof v==='string'?v:v?.id??null);
      summaries.moduleIdsAtRuntime[text(u)]=u.def?.loadout?.moduleId??null;
    }
    return {summaries,events};
  };
  return {summaries,events,finish};
}
