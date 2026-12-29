import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { buildRc1Data, rcDigest, covenants, routes, levels, rcRouteValue } from '../src/v59-rc1-data.mjs';
import { auditSSOT } from '../src/ssot.mjs';
import { getData, getVersionData } from '../Stronghold-Protocol/server/data.js';
import { applyTraitV12 } from '../trait-v12/trait-data.mjs';
import { installTraitV12 } from '../trait-v12/native-install.mjs';
import { anchorAdjustment, validateAnchor } from '../rc3/curve.mjs';
import { applyCalibration, installCalibrationRuntime } from '../rc3/calibration.mjs';
import { applyConvergence, installConvergenceNumbers } from '../rc3/convergence.mjs';
import { applyHumanPlaytestEconomy, applyHumanAbyssDifficulty, addHumanCovenantCatalog, applyHumanPlaytestFeedback } from '../rc3/human-playtest.mjs';
import { endlessRetirementPatches } from '../rc3/human-endless-retirement.mjs';
import { installHumanPlaytestAssets } from '../rc3/human-playtest-assets.mjs';
import { addHumanKoreanText } from '../rc3/human-playtest-ko.mjs';
import { installHumanLocalization } from '../rc3/human-localization.mjs';
import { applyV12Transformation } from '../rc3/v12-transformation.mjs';
import { applyRequestedRosterChanges, addRosterAdjustmentTranslations, docShopPatches } from '../rc3/human-roster-adjustments.mjs';

import { addThorn2PlaytestModule, THORN2_Y } from '../rc3/thorn2-y.mjs';

import { addSecondPlaytestFeedback } from '../rc3/human-feedback2.mjs';
import { applyDecemberPlaytestRoster } from '../rc3/human-roster-december.mjs';
import { addRegulationEquipment, installRegulationEquipmentArt } from '../rc3/regulation-equipment.mjs';
import { installRegulationEquipmentRules } from '../rc3/regulation-equipment-runtime.mjs';

export const root=fileURLToPath(new URL('../',import.meta.url));
export const rc3Pilot=process.argv.includes('--rc3-pilot');
export const rc3SargonFury=process.argv.includes('--rc3-sargon-fury');
export const rc3HumanPlaytest=rc3SargonFury||process.argv.includes('--rc3-human-playtest');
export const rc3Playtest=rc3HumanPlaytest||process.argv.includes('--rc3-playtest');
export const rc3Convergence=rc3Playtest||process.argv.includes('--rc3-convergence');
export const rc3Calibration=rc3Convergence||process.argv.includes('--rc3-calibration');
export const rc3Balance=rc3Pilot||rc3Calibration||process.argv.includes('--rc3-final-balance');
assert.ok(!(rc3Pilot&&rc3Calibration),'Choose one RC3 configuration');
export const traitRedesign=rc3Balance||process.env.WEISHU_TRAIT_V12==='1'||process.argv.includes('--trait-v12');
const finalCandidate=traitRedesign||process.env.WEISHU_RC2_FINAL==='1'||process.argv.includes('--rc2-final');
export const engineFolder=rc3Balance?(rc3Pilot?'v59-rc3-engine':rc3SargonFury?'v59-rc3-sargon-fury-engine':rc3HumanPlaytest?'v59-rc3-human-playtest-engine':
  rc3Playtest?'v59-rc3-fixed-playtest-engine':rc3Convergence?'v59-rc3-convergence-engine':
  rc3Calibration?'v59-rc3-calibration-engine':'v59-rc3-delivery-engine')+'/v59-trait-v12-engine':
  traitRedesign?'v59-trait-v12-engine':finalCandidate?'v59-rc2-final-engine':'v59-rc1-engine';
export const engine=path.join(root,'运行环境',engineFolder);
export const reportFolder=rc3Balance?(rc3Pilot?'v59-rc3':rc3SargonFury?'v59-rc3-sargon-fury':rc3HumanPlaytest?'v59-rc3-human-playtest':
  rc3Playtest?'v59-rc3-fixed-playtest':rc3Convergence?'v59-rc3-convergence':rc3Calibration?'v59-rc3-calibration':'v59-rc3-delivery'):
  traitRedesign?'v59-trait-v12':finalCandidate?'v59-rc2-final':'v59-rc1';
