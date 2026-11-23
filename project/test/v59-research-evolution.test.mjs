import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeMatch, give, legalTileFor } from '../Stronghold-Protocol/test/match/harness.js';
import { makeBattle, chessRec, enemyRec } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { startColdWind } from '../Stronghold-Protocol/server/sim/content/devices.js';
import { buildBattleSpec } from '../Stronghold-Protocol/server/sim/spec.js';
import { loadData } from '../Stronghold-Protocol/server/data.js';
import { setGameData } from '../Stronghold-Protocol/server/sim/content/support/index.js';
import { V57EvolutionLedger } from '../src/v57-route-runtime.mjs';
import { loadSSOT } from '../src/ssot.mjs';
import { buildStrictRoster } from '../src/v56-economy-policy.mjs';
import { confirmedLoadout } from '../src/v59-confirmed-loadout.mjs';
import { observeLeaderHits, pulseProfiles } from '../src/v59-boss-pulse-study.mjs';

const eternal = 'legacy_rule_016';
const shatter = 'legacy_rule_017';
const bondId = 'kjeragShip';
const major = '谢拉格';
const selection = routeId => [{ routeId, bondId }];

test('native Match preserves one choice and pauses it after losing a sixth distinct member', () => {
  process.env.SP_WEISHU_V54 = '1';
  process.env.SP_WEISHU_V57 = '1';
  process.env.SP_WEISHU_V58 = '1';
  process.env.SP_WEISHU_V59_ROUTES = 'research';
  const h = makeMatch({ seed: 20261124, mode: 'coop', humans: 4, bots: 0, fake: false,
    instant: true, clientCombat: false, botRehearsal: 0, captureFrames: false });
  try {
    h.start();
    const { m } = h;
    const p = m.order[0];
    const ssot = loadSSOT();
    assert.ok(h.drive(() => m.phase === 'INFO_CHECK'));
    const loadout = confirmedLoadout(m.gd, Object.keys(m.gd.raw.chess), ssot.rules.kjerag);
    assert.ok(Object.keys(loadout).length >= 6);
    assert.equal(m.setLoadout(p.playerId, loadout).ok, true);
    h.toPrep(1, { maxSteps: 200000 });
    const majors = Object.fromEntries(ssot.covenants.major.map(m => [m.name, m]));
    const roster = buildStrictRoster(m.gd, m.pool, major, majors, ssot.rules);
    assert.ok(roster.chosen.length >= 6, 'requires six exact runtime identities for this preset');
    p.deployCapMin = 8;
    const place = id => {
      const tile = legalTileFor(m, p, id);
      assert.ok(tile);
      return give(m, p, id, 'board', tile);
    };
    const choose = routeId => m.handle(p.playerId, { t: 'g.weishu.route', routeId });
    p.layers[bondId] = 200;
    for (const { id } of roster.chosen.slice(0, 5)) place(id);
    place(roster.chosen[0].id);
    assert.equal(m._v57Routes.status(p.playerId, major).majorMembers, 5);
    assert.equal(choose(eternal).error, 'NEED_6_MAJOR_MEMBERS');
    const sixth = place(roster.chosen[5].id);
    p.layers[bondId] = 199;
    p.recompute();
    assert.equal(choose(eternal).error, 'NEED_200_MAJOR_LAYERS');
    p.layers[bondId] = 200;
    p.recompute();
    assert.equal(choose(eternal).ok, true);
    assert.equal(choose(shatter).error, 'PERMANENT_ROUTE_LOCKED');
    assert.equal(p.privateView().weishuEvolution.majors.find(row => row.major === major).chosen.candidateEffect, true);
    assert.equal(m._v57Routes.audit().registeredHandlers, 0);
    assert.deepEqual(buildBattleSpec({ players: [p.battleInput()] }).players[0].weishuResearchRoutes, selection(eternal));
    assert.equal(p.sell(sixth.uid)?.ok, true);
    assert.equal(p.battleInput().weishuResearchRoutes, undefined);
    assert.equal(m._v58Routes.view(p.playerId).find(row => row.major === major).effectsPaused, true);
    place(roster.chosen[5].id);
    assert.deepEqual(p.battleInput().weishuResearchRoutes, selection(eternal));
    assert.equal(p.battleInput().bonds[bondId].layers, 200);
    const identified = roster.chosen.find(card => loadout[card.id] && p.gd.goldenIdOf(card.id));
    assert.ok(identified);
    const goldenId = p.gd.goldenIdOf(identified.id);
    const { uid } = place(goldenId);
    const battleUnit = p.battleInput().units.find(unit => unit.uid === uid);
    assert.equal(battleUnit.skillIndex, loadout[identified.id].skill);
    assert.equal(battleUnit.moduleId, ssot.rules.kjerag.modules[identified.name]);
  } finally {
    delete process.env.SP_WEISHU_V59_ROUTES;
    h.m.dispose();
  }
});

