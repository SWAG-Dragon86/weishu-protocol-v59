import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BOSS_HIT_LIMIT } from '../Stronghold-Protocol/shared/constants.js';
import { GameData } from '../Stronghold-Protocol/server/match/gamedata.js';
import { bossPoolHp } from '../Stronghold-Protocol/server/match/finalAssault.js';
import { loadoutRecord, resolveRecordLoadout } from '../Stronghold-Protocol/shared/loadoutRecord.js';
import { visibleName } from './v56-economy-policy.mjs';
import { historicalOperatorCandidates, researchRouteCoefficients } from './v59-research-evolution.mjs';
import { V54_POLICY } from './weishu-v54-native.mjs';

export const firstBossId = 'package.v59.seed-20261127.first-boss';
export const firstBossPin = '55f528e9fc4872388360ee85e13eca8594856204';
export const firstBossSeed = 20261127;
const scalingId = 'boss.pilot-20261127.scaling';
const equipmentId = 'boss.pilot-20261127.equipment';
const sha = input => createHash('sha256').update(input).digest('hex');
const ordered = value => Array.isArray(value) ? value.map(ordered) :
  value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key,ordered(value[key])])) : value;
const digest = value => sha(JSON.stringify(ordered(value)));
const panelNames = ['maxHp','atk','def','res','bat','aspd'];

export function withLockedFirstBossEconomy(data, rules) {
  assert.equal(rules.status,'已定稿');
  const gold = rules.goldPerRound;
  const income = [0,...Array.from({ length:Math.max(gold.cap,gold.capStartRound) },(_,index) =>
    Math.min(gold.cap,gold.start + index * gold.incrementPerRound))];
  const native = data.config.modes.mode_multi_normal;
  // Native GameData takes mode overrides ahead of card prices. Keep Malist's explicit exception below.
  const chess = Object.fromEntries(Object.entries(data.chess).map(([id,card]) => {
    if (card.isGolden) return [id,card];
    const price = visibleName(card) === '至简' ? 1 : rules.buyCommon;
    return [id,{ ...card,price,sellPrice:rules.sellCommon }];
  }));
  const economy = { ...native.economy,income,incomeCap:gold.cap,refreshPrice:rules.refresh,leftoverFundsKeptByBands:[] };
  for (const key of ['chessPrice','chessSell']) {
    economy[key] = Object.fromEntries(Object.entries(native.economy?.[key] ?? {}).map(([tier,row]) => {
      const { normal,...other } = row;
      return [tier,other];
    }));
  }
  const keep = rows => rows?.filter(row => row.key !== 'coin_carry_over');
  const bands = Object.fromEntries(Object.entries(data.bands).map(([id,band]) => [id,{ ...band,buffs:keep(band.buffs),
    skills:band.skills?.map(skill => ({ ...skill,buffs:keep(skill.buffs) })) }]));
  return { ...data,chess,bands,config:{ ...data.config,
    modes:{ ...data.config.modes,mode_multi_normal:{ ...native,economy } } } };
}

// Tie the decision to the definitions and mechanics that will consume it, including local patches.
export function firstBossRuntimeHash(root) {
  const entries = [
    'data', 'src/v56-economy-policy.mjs', 'src/v59-natural-rosters.mjs', 'src/v59-research-cards.mjs',
    'src/v59-research-evolution.mjs', 'src/v59-confirmed-loadout.mjs', 'src/v59-formal-boss.mjs','src/weishu-v54-native.mjs',
    'scripts/run-v59-native-paired.mjs', 'scripts/run-v59-formal-boss.mjs',
    'Stronghold-Protocol/data', 'Stronghold-Protocol/server/match', 'Stronghold-Protocol/server/sim',
    'Stronghold-Protocol/shared', 'Stronghold-Protocol/test/match/harness.js',
  ];
  const hashes = [];
  function collect(relative) {
    const filename = path.join(root, relative);
    if (fs.statSync(filename).isDirectory()) {
      for (const name of fs.readdirSync(filename).sort()) collect(relative + '/' + name);
    } else {
      hashes.push([relative,sha(fs.readFileSync(filename))]);
    }
  }
  for (const entry of entries) collect(entry);
  return digest(hashes);
}

