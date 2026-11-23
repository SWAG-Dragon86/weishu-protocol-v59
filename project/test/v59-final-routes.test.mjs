import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeBattle, chessRec, enemyRec, flatStage, flatRoutes } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { makeMatch, give, giveItem, legalTileFor } from '../Stronghold-Protocol/test/match/harness.js';
import { buildBattleSpec, createBattleFromSpec } from '../Stronghold-Protocol/server/sim/spec.js';
import { validateC2S } from '../Stronghold-Protocol/shared/protocol.js';
import { loadData } from '../Stronghold-Protocol/server/data.js';
import { setGameData } from '../Stronghold-Protocol/server/sim/content/support/index.js';
import { spawnYanyou } from '../Stronghold-Protocol/server/sim/content/tokens.js';
import { performAttack } from '../Stronghold-Protocol/server/sim/ai.js';
import { loadSSOT } from '../src/ssot.mjs';
import { nativeEvolutionContext } from '../src/v57-route-runtime.mjs';

const victimId = 'enemy_trial_final';
const casterId = 'trial_final_caster';
const otherId = 'trial_final_other';
const testedLayers = [200, 300, 1001, 1600];
const evidence = (route, layers, data) => console.log(JSON.stringify({ status: 'RESEARCH', route, layers, ...data }));

function fixture(bondId, routeId, layers, options = {}) {
  const { data, noRoute = false, timed = true, suppressed = false } = options;
  const skill = timed
    ? { duration: 10, durationType: 'NONE', skillType: 'MANUAL', spCost: 100 }
    : { duration: 0, durationType: 'INSTANT', skillType: 'MANUAL', spCost: 100 };
  const chess = {
    [casterId]: chessRec({ id: casterId, bonds: [bondId], stats: { atk: 100, def: 140, res: 30, maxHp: 20000, bat: 100 }, skill }),
    [otherId]: chessRec({ id: otherId, bonds: options.otherMember ? [bondId] : [],
      stats: { atk: 100, maxHp: 20000, bat: 100 }, skill }),
  };
  const enemies = { [victimId]: enemyRec({ key: victimId, hp: 100000, res: 20, def: 60, speed: 0, atk: 20, bat: 1 }) };
  const h = makeBattle({
    autoFinish: false, defs: { chess, enemies },
    kits:options.kits,
    ...(data ? { data: { ...data, chess: { ...data.chess, ...chess }, enemies: { ...data.enemies, ...enemies } } } : {}),
    players: [{ playerId: 'p1',
      units: [{ uid: 1, chessId: casterId, row: 10, col: 3, items: options.items }, { uid: 2, chessId: otherId, row: 11, col: 6 }],
      bonds: { [bondId]: { active: true, count: options.members ?? 6, tier: 2, layers } },
      ...(!noRoute ? { weishuResearchRoutes: [{ routeId, bondId, ...(options.blessing ? { blessing: options.blessing } : {}) }] } : {}),
      ...(options.growth ? { weishuGrowth: options.growth } : {}),
      ...(suppressed ? { weishuSuppressYanyou: true } : {}),
    }, ...(options.additionalPlayers ?? [])],
  });
  h.step();
  const actor = h.unit(casterId);
  const other = h.unit(otherId);
  const target = h.spawn(victimId, { pos: options.enemyPos ?? [10, 10] });
  assert.ok(actor?.deployed && other?.deployed && target?.alive);
  const hit = (unit = target, amount = 100, type = 'true', source = actor) =>
    h.b.dealDamage({ source, target: unit, amount, type, isAttack: true, canDodge: false });
  const stats = () => h.b.weishuResearchStats?.p1?.[routeId] ?? {};
  return { ...h, actor, other, target, hit, stats };
}

