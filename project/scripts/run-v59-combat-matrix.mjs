import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { getData, loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { makeBattle, chessRec, enemyRec } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { setGameData } from '../Stronghold-Protocol/server/sim/content/support/index.js';
import { loadSSOT, auditSSOT } from '../src/ssot.mjs';
import { measureBattle } from '../src/v59-battle-measurement.mjs';
import { observeLeaderHits, pulseProfiles } from '../src/v59-boss-pulse-study.mjs';
import { withResearchCards } from '../src/v59-research-cards.mjs';
import { diyRecord, isDiyModule } from '../Stronghold-Protocol/shared/diy.js';
import { statusKey } from '../Stronghold-Protocol/shared/standIn.js';
import { GEO } from '../Stronghold-Protocol/shared/constants.js';
import { withHistoricalOperatorResearch } from '../src/v59-research-cards.mjs';
import { withResearchAurora } from '../src/v59-natural-rosters.mjs';
import { abyssBossProfile } from '../src/v59-formal-boss.mjs';
import { researchRouteCoefficients, researchRouteSettings } from '../src/v59-research-evolution.mjs';
import { roleBattleUnits } from '../src/v59-trait-rosters.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const pin = fs.readFileSync(path.join(root, 'Stronghold-Protocol/.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
assert.ok(auditSSOT(root).ok);
const ssot = loadSSOT(root), bundles = new Map([['default', getData()]]);
const regulationId = 'act3autochess-v3_1';
const regulation = loadData(versionDataDir('act3autochess@V3_1'), { expected:[] });
bundles.set(regulationId, regulation);
bundles.set(regulationId + '-research', withResearchCards(regulation));
const out = fs.mkdtempSync(path.join(root, 'results', 'v59-combat-matrix-'));
const focusedOnly = process.argv.includes('--focused-only');
const skillBranches = process.argv.includes('--skill-branches');
const longRoutes = process.argv.includes('--long-routes');
const routeAcceptance = process.argv.includes('--route-acceptance');
const routeConditions = process.argv.includes('--route-conditions');
const routeEndurance = process.argv.includes('--route-endurance');
const eternalProbe = process.argv.includes('--eternal-probe');
const roleValue = process.argv.includes('--role-value');
assert.ok(!roleValue || getData().config.weishuTraitV12, 'Role value requires the trait runtime');
const followup = process.argv.find(arg => arg.startsWith('--talent-followup='));
const diyTalents = process.argv.includes('--talent-diy');
const talentCompletion = process.argv.includes('--talent-completion');
const talentExtended = process.argv.includes('--talent-extended');
const talentSensitivity = process.argv.includes('--talent-sensitivity');
const talentSprint = process.argv.includes('--talent-sprint');
const talentRemaining = process.argv.includes('--talent-remaining');
const talentStudy = process.argv.includes('--talent-study') || followup != null || diyTalents || talentCompletion || talentRemaining;
const standard = !focusedOnly && !skillBranches && !longRoutes && !routeAcceptance && !routeConditions && !routeEndurance &&
  !eternalProbe && !talentStudy;
const wantsCards = standard && !process.argv.includes('--routes-only');
const wantsRoutes = standard && !process.argv.includes('--cards-only');
const secs = 60;
const layers = [200, 300, 1001, 1600];
const profiles = [
  { id:'single', boss:false, targets:1, def:100, res:20 },
  { id:'high-def', boss:false, targets:4, def:3500, res:20 },
  { id:'high-res', boss:false, targets:4, def:100, res:85 },
  { id:'boss', boss:true, targets:1, def:800, res:45 },
];
const round6Tiles = [[9,6],[10,6],[11,6],[12,6],[10,4],[11,4]];
const gearFor = data => {
  const first = Object.values(data.items).find(row => row.isGolden && row.itemType === 'EQUIP' &&
    row.kind === 'atk_up');
  const id = first?.itemId ?? first?.chessId ?? 'chess_item_1_01_e_b';
  assert.ok(data.items[id]?.itemType === 'EQUIP', 'Matrix gear missing: ' + id);
  return id;
};

function runTrial(bundle, definitions, { scenario, bondId, bondLayers, route, gear, withBond = true,
    fixture, beforeFirstTick, seconds = secs, inspectSkill = false, bossBattle = false, flags = {}, allowInitialExit = false }) {
  setGameData(bundle);
  const unitRows = definitions.map((def, index) => ({
    ...def, uid:index + 1, row:def.row ?? round6Tiles[index][0], col:def.col ?? round6Tiles[index][1], dir:'RIGHT',
    items:roleValue && def.items ? def.items : Array.isArray(gear) ? gear : gear ? [gearFor(bundle)] : [],
  }));
  const count = roleValue ? unitRows.length : 6;
  const bond = bondId && withBond ? { [bondId]:{ active:true, count, tier:3, layers:bondLayers } } : {};
  const input = { playerId:'p1', units:unitRows, bonds:bond };
  if (route) input.weishuResearchRoutes = [{ routeId:route, bondId,
    ...(route === 'legacy_rule_015' ? { blessing:'martial', members:count } : {}) }];
  const h = makeBattle({ data:bundle, timeLimit:seconds, autoFinish:false, hooks:[], recordEvents:false, players:[input],
    ...(bossBattle ? { kind:'boss' } : {}),
    flags:{ bondLayerCap:Number.MAX_SAFE_INTEGER,...flags } });
  const read = measureBattle(h.b);
  let leaderLoss = 0;
  if (bossBattle) h.b.on('hpChanged', event => {
    if (event.target.side === 'enemy' && event.target.isBoss && event.hpRemoved > 0) leaderLoss += event.hpRemoved;
  });
  const readSkill = inspectSkill ? observeSkill(h.b) : null;
  beforeFirstTick?.(h, h.unit(1));
  h.step();
  const deployed = unitRows.map(({ uid, chessId }) => {
    const unit = h.unit(uid);
    assert.ok(unit && (unit.deployed || allowInitialExit), 'No initial deployment for ' + chessId);
    return unit;
  });
  const enemy = scenario.leader ?? enemyRec({ key:'matrix_target', hp:2e7, def:scenario.def, res:scenario.res, speed:0, atk:450, range:2,
    immunities:scenario.immunities });
  const points = roleValue ? [[10,7],[9,7],[11,7],[12,7]] : [[9,7],[10,7],[11,7],[12,7]];
  for (const pos of points.slice(0, scenario.targets)) {
    const target = bossBattle ? [pos[0] + GEO.BOSS_RECT.r1 - GEO.FIELD.r1, pos[1]] : pos;
    assert.ok(h.b.spawnEnemy(enemy.key, { pos:target, def:enemy, ...(scenario.boss ? { tag:'boss' } : {}) }));
  }
  // Laterano and other operators may need a live injured ally to demonstrate a healing skill.
  if (definitions.length === 1 && h.unit(1)?.profile?.heal) h.unit(1).hp *= 0.65;
  fixture?.(h, deployed);
  if (readSkill) readSkill.activate(deployed[0]);
  h.run(seconds);
  const summary = read();
  assert.equal(summary.nestedExtra, 0, 'Nested route damage in ' + (route ?? 'control'));
  return { ...summary, ...(bossBattle ? { leaderLoss } : {}),
    ...(bondId ? { observedLayers:h.b.getPlayer('p1')?.bonds[bondId]?.layers ?? null } : {}),
    gearId:Array.isArray(gear) ? gear : gear ? gearFor(bundle) : null, result:h.result().reason,
    operators:deployed.map(unit => {
      const panel = Object.fromEntries(['maxHp','atk','def','res','bat'].map(key => [key, unit.base[key]]));
      assert.ok(Object.values(panel).every(Number.isFinite));
      return { chessId:unit.defId, charId:unit.def.charId, golden:unit.def.golden, panel, interval:unit.s.interval,
        skill:unit.skill?.id ?? null, skillUses:unit.skill?.activations ?? 0,
        module:unit.def.loadout?.moduleId ?? unit.def.raw?.module?.id ?? null,
        profession:unit.def.profession, trait:unit.def.trait, talents:unit.def.talents?.map(row => row.index) ?? [],
        kit:unit.kit ? Object.keys(unit.kit) : [],
        attacks:unit.stats.attacks, damage:unit.stats.dmg, healed:unit.stats.heal };
    }), researched:h.b.weishuResearchStats?.p1?.[route] ?? null,
    ...(readSkill ? { independent:readSkill.finish(deployed[0]) } : {}) };
}

function observeSkill(battle) {
  const starts = [], ends = [], buffs = new Set(), tokenIds = new Set(), status = new Set(), targets = new Set();
  let castDamage = 0, castHealing = 0, result = null;
  const primary = unit => unit?.uid === 1 && unit.kind === 'op' && unit.side === 'ally';
  battle.on('skillStart', ({ unit, skill, reason }) => {
    if (primary(unit)) starts.push({ seconds:battle.time, skill:skill.id, reason, expectedDuration:skill.duration });
  });
  battle.on('skillEnd', ({ unit, reason }) => { if (primary(unit)) ends.push({ seconds:battle.time, reason }); });
  battle.on('deploy', ({ unit }) => { if (primary(unit.ownerUnit)) tokenIds.add(unit.defId); });
  battle.on('statusApplied', ({ source, target, status:key }) => {
    if ((primary(source) || primary(source?.ownerUnit)) && target.side === 'enemy') status.add(key);
  });
  battle.on('hpChanged', ({ credit, source, target, hpRemoved, amount, dmg, kind }) => {
    const actor = credit ?? source;
    const owner = actor?.ownerUnit ?? actor;
    if (!primary(owner)) return;
    if (kind === 'heal' && owner.skill?.active) castHealing += amount;
    if (target.side !== 'enemy' || !(hpRemoved > 0) || !(dmg?.isSkill || owner.skill?.active)) return;
    targets.add(target.id);
    castDamage += hpRemoved;
  });
  const addBuff = battle.addBuff;
  battle.addBuff = function (unit, spec) {
    const applied = addBuff.call(this, unit, spec);
    if (applied && (primary(unit) || primary(spec.source)) &&
        (/^(skill|talent|module|mod|trait|custom):/.test(spec.key ?? '') || spec.shield > 0 || spec.shieldHits > 0)) {
      buffs.add(spec.key);
    }
    return applied;
  };
  return {
    activate(unit) {
      if (!unit.skill.noSkill && unit.skill.kind !== 'passive' && !unit.skill.active) {
        result = unit.skill.activate('matrix-probe', { free:true });
      }
    },
    finish(unit) {
      return { starts, ends, buffKeys:[...buffs].sort(), tokenIds:[...tokenIds].sort(), status:[...status].sort(),
        skillTargets:targets.size, observedSkillHpLoss:castDamage, observedSkillHealing:castHealing,
        controlledActivation:result, passiveActive:unit.skill.kind === 'passive' && unit.skill.active,
        runtimeKind:unit.skill.kind, hasCompiledKit:!unit.skill.noSkill };
    },
  };
}

function runFocusedRoutes() {
  const variants = {
    legacy_rule_022:{ counter:'devours', setup(members) {
      return members.map((unit, i) => i === 4 ? { ...unit, row:10,col:5 } : unit);
    } },
    legacy_rule_023:{ counter:'growthCredits', setup:members=>members, fixture:finishCountedEnemy },
    legacy_rule_027:{ counter:'guardTriggers', setup:members=>members, fixture(h, deployed) {
      const blocker = deployed.find(unit => unit.base.blockCnt > 0 && unit.ground);
      const attacker = deployed.find(unit => unit !== blocker && !unit.profile?.heal);
      assert.ok(blocker && attacker);
      const def = enemyRec({ key:'matrix_blocked', hp:2e7, def:0, res:0, speed:0, atk:650 });
      const target = h.b.spawnEnemy(def.key, { def, pos:[blocker.tileR,blocker.tileC] });
      h.step();
      assert.equal(target.blockedBy, blocker);
      h.b.every(0.5, () => {
        if (attacker.alive && target.alive) h.b.forceAttack(attacker, [target]);
      });
    } },
    legacy_rule_032:{ counter:'merit', setup:members=>members, fixture:finishCountedEnemy },
  };
  function finishCountedEnemy(h, deployed) {
    const actor = deployed.find(unit => !unit.profile?.heal);
    assert.ok(actor);
    const def = enemyRec({ key:'matrix_counted_prey', hp:1, def:0, res:0, speed:0 });
    const target = h.b.spawnEnemy(def.key, { def, pos:[actor.tileR,actor.tileC + 1] });
    h.step();
    if (target.alive) assert.ok(h.b.forceAttack(actor, [target]));
  }
  return Object.entries(variants).flatMap(([route, { counter, setup, fixture }]) => {
    const { bundle, bondId, members } = sourceForRoute(ssot.routes.routes.find(row => row.id === route));
    const definitions = setup(members);
    return layers.map(bondLayers => {
      const opts = { scenario:profiles[0], bondId, bondLayers, fixture, gear:true };
      const ordinary = runTrial(bundle, definitions, opts);
      const candidate = runTrial(bundle, definitions, { ...opts, route });
      assert.equal(candidate.errors + ordinary.errors, 0);
      return { route, layers:bondLayers, scope:'CONTROLLED_TRIGGER', counter,
        triggered:(candidate.researched?.[counter] ?? 0) > 0, ordinary, candidate };
    });
  });
}

function sourceForRoute(route) {
  if(roleValue){
    const bundle=bundles.get('default');
    const bondId=Object.keys(bundle.bonds).find(id=>bundle.bonds[id].name===route.covenant);
    assert.ok(bondId, route.covenant);
    return {bundle,bondId,members:roleBattleUnits(bundle,bondId,ssot.rules.kjerag.squad)};
  }
  for (const bundle of route.id === 'legacy_rule_021' ? [regulation] : [bundles.get('default'), regulation]) {
    const bondEntry = Object.entries(bundle.bonds).find(([, record]) => record.name === route.covenant);
    if (!bondEntry) continue;
    const [bondId] = bondEntry;
    const members = Object.values(bundle.chess).filter(row => row.visible && !row.isGolden &&
      !row.isDiy && row.bonds.includes(bondId) && bundle.chess[row.goldenId]);
    if (members.length >= 6) return { bundle, bondId, members:members.slice(0, 6).map(row => ({ chessId:row.goldenId })) };
  }
  throw Error('No six-operator Battle fixture for ' + route.id);
}

function runRoutes() {
  const rows = [];
  for (const route of ssot.routes.routes) {
    const { bundle, bondId, members } = sourceForRoute(route);
    for (const bondLayers of layers) for (const scenario of profiles) {
      const options = { scenario, bondId, bondLayers };
      const empty = runTrial(bundle, members, { ...options, withBond:false });
      const control = runTrial(bundle, members, options);
      const equipped = runTrial(bundle, members, { ...options, gear:true });
      const candidate = runTrial(bundle, members, { ...options, route:route.id });
      const candidateWithGear = runTrial(bundle, members, { ...options, route:route.id, gear:true });
      rows.push({ route:route.id, name:route.name, numericalStatus:route.numericStatus, cohort:members,
        edition:bundle.config?.version?.id ?? 'default', status:'RESEARCH', layers:bondLayers, scenario:scenario.id,
        baseCovenantDpsDelta:control.dps - empty.dps, gearDpsDelta:equipped.dps - control.dps,
        routeDpsDelta:candidate.dps - control.dps, routeWithGearDpsDelta:candidateWithGear.dps - equipped.dps,
        routeGearInteractionDps:candidateWithGear.dps - equipped.dps - candidate.dps + control.dps,
        empty, control, equipped, candidate, candidateWithGear });
    }
    console.log(route.id + ' ' + route.name + ' complete');
  }
  return rows;
}

function bundleFor(id) {
  if (!bundles.has(id)) bundles.set(id, loadData(path.join(root,'Stronghold-Protocol/data/versions',id), { expected:[] }));
  return bundles.get(id);
}

function runCards() {
  const evidence = JSON.parse(fs.readFileSync(path.join(root,'results/v59-card-paths-ZoDZVx/report.json'), 'utf8')).cards;
  assert.equal(evidence.length, 122);
  return evidence.map(row => {
    const proof = row.candidateRuntime ?? row;
    const bundle = bundleFor(proof.edition);
    const cases = [];
    for (const [form, profile] of [['normal',proof.ordinaryBattle], ['elite',proof.eliteBattle]]) {
      const base = bundle.chess[profile.chessId];
      const isDiy = proof.status === 'NATIVE_DIY_ACQUISITION_PATH';
      const def = { chessId:profile.chessId };
      if (isDiy) def.diy = { charId:profile.charId, skillIndex:0 };
      else {
        const skill = base.skills?.find(row => row.skillId === profile.skill);
        if (skill) def.skillIndex = skill.index;
        if (profile.module && profile.module !== 'none') def.moduleId = profile.module;
      }
      const locked = ssot.cards.cards.find(card => card.id === row.id);
      const major = locked.membership.major?.[0];
      const route = ssot.routes.routes.find(value => value.covenant === major && value.id !== 'legacy_rule_021');
      const bondId = Object.entries(bundle.bonds).find(([, record]) => record.name === major)?.[0];
      const baseline = runTrial(bundle, [def], { scenario:profiles[0] });
      const controlOptions = { scenario:profiles[1], ...(bondId ? { bondId, bondLayers:300 } : {}) };
      const opposed = runTrial(bundle, [def], controlOptions);
      const interaction = runTrial(bundle, [def], { ...controlOptions, gear:true, ...(bondId ? { route:route?.id } : {}) });
      assert.equal(baseline.operators[0].charId, profile.charId, row.name);
      assert.equal(interaction.operators[0].charId, profile.charId, row.name);
      assert.equal(baseline.operators[0].golden, form === 'elite', row.name);
      cases.push({ form, baseline, opposed, interaction, testedRoute:bondId ? route?.id ?? null : null });
    }
    return { id:row.id, name:row.name, edition:proof.edition, source:proof.status,
      lockedTier:row.lockedTier, approvedNormal:row.approvedNormal, approvedElite:row.approvedElite, cases };
  });
}

function branchInputs(bundle, proof, profile, form) {
  const card = bundle.chess[profile.chessId];
  if (proof.status === 'NATIVE_DIY_ACQUISITION_PATH') {
    const variants = [0, 1, 2].flatMap(skillIndex => {
      const diy = { charId:profile.charId, skillIndex };
      const record = diyRecord(profile.chessId, diy, { data:bundle, elite:form === 'elite' });
      return record?.skill ? [{ def:{ chessId:profile.chessId, diy }, skill:record.skill.skillId, module:null }] : [];
    });
    if (form === 'elite' && variants.length) {
      const primary = variants.find(row => row.skill === profile.skill) ?? variants[0];
      const record = diyRecord(profile.chessId, primary.def.diy, { data:bundle, elite:true });
      for (const module of (record.modules ?? []).filter(isDiyModule)) {
        const diy = { ...primary.def.diy, uniEquipId:module.uniEquipId };
        if (diyRecord(profile.chessId, diy, { data:bundle, elite:true })) {
          variants.push({ def:{ chessId:profile.chessId, diy }, skill:primary.skill, module:module.uniEquipId });
        }
      }
    }
    return variants;
  }
  const skills = card.skills?.length ? card.skills : card.skill ? [card.skill] : [];
  const variants = skills.map(skill => ({ def:{ chessId:profile.chessId, skillIndex:skill.index,
    ...(form === 'elite' ? { moduleId:'none' } : {}) }, skill:skill.skillId, module:null }));
  if (form === 'elite') {
    const skill = skills.find(row => row.skillId === profile.skill) ?? skills[0];
    for (const module of card.modules ?? []) {
      variants.push({ def:{ chessId:profile.chessId, skillIndex:skill?.index, moduleId:module.uniEquipId },
        skill:skill?.skillId ?? null, module:module.uniEquipId });
    }
  }
  return variants.length ? variants : [{ def:{ chessId:profile.chessId }, skill:null, module:null }];
}

function runSkillBranches() {
  const evidence = JSON.parse(fs.readFileSync(path.join(root,'results/v59-card-paths-ZoDZVx/report.json'), 'utf8')).cards;
  assert.equal(evidence.length, 122);
  return evidence.map(row => {
    const proof = row.candidateRuntime ?? row;
    const bundle = bundleFor(proof.edition);
    const branches = [['normal',proof.ordinaryBattle], ['elite',proof.eliteBattle]].flatMap(([form, profile]) =>
      branchInputs(bundle, proof, profile, form).map(({ def, skill, module }) => {
        const result = runTrial(bundle, [def], { scenario:profiles[1], inspectSkill:true, seconds:75 });
        const runtime = result.operators[0];
        assert.equal(runtime.charId, profile.charId, row.name);
        assert.equal(runtime.golden, form === 'elite', row.name);
        const verified = runtime.skill === skill && (!module || runtime.module === module);
        return { form, skill, module, loadedExactly:verified, runtime, ...result.independent,
          errors:result.errors, combat:result.counts };
      }));
    return { id:row.id, name:row.name, edition:proof.edition, branches };
  });
}

function runTalentStudy() {
  const proofRows = JSON.parse(fs.readFileSync(path.join(root,'results/v59-card-paths-ZoDZVx/report.json'), 'utf8')).cards;
  const neutralId = 'v59_talent_probe_ally';
  const previous = followup ? JSON.parse(fs.readFileSync(followup.slice('--talent-followup='.length), 'utf8')) : null;
  const baselineFiles = [
    'results/v59-combat-matrix-13SyDv/talent-study.json','results/v59-combat-matrix-eEIAbc/talent-study.json',
    'results/v59-combat-matrix-QmXW7Q/talent-study.json',
  ];
  const previousRows = talentCompletion ? baselineFiles.flatMap(file => JSON.parse(fs.readFileSync(path.join(root,file),'utf8')).rows) : [];
  const priorTalents = previousRows.flatMap(card => card.forms.flatMap(form => form.talents));
  const oldVerified = new Set(priorTalents.filter(row => row.status === 'EFFECT_OBSERVED').map(row => row.id));
  if (talentSprint) {
    const prior = JSON.parse(fs.readFileSync(path.join(root,'reports/v59-acceptance/talent-coverage.json'),'utf8'));
    for (const row of prior.rows) if (row.status === 'OBSERVED') oldVerified.add(row.id);
  }
  if (talentRemaining) {
    const prior = JSON.parse(fs.readFileSync(path.join(root,'reports/v59-sprint/decisions.json'),'utf8'));
    for (const row of prior.talents) if (row.observed) oldVerified.add(row.id);
  }
  if (talentExtended) {
    const files = process.argv.filter(arg => arg.startsWith('--talent-prior=')).map(arg => arg.slice('--talent-prior='.length));
    assert.ok(files.length,'--talent-extended requires --talent-prior=<talent-study.json>');
    for (const file of files) {
      const last = JSON.parse(fs.readFileSync(file,'utf8'));
      for (const { forms } of last.rows) for (const { talents } of forms) {
        for (const row of talents) if (row.status === 'EFFECT_OBSERVED') oldVerified.add(row.id);
      }
    }
  }
  const targeted = talentCompletion ? new Set(priorTalents.map(row => row.id).filter(id => !oldVerified.has(id))) :
    previous ? new Set(previous.rows.flatMap(card => card.forms.flatMap(form =>
    form.talents.filter(row => row.status === 'TRIGGER_NOT_ISOLATED').map(row => row.id)))) : null;
  const pilot = talentCompletion ? new Map(JSON.parse(fs.readFileSync(path.join(root,
    'reports/v59-integration/pending-approval.json'),'utf8')).packages.firstBoss.seats.flatMap(seat =>
    seat.operators.map(unit => [unit.name,{ ...unit, bondId:seat.bondId }]))) : new Map();
  const pilotBundle = talentCompletion ? withHistoricalOperatorResearch(withResearchAurora(getData(),
    loadData(versionDataDir('act1autochess'),{ expected:['chess','garrisons'] }))) : null;
  const neutral = chessRec({ id:neutralId, skill:null, stats:{ maxHp:30000, atk:0, def:0, bat:1000, blockCnt:2 } });
  const signature = row => ({
    types:row.perType, damage:row.damage, routeDamage:row.taggedRouteDamage, gauge:row.elementalGauge,
    healing:row.operators[0].healed, takenShieldKeys:row.independent.buffKeys,
    ownedSummons:row.independent.tokenIds, activeSkillStarts:row.independent.starts.map(event => event.seconds),
    inflictedStatus:row.independent.status, skillTargetCount:row.independent.skillTargets,
    attackCount:row.operators[0].attacks, interval:row.operators[0].interval,
  });
  function exercise(h, [actor, ally]) {
    actor.hp *= 0.71;
    ally.hp *= 0.47;
    const candidate = h.b.enemies[1];
    if (candidate) candidate.hp *= 0.39;
    h.b.after(3, () => {
      const target = h.b.enemies[0];
      if (target?.alive) h.b.applyStatus(target, 'stun', { source:ally, duration:2 });
    });
    h.b.after(12, () => {
      const target = h.b.enemies[1];
      if (target?.alive) h.b.applyStatus(target, 'cold', { source:ally, duration:4 });
    });
    if (targeted) {
      const fly = enemyRec({ key:'v59_probe_air', hp:20000, speed:0, motion:'FLY', atk:900, range:3 });
      h.b.spawnEnemy(fly.key, { def:fly, pos:[10,8] });
      h.b.after(2, () => {
        const enemy = h.b.enemies.find(target => target.alive && !target.isFlying);
        if (enemy && actor.alive) h.b.dealDamage({ source:enemy, target:actor,
          amount:actor.s.maxHp * 0.32, type:'arts', isAttack:true, canDodge:false });
      });
      h.b.after(5, () => {
        const enemy = h.b.enemies.find(target => target.alive && !target.isFlying);
        if (!enemy || !actor.alive) return;
        h.b.dealDamage({ source:actor, target:enemy, amount:enemy.hp + 1, type:'true', canDodge:false });
      });
      h.b.after(11, () => {
        const enemy = h.b.enemies.find(target => target.alive && !target.isFlying);
        if (enemy && ally.alive) h.b.dealDamage({ source:enemy, target:ally,
          amount:ally.s.maxHp * 2, type:'true', isAttack:true, canDodge:false });
      });
    }
    if (talentExtended) {
      h.b.applyStatus(actor,'cold',{ source:h.b.enemies[0],duration:4 });
      for (const time of [6,16,22]) h.b.after(time,() => {
        if (actor.alive && !actor.skill?.active && actor.skill?.kind !== 'passive') {
          actor.skill?.activate('matrix-probe-cycle',{ free:true });
        }
      });
      h.b.after(15,() => {
        const target = h.b.enemies.find(enemy => enemy.alive && !enemy.isFlying);
        if (target && actor.alive) h.b.applyStatus(target,'fragile',{ source:ally,duration:4 });
      });
      h.b.after(24,() => {
        const target = h.b.enemies.find(enemy => enemy.alive);
        if (target && actor.alive) h.b.dealDamage({ source:target,target:actor,
          amount:actor.s.maxHp * 0.9,type:'phys',isAttack:true,canDodge:false });
      });
    }
    if (talentSensitivity) {
      h.b.after(4,() => {
        if (!actor.alive) return;
        actor.hp = Math.min(actor.hp,actor.s.maxHp * 0.44);
        const def = enemyRec({ key:'probe_adjacent_defeat',hp:1,speed:0 });
        const target = h.b.spawnEnemy(def.key,{ def,pos:[actor.tileR,actor.tileC + 1] });
        if (target?.alive) h.b.dealDamage({ source:ally,target,amount:1,type:'true',canDodge:false });
      });
    }
    if (talentSprint) {
      h.b.after(3.5,() => {
        const target = h.b.enemies.find(enemy => enemy.alive);
        if (!actor.alive || !target) return;
        actor.hp = Math.min(actor.hp,0.4 * actor.s.maxHp);
        h.b.heal(ally,actor,100);
        h.b.applyStatus(target,'sleep',{ source:ally,duration:2 });
        h.b.dealElementDamage({ source:target,target:actor,element:'apoptosis',amount:80 });
      });
      h.b.after(9,() => {
        const target = h.b.enemies.find(enemy => enemy.alive);
        if (!target || !actor.alive) return;
        h.b.addBuff(actor,{ key:'probe:dodge',duration:0.2,mods:{ dodgePhys:1 } });
        h.b.dealDamage({ source:target,target:actor,amount:100,type:'phys',isAttack:true,canDodge:true });
      });
    }
    if (talentRemaining) {
      const heavy = enemyRec({ key:'probe_armor',hp:100000,def:900,mass:5,atk:0,speed:0 });
      const armor = h.b.spawnEnemy(heavy.key,{ def:heavy,pos:[actor.tileR,actor.tileC + 1] });
      h.b.after(2,() => {
        if (actor.alive && !actor.skill?.active) actor.skill?.activate('native-branch-probe',{ free:true });
        if (armor?.alive) h.b.applyStatus(armor,'sluggish',{ source:ally,duration:5 });
      });
      h.b.after(10,() => {
        if (actor.alive && armor?.alive) h.b.dealElementDamage({ source:actor,target:armor,element:'burn',amount:1500 });
      });
    }
  }
  function nativeTrace(h, actor) {
    const ticks = [], buffs = new Set(), facts = new Set();
    const mine = unit => unit === actor || unit?.ownerUnit === actor;
    const limit = (name, value) => facts.add(JSON.stringify([name,value]));
    h.b.on('hpChanged', ctx => {
      if (mine(ctx.target) || mine(ctx.source) || mine(ctx.credit)) {
        limit('health',[ctx.kind,ctx.target.uid ?? ctx.target.defId,ctx.hpRemoved,ctx.amount,ctx.dmg?.type]);
      }
    });
    h.b.on('deploy', ({ unit }) => { if (mine(unit) && unit !== actor) limit('summon',[unit.defId,unit.s.atk,unit.s.maxHp]); });
    h.b.on('statusApplied', ctx => {
      if (mine(ctx.source) || mine(ctx.target)) limit('status',[ctx.status,ctx.target.defId,ctx.duration]);
    });
    const addBuff = h.b.addBuff;
    h.b.addBuff = function (unit,spec) {
      const applied = addBuff.call(this,unit,spec);
      if (applied && (mine(unit) || mine(spec.source))) {
        buffs.add(JSON.stringify([unit.defId,spec.key,spec.mods,spec.shield,spec.shieldHits,spec.flags]));
      }
      return applied;
    };
    const sample = () => ticks.push([actor.s.atk,actor.s.def,actor.s.res,actor.s.maxHp,actor.s.interval,
      actor.s.blockCnt,actor.s.moveSpeed,actor.hp,actor.skill?.sp,actor.skill?.ammoLeft,
      actor.target?.defId ?? null,
      ...(talentSensitivity ? [actor.base.cost,actor.base.respawnTime,actor.s.tauntLevel,
        actor.s.hpRecoveryPerSec,actor.s.spRecoveryPerSec] : [])]);
    sample();
    for (const time of [1,3,7,12,19,28,34]) h.b.after(time,sample);
    return () => ({ ticks, buffs:[...buffs].sort(), facts:[...facts].sort() });
  }
  const priority = [...proofRows].sort((a,b) => Number(pilot.has(b.name)) - Number(pilot.has(a.name)));
  const rows = priority.map(card => {
    const proof = card.candidateRuntime ?? card;
    const bundle = bundleFor(proof.edition);
    const isDiy = proof.status === 'NATIVE_DIY_ACQUISITION_PATH';
    if (diyTalents && !isDiy) return { id:card.id, name:card.name, edition:proof.edition, forms:[] };
    const forms = [['normal',proof.ordinaryBattle], ['elite',proof.eliteBattle]].map(([form, profile]) => {
      const input = { chessId:profile.chessId, row:10, col:6 };
      if (isDiy) input.diy = { charId:profile.charId, skillIndex:0 };
      const pilotUnit = pilot.get(card.name);
      const selected = pilotUnit && pilotBundle.chess[pilotUnit.chessId];
      const usePilot = selected?.charId === profile.charId && !isDiy;
      const source = usePilot ? pilotBundle : bundle;
      const selectedId = usePilot ? (form === 'elite' ? selected.chessId : selected.baseId) : profile.chessId;
      input.chessId = selectedId;
      const raw = isDiy ? diyRecord(profile.chessId, input.diy, { data:bundle, elite:form === 'elite' }) : source.chess[selectedId];
      if (usePilot) {
        input.skillIndex = raw.skills.find(skill => skill.skillId === pilotUnit.skillId)?.index;
        if (form === 'elite') input.moduleId = pilotUnit.moduleId;
      }
      const talents = raw.talents ?? [];
      const slots = talents.flatMap((talent, slot) => talent.name && !talent.hidden
        ? [{ slot, id:`${card.id}.${form}.talent.${talent.index ?? slot}`, name:talent.name }] : [])
        .filter(row => !targeted || targeted.has(row.id));
      if (!slots.length || isDiy && !diyTalents && !talentCompletion) {
        return { form, profile, talents:slots.map(talent => ({ ...talent, status:'NEEDS_ISOLATED_DIY_FIXTURE' })) };
      }
      const probeAlly = talentSprint ? { ...neutral, profession:raw.profession,bonds:raw.bonds } : neutral;
      const staged = { ...source, chess:{ ...source.chess, [neutralId]:probeAlly } };
      const definitions = [input, { chessId:neutralId, row:11, col:6 }];
      let readTrace;
      const options = { scenario:{ ...profiles[1], def:talentExtended ? 1200 : 80, res:talentExtended ? 70 : 20 },
        inspectSkill:true, seconds:35,
        ...(talentExtended ? { beforeFirstTick(h, actor) { readTrace = nativeTrace(h,actor); } } : {}),
        ...(usePilot ? { bondId:pilotUnit.bondId,bondLayers:300 } : {}),
        fixture(h, deployed) {
          if (talentCompletion && !talentExtended) readTrace = nativeTrace(h,deployed[0]);
          exercise(h,deployed);
        } };
      const baseline = runTrial(staged, definitions, options);
      assert.equal(baseline.operators[0].charId, profile.charId, card.name);
      assert.equal(baseline.errors, 0, card.name);
      const observed = { ...signature(baseline), ...(talentCompletion ? readTrace() : {}) };
      return { form, chessId:selectedId, pilotLoadout:Boolean(usePilot), observed, talents:slots.map(talent => {
        // Keep the slot so positional talent readers still see the same neighbouring records.
        const zeroable = /(?:^|@|\.)(?:hp_ratio|atk_scale|damage_resistance|sp_recovery_per_sec|cold|attack_speed|atk|respawn_time|taunt_level|sp|heal_scale_[12]|cost|prob)$/;
        const blank = row => talentSensitivity || talentRemaining ? { ...row, bb:Object.fromEntries(Object.entries(row.bb ?? {})
          .map(([key,value]) => [key,typeof value === 'number' && zeroable.test(key) ? 0 : value])) } :
          { ...row, bb:{}, bbStr:{}, tokenKey:null, rangeGrid:null };
        let changed;
        if (isDiy) {
          const units = staged.backups.units;
          const identity = units[profile.charId];
          const key = statusKey(staged.chess[profile.chessId].status);
          const original = identity.forms[key];
          const index = talents[talent.slot].index;
          const masked = original.talents.map(row => row.index === index ? blank(row) : row);
          const forms = { ...identity.forms, [key]:{ ...original, talents:masked } };
          changed = { ...staged, backups:{ ...staged.backups, units:{ ...units, [profile.charId]:{ ...identity, forms } } } };
        } else {
          const masked = talents.map((row, index) => index === talent.slot ? blank(row) : row);
          changed = { ...staged, chess:{ ...staged.chess, [selectedId]:{ ...raw, talents:masked } } };
        }
        const ablated = runTrial(changed, definitions, options);
        const control = { ...signature(ablated), ...(talentCompletion ? readTrace() : {}) };
        const effects = Object.keys(observed).filter(key => !isDeepStrictEqual(observed[key], control[key]));
        const record = talents[talent.slot];
        const inputs = Object.keys(record.bb ?? {}).concat(Object.keys(record.bbStr ?? {}));
        return { ...talent, status:ablated.errors ? 'ABLATION_NOT_ISOLATED'
          : effects.length ? 'EFFECT_OBSERVED' : 'TRIGGER_NOT_ISOLATED', effects, control, errors:ablated.errors,
          ...(talentCompletion ? { inputs, probe:talentSensitivity || talentRemaining ? 'NATIVE_NUMERIC_SENSITIVITY' : 'ISOLATED_PAYLOAD_MASK',
            ...(talentSprint ? { conditions:['LOW_HP_HEAL','ELEMENT_APOPTOSIS','SLEEPING_TARGET','NATIVE_DODGE','SAME_BOND_ALLY'] } : {}),
            triggerAssessment:effects.length ? 'OBSERVED_WITH_NATIVE_TRACE' :
            inputs.length || record.tokenKey || record.rangeGrid ? 'CONDITION_OR_OBSERVER_UNRESOLVED' : 'NO_ABLATABLE_RUNTIME_PAYLOAD' } : {}) };
      }) };
    });
    return { id:card.id, name:card.name, edition:proof.edition, forms };
  });
  if (talentCompletion) {
    const covered = new Set(rows.flatMap(card => card.forms.flatMap(form => form.talents.map(talent => talent.id))));
    const unrepresented = [...targeted].filter(id => !covered.has(id));
    return { targeted:targeted.size, unrepresented, rows };
  }
  return rows;
}

function runRouteAcceptance(conditioned = false) {
  const raw = bundles.get('default');
  const profile = abyssBossProfile(raw,'boss_5',14);
  const leader = { ...raw.enemies[profile.leaderKey], stats:{ ...profile.leaderBase, maxHp:profile.poolHp } };
  const conditions = {
    legacy_rule_022:{ counter:'devours', description:'吞噬者前方一格部署合法目标',
      layout:members => roleValue ? members : members.map((unit,index) =>
        index===4 ? { ...unit,row:10,col:5 } : unit) },
    legacy_rule_025:{ counter:'damageHits', description:'处于寒冷的领袖受到足够的实际生命流失',
      fixture(h,[actor]) {
        const target = h.b.enemies.find(unit => unit.isBoss);
        h.b.applyStatus(target,'cold',{ source:actor,duration:4 });
        h.b.dealHPLose({ source:actor,target,amount:profile.poolHp * 0.008,type:'true' });
      } },
    legacy_rule_032:{ counter:'merit', description:'击杀计入场次的敌方随从',
      fixture(h,[actor]) {
        const def = enemyRec({ key:'route_counted_escort',hp:100,def:0,speed:0 });
        const target = h.b.spawnEnemy(def.key,{ def,pos:[actor.tileR,actor.tileC + 1] });
        h.b.dealDamage({ source:actor,target,amount:100,type:'true',canDodge:false });
      } },
  };
  return ssot.routes.routes.filter(route => !conditioned || Object.hasOwn(conditions,route.id)).map(route => {
    const { bundle,bondId,members } = sourceForRoute(route);
    const condition = conditioned ? conditions[route.id] : null;
    const cohort = condition?.layout ? condition.layout(members) : members;
    const gear = roleValue ? null : ['chess_item_1_01_e_b','chess_item_1_02_e_b'];
    const options = { scenario:{ ...profiles[3], leader }, bondId,bondLayers:300,gear,seconds:60,bossBattle:true,
      flags:{ weishuEternalLeaderCurve:pulseProfiles.lower }, allowInitialExit:route.id === 'legacy_rule_022' && (!!condition||roleValue),
      fixture:condition?.fixture };
    const control = runTrial(bundle,cohort,options);
    const candidate = runTrial(bundle,cohort,{ ...options,route:route.id });
    assert.equal(control.errors + candidate.errors,0,route.id);
    if (condition) assert.ok(candidate.researched?.[condition.counter] > 0,route.id + ' did not meet its trigger condition');
    return { route:route.id, name:route.name, bondId, layers:300, seconds:60, profile, cohort, gear,
      ...(condition ? { condition:condition.description, counter:condition.counter,triggerCount:candidate.researched[condition.counter] } : {}),
      lockedMechanism:route.mechanism, numericStatus:route.numericStatus, formalAccepted:false,
      profileType:'RESEARCH_ONE_SEAT_MATCHED_BATTLE', researchParameters:route.id === 'legacy_rule_016' ? pulseProfiles.lower :
        { ...researchRouteCoefficients[route.id],...researchRouteSettings[route.id] },
      actualLeaderDamage:candidate.leaderLoss, damageDifference:candidate.leaderLoss-control.leaderLoss, control,candidate };
  });
}

function runLongRoutes({ checkpoints = layers, duration = 120, endurance = false } = {}) {
  const rows = [];
  for (const route of ssot.routes.routes) {
    const { bundle, bondId, members } = sourceForRoute(route);
    const equipment = ['chess_item_1_01_e_b', 'chess_item_1_02_e_b'];
    for (const id of equipment) {
      const item = bundle.items[id];
      assert.ok(item?.itemType === 'EQUIP' && item.isGolden && !item.shopExcluded && !item.requiresBondId,
        'Native two-slot equipment fixture: ' + route.id + ' ' + id);
    }
    for (const bondLayers of checkpoints) for (const scenario of profiles) {
      const options = { scenario, bondId, bondLayers, seconds:duration, gear:equipment,bossBattle:scenario.boss,
        allowInitialExit:roleValue&&bondId==='egirShip',
        ...(endurance ? { flags:{ layerGainsEnabled:false,weishuEternalLeaderCurve:pulseProfiles.lower } } : {}) };
      const control = runTrial(bundle, members, options);
      let trace;
      const candidate = runTrial(bundle, members, { ...options, route:route.id,
        ...(scenario.boss ? { fixture:h => { trace = observeLeaderHits(h.b); } } : {}) });
      assert.equal(control.errors + candidate.errors, 0, route.id);
      if (endurance && bondLayers < 200) {
        assert.equal(candidate.taggedRouteDamage,0,route.id + ' added route damage before activation');
        if (route.id !== 'legacy_rule_014') {
          assert.deepEqual(candidate.perType,control.perType,route.id + ' altered damage before activation');
        } else {
          // Locked rule 014 suppresses Yanyou permanently once selected, even while combat bonuses are paused.
          assert.equal(candidate.researched?.burnAttempts ?? 0,0);
        }
      }
      rows.push({ route:route.id, name:route.name, layers:bondLayers, scenario:scenario.id, equipment,
        ...(endurance && bondLayers < 200 && route.id === 'legacy_rule_014'
          ? { persistentSelectionEffect:'YANYOU_SUPPRESSED_BY_LOCKED_RULE_014' } : {}),
        routeDpsDelta:candidate.dps - control.dps, limits:trace?.limits ?? [], control, candidate });
    }
    console.log(route.id + ' ' + route.name + ' long study complete');
  }
  return rows;
}

function runEternalProbe() {
  const route = 'legacy_rule_016';
  const { bundle, bondId, members } = sourceForRoute(ssot.routes.routes.find(row => row.id === route));
  const curves = Object.entries(pulseProfiles).map(([id,config]) => ({ id, ...config }));
  return [300,1200,1600].flatMap(bondLayers => curves.map(curve => {
    const pulse = curve.cap ? Math.min(curve.cap, curve.base + (bondLayers - 200) * curve.perLayer) : null;
    let trace;
    const result = runTrial(bundle, members, { route, bondId, bondLayers, seconds:120,
      scenario:{ ...profiles[3], immunities:{ frozen:true, stun:true } },
      bossBattle:true, gear:['chess_item_1_01_e_b','chess_item_1_02_e_b'],
      fixture(h) {
        trace = observeLeaderHits(h.b, { profile:curve.id, layers:bondLayers, collectPulses:true });
      } });
    assert.equal(result.errors, 0, curve.id);
    assert.ok(result.counts.virtualFreezeWithoutHardStun > 0, 'Immune leader must open a virtual window');
    assert.equal(result.counts.virtualFreezeOtherStun ?? 0, 0, 'Virtual freeze must preserve leader movement');
    assert.equal(trace.pulses.filter(row => row.cancellation).length, result.counts.bossHitCap ?? 0);
    return { route, curve, layers:bondLayers, pulse, trace, result };
  }));
}

try {
  if (wantsRoutes) fs.writeFileSync(path.join(out,'route-matrix.json'), JSON.stringify({ pin, seconds:secs, rows:runRoutes() }) + '\n');
  if (wantsCards) fs.writeFileSync(path.join(out,'card-matrix.json'), JSON.stringify({ pin, seconds:secs, rows:runCards() }) + '\n');
  if (focusedOnly) fs.writeFileSync(path.join(out,'route-focused.json'), JSON.stringify({ pin, seconds:secs, rows:runFocusedRoutes() }) + '\n');
  if (skillBranches) fs.writeFileSync(path.join(out,'card-branches.json'), JSON.stringify({ pin, seconds:75, rows:runSkillBranches() }) + '\n');
  if (longRoutes) fs.writeFileSync(path.join(out,'route-long.json'), JSON.stringify({ pin, seconds:120, rows:runLongRoutes() }) + '\n');
  if (routeEndurance) fs.writeFileSync(path.join(out,'route-endurance.json'),JSON.stringify({
    pin, status:'RESEARCH_ONLY', seconds:60,
    rows:runLongRoutes({ checkpoints:[199,200,2001,2200,4000],duration:60,endurance:true }),
  }) + '\n');
  if (routeAcceptance) fs.writeFileSync(path.join(out,'route-acceptance.json'), JSON.stringify({ pin,
    ...(roleValue?{traitDigest:getData().config.weishuTraitV12.digest,scope:'CONTROLLED_NATIVE_ONE_SEAT'}:{}),
    seconds:60, rows:runRouteAcceptance() }) + '\n');
  if (routeConditions) fs.writeFileSync(path.join(out,'route-conditions.json'),JSON.stringify({ pin,seconds:60,rows:runRouteAcceptance(true) }) + '\n');
  if (eternalProbe) fs.writeFileSync(path.join(out,'eternal-probe.json'), JSON.stringify({ pin, seconds:120, rows:runEternalProbe() }) + '\n');
  if (talentStudy) {
    const result = runTalentStudy();
    fs.writeFileSync(path.join(out,'talent-study.json'), JSON.stringify({ pin, seconds:35,
      ...(talentCompletion ? result : { rows:result }) }) + '\n');
  }
} finally {
  setGameData(null);
  console.log(out);
}