export function abyssBossProfile(data, bossId, scenarioRound) {
  const gd = new GameData(data, 'mode_multi_abyss');
  const boss = gd.boss(bossId);
  const leader = gd.enemy(boss.enemyKey);
  const template = gd.roundCfg(scenarioRound).bossTemplates[bossId];
  const poolHp = bossPoolHp(gd,bossId,4);
  assert.equal(poolHp, 4 * boss.bloodPoint.ABYSS, 'Native shared pool must use four ABYSS shares');
  return { bossId, poolHp, scenarioRound, nativeDifficulty:'ABYSS', leaderKey:boss.enemyKey, template,
    leaderBase:leader.stats, leaderTalents:leader.talents, leaderSkills:leader.skills,
    waveOverrides:gd.wave(template).overrides ?? {}, enemyScale:gd.enemyScale(scenarioRound) };
}

function same(actual, expected, message) {
  assert.deepEqual(ordered(actual), ordered(expected), message);
}

function inspectValue(value, where) {
  if (typeof value === 'number') assert.ok(Number.isFinite(value), where);
  else if (Array.isArray(value)) value.forEach((child,index) => inspectValue(child,where + '.' + index));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([key,child]) => inspectValue(child,where + '.' + key));
  else assert.ok(value === null || typeof value === 'string' || typeof value === 'boolean', where);
}

function validatePanel(panel, id) {
  for (const [name, minimum, maximum] of [
    ['maxHp',1,Infinity],['atk',0,Infinity],['def',0,Infinity],['res',0,100],
    ['bat',Number.MIN_VALUE,Infinity],['aspd',Number.MIN_VALUE,Infinity],
  ]) {
    const value = panel[name];
    assert.ok(Number.isFinite(value) && value >= minimum && value <= maximum, id + '.' + name);
  }
}