test('019 a native multi-hit volley charges once and the cannon hits both ground and air', () => {
  const route = 'legacy_rule_019';
  const equipment = 'chess_item_1_01_e_a';
  let priorGain = 0, priorDamage = 0;
  for (const layers of testedLayers) {
    const h = fixture('victoriaShip', route, layers, { items: [equipment] });
    const air = h.b.spawnEnemy(victimId, { pos:[10,11], route:2,
      def:enemyRec({ key:victimId, hp:100000, speed:0, motion:'FLY' }) });
    const outside = h.spawn(victimId, { pos:[9,6] });
    const tags = [];
    h.b.on('damageApplied', ({ dmg, source, target }) => {
      if (dmg.tags.includes('custom:evolution:cannon')) tags.push({ source, id:target.id });
    });
    const view = () => h.b.snapshot().weishuResearch.cannons[0];
    const attack = unit => performAttack(h.b, unit,
      { ...unit.profile, attack:'melee', hits:3, isSkill:true }, [h.target, air]);
    const initial = [...h.actor.items];
    h.actor.items.length = 0;
    attack(h.actor);
    attack(h.other);
    assert.equal(view().charge, 0);
    h.actor.items.push(...initial);
    attack(h.actor);
    const gain = view().charge;
    assert.ok(gain > priorGain && gain < view().threshold);
    assert.equal(h.stats().chargeEvents, 1);
    h.actor.items.length = 0;
    attack(h.actor);
    assert.equal(view().charge, gain);
    h.actor.items.push(...initial);
    const volleys = Math.ceil(view().threshold / gain);
    for (let i = 1; i < volleys; i++) attack(h.actor);
    assert.equal(view().shots, 1);
    assert.equal(h.stats().chargeEvents, volleys);
    assert.deepEqual(tags.map(x => x.id), [h.target.id, air.id]);
    assert.ok(tags.every(x => x.source == null));
    assert.ok(h.stats().damage > priorDamage);
    assert.equal(air.isFlying ?? air.def.motion === 'FLY', true);
    assert.equal(outside.hp, outside.s.maxHp);
    assert.equal(h.b.errorCount, 0);
    priorGain = gain;
    priorDamage = h.stats().damage;
    evidence(route, layers, { gain, damage:priorDamage, shots:view().shots, volleys });
  }
});

test('033 country follows its carrier, anchors on retreat, and transfers without resetting time', () => {
  const route = 'legacy_rule_033';
  const key = 'custom:ursus:country';
  let priorDamage = 0;
  for (const layers of testedLayers) {
    const h = fixture('ursusShip', route, layers, { otherMember:true, enemyPos:[10,4] });
    const next = h.spawn(victimId, { pos:[11,7] });
    const zone = () => h.b.snapshot().weishuResearch.country;
    const baseline = h.hit(h.target, 100, 'true', h.other);
    const stats = { aspd:h.target.s.aspd, def:h.target.s.def, res:h.target.s.res };
    assert.equal(h.other.skill.activate('manual'), false);
    assert.equal(zone(), null);
    assert.equal(h.other.skill.activate('manual', { free:true }), true);
    assert.equal(zone().carrierId, h.actor.id);
    for (const [stat, original] of Object.entries(stats)) assert.ok(h.target.s[stat] < original, stat);
    assert.equal(next.findBuff(key), null);
    const damage = h.hit(h.target, 100, 'true', h.other);
    assert.ok(damage > baseline && damage > priorDamage);
    assert.equal(h.other.findBuff('custom:ursus:merit'), null);
    priorDamage = damage;
    const bond = h.b.getPlayer('p1').bonds.ursusShip;
    bond.active = false;
    h.step();
    assert.equal(h.target.findBuff(key), null);
    assert.equal(h.hit(h.target, 100, 'true', h.other), baseline);
    bond.active = true;
    h.step();
    assert.ok(h.target.findBuff(key));
    assert.equal(h.b.relocate(h.actor, 10, 4), true);
    h.step();
    assert.equal(zone().x, h.actor.x);
    const lastPosition = [zone().x, zone().y];
    h.b.retreat(h.actor, { permanent:true });
    assert.equal(zone().carrierId, null);
    assert.deepEqual([zone().x, zone().y], lastPosition);
    h.run(1);
    const timeBeforeLeak = zone().remaining;
    h.b.leak(h.target);
    assert.equal(zone().carrierId, h.other.id);
    assert.equal(zone().remaining, timeBeforeLeak);
    assert.equal(h.stats().countryTransfers, 1);
    assert.ok(next.findBuff(key));
    h.other.skill.end('test');
    assert.equal(h.other.skill.activate('manual', { free:true }), true);
    assert.ok(zone().remaining > timeBeforeLeak);
    assert.equal(h.stats().countryRefreshes, 1);
    h.run(10.2);
    assert.equal(zone(), null);
    assert.equal(next.findBuff(key), null);
    assert.equal(h.b.errorCount, 0);
    evidence(route, layers, { baseline, damage, timeBeforeLeak, stats:h.stats() });
  }
});

