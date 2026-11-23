#!/usr/bin/env node
/** V5.2.2 ATK-only 28 original Battle.js battles. Restart-safe. */
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {PIN,BUILDS,COEFFICIENTS,buildJobs,planRows,assertPlan,candidateFor,validateBatch,summarize} from '../src/v521-grid.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');const args=process.argv.slice(2);
const opt=k=>{const n=args.indexOf(k);return n>=0?args[n+1]:null};const flag=k=>args.includes(k);
const out=path.resolve(opt('--out')||path.join(root,'results','v522'));fs.mkdirSync(out,{recursive:true});
const save=(name,x)=>fs.writeFileSync(path.join(out,name),JSON.stringify(x,null,2)+'\n');
function csv(name,rows){const cols=[...new Set(rows.flatMap(r=>Object.keys(r)))];const q=x=>'"'+String(x===undefined||x===null?'':typeof x==='object'?JSON.stringify(x):x).replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,name),[cols.join(','),...rows.map(r=>cols.map(c=>q(r[c])).join(','))].join('\n')+'\n')}
const hash=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
assertPlan();const jobs=buildJobs().filter(j=>j.kind==='attribute-repair');const count={batches:2,attributeRepair:28,native:28,priorCompleted:1050,combinedIfPassed:1078,formal:0};const limit=opt('--limit-jobs')?Number(opt('--limit-jobs')):Infinity;
if(!(limit>=1||limit===Infinity))throw Error('invalid --limit-jobs');
const manifest={version:'V5.2.2',status:'ATK_ONLY_RESEARCH_UNAPPROVED',sourceRevision:PIN,planned:count,priorCompletedNative:1050,newBattles:28,neverReexecuteOldJobs:true,
  coefficients:COEFFICIENTS,builds:BUILDS,seeds:[20261117,20261118,20261119,20261120,20261121],
  bossGrowth:'UNCHANGED RAW ABYSS/skill stats at 200/300/500; not a 500-layer official comparison',
  allEightGold:true,allModules:true,allEquipmentExperimental:true,ignoreLeaksInScoring:true,
  forbiddenAutoFinalization:true,
  warnings:['Only the two failed ATK batches are scheduled. Prior 910 V5.2 runs and 140 V5.2.1 gear runs are preserved.',
   'The earlier 30 economy fixtures remain synthetic; no new real economic simulation is claimed.',
   'The 28 ATK checks are at 300 with unchanged raw ABYSS bosses; they do not test 500-layer boss growth.',
   'No user-approved numeric coefficients or economic equipment provenance; formal acceptance remains zero.']};
save('V5.2.2_增量测试方案与限制.json',manifest);csv('V5.2.2_28场原生补测任务.csv',planRows().filter(j=>j.kind==='attribute-repair'));
if(flag('--plan')){save('V5.2.2_计划生成状态.json',{mode:'PLAN_ONLY',plannedNative:28,executedNativeNow:0,formalAccepted:0});console.log('[PLAN] Only 28 ATK native battles will run; prior 1050 successful V5.2 and V5.2.1 battles are preserved separately.');process.exit(0)}
const repo=opt('--repo');if(!repo||!fs.existsSync(path.join(repo,'server','sim','Battle.js'))){
 save('V5.2.2_实际执行状态.json',{mode:'BLOCKED_PINNED_ENGINE_MISSING',plannedNative:28,executedNative:0,formalAccepted:0});console.error('[BLOCKED] Use --repo with your pinned, patched Stronghold-Protocol checkout');process.exit(2)
}
const gear=JSON.parse(fs.readFileSync(path.join(root,'upstream-adapter/data/V4.3_候选装备_研究用途.json'),'utf8'));
const runner=path.join(root,'upstream-adapter/bin/run-native-v52.mjs');
const files=['server/sim/Battle.js','server/sim/units.js','server/sim/attack/health.js','server/sim/attack/hit.js',
  'server/sim/attack/effects.js','server/sim/content/bosses.js','server/sim/simdata.js',
  'data/chess.json','data/items.json','data/bosses.json','data/versions/act1autochess/chess.json',
  'data/versions/act2autochess-v2_1/chess.json'];
const fingerprint=hash({runner:hash(fs.readFileSync(runner)),grid:hash(fs.readFileSync(path.join(root,'src/v521-grid.mjs'))),
 source:files.map(rel=>({rel,sha:fs.existsSync(path.join(repo,rel))?hash(fs.readFileSync(path.join(repo,rel))):null}))});