function bossTrial(route, layers, { sharedBoss = null, foreignRoute = null, eternalCurve = null } = {}) {
  const units = [{ uid: 1, chessId: 'trial_op', row: 12, col: 3 }];
  const player = (playerId, routeId, side) => ({
    playerId, side, units, bonds: { [bondId]: { active: true, count: 6, layers } },
    ...(routeId ? { weishuResearchRoutes: selection(routeId) } : {}),
  });
  const h = makeBattle({
    kind: 'boss', content: 'none', sharedBoss,
    flags:eternalCurve ? { weishuEternalLeaderCurve:eternalCurve } : {},
    defs: {
      chess: { trial_op: chessRec({ id: 'trial_op', stats: { atk: 100 }, skill: null }) },
      enemies: { enemy_trial_boss: enemyRec({ key: 'enemy_trial_boss', rank: 'BOSS', hp: 10000000,
        speed: 0, res: 30, otherImmunities: ['frozen'] }) },
    },
    players: [player('p1', route, 'L'), player('p2', foreignRoute, 'R')],
    enemies: [{ key: 'enemy_trial_boss', pos: [3, 8], tag: 'boss' }],
  });
  h.step();
  const boss = h.enemy('enemy_trial_boss');
  const [actor, foreign] = h.b.allyUnits;
  assert.ok(boss?.isBoss && actor && foreign, JSON.stringify({
    boss: boss?.isBoss, allies: h.b.allyUnits.map(u => u.defId), enemies: h.b.enemies.map(u => u.defId),
    errors: h.b.errors,
  }));
  const extra = [];
  h.b.on('damageApplied', ({ dmg, hpRemoved }) => {
    if (dmg?.tags?.some(tag => tag.startsWith('custom:kjerag:'))) extra.push(hpRemoved);
  });
  return {
    ...h, boss, actor, foreign, extra,
    cold: (source = actor, duration = 4) => h.b.applyStatus(boss, 'cold', { source, duration }),
    hit: (source = actor, direct = true, tags = []) => h.b.dealDamage({
      source, target: boss, amount: 100, type: 'true', isSkill: direct, canDodge: false,
      tags,
    }),
  };
}

test('native Eternal profiles keep full cancellation on the original curve and settle one bounded hit on each alternative', () => {
  for (const layers of [1200,1600]) for (const [name,curve] of Object.entries(pulseProfiles)) {
    const trial = bossTrial(eternal,layers,{ eternalCurve:curve });
    const trace = observeLeaderHits(trial.b,{ collectPulses:true });
    trial.cold();
    trial.cold();
    trial.step(31);
    assert.equal(trace.pulses.length,1,name);
    assert.equal(trial.boss.s.flags.stun,false,name);
    assert.equal(trace.pulses[0].source,null,name);
    assert.equal(trace.pulses[0].type,'true',name);
    assert.equal(trace.limits.length,curve ? 0 : 1,name);
    assert.equal(trace.pulses[0].hpRemoved,curve ? curve.base + (layers - 200) * curve.perLayer : 0,name);
  }
});

