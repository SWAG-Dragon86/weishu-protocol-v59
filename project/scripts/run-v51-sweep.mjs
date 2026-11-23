#!/usr/bin/env node
/** 60*14 native experiments + 2*14 ATK sensitivity, resumable; no proxy results. */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {PIN,PROFILES,SEEDS,ROUTES,buildJobs,buildPlanRows,validateNativeBatch,summarizeRows} from '../src/v51-grid.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const flag=k=>args.includes(k);
const val=k=>flag(k)?args[args.indexOf(k)+1]:null;
const out=path.resolve(val('--out')??path.join(ROOT,'results','v51'));
const planOnly=flag('--plan');const repo=val('--repo');
const maxJobs=val('--limit-jobs')?Number(val('--limit-jobs')):Infinity;
if(!(maxJobs>=1||maxJobs===Infinity))throw new Error('invalid --limit-jobs');
fs.mkdirSync(out,{recursive:true});
const save=(name,data)=>fs.writeFileSync(path.join(out,name),JSON.stringify(data,null,2)+'\n');
const csv=(name,rows)=>{const cols=[...new Set(rows.flatMap(x=>Object.keys(x)))];const q=x=>'"'+String(x===null||x===undefined?'':typeof x==='object'?JSON.stringify(x):x).replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,name),[cols.join(','),...rows.map(r=>cols.map(k=>q(r[k])).join(','))].join('\n')+'\n');};
const jobs=buildJobs();const plan=buildPlanRows();
const manifest={version:'V5.1',status:'RESEARCH_ONLY',pinnedRevision:PIN,engine:'Stronghold-Protocol Battle.js',
 mainBatches:PROFILES.length*SEEDS.length,mainBattles:PROFILES.length*SEEDS.length*14,
 attributeExtraBatches:2,attributeExtraBattles:28,totalPlanned:plan.length,
 ignoreLeaksForNumericSelection:true,ignoreLeaksDoesNotAlterBattle:true,
 allElite:true,equipment:'16 experimental gold, economy not audited',
 routeParameters:PROFILES,seeds:SEEDS,
 warnings:['No auto-finalization or canonical write','Uniform ATK sensitivity is not approved 300-layer stat growth',
 'One-Team versus full four-player Boss HP','Formal balance requires verified economy and custom elite stats']};
save('V5.1_测试方案与参数.json',manifest);
csv('V5.1_全部测试任务_待执行.csv',plan);
if(planOnly){save('V5.1_实际运行状态.json',{status:'PLAN_ONLY',executedBattles:0,plannedBattles:plan.length,nativeExecuted:false,formalAccepted:0});console.log('[V5.1] 方案已生成：840场参数扫描 + 28场额外属性敏感度；原生战斗未执行');process.exit(0);}
if(!repo||!fs.existsSync(path.join(repo,'server','sim','Battle.js'))){
  save('V5.1_实际运行状态.json',{status:'BLOCKED_ENGINE_NOT_FOUND',executedBattles:0,plannedBattles:plan.length,nativeExecuted:false,formalAccepted:0});
  console.error('[BLOCKED] --repo must reference the previously patched pinned Stronghold-Protocol repository');process.exit(2);
}
const gear=path.join(ROOT,'upstream-adapter','data','V4.3_候选装备_研究用途.json');
const runner=path.join(ROOT,'upstream-adapter','bin','run-native-v51.mjs');
const pending=path.join(out,'experiments');fs.mkdirSync(pending,{recursive:true});
const all=[];const jobStatus=[];let errors=0;let attempted=0;let resumed=0;
const rowsFilename='V4.3_原生14场候选装备探索结果.json';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fingerprint=hash({runner:fs.readFileSync(runner,'utf8'),grid:fs.readFileSync(path.join(ROOT,'src','v51-grid.mjs'),'utf8'),
  sourceFiles:['server/sim/Battle.js','server/sim/units.js','server/sim/attack/effects.js','server/sim/attack/hit.js','server/sim/content/bosses.js','server/sim/simdata.js','data/chess.json','data/items.json','data/bosses.json','data/versions/act1autochess/chess.json','data/versions/act2autochess-v2_1/chess.json']
    .map(rel=>{const f=path.join(repo,rel);return {rel,sha256:fs.existsSync(f)?createHash('sha256').update(fs.readFileSync(f)).digest('hex'):null};})});
