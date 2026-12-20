/**
 * v3.9: Additive, single-Battle extension for Stronghold-Protocol's actual event engine.
 * It deliberately does NOT implement map movement or boss skills. The upstream Battle handles those.
 * Numerical route coefficients are null unless explicitly supplied as *exploration*, not canon.
 * No upstream file is modified by this module. Never use proxy DPS to fill missing mechanics.
 */
export function isReadyForFormalValidation(rules) {
  const b = rules.break ?? {}, e = rules.eternal ?? {};
  return Boolean(
    rules.allCustomRulesIntegrated === true &&
    Number.isFinite(rules.virtualFreeze?.degenFinisherColdSeconds) &&
    rules.virtualFreeze.degenFinisherColdSeconds > 0 &&
    rules.bossHitCap300000Adopted !== null &&
    b.status === '已定稿' && ['phys', 'arts', 'true'].includes(b.damageType) &&
    Number.isFinite(b.kAt200) && Number.isFinite(b.growthPerLayer) &&
    e.status === '已定稿' && Number.isFinite(e.dpsAt200) && Number.isFinite(e.growthPerLayer) &&
    rules.historicalColdMultiplier?.adopted !== null &&
    Array.isArray(rules.squad) && rules.squad.length === 8 &&
    Object.keys(rules.userApprovedCustomStatDeltas || {}).length === 8 &&
    Object.keys(rules.userApprovedCustomSkillDeltas || {}).length === 8 &&
    Object.keys(rules.userApprovedCustomModuleDeltas || {}).length === 8
  );
}

const isLeader = e => Boolean(e && e.side === 'enemy' && e.isBoss && e.alive);
const isFiniteNonnegative = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const clampDuration = v => v === Infinity ? Infinity : Number.isFinite(v) && v > 0 ? v : 0;

export function routeCoefficients(rules, route, layer = 300) {
  if (route !== '破冰' && route !== '永冻') throw new Error('进化路线只能为破冰或永冻');
  if (!Number.isInteger(layer) || layer < 200) throw new Error('进化需要至少200层');
  if (route === '破冰') {
    const p = rules.break;
    if (!p || !['phys','arts','true'].includes(p.damageType) || !isFiniteNonnegative(p.kAt200) || !isFiniteNonnegative(p.growthPerLayer)) {
      return {enabled:false, route, cause:'破冰最终伤害类型和K(S)未定稿'};
    }
    return {enabled:true,route,type:p.damageType,k:p.kAt200 + (layer-200)*p.growthPerLayer};
  }
  const p = rules.eternal;
  if (!p || !isFiniteNonnegative(p.dpsAt200) || !isFiniteNonnegative(p.growthPerLayer)) return {enabled:false,route,cause:'永冻E200与成长系数未定稿'};
  return {enabled:true,route,type:'true',perSecond:p.dpsAt200+(layer-200)*p.growthPerLayer};
}

/**
 * @param {object} battle REAL server/sim/Battle instance, or a testing double
 * @param {object} options rules, route, layer, optional audit collector
 * @returns {object} stable counters and per-operator route damage, with no upstream monkeypatch persisting outside this battle
 */
