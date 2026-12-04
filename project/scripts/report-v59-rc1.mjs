import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { covenants, rcDigest } from '../src/v59-rc1-data.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const next = process.argv.includes('--next');
const rc2 = process.argv.includes('--rc2');
const rc3Pilot = process.argv.includes('--rc3-pilot');
const rc3Convergence = process.argv.includes('--rc3-convergence');
const rc3Calibration = rc3Convergence || process.argv.includes('--rc3-calibration');
const rc3 = rc3Pilot || rc3Calibration || process.argv.includes('--rc3-final-balance');
const cross = rc3 || process.argv.includes('--trait-crossover');
const trait = cross || process.argv.includes('--trait-v12');
const final = trait || process.argv.includes('--rc2-final');
const traitReport = path.join(root,'reports','v59-trait-v12');
const output = path.join(root, 'reports', rc3?(rc3Pilot?'v59-rc3':rc3Convergence?'v59-rc3-convergence':rc3Calibration?'v59-rc3-calibration':'v59-rc3-delivery'):
  cross?'v59-trait-v12-crossover':trait?'v59-trait-v12':final?'v59-rc2-final':rc2?'v59-rc2':next?'v59-rc1-next':'v59-rc1');
const results = path.join(root, 'results');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(path.join(output, file), JSON.stringify(value, null, 2) + '\n');
const diff = read(path.join(cross&&!rc3?traitReport:output, 'runtime-diff.json'));
const cohorts = final && !cross ? read(path.join(output,'cohorts.json')).groups : null;
const finalData=final?Object.fromEntries(['chess','garrisons','items'].map(name=>[name,
  read(path.join(root,'运行环境',rc3?(rc3Pilot?'v59-rc3-engine':rc3Convergence?'v59-rc3-convergence-engine':
    rc3Calibration?'v59-rc3-calibration-engine':'v59-rc3-delivery-engine')+'/v59-trait-v12-engine':
    trait?'v59-trait-v12-engine':'v59-rc2-final-engine','data',name+'.json'))])):null;
assert.equal(diff.rcDigest, rcDigest);
const cards = new Map(diff.operators.flatMap(row => row.forms.map(form => [form.id, form])));
const moduleId = value => value === 'none' ? null : value ?? null;
const gearSource = source => ['buy','reward','choice','garrison'].includes(source) ||
  (typeof source === 'string' && /^garrison:[A-Z][A-Z0-9_]*$/.test(source)) ||
  (final && source==='bond:victoriaShip');

function prepItemUpgrades(player,rounds,actions){
  if(!finalData)return [];
  const upgrades=[];
  for(let i=1;i<rounds.length;i++){
    const before=rounds[i-1],after=rounds[i];
    if(after.round!==before.round+1||!before.alive||!after.alive)continue;
    for(const holder of before.lineup.filter(row=>row.area==='board'&&row.equipment.length)){
      const hasUpgrade=finalData.chess[holder.id]?.garrisonIds?.some(id=>
        finalData.garrisons[id]?.effectKey==='SERVER_UPGRADE_SELF_EQUIP');
      if(!hasUpgrade)continue;
      const now=after.lineup.find(row=>row.uid===holder.uid&&row.id===holder.id&&row.area==='board');
      for(const item of holder.equipment){
        const record=finalData.items[item.id], next=record?.upgradeChessId||record?.goldenId;
        if(!record||record.isGolden||!next)continue;
        const destination = now?.equipment.some(e=>e.uid===item.uid&&e.id===next) ? now :
          cross ? after.lineup.find(piece=>piece.equipment.some(e=>e.uid===item.uid&&e.id===next)) : null;
        if(!destination)continue;
        if(cross && destination.uid!==holder.uid && !after.actions.some(e=>e.type==='equip'&&
          e.itemUid===item.uid&&e.targetUid===destination.uid&&e.id===next))continue;
        if(!actions.some(e=>e.player===player&&e.round===after.round&&e.type==='equip'&&e.ok&&
          e.args[0]===item.uid&&e.args[1]===destination.uid))continue;
        upgrades.push({uid:item.uid,from:item.id,to:next,round:after.round,holder:holder.id,holderUid:holder.uid,
          source:'garrison:SERVER_UPGRADE_SELF_EQUIP'});
      }
    }
  }
  return upgrades;
}

