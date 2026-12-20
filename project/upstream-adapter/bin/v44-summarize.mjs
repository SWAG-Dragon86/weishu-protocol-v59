#!/usr/bin/env node
/** Consolidate actual native results. Does not synthesize missing runs. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ADAPTER=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(fs.readFileSync(path.join(ADAPTER,'data','V4.4_一键112场测试清单.json'),'utf8'));
const dir=path.resolve(process.argv[2]??path.join(ADAPTER,'results','V4.4_完整研究测试'));
fs.mkdirSync(dir,{recursive:true});
const original=JSON.parse(fs.readFileSync(path.join(ADAPTER,'data','V4.3_用户原生真实记录_保持原样.json'),'utf8'));
const bossNames=['假想敌：胄','假想敌：铳','假想敌：管','盐风主教昆图斯','卢西恩，“猩红血钻”','阿利斯泰尔，帝国余晖','“萨米的意志”'];
const key=r=>`${r.bossId}:${r.route}`;
const recorded=new Map(original.map(r=>[key(r),r]));
const errors=[],cases=[],aggregates=[],issues=[];
const num=x=>Number.isFinite(Number(x))&&x!==null&&x!==undefined?Number(x):null;
const fmt=x=>num(x)===null?'NA':num(x).toFixed(3);
const avg=arr=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null;
for(const spec of manifest.scenarios){
  const input=path.join(dir,spec.scenario,'V4.3_原生14场候选装备探索结果.json');
  if(!fs.existsSync(input)){errors.push({scenario:spec.scenario,code:'NO_RESULTS',path:input});continue;}
  let rows;
  try{rows=JSON.parse(fs.readFileSync(input,'utf8'));}catch(err){errors.push({scenario:spec.scenario,code:'BAD_JSON',message:String(err)});continue;}
  if(!Array.isArray(rows)||rows.length!==14){errors.push({scenario:spec.scenario,code:'WRONG_COUNT',count:rows?.length});continue;}
  for(const r of rows){
    const problems=[];
    if(!['破冰','永冻'].includes(r.route)||!bossNames.includes(r.name))problems.push('unexpected boss or route');
    if(r.execStatus!=='UPSTREAM_REFERENCE_ONLY')problems.push(`unaccepted execution status ${r.execStatus}`);
    if(r.upstreamErrorCount!==0)problems.push('upstream errors');
    if(r.allGolden!==true||r.allModules!==true||r.gearRuntimeMatched!==true)problems.push('elite/module/equipment check');
    if(!(num(r.timeGameSeconds)>=59.95 && num(r.timeGameSeconds)<=60.05))problems.push('simulation not 60 game seconds');
    if(r.sourceRevision!==manifest.sourceSHA)problems.push('source revision mismatch');
    if(num(r.damage)===null||num(r.share)===null)problems.push('missing damage');
    const c={scenario:spec.scenario,boss:r.name,bossId:r.bossId,route:r.route,
      seconds:num(r.timeGameSeconds),sharePct:num(r.share),hpDamage:num(r.damage),
      freezeCoveragePct:num(r.freezeCoveragePct),breakProcs:num(r.breakFrozen),
      routeExtraDamage:num(r.routeExtraDamage),bossSkillStarts:num(r.nativeBossSkillStarts),
      bossAttackStarts:num(r.nativeBossAttackStarts),
      nativeBossDamageEvents:num(r.totalDamageEventsOnBoss),
      bossVirtualFreezeSamples:num(r.nativeVirtualFreezeActingSamples),
      bossFrozenCannotActSamples:num(r.nativeFrozenCannotActSamples),
      survivors:num(r.survivors),leaks:num(r.leaks),deaths:num(r.deaths),
      eligibleReference:problems.length===0,formalAccepted:false,errors:problems,
      skillStarts:r.nativeSkillStarts??{},bossDamageByActor:r.nativeDamageLedgerByActor??{},
      formationVariant:r.formationVariant,seed:r.seed,experiment:r.experiment??null};
    cases.push(c);
    if(problems.length)issues.push({scenario:spec.scenario,boss:r.name,route:r.route,problems});
    const baseline=recorded.get(key(r));
    if(spec.scenario==='00_original'&&baseline&&c.sharePct!==null){
      const delta=Math.abs(c.sharePct-baseline.share);
      if(delta>0.0001){issues.push({scenario:spec.scenario,boss:r.name,route:r.route,code:'TELEMETRY_PARITY_CHANGED',
        previousShare:baseline.share,observedShare:c.sharePct,differencePercentagePoints:delta});}
    }
    if(c.bossFrozenCannotActSamples>0)issues.push({scenario:spec.scenario,boss:r.name,route:r.route,
      code:'VIRTUAL_BOSS_COULD_NOT_ACT',count:c.bossFrozenCannotActSamples,
      note:'可能有真实晕眩叠加；需要核对时间轴，不能直接认定虚拟冻结导致'});
  }
  for(const route of ['破冰','永冻']){
    const a=cases.filter(x=>x.scenario===spec.scenario&&x.route===route);
    const valid=a.filter(x=>x.eligibleReference);
    aggregates.push({scenario:spec.scenario,route,validRuns:valid.length,
      allSevenValid:valid.length===7,
      meanSharePct:avg(valid.map(x=>x.sharePct)),minSharePct:valid.length?Math.min(...valid.map(x=>x.sharePct)):null,
      maxSharePct:valid.length?Math.max(...valid.map(x=>x.sharePct)):null,
      referencePassed25Count:valid.filter(x=>x.sharePct>=25).length,
      totalBreakProcs:valid.reduce((s,x)=>s+(x.breakProcs??0),0),
      meanFreezeCoveragePct:avg(valid.map(x=>x.freezeCoveragePct).filter(x=>x!==null)),
      totalDeaths:valid.reduce((s,x)=>s+(x.deaths??0),0),totalLeaks:valid.reduce((s,x)=>s+(x.leaks??0),0),
      formalAcceptedCount:0,reason:'研究性配装及未获用户定稿的进化数值，不满足正式验收'});
  }
}
const overall={schema:'v44.aggressive-native-audit',expectedRuns:manifest.totalExpectedRuns,
  actualRows:cases.length,validNativeReferenceRows:cases.filter(x=>x.eligibleReference).length,
  userOriginalV43Rows:original.length,
  upstreamSourceRevision:manifest.sourceSHA,
  allScenariosComplete:cases.length===manifest.totalExpectedRuns&&issues.length===0,
  originalParityIssueCount:issues.filter(x=>x.code==='TELEMETRY_PARITY_CHANGED').length,
  formalAcceptedRuns:0,
  formalMissing:['用户认可的破冰伤害类型和精确成长','用户认可的永冻真实伤害D200和成长','锏终结施寒时间定稿','历史寒冷公式归属','自定义300层属性差分及22条路线合规','16件金装的真实经济来源','300层Boss自定义成长与动作全覆盖'],
  scenarios:manifest.scenarios,aggregates,issues,missingFiles:errors,
  analysisScope:'本包仅针对谢拉格两路线七Boss，不能代替其他十个盟约的正式验收'};
fs.writeFileSync(path.join(dir,'V4.4_一键汇总审计.json'),JSON.stringify(overall,null,2)+'\n','utf8');
fs.writeFileSync(path.join(dir,'V4.4_112场逐场摘要.json'),JSON.stringify(cases,null,2)+'\n','utf8');
const fields=['scenario','boss','route','sharePct','hpDamage','freezeCoveragePct','breakProcs','routeExtraDamage','survivors','deaths','leaks','bossSkillStarts','bossAttackStarts','nativeBossDamageEvents','eligibleReference','formalAccepted'];
const csv=a=>'"'+String(a??'').replaceAll('"','""')+'"';
fs.writeFileSync(path.join(dir,'V4.4_112场逐场摘要.csv'),[fields.join(','),...cases.map(r=>fields.map(x=>csv(r[x])).join(','))].join('\r\n')+'\r\n','utf8');
const summary=[
  '# V4.4 原生引擎高强度一次性测试审计',
  '',`读取到 ${cases.length}/${manifest.totalExpectedRuns} 场，原生参考准入 ${overall.validNativeReferenceRows}/${manifest.totalExpectedRuns} 场。`,
  `上一版V4.3的14场真实用户结果保留 ${original.length} 条，零参数复现实测差异 ${overall.originalParityIssueCount} 处。`,
  '', '## 研究场景',
  ...aggregates.map(r=>`- ${r.scenario} ${r.route}：${r.validRuns}/7场参考有效，平均削血率${fmt(r.meanSharePct)}%，最低${fmt(r.minSharePct)}%，达到25%的参考场${r.referencePassed25Count}/7，平均冻结${fmt(r.meanFreezeCoveragePct)}%，阵亡${r.totalDeaths}人次，漏怪${r.totalLeaks}。`),
  '', '## 不得混同的结论',
  '这些结果复用了Stronghold-Protocol原生战斗引擎，但输出包含未批准的研究性伤害参数或配装。正式验收仍是0/14。',
  '即使某个研究候选在部分或全部Boss上达到25%，也不能视为用户已批准参数、完整自定义规则、装备获取证明。',
  '如果00_original与此前V4.3原生结果不同，优先回归检查采集器与引擎顺序，不应直接调整平衡。',
  '', '## 需要补全的定稿依据',
  ...overall.formalMissing.map(s=>'- '+s),
  '',`本轮问题 ${issues.length} 项，缺少结果目录 ${errors.length} 个。详情见 V4.4_一键汇总审计.json。`,
];
fs.writeFileSync(path.join(dir,'V4.4_总审计报告.md'),summary.join('\n')+'\n','utf8');
console.log(JSON.stringify({expected:overall.expectedRuns,recorded:overall.actualRows,
  validReference:overall.validNativeReferenceRows,parityIssues:overall.originalParityIssueCount,
  issues:issues.length,missing:errors.length,formalAcceptances:0,output:dir},null,2));
if(errors.length || cases.length!==manifest.totalExpectedRuns || cases.some(x=>!x.eligibleReference) || overall.originalParityIssueCount)process.exitCode=4;
