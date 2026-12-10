import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';

assert.ok(!['--rc3-playtest','--rc3-human-playtest'].some(flag=>process.argv.includes(flag)),
  'The internal playtest has its own research results and cannot enter formal acceptance');
import { engine, root, rc3Balance, rc3Pilot, rc3Calibration, rc3Convergence, reportFolder, candidateDigest, traitDigest, prepareRc1 } from './prepare-v59-rc1.mjs';

assert.ok(rc3Balance&&!rc3Pilot,'Use --rc3-final-balance');
const report=path.join(root,'reports',reportFolder);
const load=filename=>JSON.parse(fs.readFileSync(filename,'utf8'));
const sha=filename=>createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
const approvalFile=path.join(report,'approval.json');
const pack=load(approvalFile);
const approvalPackageSha256=sha(approvalFile);
const evidenceFile=path.join(report,'validation.json');
const evidence=load(evidenceFile);
const runtimeManifest=path.join(engine,'rc1-build.json');
if(!fs.existsSync(runtimeManifest))prepareRc1();
const manifest=load(runtimeManifest);
for(const row of [pack,evidence,manifest]){
  assert.equal(row.candidateDigest,candidateDigest,'Candidate changed');
  assert.equal(row.traitDigest,traitDigest,'Trait profile changed');
}
for(const [file,digest] of Object.entries(manifest.sha256))assert.equal(sha(path.join(engine,file)),digest,file);
assert.equal(sha(runtimeManifest),pack.runtimeManifestSha256,'Runtime manifest changed');
assert.equal(sha(evidenceFile),pack.technicalEvidenceSha256,'Evidence changed');
const trusted=Object.entries(evidence.technical).filter(([,passed])=>passed!==true).map(([name])=>name);
assert.deepEqual(pack.bossBlockers,trusted);
const file=process.argv.find(arg=>arg.startsWith('--approval='))?.slice('--approval='.length);
const emit=o=>console.log(JSON.stringify(o,null,2));
if(!file){
  emit({status:trusted.length?'BLOCKED_BY_TECHNICAL_GATES':'AWAITING_USER_APPROVAL',
    candidateDigest,approvalPackageSha256,formalAccepted:0,blockers:trusted});
  process.exit(0);
}
const receipt=load(path.resolve(file));
assert.ok(receipt.schema==='weishu.v59.rc3.user-approval/1'&&receipt.decision==='APPROVED'&&
  receipt.candidateDigest===candidateDigest&&receipt.approvalPackageSha256===approvalPackageSha256&&
  receipt.technicalEvidenceSha256===pack.technicalEvidenceSha256&&
  typeof receipt.reference==='string'&&receipt.reference.trim().length>0,'An explicit approval for this exact candidate is required');
assert.deepEqual(receipt.approvedIds?.slice().sort(),pack.approvals.map(r=>r.id).sort(),'The approved ID list must match the package');
assert.deepEqual(trusted,[],'Technical gates still open');
const baseline=evidence.freshNatural.find(run=>run.expected?.intent?.length===4);
assert.ok(baseline,'No native natural-running seed met the technical gates');
const tag='v59-rc3-reviewed-'+randomUUID().slice(0,8);
const env={...process.env,WEISHU_RC1_TARGETS:JSON.stringify(baseline.expected.intent)};
if(baseline.expected.blessing)env.WEISHU_RC3_YAN_BLESSING=baseline.expected.blessing;
function execute(args){
  const child=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit',env});
  if(child.error)throw child.error;
  assert.equal(child.status,0,args.join(' '));
}
const out=path.join(root,'results',tag);
const profileFlag=rc3Convergence?'--rc3-convergence':rc3Calibration?'--rc3-calibration':'--rc3-final-balance';
execute(['scripts/run-v59-rc1.mjs','natural',profileFlag,'--seed-list',String(baseline.seed),
  '--research-roster='+baseline.expected.strategy,'--out',out,
  ...(baseline.expected.routes??(baseline.expected.route?[baseline.expected.route]:[]))
    .flatMap(route=>['--research-choice',route])]);
execute(['scripts/report-v59-rc1.mjs',profileFlag,'--fresh-result='+tag]);
const result=load(path.join(report,'admission-'+tag+'.json'));
assert.equal(result.runs.length,1);
const run=result.runs[0];
const pass=run.technicallyAdmitted&&run.technicalBossPassed&&run.native&&run.boss?.valid&&
  run.boss.normalized===null&&run.boss.pool===12000000&&run.boss.seconds<=60&&
  run.boss.playerDamage>=3000000&&run.boss.unexplainedDamage<.01;
const verdict={status:pass?'FORMAL_ACCEPTED':'FORMAL_FAILED',candidateDigest,traitDigest,formalAccepted:pass?1:0,
  approvalReference:receipt.reference,approvedIds:receipt.approvedIds,approvalPackageSha256,
  technicalEvidenceSha256:pack.technicalEvidenceSha256,
  naturalRun:run};
fs.writeFileSync(path.join(out,'acceptance.json'),JSON.stringify(verdict,null,2)+'\n',{flag:'wx'});
emit(verdict);
if(!pass)process.exitCode=1;
