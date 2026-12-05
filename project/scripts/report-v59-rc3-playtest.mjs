import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { root, engine, reportFolder, rc3Playtest, fixedPlaytest, candidateDigest, traitDigest } from './prepare-v59-rc1.mjs';
import { levels } from '../rc3/curve.mjs';
import { rcRouteValue } from '../src/v59-rc1-data.mjs';

assert.ok(rc3Playtest);
const out = path.join(root, 'reports', reportFolder);
const old = path.join(root, 'reports', 'v59-rc3-convergence');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const save = (name, value) => fs.writeFileSync(path.join(out, name), JSON.stringify(value, null, 2) + '\n');
const csv = (name, rows) => fs.writeFileSync(path.join(out, name), '\uFEFF' + rows.map(row =>
  row.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n');
const rows = pattern => fs.readdirSync(out).filter(file => pattern.test(file)).sort().flatMap(file =>
  fs.readFileSync(path.join(out, file), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse));
const sum = values => values.reduce((total, value) => total + value, 0);
const before = read(path.join(old, 'runtime-config', 'config.json'));
const after = read(path.join(engine, 'data', 'config.json'));
const manifest = read(path.join(engine, 'rc1-build.json'));
assert.equal(manifest.candidateDigest, candidateDigest);
assert.equal(manifest.traitDigest, traitDigest);
assert.equal(manifest.formalAccepted, 0);
assert.equal(manifest.internalPlaytest, true);
assert.equal(manifest.baselineDigest, fixedPlaytest.sourceCandidateDigest);
assert.equal(manifest.pin, '55f528e9fc4872388360ee85e13eca8594856204');
assert.deepEqual(manifest.counts, {operators:123,covenants:11,routes:22});
for (const [file, digest] of Object.entries(manifest.sha256)) assert.equal(sha(path.join(engine, file)), digest, file);
const sameRuntimeFiles = ['bonds','chess','garrisons','items','effects','tokens','enemies','bands'];
for (const name of sameRuntimeFiles) assert.equal(sha(path.join(engine, 'data', name + '.json')),
  sha(path.join(old, 'runtime-config', name + '.json')), name);
const protectedFiles = read(path.join(root, 'reports/v59-trait-v12/protected-baseline-hashes.json'));
for (const file of protectedFiles) assert.equal(sha(path.join(root, file.path)), file.expected.toLowerCase(), file.path);
const expected = structuredClone(before);
expected.weishuRC1.candidateDigest = candidateDigest;
expected.weishuRC1.routes.legacy_rule_017.rc2Slope200To300 = 0.5;
expected.weishuRC1.routes.legacy_rule_025.rc3.anchorDelta = 21;
expected.weishuRC1.routes.legacy_rule_027.rc3.anchorDelta = 58;
assert.deepEqual(after, expected);
const shatterCurve = levels.map(layers => ({
  layers, before: rcRouteValue(before.weishuRC1.routes.legacy_rule_017, layers),
  after: rcRouteValue(after.weishuRC1.routes.legacy_rule_017, layers),
}));
for (const row of shatterCurve) assert.ok(Math.abs(row.after - (38 +
  0.5 * Math.min(100, row.layers - 200) + 0.27 * Math.max(0, row.layers - 300))) < 1e-8);

const base = rows(/^playtest-fixed-baseline-\d+\.jsonl$/);
const fixed = rows(/^playtest-fixed-\d+\.jsonl$/);
const detail = rows(/^playtest-detail-\d+\.jsonl$/);
const growth = rows(/^playtest-growth-\d+\.jsonl$/);
assert.deepEqual([base.length,fixed.length,detail.length,growth.length],[42,42,81,48]);
for (const row of base) assert.equal(row.candidateDigest, fixedPlaytest.sourceCandidateDigest);
for (const row of [...fixed,...detail,...growth]) assert.equal(row.candidateDigest, candidateDigest);
for (const row of [...base, ...fixed,...detail,...growth]) {
  assert.equal(row.pool, 12000000);
  assert.equal(row.errors + row.recursion, 0);
  assert.ok(row.results.every(field => !field.measured.counts?.bossHitCap));
}
const key = row => JSON.stringify([row.group, row.route, row.blessing, row.source, row.target, row.layers]);
const source = new Map(base.map(row => [key(row), row]));
const tag = {legacy_rule_017:'custom:kjerag:break',legacy_rule_025:'custom:evolution:blood-debt',legacy_rule_027:'bond:kazimierz'};
function metrics(row) {
  const fields = row.results.filter(field => field.players.includes(row.target));
  const stats = fields[0].routes?.[row.target]?.[row.route] ?? {};
  const boss = row.hits.filter(hit => hit.owner === row.target);
  const operators = fields.flatMap(field => field.operators).filter(unit => unit.owner === row.target).map(unit => {
    const personalHits=boss.filter(hit=>hit.actorUid===unit.uid);
    return {...unit, skillCasts:unit.skillStarts.length,
      covenantBuffCoverage:unit.deployedSeconds>0?unit.covenantBuffSeconds/unit.deployedSeconds:null,
      bossAttackRangeCoverage:unit.deployedSeconds>0?unit.bossInAttackRangeSeconds/unit.deployedSeconds:null,
      firstCreditedBossHit:personalHits[0]?.t??null,lastCreditedBossHit:personalHits.at(-1)?.t??null };
  });
  const mechanism = boss.filter(hit => tag[row.route] ? hit.tags.includes(tag[row.route]) :
    hit.tags.some(value => /^(bond:|custom:|route:|weishu:)/.test(value)));
  return { credit: row.credit, seconds: row.seconds, killSeconds: row.killSeconds,
    mechanismDamage: sum(mechanism.map(hit => hit.damage)), mechanismBossHits: mechanism.length,
    eventDamage: stats.damage ?? null, events: stats,
    aliveCount: operators.filter(unit => unit.alive).length, deployedCount: operators.filter(unit => unit.alive && unit.deployed).length,
    healing: sum(operators.map(unit => unit.heal)), deployedSeconds: sum(operators.map(unit => unit.deployedSeconds)),
    aliveSeconds: sum(operators.map(unit => unit.aliveSeconds)), controls: fields[0].controls, operators };
}
const comparison = fixed.map(row => {
  const control = source.get(key(row));
  assert.ok(control && control.sameHistory === row.sameHistory && control.layout === row.layout);
  assert.deepEqual(control.facingChanges, row.facingChanges);
  const previous = metrics(control);
  const current = metrics(row);
  const forecast = row.prediction ? Object.fromEntries(['low','mid','high'].map(level => [level,Number(row.prediction['forecast_'+level])])) : null;
  return { route: row.route, seed: row.seed, group: row.group, layers: row.layers, source: row.source, target: row.target,
    archivedCredit: row.expected.credit, archivedDelta: control.credit - row.expected.credit,
    baselineMatchesArchive: Math.abs(control.credit - row.expected.credit) < 0.05 && control.seconds === row.expected.seconds,
    sameHistory: row.sameHistory, previous, current, delta: row.credit-control.credit, thresholdMet:row.meetsSingleFloor,
    forecast, forecastError:forecast?row.credit-forecast.mid:null,
    forecastBandMet:forecast?row.credit>=forecast.low&&row.credit<=forecast.high:null };
});
save('fixed-comparison.json', comparison);
csv('fixed-comparison.csv', [['route','group','seed','layers','before','after','delta','beforeMechanismDamage','afterMechanismDamage',
  'beforeNativeEvents','afterNativeEvents','beforeAlive','afterAlive','beforeKillSeconds','afterKillSeconds',
  'predictionLow','predictionMid','predictionHigh','errorAgainstMid','reproducedArchive','atLeast3000000'],
...comparison.map(row => [row.route,row.group,row.seed,row.layers,row.previous.credit,row.current.credit,row.delta,
  row.previous.mechanismDamage,row.current.mechanismDamage,JSON.stringify(row.previous.events),JSON.stringify(row.current.events),
  row.previous.aliveCount,row.current.aliveCount,row.previous.killSeconds,row.current.killSeconds,
  row.forecast?.low,row.forecast?.mid,row.forecast?.high,row.forecastError,row.baselineMatchesArchive,row.thresholdMet])]);
const admitted = comparison.filter(row => row.group !== 'curve');
const fixedSummary = Object.entries(Object.groupBy(admitted, row => row.route)).map(([route, rows]) => ({
  route, cases:rows.length, baselineReproduced:rows.filter(row => row.baselineMatchesArchive).length,
  above3000000:rows.filter(row => row.thresholdMet).length, regressed:rows.filter(row => row.delta < -0.05).length,
  lowestBefore:Math.min(...rows.map(row => row.previous.credit)), lowestAfter:Math.min(...rows.map(row => row.current.credit)),
  lowestForecast:Math.min(...rows.map(row => row.forecast.mid)), inForecastBand:rows.filter(row => row.forecastBandMet).length,
  errors: rows.map(row => ({seed:row.seed, error:row.forecastError})), ...(route==='legacy_rule_017'?{shatterCurve,
    maxArchivedEventDelta:Math.max(...rows.map(row => Math.abs(row.previous.eventDamage-row.previous.mechanismDamage))),
    maxCandidateEventDelta:Math.max(...rows.map(row => Math.abs(row.current.eventDamage-row.current.mechanismDamage)))}:{}),
}));
save('fixed-summary.json', { candidateDigest, traitDigest, formalAccepted:0, fixedSummary, protectedFiles:protectedFiles.length });

const timePairs = growth.filter(row => row.layers === 300).map(row => {
  const high = growth.find(next => next.source===row.source && next.target===row.target && next.route===row.route &&
    next.blessing===row.blessing && next.layers===300+row.layersAdded);
  assert.ok(high && row.sameHistory===high.sameHistory && row.layout===high.layout);
  const before = metrics(row);
  const after = metrics(high);
  return {major:row.major,route:row.route,blessing:row.blessing,seed:row.seed,source:row.source,
    observedLayersPer90:row.rate,layersAdded:row.layersAdded,beforeLayers:row.layers,afterLayers:high.layers, before, after,
    delta:high.credit-row.credit, hpPoolLimited:row.remaining===0||high.remaining===0 };
});
assert.equal(timePairs.length,24);
assert.equal(new Set(timePairs.map(row=>row.major)).size,11);
save('growth-pairs.json', timePairs);
csv('growth-pairs.csv',[['major','route','blessing','seed','layersPer90','layerIncrement','damage300','damageAfter','delta',
  'seconds300','secondsAfter','healing300','healingAfter','alive300','aliveAfter','controlApplications300','controlApplicationsAfter','sharedPoolCapped'],
...timePairs.map(row => [row.major,row.route,row.blessing,row.seed,row.observedLayersPer90,row.layersAdded,
  row.before.credit,row.after.credit,row.delta,row.before.seconds,row.after.seconds,row.before.healing,row.after.healing,
  row.before.aliveCount,row.after.aliveCount,JSON.stringify(row.before.controls),JSON.stringify(row.after.controls),row.hpPoolLimited])]);

save('remaining-route-detail.json', detail.map(row => ({route:row.route,major:row.major,blessing:row.blessing,group:row.group,
  seed:row.seed,source:row.source,layers:row.layers,layout:row.layout,sameHistory:row.sameHistory,
  devourAnchor:row.probe?.anchorDelta??null,...metrics(row)})));
const dupe = detail.filter(row => row.route === 'legacy_rule_022').map(row => {
  const refs = row.inheritance.flatMap(event => event.victims.map(victim => ({recipient:event.uid,victim:victim.uid})));
  const pairs = Object.groupBy(refs, ref => ref.recipient + '/' + ref.victim);
  const victims = Object.groupBy(refs, ref => ref.victim);
  const sameRecipientRepeats = Object.values(pairs).filter(references => references.length > 1);
  const sharedRecipients = Object.values(victims).filter(references => new Set(references.map(ref => ref.recipient)).size > 1);
  const nativeAttackMatches = row.inheritance.every(event => Math.abs((event.nativeMods?.atkFinal ?? 0) -
    sum(event.victims.map(victim => victim.atk))) < 1e-6);
  return { seed:row.seed,source:row.source,group:row.group,anchor:row.probe?.anchorDelta??20,credit:row.credit,
    records:row.inheritance.length,victimReferences:refs.length,uniqueVictims:Object.keys(victims).length,
    sameRecipientRepeats,sharedRecipients,nativeAttackMatches,
    devourHpRemoved:sum(row.lifecycle.filter(event=>event.kind==='devour-hp-loss').map(event=>event.hpRemoved)) };
});
save('devour-uid-review.json', {mechanicsChanged:false,observations:dupe});
console.log(JSON.stringify({candidateDigest, fixed:fixedSummary, remaining:detail.length, growthPairs:timePairs.length,
  growthMajorCount:11, devourSameRecipientRepeats:sum(dupe.map(row=>row.sameRecipientRepeats.length)),formalAccepted:0}));