function reportRows(ledger, boss) {
  return ledger.receipts.map(receipt => {
    const player = receipt.player;
    const playerRounds=ledger.rounds.filter(row=>row.player===player);
    const round = ledger.rounds.find(row => row.round === ledger.reachedPrep && row.player === player);
    const events = ledger.economyEvents.filter(event => event.player === player);
    const selected = round?.routes.find(route => route.major === receipt.major && route.effectsActive);
    const units = boss?.battleInputs.flatMap(field => field.players)
      .find(seat => seat.playerId === player)?.units.filter(unit => unit.kind === 'chess') ?? [];
    const loadouts = boss?.fields.flatMap(field => field.operatorLoadouts)
      .filter(row => row.playerId === player && !row.standIn) ?? [];
    const worn = receipt.roster.flatMap(row => row.equipment).filter(holder => units.some(unit => unit.uid === holder.uid));
    const wornItems = worn.flatMap(holder => holder.items);
    const upgrades=prepItemUpgrades(player,playerRounds,ledger.rc2ShopAudit?.actions??[]);
    if(cross)for(const event of events.filter(e=>e.hook==='itemUpgrade')){
      const original = finalData.items[event.from];
      if(!original?.isGolden&&(original?.upgradeChessId||original?.goldenId)===event.id){
        upgrades.push({uid:event.uid,from:event.from,to:event.id,round:event.round,source:event.source});
      }
    }
    const equipment = wornItems.filter(item => events.some(event => event.kind === 'item' && event.uid === item.uid &&
      (event.hook === 'onMerge' || event.hook === 'onGain' && gearSource(event.source)) &&
      (event.id === item.id || upgrades.some(row=>row.uid===item.uid&&row.from===event.id&&
        row.to===item.id&&row.round>=event.round))));
    const merges = units.filter(unit => receipt.roster.some(card => card.goldenId === unit.chessId) &&
      events.some(event => event.kind === 'chess' && event.hook === 'onMerge' &&
        event.id === unit.chessId && event.uid === unit.uid && event.consumed?.length > 1));
    const loadoutDifferences = loadouts.filter(unit => {
      const expected = cards.get(unit.chessId);
      return !expected || (unit.skillId ?? null) !== (expected.skill ?? null) ||
        moduleId(unit.moduleId) !== moduleId(expected.module);
    });
    const routeEvents = boss?.fields.find(field => field.players.includes(player))
      ?.researchRouteEvents[player]?.[selected?.id] ?? {};
    const failures = [];
    if (!round?.alive) failures.push('NOT_ALIVE');
    if (receipt.deployedCount !== 8) failures.push('EIGHT_DEPLOYED');
    if (receipt.targetEliteOnBoard !== 8) failures.push('EIGHT_TARGET_ELITES');
    if (receipt.targetEliteGearOnBoard !== 16 || !receipt.equipmentProven) failures.push('SIXTEEN_RECEIPTED_ITEMS');
    if (!round?.nativeBond?.active || (round.nativeBond.count ?? 0) < 6 ||
        receipt.majorLayers < 300 || round.nativeBond.layers !== receipt.majorLayers) failures.push('NATURAL_ACTIVE_300');
    if (!selected || !receipt.transactions.some(event => event.type === 'route' && event.id === selected.id && event.layers >= 200)) {
      failures.push('NATIVE_ROUTE_CHOICE');
    }
    if (boss) {
      if (equipment.length !== 16 || new Set(equipment.map(item => item.uid)).size !== 16) failures.push('ITEM_LEDGER');
      if (merges.length !== 8) failures.push('ELITE_MERGE_LEDGER');
      if (loadouts.length !== 8 || loadoutDifferences.length) failures.push('SKILL_MODULE_LOADOUT');
      if (!Object.values(routeEvents).some(value => typeof value === 'number' && value > 0)) failures.push('ROUTE_BATTLE_EVENT');
    }
    const eliminated=playerRounds.find(row=>!row.alive)?.round;
    const lastLiving=playerRounds.findLast(row=>row.alive);
    const preceding=ledger.combats.filter(row=>row.players[player] && row.round >= (lastLiving?.round??0)-2);
    const relevantCombat=preceding.slice(-4).map(row=>({round:row.round,kind:row.kind,seconds:row.seconds,
      leaks:row.players[player].leaks,leakTypes:row.players[player].leakTypes,damage:row.players[player].damage}));
    const purchases=Object.groupBy(receipt.transactions.filter(row=>['buy','buyItem','reward'].includes(row.type)),row=>row.type);
    return { player, major:receipt.major, alive:round?.alive ?? false, lp:round?.lp ?? null, layers:receipt.majorLayers,
      deployed:receipt.deployedCount, targetElite:receipt.targetEliteOnBoard, equipment:receipt.targetEliteGearOnBoard,
      bondState:round?.nativeBond??null, lastLivingRound:lastLiving?.round??null,
      eliminationRound:eliminated ? eliminated-1 : round?.alive ? null : ledger.reachedPrep,
      lastLivingLp:lastLiving?.lp??null, relevantCombat, missingTargetElites:receipt.roster
        .filter(card=>!card.goldenUids.some(uid=>round?.lineup.some(piece=>piece.area==='board'&&piece.uid===uid)))
        .map(card=>({id:card.id,name:card.name,normalCopies:card.normalUids.length,eliteCopies:card.goldenUids.length})),
      transactions:Object.fromEntries(Object.entries(purchases).map(([type,rows])=>[type,{count:rows.length,
        cost:rows.reduce((sum,row)=>sum+(row.cost??0),0)}])),
      verifiedItemSources:equipment.length, ...(final?{verifiedPrepUpgrades:upgrades}:{}),
      verifiedMerges:merges.length, verifiedLoadouts:loadouts.length - loadoutDifferences.length,
      loadoutDifferences, chosen:selected?.id ?? null, routeEvents, failures };
  });
}