const dir=path.join(out,'native-batches');fs.mkdirSync(dir,{recursive:true});
let all=[],batchStatus=[],counted=0,errors=0,resumed=0;
function checkpoint(){
 const summary=summarize(all); const actual={version:'V5.2.2',status:counted===jobs.length&&errors===0?'COMPLETED':errors?'PARTIAL_ERROR':'RUNNING',
  plannedBatches:2,attemptedBatches:counted,nativeBattlesPlanned:28,nativeBattlesExecuted:all.length,
  buildBattles:all.filter(r=>r.kind==='construction-extension').length,layerBattles:0,
  attributeBattles:all.filter(r=>r.kind==='attribute-repair').length,errors,resumed,
  allNativeComplete:all.length===28&&errors===0,sourceFingerprint:fingerprint,formalAccepted:0,
  approvedEconomy:false,approvedBoss500Growth:false,approvedCandidateCoefficients:false,leaksScored:false};
 save('V5.2.2_实际执行状态.json',actual);save('V5.2.2_批次状态.json',batchStatus);save('V5.2.2_构筑与层数统计.json',summary);
 const trim=all.map(({attackAudit,hitCapAudit,...rest})=>({...rest,attributeChangedCount:attackAudit.changedCount,
  hitCapCount:hitCapAudit.total,breakHitCaps:hitCapAudit.break,eternalHitCaps:hitCapAudit.eternal,hitCapRaw:hitCapAudit.cancelledRaw}));
 csv('V5.2.2_逐场结果.csv',trim);
 return actual;
}
for(const j of jobs){if(counted>=limit)break;
 const build=candidateFor(j.buildId),p=path.join(dir,j.id);fs.mkdirSync(p,{recursive:true});
 const exp={name:'V52_P02_BREAK_P10_ETERNAL',status:'RESEARCH_ONLY',...COEFFICIENTS};
 const s=hash({j,build,exp,fingerprint,gear});
 const fExp=path.join(p,'v522-experiment.json'),fBuild=path.join(p,'v522-build.json'),fRes=path.join(p,'V4.3_原生14场候选装备探索结果.json'),fMeta=path.join(p,'v522-batch-meta.json');
 let rows=null,cache=false;
 if(fs.existsSync(fMeta)&&fs.existsSync(fRes))try{
  const old=JSON.parse(fs.readFileSync(fMeta,'utf8'));
  if(old.signature===s&&old.exitCode===0){const r=JSON.parse(fs.readFileSync(fRes,'utf8'));validateBatch(r,j);rows=r;cache=true;resumed++}
 }catch{}
 if(!cache){fs.writeFileSync(fExp,JSON.stringify(exp,null,2));fs.writeFileSync(fBuild,JSON.stringify(build,null,2));
  const command=[runner,'--run','--repo',repo,'--out',p,'--seed',String(j.seed),'--layer',String(j.layer),
  '--scenario',j.id,'--experiment-file',fExp,'--gear-file',path.join(root,'upstream-adapter/data/V4.3_候选装备_研究用途.json'),
  '--build-config-file',fBuild,'--formation-variant',build.formationVariant,'--atk-scale',String(j.atkScale),'--compact'];
  const child=spawnSync(process.execPath,command,{cwd:root,encoding:'utf8',timeout:10*60*1000,maxBuffer:9_000_000});
  fs.writeFileSync(path.join(p,'v522-native.log'),String(child.stdout||'')+'\n'+String(child.stderr||''));
  try{
   if(child.status!==0||!fs.existsSync(fRes))throw Error(`native exit ${child.status??'NULL'} ${child.error??''}`);
   rows=JSON.parse(fs.readFileSync(fRes,'utf8'));validateBatch(rows,j);
   fs.writeFileSync(fMeta,JSON.stringify({job:j,signature:s,verified:true,exitCode:0},null,2));
  }catch(e){errors++;rows=null;fs.writeFileSync(fMeta,JSON.stringify({job:j,signature:s,verified:false,exitCode:child.status??98,error:String(e)},null,2));console.error('[FAILED]',j.id,String(e));}
 }
 if(rows)for(const r of rows)all.push({id:j.id,kind:j.kind,buildId:j.buildId,layer:j.layer,seed:j.seed,atkScale:j.atkScale,
 bossId:r.bossId,boss:r.name,route:r.route,share:r.share,damage:r.damage,
 routeExtraDamage:r.routeExtraDamage,breakCount:r.breakFrozen,freezeCoveragePct:r.freezeCoveragePct,
 deaths:r.deaths,leaks:r.leaks,engineErrors:r.upstreamErrorCount,attackAudit:r.attackAudit,hitCapAudit:r.hitCapAudit,
 formalAccepted:false});
 counted++;batchStatus.push({id:j.id,kind:j.kind,verified:!!rows,reusedCache:cache});
 const x=checkpoint();console.log(`[V5.2.2] ${counted}/2 batches; ${x.nativeBattlesExecuted}/28 native battles; ${cache?'CACHE':'RUN'} ${j.id}`);
}
const final=checkpoint();if(final.allNativeComplete){
 const stats=JSON.parse(fs.readFileSync(path.join(out,'V5.2.2_构筑与层数统计.json'),'utf8'));
 const note=['# V5.2.2增量原生实验（仅研究）','',`实际执行 ${final.nativeBattlesExecuted}/28 场原生战斗；引擎/验证失败批次 ${final.errors}。`,
  '','所有配置维持固定的原版Boss ABYSS属性。层数200/300/500比较不能推导正式无尽Boss难度。',
  '本轮仅补跑两组攻击力实验。两组装备交换140场已经在V5.2.1取得真实结果并归档。',
  '','|实验|构筑|层数|路线|场数|平均削血(%)|最低削血(%)|限伤取消次数|','|---|---|---:|---|---:|---:|---:|---:|',
  ...stats.map(x=>`|${x.kind}|${x.buildId}|300|${x.route}|${x.count}|${x.meanShare?.toFixed(2)??'无'}|${x.minShare?.toFixed(2)??'无'}|${x.hitCaps}|`),
  '','**正式平衡验收：0/14。** 经济、全部自定义成长和最终Boss属性仍未闭环。'];
 fs.writeFileSync(path.join(out,'V5.2.2_结果总览_仅研究.md'),note.join('\n')+'\n');
}
if(errors||counted===jobs.length&&all.length!==28)process.exitCode=4;