const finalProfile=finalCandidate?JSON.parse(fs.readFileSync(path.join(root,'rc2','final-candidate.json'))):null;
const priorDigest=finalProfile?createHash('sha256').update(JSON.stringify(finalProfile)).digest('hex'):null;
const rc3Profile=rc3Balance?JSON.parse(fs.readFileSync(path.join(root,'rc3',rc3Pilot?'pilot.json':'candidate.json'))):null;
export const calibrationProfile=rc3Calibration?JSON.parse(fs.readFileSync(path.join(root,'rc3','calibration.json'))):null;
const rc3Digest=rc3Balance?createHash('sha256').update(priorDigest).update(JSON.stringify(rc3Profile))
  .update(fs.readFileSync(new URL('../rc3/curve.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex'):priorDigest;
const calibrationDigest=rc3Calibration?createHash('sha256').update(rc3Digest).update(JSON.stringify(calibrationProfile))
  .update(fs.readFileSync(new URL('../rc3/calibration.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex'):rc3Digest;
export const convergenceProfile=rc3Convergence?JSON.parse(fs.readFileSync(path.join(root,'rc3','convergence.json'))):null;
const convergenceDigest=convergenceProfile?createHash('sha256').update(calibrationDigest).update(JSON.stringify(convergenceProfile))
  .update(fs.readFileSync(new URL('../rc3/convergence.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex'):calibrationDigest;
export const fixedPlaytest=rc3Playtest?JSON.parse(fs.readFileSync(path.join(root,'reports','v59-rc3-fixed-playtest','calculation','RC3_完整试玩候选配置.json'),'utf8')):null;
export const candidateDigest=fixedPlaytest?createHash('sha256').update(convergenceDigest)
  .update(JSON.stringify({bonds:fixedPlaytest.fullBonds,routes:fixedPlaytest.fullRoutes})).digest('hex'):convergenceDigest;
export const traitDigest=traitRedesign?createHash('sha256').update(priorDigest).update([
  'trait-data.mjs','native-install.mjs','battle-installers.mjs','交接原件/trait-overlay.mjs',
  '交接原件/native-hooks.mjs','交接原件/trait-plan-v12.json',
].map(name=>fs.readFileSync(path.join(root,'trait-v12',name),'utf8').replaceAll('\r\n','\n')).join('\n')).digest('hex'):null;
const source=path.join(root,'Stronghold-Protocol');
const stamp=path.join(engine,'rc1-build.json');
const pin='55f528e9fc4872388360ee85e13eca8594856204';

function replace(text,old,next) {
  assert.equal(text.split(old).length,2,'Patch context drift: '+old);
  return text.replace(old,next);
}

const scaleHelper=`
function rc1Scale(battle, bondId, base, oldSlope, layers, field = 'slope') {
  const slope = battle.data.raw.config?.weishuRC1?.bonds?.[bondId]?.[field];
  return layers <= 200 || slope == null ? base + oldSlope * layers
    : base + 200 * oldSlope + (layers - 200) * slope;
}
`;

function patched(relative, lines, {existing=false}={}) {
  const body=fs.readFileSync(path.join(existing?engine:source,relative),'utf8').replaceAll('\r\n','\n');
  const content=lines.reduce((text,[before,after])=>replace(text,before,after),body);
  fs.writeFileSync(path.join(engine,relative),content);
}

function installHumanRenderRepairs() {
  const base='public/js/render/vfx/';
  const materials=base+'materials.js', shaders=base+'glsl.js', gl=base+'gl.js';
  patched(materials,[
    ["  'Torappu/Particles/Common': 'basic',",
      "  'Torappu/Particles/Common': 'basic',\n  'Torappu/Particles/SimSpine/AlphaBlend-ZDistorted': 'simSpine',"],
    ['outline, SimSpine, erase', 'outline, erase'],
  ]);
  patched(shaders,[
    ['export function vertexSource(kind) {', [
      'export function vertexSource(kind, family) {',
      '  const source = geometryVertexSource(kind);',
      "  if (family !== 'simSpine') return source;",
      '  // Keep screen position fixed while projecting the flag at its material-defined depth.',
      "  const point = kind === 'strip' ? 'a_pos' : 'p';",
      "  return source.replace('uniform mat4 u_vp;', `uniform mat4 u_vp;",
      'uniform float u_BaselineZ;',
      'vec4 flagPosition(vec3 p) {',
      '  float dz = p.z - u_BaselineZ;',
      '  vec3 depthPoint = vec3(p.x, p.y + 1.732051 * dz + min(-2.309402 * dz, 0.0),',
      '                        min(u_BaselineZ + 4.0 * dz, u_BaselineZ));',
      '  vec4 clip = u_vp * vec4(p, 1.0);',
      '  vec4 depth = u_vp * vec4(depthPoint, 1.0);',
      '  clip.z = clip.w * depth.z / depth.w;',
      '  return clip;',
      '}`)',
      '    .replace(`gl_Position = u_vp * vec4(${point}, 1.0);`, `gl_Position = flagPosition(${point});`);',
      '}',
      '',
      'function geometryVertexSource(kind) {',
    ].join('\n')],
    ['  // Unity\'s built-in \'Legacy Shaders/Particles/Alpha Blended Premultiply\':', [
      '  // Flag pole and skinned cloth: the source material uses tint, alpha cutoff and premultiplied blending.',
      '  simSpine: {',
      "    tex: ['_MainTex'],",
      "    src: () => `${S(['_MainTex'])}",
      "${U4(['_MainTex_ST', '_Color'])}",
      "${U1(['_Cutoff'])}",
      'void main() {',
      '  vec4 color = texture(u_MainTex, st(v_uv, u_MainTex_ST)) * v_col * u_Color;',
      '  if (color.a < u_Cutoff) discard;',
      '  o_col = color;',
      '}`,',
      '  },',
      "  // Unity's built-in 'Legacy Shaders/Particles/Alpha Blended Premultiply':",
    ].join('\n')],
  ]);
  patched(gl,[
    ['this._link(vertexSource(kind), fragmentSource(mat.family, mat.defs))',
      'this._link(vertexSource(kind, mat.family), fragmentSource(mat.family, mat.defs))'],
  ]);
  // The fixed upstream test still covers its own roster. This build intentionally includes 旅骨.
  const rosterTest='test/render/vfx-skills.test.js';
  patched(rosterTest,[
    ["the default roster does not include 旅骨", "the human playtest default roster includes 旅骨"],
    ["    assert.deepEqual(ids(loadRosterData()), []);\n    assert.deepEqual(ids(loadRosterData('act2autochess')), []);",
      "    assert.deepEqual(ids(loadRosterData()), ['skchr_hbound_1', 'skchr_hbound_2']);\n    assert.deepEqual(ids(loadRosterData('act2autochess')), ['skchr_hbound_1', 'skchr_hbound_2']);"],
  ]);
  return [materials,shaders,gl,rosterTest];
}

function coreBonds() {
  patched('server/sim/content/bonds/core.js',[
    ['const num = S.num;','const num = S.num;\n'+scaleHelper],
    ['num(bb.base_atk) + num(bb.atk_per_stack) * L()', "rc1Scale(battle, 'yanShip', num(bb.base_atk), num(bb.atk_per_stack), L())"],
    ['num(main.base_time, 0) + num(main.time_per_stack, 0) * L',"rc1Scale(battle, 'sargonShip', num(main.base_time, 0), num(main.time_per_stack, 0), L)"],
    ["num(bb.base_damage_scale, 1) + num(bb.damage_scale_per_stack, 0) * S.bondLayers(battle, pid, 'victoriaShip')",
      "rc1Scale(battle, 'victoriaShip', num(bb.base_damage_scale, 1), num(bb.damage_scale_per_stack, 0), S.bondLayers(battle, pid, 'victoriaShip'))"],
    ["ex + per * S.bondLayers(battle, pid, 'kjeragShip')", "rc1Scale(battle, 'kjeragShip', ex, per, S.bondLayers(battle, pid, 'kjeragShip'))"],
    ["1 + num(bb.base_ammo_percent, 0) + num(bb.ammo_percent_per_stack, 0) * S.bondLayers(battle, pid, 'lateranoShip')",
      "1 + rc1Scale(battle, 'lateranoShip', num(bb.base_ammo_percent, 0), num(bb.ammo_percent_per_stack, 0), S.bondLayers(battle, pid, 'lateranoShip'))"],
    ["  const memberSet = new Set(members);\n  battle.on('skillStart', ({ unit, skill }) => {\n    if (!memberSet.has(unit) || !skill || skill.kind !== 'ammo' || !(skill.ammoLeft > 0)) return;",
      `  const memberSet = new Set(members);
  const input = battle.getPlayer(pid)?.input;
  const suppressAmmo = battle.data.raw.config?.weishuHumanPlaytest && (input?.weishuSuppressLateranoAmmo ||
    input?.weishuResearchRoutes?.some(route => route.routeId === 'legacy_rule_013' && route.bondId === 'lateranoShip'));
  battle.on('skillStart', ({ unit, skill }) => {
    if (suppressAmmo || !memberSet.has(unit) || !skill || skill.kind !== 'ammo' || !(skill.ammoLeft > 0)) return;`],
    ["num(bb.base_max_hp, 0) + num(bb.max_hp_per_stack, 0) * S.bondLayers(battle, pid, 'egirShip')",
      "rc1Scale(battle, 'egirShip', num(bb.base_max_hp, 0), num(bb.max_hp_per_stack, 0), S.bondLayers(battle, pid, 'egirShip'))"],
    ["num(bb.base_damage, 0) + num(bb.damage_per_stack, 0) * S.bondLayers(battle, pid, 'siracusaShip')",
      "rc1Scale(battle, 'siracusaShip', num(bb.base_damage, 0), num(bb.damage_per_stack, 0), S.bondLayers(battle, pid, 'siracusaShip'))"],
    ["num(bb.base_attack_speed, 0) + num(bb.attack_speed_per_stack, 0) * L",
      "rc1Scale(battle, 'siracusaShip', num(bb.base_attack_speed, 0), num(bb.attack_speed_per_stack, 0), L, 'attackSpeedSlope')"],
    ["num(bb.base_max_atk_when_born, 0) + num(bb.max_atk_when_born_per_stack, 0) * S.bondLayers(battle, pid, 'kazimierzShip')",
      "rc1Scale(battle, 'kazimierzShip', num(bb.base_max_atk_when_born, 0), num(bb.max_atk_when_born_per_stack, 0), S.bondLayers(battle, pid, 'kazimierzShip'))"],
    ['if (version) reg.installExtra(battle);','if (version || battle.data.raw.config?.weishuRC1) reg.installExtra(battle);'],
    ["battle.emit('weishuDevourInheritance', { playerId: pid, mods });",
      "battle.emit('weishuDevourInheritance', { playerId: pid, unit: m, targets: mine, mods });"],
  ]);
  patched('server/sim/content/bonds/regulation.js',[
    ['const num = S.num;','const num = S.num;\n'+scaleHelper],
    ["atk: num(bb.atk_base) + num(bb.atk_per_stack) * L,\n      hp:",
      "atk: rc1Scale(battle, 'ursusShip', num(bb.atk_base), num(bb.atk_per_stack), L),\n      hp:"],
    ['(num(bb.dot_atk_scale_base) + num(bb.dot_atk_scale_per_stack) * L) * st.stacks',
      "rc1Scale(battle, 'iberiaShip', num(bb.dot_atk_scale_base), num(bb.dot_atk_scale_per_stack), L) * st.stacks"],
    ["num(bb.atk_base) + num(bb.atk_per_stack) * S.bondLayers(battle, pid, 'lethaniaShip')",
      "rc1Scale(battle, 'lethaniaShip', num(bb.atk_base), num(bb.atk_per_stack), S.bondLayers(battle, pid, 'lethaniaShip'))"],
    ["if (!S.isVersionData() || !battle || !Array.isArray(battle.players)) return;",
      "if (!battle || !Array.isArray(battle.players) || (!S.isVersionData() && !battle.data.raw.config?.weishuRC1)) return;"],
    ["function installSargon2(battle, pid, effectId, members) {",
      "function installSargon2(battle, pid, effectId, members, terrainOnly = false) {"],
    ["  battle.on('skillStart', ({ unit }) => {\n    if (!set.has(unit)) return;\n    const L = S.bondLayers(battle, pid, 'sargonShip');",
      "  if (!terrainOnly) battle.on('skillStart', ({ unit }) => {\n    if (!set.has(unit)) return;\n    const L = S.bondLayers(battle, pid, 'sargonShip');"],
    ["    for (const [bondId, effectId, fn] of EXTRA) {",
      `    const sand = p.bonds?.sargonShip;
    if (battle.data.raw.config?.weishuRC1 && sand?.active && sand.count >= 6 && sand.layers >= 200 &&
        S.playerBondRecord(battle, pid, 'sargonShip')?.effectId !== 'bondeffect_sargon_2' &&
        p.input.weishuResearchRoutes?.some(route => route.routeId === 'legacy_rule_021' && route.bondId === 'sargonShip')) {
      const members = S.bondMembers(battle, pid, 'sargonShip');
      if (members.length) installSargon2(battle, pid, 'bondeffect_sargon_2', members, true);
    }
    for (const [bondId, effectId, fn] of EXTRA) {`],
  ]);
  patched('server/match/weishuV57.mjs',[
    ["sargonQuicksandAvailable:bondId==='sargonShip'&&gd.bond(bondId)?.effectId==='bondeffect_sargon_2'",
      "sargonQuicksandAvailable:bondId==='sargonShip'&&(!!gd.raw.config?.weishuRC1||gd.bond(bondId)?.effectId==='bondeffect_sargon_2')"],
    ["   if(active.length)input.weishuResearchRoutes=active;",
      `   if (this.gd.raw.config.weishuHumanPlaytest && ledger.chosen.get(this.playerId+'\\0拉特兰')?.id==='legacy_rule_013') {
    input.weishuSuppressLateranoAmmo=true;
   }
   if (this.gd.raw.config.weishuHumanPlaytest?.sargonFury && ledger.chosen.get(this.playerId+'\\0萨尔贡')?.id==='legacy_rule_020') {
    input.weishuSargonFuryChosen=true;
   }
   if(active.length)input.weishuResearchRoutes=active;`],
  ]);
}

function installConvergenceBossCredit() {
  const file=path.join(engine,'server/sim/content/bonds/regulation.js');
  const request="battle.dealDamage({ source: null, target: e, amount, type: 'arts', attackType: 'BUFF', tags: ['bond:sargon', 'periodic'] });";
  const damage=`const credit = e.isBoss && e.bossPool
          ? members.find(member => member.ownerId === pid && S.onField(member) && S.inRange(member, e))
          : undefined;
        battle.dealDamage({ source: null, credit, target: e, amount, type: 'arts',
          attackType: 'BUFF', tags: ['bond:sargon', 'periodic'] });`;
  const body=fs.readFileSync(file,'utf8');
  assert.equal(body.split(request).length,3,'Sargon periodic damage call sites changed');
  fs.writeFileSync(file,body.replaceAll(request,damage));
}

function researchRoutes() {
  patched('server/sim/weishuResearchEvolution.js',[
    ["const isDirect = dmg =>", "import { burstLocked, elementIntake } from './attack/element.js';\n\nconst isDirect = dmg =>"],
    ["function routeDamage(battle, scope, bond, credit, target, amount, type, category)",
      "function routeDamage(battle, scope, bond, credit, target, amount, type, category, element)"],
    ["target, amount, type,\n    canDodge: false, tags: [`custom:evolution:${category}`, 'addition']",
      "target, amount, type, ...(element ? { element } : {}),\n    canDodge: false, tags: [`custom:evolution:${category}`, 'addition']"],
    ["  const isEcho = unit => unit?.def.raw?.weishuResearchCard && unit.def.charId === 'char_x_weishu_echo';",
      "  const isEcho = unit => unit?.def.raw?.weishuResearchCard && (unit.def.charId === 'char_x_weishu_echo' || unit.def.raw.weishuRc1Echo);"],
    ["  battle.on('deploy', ({ unit }) => { if (isEcho(unit)) updateEcho(unit); });",
      `  battle.on('deploy', ({ unit }) => {
    if (!isEcho(unit)) return;
    updateEcho(unit);
    if (!unit.def.raw.weishuRc1Echo) return;
    if (unit.def.raw.module?.active) battle.addBuff(unit,{key:'rc1:bassline:module',mods:{dmgTakenMul:0.85}});
    battle.every(0.5, () => {
      if (!unit.alive || !unit.deployed) return;
      const adjacent=battle.allyUnits.some(ally=>ally!==unit && ally.kind==='op' && ally.alive && ally.deployed &&
        Math.max(Math.abs(ally.x-unit.x),Math.abs(ally.y-unit.y)) <= 1);
      battle.addBuff(unit,{key:'rc1:bassline:teaching', duration:0.75,mods:{resFlat:12+(adjacent?4:0)}});
    }, {owner:unit});
  });`],
    ["    const candidate = route === eternal && battle.flags.weishuEternalLeaderCurve\n      ? battle.flags.weishuEternalLeaderCurve : candidates[route];",
      "    const candidate = battle.data.raw.config?.weishuRC1?.routes?.[route] ?? (route === eternal && battle.flags.weishuEternalLeaderCurve\n      ? battle.flags.weishuEternalLeaderCurve : candidates[route]);"],
    ["    const amount = candidate.base + (bond.layers - 200) * candidate.perLayer;",
      `    const L = bond.layers, n = L - 200;
    const tail = candidate.tail;
    const segment = route === shatter ? candidate.rc2Slope200To300 : undefined;
    const amount = segment !== undefined ? candidate.base + Math.min(n,100) * segment + Math.max(n-100,0) * candidate.perLayer
      : tail && L > tail.afterLayer ? tail.valueAt3000 + tail.slopeAbove3000 * (L - tail.afterLayer)
      : candidate.base + n * candidate.perLayer + (candidate.quadratic ?? 0) * n * n;`],
    ["    freezes.set(target, { owner, buff, nextPulse: old?.nextPulse ?? this.time + 1 });",
      `    const credit = battle.data.raw.config?.weishuRC1
      ? creditedOperator(opts.source) ?? old?.credit ??
        battle.allyUnits.find(unit => unit.kind === 'op' && unit.ownerId === owner &&
          unit.alive && unit.deployed && isMember(battle, unit, kjerag))
      : null;
    freezes.set(target, { owner, buff, credit, nextPulse: old?.nextPulse ?? this.time + 1 });`],
    ["extraDamage(state.owner, target, amount, 'custom:kjerag:eternal');",
      "extraDamage(state.owner, target, amount, 'custom:kjerag:eternal', state.credit ?? null);"],
    ["    } else if (isEcho(unit)) {\n      const target",
      `    } else if (unit.def.raw.weishuRc1Echo && isEcho(unit)) {
      if (skill.id === 'skchr_baslin_1') return;
      const range = new Set();
      const width=battle.grid.cols;
      for (let r=unit.tileR-1;r<=unit.tileR+1;r++) for(let c=unit.tileC-1;c<=unit.tileC+1;c++) {
        if(battle.grid.inRect(r,c))range.add(r*width+c);
      }
      battle.addBuff(unit,{key:'rc1:bassline:heal-only',duration:skill.duration,flags:{disarm:true}});
      const heal = () => {
        const allies=battle.injuredAlliesInKeys([...range],unit,true);
        const target=allies.sort((a,b)=>a.hpRatio-b.hpRatio)[0];
        if(!target)return;
        battle.heal({source:unit,target,amount:unit.s.atk});
        battle.addBuff(target,{key:echoKey+':shield',refresh:'replace',duration:8,
          shield:unit.s.atk*skill.bb['attack@scale'],shieldType:'arts',source:unit});
        battle.fx('shield',{x:target.x,y:target.y,id:target.id,from:unit.id});
      };
      heal();
      battle.every(skill.bb.base_attack_time, (b,job)=>{
        if(!unit.alive || !skill.active) { job.cancel(); return; }
        heal();
      },{owner:unit});
    } else if (isEcho(unit)) {
      const target`],
    ["  legacy_rule_014(battle, scope, bond) {\n    battle.on('damageApplied'",
      `  legacy_rule_014(battle, scope, bond) {
    const rc1 = battle.data.raw.config?.weishuRC1?.routes?.legacy_rule_014;
    const corrected = rc1?.cooldownConversionRatio !== undefined;
    if (rc1?.extras) {
      const ember = new WeakMap();
      const fragility = rc1.extras.cooldownElementalFragilityPct / 100;
      battle.on('hit', event => {
        const end = ember.get(event.target);
        if (end != null && event.dmg.type === 'elemental' && battle.time <= end &&
            scope.coefficient(bond)) event.dmg.mul *= 1 + fragility;
      });
      battle.on('elementBurst', ({ source, credit, target, element }) => {
        const actor = credit ?? source;
        if (element !== 'burn' || !scope.coefficient(bond) || !scope.isMember(actor, bond) || !isEnemy(target)) return;
        if ((ember.get(target) ?? -1) >= battle.time) return;
        const duration = rc1.extras.emberDurationSec;
        const end = battle.time + duration;
        ember.set(target,end);
        battle.every(1, (b, job) => {
          if (!target.alive || battle.time > end + 1e-7) {
            if (ember.get(target) === end) ember.delete(target);
            job.cancel();
            return;
          }
          if (scope.coefficient(bond)) {
            const layers = scope.player.bonds[bond].layers;
            const base = rc1.emberBase ?? rc1.extras.rc2EmberBase ?? 8000;
            routeDamage(battle, scope, bond, actor, target, base + 5 * (layers - 200),
              corrected ? 'elemental' : 'true', 'rc1-ember', corrected ? 'burn' : undefined);
            scope.record(bond,'emberTicks');
          }
        }, { owner:target });
      });
    }
    battle.on('damageApplied'`],
    ["      battle.dealElementDamage({ source: null, credit: source, target, element: 'burn',\n        amount: source.s.atk * value, tags: ['custom:evolution:scorch'] });",
      `      const attempt = source.s.atk * value;
      const locked = corrected && burstLocked(target);
      const remaining = corrected ? Math.max(0, target.gaugeMax - target.elem.burn) : 0;
      const gauge = locked ? 0 : battle.dealElementDamage({ source:null, credit:source, target, element:'burn',
        amount:attempt, tags:['custom:evolution:scorch'] });
      if (corrected) {
        const converted = locked ? attempt * elementIntake(target) :
          burstLocked(target) ? Math.max(0, gauge - remaining) : 0;
        routeDamage(battle, scope, bond, source, target, converted * rc1.cooldownConversionRatio,
          'elemental', 'rc1-scorch', 'burn');
      } else
      if (rc1?.extras && gauge > 0 && target.alive && openHp(target)) {
        const levels=Object.keys(rc1.extras.directHitElementalToHpConversion).map(Number).sort((a,b)=>a-b);
        const values=rc1.extras.directHitElementalToHpConversion;
        const L=scope.player.bonds[bond].layers;
        const upper=levels.find(n=>n>=L) ?? levels.at(-1);
        const lower=levels[levels.indexOf(upper)-1] ?? upper;
        const ratio=lower===upper || L>=upper?values[upper]:values[lower]+(L-lower)*(values[upper]-values[lower])/(upper-lower);
        routeDamage(battle,scope,bond,source,target,gauge*ratio,'elemental','rc1-scorch');
      }`],
  ]);
}

function installPlaytestAssets() {
  const publicDir=path.join(engine,'public');
  const art='public/assets/rc3-playtest/temporary-art.png';
  fs.mkdirSync(path.join(publicDir,'assets','rc3-playtest'),{recursive:true});
  fs.copyFileSync(path.join(root,'rc3','playtest-assets','temporary-art.png'),path.join(engine,art));
  const fonts='public/fonts/fonts.css';
  if(!fs.existsSync(path.join(engine,fonts))){
    fs.mkdirSync(path.join(publicDir,'fonts'),{recursive:true});
    fs.writeFileSync(path.join(engine,fonts),'/* RC3 internal playtest uses the system fallbacks in theme.css. */\n');
  }
  if(!rc3HumanPlaytest)patched('public/js/render/app/view.js',[
    ['  const v = q || opt;', "  const v = q || (opt && opt !== 'auto' ? opt : '2d');"],
  ]);
  patched('public/index.html',[
    ['  <title>卫戍协议：盟约 · STRONGHOLD PROTOCOL</title>',
      rc3HumanPlaytest?'  <title>卫戍协议：盟约</title>':
        '  <title>卫戍协议 · RC3 内部试玩（临时占位资源）</title>'],
  ]);
  patched('server/http/static.js',[
    ['      if (e && e.code === \'ENOENT\' && mount.name === \'data\' && segments.length === 1 && LOCAL_ART_MANIFESTS.has(segments[0])) {',
      `      if (e?.code === 'ENOENT' && mount.name === 'public' &&
          /^\\/assets\\/(ui|char|item|equip)\\/.+\\.(png|jpe?g|webp)$/i.test(decoded)) {
        const fallback = path.join(publicDir, 'assets/rc3-playtest/temporary-art.png');
        const fallbackStat = await fsp.stat(fallback);
        await serveFile(req, res, fallback, fallbackStat, 'public', ['assets','rc3-playtest','temporary-art.png'],
          query, gzipCache, log, { cacheControl: 'no-cache', headers: { 'X-Weishu-Playtest-Art': 'temporary' } });
      } else if (e && e.code === 'ENOENT' && mount.name === 'data' && segments.length === 1 && LOCAL_ART_MANIFESTS.has(segments[0])) {`],
  ]);
  return [art,fonts,...(rc3HumanPlaytest?[]:['public/js/render/app/view.js']),'public/index.html','server/http/static.js'];
}

function installHumanCovenantInfo() {
  const file='public/js/human-covenant-info.js';
  fs.copyFileSync(path.join(root,'rc3','human-covenant-info.js'),path.join(engine,file));
  const snapshot='server/sim/battle/events.js';
  patched(snapshot,[
    ['    if (this.weishuResearchView) snap.weishuResearch = this.weishuResearchView();',
      `    if (this.weishuResearchView) snap.weishuResearch = this.weishuResearchView();
    if (this.data.raw.config?.weishuHumanPlaytest) {
      const layers = {}, temporary = {};
      for (const player of this.players) {
        const id = player.playerId;
        const result = this._pp(id);
        const earned = Object.entries(result?.layerGains ?? {});
        if (earned.length) layers[id] = Object.fromEntries(earned.map(([bond, gain]) =>
          [bond, player.bonds[bond]?.layers ?? (player.input.bonds?.[bond]?.layers ?? 0) + gain]));
        if (result?.tempLayerGains) temporary[id] = { ...result.tempLayerGains };
      }
      snap.weishuBondProgress = { layers, temporary };
    }`],
  ]);
  const format='public/js/ui/gameLogic/format.js';
  patched(format,[
    ['total: n(snap.total), dp: n(snap.dp), boss };',
      'total: n(snap.total), dp: n(snap.dp), boss, ...(snap.weishuBondProgress ? {weishuBondProgress:snap.weishuBondProgress} : {}) };'],
  ]);
  patched('server/match/weishuV58.mjs',[
    ['  const oldHandle=m.handle,oldPublic=m.publicView;',
      `  const oldHandle=m.handle,oldPublic=m.publicView;
  const catalog=m.gd.raw.config.weishuHumanPlaytest?.information.majors;
  const ids=catalog&&Object.fromEntries(Object.entries(catalog).map(([id,row])=>[row.name,id]));`],
    ["registeredEffectHandlers:this._v57Routes.ledger.handlers.size,",
      `registeredEffectHandlers:this._v57Routes.ledger.handlers.size,
      ...(ids?{
        permanentLayers:Object.fromEntries(m.order.map(ps=>[ps.playerId,{...ps.layers}])),
        publicStates:Object.fromEntries(m.order.map(ps=>[ps.playerId,Object.fromEntries(routesForPlayer(m,ps.playerId)
          .map(row=>[ids[row.major],{layers:row.layers,memberCount:row.memberCount,chosen:row.chosen,
            effectsPaused:row.effectsPaused,eligibility:row.eligibility}]))])),
      }:{}),`],
  ]);
  patched('public/js/main.js',[
    ["import { WeishuRouteHost } from './weishu-routes.js';",''],
    ['    <${WeishuRouteHost} />',''],
  ]);
  patched('public/js/weishu-routes.js',[
    ["import { isCombatPhase } from './ui/gameLogic/phases.js';",
      "import { isCombatPhase } from './ui/gameLogic/phases.js';\nimport { RouteDescription } from './human-covenant-info.js';"],
    ['export function WeishuRouteHost() {','export function WeishuRouteHost({ watchOwner = null } = {}) {'],
    ["  if (!feature?.enabled || game?.phase!=='PREP' || !own?.weishuEvolution) return null;",
      "  if (!feature?.enabled || game?.phase!=='PREP' || !own?.weishuEvolution || (watchOwner && watchOwner !== own.weishuEvolution.playerId)) return null;"],
    ['        <header><b>${m.major}</b><small>${m.layers}层 · ${m.memberCount}人</small></header>',
      `        <header><b>${'${m.major}'}</b><small>${'${m.layers}'}层 · ${'${m.memberCount}'}人</small></header>
        ${'${(m.chosen ? m.routes.filter(r=>r.id===m.chosen.id) : m.routes).map(r=>html`<details key=${r.id}><summary>${r.name} · 效果说明</summary><${RouteDescription} id=${r.id} layers=${m.layers} /></details>`)}'}
        ${'${m.chosen ? null : html`<p>六名不同盟约干员与 200 层 · 进化后永久锁定</p>`}'}`],
  ]);
  patched('public/js/screens/game.js',[
    ["import { screenStrip, playerBonds, playerLayer, detailBondOwner, toggleBond, popupView } from '../ui/watchBonds.js';",
      "import { screenStrip, playerBonds, playerLayer, detailBondOwner, toggleBond, popupView } from '../ui/watchBonds.js';\n"+
      "import { WeishuCovenantInfo } from '../human-covenant-info.js';\nimport { WeishuRouteHost } from '../weishu-routes.js';"],
    ['  const settleMode = mode === \'settle\';',
      `  const settleMode = mode === 'settle';
  const progressLayers = (combat || settleMode) ? hud?.weishuBondProgress : null;
  const liveLayers = (combat || settleMode) ? (progressLayers?.layers ?? battleState?.bondLayers ?? null) : null;`],
    ['field, layers, layer, who: watchWho, bondLayers: battleState?.bondLayers || null,',
      'field, layers, layer, who: watchWho, bondLayers: liveLayers,'],
    ['  const liveLayers = (combat || settleMode) && battleState?.bondLayers ? battleState.bondLayers : null;', ''],
    ['<${BondStrip} bonds=${stripBonds} layersDisabled=', '<${BondStrip} bonds=${stripBonds} pendingLayers=${progressLayers?.temporary?.[strip.ownerId]} layersDisabled='],
    ['    <div class="gm__vignette" aria-hidden="true"></div>',
      '    <div class="gm__vignette" aria-hidden="true"></div>\n'+
      '    <${WeishuRouteHost} watchOwner=${strip.ownerId} />\n'+
      '    <${WeishuCovenantInfo} key=${strip.ownerId} strip=${strip} pub=${pub} live=${liveLayers} temporary=${progressLayers?.temporary} />'],
  ]);
  const css=path.join(engine,'public/css/weishu-routes.css');
  fs.appendFileSync(css,[
    '', '.weishu-covenant-info, .ws58-routes:not([aria-label]) { top:calc(env(safe-area-inset-top,0px) + 152px); }',
    '.weishu-covenant-info { position:fixed; right:158px; z-index:8501; }',
    '.weishu-info-panel { position:absolute; right:-142px; top:42px; max-height:70vh; width:min(420px,calc(100vw - 32px)); overflow:auto; }',
    '@media(max-width:650px) { .weishu-covenant-info, .ws58-routes:not([aria-label]) { top:calc(env(safe-area-inset-top,0px) + 110px); } .weishu-covenant-info { right:146px; } }',
    '.weishu-info-panel select { color:inherit; background:#19242a; margin:0 0 8px 6px; }',
    '.weishu-info-panel details, .ws58-panel details { margin:6px 0; }',
    '.weishu-info-panel summary, .ws58-panel summary { cursor:pointer; }',
    '.weishu-info-panel header img { margin-right:8px; object-fit:contain; }',
    '.weishu-bond-units { display:flex; flex-wrap:wrap; gap:8px 14px; margin-top:8px; }',
    '.weishu-bond-units span { display:inline-flex; align-items:center; gap:5px; font-size:12px; }',
    '.weishu-bond-units img { object-fit:contain; }',
    '.ws-bond-pending { display:block; color:#b8f2df; font-size:11px; text-align:center; }',
  ].join('\n')+'\n');
  return [file,snapshot,format,'server/match/weishuV58.mjs','public/js/main.js','public/js/weishu-routes.js','public/js/screens/game.js','public/css/weishu-routes.css'];
}

function installHumanBossRoutes() {
  const simulator='server/sim/content/human-boss-routes.js';
  fs.copyFileSync(path.join(root,'rc3/human-boss-routes.js'),path.join(engine,simulator));
  const bosses='server/sim/content/bosses.js';
  patched(bosses,[
    ['function onSpawn(b, e) {',
      "import { installLeaderCircuit } from './human-boss-routes.js';\n\nfunction onSpawn(b, e) {"],
    ["  if (raw && Array.isArray(raw.steps) && raw.steps.some((s) => s && s.t === 'patrol')) attach(b, e, [patrolLoop()]);",
      "  if (!installLeaderCircuit(b, e, raw) && raw?.steps?.some(s => s?.t === 'patrol')) attach(b, e, [patrolLoop()]);"],
    ["import { installLeaderCircuit } from './human-boss-routes.js';",
      "import { installLeaderCircuit, chaseGroundTarget } from './human-boss-routes.js';"],
    ['        if (g) stepToward(e2, g.x, g.y, e2.s.moveSpeed * d.mul * MOVE_SCALE * dt);',
      '        if (g) chaseGroundTarget(b, e2, g, e2.s.moveSpeed * d.mul * MOVE_SCALE * dt, stepToward);'],
  ],{existing:true});
  const ai='server/sim/ai.js';
  patched(ai,[
    ['function planLeg(b, e, leg) {','export function planLeg(b, e, leg) {'],
    [`    if (!leg) {
      if (!portalPickup(b, e)) { b.leak(e); return; }`,
      `    if (!leg) {
      if (R.weishuCircuit) {
        R.legIdx = 0;
        R.pts = null;
        continue;
      }
      if (!portalPickup(b, e)) { b.leak(e); return; }`],
  ]);
  const snapshots='server/sim/battle/events.js';
  patched(snapshots,[
    ["import { EVENT_BUFFER_CAP } from '../constants.js';",
      "import { EVENT_BUFFER_CAP } from '../constants.js';\nimport { leaderRoutesView } from '../content/human-boss-routes.js';"],
    ['    if (this.weishuResearchView) snap.weishuResearch = this.weishuResearchView();',
      `    if (this.weishuResearchView) snap.weishuResearch = this.weishuResearchView();
    if (this.data.raw.config?.weishuHumanPlaytest && (this.kind==='boss' || this.kind==='hidden')) {
      snap.weishuBossRoutes = leaderRoutesView(this);
    }`],
  ],{existing:true});
  const render='public/js/render/app.js';
  patched(render,[
    ['  stage.addChild(backdrop, world, layers.screen);',
      `  stage.addChild(backdrop, world, layers.screen);
  const bossRouteInk = new P.Graphics();
  layers.overlay.addChild(bossRouteInk);
  let bossRoutes = [];

  function drawBossRoutes() {
    bossRouteInk.clear();
    for (const route of bossRoutes) {
      const points = route.points.map(([x,y]) => cam.project(x,y,heightAt(y,x)+0.04));
      bossRouteInk.lineStyle(5,0x411111,0.85);
      for (const [i,p] of points.entries()) i ? bossRouteInk.lineTo(p.x,p.y) : bossRouteInk.moveTo(p.x,p.y);
      bossRouteInk.lineStyle(2.5,0xff453a,0.95);
      for (const [i,p] of points.entries()) i ? bossRouteInk.lineTo(p.x,p.y) : bossRouteInk.moveTo(p.x,p.y);
      for (let i=1;i<points.length;i++) {
        const a=points[i-1], p=points[i];
        const len=Math.hypot(p.x-a.x,p.y-a.y);
        if (len<16) continue;
        const dx=(p.x-a.x)/len,dy=(p.y-a.y)/len;
        const x=a.x+(p.x-a.x)*0.4,y=a.y+(p.y-a.y)*0.4;
        bossRouteInk.moveTo(x-7*dx-5*dy,y-7*dy+5*dx).lineTo(x,y).lineTo(x-7*dx+5*dy,y-7*dy-5*dx);
      }
      for (const p of [points[0],points.at(-1)]) if (p) bossRouteInk.drawCircle(p.x,p.y,5);
    }
  }`],
    ["    mode = 'battle';", "    mode = 'battle';\n    bossRoutes = [];"],
    ['    return interp.push(snap, performance.now() / 1000);',
      '    bossRoutes = Array.isArray(snap?.weishuBossRoutes) ? snap.weishuBossRoutes : [];\n    return interp.push(snap, performance.now() / 1000);'],
    ['      if (mode === \'battle\') {\n        const renderT = interp.update',
      '      bossRouteInk.visible = mode === \'battle\' && bossRoutes.length > 0;\n      if (bossRouteInk.visible) drawBossRoutes();\n      if (mode === \'battle\') {\n        const renderT = interp.update'],
  ],{existing:true});
  return [simulator,bosses,ai,snapshots,render];
}

function installHumanFeedback() {
  patched('server/match/pool.js',[
    ['  const eligible = gd.bondIds.filter((b) => {',
      '  const partial = gd.mode.weishuPartialBondBans ?? [];\n  const eligible = gd.bondIds.filter((b) => {'],
    ['Number(bond.weight) > 0 && !gd.modeInactiveBonds.has(b);',
      'Number(bond.weight) > 0 && !gd.modeInactiveBonds.has(b) && !partial.includes(b);'],
    ['  const drawn = [...sample(core, nCore, rng), ...sample(addon, nAddon, rng)].sort();',
      '  const drawn = [...partial, ...sample(core, nCore, rng), ...sample(addon, nAddon, rng)].sort();'],
    ['        out.push([id, ignoreCounts ? 1 : e.left]);',
      '        out.push([id, (ignoreCounts ? 1 : e.left) * (weightScale?.(id) ?? 1)]);'],
    ['  _eligible({ maxTier = 6, tier = null, filter = null, extra = null, ignoreCounts = false } = {}) {',
      '  _eligible({ maxTier = 6, tier = null, filter = null, extra = null, ignoreCounts = false, weightScale = null } = {}) {'],
  ]);
  patched('server/match/bondsMeta.js',[
    ['const layersIn = (ps, id) => {', `// Shop bonuses reward this player's deployed members, independently of persistent layers.
export function shopWeightScale(gd, ps) {
  const rates = gd.raw.config.weishuHumanPlaytest?.shopWeights;
  if (!rates) return null;
  const major = gd.raw.config.weishuRC1.bonds;
  const { onBoard } = membership(gd, ps);
  const active = computeBonds(gd, ps);
  const boosts = new Map();
  for (const id of Object.keys(major)) {
    if (active[id]?.active && onBoard.get(id)?.size > 0) {
      boosts.set(id, onBoard.get(id).size >= 6 ? rates.sixMembers : rates.activeMajor);
    }
  }
  return id => {
    const bonds = gd.chess(id)?.bonds ?? [];
    let boost = 1;
    for (const bond of bonds) boost = Math.max(boost, boosts.get(bond) ?? 1);
    return boost * (bonds.includes('investShip') ? rates.investor : 1);
  };
}

const layersIn = (ps, id) => {`],
  ]);
  patched('server/match/player/economy.js',[
    ["import { computeBonds } from '../bondsMeta.js';",
      "import { computeBonds, shopWeightScale } from '../bondsMeta.js';"],
    ['  _rollChessSlot() {', '  _rollChessSlot(weightScale = shopWeightScale(this.gd, this)) {'],
    ['{ maxTier: this.shop.level, extra: this.diyRollEntries() }',
      '{ maxTier: this.shop.level, extra: this.diyRollEntries(), weightScale }'],
    ['    const fresh = new Set();', '    const fresh = new Set();\n    const weightScale = shopWeightScale(this.gd, this);'],
    ['slots.push(this._rollChessSlot());', 'slots.push(this._rollChessSlot(weightScale));'],
    ['export class PlayerEconomy {',
      "function fixedChessPrice(ps, id) { return ps.gd.raw.config.weishuHumanPlaytest?.fixedChessPrices?.[id]; }\n\nexport class PlayerEconomy {"],
    ["    this.m.dispatch(this, 'onPrice', ev, { quiet: true });",
      "    this.m.dispatch(this, 'onPrice', ev, { quiet: true });\n    const fixed = slot.kind === 'chess' ? (this.gd.raw.config.weishuHumanPlaytest?.fixedChessBuyPrices?.[slot.id] ?? fixedChessPrice(this, slot.id)) : undefined;\n    if (fixed !== undefined) return fixed;"],
    ["    const gain = Number.isFinite(ev.gain) ? Math.max(0, Math.trunc(ev.gain)) : 1;",
      "    const gain = fixedChessPrice(this, piece.id) ?? (Number.isFinite(ev.gain) ? Math.max(0, Math.trunc(ev.gain)) : 1);"],
    ["    if (!this.gd.bond(bondId) || !Number.isFinite(n) || n <= 0) return 0;",
      "    if (!this.gd.bond(bondId) || !Number.isFinite(n) || n <= 0) return 0;\n    if (bondId === 'miraShip' && this.gd.raw.config.weishuHumanPlaytest) return 0;"],
    [`    const free = this.shop.freeRefreshes > 0;
    const price = free ? 0 : this.gd.refreshPrice;
    if (!free && this.funds < price) return fail(ERR.NO_FUNDS);
    if (free) this.shop.freeRefreshes--;
    else this.spend(price);`,
      `    const queued = this.shop.freeRefreshes > 0;
    const basePrice = this.gd.refreshPrice;
    if (!queued && this.funds < basePrice) return fail(ERR.NO_FUNDS);
    const chance = this.gd.raw.config.weishuHumanPlaytest?.miracleRefreshChance;
    const miracle = !queued && basePrice > 0 && chance > 0 && this.bonds.miraShip?.active && this.m.rngMeta() < chance;
    const free = queued || miracle;
    const price = free ? 0 : basePrice;
    if (queued) this.shop.freeRefreshes--;
    else if (!miracle) this.spend(price);
    if (miracle) this.m.toast(this, 'info', '【奇迹】本次刷新不消耗资金');`],
  ]);
  for (const [file, changes] of Object.entries(docShopPatches)) patched(file,changes,{existing:true});
  patched('server/sim/content/bonds/addon/meta.js',[
    ["      if (!ev || ev.trigger || !ctx.bondActive('miraShip')) return;",
      "      if (ctx.data?.config?.weishuHumanPlaytest || !ev || ev.trigger || !ctx.bondActive('miraShip')) return;"],
  ]);
  patched('server/sim/battle/economy.js',[
    ["  addLayers(playerId, bondId, n, reason = '', opts = {}) {",
      "  addLayers(playerId, bondId, n, reason = '', opts = {}) {\n    if (bondId === 'miraShip' && this.data.raw.config?.weishuHumanPlaytest) return 0;"],
    ["  addTempLayers(playerId, bondId, n) {",
      "  addTempLayers(playerId, bondId, n) {\n    if (bondId === 'miraShip' && this.data.raw.config?.weishuHumanPlaytest) return 0;"],
  ]);
  patched('public/js/ui/bondStrip.js',[
    ['export function BondStrip({ bonds, layersDisabled = false, onOpen, openId = null, owner = null }) {',
      'export function BondStrip({ bonds, layersDisabled = false, onOpen, openId = null, owner = null, pendingLayers = null }) {'],
    ['        <span class=${cx(\'bslot__count\', \'num\', next == null',
      '        ${pendingLayers?.[b.bondId] > 0 ? html`<small class="ws-bond-pending">+${pendingLayers[b.bondId]} 待结算</small>` : null}\n        <span class=${cx(\'bslot__count\', \'num\', next == null'],
    ["import { bondIconUrl } from './assetUrls.js';",
      "import { bondIconUrl } from './assetUrls.js';\nimport { CovenantUnitIcons } from '../human-covenant-info.js';"],
    ['      <${RichText} as="p" text=${b.descRaw || b.desc} class="bpop__desc" />',
      '      <${RichText} as="p" text=${b.descRaw || b.desc} class="bpop__desc" />\n      <${CovenantUnitIcons} bondId=${b.bondId} />'],
    ["        <span class=\"sw-sec__name bpop__kind\"><i>[</i> ${b.isCore ? t('CORE BOND // 核心盟约') : t('ADD-ON BOND // 附加盟约')} <i>]</i></span>\n", ''],
  ]);
  const files=['server/match/pool.js','server/match/bondsMeta.js','server/match/player/economy.js','server/sim/battle/economy.js',
    'server/sim/content/bonds/addon/meta.js','public/js/ui/bondStrip.js','data/i18n/ko.json'];
  const manifestFile=path.join(engine,'data','assets.json');
  const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  for (const id of ['skchr_demkni_1','skchr_baslin_2']) {
    const icon = `skill_icon_${id}.png`;
    const target = 'public/assets/skill/'+icon;
    fs.mkdirSync(path.dirname(path.join(engine,target)),{recursive:true});
    fs.copyFileSync(path.join(root,'rc3','playtest-assets','bassline',icon),path.join(engine,target));
    manifest.skills[id] = '/assets/skill/'+icon;
    files.push(target);
  }
  const bassline=manifest.chars.char_4109_baslin ??= {};
  for (const [field,folder,file] of [
    ['avatar','avatar','char_4109_baslin.png'], ['avatarE2','avatar','char_4109_baslin_2.png'],
    ['portrait','portrait','char_4109_baslin_1.png'], ['portraitE2','portrait','char_4109_baslin_2.png'],
  ]) {
    const target=`public/assets/char/${folder}/${file}`;
    fs.mkdirSync(path.dirname(path.join(engine,target)),{recursive:true});
    fs.copyFileSync(path.join(root,'rc3','playtest-assets','bassline',`${folder}-${file}`),path.join(engine,target));
    bassline[field]='/'+target.slice('public/'.length);
    files.push(target);
  }
  manifest.hash=createHash('sha256').update(JSON.stringify(manifest)).digest('hex').slice(0,12);
  fs.writeFileSync(manifestFile,JSON.stringify(manifest)+'\n');
  return [...files,'data/assets.json'];
}

function installThorn2PlaytestEffects() {
  const runtime = 'public/js/render/vfx/thorn2-y-fx.js';
  const wiring = 'public/js/render/vfx/wiring.js';
  const kinds = 'public/js/render/fx/kinds.js';
  fs.copyFileSync(path.join(root,'rc3','thorn2-y-fx.js'),path.join(engine,runtime));
  patched(wiring,[
    ['      if (u.startEffect) keys.add(u.startEffect);',`      const unitKey=this.unitKeyOf(v);
      const added={
        char_1045_svash2:['svash2_eagle_sit_birth_01','svash2_eagle_sit_01','svash2_eagle_flytohand_01'],
        char_1052_kalts2:['kalts2_skill_03_teleport_trail_01','kalts2_skill_03_teleport_end_01'],
        token_10068_kalts2_mtship:['kalts2_skill_03_indicator_ground_01'],
        token_10069_mcnist_mcgraf:['token_mcnist_mcgraf_skill_03_hit_01','token_mcnist_mcgraf_skill_03_buff_01',
          'token_mcnist_mcgraf_skill_03_trail_01_left','token_mcnist_mcgraf_skill_03_trail_01_right',
          'token_mcnist_mcgraf_skill_03_trail_02_up_right','token_mcnist_mcgraf_skill_03_trail_03_down_right'],
        enemy_1174_duholy:['enemy_duholy_buff'],enemy_1174_duholy_2:['enemy_duholy_buff'],
        enemy_9023_acdums:['enemy_acdums_switch','enemy_acdums_a_skill_start','enemy_acdums_b_skill_start','enemy_acdums_a_skill_start_2'],
      }[unitKey] || [];
      for(const key of added) keys.add(key);
      if (u.startEffect) keys.add(u.startEffect);`],
    ['import { TalentFx }',"import { thorn2Fx } from './thorn2-y-fx.js';\nimport { TalentFx }"],
    ['    const t = this.talents.fx(kind, extra, x, y);','    if (thorn2Fx(this, kind, x, y, extra ?? {})) return true;\n    const t = this.talents.fx(kind, extra, x, y);'],
    ['    this.ofx.timers = [];','    for (const node of this.thorn2Nodes?.values() ?? []) node.handle.stop();\n    this.thorn2Nodes?.clear();\n    this.ofx.timers = [];'],
    ['    this.skills.frame++;','    this.skills.frame++;\n    for (const [key,node] of this.thorn2Nodes ?? []) {\n      if (this.ofx.time < node.until && node.handle.alive) continue;\n      node.handle.stop();\n      this.thorn2Nodes.delete(key);\n    }'],
  ]);
  patched(kinds,[
    ['  // areas',"  thorn2BoundaryThrow: { a: 'none', c: 0x83d9d5 },\n  thorn2AlchemyNode: { a: 'zone', c: 0x83d9d5, r: 0.33, pt: true },\n  thorn2SeaArea: { a: 'domain', c: 0x83d9d5, pt: true },\n  // areas"],
  ]);
  return [runtime,wiring,kinds];
}


function installHumanCombatVisuals() {
  const kit = 'server/sim/content/kits/ops/op-oxi.js';
  const archet = 'server/sim/content/kits/ops/chess_char_3_21-archet.js';
  const leizi2 = 'server/sim/content/kits/ops/op-leizi2.js';
  const runtime = 'public/js/render/vfx/human-fire-wave-fx.js';
  const wiring = 'public/js/render/vfx/wiring.js';
  const kinds = 'public/js/render/fx/kinds.js';
  const scene = 'public/js/render/board3d/scene.js';
  fs.copyFileSync(path.join(root,'rc3','human-fire-wave-fx.js'),path.join(engine,runtime));
  patched(kit,[
    ["skill: 'oxi:heatwave' });\n      for (const e of foes)", "skill: 'oxi:heatwave', shot: s.visualId });\n      for (const e of foes)"],
    ['        const step = Math.min(speed * dt, s.left);', `        if (s.visualId == null) {
          s.visualId = unit.mem.oxiVisualId = (unit.mem.oxiVisualId ?? 0) + 1;
          battle.fx('oxiWaveStart', { x:s.x, y:s.y, id:unit.id, shot:s.visualId, dx:s.dx, dy:s.dy,
            speed, duration:Math.min(SHOT_LIFETIME, speed > 0 ? s.left / speed : SHOT_LIFETIME) });
        }
        const step = Math.min(speed * dt, s.left);`],
    ['else if (s.left <= 1e-9 || s.age >= SHOT_LIFETIME - 1e-9) s.done = true;', `else if (s.left <= 1e-9 || s.age >= SHOT_LIFETIME - 1e-9) {
          s.done = true;
          battle.fx('oxiWaveEnd', { x:s.x, y:s.y, id:unit.id, shot:s.visualId });
        }`],
  ]);
  patched(archet,[
    ['                seen.add(target);', `                seen.add(target);
                battle.fx('volley', { x:from.x, y:from.y, id:unit.id, target:target.id, skill:'archet_2',
                  ...(from === unit ? {} : { from: [from.x,from.y] }), speed:16 });`],
    ["              fx(battle, 'volley', unit, { target: first.id, skill: 'archet_2' });", ''],
  ]);
  patched(leizi2,[
    ["              battle.fx('aoe', { x: unit.x, y: unit.y, radius: 3, id: unit.id, skill: 'leizi2:s1' });",
      '              const targets = new Set();'],
    ["                  if (e.alive) battle.dealDamage(unit, e, { amount: unit.s.atk * num(b1['attack@atk_scale_s1'], 1) * unit.s.atkScaleMul, type: 'phys', isSkill: true, tags: ['skill', 'leizi2:s1'] });",
      `                  if (!e.alive) continue;
                  targets.add(e.id);
                  battle.dealDamage(unit, e, { amount: unit.s.atk * num(b1['attack@atk_scale_s1'], 1) * unit.s.atkScaleMul, type: 'phys', isSkill: true, tags: ['skill', 'leizi2:s1'] });`],
    ["            }, { owner: unit });\n          },\n        },\n        [S2]: {",
      `              battle.fx('aoe', { x:unit.x, y:unit.y, radius:3, id:unit.id, skill:'leizi2:s1', targets:[...targets] });
            }, { owner: unit });
          },
        },
        [S2]: {`],
  ]);
  patched(wiring,[
    ["import { thorn2Fx }", "import { fireWaveFx, FIRE_WAVE_TRAIL, FIRE_WAVE_IMPACT } from './human-fire-wave-fx.js';\nimport { thorn2Fx }"],
    ['export const CHAIN_LINE_S = 0.2;', `export const CHAIN_LINE_S = 0.2;
const VOLLEY_PROJECTILES = new Map([
  ['shotst_2','projectile_shotst_s2'],
  ['archet_1','projectile_chr_archet_s1_2'],
  ['archet_2','projectile_chr_archet_s2'],
  ['snhunt_2','projectile_chr_snhunt_02'],
]);`],
    ['    if (thorn2Fx(this, kind, x, y, extra ?? {})) return true;', '    if (fireWaveFx(this, kind, x, y, extra ?? {})) return true;\n    if (thorn2Fx(this, kind, x, y, extra ?? {})) return true;'],
    ['  _combatKind(src, tgt, kind, skillOn) {', `  _combatKind(src, tgt, kind, skillOn) {
    // Gummy S1 uses an instant heal in Battle and a thrown meal in the client art.
    if ((!kind || kind === 'none') && tgt && !tgt.isEnemy && this.unitKeyOf(src) === 'char_196_sunbr' &&
        this.skills.state(src, skillOn).plan?.skillId === 'skchr_sunbr_1') return 'heal';`],
    ['    return this.skills.simFx(kind, x, y, extra) || t || f;', `    if (kind === 'aoe' && extra?.skill === 'leizi2:s1' && this.ofx.active) {
      const src = this.view(extra.id);
      if (src && this.playOn('leizi2_skill_01_start_01',src,{})) {
        for (const id of extra.targets || []) {
          const target = this.view(id);
          if (target) this.playOn('leizi2_skill_01_hit',target,{ toward:src });
        }
        return true;
      }
    }
    const projectile = kind === 'volley' ? VOLLEY_PROJECTILES.get(extra?.skill) : null;
    if (projectile) {
      // These skills emit their own volley events instead of a normal atk event per shot.
      const src = this.view(extra.id);
      const proj = this.idx.projectiles[projectile];
      const main = projectileParts(proj).main;
      if (!src || !main || !this.ofx.active || !this.ofx.lib.has(main)) return false;
      const targets = (extra.targets ?? [extra.target]).map(id => this.view(id)).filter(Boolean);
      const from = Array.isArray(extra.from) ? this.skills._ground(...extra.from) : src;
      for (const target of targets) {
        const speed = extra.speed || (extra.skill === 'snhunt_2' ? 16 : 0);
        const dur = speed ? Math.max(0.04,Math.hypot(target.x-from.x,target.y-from.y)/speed) : null;
        this._fly(proj, from, target, 'arrow', this.ofx.time, { dur, followUp:true });
      }
      return targets.length > 0;
    }
    return this.skills.simFx(kind, x, y, extra) || t || f;`],
    ['      if (u.startEffect) keys.add(u.startEffect);', `      const key = this.unitKeyOf(v);
      if (key === 'char_4247_oxi') { keys.add(FIRE_WAVE_TRAIL); keys.add(FIRE_WAVE_IMPACT); }
      if (key === 'char_1043_leizi2') { keys.add('leizi2_skill_01_start_01'); keys.add('leizi2_skill_01_hit'); }
      if (u.startEffect) keys.add(u.startEffect);`],
    ['    this.thorn2Nodes?.clear();', '    this.thorn2Nodes?.clear();\n    for (const wave of this.fireWaves?.values() ?? []) wave.stop();\n    this.fireWaves?.clear();'],
  ],{existing:true});
  patched(kinds,[
    ["  // areas", "  oxiWaveStart: { a: 'none' }, oxiWaveEnd: { a: 'none' },\n  // areas"],
  ],{existing:true});
  patched(scene,[
    ['    for (const c of pack.chunks || []) {', `    for (const c of pack.chunks || []) {
      // The extracted Dosshore UI marker is baked like opaque terrain on this map.
      // The pool surface uses the board's animated water below it.
      if (this.stage?.id === 'act2autochess_m04' && c.material === 'MT_Dosshore_UI') continue;`],
  ]);
  return [kit,archet,leizi2,runtime,wiring,kinds,scene];
}

function installHumanSummonFxSkills() {
  const simdata = 'server/sim/simdata.js';
  const snapshot = 'server/sim/snapshot.js';
  const skills = 'public/js/render/vfx/skills.js';
  const wiring = 'public/js/render/vfx/wiring.js';
  const app = 'public/js/render/app.js';
  const kinds = 'public/js/render/fx/kinds.js';
  const ironmn = 'server/sim/content/kits/ops/op-ironmn.js';
  patched(simdata,[
    ['    tokens: [],\n    count: num(t.count, 1),',
      '    tokens: [],\n    skillFxPrefab: typeof t.skill?.prefabId === "string" ? t.skill.prefabId : undefined,\n    count: num(t.count, 1),'],
  ],{existing:true});
  patched(snapshot,[
    ['    ammoSkill: u.side', `    tokenFxSkill: u.kind === 'token' && u.side === 'ally' && d.skill ? {
      skillId:d.skill.id, prefabId:d.skillFxPrefab, index:d.skill.index,
      skillType:d.skill.skillType, durationType:d.skill.durationType,
    } : undefined,
    ammoSkill: u.side`],
  ],{existing:true});
  patched(skills,[
    ['  const srec = skillRecordOf(rec, index);\n  const mapping = mappedUnit',
      '  const srec = info?.tokenFxSkill ?? skillRecordOf(rec, index);\n  const mapping = mappedUnit'],
    ['  const srec = skillRecordOf(rec, index);\n  const plan = res.skill',
      '  const srec = info?.tokenFxSkill ?? skillRecordOf(rec, index);\n  const plan = res.skill'],
  ],{existing:true});
  patched(ironmn,[
    ['            if (!target || !(atk > 0)) return;\n            battle.addProjectile',
      `            if (!target || !(atk > 0)) return;
            battle.fx('ironmnCrabShot', { x:unit.x, y:unit.y, id:unit.id, target:target.id, speed:CRAB_SPEED });
            battle.addProjectile`],
  ],{existing:true});
  patched(kinds,[
    ['  oxiWaveStart:','  ironmnCrabShot: { a: \'none\' },\n  oxiWaveStart:'],
    ["  let spec = FX_KINDS[k];","  if (k === 'zone' && extra?.kind === 'pollution') return { ...FX_KINDS.zone, pt:true };\n  let spec = FX_KINDS[k];"],
  ],{existing:true});
  patched(wiring,[
    ['    const projectile = kind === \'volley\' ? VOLLEY_PROJECTILES.get(extra?.skill) : null;',
      `    if (kind === 'explode' && this.ofx.active && extra?.consumed && extra.kind?.startsWith('doroth:')) {
      // The trap can already be off the board by the time its explosion is displayed.
      const slot = { 'doroth:clear':1, 'doroth:quicksand':2, 'doroth:resonance':3 }[extra.kind];
      const tile = this.skills._ground(x,y);
      if (slot && this.playOn('doroth_bomb_0'+slot+'_activited',tile,{})) {
        this.playOn('doroth_bomb_hit',tile,{});
        return true;
      }
    }
    if (kind === 'ironmnCrabShot' && this.ofx.active) {
      const src = this.view(extra.id), target = this.view(extra.target);
      const proj = this.idx.projectiles.projectile_chr_ironmn_pile3;
      const main = projectileParts(proj).main;
      if (src && target && main && this.ofx.lib.has(main)) {
        const dur = Math.max(0.04,Math.hypot(target.x-src.x,target.y-src.y)/extra.speed);
        this._fly(proj,src,target,'bomb',this.ofx.time,{dur,followUp:true});
        return true;
      }
    }
    const projectile = kind === 'volley' ? VOLLEY_PROJECTILES.get(extra?.skill) : null;`],
  ],{existing:true});
  patched(app,[
    ['        if (!(late > 0) && !official && !officialForm && !custom) fx.simFx(e[1], Number(e[2]), Number(e[3]), e[4]);',
      `        // Extracted infection pools can lack their Unity material. Keep the battle's radius cue visible.
        const pollutionCue = e[1] === 'zone' && e[4]?.kind === 'pollution';
        if (!(late > 0) && (pollutionCue || !official) && !officialForm && !custom) fx.simFx(e[1], Number(e[2]), Number(e[3]), e[4]);`],
  ],{existing:true});
  return [simdata,snapshot,skills,wiring,kinds,ironmn,app];
}

function installRemainingSummonEnemyVisuals() {
  const base='server/sim/content/';
  const boss=base+'bosses.js';
  const guard=base+'enemies/reflection.js';
  const graf=base+'kits/ops/op-mcnist.js';
  const anchor=base+'kits/ops/op-kalts2.js';
  const wiring='public/js/render/vfx/wiring.js';
  const kinds='public/js/render/fx/kinds.js';
  patched(guard,[
    [`      if (!on) return;
      // a buff aura (auraAllies)`,`      if (on || e.mem.holyGuardFx) b.fx('holyGuardAura',{x:e.x,y:e.y,id:e.id,on});
      e.mem.holyGuardFx=on;
      if (!on) return;
      // a buff aura (auraAllies)`],
  ],{existing:true});
  patched(boss,[
    ['  ab.form = form;\n  ab.strikes = 0;', '  const switched=!!ab.form&&ab.form!==form;\n  ab.form = form;\n  ab.strikes = 0;'],
    ["id: echo.id, kind: `echo_${form}`", "id: echo.id, kind: `echo_${form}`, switched"],
    ["r: ECHO_PULSE_RADIUS, kind: 'echoPulse'", "r: ECHO_PULSE_RADIUS, kind: 'echoPulse', id:echo.id"],
    ["r, kind: gold ? 'ensembleGold' : 'ensembleDark'", "r, kind: gold ? 'ensembleGold' : 'ensembleDark', id:e2.id"],
  ],{existing:true});
  patched(graf,[
    ["  battle.fx('charge', { x: t.x, y: t.y, id: t.id, tx: stop[1], ty: stop[0] });",
      "  battle.fx('charge', { x: t.x, y: t.y, id: t.id, tx: stop[1], ty: stop[0], skill:'mcnist:charge', dir:t.dir, dur:CHARGE_DELAY+dist/CHARGE_SPEED });"],
    ["        if (!up(t) || t.mem.weakenFrom == null || !skillOn(owner, S3)) return;",
      `        if (!up(t) || t.mem.weakenFrom == null || !skillOn(owner, S3)) {
          if(t.mem.grafAuraFx){battle.fx('grafAura',{x:t.x,y:t.y,id:t.id,on:false});t.mem.grafAuraFx=false;}
          return;
        }`],
    ["        if (!(v > 0)) return;\n        for (const e of battle.foesInRadius(t.x, t.y, aura.radius, true)) {",
      `        if(v>0 || t.mem.grafAuraFx) battle.fx('grafAura',{x:t.x,y:t.y,id:t.id,on:v>0});
        t.mem.grafAuraFx=v>0;
        if (!(v > 0)) return;
        for (const e of battle.foesInRadius(t.x, t.y, aura.radius, true)) {`],
  ],{existing:true});
  patched(anchor,[
    ["  battle.fx('disappear', { x: unit.x, y: unit.y, id: unit.id });",
      "  battle.fx('disappear', { x: unit.x, y: unit.y, id: unit.id, skill:'kalts2:transport', target:anchor.id, dur:T });"],
    ["id: unit.id, fromX: f.from.x, fromY: f.from.y", "id: unit.id, fromX: f.from.x, fromY: f.from.y, skill:'kalts2:transport'"],
  ],{existing:true});
  patched(kinds,[
    ["  ironmnCrabShot:","  holyGuardAura: { a:'none' },\n  grafAura: { a:'none' },\n  ironmnCrabShot:"],
  ],{existing:true});
  patched(wiring,[
    ['  simFx(kind, x, y, extra) {',`  // Held visuals follow the same release/death lifecycle as existing status effects.
  humanHeldEffect(v,key,on) {
    if(!v || !key) return false;
    const slot=v.id+'|'+key, prev=this.loops.get(slot);
    if(!on){if(prev){prev.stop();this.loops.delete(slot);}return !!prev;}
    if(prev?.alive) return true;
    const h=this.playOn(key,v,{follow:true,loop:true,important:true});
    if(h) this.loops.set(slot,h);
    return !!h;
  }

  simFx(kind, x, y, extra) {`],
    ["    const projectile = kind === 'volley' ? VOLLEY_PROJECTILES.get(extra?.skill) : null;",`    if(this.ofx.active && extra) {
      const v=this.view(extra.id), tile=this.skills._ground(x,y);
      if(kind==='holyGuardAura') return this.humanHeldEffect(v,'enemy_duholy_buff',extra.on);
      if(kind==='grafAura') return this.humanHeldEffect(v,'token_mcnist_mcgraf_skill_03_buff_01',extra.on);
      if(kind==='explode' && this.unitKeyOf(v)==='enemy_9023_acdums'){
        const key={echoPulse:'enemy_acdums_a_skill_start_2',ensembleGold:'enemy_acdums_a_skill_start',ensembleDark:'enemy_acdums_b_skill_start'}[extra.kind];
        if(key && this.playOn(key,tile,{})) return true;
      }
      if(kind==='phase' && extra.switched && this.unitKeyOf(v)==='enemy_9023_acdums'){
        if(this.playOn('enemy_acdums_switch',v,{})) return true;
      }
      if(kind==='aoe' && extra.skill==='mcnist:charge'){
        if(this.playOn('token_mcnist_mcgraf_skill_03_hit_01',tile,{})) return true;
      }
      if(kind==='charge' && extra.skill==='mcnist:charge' && v){
        const direction={LEFT:'01_left',RIGHT:'01_right',UP:'02_up_right',DOWN:'03_down_right'}[extra.dir];
        const key=direction && 'token_mcnist_mcgraf_skill_03_trail_'+direction;
        const target=this.skills._ground(extra.tx,extra.ty);
        if(key && this.ofx.lib.has(key)){
          this._fly({main:key},v,target,'bomb',this.ofx.time,{dur:Math.max(0.04,extra.dur),followUp:true});
        }
      }
      if(kind==='disappear' && extra.skill==='kalts2:transport' && v){
        const target=this.view(extra.target), proj=this.idx.projectiles.projectile_chr_kalts2_s3_2;
        if(target && proj) this._fly(proj,v,target,'bomb',this.ofx.time,{dur:Math.max(0.04,extra.dur),followUp:true});
      }
      if(kind==='teleport' && extra.skill==='kalts2:transport'){
        this.playOn('kalts2_skill_03_teleport_end_01',tile,{});
      }
    }
    const projectile = kind === 'volley' ? VOLLEY_PROJECTILES.get(extra?.skill) : null;`],
    ['    const b = this.skills.birthOf(v);',`    const unitKey=this.unitKeyOf(v);
    if(unitKey==='char_1045_svash2') {
      this.humanHeldEffect(v,'svash2_eagle_sit_01',false);
      this.humanHeldEffect(v,'svash2_eagle_sit_birth_01',true);
    }
    if(unitKey==='token_10068_kalts2_mtship') {
      if(this.humanHeldEffect(v,'kalts2_skill_03_indicator_ground_01',true)) return true;
    }
    const b = this.skills.birthOf(v);`],
    ['    this.funnels.skill(v, !!on);',`    if(this.unitKeyOf(v)==='char_1045_svash2' && this.skills.state(v).U?.plan?.skillId==='skchr_svash2_3'){
      this.humanHeldEffect(v,'svash2_eagle_sit_birth_01',false);
      this.humanHeldEffect(v,'svash2_eagle_sit_01',!on);
      if(on) this.playOn('svash2_eagle_flytohand_01',v,{follow:true});
    }
    this.funnels.skill(v, !!on);`],
    ['    this.funnels.sync(list);',`    this.funnels.sync(list);
    if(this.ofx.active) for(const v of list){
      if(v.alive===false || v.destroyed || v.down) continue;
      const key=this.unitKeyOf(v);
      if(key==='token_10068_kalts2_mtship') this.humanHeldEffect(v,'kalts2_skill_03_indicator_ground_01',true);
      if(key==='char_1045_svash2'){
        const state=this.skills.state(v);
        const flying=state.on && state.U?.plan?.skillId==='skchr_svash2_3';
        if(!flying && !this.loops.get(v.id+'|svash2_eagle_sit_birth_01')?.alive)
          this.humanHeldEffect(v,'svash2_eagle_sit_01',true);
      }
    }`],
  ],{existing:true});
  return [boss,guard,graf,anchor,wiring,kinds];
}

function installThorn2PlaytestModule() {
  const kit = 'server/sim/content/kits/ops/chess_char_5_15-thorn2.js';
  const runtime = 'server/sim/content/kits/ops/thorn2-y-battle.js';
  fs.copyFileSync(path.join(root,'rc3','thorn2-y-battle.js'),path.join(engine,runtime));
  patched(kit,[
    ["import { hypot }", "import { createThorn2Y } from './thorn2-y-battle.js';\nimport { hypot }"],
    ['    // S3 ramp:', "    const yAtkScale = chess?.module?.active && chess.module.id === THORN2_Y ? chess.trait.bb.atk_up : null;\n    // S3 ramp:"],
    ['    /** One tick (AURA_IV)', "    const yModule = yAtkScale && chess.module.level >= 2 ? createThorn2Y({ bb, sid, vision:t1, ramp, extend, straightRun }) : null;\n    /** One tick (AURA_IV)"],
    ['const regen = unit.s.atk * num(bb.hp_recovery_per_sec_ratio);', 'const regen = (z.cachedAtk ?? unit.s.atk) * num(bb.hp_recovery_per_sec_ratio);'],
    ["{ type: 'guard', r:", "{ type: 'guard', cachedAtk:yAtkScale ? unit.s.atk * yAtkScale : undefined, r:"],
    ["            const ops = battle.allies(unit.ownerId)", "            if (yModule) { yModule.castSea(battle, unit, unit.s.atk * yAtkScale); return; }\n            const ops = battle.allies(unit.ownerId)"],
    ['const z = { x: t.x, y: t.y, vx:', 'const z = { x: t.x, y: t.y, cachedAtk:yAtkScale ? unit.s.atk * yAtkScale : undefined, vx:'],
    ["        { install(battle, unit) { // 视界\n", "        { install(battle, unit) { // 视界\n          if (yModule) return;\n"],
    ['        // alchemy units keep working', '        yModule?.install(battle, unit);\n        // alchemy units keep working'],
    ['battle.dealDamage(unit, e, { amount: unit.s.atk * num(bb.atk_scale)', 'battle.dealDamage(unit, e, { amount: (z.cachedAtk ?? unit.s.atk) * num(bb.atk_scale)'],
    ['battle.dealDamage(unit, a, { amount: unit.s.atk * num(bb.atk_scale)', 'battle.dealDamage(unit, a, { amount: (z.cachedAtk ?? unit.s.atk) * num(bb.atk_scale)'],
    ['const regen = unit.s.atk * num(bb.hp_recovery_per_sec_ratio_chr);', 'const regen = (z.cachedAtk ?? unit.s.atk) * num(bb.hp_recovery_per_sec_ratio_chr);'],
  ].map(([before,after])=>[before,after.replaceAll('THORN2_Y',JSON.stringify(THORN2_Y))]));
  const bonds = 'server/sim/content/bonds/regulation.js';
  const bondsFile = path.join(engine,bonds);
  fs.writeFileSync(bondsFile,replace(fs.readFileSync(bondsFile,'utf8'),
    "    if (!t || t.side !== 'enemy' || !t.alive || !dmg || tagged(dmg, 'bond:iberia') || rider(dmg)) return;\n    const who = whoOf(c.source);",
    "    const seaAlchemy = !c.source && tagged(dmg, 'mySea') && tagged(dmg, 'alchemy');\n    if (!t || t.side !== 'enemy' || !t.alive || !dmg || tagged(dmg, 'bond:iberia') || (rider(dmg) && !seaAlchemy)) return;\n    const who = whoOf(seaAlchemy ? c.credit : c.source);"));

  return [kit,runtime,...installThorn2PlaytestEffects()];
}


function installHumanEndless() {
  const file = 'server/match/weishuV54.mjs';
  const entryAward = [
    '  function awardEndlessEntry() {',
    '    const id=m.gd.raw.config.weishuHumanPlaytest?.endlessEntryItem;',
    '    if(!id)return;',
    '    const item=m.gd.item(id);',
    "    if(!item)throw Error('Endless entry equipment missing: '+id);",
    '    for(const ps of m.alivePlayers()){',
    '      // This round-transition reward is guaranteed. The native pool records any shortfall.',
    "      const piece=ps.acquireItem(id,{source:'endless-entry',displayed:true});",
    "      if(piece)m.toast(ps,'info','进入无尽模式，获得{name}',{name:item.name});",
    '    }',
    '  }',
    '  const finish=patch(m,\'finish\',function(args){',
  ].join('\n');
  patched(file,[
    ['      result.push({id,weight,tier:e.tier,diy});',
      '      result.push({id,weight:weight*(opts.weightScale?.(id) ?? 1),tier:e.tier,diy});'],
    ['  const hiddenRound=m.gd.hiddenRound;', "  const hiddenRound=m.gd.hiddenRound;\n  const firstBoss=m.gd.bossRound;\n  const interval=m.gd.raw.config.weishuHumanPlaytest?.endlessBossInterval;\n  let nextBoss=firstBoss;\n  const rotation=Object.keys(origRoundCfg(firstBoss)?.bossTemplates??{}).filter(id=>m.gd.boss(id));\n  const sourceRound=r=>r===nextBoss && interval ? firstBoss :\n    interval ? policy.waveReferenceRound - ((r - policy.endlessFromRound) % (interval - 1)) : policy.waveReferenceRound;\n  if(interval){\n    const original=beforeProp(m.gd,'bossRound');\n    Object.defineProperty(m.gd,'bossRound',{configurable:true,get(){return nextBoss;}});\n    patches.push(()=>{if(original)Object.defineProperty(m.gd,'bossRound',original);else delete m.gd.bossRound;});\n  }"],
    ['return origRoundCfg(policy.waveReferenceRound);','return origRoundCfg(sourceRound(r));'],
    ['  patch(m.gd,\'baseEnemyScale\',function(r){\n    return origEnemyScale(r>=15 && (hiddenSuppressed||r!==hiddenRound) ? policy.waveReferenceRound : r);',
      `  patch(m.gd,'baseEnemyScale',function(r){
    const growth=this.mode.weishuEndlessGrowth;
    const start=policy.endlessFromRound;
    if (growth && interval && r>=start) {
      const base=origEnemyScale(start);
      const cycles=Math.floor((r-start)/interval);
      return {...base,hpMul:base.hpMul*(1+cycles*growth.hpPerCycle),atkMul:base.atkMul*(1+cycles*growth.atkPerCycle)};
    }
    return origEnemyScale(r>=15 && (hiddenSuppressed||r!==hiddenRound) ? policy.waveReferenceRound : r);`],
    ['const fallback=picks[policy.waveReferenceRound] ??', 'const fallback=picks[sourceRound(r)] ?? picks[policy.waveReferenceRound] ??'],
    ["      if(r>=15 && (hiddenSuppressed || r!==hiddenRound)){","      if(r>=15 && (hiddenSuppressed || r!==hiddenRound)){\n        if(interval && r===nextBoss && rotation.length){\n          const index=rotation.indexOf(this.bossId);\n          this.bossId=rotation[(index+1)%rotation.length];\n        }"],
    ['    const won=args?.victory===true;', "    const won=args?.victory===true;\n    if(won && interval && endlessStarted && this.round===nextBoss && this.phase==='FINAL_ASSAULT'){\n      const round=this.round;\n      nextBoss=round+interval;\n      this.bossPool=null;\n      this._finalEnding=null;\n      this.startRound(round+1);\n      return;\n    }"],
    ["  const finish=patch(m,'finish',function(args){",entryAward],
    ['      this.startRound(15);','      this.startRound(15,awardEndlessEntry);'],
    ['      this.startRound(hiddenRound+1);','      this.startRound(hiddenRound+1,awardEndlessEntry);'],
    ['      hiddenSuppressed=true;endlessStarted=true;\n      trace.push({t:\'boss14-cleared-enter-endless\'', "      hiddenSuppressed=true;endlessStarted=true;\n      if(interval)nextBoss=firstBoss+interval;\n      trace.push({t:'boss14-cleared-enter-endless'"],
    ['      hiddenSuppressed=true;endlessStarted=true;\n      trace.push({t:\'hidden-core-finished-enter-endless\'', "      hiddenSuppressed=true;endlessStarted=true;\n      if(interval)nextBoss=hiddenRound+interval;\n      trace.push({t:'hidden-core-finished-enter-endless'"],
    ['weishuEndlessActive:endlessStarted};','weishuEndlessActive:endlessStarted,...(interval ? {weishuNextBossRound:nextBoss} : {})};'],
  ]);
  const boss = 'server/match/match/bossRounds.js';
  patched(boss,[
    ['const eligible = victory && !!this.hiddenBossId && hiddenEligible', 'const eligible = victory && this.round===this.gd.mode.bossRound && !!this.hiddenBossId && hiddenEligible'],
  ]);
  const hud = 'public/js/ui/hud.js';
  patched(hud,[
    ['const hidden = phase === PHASE.HIDDEN_CORE || (Number.isFinite(pub?.lastRound) && pub.round > pub.lastRound);',
      'const hidden = phase === PHASE.HIDDEN_CORE || (!pub?.weishuEndlessActive && Number.isFinite(pub?.lastRound) && pub.round > pub.lastRound);'],
  ]);
  const enemies = 'public/js/ui/enemyDrawer.js';
  patched(enemies,[["r: data.get('config')?.modes?.[pub.modeId]?.bossRound", "r: pub.weishuNextBossRound ?? data.get('config')?.modes?.[pub.modeId]?.bossRound"]]);
  const briefing = 'public/js/ui/matchEnemies.js';
  const briefingPath = path.join(engine,briefing);
  const source = fs.readFileSync(briefingPath,'utf8');
  assert.equal(source.split('mode?.bossRound ?? pub.lastRound').length,3);
  fs.writeFileSync(briefingPath,source.replaceAll('mode?.bossRound ?? pub.lastRound','pub.weishuNextBossRound ?? mode?.bossRound ?? pub.lastRound'));
  return [file,boss,hud,enemies,briefing];
}

function installHumanEvolutionChoice() {
  const component = 'public/js/human-evolution-choice.js';
  const host = 'public/js/weishu-routes.js';
  fs.copyFileSync(path.join(root,'rc3','human-evolution-choice.js'),path.join(engine,component));
  const hostPath = path.join(engine,host);
  let text = fs.readFileSync(hostPath,'utf8');
  text = replace(text, "import { RouteDescription } from './human-covenant-info.js';", "import { HumanEvolutionChoice } from './human-evolution-choice.js';");
  text = replace(text, "  const [open,setOpen] = useState(false);\n", '');
  text = replace(text, "const majors=(state.majors||[]).filter(m=>m.eligibility?.eligible||m.chosen);\n  const research=feature.transactionOnly===true;", "const majors=state.majors??[];");
  text = replace(text, "setOpen(false); }", "return true; }");
  const form = text.indexOf('  return html`<div class="ws58-routes">');
  assert.ok(form > 0, 'Evolution chooser render not found');
  text = text.slice(0,form)+'  return html`<${HumanEvolutionChoice} majors=${majors} busy=${busy} error=${error} choose=${choose} />`;\n}\n';
  fs.writeFileSync(hostPath,text);
  const css = 'public/css/weishu-routes.css';
  fs.appendFileSync(path.join(engine,css),[
    '',
    '.ws58-routes:has(.ws-evolution-choice) { z-index:8502; }',
    '.ws-evolution-choice.spov { position:fixed; inset:0; z-index:160; pointer-events:auto; overflow:auto; color:#f2f5f3; }',
    '.ws-evolution-choice .spov__inner { position:relative; inset:auto; width:min(920px,calc(100% - 32px)); min-height:0; margin:7vh auto; padding:22px 24px; background:#141d1b; border:1px solid #54bfa5; }',
    '.ws-evolution-choice .spov__head { position:static; min-height:0; margin:0; gap:16px; }',
    '.ws-evolution-choice .spov__veil { position:fixed; inset:0; background:#050909db; }',
    '.ws-evolution-major { margin-top:18px; }',
    '.ws-evolution-major select { margin-inline-start:8px; }',
    '.ws-evolution-major > p { margin:8px 0 14px; }',
    '.ws-evolution-card h4 { margin:0 0 8px; }',
    '.ws-evolution-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }',
    '.ws-evolution-choice .ws-evolution-card { display:flex; flex-direction:column; min-height:0; gap:8px; padding:16px; font-size:14px; text-align:left; }',
    '.ws-evolution-choice .ws-evolution-card.is-armed,.ws-evolution-choice .ws-evolution-card.is-armed:hover { transform:none; outline:2px solid #65d9bd; }',
    '.ws-evolution-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:auto; }',
    '.ws-evolution-actions [aria-pressed="true"] { border-color:#65edc5; background:#194439; }',
    '.ws-evolution-choice footer { margin-top:16px; text-align:right; }',
    '.ws-evolution-choice footer p { margin:0 0 8px; }',
    '.ws-evolution-choice [data-testid="evolution-confirm"]:enabled { background:#65d9bd; color:#082620; font-weight:700; }',
    '@media(max-width:620px) { .ws-evolution-grid { grid-template-columns:1fr; } .ws-evolution-choice .spov__inner { padding:14px; } }',
    '',
  ].join('\n'));
  return [component,host,css];
}


function installDecemberOperatorKits() {
  const kits = 'server/sim/content/kits/ops/december-operators.js';
  const index = 'server/sim/content/kits/index.js';
  const element = 'server/sim/attack/element.js';
  const constants = 'server/sim/constants.js';
  const queries = 'server/sim/battle/queries.js';
  const interp = 'public/js/render/interp.js';
  const traits = 'server/sim/content/garrisons/battle.js';
  fs.copyFileSync(path.join(root,'rc3/december-operator-kits.js'),path.join(engine,kits));
  patched(index,[["  'ver-brigid.js', // 水灯心","  'ver-brigid.js', // 水灯心\n  'december-operators.js',"]]);
  patched(constants,[[
    "export const ELEMENT_ORDER = Object.freeze(['neural', 'erosion', 'burn', 'apoptosis', 'necrosis']);",
    "export const ELEMENT_ORDER = Object.freeze(['neural', 'erosion', 'burn', 'apoptosis', 'necrosis', 'rampage']);",
  ]]);
  patched(interp,[[
    "const ELEMENT_KEYS = new Set(['neural', 'erosion', 'burn', 'apoptosis', 'necrosis']);",
    "const ELEMENT_KEYS = new Set(['neural', 'erosion', 'burn', 'apoptosis', 'necrosis', 'rampage']);",
  ]]);
  patched(queries,[[
    'a.elem.burn + a.elem.neural + a.elem.necrosis + a.elem.apoptosis + a.elem.erosion',
    'a.elem.burn + a.elem.neural + a.elem.necrosis + a.elem.apoptosis + a.elem.erosion + (a.elem.rampage ?? 0)',
  ]]);
  patched(element,[
    ["  if (!el || !(el in target.elem)) return 0;", `  if (el === 'rampage') target.elem.rampage ??= 0;
  if (!el || !(el in target.elem)) return 0;
  const locked = () => burstLocked(target) && !(el === 'rampage' && dmg.tags?.includes('caledo:conversion') &&
    !target.burstPending?.rampage && !target.findBuff('rampageBurst'));`],
    ["  if (burstLocked(target, el)) return 0;", "  if (locked()) return 0;"],
    ["!target.deployed || burstLocked(target, el)) return 0;", "!target.deployed || locked()) return 0;"],
    ["  if (target.elem[el] >= max && target.alive) elementBurst(battle, source, target, el, credit);",
      "  if (target.elem[el] >= max && target.alive) elementBurst(battle, source, target, el, credit, !locked());"],
    ["export function elementBurst(battle, source, target, el, credit = source) {\n  if (!ELEMENT[el] || !target.alive || burstLocked(target)) return;",
      "export function elementBurst(battle, source, target, el, credit = source, allowed = !burstLocked(target)) {\n  if ((!ELEMENT[el] && el !== 'rampage') || !target.alive || !allowed) return;"],
    ["  const reset = () => { for (const k of ELEMENT_ORDER) if (k in target.elem) target.elem[k] = 0; };",
      "  const reset = () => { for (const k of ELEMENT_ORDER) if (k in target.elem && (k === el || !target.findBuff(k+'Burst'))) target.elem[k] = 0; };"],
    ["  if (el === 'burn') {\n    lock(c.duration, { mods: { resFlat: -c.resDown } });", `  if (el === 'rampage') {
    const enemy = target.isEnemyEntity;
    let ticks = 0;
    let perSecond = 100;
    const attacks = enemy ? null : battle.on('attack',({attacker})=>{
      if (attacker === target) perSecond = Math.min(600,perSecond+50);
    },{owner:target});
    const buff = lock(15,{mods:{aspd:enemy ? 20 : 50},interval:1,
      onTick:()=>hit(enemy ? 160+130*(++ticks) : perSecond,enemy ? 'elemental' : 'true',
        {noSp:true,attackType:'BUFF',tags:[...tags,'dot']}),
      onRemove:()=>{ if(attacks) battle.off(attacks); reset(); },
    });
    if (!buff && attacks) battle.off(attacks);
    return;
  }
  if (el === 'burn') {
    lock(c.duration, { mods: { resFlat: -c.resDown } });`],
    ["  const c = enemy ? cfg.enemy : cfg.ally;", "  const c = enemy ? cfg?.enemy : cfg?.ally;"],
  ]);
  const traitFile = path.join(engine,traits);
  fs.writeFileSync(traitFile,replace(fs.readFileSync(traitFile,'utf8'),
    "function installHitMods(battle, by) {", `function installHitMods(battle, by) {
  const victoriaDamage = new Map((by.get('WEISHU_VICTORIA_PERSONAL_DAMAGE') ?? EMPTY).map(it=>[it.unit,it.bb.perLayer]));
  if (victoriaDamage.size) battle.on('damageBeforeApply',event=>{
    const rate = victoriaDamage.get(event.source);
    if (!rate || event.target.side !== 'enemy' || !S.onField(event.source)) return;
    const owner = event.source.ownerId;
    if (S.bondActive(battle,owner,'victoriaShip')) event.amount *= 1 + rate*S.bondLayers(battle,owner,'victoriaShip');
  });`));
  return [kits,index,element,constants,queries,interp,traits];
}

function installSargonFuryCandidate() {
  const runtime = 'server/sim/sargon-fury.js';
  const main = 'server/sim/Battle.js';
  const core = 'server/sim/content/bonds/core.js';
  const routes = 'server/sim/weishuResearchEvolution.js';
  const game = 'public/js/screens/game.js';
  const details = 'public/js/ui/detailPanel.js';
  fs.copyFileSync(path.join(root, 'rc3/sargon-fury.js'), path.join(engine,runtime));
  const revise = (relative, lines) => {
    const file = path.join(engine,relative);
    fs.writeFileSync(file,lines.reduce((body,[before,after])=>replace(body,before,after),
      fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')));
  };
  revise(main, [
    ["import { installContent } from './content/index.js';",
      "import { installContent } from './content/index.js';\nimport { installSargonFury } from './sargon-fury.js';"],
    ["      if (typeof opts.setup === 'function') this._safe(() => opts.setup(this), 'opts.setup');",
      "      this._safe(() => installSargonFury(this), 'installSargonFury');\n      if (typeof opts.setup === 'function') this._safe(() => opts.setup(this), 'opts.setup');"],
  ]);
  revise(core, [
    ["import * as reg from './regulation.js';", "import * as reg from './regulation.js';\nimport { hasSargonFury } from '../../sargon-fury.js';"],
    ["    for (const [bondId, fn] of Object.entries(INSTALLERS)) {",
      "    for (const [bondId, fn] of Object.entries(INSTALLERS)) {\n      if (bondId === 'sargonShip' && hasSargonFury(battle, p)) continue;"],
  ]);
  revise(routes, [
    ["  if ([...routes.values()].some(player => player.get(sargon) === sargonEndurance)) {",
      "  if (!battle.data.raw.config.weishuHumanPlaytest?.sargonFury && [...routes.values()].some(player => player.get(sargon) === sargonEndurance)) {"],
  ]);
  revise(game, [
    ["  // ---- keyboard", `  const sargonFury = !showPrep && !field?.prep && field?.fieldId ? () => {
    const snap = bondTimerSnapRef.current;
    if (snap?.fieldId !== field.fieldId) return null;
    const id = resolved?.unitId ?? field.units?.find(u => u.uid === resolved?.piece?.uid && u.ownerId === myId)?.id;
    return snap.weishuResearch?.sargonFury?.find(row => row[0] === id) ?? null;
  } : null;

  // ---- keyboard`],
    ["bondTimers=${bondTimers} voice=${true}", "bondTimers=${bondTimers} sargonFury=${sargonFury} voice=${true}"],
  ]);
  revise(details, [
    ["bondTimers = null, voice = false", "bondTimers = null, sargonFury = null, voice = false"],
    ["useTicker(detail && (getter || bondTimers) ? 250 : 0);",
      "useTicker(detail && (getter || bondTimers || sargonFury) ? 250 : 0);\n  const fury = sargonFury?.();"],
    ["      ${bondTimers ? html`<${BondTimers} rows=${bondTimers()} />` : null}",
      "      ${bondTimers ? html`<${BondTimers} rows=${bondTimers()} />` : null}\n      ${fury ? html`<div class=\"dgarrison\" data-sargon-fury>${fury[2] > 0 ? '狂暴剩余 '+fury[2].toFixed(1)+' 秒' : '战意 '+fury[1]+'/100'} · 盟约攻速 +${fury[3].toFixed(2)} · 实际总攻速 ${fury[4].toFixed(2)}</div>` : null}"],
  ]);
  return [runtime,main,core,routes,game,details];
}

function installHumanEquipmentView() {
  const units = 'public/js/render/units.js';
  patched(units,[
    ['this.screen.y - s * 0.05 - (this._itemPipRows - 1 - pip._itemRow) * (pipSize + 2),',
      '(prep ? y - (this.chip?.height ?? 0) - pipSize / 2 : iy - isz / 2 - pipSize / 2) - 3 - (this._itemPipRows - 1 - pip._itemRow) * (pipSize + 2),'],
  ]);
  const details = 'public/js/ui/detailPanel.js';
  patched(details,[
    ["  const nativeTrait = (c.garrisonIds ?? []).map(id => data.lookup('garrisons', id)).find(g => g && !g.operatorTrait);\n  const customTraits = Object.values(data.get('garrisons') ?? {}).filter(g => g.operatorTrait?.charId === body.charId && g.operatorTrait.elite === golden);\n  const garrisons = [...(nativeTrait ? [nativeTrait] : []), ...customTraits];",
      "  const attachedTraits = (c.garrisonIds ?? []).map(id => data.lookup('garrisons', id)).filter(Boolean);\n  const nativeTrait = attachedTraits.find(g => !g.operatorTrait);\n  const customTraits = Object.values(data.get('garrisons') ?? {}).filter(g => g.operatorTrait?.charId === body.charId && g.operatorTrait.elite === golden);\n  const garrisons = [...new Set([...(nativeTrait ? [nativeTrait] : []), ...attachedTraits.filter(g => g.operatorTrait), ...customTraits])];"],
    ["      <span class=\"dgarrison__k\">${t('特质')}</span>",
      "      <span class=\"dgarrison__k\">${t('特质')}${garrison.garrisonId?.startsWith('weishu_playtest_degen_') ? ' · '+garrison.name : ''}</span>"],
  ]);
  const css = 'public/css/weishu-routes.css';
  fs.appendFileSync(path.join(engine,css),'\n.ff-piece .ff-piece__items { right:auto; bottom:auto; top:-12%; left:50%; transform:translateX(-50%); }\n');
  return [units,details,css];
}


function installHumanBattleFeedback() {
  const regulation = 'server/sim/content/bonds/regulation.js';
  const file = path.join(engine,regulation);
  let source = fs.readFileSync(file,'utf8');
  const start = source.indexOf('function installDoc(');
  const end = source.indexOf('\n// ===',start);
  assert.ok(start>=0&&end>start);
  const doc = [
    'function installDoc(battle, pid, effectId, members) {',
    "  const bb = bbOf('docShip', effectId, K.doc);",
    "  const covered = (member, ally) => S.onField(ally) && ally.ownerId === pid && ally.kind !== 'device' && S.inRange(member, ally);",
    '  battle.every(1, () => {',
    "    const layers = S.bondLayers(battle, pid, 'docShip');",
    '    const hp = num(bb.heal_base) + num(bb.heal_per_stack) * layers;',
    '    const element = num(bb.ep_heal_base) + num(bb.ep_heal_per_stack) * layers;',
    '    for (const member of members) {',
    '      if (!S.onField(member)) continue;',
    '      for (const ally of battle.allyUnits) {',
    '        if (!covered(member, ally)) continue;',
    "        if (hp > 0) battle.heal({ source:member, target:ally, amount:hp * member.s.atk, mode:'regen' });",
    '        if (element > 0) battle.healElement({ target:ally, amount:element * member.s.atk });',
    '      }',
    '    }',
    '  });',
    "  if (!reached(battle, pid, 'docShip', bb.power_bond_char_cnt)) return;",
    "  battle.on('tick', () => {",
    "    const layers = S.bondLayers(battle, pid, 'docShip');",
    '    const value = Math.min(1, num(bb.damage_res_base) + num(bb.damage_res_per_stack) * layers);',
    '    for (const ally of battle.allyUnits) {',
    '      if (!S.isOp(ally)) continue;',
    '      const member = members.find(unit => S.onField(unit) && covered(unit, ally));',
    '      if (member) holdProtect(battle, ally, value, PROTECT_TICK_HOLD, member);',
    '    }',
    '  });',
    '}',
    '',
  ].join('\n');
  source = "import { holdProtect, PROTECT_TICK_HOLD } from '../kits/shared/tier1.js';\n"+source.slice(0,start)+doc+source.slice(end);
  fs.writeFileSync(file,source);

  const evolution = 'server/sim/weishuResearchEvolution.js';
  const evoPath = path.join(engine,evolution);
  fs.writeFileSync(evoPath,replace(fs.readFileSync(evoPath,'utf8'),
    "const effective = Math.max(0, ...source.def.bonds.map(id => bonds[id]?.active ? bonds[id].layers : 0)",
    "const effective = Math.max(0, ...['kazimierzShip','kjeragShip'].map(id => bonds[id]?.active ? bonds[id].layers : 0)"));

  const boss = 'server/sim/content/bosses.js';
  patched(boss,[
    ["spawn(b2, e2) { b2.addBuff(e2, { key: 'boss:unblockable', persist: true, flags: { unblockable: true } }); setAspd(b2); },",
      "spawn() { setAspd(b); },"],
    ["key: 'boss:charge', duration: dur, visible: true, flags: { noMove: true, disarm: true }",
      "key: 'boss:charge', duration: dur, visible: true, flags: { noMove: true, disarm: true, unblockable:true }"],
    ["        P.charge = { target: { x: t.x, y: t.y }, until: b2.time + dur, hit: new Set() };",
      "        b2._unblock(e2);\n        P.charge = { target: { x: t.x, y: t.y }, until: b2.time + dur, hit: new Set() };"],
  ]);
  const minor = 'server/sim/content/bonds/addon/battle.js';
  const hiddenGunIcon = 'public/assets/enemy/icon/enemy_9017_achunt_2.png';
  fs.copyFileSync(path.join(root,'rc3','playtest-assets','enemy_9017_achunt_2.png'),path.join(engine,hiddenGunIcon));
  patched(minor,[
    ['return st && st.tiers[ID.indom] ? st : null;','return st && st.tiers[ID.indom] && bondTier(battle,u.ownerId,ID.indom) > 0 ? st : null;'],
  ]);
  const app = 'public/js/render/app.js';
  const appPath=path.join(engine,app);
  fs.writeFileSync(appPath,replace(fs.readFileSync(appPath,'utf8'),
    "      case 'die': {\n        const v = views.get(e[1]);",
    "      case 'die': {\n        if (e[2] === 'raid' && EVS.some(event=>event[0]==='deploy' && event[1]===e[1])) break;\n        const v = views.get(e[1]);"));
  return [regulation,evolution,boss,minor,app,hiddenGunIcon];
}


function installRc3Curves() {
  const name='server/sim/weishuRc3Curve.js';
  const curve=fs.readFileSync(path.join(root,'rc3','curve.mjs'),'utf8').replaceAll('\r\n','\n');
  fs.writeFileSync(path.join(engine,name),curve);
  for(const relative of ['server/sim/content/bonds/core.js','server/sim/content/bonds/regulation.js']){
    const file=path.join(engine,relative);
    const body=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,"import { bondAnchorAdjustment } from '../../weishuRc3Curve.js';\n"+
      replace(body,'    : base + 200 * oldSlope + (layers - 200) * slope;',
        "    : base + 200 * oldSlope + (layers - 200) * slope +\n      bondAnchorAdjustment(battle.data.raw.config.weishuRC1.bonds[bondId], layers, slope, field);"));
  }
  const file=path.join(engine,'server/sim/weishuResearchEvolution.js');
  fs.writeFileSync(file,"import { anchorAdjustment } from './weishuRc3Curve.js';\n"+
    replace(fs.readFileSync(file,'utf8'),'    return Math.min(candidate.cap ?? Infinity, amount);',
      '    return Math.min(candidate.cap ?? Infinity, amount + anchorAdjustment(candidate, L, candidate.perLayer));'));
  return name;
}

export function prepareRc1({reportName=reportFolder} = {}) {
  const reports=path.join(root,'reports',reportName);
  assert.ok(auditSSOT(root).ok);
  assert.equal(fs.readFileSync(path.join(source,'.yoshu-source-revision'),'utf8').trim(),pin);
  let {data,changes,conflicts}=buildRc1Data(root);
  const balance=data.config.weishuRC1;
  if(finalProfile){
    for(const [id,fields] of Object.entries(finalProfile.bonds))Object.assign(balance.bonds[id],fields);
    for(const [id,fields] of Object.entries(finalProfile.routes))Object.assign(balance.routes[id],fields);
    balance.candidateDigest=candidateDigest;
  }
  if(rc3Profile){
    for(const section of ['bonds','routes'])for(const [id,anchor] of Object.entries(rc3Profile[section])){
      assert.ok(balance[section][id]&&id!=='legacy_rule_016'&&id!=='legacy_rule_017',id);
      assert.ok(Object.keys(anchor).every(key=>['anchorDelta','longSlope'].includes(key)),id);
      balance[section][id].rc3=anchor;
      validateAnchor(balance[section][id]);
    }
  }
  if(calibrationProfile)applyCalibration(balance,calibrationProfile);
  if(convergenceProfile)applyConvergence(balance,convergenceProfile);
  if(fixedPlaytest){
    assert.equal(fixedPlaytest.sourceCandidateDigest,convergenceDigest);
    assert.equal(fixedPlaytest.sourceTraitDigest,traitDigest);
    assert.deepEqual(balance.bonds,fixedPlaytest.fullBonds);
    const upgrades=[
      [balance.routes.legacy_rule_017,'rc2Slope200To300',0.42,0.5],
      [balance.routes.legacy_rule_025.rc3,'anchorDelta',12,21],
      [balance.routes.legacy_rule_027.rc3,'anchorDelta',52,58],
    ];
    for(const [object,key,before,after] of upgrades){
      assert.equal(object[key],before,key);
      object[key]=after;
    }
    assert.deepEqual(balance.routes,fixedPlaytest.fullRoutes);
  }
  if(traitRedesign){
    const overlay=applyTraitV12(data,getData());
    data=overlay.data;
    data.config.weishuTraitV12.digest=traitDigest;
    assert.deepEqual(data.config.weishuRC1,balance);
  }
  if(rc3HumanPlaytest){
    applyHumanPlaytestEconomy(data,root);
    if (rc3SargonFury) data.config.weishuHumanPlaytest.sargonResearchBossScale = {
      base:data.config.bossHpScale, mode:data.config.modes.mode_multi_abyss.bossHpScale,
    };
    applyHumanAbyssDifficulty(data);
    const regulation=getVersionData('act3autochess@V3_1');
    addSecondPlaytestFeedback(data,regulation);
    addRegulationEquipment(data,regulation);
    applyDecemberPlaytestRoster(data,regulation,getData());
    applyHumanPlaytestFeedback(data,regulation);
    if (rc3SargonFury) data.config.weishuHumanPlaytest.sargonFury = {
      aspdPerLayer:0.22, furyAspd:50, atkBase:0.50, atkPerLayer:0.005, lifesteal:0.25,
      threshold:100, attack:10, skill:30, hit:5, duration:10,
    };
    addThorn2PlaytestModule(data);
    addHumanCovenantCatalog(data,root);
    applyRequestedRosterChanges(data);
  }
  fs.mkdirSync(reports,{recursive:true});
  fs.cpSync(source,engine,{recursive:true,filter:file=>!(path.basename(file)==='node_modules')});
  if (!fs.existsSync(path.join(engine,'node_modules'))) {
    fs.cpSync(path.join(source,'node_modules'),path.join(engine,'node_modules'),{recursive:true});
  }
  for(const name of ['chess','garrisons','tokens','enemies','bonds','effects','bands','config',...(traitRedesign?['choices']:[]),...(rc3HumanPlaytest?['items']:[])]) {
    fs.writeFileSync(path.join(engine,'data',name+'.json'),JSON.stringify(data[name])+'\n');
  }
  if(rc3HumanPlaytest){
    const korean=path.join(engine,'data/i18n/ko.json');
    const localized=addHumanKoreanText(data,JSON.parse(fs.readFileSync(korean,'utf8')));
    fs.writeFileSync(korean,JSON.stringify(localized)+'\n');
    for (const lang of ['en','ko','ja','zh-TW']) {
      const file=path.join(engine,'data/i18n',lang+'.json');
      if (!fs.existsSync(file)) continue;
      const overlay=addRosterAdjustmentTranslations(data,JSON.parse(fs.readFileSync(file,'utf8')),lang);
      fs.writeFileSync(file,JSON.stringify(overlay)+'\n');
    }
  }
  coreBonds();
  if(rc3Convergence)installConvergenceBossCredit();
  researchRoutes();
  const rc3Files=rc3Balance?[installRc3Curves()]:[];
  if(rc3Calibration){
    const runtime=path.join(engine,'server/sim/weishuResearchEvolution.js');
    const patched=installCalibrationRuntime(fs.readFileSync(runtime,'utf8'));
    fs.writeFileSync(runtime,rc3Convergence?installConvergenceNumbers(patched):patched);
  }
  patched('server/sim/attack/health.js',[
    ['export function leaderHitCancelled(battle, target, amount) {',
      'export function leaderHitCancelled(battle, target, amount) {\n  if (battle.data.raw.config?.weishuRC1) return false;'],
  ]);
  patched('server/sim/content/enemies.js',[
    ["  enemy_9012_acloon: '炎佑 is a bond summon (bonds.js)',",
      "  enemy_9025_aclts: '莱塔尼亚小节 is driven by the covenant summon (regulation.js)',\n"+
      "  enemy_9026_acltm: '莱塔尼亚乐章 is driven by the covenant summon (regulation.js)',\n"+
      "  enemy_9012_acloon: '炎佑 is a bond summon (bonds.js)',"],
  ]);
  patched('test/e2e/fastServer.mjs',[
    ['      for (const itemId of kitItems) {',
      `      if (this.test && process.env.SP_RC3_EQUIPMENT_FIXTURE) {
        const items = JSON.parse(process.env.SP_RC3_EQUIPMENT_FIXTURE);
        for (const id of items[ps.seat] ?? []) {
          if (!ps.acquireItem(id, { source:'browser-equipment-fixture' })) throw Error('Test equipment unavailable: '+id);
        }
      }
      for (const itemId of kitItems) {`],
    ["  class FastMatch extends Match {",
      `  const rosaProbe = process.env.SP_RC2_ROSA_PROBE === '1';
  const probeModule = rosaProbe ? await import('../helpers/battleHarness.js') : null;
  class FastMatch extends Match {
    newBattle(opts, options) {
      const battle = super.newBattle(opts, options);
      if (!rosaProbe || !this.test || this.round !== 2 || opts.kind !== 'normal') return battle;
      battle.after(1, () => {
        const rosa = battle.allyUnits.find(u => u.alive && u.deployed && u.def.charId === 'char_197_poca');
        if (!rosa) return;
        const def = probeModule.enemyRec({ key:'rc2_rosa_controlled_target', hp:5000000, atk:0, speed:0, mass:6 });
        for (const key of [...rosa.rangeKeys].slice(-2)) {
          const pos = [Math.floor(key / battle.grid.cols), key % battle.grid.cols];
          battle.spawnEnemy(def.key, { def, pos });
        }
        if (rosa.skill.active) rosa.skill.end('rc2-controlled-recast');
        rosa.skill.activate('rc2-controlled-rosa', { free:true });
      });
      return battle;
    }`],
  ]);
  const traitFiles=traitRedesign?installTraitV12(engine):[];
  if(rc3Calibration){
    const old='server/sim/content/garrisons/weishu-trait-v12.mjs';
    const index=traitFiles.indexOf(old);
    assert.ok(index>=0,old);
    const browserFile=old.replace(/mjs$/,'js');
    fs.renameSync(path.join(engine,old),path.join(engine,browserFile));
    const installer=path.join(engine,'server/sim/content/garrisons/battle.js');
    fs.writeFileSync(installer,replace(fs.readFileSync(installer,'utf8'),
      './weishu-trait-v12.mjs','./weishu-trait-v12.js'));
    traitFiles[index]=browserFile;
  }
  const playtestFiles=rc3Playtest?installPlaytestAssets():[];
  if(rc3HumanPlaytest)playtestFiles.push(...installHumanPlaytestAssets(root,engine),...installHumanCovenantInfo(),...installHumanFeedback(),...installThorn2PlaytestModule(),...installHumanCombatVisuals(),...installHumanSummonFxSkills(),...installHumanEndless(),...installHumanEvolutionChoice(),...installHumanEquipmentView(),...installHumanBattleFeedback(),...installHumanBossRoutes(),...installRemainingSummonEnemyVisuals(),...installHumanRenderRepairs(),...installRegulationEquipmentRules(patched),
    ...installRegulationEquipmentArt(root,engine,data.items),...installDecemberOperatorKits(),'data/items.json');
  if(rc3HumanPlaytest) for(const [file,changes] of Object.entries(endlessRetirementPatches)) { patched(file,changes,{existing:true}); playtestFiles.push(file); }
  if(rc3SargonFury)playtestFiles.push(...installSargonFuryCandidate());
  if(rc3HumanPlaytest)playtestFiles.push(...installHumanLocalization(engine));
  if(rc3HumanPlaytest && !rc3SargonFury)playtestFiles.push(...applyV12Transformation(engine));
  const files=['data/config.json','data/chess.json','data/bonds.json','data/garrisons.json','data/effects.json',
    'data/tokens.json','data/enemies.json','data/bands.json','server/sim/attack/health.js','server/sim/content/enemies.js',
    'server/sim/weishuResearchEvolution.js','server/sim/content/bonds/core.js','server/sim/content/bonds/regulation.js',
    'server/match/weishuV57.mjs','test/e2e/fastServer.mjs',...(rc3HumanPlaytest?Object.keys(docShopPatches):[]),...(traitRedesign?['data/choices.json']:[]),...traitFiles,...rc3Files,...playtestFiles];
  if(rc3HumanPlaytest) for(const lang of ['en','ko','ja','zh-TW']) {
    const file=`data/i18n/${lang}.json`;
    if(fs.existsSync(path.join(engine,file))) files.push(file);
  }
  const sha256=Object.fromEntries(files.map(file=>[file,createHash('sha256').update(fs.readFileSync(path.join(engine,file))).digest('hex')]));
  const result={scope:rc3Balance?'RC3_RESEARCH_ONLY':traitRedesign?'TRAIT_V12_RESEARCH_ONLY':finalProfile?finalProfile.status:'RC1_CANDIDATE',
    ...(rc3Playtest?{internalPlaytest:true,formalAccepted:0,baselineDigest:convergenceDigest}:{}),
    ...(rc3HumanPlaytest?{humanPlaytest:true,economyDigest:data.config.weishuHumanPlaytest.economyDigest}:{}),pin,rcDigest,candidateDigest,traitDigest,
    sha256,counts:{operators:rc3HumanPlaytest
      ? new Set(Object.values(data.chess).filter(card=>card.weishuRC1Id && !card.isGolden && !card.isHidden).map(card=>card.weishuRC1Id)).size
      : changes.length+Number(traitRedesign),covenants:covenants.length,routes:routes.length},conflicts};
  fs.writeFileSync(stamp,JSON.stringify(result,null,2)+'\n');
  fs.writeFileSync(path.join(reports,'runtime-diff.json'),JSON.stringify({...result,operators:changes,
    bonds:covenants.map(b=>({id:b.bondId,name:b.covenant,field:b.feature,oldBase:b.oldBase,
      oldSlope:b.oldSlope,newSlope:balance.bonds[b.bondId].slope,
      before:Object.fromEntries(levels.map(L=>[L,b.oldAt200+(L-200)*b.oldSlope])),
      after:Object.fromEntries(levels.map(L=>[L,b.oldAt200+(L-200)*balance.bonds[b.bondId].slope+
        anchorAdjustment(balance.bonds[b.bondId],L,balance.bonds[b.bondId].slope)]))})),
    routes:routes.map(r=>({id:r.routeId,oldBase:r.originalResearchBase,oldSlope:r.originalResearchSlope,
      levels:Object.fromEntries(levels.map(L=>[L,rcRouteValue(balance.routes[r.routeId],L)+
        anchorAdjustment(balance.routes[r.routeId],L,balance.routes[r.routeId].perLayer)]))})),
    ...(finalProfile?{overrides:finalProfile}:{}),...(rc3Profile?{rc3Profile}:{})},null,2)+'\n');
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const reportName=finalProfile?reportFolder:process.argv.includes('--rc2')?'v59-rc2':process.argv.includes('--next')?'v59-rc1-next':reportFolder;
  console.log(JSON.stringify(prepareRc1({reportName})));
}
