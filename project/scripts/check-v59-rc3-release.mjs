import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { candidateDigest, engine, rc3Balance, rc3Calibration, reportFolder, root, traitDigest } from './prepare-v59-rc1.mjs';

assert.ok(rc3Balance);
const report=path.join(root,'reports',reportFolder), pilot=path.join(root,'reports','v59-rc3');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const manifest=read(path.join(engine,'rc1-build.json'));
assert.equal(manifest.candidateDigest,candidateDigest);
const upstreamPin=fs.readFileSync(path.join(root,'Stronghold-Protocol','.yoshu-source-revision'),'utf8').trim();
assert.equal(upstreamPin,manifest.pin);
const baseManifest=read(path.join(root,'运行环境','v59-trait-v12-engine','rc1-build.json'));
const preservedRuntime=[];
for(const name of Object.keys(baseManifest.sha256)){
  if(['data/config.json','server/sim/weishuResearchEvolution.js','server/sim/content/bonds/core.js',
    'server/sim/content/bonds/regulation.js'].includes(name))continue;
  if(rc3Calibration&&name==='server/sim/content/garrisons/battle.js'){
    const original=fs.readFileSync(path.join(root,'运行环境','v59-trait-v12-engine',name),'utf8');
    assert.equal(fs.readFileSync(path.join(engine,name),'utf8'),original.replace(
      './weishu-trait-v12.mjs','./weishu-trait-v12.js'));
    preservedRuntime.push(name);
    continue;
  }
  const currentName=rc3Calibration&&name.endsWith('weishu-trait-v12.mjs')?name.replace(/mjs$/,'js'):name;
  const actual=sha(path.join(engine,currentName));
  assert.equal(actual,baseManifest.sha256[name],name);
  preservedRuntime.push(name);
}
const preservedFiles=read(path.join(root,'reports','v59-trait-v12','protected-baseline-hashes.json'));
for(const row of preservedFiles)assert.equal(sha(path.join(root,row.path)),row.expected.toLowerCase(),row.path);
function tap(file,minimum){
  if(!fs.existsSync(file))return {minimum,passed:false};
  const s=fs.readFileSync(file,'utf8');
  const get=k=>Number(s.match(new RegExp(`^# ${k} (\\d+)`,'m'))?.[1]);
  const tests=get('tests'), pass=get('pass'), fail=get('fail'), skipped=get('skipped');
  return {tests,pass,fail,skipped,passed:pass>=minimum&&pass+skipped===tests&&fail===0};
}
function browser(name){
  const file=path.join(report,name+'.log');
  if(!fs.existsSync(file))return {passed:false,state:'missing'};
  const out=fs.readFileSync(file,'utf8');
  const id=out.match(/(v59-(?:final-)?browser-[a-z0-9]+)(?:\b|["\\])/i)?.[1];
  if(!id)return {passed:false,state:'running-or-failed'};
  const resultPath=path.join('results',id,'report.json');
  if(!fs.existsSync(path.join(root,resultPath)))return {passed:false,state:'missing-report'};
  const r=read(path.join(root,resultPath));
  const rightProfile=r.rc1Digest===manifest.rcDigest&&r.traitDigest===traitDigest&&
    (name!=='browser-soak'?r.candidateDigest===candidateDigest:!r.candidateDigest||r.candidateDigest===candidateDigest);
  return {passed:r.passed===true&&rightProfile,source:resultPath,steps:r.steps.map(s=>s.name),
    observed:r.soak?.observedSeconds??null,soak:r.soak??null,error:r.error??null};
}
const regressionDetails={engineering:tap(path.join(report,'engineering.log'),339),
  upstream:tap(path.join(pilot,'upstream.log'),75),nativeRoutes:tap(path.join(pilot,'native-routes.log'),57),
  curve:tap(path.join(report,'curve-tests.log'),3)};
const soak=browser('browser-soak'), combat=browser('browser-combat');
const closing=browser('browser-closing-routes');
const optionalCommerce=tap(path.join(report,rc3Calibration?'ui-cosmetic-fixtures.log':'ui-commerce.log'),6);
const isolationFile=path.join(report,'route-isolation.log');
const routeIsolation=rc3Calibration&&fs.existsSync(isolationFile)&&
  fs.readFileSync(isolationFile,'utf8').includes('"passed":true');
const clean=path.join(report,'clean-windows.json');
const cleanWindows=fs.existsSync(clean)?read(clean):null;
const reportData={candidateDigest,traitDigest,upstreamPin,preservedRuntime,preservedFiles:preservedFiles.length,
  regression:Object.values(regressionDetails).every(s=>s.passed),regressionDetails,
  network:soak.passed&&soak.observed>=240&&combat.passed&&
    soak.steps.includes('started-a-second-four-player-match')&&combat.steps.some(s=>s.includes('shared-pool')),
  browser:{soak,combat,closing,optionalCommerce},routeIsolation,
  cleanWindows:cleanWindows?.passed===true&&cleanWindows.candidateDigest===candidateDigest&&cleanWindows.simModuleStatus===200,
  cleanWindowsEvidence:cleanWindows};
fs.writeFileSync(path.join(report,'release-checks.json'),JSON.stringify(reportData,null,2)+'\n');
console.log(JSON.stringify({regression:reportData.regression,network:reportData.network,
  cleanWindows:reportData.cleanWindows,soak:soak.observed,combat:combat.passed}));
