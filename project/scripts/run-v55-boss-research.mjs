#!/usr/bin/env node
/** V5.5 P2 native Battle 60s x7 bosses x2 Kjerag routes. Research only: predefined
 * gold skills/modules and experimental gear; explicitly independent of P1 economy paths.
 * Preserves all native damage mechanics and does not edit approved data.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {COEFFICIENTS,BUILDS,validateBatch} from '../src/v52-grid.mjs';
const argv=process.argv.slice(2);const arg=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const engine=path.resolve(arg('--engine',''));const out=path.resolve(arg('--out',path.join(root,'results/v55-p1p2')));
const n=Number(arg('--seeds','2'));
const PIN='55f528e9fc4872388360ee85e13eca8594856204';
if(!Number.isInteger(n)||n<1||n>10)throw Error('P2 seeds must be 1..10');
fs.mkdirSync(out,{recursive:true});
const write=(name,x)=>fs.writeFileSync(path.join(out,name),JSON.stringify(x,null,2)+'\n');
const file=path.join(engine,'server/sim/Battle.js');
const revision=fs.existsSync(path.join(engine,'.git'))?(()=>{try{return execFileSync('git',['-C',engine,'rev-parse','HEAD'],{encoding:'utf8'}).trim()}catch{return null}})():null;
const marker=path.join(engine,'.yoshu-source-revision');
if(!fs.existsSync(file)||(revision??(fs.existsSync(marker)?fs.readFileSync(marker,'utf8').trim():null))!==PIN)throw Error('P2 pinned native Battle unavailable');
const {auditSSOT}=await import('../src/ssot.mjs');
assert.ok(auditSSOT(root,{checkLock:true}).ok,'V5.0 canonical data drift');
const build=BUILDS.find(x=>x.id==='B0_REF');
assert.ok(build,'V5.2 preserved candidate build missing');
const testRunner=path.join(root,'upstream-adapter/bin/run-native-v52.mjs');
const gear=path.join(root,'upstream-adapter/data/V4.3_候选装备_研究用途.json');
const buildPath=path.join(out,'V5.5_P2_参考构筑_研究限定.json');
const experimentPath=path.join(out,'V5.5_P2_候选数值_研究限定.json');
write('V5.5_P2_参考构筑_研究限定.json',build);
write('V5.5_P2_候选数值_研究限定.json',{name:'V5.5_P2_ONLY_NOT_OFFICIAL',status:'RESEARCH_CANDIDATE',...COEFFICIENTS});
const errors=[],runs=[],started=Date.now();
for(let i=0;i<n;i++){
 const seed=20261119+i,dir=path.join(out,'V5.5_P2_原生战斗_'+seed);
 fs.mkdirSync(dir,{recursive:true});
 const options=[testRunner,'--run','--repo',engine,'--out',dir,'--seed',String(seed),
  '--layer','300','--scenario',`V55_BOSS_${seed}`,'--experiment-file',experimentPath,'--gear-file',gear,
  '--build-config-file',buildPath,'--formation-variant',build.formationVariant,'--atk-scale','1','--compact',
  '--seconds-game','60'];
 const cmd=spawnSync(process.execPath,options,{encoding:'utf8',cwd:root,timeout:10*60*1000,maxBuffer:3_000_000});
 fs.writeFileSync(path.join(dir,'V5.5_P2_子进程stdout.log'),String(cmd.stdout??''));
 fs.writeFileSync(path.join(dir,'V5.5_P2_子进程stderr.log'),String(cmd.stderr??''));
 const result=path.join(dir,'V4.3_原生14场候选装备探索结果.json');
 try{
  if(cmd.error||cmd.status!==0||!fs.existsSync(result))throw Error(`native Battle exited ${cmd.status}; ${cmd.error||cmd.stderr?.slice(-900)||''}`);
  const data=JSON.parse(fs.readFileSync(result,'utf8'));
  validateBatch(data,{seed,layer:300,buildId:build.id,atkScale:1});
  for(const v of data)if(v.upstreamErrorCount!==0||v.formalAccepted!==false)throw Error('Native results invalid');
  runs.push({seed,success:true,battles:data});
  console.log(`[V5.5 P2] ${i+1}/${n} native Battle 14/14 PASS (research-only)`);
 }catch(e){errors.push({seed,error:String(e?.stack||e),stdoutTail:String(cmd.stdout??'').slice(-1200),stderrTail:String(cmd.stderr??'').slice(-1200)});
  console.error(`[V5.5 P2] seed ${seed} FAILED: ${e}`);break;}
}
const flat=runs.flatMap(x=>x.battles);
const grouped=[];
for(const route of ['破冰','永冻'])for(const bossId of ['boss_1','boss_2','boss_3','boss_4','boss_5','boss_6','boss_7']){
 const a=flat.filter(x=>x.route===route&&x.bossId===bossId);
 grouped.push({route,bossId,count:a.length,pass25:a.filter(x=>x.share>=25).length,
  meanShare:a.length?a.reduce((s,x)=>s+x.share,0)/a.length:null,
  worstShare:a.length?Math.min(...a.map(x=>x.share)):null,
  hitCapCount:a.reduce((s,x)=>s+(x.hitCapAudit?.total||0),0),
  allGolden:a.every(x=>x.allGolden===true),allModules:a.every(x=>x.allModules===true),
  gearRuntimeMatched:a.every(x=>x.gearRuntimeMatched===true),economicProvenanceVerified:false,
  formalAcceptance:false});
}
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const report={schema:'weishu.v55.p2.native-boss-research/1',pin:PIN,
 success:errors.length===0&&runs.length===n,plannedSeeds:n,completedSeeds:runs.length,plannedNativeBattles:14*n,
 completedNativeBattles:flat.length,realNativeBattleCount:flat.length,FakeBattleCount:0,
 injectedBattleLayers:300,goldUnitsPredefined:8,moduleLoadoutsPredefined:8,equipmentLoadoutsExperimental:true,
 approvedPlayerEconomyProvenance:false,approved22RouteImplementation:false,approvedV50EconomyCurve:false,
 BossGrowth:'Fixed upstream ABYSS stats, NO 300-stack boss growth verified',
 formal25PercentAcceptanceCount:0,pass25Research:flat.filter(x=>x.share>=25).length,
 lockedSSOT:sha(path.join(root,'data/rules.json')),
 grouped,errors,elapsedMs:Date.now()-started,
 limitations:['This is a REAL native Battle simulation, with artificially assembled eight-golden teams and candidate equipment.',
 'There is no end-to-end linkage between the natural Match economy and each 300-layer Boss battle.',
 'Two custom Kjerag route coefficients and all experimental equipment remain unapproved candidate parameters.',
 'The stage is 60 GAME seconds against four-player shared HP from the upstream ABYSS table, no verified scaling at layer 300.',
 'A research share >=25% does not constitute formal acceptance; no natural 300-stack progression has been demonstrated.']};
write('V5.5_P2_300层Boss研究审计.json',report);
write('V5.5_P2_执行状态.json',{success:report.success,plannedNative:14*n,completedNative:flat.length,
 formalAccepted:0,errors:errors.length,bossEngine:'UPSTREAM_NATIVE_BATTLE',economicProvenance:false});
if(!report.success)process.exitCode=7;