export function checkFirstBossPackage(table, { root, data, ssot }) {
  assert.equal(table.schema,'weishu.v59.approval-table/2');
  assert.equal(table.pin,firstBossPin);
  const pack = table.packages.firstBoss;
  assert.equal(pack.id,firstBossId);
  assert.equal(pack.seed,firstBossSeed);
  assert.equal(pack.status,'RESEARCH_PENDING_APPROVAL');
  assert.equal(pack.formalBossAccepted,0);
  assert.deepEqual(pack.unresolved,[]);
  assert.equal(pack.runtimeHash,firstBossRuntimeHash(root),'Runtime drift. Regenerate and re-review the exact proposal.');
  assert.equal(new Set(table.decisions.map(row => row.id)).size,table.decisions.length);
  const choices = table.decisions.filter(row => row.blocksFirstBoss);
  assert.equal(choices.length,190);
  same(choices.map(row => row.id).sort(),[...pack.fields].sort(),'Mismatch in approval scope');
  assert.equal(new Set(choices.map(row => row.target)).size,choices.length,'Conflicting configuration targets');
  const byId = new Map(choices.map(row => [row.id,row.recommended]));
  const fieldIds = new Set();
  for (const row of choices) {
    assert.ok(row.id && row.reason && row.impact && row.target && row.historical && row.retest?.length && row.evidence?.length,row.id);
    assert.notEqual(row.recommended,null,row.id);
    for (const file of row.evidence) assert.ok(fs.existsSync(path.resolve(root,file)),file);
    inspectValue(row.recommended,row.id);
    assert.ok(row.fields?.length,row.id);
    for (const field of row.fields) {
      assert.ok(field.id === row.id || field.id.startsWith(row.id + '.'),field.id);
      assert.ok(!fieldIds.has(field.id),field.id);
      fieldIds.add(field.id);
      assert.ok(Array.isArray(field.path) && field.id === [row.id,...field.path].join('.'),field.id);
      const related = value => field.path.reduce((owner,key) => owner?.[key],value);
      same(field.current,related(row.current) ?? null,field.id);
      same(field.recommended,related(row.recommended) ?? null,field.id);
    }
    const countFields = values => values.some(value => value && typeof value === 'object')
      ? [...new Set(values.flatMap(value => Object.keys(value ?? {})))].reduce((total,key) =>
        total + countFields(values.map(value => value?.[key])),0) : 1;
    assert.equal(row.fields.length,Math.max(1,countFields([row.current,row.recommended])),row.id);
  }

  const gd = new GameData(data,'mode_multi_normal');
  const locked = ssot.rules.economy;
  assert.equal(gd.income(1),locked.goldPerRound.start);
  assert.equal(gd.income(14),locked.goldPerRound.cap);
  assert.equal(gd.income(15),locked.goldPerRound.cap);
  assert.equal(gd.income(50),locked.goldPerRound.cap);
  assert.equal(gd.refreshPrice,locked.refresh);
  assert.equal(gd.leftoverKeptBands.length,0,'Locked economy prohibits carryover');
  assert.ok(gd.visibleChess.every(id => gd.chessPrice(id) === (visibleName(data.chess[id]) === '至简' ? 1 : locked.buyCommon) &&
    gd.sellPrice(id) === locked.sellCommon),'Locked normal chess price or sale mismatch');
  const baseline = byId.get(scalingId);
  same(baseline,abyssBossProfile(data,baseline.bossId,baseline.scenarioRound),scalingId);
  assert.ok(baseline.poolHp > 0 && baseline.leaderBase.def >= 0 && baseline.leaderBase.res >= 0 && baseline.leaderBase.res <= 100);
  const gear = byId.get(equipmentId);
  assert.equal(pack.seats.length,ssot.rules.scope.playerCount);
  assert.equal(new Set(pack.seats.map(seat => seat.player)).size,4);
  assert.equal(new Set(pack.seats.map(seat => seat.bondId)).size,4);
  const operators = new Map();
  const cards = new Map(ssot.cards.cards.map(card => [card.name,card]));
  for (const seat of pack.seats) {
    assert.equal(seat.operators.length,ssot.rules.scope.squadSize);
    const route = ssot.routes.routes.find(route => route.id === seat.routeId);
    assert.equal(route?.covenant,seat.major);
    assert.ok(byId.has('route.' + seat.routeId) && data.bonds[seat.bondId],seat.routeId);
    for (const unit of seat.operators) {
      const card = cards.get(unit.name);
      const elite = data.chess[unit.chessId];
      const base = data.chess[elite?.baseId];
      assert.ok(card && base?.charId === elite?.charId && elite.isGolden && base.goldenId === unit.chessId,unit.name);
      assert.equal(visibleName(elite),unit.name);
      assert.ok(elite.bonds.includes(seat.bondId) && !operators.has(card.id),unit.name);
      if (card.tier.status === '已定稿') assert.equal(base.tier,card.tier.value,unit.name);
      const lockedSkill = ssot.rules.kjerag.skills[unit.name] ?? (unit.name === '见行者' ? 'skchr_forcer_2' : null);
      const lockedModule = ssot.rules.kjerag.modules[unit.name];
      if (lockedSkill) assert.equal(unit.skillId,lockedSkill,unit.name);
      if (lockedModule) assert.equal(unit.moduleId,lockedModule,unit.name);
      assert.ok(elite.skills.some(skill => skill.skillId === unit.skillId),unit.name);
      assert.ok(unit.moduleId === null || elite.module?.id === unit.moduleId ||
        elite.modules?.some(mod => mod.uniEquipId === unit.moduleId),unit.name);
      assert.equal(gear[unit.name]?.length,2,unit.name);
      assert.ok(gear[unit.name].every(id => data.items[id]?.itemType === 'EQUIP'),unit.name);
      operators.set(card.id,{ unit, card, base, elite });
    }
  }
  assert.equal(Object.keys(gear).length,operators.size);
  const personal = {
    op_066:historicalOperatorCandidates.mizuki, op_086:historicalOperatorCandidates.silverash2,
    op_122:historicalOperatorCandidates.degen,
  };
  for (const row of choices.filter(row => row.id.startsWith('card.'))) {
    const [,id,field] = row.id.split('.');
    const found = operators.get(id);
    assert.ok(found,row.id);
    const { unit,base,elite } = found;
    const value = row.recommended;
    if (field === 'tier') assert.ok(Number.isInteger(value) && value >= 1 && value <= 6 && value === base.tier,row.id);
    else if (field === 'job') same(value,{ profession:elite.profession, branch:elite.subProfessionId ?? null },row.id);
    else if (field === 'skill') {
      assert.equal(value.elite,unit.skillId,row.id);
      assert.ok(value.normal == null || base.skills.some(skill => skill.skillId === value.normal),row.id);
    } else if (field === 'module') assert.equal(value,unit.moduleId,row.id);
    else if (field === 'customNormal' || field === 'customElite') {
      const form = field === 'customNormal' ? base : elite;
      const skillIndex = elite.skills.find(skill => skill.skillId === unit.skillId).index;
      const record = loadoutRecord(form,resolveRecordLoadout(form,{ skillIndex,moduleId:unit.moduleId }));
      validatePanel(value,row.id);
      same(value,Object.fromEntries(panelNames.map(name => [name,record.stats[name]])),row.id);
    } else {
      assert.equal(field,'personalNumeric',row.id);
      if (personal[id]) same(value,personal[id],row.id);
      else if (id === 'op_099') {
        const readStack = form => {
          const garrison = form.garrisonIds.find(gid => /125_[ab]$/.test(gid));
          const bb = data.garrisons[garrison].bb;
          return { layersPerEntry:bb.bond_add_count,maxLayersPerBattle:bb.max_add_count_per_battle };
        };
        same(value,{ normal:readStack(base),elite:readStack(elite) },row.id);
      } else {
        assert.equal(id,'op_061',row.id);
        const readSubstitute = form => {
          const skillIndex = elite.skills.find(skill => skill.skillId === unit.skillId).index;
          const record = loadoutRecord(form,resolveRecordLoadout(form,{ skillIndex,moduleId:unit.moduleId }));
          const t1 = record.talents.find(talent => talent.index === 0);
          return { substituteSeconds:record.trait.bb.duration,entranceSeconds:1,artsTickSeconds:1,
            artsAttackScale:t1.bb.atk_scale,moveSpeedDelta:t1.bb.move_speed,moduleAttackDelta:record.trait.bb.atk };
        };
        same(value,{ ordinary:readSubstitute(base),elite:readSubstitute(elite) },row.id);
      }
    }
  }
  const weights = byId.get('economy.dynamicPoolBaseWeights');
  const expectedWeights = Object.fromEntries(gd.visibleChess.filter(id => gd.poolCopies(id) > 0).map(id => [id,gd.poolCopies(id)]));
  same(weights,expectedWeights,'Infinite pool base weights');
  const saleWeight = byId.get('economy.personalSaleWeight');
  assert.equal(saleWeight,V54_POLICY.soldWeight);
  same(byId.get('economy.shopTierUpgradeCostMatrix'),Array.from({ length:gd.maxShopLevel - 1 },
    (_,index) => gd.upgradeBase(index + 1)),'Shop upgrade gold');
  same(byId.get('economy.gearLootDistribution'),Object.fromEntries(Object.entries(gd.economy)
    .filter(([key]) => /item/i.test(key))),'Equipment pool');
  same(byId.get('economy.threeCopyEliteExceptions'),Object.fromEntries(gd.visibleChess.map(id => [id,gd.mergeCount(id)])
    .filter(([,count]) => count > 0 && count !== 3)),'Elite copy counts');
  const aurora = data.chess.chess_x_weishu_aurora_a;
  same(byId.get('stock.aurora.sameIdentity'),{ nativeId:aurora.chessId,eliteId:aurora.goldenId,
    charId:aurora.charId,tier:aurora.tier,baseWeight:weights[aurora.chessId] },'Aurora roster membership');
  const stackValues = form => (form.garrisonIds ?? []).map(id => {
    const row = data.garrisons[id];
    return { id,event:row.eventType,values:row.bb,conditions:row.bbStr };
  });
  same(byId.get('economy.kjeragStackEventValues'),Object.fromEntries(ssot.rules.kjerag.squad.map(name => {
    const { base,elite } = operators.get(cards.get(name).id);
    return [name,{ ordinary:stackValues(base),elite:stackValues(elite) }];
  })),'Kjerag stack events');
  for (const seat of pack.seats) {
    const id = 'route.' + seat.routeId;
    const curve = byId.get(id);
    assert.ok(curve.base > 0 && curve.perLayer >= 0,id);
    if (seat.routeId === 'legacy_rule_016') assert.ok(curve.cap >= curve.base && curve.cap < BOSS_HIT_LIMIT - 1,id);
    else {
      const current = researchRouteCoefficients[seat.routeId];
      assert.equal(curve.base,current.base,id);
      assert.equal(curve.perLayer,current.perLayer,id);
    }
  }
  const classes = ['已获历史数值批准','已恢复历史决定','有研究支持的候选','重要平衡风险','缺有效证据'];
  const elevated = new Set([scalingId,'route.legacy_rule_016','stock.aurora.sameIdentity',
    'economy.kjeragStackEventValues','economy.dynamicPoolBaseWeights','economy.personalSaleWeight']);
  const classifications = Object.fromEntries(choices.map(row => [row.id,
    elevated.has(row.id) ? classes[3] : classes[2]]));
  const counts = Object.fromEntries(classes.map(kind => [kind,Object.values(classifications).filter(value => value === kind).length]));
  const signature = digest({ id:pack.id, seed:pack.seed, pin:table.pin, runtimeHash:pack.runtimeHash,
    scope:ssot.rules.scope, seats:pack.seats, choices:choices.map(({ id,target,recommended }) => ({ id,target,recommended })) });
  if (pack.digest) assert.equal(pack.digest,signature,'Proposal digest mismatch');
  return { digest:signature, counts, classifications, pack, byId, baseline, gear, operators,
    eternal:byId.get('route.legacy_rule_016') };
}