test('Eternal high-layer research keeps one damage pulse per second and preserves the native limiter',() => {
  for (const layers of [1999,2000,2001,2200,2500,4000]) for (const [name,curve] of Object.entries(pulseProfiles)) {
    const trial = bossTrial(eternal,layers,{ eternalCurve:curve,foreignRoute:shatter });
    const trace = observeLeaderHits(trial.b,{ collectPulses:true });
    trial.cold(trial.actor,5);
    trial.cold(trial.actor,5);
    trial.step(29);
    assert.equal(trace.pulses.length,0,name);
    trial.step(63);
    assert.equal(trace.pulses.length,3,name);
    const expected = curve ? Math.min(curve.cap,curve.base + (layers - 200) * curve.perLayer) : 0;
    assert.ok(trace.pulses.every(pulse => pulse.hpRemoved === expected && pulse.source === null && pulse.type === 'true'));
    for (let index=1; index<trace.pulses.length; index++) {
      assert.ok(trace.pulses[index].time - trace.pulses[index - 1].time >= 1 - 1e-7);
    }
    assert.equal(trace.limits.length,curve ? 0 : 3,name);
    assert.equal(trial.boss.s.flags.stun,false,name);
    assert.equal(trial.b.errorCount,0);
    console.log(JSON.stringify({ status:'RESEARCH_ABOVE_2000',profile:name,layers,hit:expected,hitCaps:trace.limits.length }));
  }
});

test('Shatter leaves virtual freeze intact for indirect skill damage', () => {
  const h = bossTrial(shatter, 300);
  h.cold();
  h.cold();
  assert.ok(h.boss.findBuff('freeze')?.flags.virtualFreeze);
  for (const tag of ['dot', 'periodic', 'addition']) {
    h.hit(h.actor, true, [tag]);
    assert.ok(h.boss.findBuff('freeze')?.flags.virtualFreeze, tag);
    assert.deepEqual(h.extra, []);
  }
  h.hit();
  assert.equal(h.boss.findBuff('freeze'), null);
  assert.equal(h.extra.length, 1);
});

for (const layers of [200, 300, 1001]) {
  test(`native Eternal candidate at ${layers} layers`, () => {
    const h = bossTrial(eternal, layers, { foreignRoute: shatter });
    h.cold();
    assert.equal(h.boss.findBuff('freeze'), null);
    h.cold();
    assert.equal(h.boss.s.flags.freeze, true);
    assert.equal(h.boss.s.flags.stun, false);
    assert.equal(h.boss.s.res, 15);
    h.cold(h.foreign, 8);
    h.hit(h.foreign);
    assert.ok(h.boss.findBuff('freeze')?.flags.virtualFreeze);
    h.step(29);
    assert.deepEqual(h.extra, []);
    h.cold(h.actor, 6);
    h.step(2);
    const expected = 50000 + (layers - 200) * 250;
    assert.deepEqual(h.extra, [expected]);
    h.step(30);
    assert.deepEqual(h.extra, [expected, expected]);
    assert.equal(h.b.errorCount, 0);
    console.log(JSON.stringify({ status: 'RESEARCH', route: eternal, layers, damagePerPulse: h.extra[0] }));
  });

  test(`native Shatter candidate at ${layers} layers`, () => {
    const h = bossTrial(shatter, layers);
    h.cold();
    h.hit();
    assert.deepEqual(h.extra, []);
    h.cold();
    h.hit(h.foreign);
    h.hit(h.actor, false);
    assert.ok(h.boss.findBuff('freeze')?.flags.virtualFreeze);
    h.hit();
    assert.ok(!h.boss.findBuff('freeze'));
    h.hit();
    assert.deepEqual(h.extra, [Math.round(h.actor.s.atk * (38 + (layers - 200) * 0.27))]);
    assert.equal(h.b.errorCount, 0);
    console.log(JSON.stringify({ status: 'RESEARCH', route: shatter, layers, damagePerShatter: h.extra[0] }));
  });
}

test('native wind can open the same virtual window and normal play receives no candidate damage', () => {
  const h = bossTrial(shatter, 300);
  const wind = startColdWind(h.b, { playerId: 'p1', interval: 1, first: 0.1, duration: 5 });
  h.run(0.2);
  assert.equal(wind.gusts, 1);
  assert.ok(h.boss.findBuff('cold'));
  h.cold();
  assert.ok(h.boss.findBuff('freeze')?.flags.virtualFreeze);
  h.b.applyStatus(h.boss, 'stun', { duration: 1 });
  assert.equal(h.boss.s.flags.stun, true);
  const normal = bossTrial(null, 300);
  normal.cold();
  normal.cold();
  normal.hit();
  assert.ok(!normal.boss.findBuff('freeze')?.flags.virtualFreeze);
  assert.deepEqual(normal.extra, []);
});

