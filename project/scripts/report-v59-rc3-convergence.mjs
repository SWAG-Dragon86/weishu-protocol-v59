import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { candidateDigest, convergenceProfile, engine, rc3Convergence, reportFolder, root, traitDigest } from './prepare-v59-rc1.mjs';
import { frozenConvergence } from '../rc3/convergence.mjs';
import { anchorAdjustment, levels } from '../rc3/curve.mjs';
import { covenants, rcRouteValue } from '../src/v59-rc1-data.mjs';

assert.ok(rc3Convergence, 'Use --rc3-convergence');
const out = path.join(root, 'reports', reportFolder);
const prior = path.join(root, 'reports', 'v59-rc3-calibration');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const local = name => read(path.join(out, name));
const old = name => read(path.join(prior, name));
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const save = (name, value) => fs.writeFileSync(path.join(out, name), JSON.stringify(value, null, 2) + '\n');
const log = name => fs.readFileSync(path.join(out, name), 'utf8');
const rows = (pattern, directory = out) => fs.readdirSync(directory).filter(name => pattern.test(name)).sort()
  .flatMap(name => fs.readFileSync(path.join(directory, name), 'utf8').trim().split('\n').filter(Boolean)
    .map(line => ({ ...JSON.parse(line), log: path.relative(root, path.join(directory, name)).split(path.sep).join('/') })));