export function authorizeFirstBoss(proposal, receipt) {
  assert.equal(receipt?.schema,'weishu.v59.user-approval/2','User approval receipt required');
  assert.equal(receipt.packageId,firstBossId);
  assert.equal(receipt.decision,'APPROVED');
  assert.equal(receipt.digest,proposal.digest,'Approval receipt is for a different proposal');
  assert.ok(typeof receipt.reference === 'string' && receipt.reference.trim(),'User decision reference required');
  assert.ok(Array.isArray(receipt.approvedIds),'Approval IDs required');
  assert.equal(receipt.approvedIds.length,190,'Approval requires 190 items');
  assert.equal(new Set(receipt.approvedIds).size,190,'Duplicate approval IDs');
  same([...receipt.approvedIds].sort(),[...proposal.pack.fields].sort(),'Approval IDs differ from package');
}

export function checkNaturalEntry(proposal, match, receipts, seats, rows, economyEvents) {
  assert.equal(match.alivePlayers().length,4);
  assert.ok(rows.length === 4 * 50 && rows[0].round === 1 && match.round === 50);
  assert.equal(match._v54.policy.soldWeight,proposal.byId.get('economy.personalSaleWeight'));
  const weights = proposal.byId.get('economy.dynamicPoolBaseWeights');
  assert.ok([...match.pool.entries].every(([id,entry]) => weights[id] === entry.cap),'Live pool weight differs from approval');
  for (const expectation of proposal.pack.seats) {
    const receipt = receipts.find(row => row.player === expectation.player);
    const seat = seats.find(row => row.playerId === expectation.player);
    assert.equal(receipt.major,expectation.major);
    assert.ok(receipt.deployedCount === 8 && receipt.targetEliteOnBoard === 8 &&
      receipt.targetEliteGearOnBoard === 16 && receipt.equipmentProven && receipt.majorLayers >= 300,expectation.player);
    const player = match.players.get(expectation.player);
    const bond = player.battleInput().bonds[expectation.bondId];
    assert.ok(bond?.active && bond.count >= 6 && bond.layers === receipt.majorLayers,expectation.player);
    assert.ok(seat.researchRoutes.some(route => route.routeId === expectation.routeId && route.bondId === expectation.bondId),expectation.player);
    assert.ok(receipt.transactions.some(action => action.type === 'route' && action.id === expectation.routeId && action.layers >= 200));
    for (const wanted of expectation.operators) {
      const unit = seat.units.find(unit => unit.kind === 'chess' && unit.chessId === wanted.chessId);
      const raw = match.gd.chess(wanted.chessId);
      assert.ok(unit && !unit.standIn && raw.isGolden,wanted.name);
      assert.equal(raw.skills.find(skill => skill.index === unit.skillIndex)?.skillId,wanted.skillId,wanted.name);
      assert.equal(unit.moduleId ?? null,wanted.moduleId ?? null,wanted.name);
      same(unit.items,proposal.gear[wanted.name],wanted.name + ' equipment');
      const events = economyEvents.filter(event => event.player === expectation.player);
      assert.ok(events.some(event => event.hook === 'onMerge' && event.kind === 'chess' &&
        event.id === wanted.chessId && event.uid === unit.uid && event.consumed?.length > 1),wanted.name + ' merge');
      const roster = receipt.roster.find(card => card.goldenId === wanted.chessId);
      const worn = roster.equipment.find(holder => holder.uid === unit.uid);
      assert.ok(worn.items.every(item => events.some(event => event.kind === 'item' && event.uid === item.uid &&
        event.id === item.id && (event.hook === 'onMerge' || event.hook === 'onGain' &&
          ['choice','buy','reward','garrison'].includes(event.source)))),wanted.name + ' equipment provenance');
    }
  }
}

