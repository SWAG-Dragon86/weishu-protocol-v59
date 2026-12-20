from pathlib import Path
import json
p=Path('/mnt/data/weishu_v40_native')
s=(p/'src/kjerag-native.mjs').read_text('utf8')
s=s.replace('const clampDuration = v => Number.isFinite(v) && v > 0 ? v : 0;', "const clampDuration = v => v === Infinity ? Infinity : Number.isFinite(v) && v > 0 ? v : 0;")
s=s.replace("    // Re-use the 'freeze' *status name* for kit recognition (findBuff('freeze')) but NO stop/disable flags.\n    // Crucial: do not call native applyStatus('freeze'), whose flags disable Boss movement and attacks.\n    battle.addBuff(target,{key:'freeze',status:'freeze',duration:merged,refresh:'replace',visible:true,\n      mods:{resFlat:Number(rules.virtualFreeze.resistanceFlat ?? -15)},flags:{},source});", "    // 'freeze:true' is mandatory: official Gnosis/Aurora and many other operator kits\n    // test target.s.flags.freeze rather than findBuff('freeze'). A narrow upstream\n    // Unit._recalc patch makes virtualFreeze skip ONLY freeze-caused stun for bosses.\n    // Real stun/sleep/levitate must remain fully effective; no general immunity.\n    battle.addBuff(target,{key:'freeze',status:'freeze',duration:merged,refresh:'replace',visible:true,\n      mods:{resFlat:Number(rules.virtualFreeze.resistanceFlat ?? -15)},\n      flags:{freeze:true,virtualFreeze:true},source});\n    if(target.s?.flags?.stun) {\n      throw new Error('V4.0 requires the scoped Unit virtualFreeze patch; native frozen boss must keep acting');\n    }")
s=s.replace("    if(!old && typeof battle.emit === 'function')\n      battle.emit('statusApplied',{source,target,status:'freeze',duration:merged,entered:true,virtual:true});", "    if(typeof battle.emit === 'function')\n      battle.emit('statusApplied',{source,target,status:'freeze',duration:merged,entered:!old,virtual:true});")
s=s.replace('  // On the first frame a Boss is virtual frozen, grant Gnosis\' own 50% Fragile if within its true range.\n  // This supplements the upstream Gnosis kit, whose s.flags.freeze is intentionally false on immune Bosses.\n  battle.on(\'tick\',({dt=1/30}={})=>{', "  // Compatibility shim retained from V3.9, opt-in ONLY. With native freeze:true,\n  // upstream Gnosis' actual kit reads flags.freeze and applies its own exact\n  // blackboard fragile; an unconditional 1.5 here would double count / override.\n  if(rules.virtualFreeze.compatManualGnosis===true) battle.on('tick',({dt=1/30}={})=>{")
s=s.replace("        if(inRange.includes(target) && typeof battle.applyStrongest==='function') {\n          battle.applyStrongest(target,'gnosis:fragile',{duration:Math.max(0.1,dt*3),value:1.5,\n            mods:v=>({dmgTakenMul:v}),source:gnosis});\n        }", "        if(inRange.includes(target) && typeof battle.applyStrongest==='function') {\n          const base=(gnosis.def?.talents||[])[0]?.bb?.damage_scale_freeze;\n          const val=Number(base);\n          if(Number.isFinite(val)&&val>0)battle.applyStrongest(target,'gnosis:fragile',{duration:Math.max(0.1,dt*3),value:val,\n            mods:v=>({dmgTakenMul:v}),source:gnosis});\n        }")
s=s.replace("    if (!isLeader(t) || !getFrozen(t) || !u || u.name!=='极光' || !d?.isAttack) return;", "    if (!isLeader(t) || !getFrozen(t) || t.s?.flags?.freeze || !u || u.name!=='极光' || !d?.isAttack) return;")
s=s.replace("        for(let i=target.buffs.length-1;i>=0;i--){\n          if(target.buffs[i]?.key==='gnosis:fragile'){", "        for(let i=target.buffs.length-1;i>=0;i--){\n          if(rules.virtualFreeze.nativeAllyBuffBypass!==true && target.buffs[i]?.key==='gnosis:fragile'){")
s=s.replace("        // Boss-owned phase reduction and all other native injury mechanisms remain in place.", "        // When nativeAllyBuffBypass=true the scoped upstream injury-filter patch\n        // ignores ally-owned buffs for this special tagged pulse without mutating\n        // the target buff list. When disabled, retain the V3.9 Gnosis-only shim.\n        // Boss-owned reductions and the hit cap still participate.")
s=s.replace('  let lastSecond=0;', '''  // Bespoke 锏 S3: apply cold once to ALL enemies in her actual skill reach
  // before the first finishing slash damage. Requires the user-approved duration;
  // unresolved seconds are logged, never replaced with invented coefficients.
  const finaleSeen=new WeakSet();
  battle.on('hit',ctx=>{
    const u=ctx?.source,t=ctx?.target;
    if(u?.name!=='锏'||!u?.mem?.dgbFinale||!t?.alive||finaleSeen.has(u))return;
    finaleSeen.add(u);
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

  let lastSecond=0;''')
# NOTE finaleSeen WeakSet would persist across skills; replace with time-linked identity
s=s.replace("  const finaleSeen=new WeakSet();", "  const finaleSeen=new WeakMap();")
s=s.replace("||finaleSeen.has(u))return;\n    finaleSeen.add(u);", "||finaleSeen.get(u)===u.mem.dgbFinale)return;\n    // A unique battle attackId is preferable; the S3 onEnd flag is just boolean,\n    // so use the active finisher tick and de-duplicate its multi-target hit events.\n    const t0=battle.time;\n    if(finaleSeen.has(u) && Math.abs(finaleSeen.get(u)-t0)<1e-8)return;\n    finaleSeen.set(u,t0);")
# fix accidental logical comparison to boolean
s=s.replace("||finaleSeen.get(u)===u.mem.dgbFinale)return;", ")return;" if False else " )return;")
# above yields malformed space before )? inspect then
(p/'src/kjerag-native.mjs').write_text(s,'utf8')

j=json.loads((p/'data/project-rules.json').read_text('utf8'))
j['schema']='yoshu-stronghold.kjerag.v4.0'
j['virtualFreeze']['nativeAllyBuffBypass']=True
j['virtualFreeze']['compatManualGnosis']=False
j['virtualFreeze']['degenFinisherColdSeconds']=None
j['virtualFreeze']['nativeUnitPatchRequired']=True
j['virtualFreeze']['nativeEffectsPatchRequired']=True
j['nativePatchVersion']='V4.0'
(p/'data/project-rules.json').write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n','utf8')