test('033 a second allied cast replaces the single country and clears pressure from the previous area', () => {
  const routeId = 'legacy_rule_033', bondId = 'ursusShip';
  const player = { playerId:'p2', units:[{ uid:3, chessId:casterId, row:12, col:9 }],
    bonds:{ [bondId]:{ active:true, count:6, tier:2, layers:300 } },
    weishuResearchRoutes:[{ routeId, bondId }] };
  const h = fixture(bondId, routeId, 200, { enemyPos:[10,4], additionalPlayers:[player] });
  const actor = h.unit(3);
  assert.ok(actor?.deployed);
  const nearP2 = h.spawn(victimId, { pos:[12,9] });
  const key = 'custom:ursus:country';
  assert.ok(h.actor.skill.activate('test', { free:true }));
  assert.ok(h.target.findBuff(key));
  assert.equal(nearP2.findBuff(key), null);
  assert.ok(actor.skill.activate('test', { free:true }));
  assert.equal(h.b.snapshot().weishuResearch.country.playerId, player.playerId);
  assert.equal(h.target.findBuff(key), null);
  assert.ok(nearP2.findBuff(key));
  assert.equal(h.b.errorCount, 0);
});

test('013 skill window changes native physical and arts mitigation without changing ammo', () => {
  const key = 'custom:laterano:overrule';
  for (const layers of testedLayers) {
    const h = fixture('lateranoShip', 'legacy_rule_013', layers);
    const prev = { physical: h.hit(h.target, 100, 'phys'), arts: h.hit(h.target, 100, 'arts'),
      def: h.actor.s.def, res: h.actor.s.res };
    const { skill } = h.actor;
    assert.ok(skill.activate('test', { free: true }));
    const after = { physical: h.hit(h.target, 100, 'phys'), arts: h.hit(h.target, 100, 'arts'),
      def: h.actor.s.def, res: h.actor.s.res };
    assert.ok(after.physical > prev.physical && after.arts > prev.arts);
    assert.ok(after.def < prev.def && after.res < prev.res);
    assert.equal(skill.ammoLeft, 0);
    skill.end('test');
    assert.equal(h.actor.findBuff(key), null);
    const instant = fixture('lateranoShip', 'legacy_rule_013', layers, { timed: false });
    assert.ok(instant.actor.skill.activate('test', { free: true }));
    assert.ok(instant.actor.findBuff(key));
    instant.run(2.2);
    assert.equal(instant.actor.findBuff(key), null);
    assert.equal(h.b.errorCount + instant.b.errorCount, 0);
    evidence('legacy_rule_013', layers, after);
  }
});