export function checkBossResult(proposal, trial) {
  assert.equal(trial.boss,proposal.baseline.bossId);
  assert.equal(trial.scenarioRound,proposal.baseline.scenarioRound);
  assert.equal(trial.maxHp,proposal.baseline.poolHp);
  assert.equal(trial.requestedSeconds,60);
  assert.ok(trial.seconds > 0 && trial.seconds <= 60 + 1e-7,'Invalid Boss observation window');
  assert.ok(Number.isFinite(trial.hpLeft) && trial.hpLeft >= 0 && trial.hpLeft <= trial.maxHp,'Invalid remaining Boss HP');
  assert.ok(Math.abs(trial.maxHp - trial.hpLeft - trial.damage) < 0.01,'Boss HP and damage disagree');
  assert.equal(trial.thresholdMet,trial.damage >= trial.maxHp * 0.25);
  assert.equal(trial.fields.length,2);
  assert.equal(trial.battleInputs.length,2);
  const expectedPlayers = proposal.pack.seats.map(row => row.player).sort();
  same(trial.fields.flatMap(row => row.players).sort(),expectedPlayers,'Shared pool must cover four distinct seats');
  same(trial.battleInputs.flatMap(row => row.players.map(input => input.playerId)).sort(),expectedPlayers,'Boss inputs differ from four natural seats');
  assert.equal(trial.runnerCrashes,0);
  assert.equal(trial.matchErrors,0);
  assert.equal(trial.fields.reduce((total,field) => total + field.errors,0),0);
  for (const field of trial.battleInputs) {
    same(field.enemyScale,proposal.baseline.enemyScale,'ABYSS wave scaling');
    for (const input of field.players) {
      const seat = proposal.pack.seats.find(row => row.player === input.playerId);
      const layer = trial.seats.find(row => row.playerId === input.playerId).majorLayers;
      assert.equal(input.bonds[seat.bondId].layers,layer,'Boss input changed the natural layer count');
    }
  }
  const routes = proposal.pack.seats.map(({ player,routeId }) => ({
    player, routeId, events:trial.fields.find(field => field.players.includes(player))?.researchRouteEvents[player]?.[routeId] ?? {},
  }));
  const hitByPlayer = Object.fromEntries(proposal.pack.seats.map(({ player }) => [player,0]));
  let unattributed = 0;
  for (const hit of trial.bossHits) {
    assert.ok(Number.isFinite(hit.amount) && hit.amount > 0 && hit.seconds >= 0 && hit.seconds <= trial.seconds + 1e-7);
    if (Object.hasOwn(hitByPlayer,hit.player)) hitByPlayer[hit.player] += hit.amount;
    else unattributed += hit.amount;
  }
  for (const [player,hit] of Object.entries(hitByPlayer)) {
    assert.ok(Math.abs(hit - (trial.creditedBySeat[player] ?? 0)) < 0.01,player);
  }
  assert.ok(Math.abs(Object.values(hitByPlayer).reduce((total,hit) => total + hit,unattributed) - trial.damage) < 0.01);
  const validFinish = trial.hpLeft === 0 ? trial.endState === 'NATIVE_CLEAR' && trial.settledPlayers === 4 :
    trial.endState === 'WINDOW_ELAPSED' && trial.seconds >= 60;
  return { routes, hitByPlayer, unattributed, passed:trial.thresholdMet && validFinish &&
    routes.every(({ events }) => Object.values(events).some(value => value > 0)) };
}
