import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { auditSSOT } from '../src/ssot.mjs';

const { values } = parseArgs({ options:{
  approval:{ type:'string' }, verify:{ type:'boolean' }, trial:{ type:'boolean' }, out:{ type:'string' },
  preflight:{ type:'boolean' }, 'upper-study':{ type:'boolean' },
} });
assert.equal([values.approval,values.verify,values.trial,values.preflight,values['upper-study']].filter(Boolean).length,1,
  'Use --verify, --preflight, --trial, --upper-study or --approval <user-decision.json>');

const root = fileURLToPath(new URL('../',import.meta.url));
const script = fileURLToPath(new URL('./run-v59-native-paired.mjs',import.meta.url));
const mode = values.approval ? 'formal' : values.verify ? 'verify' : 'trial';
const args = [script,'--seed-list','20261127','--rounds','50','--bridge-only','--mature-bridge','--reuse-gear',
  '--adaptive-rosters','--adapt-layout','--historical-operators','--approved-loadouts',
  '--acceptance',mode];
if (values.approval) args.push('--approval',values.approval);
if (values['upper-study']) args.push('--upper-study');
const pipeline = Boolean(values.approval || values.preflight);
let out;
if (pipeline) {
  out = values.out ? path.resolve(values.out) : fs.mkdtempSync(path.join(root,'results','v59-first-boss-'));
  if (values.out) fs.mkdirSync(out);
  args.push('--out',out,'--reserved-out');
} else if (values.out) args.push('--out',values.out);
const run = spawnSync(process.execPath,args,{ stdio:'inherit' });
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;

if (pipeline) {
  const read = file => JSON.parse(fs.readFileSync(path.join(out,file),'utf8'));
  const child = fs.existsSync(path.join(out,'summary.json')) ? read('summary.json') : null;
  const summary = child?.summary?.[0];
  const ledgerName = summary && summary.seed + '-' + summary.policy + '.json';
  const ledger = ledgerName ? read(ledgerName) : null;
  const suites = [
    ['engineering',[...['test','upstream-adapter/test'].flatMap(folder =>
      fs.readdirSync(path.join(root,folder)).filter(name => name.endsWith('.test.mjs')).map(name => folder + '/' + name))]],
    ['upstream',['Stronghold-Protocol/test/match/clientCombat.test.js','Stronghold-Protocol/test/match/layercap.test.js',
      'Stronghold-Protocol/test/match/watch-bonds.test.js','Stronghold-Protocol/test/ui/watch-bonds.test.js']],
    ['native-routes',['Stronghold-Protocol/test/bonds/regulation.test.js',
      'Stronghold-Protocol/test/sim/feedback3-ulpia-move.test.js','Stronghold-Protocol/test/sim/feedback5-cb3-pins.test.js']],
  ];
  const logs = [];
  if (values.preflight || run.status === 0) for (const [name,files] of suites) {
    const logName = name + '.log';
    const fd = fs.openSync(path.join(out,logName),'wx');
    let result;
    try {
      result = spawnSync(process.execPath,['--test',...files],{ cwd:root,stdio:['ignore',fd,fd] });
    } finally { fs.closeSync(fd); }
    if (result.error) throw result.error;
    const lines = fs.readFileSync(path.join(out,logName),'utf8');
    const field = key => Number(lines.match(new RegExp('^# ' + key + ' (\\d+)','m'))?.[1] ?? NaN);
    const tests = field('tests'), pass = field('pass'), fail = field('fail'), skipped = field('skipped');
    logs.push({ name,logName,tests,pass,fail,skipped,passed:result.status === 0 && tests > 0 && pass === tests && fail === 0 && skipped === 0 });
  }
  const approved = mode === 'formal' && ledger?.bossAcceptance?.approvalIdsValidated === 190;
  const ssot = auditSSOT(root);
  const passed = run.status === 0 && summary?.bossGatePassed === true && ssot.ok &&
    logs.length === suites.length && logs.every(log => log.passed);
  const accepted = approved && passed;
  const output = { schema:'weishu.v59.formal-boss-acceptance/2',
    status:accepted ? 'FORMAL_ACCEPTED' : passed ? 'PREFLIGHT_PASSED' : 'FAILED',
    formalBossTrials:Number(ledger?.formalBossTrials ?? 0), formalBossAccepted:Number(accepted),
    approvalDigest:ledger?.bossAcceptance?.digest ?? null,
    approvalReference:approved ? ledger.bossAcceptance.approvalReference : null,
    ledger:ledgerName ?? null, engineExit:run.status, regressions:logs, ssot,
    boss:ledger?.bossAcceptance ? {
      phase:ledger.bossAcceptance.endState, gameSeconds:ledger.bossAcceptance.seconds,
      maxHp:ledger.bossAcceptance.maxHp, damage:ledger.bossAcceptance.damage, share:ledger.bossAcceptance.share,
    } : null };
  fs.writeFileSync(path.join(out,'acceptance.json'),JSON.stringify(output,null,2) + '\n',{ flag:'wx' });
  console.log(JSON.stringify({ output:out,status:output.status,formalBossAccepted:output.formalBossAccepted,
    regressions:logs.map(({ name,pass,tests }) => ({ name,pass,tests })) }));
  process.exitCode = Number(!passed || mode === 'formal' && !accepted);
}