test('native boss hit guard still blocks a 300000 Eternal pulse', () => {
  const h = bossTrial(eternal, 1200);
  h.cold();
  h.cold();
  h.step(45);
  assert.deepEqual(h.extra, []);
  assert.equal(h.b.errorCount, 0);
});

test('native Devour research grows actual inherited ATK and preserves block and per-Battle state', () => {
  const hunter = 'chess_char_2_07_a';
  function inherited(layers, enabled, fed = true) {
    const units = [{ uid: 1, chessId: hunter, row: 10, col: 3 }];
    if (fed) units.push({ uid: 2, chessId: 'trial_food', row: 10, col: 4 });
    const h = makeBattle({
      defs: { chess: { trial_food: chessRec({ id: 'trial_food', stats: { atk: 1000, blockCnt: 2 } }) } },
      players: [{ playerId: 'p1', units, bonds: { egirShip: { count: 6, tier: 2, active: true, layers } },
        ...(enabled ? { weishuResearchRoutes: [{ routeId: 'legacy_rule_022', bondId: 'egirShip' }] } : {}) }],
    });
    h.step();
    assert.equal(h.b.errorCount, 0);
    return h.unit(hunter).findBuff('bond:egir:devour')?.mods;
  }
  assert.equal(inherited(300, true, false), undefined);
  assert.equal(inherited(300, false).atkFinal, 1000);
  for (const layers of [200, 300, 1001]) {
    const mods = inherited(layers, true);
    assert.ok(Math.abs(mods.atkFinal - 1000 * (1.1 + (layers - 200) * 0.0005)) < 1e-8);
    assert.equal(mods.blockCnt, 2);
    console.log(JSON.stringify({ status: 'RESEARCH', route: 'legacy_rule_022', layers, inheritedAttack: mods.atkFinal }));
  }
});

test('Quicksand choice requires the native seasonal effect', () => {
  const ledger = new V57EvolutionLedger({ allowResearchEffects: true });
  const ctx = { player: 'p1', major: '萨尔贡', majorMembers: 6, majorLayers: 200, sargonQuicksandAvailable: false };
  assert.equal(ledger.inspect(ctx).routes.find(row => row.id === 'legacy_rule_021').selectable, false);
  assert.equal(ledger.choose({ ...ctx, routeId: 'legacy_rule_021' }).error, 'UNIMPLEMENTED_BATTLE_EFFECT');
  assert.equal(ledger.choose({ ...ctx, routeId: 'legacy_rule_020' }).ok, true);
  assert.equal(ledger.choose({ ...ctx, sargonQuicksandAvailable: true, routeId: 'legacy_rule_021' }).error,
    'PERMANENT_ROUTE_LOCKED');
});

test('native Sargon skill and quicksand grow independently at 200, 300, and 1001', t => {
  const directory = fileURLToPath(new URL('../Stronghold-Protocol/data/versions/act3autochess-v3_1/', import.meta.url));
  const version = loadData(directory, { log: { warn() {}, error() {}, info() {}, log() {} } });
  const terrain = 'sargonShip';
  const op = 'trial_sargon';
  const enemy = 'enemy_trial_sargon';
  const data = {
    ...version, chess: { ...version.chess, [op]: chessRec({
      id: op, bonds: [terrain], rangeGrid: [[0, 0], [-1, 0]], stats: { bat: 100 },
      skill: { spCost: 100, duration: 5, skillType: 'MANUAL', initSp: 0 },
    }) },
    enemies: { ...version.enemies, [enemy]: enemyRec({ key: enemy, hp: 1000000, speed: 0 }) },
  };
  setGameData(data);
  t.after(() => setGameData(null));
  function evaluate(layers, route) {
    const h = makeBattle({ data, autoFinish: false, players: [{
      playerId: 'p1', units: [{ uid: 1, chessId: op, row: 10, col: 4 }],
      bonds: { [terrain]: { count: 6, active: true, tier: 2, layers } },
      ...(route ? { weishuResearchRoutes: [{ routeId: route, bondId: terrain }] } : {}),
    }] });
    h.step();
    const target = h.spawn(enemy, { pos: [9, 4] });
    h.run(1.1);
    const move = target.findBuff('bond:sargon:slow')?.mods.moveMul;
    const operator = h.unit(op);
    assert.ok(operator.skill.activate('test', { free: true }));
    const stack = operator.findBuff('bond:sargon');
    assert.ok(stack);
    assert.equal(h.b.errorCount, 0);
    return { move, duration: stack.duration, aspd: stack.mods.aspd };
  }

  for (const layers of [200, 300, 1001]) {
    const stock = evaluate(layers);
    const endurance = evaluate(layers, 'legacy_rule_020');
    const sand = evaluate(layers, 'legacy_rule_021');
    assert.ok(Math.abs(endurance.duration - stock.duration - (2 + (layers - 200) * 0.01)) < 1e-8);
    assert.equal(endurance.aspd, stock.aspd);
    assert.equal(endurance.move, stock.move);
    assert.ok(Math.abs(sand.move - stock.move * (1 - 0.04 - (layers - 200) * 0.0001)) < 1e-8);
    assert.equal(sand.duration, stock.duration);
    console.log(JSON.stringify({ status: 'RESEARCH', route: 'legacy_rule_020', layers,
      addedStackSeconds: Number((endurance.duration - stock.duration).toFixed(4)) }));
    console.log(JSON.stringify({ status: 'RESEARCH', route: 'legacy_rule_021', layers,
      moveMultiplier: Number(sand.move.toFixed(6)), original: Number(stock.move.toFixed(6)) }));
  }
});

