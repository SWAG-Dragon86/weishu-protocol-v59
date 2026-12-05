import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { candidateDigest, rc3Playtest, reportFolder, root } from './prepare-v59-rc1.mjs';

assert.ok(rc3Playtest);
const out = path.join(root, 'reports', reportFolder);
const readLog = name => fs.readFileSync(path.join(out, name + '.log'), 'utf8');
const save = (name, value) => fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(value, null, 2) + '\n');
function tap(name) {
  const lines = readLog(name).split(/\r?\n/);
  const count = key => Number(lines.find(line => line.startsWith('# ' + key + ' '))?.split(' ').at(-1));
  const result = { tests:count('tests'), pass:count('pass'), fail:count('fail'), skipped:count('skipped'),
    failures:lines.filter(line => /^\s*not ok /.test(line)).map(line => line.trim()), evidence:name + '.log' };
  assert.ok(result.tests > 0 && result.tests === result.pass + result.fail + result.skipped, name);
  return result;
}
function browser(logName, resultName) {
  const last = readLog(logName).trim().split(/\r?\n/).at(-1);
  const source = path.win32.basename(last.startsWith('{') ? JSON.parse(last).path : last);
  assert.match(source, /^v59-(?:final-browser|browser-route-choices|browser)-\w+$/);
  const report = JSON.parse(fs.readFileSync(path.join(root, 'results', source, 'report.json'), 'utf8'));
  save(resultName, report);
  return report;
}
const engineering = tap('engineering');
const upstream = tap('upstream');
const nativeRoutes = tap('native-routes');
const nativeMechanics = tap('native-mechanics');
const baseline = tap('native-mechanics-baseline');
assert.deepEqual(nativeMechanics.failures, baseline.failures);
assert.equal(nativeMechanics.tests, baseline.tests);
const coop = browser('browser-four-playtest-assets', 'browser-coop-evidence');
const boss = browser('browser-boss-flow', 'browser-boss-evidence');
const market = browser('browser-market-native', 'browser-market-evidence');
browser('browser-market', 'browser-market-original-evidence');
const steps = outcome => outcome.steps?.map(step => step.name) ?? [];
const coopSteps = steps(coop);
const bossResult = boss.steps?.find(step => step.name === 'four-browsers-observed-native-boss-outcome');
const report = {candidateDigest, formalAccepted:0,
  regression:{engineering, upstream, nativeRoutes, nativeMechanics, baseline, newNativeFailures:[]},
  browser:{
    coop:Boolean(coop.passed && ['native-battle-settled-into-round-two','reconnected-during-match',
      'all-four-received-settlement','started-a-second-four-player-match'].every(step => coopSteps.includes(step))),
    boss:boss.passed && Boolean(bossResult), bossResult:bossResult ?? null,
    market:market.passed && market.cases.every(row => row.market?.confirmedAfterReconnect && row.marketBattle?.nativeFieldAndSnapshots),
    actualFourDeviceSession:false,
  },
  temporaryArt:true, legacyEconomyTests:'Two stock upstream economy assertions are already red on the unchanged RC3 baseline.',
};
save('release-checks', report);
console.log(JSON.stringify(report));
