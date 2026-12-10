import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { buildRc1Data, rcDigest, covenants, routes, levels, rcRouteValue } from '../src/v59-rc1-data.mjs';
import { auditSSOT } from '../src/ssot.mjs';
import { getData } from '../Stronghold-Protocol/server/data.js';
import { applyTraitV12 } from '../trait-v12/trait-data.mjs';
import { installTraitV12 } from '../trait-v12/native-install.mjs';
import { anchorAdjustment, validateAnchor } from '../rc3/curve.mjs';
import { applyCalibration, installCalibrationRuntime } from '../rc3/calibration.mjs';
import { applyConvergence, installConvergenceNumbers } from '../rc3/convergence.mjs';
import { applyHumanPlaytestEconomy, addHumanCovenantCatalog } from '../rc3/human-playtest.mjs';
import { installHumanPlaytestAssets } from '../rc3/human-playtest-assets.mjs';

export const root=fileURLToPath(new URL('../',import.meta.url));
export const rc3Pilot=process.argv.includes('--rc3-pilot');
export const rc3HumanPlaytest=process.argv.includes('--rc3-human-playtest');
export const rc3Playtest=rc3HumanPlaytest||process.argv.includes('--rc3-playtest');
export const rc3Convergence=rc3Playtest||process.argv.includes('--rc3-convergence');
export const rc3Calibration=rc3Convergence||process.argv.includes('--rc3-calibration');
export const rc3Balance=rc3Pilot||rc3Calibration||process.argv.includes('--rc3-final-balance');
assert.ok(!(rc3Pilot&&rc3Calibration),'Choose one RC3 configuration');
export const traitRedesign=rc3Balance||process.env.WEISHU_TRAIT_V12==='1'||process.argv.includes('--trait-v12');
const finalCandidate=traitRedesign||process.env.WEISHU_RC2_FINAL==='1'||process.argv.includes('--rc2-final');
export const engineFolder=rc3Balance?(rc3Pilot?'v59-rc3-engine':rc3HumanPlaytest?'v59-rc3-human-playtest-engine':
  rc3Playtest?'v59-rc3-fixed-playtest-engine':rc3Convergence?'v59-rc3-convergence-engine':
  rc3Calibration?'v59-rc3-calibration-engine':'v59-rc3-delivery-engine')+'/v59-trait-v12-engine':
  traitRedesign?'v59-trait-v12-engine':finalCandidate?'v59-rc2-final-engine':'v59-rc1-engine';
export const engine=path.join(root,'运行环境',engineFolder);
export const reportFolder=rc3Balance?(rc3Pilot?'v59-rc3':rc3HumanPlaytest?'v59-rc3-human-playtest':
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

function patched(relative, lines) {
  const body=fs.readFileSync(path.join(source,relative),'utf8').replaceAll('\r\n','\n');
  const content=lines.reduce((text,[before,after])=>replace(text,before,after),body);
  fs.writeFileSync(path.join(engine,relative),content);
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
      rc3HumanPlaytest?'  <title>卫戍协议 · RC3 真人试玩</title>':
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
    ['    <div class="gm__vignette" aria-hidden="true"></div>',
      '    <div class="gm__vignette" aria-hidden="true"></div>\n'+
      '    <${WeishuRouteHost} watchOwner=${strip.ownerId} />\n'+
      '    <${WeishuCovenantInfo} key=${strip.ownerId} strip=${strip} pub=${pub} live=${liveLayers} />'],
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
  ].join('\n')+'\n');
  return [file,'server/match/weishuV58.mjs','public/js/main.js','public/js/weishu-routes.js','public/js/screens/game.js','public/css/weishu-routes.css'];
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
    addHumanCovenantCatalog(data,root);
  }
  fs.mkdirSync(reports,{recursive:true});
  fs.cpSync(source,engine,{recursive:true,filter:file=>!(path.basename(file)==='node_modules')});
  if (!fs.existsSync(path.join(engine,'node_modules'))) {
    fs.cpSync(path.join(source,'node_modules'),path.join(engine,'node_modules'),{recursive:true});
  }
  for(const name of ['chess','garrisons','tokens','enemies','bonds','effects','bands','config',...(traitRedesign?['choices']:[])]) {
    fs.writeFileSync(path.join(engine,'data',name+'.json'),JSON.stringify(data[name])+'\n');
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
  if(rc3HumanPlaytest)playtestFiles.push(...installHumanPlaytestAssets(root,engine),...installHumanCovenantInfo());
  const files=['data/config.json','data/chess.json','data/bonds.json','data/garrisons.json','data/effects.json',
    'data/tokens.json','data/enemies.json','data/bands.json','server/sim/attack/health.js','server/sim/content/enemies.js',
    'server/sim/weishuResearchEvolution.js','server/sim/content/bonds/core.js','server/sim/content/bonds/regulation.js',
    'server/match/weishuV57.mjs','test/e2e/fastServer.mjs',...(traitRedesign?['data/choices.json']:[]),...traitFiles,...rc3Files,...playtestFiles];
  const sha256=Object.fromEntries(files.map(file=>[file,createHash('sha256').update(fs.readFileSync(path.join(engine,file))).digest('hex')]));
  const result={scope:rc3Balance?'RC3_RESEARCH_ONLY':traitRedesign?'TRAIT_V12_RESEARCH_ONLY':finalProfile?finalProfile.status:'RC1_CANDIDATE',
    ...(rc3Playtest?{internalPlaytest:true,formalAccepted:0,baselineDigest:convergenceDigest}:{}),
    ...(rc3HumanPlaytest?{humanPlaytest:true,economyDigest:data.config.weishuHumanPlaytest.economyDigest}:{}),pin,rcDigest,candidateDigest,traitDigest,
    sha256,counts:{operators:changes.length+Number(traitRedesign),covenants:covenants.length,routes:routes.length},conflicts};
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