test('native Salvo extends the existing ammo bar once per activation and clears attack speed on end', () => {
  const routeId = 'legacy_rule_012';
  const bond = 'lateranoShip';
  const op = 'trial_salvo';
  function make(layers, research) {
    const h = makeBattle({
      autoFinish: false,
      defs: { chess: { [op]: chessRec({
        id: op, bonds: [bond], profession: 'SNIPER', position: 'RANGED',
        skill: { durationType: 'AMMO', duration: 0, bb: { 'attack@trigger_time': 20 } },
      }) } },
      players: [{ playerId: 'p1', units: [{ uid: 1, chessId: op, row: 11, col: 4 }],
        bonds: { [bond]: { count: 6, active: true, tier: 2, layers } },
        ...(research ? { weishuResearchRoutes: [{ routeId, bondId: bond }] } : {}) }],
    });
    h.step();
    assert.equal(h.b.errorCount, 0);
    return h;
  }
  for (const layers of [200, 300, 1001]) {
    const baseline = make(layers, false).unit(op);
    assert.ok(baseline.skill.activate('test', { free: true }));
    const h = make(layers, true);
    const unit = h.unit(op);
    const skill = unit.skill;
    assert.ok(skill.activate('test', { free: true }));
    const expected = baseline.skill.ammoLeft + Math.floor(baseline.skill.ammoLeft *
      (0.1 + (layers - 200) * 0.0005) + 1e-9);
    assert.equal(skill.ammoLeft, expected);
    assert.equal(skill.ammoMax, expected);
    assert.ok(Math.abs(unit.s.aspd - baseline.s.aspd - (10 + (layers - 200) * 0.05)) < 1e-8);
    skill.onAttackPerformed([], false);
    assert.equal(skill.ammoLeft, expected - 1);
    skill.end('test');
    assert.equal(unit.findBuff('custom:laterano:salvo'), null);
    assert.ok(skill.activate('test', { free: true }));
    assert.equal(skill.ammoLeft, expected);
    assert.equal(h.b.errorCount, 0);
    console.log(JSON.stringify({ status: 'RESEARCH', route: routeId, layers,
      startingAmmo: skill.ammoLeft, originalAmmo: baseline.skill.ammoLeft }));
  }
});

