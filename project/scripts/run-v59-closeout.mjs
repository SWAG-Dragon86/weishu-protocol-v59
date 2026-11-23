import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const [branchFile, routeFile, strictDir, out, ...originalFiles] = process.argv.slice(2);
assert.equal(originalFiles.length, 4, 'Pass branch matrix, long route matrix, strict output, and four original ledgers');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sum = values => values.reduce((total, value) => total + value, 0);
const range = values => [Math.min(...values), Math.max(...values)];
const stat = values => values.length ? range(values) : null;
const positiveEvents = counters => Object.fromEntries(Object.entries(counters ?? {}).filter(([, n]) => n > 0));
const delta = (row, base) => row !== undefined && base !== undefined && !isDeepStrictEqual(row, base);

const branchRows = read(branchFile).rows;
assert.equal(branchRows.length, 122);
const cards = branchRows.map(({ id,name,edition,branches }) => {
  const beforeModule = new Map(branches.filter(branch => branch.form === 'elite' && !branch.module)
    .map(branch => [branch.skill, branch]));
  const moduleTrials = branches.filter(branch => branch.module).map(branch => {
    const base = beforeModule.get(branch.skill);
    const changed = base ? [
      ['panel',branch.runtime.panel,base.runtime.panel],
      ['attackInterval',branch.runtime.interval,base.runtime.interval],
      ['buffs',branch.buffKeys,base.buffKeys],
      ['summons',branch.tokenIds,base.tokenIds],
      ['status',branch.status,base.status],
      ['skillDamage',branch.observedSkillHpLoss,base.observedSkillHpLoss],
      ['skillHeal',branch.observedSkillHealing,base.observedSkillHealing],
    ].filter(([, a,b]) => delta(a,b)).map(([key]) => key) : [];
    return { module:branch.module, skill:branch.skill, exactLoad:branch.loadedExactly, paired:!!base, differingOutputs:changed };
  });
  return { id,name,edition,branches:branches.length, exactLoads:branches.filter(x => x.loadedExactly).length,
    engineErrors:sum(branches.map(x => x.errors)), modules:moduleTrials,
    talentBuffEvidence:[...new Set(branches.flatMap(x => x.buffKeys.filter(key => key.startsWith('talent:'))))],
    skills:branches.filter(x => !x.module).map(row => ({
      form:row.form, skill:row.skill, exactLoad:row.loadedExactly,
      started:row.starts.length, ended:row.ends.length, passiveActive:row.passiveActive,
      skillDamage:row.observedSkillHpLoss, skillHealing:row.observedSkillHealing, targets:row.skillTargets,
      buffKeys:row.buffKeys, tokens:row.tokenIds, status:row.status,
    })) };
});

const routeRows = read(routeFile).rows;
assert.equal(routeRows.length, 352);
const routes = [...new Set(routeRows.map(row => row.route))].map(id => {
  const entries = routeRows.filter(row => row.route === id);
  const at300 = entries.filter(row => row.layers === 300);
  assert.equal(entries.length, 16);
  return { id, name:entries[0].name, deltaAt300:stat(at300.map(row => row.routeDpsDelta)),
    outputAt300:stat(at300.map(row => row.candidate.dps)),
    byLayer:[200,300,1001,1600].map(layers => {
      const group = entries.filter(row => row.layers === layers);
      const boss = group.find(row => row.scenario === 'boss');
      return { layers, routeDpsDelta:range(group.map(row => row.routeDpsDelta)),
        taggedRouteHpLoss:sum(group.map(row => row.candidate.taggedRouteDamage)),
        bossTagHpLoss:boss.candidate.taggedRouteDamage, bossHitCaps:boss.candidate.counts.bossHitCap ?? 0,
        bossElementGauge:boss.candidate.elementalGauge,
        virtualFreezeWithoutHardStun:boss.candidate.counts.virtualFreezeWithoutHardStun ?? 0,
        triggeredScenarios:group.filter(row => Object.keys(positiveEvents(row.candidate.researched)).length).map(row => row.scenario),
        completeSkillCycleScenarios:group.filter(row => row.candidate.cycleDps != null).map(row => row.scenario) };
    }),
    equipment:entries[0].equipment,
    nestedExtra:sum(entries.map(row => row.candidate.nestedExtra)),
    engineErrors:sum(entries.map(row => row.candidate.errors + row.control.errors)) };
});

function bossLedger(boss) {
  const byType = {}, byMechanism = {}, withoutPlayer = [];
  for (const event of boss.bossHits) {
    const type = event.type ?? event.kind;
    const mechanism = event.tags.find(tag => /^(bond:|custom:)/.test(tag)) ?? event.operator ?? event.kind;
    byType[type] = (byType[type] ?? 0) + event.amount;
    byMechanism[mechanism] = (byMechanism[mechanism] ?? 0) + event.amount;
    if (event.player == null) withoutPlayer.push(event.amount);
  }
  assert.ok(Math.abs(sum(Object.values(byType)) - boss.damage) < 0.01);
  assert.ok(Math.abs(sum(Object.values(boss.creditedBySeat)) + sum(withoutPlayer) - boss.damage) < 0.01);
  return { seconds:boss.seconds, maxHp:boss.maxHp, hpLeft:boss.hpLeft, hpLoss:boss.damage,
    actualDamageShare:boss.share, byType, byMechanism, creditedBySeat:boss.creditedBySeat, uncredited:sum(withoutPlayer),
    hitCaps:boss.hitCaps?.length ?? null };
}