test('013 penetration is active for the opening hit of an accepted skill', () => {
  const opening = ({ battle, unit }) => {
    const target = battle.enemies[0];
    battle.dealDamage({ source:unit, target, amount:100, type:'phys', isSkill:true, canDodge:false });
  };
  for (const timed of [false, true]) {
    const run = noRoute => {
      const h = fixture('lateranoShip', 'legacy_rule_013', 300, { timed, noRoute,
        kits:{ [casterId]:() => ({ skill:{ kind:timed ? 'duration' : 'instant', duration:8, onStart:opening } }) } });
      const before = h.target.hp;
      assert.equal(h.actor.skill.activate('no-charge'), false);
      assert.equal(h.stats().casts, undefined);
      assert.equal(h.actor.skill.activate('charge', { free:true }), true);
      assert.equal(h.b.errorCount, 0);
      return before - h.target.hp;
    };
    assert.ok(run(false) > run(true), timed ? 'timed' : 'instant');
  }
});

test('014 hits charge native burn and the chosen route suppresses Yanyou even while paused', () => {
  for (const layers of testedLayers) {
    const h = fixture('yanShip', 'legacy_rule_014', layers);
    const s = h.spawn(victimId, { pos: [10, 11] });
    let burn = 0;
    h.b.on('elementApplied', evt => { if (evt.target === s && evt.dmg.element === 'burn') burn += evt.amount; });
    h.hit(s);
    assert.ok(burn > 0);
    assert.deepEqual(spawnYanyou(h.b, 'p1', { atk: 10, hp: 100 }), []);
    const paused = fixture('yanShip', 'legacy_rule_014', 199, { noRoute: true, suppressed: true });
    assert.deepEqual(spawnYanyou(paused.b, 'p1', { atk: 10, hp: 100 }), []);
    assert.equal(h.b.errorCount, 0);
    evidence('legacy_rule_014', layers, { burn });
  }
});

test('024 hides on a real kill and charges a boss ambush without adds', () => {
  for (const layers of testedLayers) {
    const h = fixture('siracusaShip', 'legacy_rule_024', layers);
    const other = h.spawn(victimId, { pos: [10, 11] });
    h.hit(other, 100000);
    const buff = 'custom:siracusa:ambush';
    assert.ok(h.actor.findBuff(buff));
    const adjacent = h.spawn(victimId, { pos: [10, 11] });
    const before = adjacent.hp;
    h.hit();
    assert.ok(adjacent.hp < before, 'native splash actually removed HP');
    assert.equal(h.actor.findBuff(buff), null);
    const boss = h.spawn(victimId, { pos: [10, 14], tag: 'boss' });
    assert.equal(boss.isBoss, true);
    for (let hit = 0; hit < 4; hit++) h.hit(boss);
    assert.ok(h.actor.findBuff(buff));
    h.hit(boss);
    assert.equal(h.stats().ambushes, 2);
    assert.equal(h.b.errorCount, 0);
    evidence('legacy_rule_024', layers, { damage: h.stats().damage, splash: before - adjacent.hp });
  }
});

test('025 charges actual HP loss against an abnormal enemy once and clears debt on form change', () => {
  for (const layers of testedLayers) {
    const h = fixture('siracusaShip', 'legacy_rule_025', layers);
    const lose = amount => h.b.dealHPLose({ source: h.actor, target: h.target, amount, type: 'true' });
    lose(15000);
    assert.equal(h.stats().damageHits, undefined);
    h.b.applyStatus(h.target, 'cold', { source: h.actor, duration: 4 });
    lose(6600);
    assert.equal(h.stats().damageHits, undefined);
    h.target.form = 'next';
    lose(6600);
    assert.equal(h.stats().damageHits, undefined);
    lose(6200);
    assert.equal(h.stats().damageHits, 1);
    assert.equal(h.b.errorCount, 0);
    evidence('legacy_rule_025', layers, { damage: h.stats().damage });
  }
});