function reportBoss(boss) {
  if (!boss?.fields) return boss ? { status:boss.status, reason:boss.reason } : null;
  const credited = Object.values(boss.creditedBySeat).reduce((sum, value) => sum + value, 0);
  const terrainDamage = boss.bossHits.filter(hit => {
    if(hit.player)return false;
    const environmentHit=!hit.operator&&hit.kind==='damage'&&hit.type==='true';
    if(cross&&environmentHit&&hit.tags.length===1&&hit.tags[0]==='terrain')return true;
    return hit.tags.includes('deepsea')&&(!final||
      (environmentHit&&hit.tags.includes('periodic')&&hit.tags.includes('dot')));
  })
    .reduce((sum, hit) => sum + hit.amount, 0);
  const poolLedgerAgrees = Math.abs(boss.damage - boss.hpLedgerTotal) < 0.01 &&
    Math.abs(boss.maxHp - boss.hpLeft - boss.damage) < 0.01;
  const allDamageAttributed = Math.abs(credited - boss.damage) < 0.01;
  const unexplainedDamage = Math.max(0, boss.damage - credited - terrainDamage);
  const valid = boss.maxHp === 12_000_000 && boss.requestedSeconds === 60 &&
    boss.seconds > 0 && boss.seconds <= 60 + 1e-7 && boss.fields.length === 2 &&
    new Set(boss.fields.flatMap(field => field.players)).size === 4 &&
    !boss.runnerCrashes && !boss.matchErrors && boss.fields.every(field => !field.errors) &&
    poolLedgerAgrees && (final?Math.abs(credited+terrainDamage-boss.damage)<0.01:allDamageAttributed);
  return { status:boss.status, endState:boss.endState, valid, thresholdMet:(final?credited:boss.damage) >= boss.maxHp * 0.25,
    ...(final?{playerDamage:credited,playerShare:credited/boss.maxHp}:{}),
    pool:boss.maxHp, hpLeft:boss.hpLeft, damage:boss.damage, share:boss.share, seconds:boss.seconds,
    creditedBySeat:boss.creditedBySeat, poolLedgerAgrees, allDamageAttributed, terrainDamage,
    unexplainedDamage, normalized:boss.normalized ?? null };
}