const csv = (name, lines) => fs.writeFileSync(path.join(out, name), '\uFEFF' + lines.map(line => line.map(value =>
  '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n');
const count = values => new Set(values).size;
const sum = values => values.reduce((total, entry) => total + entry, 0);
const qualified = items => items.length > 0 && items.every(item => item.reason === 'QUALIFIED');

const admission = local('admission.json');
const freeze = local('frozen-study.json');
const current = read(path.join(engine, 'data', 'config.json')).weishuRC1;
const previous = old('runtime-config/config.json').weishuRC1;
const manifestFile = path.join(engine, 'rc1-build.json');
const manifest = read(manifestFile);
for (const entry of [freeze, current, admission, manifest]) assert.equal(entry.candidateDigest, candidateDigest);
assert.equal(freeze.preregisteredSha256, sha(path.join(out, 'preregistered-cohorts.json')));
assert.equal(manifest.traitDigest, traitDigest);
for (const [name, digest] of Object.entries(manifest.sha256)) assert.equal(sha(path.join(engine, name)), digest, name);
const protectedFiles = read(path.join(root, 'reports', 'v59-trait-v12', 'protected-baseline-hashes.json'));
for (const item of protectedFiles) assert.equal(sha(path.join(root, item.path)), item.expected.toLowerCase(), item.path);
assert.equal(manifest.pin, '55f528e9fc4872388360ee85e13eca8594856204');
assert.deepEqual(current.bonds, previous.bonds);
for (const route of frozenConvergence) assert.deepEqual(current.routes[route], previous.routes[route], route);

const replayKey = row => JSON.stringify([row.source, row.target, row.route, row.blessing, row.layers, row.layout]);
const latest = records => [...new Map(records.map(row => [replayKey(row), row])).values()];
const training = latest(rows(/^convergence-training-\d+\.jsonl$/));
const held = rows(/^convergence-holdout-\d+\.jsonl$/).filter(row => row.route === 'legacy_rule_015' || !row.blessing);
const stress = latest(rows(/^convergence-stress-\d+\.jsonl$/));
const probes = rows(/^calibrate-\d+\.jsonl$/);
const frozenStress = rows(/^stress-\d+\.jsonl$/, prior)
  .filter(row => frozenConvergence.has(row.route) && row.route !== 'legacy_rule_030')
  .concat(rows(/^layout-stress-\d+\.jsonl$/, prior));
const allStress = [...stress, ...frozenStress];
for (const row of [...training, ...held, ...stress]) assert.equal(row.candidateDigest, candidateDigest);
const auditFile = 'victoria-equipment-audit.json';
const equipmentAudit = fs.existsSync(path.join(out, auditFile)) ? local(auditFile) : null;
const rosterFailures = [...local('holdout-roster-failures.json'), ...(fs.existsSync(path.join(out, 'victoria-roster-failures.json'))
  ? local('victoria-roster-failures.json') : [])].map(entry =>
    equipmentAudit?.passed && entry.seed === equipmentAudit.seed && entry.major === '维多利亚' &&
    entry.details?.length === 1 && entry.details[0] === 'ITEM_LEDGER' ? { ...entry, rechecked: auditFile } : entry);
const oldValidation = old('validation.json');
const oldRows = rows(/^(standard|history|layout-acceptance)-\d+\.jsonl$/, prior);
const rowKey = row => JSON.stringify([row.source, row.route, row.blessing ?? null]);
const priorControls = new Map(oldRows.map(row => [rowKey(row), row.credit]));
const shot = row => {
  const routeEvents = row.results.find(result => result.players.includes(row.target))?.routes?.[row.target]?.[row.route] ?? {};
  const fired = Object.values(routeEvents).some(value => Number.isFinite(value) && value > 0);
  const hits = row.hits.filter(hit => hit.owner === row.target);
  const tagged = hits.filter(hit => hit.tags.some(tag => /^(bond:|route:|weishu:|custom:evolution:)/.test(tag)));
  const taggedDamage = sum(tagged.map(hit => hit.damage));
  const unitStatus = row.results.flatMap(field => field.operators).filter(unit => unit.owner === row.target);
  const deaths = row.lifecycle.filter(event => event.owner === row.target && event.kind === 'death');
  const lastDeathAt = deaths.reduce((last, event) => Math.max(last, event.t), 0);
  const remainsDeployed = unitStatus.some(unit => unit.alive && unit.deployed);
  return { seed: row.seed, source: row.source, log: row.log, tag: row.probe, layers: row.layers, credit: row.credit,
    deficit: Math.max(0, 3000000 - row.credit), normalAndUnclassifiedDamage: row.credit - taggedDamage,
    taggedMechanismDamage: taggedDamage, taggedMechanismShare: row.credit > 0 ? taggedDamage / row.credit : null,
    routeEvents, fired, sameHistory: row.sameHistory, facing: row.layout, gameSeconds: row.seconds,
    lastDamageAt: hits.reduce((last, hit) => Math.max(last, hit.t), 0),
    lastDeathAt, deployedUntil: remainsDeployed ? row.seconds : lastDeathAt,
    remainingOperators: unitStatus.filter(unit => unit.alive).length,
    reason: !fired ? 'NO_VALID_TRIGGER' : row.meetsSingleFloor ? 'QUALIFIED' : 'DAMAGE_BELOW_THRESHOLD' };
};
const variants = oldValidation.routes.map(spec => {
  const matches = row => row.route === spec.route && (row.blessing ?? null) === (spec.blessing ?? null);
  let basis = training.filter(matches);
  const historyRequired = ['legacy_rule_015', 'legacy_rule_022', 'legacy_rule_023'].includes(spec.route);
  if (spec.route === 'legacy_rule_023') basis = basis.filter(row => row.source.includes('v59-rc3-convergence-growth-') && row.sameHistory);
  if (frozenConvergence.has(spec.route)) {
    basis = spec.qualifyingSources.map(entry => {
      const retained = oldRows.find(row => matches(row) && row.source === entry.source && row.seed === entry.seed &&
        (row.layout ?? null) === entry.layout && row.credit === entry.credit);
      assert.ok(retained, entry.source + ' ' + spec.route);
      return retained;
    });
  }
  const calibration = basis.map(shot);
  const independent = held.filter(matches).map(shot);
  assert.ok(independent.every(row => calibration.every(sample => sample.seed !== row.seed)), spec.route);
  if (historyRequired) assert.ok(independent.every(row => row.sameHistory), spec.route);
  const oldProbes = probes.filter(matches);
  const controlKey = row => JSON.stringify([row.seed, row.source, row.target, row.layout]);
  const controls = new Map(oldProbes.filter(row => !row.probe).map(row => [controlKey(row), row.credit]));
  const sensitivity = oldProbes.filter(row => row.probe).map(row => {
    const paired = controls.get(controlKey(row));
    return { ...shot(row), control: paired ?? priorControls.get(rowKey(row)) ?? null,
      controlBasis: paired === undefined ? 'PREVIOUS_PROFILE_ORIGINAL_FACING' : 'SAME_ROSTER_AND_FACING' };
  });
  return { id: spec.route, name: spec.name, major: spec.major, blessing: spec.blessing,
    calibration, independent, previousMinimum: Math.min(...spec.qualifyingSources.map(row => row.credit)),
    calibrated: count(calibration.map(row => row.seed)) >= 4 && qualified(calibration) &&
      (!historyRequired || calibration.every(row => row.sameHistory)),
    independentlyVerified: count(independent.map(row => row.seed)) >= 2 && qualified(independent), sensitivity };
});
const routes = Object.entries(Object.groupBy(variants, row => row.id)).map(([id, outcomes]) => ({
  id, name: outcomes[0].name, major: outcomes[0].major, frozen: frozenConvergence.has(id),
  calibrated: outcomes.every(row => row.calibrated), independentlyVerified: outcomes.every(row => row.independentlyVerified),
  passed: outcomes.every(row => row.calibrated && row.independentlyVerified),
  variants: outcomes.map(({ sensitivity, ...row }) => row),
}));
const curveChecks = allStress.length === 24 * levels.length && allStress.every(row =>
  row.pool === 12000000 && !row.errors && !row.recursion && row.results.every(field => !field.measured.counts?.bossHitCap));
const curveEvidence = variants.map(({ id, blessing }) => ({ id, blessing,
  rows: allStress.filter(row => row.route === id && (row.blessing ?? null) === (blessing ?? null)).map(shot)
    .sort((a, b) => a.layers - b.layers),
}));
const hasLevels = curveEvidence.every(({ rows }) => JSON.stringify(rows.map(row => row.layers)) === JSON.stringify(levels));
const fresh = admission.runs.filter(row => row.native && row.technicalBossPassed && row.boss?.valid);
const browserLog = log('browser-mixed.log');
const browserResult = browserLog.trim().split(/\r?\n/).at(-1);
const browserDirectory = path.win32.basename(JSON.parse(browserResult).path);
const browserEvidence = 'results/' + browserDirectory + '/report.json';
const browser = read(path.join(root, browserEvidence));
const browserStep = browser.steps.find(step => step.name === 'two-laterano-choices-separated-after-four-reconnects');
const regression = log('engineering.log').match(/^# pass (\d+)/m);
const production = log('production-ui.log');
const productionPassed = /^# pass 6\r?$/m.test(production) && /^# fail 0\r?$/m.test(production);
const exactSuite = (name, expected) => {
  const result = log(name);
  return new RegExp('^# pass ' + expected + '\\r?$', 'm').test(result) && /^# fail 0\r?$/m.test(result);
};
const creditTrials = rows(/^boss-credit-\d+\.jsonl$/);
const sargonCredit = creditTrials.filter(row => !row.creditControl).map(row => {
  const control = creditTrials.find(entry => entry.source === row.source && entry.creditControl);
  assert.ok(control, row.source);
  const ledger = read(path.join(root, row.source));
  const owner = ledger.receipts.find(seat => seat.major === '萨尔贡').player;
  const pulses = game => game.hits.filter(hit => hit.tags.includes('bond:sargon') && hit.tags.includes('periodic'));
  const before = pulses(control);
  const after = pulses(row);
  const sameDamage = row.damage === control.damage && row.seconds === control.seconds &&
    before.length === after.length && after.every((hit, index) =>
      hit.t === before[index].t && hit.target === before[index].target && hit.damage === before[index].damage);
  const correctOwner = before.length > 0 && before.every(hit => hit.owner === null && hit.source === null) &&
    after.every(hit => hit.owner === owner && hit.source === null);
  return { seed: row.seed, source: row.source, owner, hits: after.length, damage: sum(after.map(hit => hit.damage)),
    controlPool: control.damage, candidatePool: row.damage, controlSeconds: control.seconds, candidateSeconds: row.seconds,
    ownerCreditBefore: control.credits[owner] ?? 0, ownerCreditAfter: row.credits[owner] ?? 0, sameDamage, correctOwner };
});
save('sargon-credit.json', sargonCredit);
const technical = {
  singleRoutes: routes.length === 22 && routes.every(row => row.passed),
  naturalFourSeats: fresh.length > 0,
  highLayers: curveChecks && hasLevels,
  nativeMixedRoutes: JSON.parse(log('route-isolation.log')).passed === true,
  mixedRouteReconnect: browser.passed === true && Boolean(browserStep) && browserLog.includes('same-covenant-route-recovered'),
  regression: Boolean(regression && /^# fail 0\r?$/m.test(log('engineering.log'))),
  pinnedUpstream: exactSuite('upstream.log', 75),
  matchedNative: exactSuite('native-routes.log', 57),
  nativeBossDamageCredit: sargonCredit.length === 2 && sargonCredit.every(row => row.sameDamage && row.correctOwner),
  cleanWindows: fs.existsSync(path.join(out, 'clean-windows.json')) && local('clean-windows.json').passed === true,
};
const validation = { scope: 'RC3_RESEARCH_ONLY', candidateDigest, traitDigest, formalAccepted: 0, technical,
  productionResources: { passed: productionPassed, status: productionPassed ? 'PASSED' : 'UI_ART_PENDING',
    testsPassed: Number(production.match(/^# pass (\d+)/m)?.[1] ?? 0),
    testsFailed: Number(production.match(/^# fail (\d+)/m)?.[1] ?? 0), evidence: 'production-ui.log' },
  counts: { calibrationProbes: probes.length, training: training.length, holdout: held.length,
    missingMatureSeats: rosterFailures.filter(row => !row.rechecked).length, natural: admission.runs.length,
    matchedEquipmentAudit: equipmentAudit?.passed ? 1 : 0,
    reachedR50: admission.runs.filter(row => row.reached === 50).length, naturalTechnical: fresh.length,
    nativeLayersNew: stress.length, nativeLayersRetained: frozenStress.length,
    calibratedRoutes: routes.filter(route => route.calibrated).length, independentRoutes: routes.filter(route => route.independentlyVerified).length,
    passedRoutes: routes.filter(route => route.passed).length, regression: Number(regression?.[1] ?? 0), protectedFiles: protectedFiles.length },
  routes, rosterFailures, equipmentAudit, browserEvidence, freshNatural: fresh.map(row => ({ source: row.source, seed: row.seed, expected: row.expected,
    total: row.boss.playerDamage, own: row.boss.creditedBySeat, seconds: row.boss.seconds })),
};
save('validation.json', validation);
save('layer-evidence.json', curveEvidence);
save('sensitivity.json', variants.map(({ id, blessing, sensitivity }) => ({ id, blessing, sensitivity })));
csv('route-verdict.csv', [['路线', '祝福', '上轮最低有效伤害', '校准种子', '校准最低有效伤害', '校准达标',
  '独立种子', '独立最低有效伤害', '独立失败', '单席路线通过'],
...variants.map(row => [row.name, row.blessing, row.previousMinimum,
  row.calibration.map(s => s.seed).join(' '), row.calibration.length ? Math.min(...row.calibration.map(s => s.credit)) : null, row.calibrated,
  row.independent.map(s => s.seed).join(' '), row.independent.length ? Math.min(...row.independent.map(s => s.credit)) : null,
  row.independent.filter(s => s.reason !== 'QUALIFIED').map(s => s.seed + '=' + s.reason).join(' '),
  routes.find(route => route.id === row.id).passed])]);

const changePoints = routes.flatMap(({ id, name }) => {
  const before = previous.routes[id];
  const after = current.routes[id];
  return levels.map(layers => ({ id, name, layers, before: rcRouteValue(before, layers) + anchorAdjustment(before, layers, before.perLayer),
    after: rcRouteValue(after, layers) + anchorAdjustment(after, layers, after.perLayer) }));
});
csv('parameter-diff.csv', [['ID', '路线', '层数', '基准曲线值', '候选曲线值', '参数细项', '回放朝向'],
  ...changePoints.map(p => [p.id, p.name, p.layers, p.before, p.after, JSON.stringify(convergenceProfile.routes[p.id] ?? {}),
    convergenceProfile.facing[p.id] ?? ''])]);
const priorChanges = new Map(old('candidate-parameters.json').changes.map(change => [change.id, change]));
const approvals = new Map(old('approval.json').approvals.map(item => {
  const [, category, id] = item.id.split('.');
  const affected = routes.filter(route => category === 'routes' ? route.id === id : route.major === item.target);
  const baseline = priorChanges.get(id);
  return [item.id, { ...item, before: baseline?.current ?? null, candidate: current[category][id],
    evidence: affected.flatMap(route => route.variants), confirmed: false,
    risk: affected.every(route => route.passed) ? 'STANDARD_FLOOR_MEASURED' : 'SINGLE_SEAT_FLOOR_NOT_PROVEN',
    highLayerEvidence: curveEvidence.filter(row => affected.some(route => route.id === row.id)).map(({ id, blessing }) => ({ id, blessing })),
  }];
}));
for (const [id, recommendation] of Object.entries(convergenceProfile.routes)) {
  const key = 'rc3.routes.' + id;
  const route = routes.find(row => row.id === id);
  approvals.set(key, { id: key, target: route.name, before: previous.routes[id], candidate: current.routes[id],
    recommendation, facing: convergenceProfile.facing[id] ?? null, field: 'rc3/convergence.json',
    evidence: route.variants, points: changePoints.filter(row => row.id === id), confirmed: false,
    highLayerEvidence: curveEvidence.filter(row => row.id === id).map(({ id, blessing }) => ({ id, blessing })),
    risk: route.passed ? 'STANDARD_FLOOR_MEASURED' : 'SINGLE_SEAT_FLOOR_NOT_PROVEN',
    reason: '配对回放中尝试增强既有触发，保留独立样本和七档原生证据', combatData: 'sensitivity.json' });
}
save('candidate-parameters.json', { scope: 'RC3_RESEARCH_ONLY', candidateDigest, traitDigest, profile: convergenceProfile,
  fullBonds: current.bonds, fullRoutes: current.routes, references: ['validation.json', 'layer-evidence.json', 'sensitivity.json'] });
save('approval.json', { schema: 'weishu.v59.rc3.approval-package/1', candidateDigest, traitDigest, formalAccepted: 0,
  status: Object.values(technical).every(Boolean) ? 'TECHNICALLY_VALIDATED_PENDING_APPROVAL' :
    'RESEARCH_PENDING_REMAINING_TECHNICAL_GATES_AND_APPROVAL', runtimeManifestSha256: sha(manifestFile),
  approvals: [...approvals.values()], bossBlockers: Object.keys(technical).filter(key => !technical[key]),
  technicalEvidenceSha256: sha(path.join(out, 'validation.json')) });
const money = amount => (amount / 10000).toFixed(2) + '万';
const minimum = samples => samples.length ? money(Math.min(...samples.map(row => row.credit))) : '无合格阵容样本';
const blockerRows = routes.filter(row => !row.passed).map(route => {
  const variants = route.variants.map(row => (row.blessing ? row.blessing + ' ' : '') +
    '校准最低 ' + minimum(row.calibration) + '，独立最低 ' + minimum(row.independent) +
    '，独立种子 ' + row.independent.length + '。');
  return '- ' + route.name + '。' + variants.join(' ');
});
const changedRows = Object.entries(convergenceProfile.routes).map(([id, options]) => {
  const route = routes.find(row => row.id === id);
  const before = previous.routes[id].rc3 ?? {};
  const scalarDefaults = { attackSpeedPerBonus: 100, instantSeconds: 2, slowCeiling: 0.95, anchorDelta: 0 };
  const comparison = Object.entries(options).map(([key, value]) =>
    key + ' ' + (before[key] ?? scalarDefaults[key]) + ' → ' + value);
  return '| ' + id + ' | ' + route.name + ' | ' + comparison.join('、') + ' | ' +
    (route.passed ? '达到两组标准' : '仍有技术缺口') + ' |';
});
fs.writeFileSync(path.join(out, 'APPROVAL.md'), [
  '# RC3 集中审批', '',
  '候选摘要 `' + candidateDigest + '`。机器可读清单 `approval.json` 含 ' + approvals.size + ' 项。',
  '技术准入通过的路线为 ' + routes.filter(row => row.passed).length + ' / 22。本轮正式验收 0 场。',
  '全部技术门槛与候选审批就绪后可通过 Windows 正式验收入口重新从 R1 执行。', '',
  '## 本轮变化', '', '| ID | 路线 | 旧值与推荐值 | 300 层结果 |', '| --- | --- | --- | --- |',
  ...changedRows, '', '其余沿用 c28aa49 的候选详见同一 JSON 清单。', '',
  '## 未通过技术标准的路线', '', ...blockerRows, '',
  '每组原生试验、冻结前配对搜索、站位及高层证据见 `validation.json`、`sensitivity.json`、`layer-evidence.json`。',
  '天花板以 1200 万实际血池为界。提前击杀会减少之后的伤害记录，不能据此推断伤害成长停止。', '',
].join('\n'));

const priorGrowth = old('growth.json');
const stock = read(path.join(engine, 'data', 'chess.json'));
const growth = covenants.map(spec => {
  const id = spec.bondId;
  const samples = new Map();
  for (const game of admission.runs.filter(run => run.native && run.reached === 50 && run.boss?.poolLedgerAgrees)) {
    const seat = game.seats.find(entry => entry.major === spec.covenant);
    if (!seat || seat.failures.some(reason => reason !== 'ROUTE_BATTLE_EVENT') || samples.has(game.seed)) continue;
    const ledger = read(path.join(root, game.source));
    const receipt = ledger.receipts.find(entry => entry.player === seat.player);
    const eligible = new Set(receipt.eligibleIds);
    const rounds = new Map(ledger.rounds.filter(row => row.player === seat.player).map(row => [row.round, row]));
    const intervals = ledger.combats.filter(field => field.kind === 'normal' && field.seconds > 0 && field.players[seat.player]).flatMap(field => {
      const before = rounds.get(field.round);
      const after = rounds.get(field.round + 1);
      if (!before?.alive || !after?.alive || !before.nativeBond?.active || before.nativeBond.layers < 300 ||
        before.lineup.filter(unit => unit.area === 'board' && unit.elite && eligible.has(stock[unit.id]?.baseId)).length !== 8) return [];
      return [{ round: field.round, seconds: field.seconds, layers: (after.layers[id] ?? 0) - (before.layers[id] ?? 0) }];
    });
    if (intervals.length) samples.set(game.seed, { source: game.source, intervals });
  }
  const intervals = [...samples.values()].flatMap(row => row.intervals);
  const seconds = sum(intervals.map(row => row.seconds));
  const layersGained = sum(intervals.map(row => row.layers));
  const archived = priorGrowth.bonds.find(row => row.id === id);
  const measuredPer90 = seconds ? layersGained * 90 / seconds : null;
  const unitsPerLayer = current.bonds[id].rc3?.longSlope ?? current.bonds[id].slope;
  const modelPer90 = measuredPer90 ?? archived.modelPer90;
  return { id, name: spec.covenant, samples: [...samples], observedRounds: intervals.length, seconds, layersGained, measuredPer90,
    layersPerRound: intervals.length ? layersGained / intervals.length : null,
    modelPer90, unitsPerLayer, nativeStatGainPer90: unitsPerLayer * modelPer90, priorPer90: archived.modelPer90,
    source: measuredPer90 === null ? 'C28_MATURE_ARCHIVE' : 'CURRENT_NATIVE_R1_R50' };
});
save('growth.json', { candidateDigest, growth });
csv('growth.csv', [['盟约', '计算依据', '成熟种子', '实际回合', '有效战斗秒', '层/回合', '层/90秒', '上轮层/90秒',
  '每层斜率', '原生参数单位/90秒'],
...growth.map(row => [row.name, row.source, row.samples.map(([seed]) => seed).join(' '), row.observedRounds, row.seconds,
  row.layersPerRound, row.modelPer90, row.priorPer90, row.unitsPerLayer, row.nativeStatGainPer90])]);

const yan = admission.runs.filter(game => game.expected?.blessing && game.native).flatMap(game => {
  const seat = game.seats.find(entry => entry.major === '炎');
  if (!seat) return [];
  const ledger = read(path.join(root, game.source));
  const wallet = ledger.moneyLedger.changes.filter(event => event.player === seat.player);
  const changes = Object.entries(Object.groupBy(wallet, event => event.reason || event.operation))
    .map(([reason, events]) => ({ reason, count: events.length, net: sum(events.map(event => event.after - event.before)) }));
  const gear = ledger.economyEvents.filter(event => event.player === seat.player && event.hook === 'onGain' && event.kind === 'item');
  const battle = held.find(row => row.source === game.source && row.route === 'legacy_rule_015');
  return [{ source: game.source, seed: game.seed, blessing: game.expected.blessing, failures: seat.failures,
    layers: seat.layers, wallet: changes, equipmentGains: gear, battle: battle ? shot(battle) : null }];
});
save('yan-blessings.json', yan);

const devour = rows(/^devour-diagnosis-\d+\.jsonl$/).map(row => {
  const inheritance = row.inheritance.filter(event => event.owner === row.target);
  const victimIds = new Set(inheritance.flatMap(event => event.victims.map(unit => unit.uid)));
  const loss = row.lifecycle.filter(event => event.kind === 'devour-hp-loss' && victimIds.has(event.uid));
  const victimLife = row.lifecycle.filter(event => victimIds.has(event.uid));
  const returned = victimLife.filter((event, index) => event.kind === 'deploy' && victimLife.slice(0, index).some(
    death => death.uid === event.uid && death.kind === 'death'));
  const victimHits = row.hits.filter(hit => victimIds.has(hit.actorUid));
  const noDevour = oldRows.find(control => !control.route && control.source === row.source && control.target === row.target);
  const victimControl = noDevour?.hits.filter(hit => victimIds.has(hit.actorUid));
  return { ...shot(row), inheritance, hpRemoved: sum(loss.map(event => event.hpRemoved)), hpLossEvents: loss, redeploy: returned,
    noDevourBossDamage: noDevour?.credit ?? null,
    victimBossDamageWithoutDevour: victimControl ? sum(victimControl.map(event => event.damage)) : null,
    victimBossDamage: sum(victimHits.map(event => event.damage)),
    redeployedVictimBossDamage: sum(victimHits.filter(hit => returned.some(event => event.uid === hit.actorUid && event.t <= hit.t))
      .map(event => event.damage)),
    damageAfterDeath: sum(row.hits.filter(hit => hit.owner === row.target && hit.actorAlive === false).map(hit => hit.damage)) };
});
save('devour-diagnosis.json', devour);
const devourHoldout = routes.find(route => route.id === 'legacy_rule_022').variants[0].independent;
const integer = value => Math.round(value).toLocaleString('zh-CN');
fs.writeFileSync(path.join(out, '极限吞噬专项.md'), [
  '# 极限吞噬专项', '',
  '原生配对使用种子 20261137 的第三席。合法阵容、装备、主盟约 300 层和 1200 万血池一致。候选沿用冻结的继承配置及吞噬代价。', '',
  '| 配对 | 有效伤害 | 继承次数 | 吞噬实际生命损失 | 死亡后再部署 | 再部署后有效伤害 | 阵亡期间有效伤害 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...devour.map(row => '| ' + (row.tag ? '+32 研究探针' : row.facing ?? '归档站位') + ' | ' + integer(row.credit) +
    ' | ' + row.inheritance.length + ' | ' + integer(row.hpRemoved) + ' | ' + row.redeploy.length + ' | ' +
    integer(row.redeployedVictimBossDamage) + ' | ' + integer(row.damageAfterDeath) + ' |'),
  '', '同一继承配置下，归档站位通过，连锁、全向右、全向下低于门槛。该样本的失败因此与站位选择有关。' +
    '独立样本仍有失败，不能据此断定所有低伤样本只需改站位。', '',
  '独立回放有效伤害：' + devourHoldout.map(result => result.seed + ' ' + money(result.credit)).join('、') + '。', '',
  '每个被吞噬单位的基础攻击、生命、防御、原生继承值及最终乘区见 `devour-diagnosis.json` 的 `inheritance`。' +
    '同份数据保留无进化配对的有效伤害与被吞噬单位输出，原生命损原始事件及再部署事件见 JSONL。', '',
].join('\n'));
console.log(JSON.stringify({ ...validation.counts, technical }));