test('028 triggers at the native enemy attack boundary and resonates around the enemy', () => {
  for (const layers of testedLayers) {
    const h = fixture('lethaniaShip', 'legacy_rule_028', layers, { enemyPos: [10, 3] });
    const adjacent = h.spawn(victimId, { pos: [9, 3] });
    const before = adjacent.hp;
    const previous = h.target.s.atk;
    for (let i = 0; i < 4; i++) h.hit();
    assert.equal(h.stats().discords, undefined);
    assert.ok(h.runUntil(() => h.stats().discords === 1, 8));
    assert.ok(h.target.s.atk < previous && adjacent.hp < before);
    assert.ok(h.target.stats.attacks > 0 || h.actor.stats.taken > 0);
    assert.equal(h.b.errorCount, 0);
    evidence('legacy_rule_028', layers, { damage: h.stats().damage, enemyAtk: h.target.s.atk });
  }
});

test('029 only own Lethania casts advance and climax keeps its original clock', () => {
  for (const layers of testedLayers) {
    const h = fixture('lethaniaShip', 'legacy_rule_029', layers);
    const key = 'custom:lethania:variation';
    const strong = h.actor.findBuff(key).mods.dmgDealtMul;
    assert.ok(h.other.skill.activate('test', { free: true }));
    assert.equal(h.actor.findBuff(key).mods.dmgDealtMul, strong);
    assert.ok(h.actor.skill.activate('test', { free: true }));
    assert.ok(h.actor.findBuff(key).mods.dmgTakenMul < 1);
    h.actor.skill.end('test');
    assert.ok(h.actor.skill.activate('test', { free: true }));
    const peak = h.actor.findBuff(key).mods.dmgDealtMul;
    assert.ok(peak > strong);
    h.run(3.5);
    h.actor.skill.end('test');
    assert.ok(h.actor.skill.activate('test', { free: true }));
    h.run(2.7);
    assert.equal(h.actor.findBuff(key).mods.dmgDealtMul, strong);
    assert.equal(h.stats().variations, 2);
    assert.equal(h.b.errorCount, 0);
    evidence('legacy_rule_029', layers, { peak, strong });
  }
});

test('030 sustained focus is required before native weak-point arts damage', () => {
  for (const layers of testedLayers) {
    const h = fixture('iberiaShip', 'legacy_rule_030', layers);
    h.hit(h.target, 67000);
    for (let i = 0; i < 3; i++) h.hit();
    assert.equal(h.stats().weakPointFinishes, undefined);
    for (let i = 0; i < 3; i++) { h.run(0.8); h.hit(); }
    assert.equal(h.stats().weakPointFinishes, 1);
    const damage = h.stats().damage;
    h.hit();
    assert.equal(h.stats().damage, damage);
    assert.equal(h.b.errorCount, 0);
    evidence('legacy_rule_030', layers, { damage });
  }
});

test('031 amplifies the original Iberia DOT, slow and splash without making another application', t => {
  const dir = fileURLToPath(new URL('../Stronghold-Protocol/data/versions/act3autochess-v3_1/', import.meta.url));
  const data = loadData(dir, { log: { warn() {}, info() {}, error() {}, log() {} } });
  setGameData(data);
  t.after(() => setGameData(null));
  for (const layers of testedLayers) {
    function trial(noRoute) {
      const h = fixture('iberiaShip', 'legacy_rule_031', layers, { data, noRoute });
      const adj = h.spawn(victimId, { pos: [10, 11] });
      let dots = 0, splash = 0, ticks = 0;
      h.b.on('damageApplied', e => {
        if (!e.dmg.tags?.includes('bond:iberia')) return;
        if (e.target === h.target && e.dmg.tags.includes('dot')) { dots += e.hpRemoved; ticks++; }
        if (e.target === adj && e.dmg.tags.includes('addition')) splash += e.hpRemoved;
      });
      for (let i = 0; i < 8; i++) { h.hit(); h.run(0.25); }
      const move = h.target.findBuff('bond:iberia:slow')?.mods.moveMul;
      h.run(3.2);
      assert.equal(h.b.errorCount, 0);
      return { dots, splash, ticks, move };
    }
    const stock = trial(true);
    const result = trial(false);
    assert.ok(result.dots > stock.dots && result.move < stock.move);
    assert.equal(result.ticks, stock.ticks);
    assert.ok(result.splash > stock.splash && stock.splash > 0);
    evidence('legacy_rule_031', layers, result);
  }
});