const natural = originalFiles.map(originalFile => {
  const original = read(originalFile);
  const strictFile = path.join(strictDir, path.basename(originalFile));
  const trial = read(strictFile);
  const boss = trial.bossPreview;
  assert.equal(boss.status, 'RESEARCH_EXACT_300');
  assert.equal(trial.formalBossTrials + trial.formalBossAccepted, 0);
  assert.deepEqual(trial.rounds, original.rounds);
  assert.deepEqual(trial.economyEvents, original.economyEvents);
  assert.deepEqual(boss.seats, original.bossPreview.seats);
  const finalRound = original.reachedPrep;
  const receipts = new Map(original.receipts.map(receipt => [receipt.player, receipt]));
  const passesBasic = row => {
    const receipt = receipts.get(row.player);
    const board = row.lineup.filter(piece => piece.area === 'board');
    const goals = new Set(receipt.roster.map(card => card.goldenId));
    return board.length === 8 && board.every(piece => goals.has(piece.id) && piece.equipment.length === 2) &&
      new Set(board.map(piece => piece.id)).size === 8;
  };
  const is300 = row => row.alive && row.layers[receipts.get(row.player).majorLayerBondId] >= 300;
  const grouped = Array.from({ length:finalRound }, (_, index) => original.rounds.filter(row => row.round === index + 1));
  const describe = row => ({ ...row, majorLayers:row.layers[receipts.get(row.player).majorLayerBondId] });
  const activeEvents = (combats, player, route) => combats
    .filter(c => Object.keys(positiveEvents(c.researchRouteEvents?.[player]?.[route])).length)
    .map(c => ({ ...(c.round ? { round:c.round } : { field:c.id }),
      counters:positiveEvents(c.researchRouteEvents[player][route]) }));
  const seats = original.receipts.map(receipt => {
    const player = receipt.player;
    const ledger = original.rounds.filter(row => row.player === player);
    const firstChoice = ledger.find(row => row.actions.some(action => action.type === 'route'));
    const route = firstChoice?.actions.find(action => action.type === 'route');
    assert.ok(firstChoice.nativeBond.count >= 6 && route.layers >= 200 && route.research);
    const normal = original.bossPreview.seats.find(seat => seat.playerId === player);
    const exact = boss.battleInputs.flatMap(field => field.players).find(input => input.playerId === player);
    assert.equal(exact.bonds[receipt.majorLayerBondId].layers, 300);
    assert.deepEqual(normal.units, exact.units);
    assert.deepEqual(normal.researchRoutes, exact.weishuResearchRoutes);
    const deployed = ledger.at(-1).lineup.filter(piece => piece.area === 'board');
    const worn = deployed.flatMap(piece => piece.equipment);
    const unitSources = deployed.map(piece => ({
      id:piece.id, uid:piece.uid, events:original.economyEvents.filter(row =>
        row.uid === piece.uid && row.player === player && ['onGain','onMerge'].includes(row.hook)),
    }));
    const traceable = worn.every(item => receipt.legalItems.some(row => row.itemUid === item.uid) &&
      original.economyEvents.some(row => row.player === player && row.uid === item.uid && row.hook === 'onGain'));
    assert.ok(unitSources.every(piece => piece.events.length > 0), 'An elite has no native acquisition record');
    return { player, major:receipt.major, first300:describe(ledger.find(is300)),
      alive:ledger.at(-1).alive, elite:receipt.targetEliteOnBoard, equipment:receipt.targetEliteGearOnBoard,
      gearTraceable:traceable, approvedSkillsAndModules:receipt.allModulesVerified, finalLayers:receipt.majorLayers,
      legalChoice:{ round:firstChoice.round, layers:route.layers, members:firstChoice.nativeBond.count, route:route.id },
      naturalTriggerEvents:activeEvents(original.combats, player, route.id), exactBossTriggerEvents:activeEvents(boss.fields, player, route.id),
      nativeUnits:exact.units, unitSources, reasons:receipt.admission.reasons };
  });
  return { seed:original.seed, originalSource:originalFile, strictSource:strictFile, identicalEconomyAndLineup:true,
    firstTeam300:grouped.find(rows => rows.length === 4 && rows.every(is300)).map(describe),
    firstTeamResearchMaturity:grouped.find(rows => rows.length === 4 && rows.every(row => is300(row) && passesBasic(row)))?.map(describe) ?? null,
    seats, naturalBoss:bossLedger(original.bossPreview), strictBoss:bossLedger(boss), formalAccepted:false };
});

fs.writeFileSync(out, JSON.stringify({ scope:'RESEARCH', cardEvidence:branchFile, routeEvidence:routeFile,
  formalBossTrials:0, formalBossAccepted:0, cards,routes,natural }, null, 2) + '\n');
console.log(JSON.stringify({ out, cards:cards.length, routes:routes.length, natural:natural.length }));