const runs = [];
const earlierTraitRuns=[];
const rates = new Map(covenants.map(row => [row.bondId, []]));
const crossInput = cross ? read(path.join(output,'cohorts.json')) : null;
const freshGroup=process.argv.find(arg=>arg.startsWith('--fresh-result='))?.slice('--fresh-result='.length);
if(freshGroup){
  assert.ok(rc3&&(/^v59-rc3-reviewed-[\w-]+$/.test(freshGroup)||
    rc3Convergence&&/^v59-rc3-convergence-victoria-\d+-audit$/.test(freshGroup)),'Invalid RC3 verification result folder');
  crossInput.groups[freshGroup]={};
}
const available = fs.readdirSync(results).filter(name => (trait ? /^v59-trait-v12-[A-Z]$/ : final ? /^v59-rc2-final-[A-Z]$/ : rc2 ? /^v59-rc2-(?:fixed-[ABC]|transition-[A-E])$/ : next ? /^v59-rc1-next-[ABC]$/ :
  /^v59-rc1-(?:natural-final-[ABC]|exact-300-final)-locked$/).test(name));
if(cross)available.splice(0,available.length,...Object.keys(crossInput.groups));
if(freshGroup)available.splice(0,available.length,freshGroup);
if(final)assert.ok(available.length>0);
else assert.equal(available.length, rc2 ? 8 : next ? 3 : 4, 'Required natural cohorts are missing');
const supplemental = rc2 ? ['F','G'].map(group => `v59-rc2-transition-${group}`).filter(name =>
  fs.existsSync(path.join(results,name,'summary.json'))) : [];