for(const job of jobs){
  if(attempted>=maxJobs)break;
  const profile=PROFILES.find(x=>x.id===job.profile);
  if(!profile)throw new Error('missing profile');
  const exp={name:job.profile,status:'仅研究候选，不能定稿',break:profile.break,eternal:profile.eternal,virtualFreeze:profile.virtualFreeze};
  const signature=hash({job,exp,gear:fs.readFileSync(gear,'utf8'),pin:PIN,sourceAndRunner:fingerprint});
  const jobDir=path.join(pending,job.id);fs.mkdirSync(jobDir,{recursive:true});
  const resultFile=path.join(jobDir,rowsFilename);
  const metaFile=path.join(jobDir,'v51-job-meta.json');
  let records=null;let cached=false;
  if(fs.existsSync(metaFile)&&fs.existsSync(resultFile)){
    try{const meta=JSON.parse(fs.readFileSync(metaFile,'utf8'));
      if(meta.signature===signature && meta.exitCode===0){records=JSON.parse(fs.readFileSync(resultFile,'utf8'));validateNativeBatch(records,{seed:job.seed,profile:job.profile,atkScale:job.atkScale});cached=true;}
    }catch{records=null;cached=false;}
  }
  if(!cached){
    // Always overwrite a failed/partial batch; do not mix outputs from different configurations.
    const expPath=path.join(jobDir,'v51-experiment.json');fs.writeFileSync(expPath,JSON.stringify(exp,null,2)+'\n');
    const child=spawnSync(process.execPath,[runner,'--repo',repo,'--run','--seed',String(job.seed),
      '--scenario',job.id,'--experiment-file',expPath,'--gear-file',gear,'--out',jobDir,'--atk-scale',String(job.atkScale),'--compact'],
      {cwd:ROOT,encoding:'utf8',timeout:10*60*1000,maxBuffer:8_000_000});
    fs.writeFileSync(path.join(jobDir,'v51-console.log'),(child.stdout||'')+(child.stderr||''));
    const code=child.status??98;
    try{if(code===0&&fs.existsSync(resultFile)){
      records=JSON.parse(fs.readFileSync(resultFile,'utf8'));
      validateNativeBatch(records,{seed:job.seed,profile:job.profile,atkScale:job.atkScale});
    } else throw new Error(child.error?.message??`native subprocess exit=${code}`);
      saveJob({signature,exitCode:0,verified:true});
    }catch(e){records=null;errors++;saveJob({signature,exitCode:code,verified:false,reason:String(e)});console.error(`[FAILED] ${job.id}: ${e}`);}
    function saveJob(x){fs.writeFileSync(metaFile,JSON.stringify({job,...x},null,2)+'\n');}
  } else resumed++;
  attempted++;
  if(records)for(const r of records){all.push({jobId:job.id,kind:job.kind,profile:job.profile,seed:job.seed,atkScale:job.atkScale,
    bossId:r.bossId,boss:r.name,route:r.route,share:r.share,bossDamage:r.damage,bossHp:r.totalBossHp,
    routeExtraDamage:r.routeExtraDamage,freezeCoveragePct:r.freezeCoveragePct,
    breaks:r.breakFrozen,deathCount:r.deaths,leaks:r.leaks,survivors:r.survivors,
    bossCannotActSamples:r.nativeFrozenCannotActSamples,engineErrors:r.upstreamErrorCount,
    nativeDamageLedgerByActor:r.nativeDamageLedgerByActor,perOperatorBossDamage:r.perOperatorBossDamage,
    formalAccepted:false,engineStatus:r.execStatus});}
  jobStatus.push({id:job.id,kind:job.kind,profile:job.profile,seed:job.seed,atkScale:job.atkScale,
    success:!!records,verifiedRows:records?.length??0,reusedCached:cached});
  // Save checkpoint on each completed native batch to survive an interrupted run.
  const summarize=()=>{
    const checked=all.filter(r=>r.kind==='sweep');
    const stats=summarizeRows(checked);
    const status={version:'V5.1',state:attempted===jobs.length&&errors===0?'COMPLETED':errors?'PARTIAL_ERRORS':'RUNNING',
      attemptedBatches:attempted,totalBatches:jobs.length,plannedBattles:plan.length,executedBattles:all.length,
      baselineNativeExperiments:checked.length,attributeNativeExperiments:all.filter(x=>x.kind==='attribute').length,
      errors,resumedBatches:resumed,allNativeCompleted:all.length===plan.length&&errors===0,
      formalAccepted:0,pinnedSource:PIN,sourceAndRunnerFingerprint:fingerprint,leaksScoringEnabled:false,parameterSetsApproved:false,economyApproved:false};
    save('V5.1_实际运行状态.json',status);
    save('V5.1_数值搜索统计.json',stats);
    save('V5.1_批次执行状态.json',jobStatus);
    csv('V5.1_已完成逐场摘要.csv',all.map(({nativeDamageLedgerByActor,perOperatorBossDamage,...rest})=>rest));
    return status;
  };
  const s=summarize();
  console.log(`[V5.1] ${attempted}/${jobs.length} batches, ${s.executedBattles}/${plan.length} battles; ${cached?'reused':'ran'} ${job.id}`);
}
const done=JSON.parse(fs.readFileSync(path.join(out,'V5.1_实际运行状态.json'),'utf8'));
if(done.allNativeCompleted){
 const allSummaries=JSON.parse(fs.readFileSync(path.join(out,'V5.1_数值搜索统计.json'),'utf8'));
 const report=['# V5.1 原生战斗数值扫描','',`已完成 ${done.executedBattles}/${done.plannedBattles} 场，失败批次 ${done.errors}。`,
 '','## 输出说明','以下系数仅供研究，不写回V5.0唯一数据源。漏怪不作为本轮数值评分条件，但完整保留记录。',
 ...ROUTES.map(route=>{const p=allSummaries.choices[route];return `- ${route}：${p?`候选 ${p.profile}，35场最低${p.minShare.toFixed(2)}%，均值${p.meanShare.toFixed(2)}%`:'暂无满足五种种子七Boss全部25%的方案'}`}),
 '', '正式验收：0/14。仍缺300层自定义卡牌、装备获取经济与Boss成长。'];
 fs.writeFileSync(path.join(out,'V5.1_实验结论_非正式定稿.md'),report.join('\n')+'\n');
}
if(errors|| (attempted===jobs.length&&all.length!==plan.length))process.exitCode=4;