test('native Champion banks deployments and rotates to the latest eligible operator', () => {
  const routeId = 'legacy_rule_026';
  const bond = 'kazimierzShip';
  const buff = 'custom:kazimierz:champion';
  for (const layers of [200, 300, 1001]) {
    const chess = {};
    const units = Array.from({ length: 5 }, (_, i) => {
      const id = 'trial_champion_' + i;
      chess[id] = chessRec({ id, bonds: i === 0 || i === 4 ? [bond] : [], skill: null });
      return { uid: i + 1, chessId: id, row: 10, col: 3 + i };
    });
    const h = makeBattle({
      autoFinish: false, defs: { chess },
      players: [{ playerId: 'p1', units, bonds: { [bond]: { count: 6, active: true, tier: 2, layers } },
        weishuResearchRoutes: [{ routeId, bondId: bond }] }],
    });
    h.step();
    const first = h.unit(units[4].chessId);
    const next = h.unit(units[0].chessId);
    assert.ok(first.findBuff(buff));
    assert.equal(next.findBuff(buff), null);
    const multiplier = first.findBuff(buff).mods.dmgDealtMul;
    assert.ok(Math.abs(multiplier - (1.12 + (layers - 200) * 0.0004)) < 1e-8);
    for (const { chessId } of [...units.slice(0, 4), units[2]]) {
      const operator = h.unit(chessId);
      h.b.retreat(operator);
      assert.equal(h.b.redeploy(operator), true);
    }
    assert.equal(h.b.weishuResearchStats.p1[routeId].champions, 1);
    h.run(6.1);
    assert.equal(first.findBuff(buff), null);
    assert.ok(next.findBuff(buff));
    assert.equal(h.b.weishuResearchStats.p1[routeId].champions, 2);
    assert.equal(h.b.errorCount, 0);
    console.log(JSON.stringify({ status: 'RESEARCH', route: routeId, layers,
      championDamageMultiplier: Number(multiplier.toFixed(5)), rotations: 1 }));
  }
});

test('native Knight Oath guards the cooperative block and boosts the existing true-damage pulse', () => {
  const routeId = 'legacy_rule_027';
  const bond = 'kazimierzShip';
  const guard = 'trial_oath_guard';
  const striker = 'trial_oath_striker';
  const target = 'enemy_trial_oath';
  function trial(layers, research) {
    const h = makeBattle({
      autoFinish: false,
      defs: {
        chess: { [guard]: chessRec({ id: guard, bonds: [bond], skill: null,
          stats: { maxHp: 100000, bat: 100, blockCnt: 2 } }),
        [striker]: chessRec({ id: striker, skill: null, stats: { bat: 100 } }) },
        enemies: { [target]: enemyRec({ key: target, hp: 10000000, speed: 0 }) },
      },
      players: [{ playerId: 'p1', units: [{ uid: 1, chessId: guard, row: 10, col: 4 },
        { uid: 2, chessId: striker, row: 11, col: 6 }],
        bonds: { [bond]: { count: 6, active: true, tier: 2, layers } },
        ...(research ? { weishuResearchRoutes: [{ routeId, bondId: bond }] } : {}) }],
    });
    h.step();
    const blocking = h.unit(guard);
    const partner = h.unit(striker);
    const blocked = h.spawn(target, { pos: [10, 4] });
    const other = h.spawn(target, { pos: [11, 8] });
    h.step();
    assert.equal(blocked.blockedBy, blocking);
    const hit = (enemy, tags = []) => h.b.dealDamage({ source: partner, target: enemy,
      amount: 100, type: 'true', isAttack: true, canDodge: false, tags });
    const injury = () => h.b.dealDamage({ source: blocked, target: blocking, amount: 10000, type: 'true', canDodge: false });
    hit(other);
    assert.equal(injury(), 10000);
    hit(blocked, ['periodic']);
    assert.equal(injury(), 10000, 'indirect skill damage cannot start a cooperative guard');
    hit(blocked);
    const guardTaken = injury();
    const pulses = [];
    h.b.on('damageApplied', event => {
      if (event.source === blocking && event.target === blocked && event.dmg.tags?.includes('bond:kazimierz')) {
        pulses.push(event.hpRemoved);
      }
    });
    h.b.every(0.5, () => hit(blocked));
    h.run(30);
    assert.ok(pulses.length, 'requires native blocking true-damage pulse');
    assert.equal(h.b.errorCount, 0);
    return { guardTaken, firstPulse: pulses[0] };
  }
  for (const layers of [200, 300, 1001]) {
    const before = trial(layers, false);
    const after = trial(layers, true);
    const bonus = 0.1 + (layers - 200) * 0.0003;
    assert.equal(after.guardTaken, Math.round(before.guardTaken * (1 - bonus)));
    assert.ok(Math.abs(after.firstPulse - Math.round(before.firstPulse * (1 + bonus))) <= 1);
    console.log(JSON.stringify({ status: 'RESEARCH', route: routeId, layers,
      guardTaken: after.guardTaken, pulse: after.firstPulse, originalPulse: before.firstPulse }));
  }
});