available.push(...supplemental);
for (const entry of available) {
  const groupDir = path.join(results, entry);
  const summaryFile = path.join(groupDir, 'summary.json');
  if(cross && !fs.existsSync(groupDir))continue;
  if(!cross)assert.ok(fs.existsSync(summaryFile), 'Cohort still incomplete: ' + entry);
  const summary = fs.existsSync(summaryFile) ? read(summaryFile) : null;
  if(summary)assert.equal(summary.rc1Digest, rcDigest, entry);
  if(final&&summary){assert.ok(diff.candidateDigest);assert.equal(summary.candidateDigest,diff.candidateDigest,entry);}
  if(trait&&summary){
    assert.ok(diff.traitDigest);
    if(summary.traitDigest!==diff.traitDigest){earlierTraitRuns.push(entry);continue;}
  }
  for (const file of fs.readdirSync(groupDir).filter(name => /^\d.*\.json$/.test(name))) {
    const ledger = read(path.join(groupDir, file));
    if(cross&&!ledger.executionPassed){
      runs.push({source:path.posix.join('results',entry,file), group:entry, seed:ledger.seed, executionError:ledger.error});
      continue;
    }
    if(final)assert.equal(ledger.candidateDigest,diff.candidateDigest,file);
    if(trait)assert.equal(ledger.traitDigest,diff.traitDigest,file);
    const boss = ledger.bossPreview;
    const seats = reportRows(ledger, boss?.fields ? boss : null);
    const bossResult = reportBoss(boss);
    const native = ledger.battleCounters.nativeServerConstructed > 0 &&
      !ledger.battleCounters.fakeServerConstructed && !ledger.battleCounters.fakeResultCalls &&
      !ledger.battleCounters.otherServerConstructed && !ledger.battleCounters.errors;
    const reachedR50 = ledger.reachedPrep === 50 && ledger.rounds.length === 200 && ledger.rounds[0].round === 1;
    assert.equal(ledger.rc1Digest, rcDigest, file);
    const wallet = ledger.moneyLedger;
    const technicallyAdmitted = reachedR50 && native && Boolean(wallet) && seats.length === 4 &&
      seats.every(row => !row.failures.length);
    runs.push({ source:path.posix.join('results', entry, file), seed:ledger.seed, reached:ledger.reachedPrep,
      ...(cross?{group:entry,strategy:ledger.rosterStrategy??'tier-first',
        expected:crossInput.groups[entry],actual:ledger.cohort.selected.map(row=>row.major)}:{}),
      ...(cohorts?.[entry.at(-1)]?.replicaOf?{replicaOf:cohorts[entry.at(-1)].replicaOf}:{}),
      native, technicallyAdmitted, minimumDamageMet:Boolean(bossResult?.thresholdMet), status:bossResult?.normalized ?
        'EXACT_300_RESEARCH' : rc3?'RC3_CANDIDATE':'RC1_CANDIDATE', formalAccepted:false, seats, boss:bossResult,
      technicalBossPassed:!bossResult?.normalized && technicallyAdmitted && Boolean(bossResult?.valid && bossResult.thresholdMet),
      walletChanges:wallet?.changes.length ?? 0,
      outcome:ledger.outcome });
    if (boss?.normalized) continue;
    for (const receipt of ledger.receipts) {
      const series = ledger.rounds.filter(row => row.player === receipt.player);
      if (series.length < 2 || !rates.has(receipt.majorLayerBondId)) continue;
      const bond=receipt.majorLayerBondId;
      const ownFields=new Map(ledger.combats.filter(row=>row.kind==='normal'&&row.players[receipt.player])
        .map(row=>[row.round,row]));
      const intervals=series.slice(1).flatMap((end,index)=>{
        const start=series[index],field=ownFields.get(start.round);
        if(!field || !start.alive || !end.alive || !start.nativeBond?.active || end.round!==start.round+1)return [];
        const persistent=(end.layers[bond]??0)-(start.layers[bond]??0);
        const battle=field.players[receipt.player].settledLayers?.[bond]??0;
        return [{round:start.round,seconds:field.seconds,persistent,battle,prepAndOther:persistent-battle}];
      });
      if(!intervals.length)continue;
      const startRound=intervals[0].round,endRound=intervals.at(-1).round+1;
      const seconds=intervals.reduce((sum,row)=>sum+row.seconds,0), layers=intervals.reduce((sum,row)=>sum+row.persistent,0);
      rates.get(receipt.majorLayerBondId).push({ group:entry, seed:ledger.seed, player:receipt.player,
        startRound,endRound,completedRounds:intervals.length,intervals,
        settledBattleLayers:intervals.reduce((sum,row)=>sum+row.battle,0),
        layers, layersPerRound:layers / intervals.length, ownFieldSeconds:seconds,
        layersPerOwnFieldSecond:seconds > 0 ? layers / seconds : null });
    }
  }
}
if(cross){
  const passed = runs.filter(row=>row.native);
  const coverage = Object.fromEntries(covenants.map(row=>[row.covenant,
    [...new Set(passed.filter(run=>run.strategy!=='tier-first'&&run.reached===50&&run.boss?.valid&&
      run.seats.some(seat=>seat.major===row.covenant&&!seat.failures.length)).map(run=>run.seed))].sort()]));
  const archive = read(path.join(traitReport,'admission.json'));
  const priorCoverage = Object.fromEntries(covenants.map(row=>[row.covenant,
    [...new Set(archive.runs.filter(run=>run.reached===50&&run.native&&run.boss?.valid&&
      run.seats.some(seat=>seat.major===row.covenant&&!seat.failures.length)).map(run=>run.seed))].sort()]));
  const combined = Object.fromEntries(covenants.map(row=>[row.covenant,
    [...new Set([...coverage[row.covenant],...priorCoverage[row.covenant]])].sort()]));
  write(freshGroup?`admission-${freshGroup}.json`:'admission.json',{scope:rc3?'RC3_NATURAL_RESEARCH_ONLY':'V12_ROSTER_CROSSOVER_RESEARCH_ONLY',traitDigest:diff.traitDigest,
    candidateDigest:diff.candidateDigest,formalAccepted:0,coverage,priorCoverage,combined,runs});
  console.log(JSON.stringify({runs:runs.length,r50:passed.filter(row=>row.reached===50).length,
    fourAdmitted:passed.filter(row=>row.technicallyAdmitted).length,
    coverage,combined:Object.fromEntries(Object.entries(combined).map(([name,seeds])=>[name,seeds.length]))}));
  process.exit(0);
}
if(final){
  const primary=runs.filter(row=>!row.replicaOf);
  const mature=Object.fromEntries(covenants.map(row=>[row.covenant,[...new Set(runs.filter(run=>
    run.reached===50&&run.seats.some(seat=>seat.major===row.covenant&&!seat.failures.length)).map(run=>run.seed))].sort()]));
  const historic=read(path.join(root,'reports','v59-rc2','phase-growth.json'));
  const combinedCoverage=Object.fromEntries(historic.growth.map(row=>[row.name,[...new Set([
    ...row.transition.mature.seeds,...mature[row.name],
  ])].sort()]));
  const report={scope:trait?'TRAIT_V12_RESEARCH_ONLY':'RC2_FINAL_RESEARCH_ONLY',rc1Digest:rcDigest,candidateDigest:diff.candidateDigest,
    ...(trait?{traitDigest:diff.traitDigest,excludedEarlierProfiles:earlierTraitRuns}:{}),formalAccepted:0,
    counts:{runs:primary.length,observationReruns:runs.length-primary.length,r50:primary.filter(run=>run.reached===50).length,
      naturalAdmitted:primary.filter(run=>run.technicallyAdmitted).length,bossResearchPass:primary.filter(run=>run.technicalBossPassed).length},
    matureR50Seeds:mature,coverageWithPriorMatureSeedEvidence:combinedCoverage,runs};
  const archived=read(path.join(results,'v59-rc2-transition-B','20261127-mature-bridge-adaptive-layout.json'));
  const reclassified=reportBoss(archived.bossPreview);
  assert.ok(reclassified.valid && reclassified.terrainDamage===1960 && !reclassified.allDamageAttributed);
  report.historicalTerrainCheck={source:'results/v59-rc2-transition-B/20261127-mature-bridge-adaptive-layout.json',
    tickCount:archived.bossPreview.bossHits.filter(hit=>!hit.player&&hit.tags.includes('deepsea')).length,
    researchAccounting:reclassified};
  write('admission.json',report);
  console.log(JSON.stringify({counts:report.counts,Laterano:combinedCoverage['拉特兰'],Ursus:combinedCoverage['乌萨斯'],formalAccepted:0}));
  process.exit(0);
}
assert.equal(runs.length, rc2 ? 36 + 3 * supplemental.length : next ? 12 : 13, 'Required natural run count');

