import assert from 'node:assert/strict';

// Apply only when generating the V1.2 research runner. The approved source stays byte-identical.
export function adaptTraitNaturalSource(source) {
  const changes = [[
`import { withHistoricalOperatorResearch } from '../src/v59-research-cards.mjs';
import { selectAvailableRosters, withResearchAurora } from '../src/v59-natural-rosters.mjs';
import {
  buildStrictRoster, buildEconomicReceipt, chooseShopTarget, countGoldens,`,
`import { withHistoricalOperatorResearch } from '../src/v59-research-cards.mjs';
import { selectAvailableRosters, withResearchAurora } from '../src/v59-natural-rosters.mjs';
import { rosterStrategies, selectResearchRosters } from '../src/v59-trait-rosters.mjs';
import { releaseGearSpace } from './v59-trait-gear-space.mjs';
import {
  buildStrictRoster, buildEconomicReceipt, chooseShopTarget, countGoldens,`], [
`  'reserved-out':{ type:'boolean',default:false },
  'locked-economy':{ type:'boolean',default:false },
} });
const seedStart = Number(values['seed-start']);
const seeds = Number(values.seeds);`,
`  'reserved-out':{ type:'boolean',default:false },
  'locked-economy':{ type:'boolean',default:false },
  'research-roster':{type:'string',default:'tier-first'},
} });
const rosterStrategy = values['research-roster'];
assert.ok(rosterStrategies.includes(rosterStrategy), 'Unknown research roster strategy');
const roleBased = rosterStrategy !== 'tier-first';
const seedStart = Number(values['seed-start']);
const seeds = Number(values.seeds);`], [
`const { collectViolations } = await loadEngine('server/match/invariants.js');
const { legalTiles, ownerRangeKeys, parseKey, placeClass, tileKey } = await loadEngine('server/match/board.js');
const { planLayout } = await loadEngine('server/match/bot.js');
const { getData, loadData, versionDataDir } = await loadEngine('server/data.js');
const adaptiveData = values['adaptive-rosters'] ? withResearchAurora(getData(),`,
`const { collectViolations } = await loadEngine('server/match/invariants.js');
const { legalTiles, ownerRangeKeys, parseKey, placeClass, tileKey } = await loadEngine('server/match/board.js');
const { planLayout, rangeRec } = await loadEngine('server/match/bot.js');
const { getData, loadData, versionDataDir } = await loadEngine('server/data.js');
const adaptiveData = values['adaptive-rosters'] ? withResearchAurora(getData(),`], [
`assert.ok(!lockedEconomy || candidateData,'Locked economy requires actual candidate roster data');
const rosterData = lockedEconomy ? withLockedFirstBossEconomy(candidateData,data.rules.economy) : candidateData;
assert.ok(!values.approval || mode === 'formal','--approval requires formal acceptance');
assert.ok(!values['upper-study'] || mode === 'trial','Upper curve strictly limited to candidate study');`,
`assert.ok(!lockedEconomy || candidateData,'Locked economy requires actual candidate roster data');
const rosterData = lockedEconomy ? withLockedFirstBossEconomy(candidateData,data.rules.economy) : candidateData;
assert.ok(!roleBased || (!mode && rosterData?.config.weishuTraitV12 && values['adapt-layout']),
  'Role rosters require the isolated V1.2 research runtime, adaptive board and no formal acceptance');
assert.ok(!values.approval || mode === 'formal','--approval requires formal acceptance');
assert.ok(!values['upper-study'] || mode === 'trial','Upper curve strictly limited to candidate study');`], [
`
const owned = ps => ps._chessLocations().map(loc => loc.piece);
const pieces = ps => ps._chessLocations().map(({ area, piece }) => ({
  area, uid: piece.uid, id: piece.id, elite: ps.gd.isGolden(piece.id),
  equipment: (piece.items ?? []).map(item => ({ uid: item.uid, id: item.id })),
}));
`,
`
const owned = ps => ps._chessLocations().map(loc => loc.piece);
const pieces = ps => ps._chessLocations().map(({ area, piece, key }) => ({
  area, uid: piece.uid, id: piece.id, elite: ps.gd.isGolden(piece.id),
  equipment: (piece.items ?? []).map(item => ({ uid: item.uid, id: item.id })),
  ...(roleBased&&area==='board'?{tile:key,direction:piece.dir}:{}),
}));
`], [
`}

function shop(match, player, roster, policy, actions, equipment, coverage) {
  const round = match.round;
  const reuse = policy !== 'mature-bridge' && policy.startsWith('mature-bridge') && round >= 15;
  const mature = policy.startsWith('mature-bridge') && round >= 15;`,
`}

function shop(match, player, targetRoster, policy, actions, equipment, coverage) {
  const round = match.round;
  const approachingEndless = roleBased && round < 15;
  const roster = approachingEndless ? { ...targetRoster, chosen:targetRoster.bridgeChosen } : targetRoster;
  const reuse = policy !== 'mature-bridge' && policy.startsWith('mature-bridge') && round >= 15;
  const mature = policy.startsWith('mature-bridge') && round >= 15;`], [
`  const efficient = policy !== 'standard';
  const eligibles = new Set(roster.chosen.map(card => card.id));
  const isTarget = piece => eligibles.has(player.gd.baseIdOf(piece.id));
  const shouldLevel = efficient ? shouldUpgrade(player, round)`,
`  const efficient = policy !== 'standard';
  const eligibles = new Set(roster.chosen.map(card => card.id));
  const roleOf = id => roster.chosen.find(card => card.id === player.gd.baseIdOf(id))?.roles ?? [];
  const isTarget = piece => eligibles.has(player.gd.baseIdOf(piece.id));
  const shouldLevel = efficient ? shouldUpgrade(player, round)`], [
`      deploy(match, player, actions, coverage, bridge ? eligibles : null);
      if (player.handSlot('chess') < 0) {
        const offRoster = player._chessLocations().find(loc => loc.area === 'hand' && !eligibles.has(player.gd.baseIdOf(loc.piece.id)));
        if (!offRoster || !player.sell(offRoster.piece.uid)?.ok) break;
        write({ type: 'sell', uid: offRoster.piece.uid, id: offRoster.piece.id });
      }
      const funds = player.funds;`,
`      deploy(match, player, actions, coverage, bridge ? eligibles : null);
      if (roleBased && !approachingEndless && player.handSlot('chess') < 0) {
        releaseGearSpace(player, isTarget, equipment, write);
      }
      if (player.handSlot('chess') < 0) {
        let reason = 'off-target-reserve';
        let offRoster = player._chessLocations().find(loc => loc.area === 'hand' && !eligibles.has(player.gd.baseIdOf(loc.piece.id)));
        if (!offRoster && roleBased && !approachingEndless) {
          reason = 'spare-after-elite';
          offRoster = player._chessLocations().find(({area,piece}) => area==='hand' && !player.gd.isGolden(piece.id) &&
            held.some(ownedPiece => ownedPiece.id===player.gd.goldenIdOf(piece.id)));
          if (!offRoster && (target.normalHeld>=2 || player.gd.tierOf(target.offer.id)===player.gd.maxShopLevel)) {
            reason = target.normalHeld>=2 ? 'open-slot-for-native-merge' : 'open-slot-for-sixth-tier-terminal';
            const spares = player._chessLocations().filter(({area,piece})=>area==='hand' &&
              !player.gd.isGolden(piece.id) && !piece.items?.length &&
              player.gd.baseIdOf(piece.id)!==target.offer.id && player.countCopies(piece.id)>1)
              .sort((a,b)=>player.gd.tierOf(a.piece.id)-player.gd.tierOf(b.piece.id)||a.piece.uid-b.piece.uid);
            offRoster = spares[0];
          }
        }
        if (!offRoster || !player.sell(offRoster.piece.uid)?.ok) break;
        write({ type:'sell', uid:offRoster.piece.uid, id:offRoster.piece.id,
          ...(roleBased&&!approachingEndless?{reason,nextBuy:target.offer.id}:{}) });
      }
      const funds = player.funds;`], [
`    const chess = current.filter(piece => piece.kind === 'chess');
    const occupied = new Set([...player.board].filter(([, piece]) => piece.kind !== 'chess').map(([key]) => key));
    const plan = planLayout(match, player, chess, undefined, { occupied });
    // Swaps can unlock a blocked plan. Recheck the current position on each pass.
    for (let pass = 0; pass < chess.length; pass++) {`,
`    const chess = current.filter(piece => piece.kind === 'chess');
    const occupied = new Set([...player.board].filter(([, piece]) => piece.kind !== 'chess').map(([key]) => key));
    const recOf = rosterStrategy === 'role-layout' && !approachingEndless ? piece => {
      const rec = rangeRec(player, player.gd.chess(piece.id));
      const roles = roleOf(piece.id);
      // The placement model values a growth core's engagement. The native unit keeps its original stats.
      const priority = roles.includes('grow') && rec.tier >= 4 && rec.dmgType !== 'heal';
      return priority ? { ...rec, stats:{ ...rec.stats, atk:Math.round(rec.stats.atk * 1.6) } } : rec;
    } : null;
    const plan = planLayout(match, player, chess, undefined, { occupied, recOf });
    // Swaps can unlock a blocked plan. Recheck the current position on each pass.
    for (let pass = 0; pass < chess.length; pass++) {`], [
`      const battle = Reflect.construct(target, args, newTarget);
      const nativeResult = battle.result;
      const skills = [], layers = [];
      if (values['adaptive-rosters']) {
        battle.on('skillStart', ({ unit, skill }) => {`,
`      const battle = Reflect.construct(target, args, newTarget);
      const nativeResult = battle.result;
      const skills = [], layers = [], settledSources = new Map();
      if (values['adaptive-rosters']) {
        battle.on('skillStart', ({ unit, skill }) => {`], [
`          layers.push({ time:battle.time, player:playerId, bondId, proposed:n, reason, uid:source?.uid ?? null });
        }, { priority:-1000 });
      }
      let recorded = false;`,
`          layers.push({ time:battle.time, player:playerId, bondId, proposed:n, reason, uid:source?.uid ?? null });
        }, { priority:-1000 });
        if (roleBased) battle.on('weishuLayerSettled', ({playerId,bondId,amount,reason,source}) => {
          const key = JSON.stringify([playerId,bondId,source?.uid??null,reason]);
          const row = settledSources.get(key) ?? { player:playerId,bondId,uid:source?.uid??null,
            chessId:source?.defId??null,reason,amount:0,events:0 };
          row.amount += amount;
          row.events++;
          settledSources.set(key,row);
        });
      }
      let recorded = false;`], [
`            errors: result.errors ?? 0,
            ...(values['adaptive-rosters'] ? { skillActivations:skills, layerEvents:layers } : {}),
            ...(this.weishuResearchStats ? { researchRouteEvents: structuredClone(this.weishuResearchStats) } : {}),
            players: Object.fromEntries(Object.entries(result.perPlayer ?? {}).map(([id, stats]) => [id, {`,
`            errors: result.errors ?? 0,
            ...(values['adaptive-rosters'] ? { skillActivations:skills, layerEvents:layers } : {}),
            ...(roleBased ? { settledTraitSources:[...settledSources.values()] } : {}),
            ...(this.weishuResearchStats ? { researchRouteEvents: structuredClone(this.weishuResearchStats) } : {}),
            players: Object.fromEntries(Object.entries(result.perPlayer ?? {}).map(([id, stats]) => [id, {`], [
`    return dispatch.call(this, player, hook, event, ...rest);
  };
}
`,
`    return dispatch.call(this, player, hook, event, ...rest);
  };
  if(roleBased)for(const player of match.order){
    const upgrade = player.upgradeItem;
    player.upgradeItem = function (piece) {
      const from = piece.id;
      const result = upgrade.call(this,piece);
      if(result)ledger.push({round:match.round,player:this.playerId,hook:'itemUpgrade',uid:piece.uid,
        kind:'item',from,id:piece.id,source:'native:upgradeItem'});
      return result;
    };
  }
}
`], [
`    harness.start();
    const selectedLoadouts = {};
    const cohort = rosterData ? selectAvailableRosters(match, majors, data.rules, targets) : null;
    if (values['approved-loadouts']) {
      assert.ok(harness.drive(() => match.phase === 'INFO_CHECK'), 'Loadout window unavailable');`,
`    harness.start();
    const selectedLoadouts = {};
    const cohort = rosterData ? selectResearchRosters(match, majors, data.rules, targets, rosterStrategy) : null;
    if (values['approved-loadouts']) {
      assert.ok(harness.drive(() => match.phase === 'INFO_CHECK'), 'Loadout window unavailable');`], [
`    });
    natural = { seed, policy, executionPassed: true, reachedPrep: rounds.at(-1)?.round ?? 0, phase: match.phase,
      ...(lockedEconomy ? { economyProfile:'V5.0_LOCKED' } : {}),
      ...(cohort ? { cohort, economyEvents, researchStock:'exact first-season Aurora pair', disabledBonds:match.disabledBonds } : {}),`,
`    });
    natural = { seed, policy, executionPassed: true, reachedPrep: rounds.at(-1)?.round ?? 0, phase: match.phase,
      ...(roleBased ? { rosterStrategy } : {}),
      ...(lockedEconomy ? { economyProfile:'V5.0_LOCKED' } : {}),
      ...(cohort ? { cohort, economyEvents, researchStock:'exact first-season Aurora pair', disabledBonds:match.disabledBonds } : {}),`], [
`}
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({
  schema: 'weishu.v59.p1.native-paired/1', pin, targetRound, policies,
  engine: 'native Match + native server Battle', browserTest: false,
  approvalScope: mode === 'formal' ? 'FORMAL_NATURAL_ABYSS' : mode === 'trial' ? 'CANDIDATE_NATURAL_ABYSS'`,
`}
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({
  schema: 'weishu.v59.p1.native-paired/1', pin, targetRound, policies, ...(roleBased ? { rosterStrategy } : {}),
  engine: 'native Match + native server Battle', browserTest: false,
  approvalScope: mode === 'formal' ? 'FORMAL_NATURAL_ABYSS' : mode === 'trial' ? 'CANDIDATE_NATURAL_ABYSS'`]];
  for (const [before, after] of changes) {
    assert.equal(source.split(before).length, 2, 'Research runner source changed: ' + before.split('\n')[0]);
    source = source.replace(before, () => after);
  }
  return source;
}
