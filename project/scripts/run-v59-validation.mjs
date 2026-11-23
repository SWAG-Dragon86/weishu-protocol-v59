import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = path.join(root, 'Stronghold-Protocol');
const out = fs.mkdtempSync(path.join(root, 'results', 'v59-check-'));
const fileList = directory => fs.readdirSync(path.join(root, directory))
  .filter(name => name.endsWith('.test.mjs')).sort().map(file => path.join(directory, file));
const checks = [
  ['v54-patch', ['scripts/patch-v54-engine.mjs', '--engine', engine]],
  ['v57-patch', ['scripts/patch-v57-engine.mjs', '--engine', engine]],
  ['v58-patch', ['scripts/patch-v58-engine.mjs', '--engine', engine]],
  ['v59-patch', ['scripts/patch-v59-layers.mjs']],
  ['virtual-freeze-patch', ['upstream-adapter/bin/patch-upstream.mjs', '--repo', engine, '--apply']],
  ['evolutions-patch', ['scripts/patch-v59-evolutions.mjs', '--engine', engine]],
  ['source', ['scripts/run-v59-source-audit.mjs']],
  ['unit', ['--test', ...fileList('test'), ...fileList('upstream-adapter/test')]],
  ['native-paired', ['scripts/run-v59-native-paired.mjs', '--out', path.join(out, 'native')]],
  ['four-browser', ['scripts/run-v59-browser-coop.mjs']],
];
console.log('V5.9 validation logs: ' + out);
const results = [];
for (const [name, args] of checks) {
  const file = path.join(out, name + '.log');
  let result;
  const log = fs.openSync(file, 'wx');
  try {
    result = spawnSync(process.execPath, args, { cwd: root, stdio: ['ignore', log, log] });
  } finally {
    fs.closeSync(log);
  }
  const status = result.status ?? 1;
  results.push({ name, log: path.basename(file), status, systemError: result.error?.message });
  console.log(name + ': ' + (status === 0 ? 'ran successfully' : 'failed (exit ' + status + ')'));
  if (status !== 0 && name.endsWith('-patch')) break;
}
const success = results.length === checks.length && results.every(check => check.status === 0);
fs.writeFileSync(path.join(out, 'execution.json'), JSON.stringify({
  schema: 'weishu.v59.validation/1', success, results,
  note: 'Successful execution does not assert survival to round 30, natural 300-layer sources, or formal Boss acceptance.',
}, null, 2) + '\n');
if (!success) process.exitCode = 1;