const matrices = fs.readdirSync(results).filter(name => name.startsWith('v59-combat-matrix-')).map(name => {
  const dir = path.join(results, name);
  const file = path.join(dir, 'route-endurance.json');
  if (!fs.existsSync(file)) return null;
  const data = read(file);
  return data.rc1Digest === rcDigest ? { dir, data, mtime:fs.statSync(file).mtimeMs } : null;
}).filter(Boolean).sort((a, b) => b.mtime - a.mtime);
const matrix = matrices[0];
assert.equal(matrix?.data.rows.length, 22 * 8 * 4);
const routeTrials = matrix.data.rows;
const countOf = record => Object.values(record).reduce((sum, value) => sum + value, 0);
const routes = read(path.join(matrix.dir, 'route-acceptance.json')).rows;
const special = read(path.join(matrix.dir, 'route-conditions.json')).rows;
const focused = read(path.join(matrix.dir, 'route-focused.json')).rows;
const triggered = new Set([...routeTrials, ...routes, ...special, ...focused]
  .filter(row => countOf(row.candidate.researched ?? {}) > 0).map(row => row.route));

const growth = covenants.map(row => {
  const samples = rates.get(row.bondId);
  const layerSum = samples.reduce((sum, sample) => sum + sample.layers, 0);
  const roundSum = samples.reduce((sum, sample) => sum + sample.completedRounds, 0);
  const battleSamples = samples.filter(sample => sample.ownFieldSeconds > 0);
  const battleSum = battleSamples.reduce((sum, sample) => sum + sample.ownFieldSeconds, 0);
  const battleLayerSum = battleSamples.reduce((sum, sample) => sum + sample.layers, 0);
  const related = new Set(routes.filter(route => route.bondId === row.bondId).map(route => route.route));
  const benefit = routeTrials.filter(trial => related.has(trial.route) && trial.layers === 300).map(trial =>
    ({ route:trial.route, name:trial.name, scenario:trial.scenario, baseDps:trial.control.dps,
      candidateDps:trial.candidate.dps, routeDeltaDps:trial.routeDpsDelta }));
  return { bond:row.bondId, name:row.covenant, samples,
    averageLayersPerRound:roundSum ? layerSum / roundSum : null,
    layersPerOwnFieldSecond:battleSum ? battleLayerSum / battleSum : null, benefit };
});