test('032 awards kill merit separately from the native layer ledger', () => {
  for (const layers of testedLayers) {
    const h = fixture('ursusShip', 'legacy_rule_032', layers);
    const { atk, def } = h.actor.s;
    h.hit(h.target, 100000);
    assert.equal(h.stats().merit, 1);
    const values = { extraAtk: h.actor.s.atk - atk, extraDef: h.actor.s.def - def };
    assert.ok(values.extraAtk > 0 && values.extraDef > 0);
    assert.equal(h.b.getPlayer('p1').bonds.ursusShip.layers, layers);
    assert.equal(h.b.errorCount, 0);
    evidence('legacy_rule_032', layers, values);
  }
});

function researchMatch(t, bondId, seed = 20261126) {
  const flags = {
    SP_WEISHU_V54: '1', SP_WEISHU_V57: '1', SP_WEISHU_V58: '1', SP_WEISHU_V59_ROUTES: 'research',
  };
  const old = Object.fromEntries(Object.keys(flags).map(key => [key, process.env[key]]));
  Object.assign(process.env, flags);
  const h = makeMatch({ seed, mode: 'coop', humans: 4, bots: 0, fake: false, instant: true, captureFrames: false });
  t.after(() => {
    h.m.dispose();
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  h.start();
  h.toPrep(1);
  const { m } = h;
  const p = m.order[0];
  p.deployCapMin = 8;
  const members = m.gd.visibleChess.filter(id => m.pool.has(id) && m.gd.chess(id).bonds.includes(bondId)).slice(0, 6);
  assert.equal(members.length, 6);
  for (const id of members) {
    const tile = legalTileFor(m, p, id);
    assert.ok(tile);
    give(m, p, id, 'board', tile);
  }
  p.layers[bondId] = 200;
  p.recompute();
  return { m, p };
}

test('015 mutually exclusive blessing travels through the protocol and each type changes Battle stats at nine', t => {
  const { m, p } = researchMatch(t, 'yanShip', 20261120);
  const routeId = 'legacy_rule_015';
  const request = fields => m.handle(p.playerId, { t: 'g.weishu.route', routeId, ...fields });
  assert.equal(request({}).error, 'NEED_BLESSING');
  assert.equal(validateC2S({ t: 'g.weishu.route', routeId, blessing: 'forge' }), null);
  assert.equal(request({ blessing: 'forge' }).ok, true);
  assert.equal(request({ blessing: 'martial' }).error, 'PERMANENT_ROUTE_LOCKED');
  assert.equal(buildBattleSpec({ players: [p.battleInput()] }).players[0].weishuResearchRoutes[0].blessing, 'forge');
  for (const layers of testedLayers) {
    const effects = {};
    for (const blessing of ['martial', 'forge', 'harvest']) {
      const h = fixture('yanShip', routeId, layers, { blessing, members: 9 });
      const mods = h.actor.findBuff('custom:yan:blessing').mods;
      if (blessing === 'martial') assert.ok(mods.aspd > 0 && mods.dmgDealtMul > 1);
      if (blessing === 'forge') assert.ok(mods.defPct > 0 && mods.dmgTakenMul < 1);
      if (blessing === 'harvest') assert.ok(h.actor.s.hpRegen > 0 && h.actor.s.res > 30);
      const summons = h.b.allyUnits.filter(u => u.kind === 'token' && u.findBuff('custom:yan:blessing'));
      assert.ok(summons.length > 0, 'stock Yanyou received the chosen blessing');
      assert.equal(h.b.errorCount, 0);
      effects[blessing] = mods;
    }
    evidence(routeId, layers, effects);
  }
});

test('018 advances exactly one legal item automatically and respects Match stock and advanced Battle stats', t => {
  const { m, p } = researchMatch(t, 'victoriaShip');
  const routeId = 'legacy_rule_018';
  const stock = Object.values(m.gd.raw.items).find(item =>
    item.itemType === 'EQUIP' && !item.isGolden && m.gd.item(item.upgradeChessId) && m.itemPool.left(item.id) >= 2);
  assert.ok(stock);
  const one = giveItem(m, p, stock.id);
  const holder = p._chessLocations().find(loc => loc.area === 'board').piece;
  assert.equal(p.equip(one.uid, holder.uid).ok, true);
  assert.equal(m.handle(p.playerId, { t:'g.weishu.route', routeId }).ok, true);
  assert.equal(p.find(one.uid).piece.id, stock.upgradeChessId);
  assert.deepEqual(m._v57Routes.upgradeOptions(p.playerId), []);
  const second = giveItem(m, p, stock.id);
  assert.equal(m.handle(p.playerId, { t:'g.weishu.route', routeId, itemUid: second.uid }).error, 'BAD_TARGET');
  p.layers.victoriaShip = 300;
  p.recompute();
  assert.equal(m.handle(p.playerId, { t:'g.weishu.route', routeId, itemUid: second.uid }).ok, true);
  assert.equal(p.find(second.uid).piece.id, stock.upgradeChessId);
  for (const layers of testedLayers) {
    const h = fixture('victoriaShip', routeId, layers, { items: [stock.upgradeChessId] });
    const dry = fixture('victoriaShip', routeId, layers, { items: [stock.id] });
    assert.equal(dry.actor.findBuff('custom:victoria:advanced-gear'), null);
    const multiplier = h.actor.findBuff('custom:victoria:advanced-gear').mods.dmgDealtMul;
    assert.ok(multiplier > 1);
    assert.equal(h.b.errorCount + dry.b.errorCount, 0);
    evidence(routeId, layers, { multiplier, advancedId: stock.upgradeChessId });
  }
});

test('023 credits distinct wildlife deaths, persists through native Match, and clears on sale', t => {
  const { m, p } = researchMatch(t, 'egirShip');
  const routeId = 'legacy_rule_023';
  assert.equal(m.handle(p.playerId, { t:'g.weishu.route', routeId }).ok, true);
  assert.equal(m.clientCombat, false);
  const input = p.battleInput();
  const raw = m.gd.raw;
  const spec = buildBattleSpec({ kind:'normal', seed:8, stageId:m.stageId, timeLimit:20,
    players:[input], spawns:[], routes:flatRoutes() });
  const battle = createBattleFromSpec(spec, raw, { stage:flatStage(), quiet:true });
  battle.start();
  const piece = input.units.find(u => battle.allyUnits.some(x => x.uid === u.uid && x.alive && x.deployed));
  const actor = battle.allyUnits.find(x => x.uid === piece.uid);
  const enemy = battle.spawnEnemy(victimId, { pos:[10,11], def:enemyRec({ key:victimId, hp:5000, speed:0 }) });
  assert.ok(enemy);
  battle.dealDamage({ source:actor, target:enemy, amount:5000, type:'true' });
  const rows = battle.result().perPlayer[p.playerId].weishuGrowth;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].uid, actor.uid);
  assert.ok(rows[0].atk > 0);
  m.dispatch(p, 'onBattleResult', {result:battle.result().perPlayer[p.playerId],perfect:true,lpLoss:0});
  assert.deepEqual(p.battleInput().weishuGrowth, rows);
  assert.deepEqual(p.privateView().weishuEvolution.growth, rows);
  assert.equal(p.sell(actor.uid).ok, true);
  assert.deepEqual(m._v57Routes.growthForPlayer(p.playerId), []);
  for (const layers of testedLayers) {
    const h = fixture('egirShip', routeId, layers, { growth: [{ uid:1, atk:17, hp:50, def:10 }] });
    const before = h.actor.findBuff('custom:egir:growth').mods;
    assert.equal(before.atkFlat, 17);
    h.hit(h.target, 100);
    h.hit(h.target, 100000);
    h.b.kill(h.target, h.actor);
    const growth = h.b.result().perPlayer.p1.weishuGrowth[0];
    assert.equal(h.stats().growthCredits, 1);
    assert.ok(h.actor.findBuff('custom:egir:growth').mods.atkFlat > before.atkFlat);
    assert.equal(h.b.errorCount, 0);
    evidence(routeId, layers, growth);
  }
});