export function installKjeragNative(battle, {rules, route, layer=300, audit=[]}={}) {
  if (!battle || typeof battle.applyStatus !== 'function' || typeof battle.on !== 'function') throw new TypeError('requires Battle');
  if (!rules?.virtualFreeze?.secondColdCreatesVirtualFreeze) throw new Error('requires virtual freeze rules');
  const coef = routeCoefficients(rules,route,layer);
  const state = {
    route,layer,coefficient:coef,virtualFreezeCreated:0,virtualFreezeRefreshed:0,
    directBreakCold:0,directBreakFrozen:0,breakDamage:0,eternalDamage:0,
    freezeSeconds:0,frozenTicks:0,suppressedExtraProcs:0,unattributedRouteDamage:0,
    perOperatorExtra:{},events:audit,legacyMultiplierApplied:false,
    sourceCount:{cold:0,freeze:0},auroraFrozenHitsAdjusted:0,
    auroraFrozenHitsSkippedMissingBlackboard:0,gnosisBuffTemporarilyBypassed:0,formalReady:false,
  };
  let extraSettlement=false;
  const originalApply = battle.applyStatus;
  const getFrozen = t => Boolean(t && t.findBuff && t.findBuff('freeze'));
  const originalCold = t => t?.findBuff?.('cold') ?? null;
  function record(kind,target,extra={}) {
    const ev={t:Number((battle.time ?? 0).toFixed(4)),kind,boss:target?.defId ?? target?.name ?? null,...extra};
    audit.push(ev);
  }
  function virtual(target,duration,source) {
    duration=clampDuration(duration);
    if(!isLeader(target)||!duration)return false;
    const old=target.findBuff?.('freeze');
    const merged=Math.max(duration, old?.timeLeft ?? 0);
    if(old) state.virtualFreezeRefreshed++; else state.virtualFreezeCreated++;
    // 'freeze:true' is mandatory: official Gnosis/Aurora and many other operator kits
    // test target.s.flags.freeze rather than findBuff('freeze'). A narrow upstream
    // Unit._recalc patch makes virtualFreeze skip ONLY freeze-caused stun for bosses.
    // Real stun/sleep/levitate must remain fully effective; no general immunity.
    battle.addBuff(target,{key:'freeze',status:'freeze',duration:merged,refresh:'replace',visible:true,
      mods:{resFlat:Number(rules.virtualFreeze.resistanceFlat ?? -15)},
      flags:{freeze:true,virtualFreeze:true},source});
    if(target.s?.flags?.stun) {
      throw new Error('V4.0 requires the scoped Unit virtualFreeze patch; native frozen boss must keep acting');
    }
    if(typeof battle.emit === 'function')
      battle.emit('statusApplied',{source,target,status:'freeze',duration:merged,entered:!old,virtual:true});
    record(old?'虚拟冻结刷新':'虚拟冻结开始',target,{duration:merged,source:source?.name ?? null});
    return true;
  }
  // Battle-local interception: upstream has an immunity check BEFORE beforeStatus; a beforeStatus-only hook
  // cannot see Boss freeze attempts. This intercept applies ONLY to the local Boss and cold/freeze statuses.
  battle.applyStatus=function(target,key,opts={}) {
    if(!isLeader(target) || (key!=='cold'&&key!=='freeze')) return originalApply.call(this,target,key,opts);
    if(target.s?.flags?.invulnerable && target.s?.flags?.untargetable) return false;
    const duration=clampDuration(opts.duration ?? 0);
    if(!duration)return false;
    if(key==='freeze') { state.sourceCount.freeze++;return virtual(target,duration,opts.source??null); }
    state.sourceCount.cold++;
    const prev=originalCold(target);
    if(getFrozen(target))return virtual(target,duration,opts.source??null);
    if(prev) {
      // Two cold applications convert to virtual freeze with the longer remaining duration.
      const merged=Math.max(prev.timeLeft??0,duration);
      battle.removeBuff(target,'cold');
      return virtual(target,merged,opts.source??null);
    }
    return originalApply.call(this,target,key,opts);
  };

  // Compatibility shim retained from V3.9, opt-in ONLY. With native freeze:true,
  // upstream Gnosis' actual kit reads flags.freeze and applies its own exact
  // blackboard fragile; an unconditional 1.5 here would double count / override.
  battle.on('tick',({dt=1/30}={})=>{
    const leaders=(battle.enemies??[]).filter(isLeader);
    for(const target of leaders) {
      if(!getFrozen(target))continue;
      state.freezeSeconds+=dt;
      state.frozenTicks++;
      if(rules.virtualFreeze.compatManualGnosis!==true)continue;
      const gnosis=(battle.allyUnits??[]).find(u=>u.kind==='op'&&u.alive&&u.deployed&&u.name==='灵知');
      if(gnosis && typeof battle.enemiesInKeys==='function') {
        const inRange=battle.enemiesInKeys(gnosis.rangeKeys,gnosis,{groundOnly:false}) || [];
        if(inRange.includes(target) && typeof battle.applyStrongest==='function') {
          const base=(gnosis.def?.talents||[])[0]?.bb?.damage_scale_freeze;
          const val=Number(base);
          if(Number.isFinite(val)&&val>0)battle.applyStrongest(target,'gnosis:fragile',{duration:Math.max(0.1,dt*3),value:val,
            mods:v=>({dmgTakenMul:v}),source:gnosis});
        }
      }
    }
  });

  // The upstream Aurora S2 code checks target.s.flags.freeze, which must remain FALSE for
  // a Boss that is only virtually frozen. Reproduce precisely that kit's normal adjustment
  // for this one case, using the selected source blackboard rather than a hand-set coefficient.
  // The upstream Aurora hook has already run by the time this later setup hook fires.
  battle.on('hit', ctx => {
    const t=ctx?.target, u=ctx?.source, d=ctx?.dmg;
    if (!isLeader(t) || !getFrozen(t) || t.s?.flags?.freeze || !u || u.name!=='极光' || !d?.isAttack) return;
    const sk=u.skill;
    if(!sk?.active || sk.id!=='skchr_aurora_2')return;
    const bb=u.def?.skill?.bb ?? {};
    const rawScale=Number(bb.atk_scale), atkBonus=Number(bb.atk);
    if(!Number.isFinite(rawScale) || rawScale<0 || !Number.isFinite(atkBonus) || 1+atkBonus<=0){
      state.auroraFrozenHitsSkippedMissingBlackboard++;
      record('极光冻结伤害未核',t,{reason:'缺少S2真实blackboard'});return;
    }
    // Original ver-aurora kit: dmg.mul *= atk_scale/(1+atk); no duplicate scaling.
    d.mul=(Number.isFinite(d.mul)?d.mul:1)*rawScale/(1+atkBonus);
    state.auroraFrozenHitsAdjusted++;
  });

  // Validate a damage as direct. An extra typed hit, DoT, environmental source or HP loss never recursively shatters.
  battle.on('damageApplied',ctx=>{
    const t=ctx.target,actor=ctx.source;
    if(!isLeader(t) || !actor || actor.side!=='ally' || extraSettlement) return;
    const d=ctx.dmg ?? {};
    if((d.tags||[]).some(tag=>String(tag).startsWith('custom:kjerag:'))) {state.suppressedExtraProcs++;return;}
    if(!(d.isAttack || d.isSkill) || !(ctx.hpRemoved>0))return;
    if(route!=='破冰')return;
    // User decision (2026-11-13): Cold alone does NOT trigger or consume Break.
    // An actual/virtual frozen Boss is the sole eligible Break target.
    if(!getFrozen(t))return;
    state.directBreakFrozen++;
    battle.removeBuff(t,'freeze');
    record('破冰消耗',t,{actor:actor.name,factor:1});
    if(!coef.enabled)return;
    const amount=Math.max(0,actor.s.atk*coef.k);
    if(!(amount>0))return;
    extraSettlement=true;
    try {
      // source-less (no attacker proc/extra recursion), credit the original direct hitter.
      const dealt=battle.dealDamage({source:null,credit:actor,target:t,amount,type:coef.type,
        tags:['custom:kjerag:break'],isAttack:false,isSkill:false,canDodge:false});
      if(Number.isFinite(dealt)&&dealt>0){state.breakDamage+=dealt;
        state.perOperatorExtra[actor.name]=(state.perOperatorExtra[actor.name]||0)+dealt;}
      record('破冰附加伤害',t,{actor:actor.name,raw:amount,dealt:dealt||0,type:coef.type});
    } finally{extraSettlement=false;}
  });

  // Bespoke 锏 S3: apply cold once to ALL enemies in her actual skill reach
  // before the first finishing slash damage. Requires the user-approved duration;
  // unresolved seconds are logged, never replaced with invented coefficients.
  const finaleSeen=new WeakMap();
  battle.on('hit',ctx=>{
    const u=ctx?.source,t=ctx?.target;
    if(u?.name!=='锏'||!u?.mem?.dgbFinale||!t?.alive )return;
    // A unique battle attackId is preferable; the S3 onEnd flag is just boolean,
    // so use the active finisher tick and de-duplicate its multi-target hit events.
    const t0=battle.time;
    if(finaleSeen.has(u) && Math.abs(finaleSeen.get(u)-t0)<1e-8)return;
    finaleSeen.set(u,t0);
    const cold=rules.virtualFreeze?.degenFinisherColdSeconds;
    if(!Number.isFinite(cold)||cold<=0){
      record('锏终结斩施寒未准入',t,{reason:'持续时间未定稿'});
      return;
    }
    const targets=typeof battle.enemiesInKeys==='function'
      ? (battle.enemiesInKeys(u.rangeKeys,u,{...u.profile,canHitFly:true,groundOnly:false})||[])
      : [t];
    const unique=new Set(targets.filter(e=>e?.alive));
    for(const enemy of unique){
      battle.applyStatus(enemy,'cold',{source:u,duration:cold});
      record('锏终结斩前施寒',enemy,{seconds:cold});
    }
  },{priority:1000});

  let lastSecond=0;
  battle.on('tick',()=>{
    if(route!=='永冻')return;
    const second=Math.floor((battle.time??0)+1e-7);
    if(second<=lastSecond)return;
    // prevent a delayed simulation step from fabricating multiple per-second pulses
    lastSecond=second;
    const leaders=(battle.enemies??[]).filter(isLeader);
    for(const target of leaders){
      if(!getFrozen(target))continue;
      if(!coef.enabled){record('永冻待定参数窗口',target);continue;}
      extraSettlement=true;
      try {
        // Raw true damage; no operator source and no operator credit. Account for the pool from its HP delta.
        // Do not let Gnosis's *operator-owned* Fragile modify the bespoke Eternal true damage.
        // Native injury processing reads target.buffs after calculation, so this exemption is
        // transaction-local: only the specific Gnosis buff is excluded during this one pulse.
        // When nativeAllyBuffBypass=true the scoped upstream injury-filter patch
        // ignores ally-owned buffs for this special tagged pulse without mutating
        // the target buff list. When disabled, retain the V3.9 Gnosis-only shim.
        // Boss-owned reductions and the hit cap still participate.
        const muted=[];
        for(let i=target.buffs.length-1;i>=0;i--){
          if(rules.virtualFreeze.nativeAllyBuffBypass!==true && target.buffs[i]?.key==='gnosis:fragile'){
            muted.push([i,target.buffs.splice(i,1)[0]]);
          }
        }
        if(muted.length){target.markDirty?.();state.gnosisBuffTemporarilyBypassed+=muted.length;}
        let dealt=0;
        try{
          dealt=battle.dealDamage({source:null,credit:null,target,amount:coef.perSecond,type:'true',
            tags:['custom:kjerag:eternal'],isAttack:false,isSkill:false,canDodge:false});
        }finally{
          for(const [i,buff] of muted.reverse())target.buffs.splice(Math.min(i,target.buffs.length),0,buff);
          if(muted.length)target.markDirty?.();
        }
        if(Number.isFinite(dealt)&&dealt>0)state.eternalDamage+=dealt;
        record('永冻逐秒',target,{raw:coef.perSecond,dealt:dealt||0,ignoredGnosisFragile:muted.length>0});
      }finally{extraSettlement=false;}
    }
  });
  return state;
}