write('admission.json', { rc1Digest:rcDigest, scope:'RC1_CANDIDATE', formalAccepted:0, runs });
write('growth-and-route-summary.json', { rc1Digest:rcDigest,
  matrix:path.relative(root, matrix.dir).split(path.sep).join('/'), trials:routeTrials.length, seconds:matrix.data.seconds,
  triggeredRoutes:[...triggered].sort(), focusedTrials:focused.length, conditionedTrials:special.length,
  nativeErrors:routeTrials.reduce((sum, row) => sum + row.control.errors + row.candidate.errors, 0),
  recursiveHits:routeTrials.reduce((sum, row) => sum + row.control.nestedExtra + row.candidate.nestedExtra, 0),
  limitRows:routeTrials.filter(row => row.limits.length).map(row => [row.route, row.layers, row.scenario, row.limits]),
  routeBoss:routes.map(row => ({ route:row.route, name:row.name, layers:row.layers, damage:row.actualLeaderDamage,
    delta:row.damageDifference, observedEvents:countOf(row.candidate.counts), routeDamage:row.candidate.taggedRouteDamage })),
  specialConditions:special.map(row => ({ route:row.route, name:row.name, counter:row.counter, triggers:row.triggerCount })), growth });

const csvCell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const exportCsv = (name, rows) => fs.writeFileSync(path.join(output, name),
  '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n');
const stats = ['maxHp','atk','def','res','cost','blockCnt','bat','aspd','respawnTime','spRecovery',
  'hpRecoveryPerSec','moveSpeed','tauntLevel','massLevel','deployLimit','deckStack'];
exportCsv('operators-diff.csv', [['编号','干员','原引用阶级','RC1阶级','形态','外期次导入','原引用ID','RC1原生ID','技能','模组',
  ...stats.flatMap(stat => [stat + ' before', stat + ' after'])],
...diff.operators.flatMap(row => row.forms.map((form, index) => [
  row.id,row.name,row.beforeTier,row.tier,index ? '精锐' : '普通',row.imported?'是':'否',form.oldId,form.id,form.skill,form.module,
  ...stats.flatMap(stat => [form.before?.[stat], form.after?.[stat]]),
]))]);
const checkpoints = [200,300,1001,1600,2200,3000,10000];
exportCsv('growth-and-routes-diff.csv', [['类别','ID','原基础','原斜率','RC1斜率',
  ...checkpoints.flatMap(layer => [layer+' 原',layer+' RC1'])],
...diff.bonds.map(row => ['盟约',row.id,row.oldBase,row.oldSlope,row.newSlope,
  ...checkpoints.flatMap(layer => [row.before[layer],row.after[layer]])]),
...diff.routes.map(row => ['进化',row.id,row.oldBase,row.oldSlope,'',
  ...checkpoints.flatMap(layer => [row.oldBase+(layer-200)*row.oldSlope,row.levels[layer]])])]);
console.log(JSON.stringify({ runs:runs.length, mature:runs.filter(row => row.technicallyAdmitted).length,
  damageThreshold:runs.filter(row => row.minimumDamageMet).length, verifiedGrowth:growth.filter(row => row.samples.length).length,
  routePairs:routeTrials.length, formalAccepted:0 }));