test('all implemented routes pass the real Match eligibility, permanent lock and pause/resume matrix', t => {
  const flags = { SP_WEISHU_V54:'1', SP_WEISHU_V57:'1', SP_WEISHU_V58:'1', SP_WEISHU_V59_ROUTES:'research' };
  const old = Object.fromEntries(Object.keys(flags).map(key => [key, process.env[key]]));
  Object.assign(process.env, flags);
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const dir = fileURLToPath(new URL('../Stronghold-Protocol/data/versions/act3autochess-v3_1/', import.meta.url));
  const regulation = loadData(dir, { log:{ warn(){}, error(){}, info(){}, log(){} } });
  const catalog = loadSSOT().routes.routes;
  for (const route of catalog) {
    let verified = false;
    for (const data of [undefined, regulation]) {
      if (route.id === 'legacy_rule_021' && !data) continue;
      for (let seed = 20261119; seed <= 20261130; seed++) {
        const h = makeMatch({ seed, data, mode:'coop', humans:4, fake:false, instant:true, captureFrames:false });
        const { m } = h;
        try {
          h.start();
          h.toPrep(1);
          const p = m.order[0];
          const ctx = nativeEvolutionContext(m,p.playerId,route.covenant);
          if (!ctx?.bondId) continue;
          const { bondId } = ctx;
          const members = m.gd.visibleChess.filter(id => m.pool.has(id) && m.gd.chess(id).bonds.includes(bondId)).slice(0,6);
          if (members.length !== 6) continue;
          const place = id => {
            const tile = legalTileFor(m,p,id);
            assert.ok(tile, route.id);
            return give(m,p,id,'board',tile);
          };
          const choose = routeId => m.handle(p.playerId,{ t:'g.weishu.route',routeId,
            ...(routeId === 'legacy_rule_015' ? {blessing:'forge'} : {}) });
          for (const id of members.slice(0,5)) place(id);
          p.layers[bondId]=200;
          p.recompute();
          assert.equal(choose(route.id).error,'NEED_6_MAJOR_MEMBERS',route.id);
          const sixth=place(members[5]);
          p.layers[bondId]=199;
          p.recompute();
          assert.equal(choose(route.id).error,'NEED_200_MAJOR_LAYERS',route.id);
          p.layers[bondId]=200;
          p.recompute();
          assert.equal(choose(route.id).ok,true,route.id);
          const alternative=catalog.find(r=>r.covenant===route.covenant&&r.id!==route.id);
          assert.equal(choose(alternative.id).error,'PERMANENT_ROUTE_LOCKED',route.id);
          const active=()=>Boolean(p.battleInput().weishuResearchRoutes?.some(r=>r.routeId===route.id));
          assert.ok(active(),route.id);
          assert.equal(p.sell(sixth.uid).ok,true,route.id);
          assert.equal(active(),false,route.id);
          assert.equal(p.privateView().weishuEvolution.majors.find(x=>x.major===route.covenant).effectsPaused,true,route.id);
          place(members[5]);
          assert.ok(active(),route.id);
          console.log(JSON.stringify({ status:'NATIVE_MATCH_GATE',route:route.id,seed,bondId }));
          verified=true;
          break;
        } finally { m.dispose(); }
      }
      if (verified) break;
    }
    assert.ok(verified, `No native six-member cohort for ${route.id}`);
  }
});
