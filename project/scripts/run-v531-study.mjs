#!/usr/bin/env node
/** V5.3.1 isolated research. Does NOT replace V5.3, native Match, or V5.0 canonical data. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {loadSSOT,auditSSOT} from '../src/ssot.mjs';
import {makeCatalog,ResearchPool} from '../src/v531-dynamic-pool.mjs';
import {EXPERIMENT,SCENARIOS,simulateTeam,summary,pairedDelta} from '../src/v531-economy-sim.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),at=Date.now();
const pick=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1];};
const seeds=Number(pick('--seeds','100'));
if(!Number.isInteger(seeds)||seeds<1||seeds>500)throw Error('--seeds must be 1..500');
const out=path.resolve(pick('--out',path.join(ROOT,'results','v531')));
if(!auditSSOT(ROOT,{checkLock:true}).ok)throw Error('Canonical V5.0 source changed: stop.');
const d=loadSSOT(ROOT),source={cards:d.cards.cards,covenants:d.covenants.major,rules:d.rules};
if(source.rules.economy.endlessFreeRefreshFromRound!==15)throw Error('round 15 gate changed: stop.');
if(source.cards.length!==122||source.covenants.length!==11)throw Error('V5.0 source count mismatch');
const catalog=makeCatalog(source.cards);
const policies=[
 {key:'A_FINITE_Q5',mode:'A_FINITE_REFERENCE',freeRefreshes:5,soldBonus:1},
 ...[3,5,8].flatMap(n=>[
 {key:`B_FIXED_Q${n}`,mode:'B_INFINITE_FIXED',freeRefreshes:n,soldBonus:1},
 {key:`C_SALE5_Q${n}`,mode:'C_SALE_FEEDBACK',freeRefreshes:n,soldBonus:1.05},
 {key:`C_SALE10_Q${n}`,mode:'C_SALE_FEEDBACK',freeRefreshes:n,soldBonus:1.10},
 ])
];
const results=[],rows=[],paired=[],samples=[],byScenario={};
let nTotal=0;
for(const scenario of Object.keys(SCENARIOS)){
 byScenario[scenario]={};
 for(const policy of policies){
  const trials=[];
  for(let i=0;i<seeds;i++){
   const r=simulateTeam(20261118+i,policy.mode,scenario,source,{
     freeRefreshes:policy.freeRefreshes,freeFromRound:15,soldBonus:policy.soldBonus,
     stressSale:true,stressSaleRound:EXPERIMENT.stressSaleRound,
   });
   // Shallow sample keeps side-level sale and round15 diagnostic details only for first 2 seeds.
   if(i<2)samples.push({policy:policy.key,scenario,seed:r.seed,sales:r.sales,
      reacquiredAfterSale:r.reacquiredAfterSale,
      players:r.players.map(p=>({major:p.major,sales:p.sales,
        round14:p.refreshAudit.find(x=>x.round===14),
        round15:p.refreshAudit.find(x=>x.round===15),
        round16:p.refreshAudit.find(x=>x.round===16),
        refreshes:p.refreshes,spent:p.spent}))});
   trials.push({seed:r.seed,elitesTotal:r.elitesTotal,allComplete:r.allComplete,
     anyComplete:r.anyComplete,paidRefreshes:r.paidRefreshes,
     freeRefreshes:r.freeRefreshes,goldSpent:r.goldSpent,
     sales:r.sales,reacquiredAfterSale:r.reacquiredAfterSale,
     outstandingSaleBoosts:r.outstandingSaleBoosts,
     oversubscription:r.oversubscription,finishedRound:r.finishedRound,checkpoints:r.checkpoints});
   rows.push({scenario,policy:policy.key,seed:r.seed,elites:r.elitesTotal,
      complete:Number(r.allComplete),sales:r.sales,reacquired:r.reacquiredAfterSale,
      freeRefreshes:r.freeRefreshes,paidRefreshes:r.paidRefreshes,
      moneySpent:r.goldSpent,elites15:r.checkpoints[15]?.elites??null,
      elites20:r.checkpoints[20]?.elites??null,elites30:r.checkpoints[30]?.elites??null});
   nTotal++;
  }
  byScenario[scenario][policy.key]=trials;
  const stats=summary(trials);
  results.push({scenario,policy:policy.key,...policy,...stats});
  console.log(`[V5.3.1] ${scenario} ${policy.key}: ${trials.length} teams, elites ${stats.averageElites.toFixed(2)}/32; full ${(stats.fullTeamProbability*100).toFixed(1)}%; sold ${stats.averageSales.toFixed(2)}; reacquired ${stats.reacquisitionRate==null?'N/A':(100*stats.reacquisitionRate).toFixed(1)+'%'}`);
 }
 const group=byScenario[scenario];
 for(const quota of [3,5,8]){
  paired.push({scenario,comparison:`C_SALE5_Q${quota} - B_FIXED_Q${quota}`,kind:'sale bonus at same refresh quota',
    elites:pairedDelta(group[`B_FIXED_Q${quota}`],group[`C_SALE5_Q${quota}`],'elitesTotal'),
    reacquisition:pairedDelta(group[`B_FIXED_Q${quota}`],group[`C_SALE5_Q${quota}`],'reacquiredAfterSale')});
 }
 for(const quota of [3,8])paired.push({scenario,comparison:`C_SALE5_Q${quota} - C_SALE5_Q5`,kind:'refresh quota',
    elites:pairedDelta(group.C_SALE5_Q5,group[`C_SALE5_Q${quota}`],'elitesTotal'),
    money:pairedDelta(group.C_SALE5_Q5,group[`C_SALE5_Q${quota}`],'goldSpent')});
 paired.push({scenario,comparison:'C_SALE5_Q5 - A_FINITE_Q5',kind:'finite stock reference',
  elites:pairedDelta(group.A_FINITE_Q5,group.C_SALE5_Q5,'elitesTotal')});
}
// Exact shop probability sanity: a single 5% weight increase is NOT +5 percentage points.
const probabilityProbe=(()=>{
 const pool=new ResearchPool(catalog,'C_SALE_FEEDBACK');
 const p={shopLevel:6,normals:new Map([['灵知',2]]),elites:new Set(),saleBoost:new Set()};
 const before=pool.probability('灵知',p);
 pool.sale('灵知',p);const after=pool.probability('灵知',p);
 pool.purchase('灵知',p);const restored=pool.probability('灵知',p);
 if(!(after>before && Math.abs(restored-before)<1e-12))throw Error('sale probability probe failed');
 return {card:'灵知',shopLevel:6,before,after,restored,absolutePercentagePointGain:100*(after-before),relativeGain:(after/before-1)};
})();
fs.mkdirSync(out,{recursive:true});
// Reset only reports this simulation creates. Never delete the launcher's open stdout/stderr files:
// Windows rejects unlinking open redirected logs (EPERM / EBUSY). The old broad
// /^V5\.3\.1_/ cleanup included those logs and aborted the Windows run.
const GENERATED_REPORTS = [
 'V5.3.1_执行条件与结果.json', 'V5.3.1_逐场经济摘要.csv',
 'V5.3.1_三十组汇总.csv', 'V5.3.1_可追溯卖出事件样例.json',
 'V5.3.1_审计报告.md', 'V5.3.1_执行完成状态.json',
];
for (const file of GENERATED_REPORTS) fs.rmSync(path.join(out,file),{force:true});
const dataHashes=Object.fromEntries(['cards.json','covenants.json','rules.json'].map(name=>[
 name,crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'data',name))).digest('hex')]));
const output={schema:'weishu.v531.sale-feedback-quota/1',status:'CANDIDATE_RESEARCH_ONLY',
 conditions:{seedStart:20261118,seedsPerGroup:seeds,scenarios:SCENARIOS,policies,
 freeFromRound:15,limitPerRound:EXPERIMENT.maxRefreshPerRound,
 manualRefreshPrice:source.rules.economy.refresh,
 saleRefund:source.rules.economy.sellCommon,
 saleStressRound:EXPERIMENT.stressSaleRound,
 saleStressDescription:'Each player sells one OWNED unmerged target copy at round 12, if available. Deliberately forced pivot; not optimized real gameplay.',
 baselineShopAssumptions:'Candidate earliest level, upgrade prices, item slots and 12-click cap from prior V5.3',
 sourceDataStatus:'122 cards are audit range only; 104 tiers not final',
 testEngine:'standalone JS economy research; NOT native Match',
 actualNativeMatchTrials:0,actualBossBattles:0,formalAccepted:0},
 verified:{sourceLocked:true,sourceDataHashes:dataHashes,probabilityProbe},
 count:nTotal,results,paired,
 limitations:['No native Match purchase/shop event integration','No real equipment/300-layer provenance','Forced sale pressure is an experimental buyer policy','Too few seeds for a reliable 5% effect conclusion','No claim of balanced gameplay']};
const write=(f,s)=>fs.writeFileSync(path.join(out,f),s,'utf8');
write('V5.3.1_执行条件与结果.json',JSON.stringify(output,null,2)+'\n');
const columns=['scenario','policy','seed','elites','complete','sales','reacquired','freeRefreshes','paidRefreshes','moneySpent','elites15','elites20','elites30'];
write('V5.3.1_逐场经济摘要.csv',[columns.join(','),...rows.map(x=>columns.map(k=>x[k]??'').join(','))].join('\n')+'\n');
const fields=['scenario','policy','trials','averageElites','fullTeamProbability','averageSales','reacquisitionRate','averageFreeRefreshes','averagePaidRefreshes','averageGoldSpent','eliteAt15','eliteAt20','eliteAt30'];
const sl=(r)=>[r.scenario,r.policy,r.trials,r.averageElites,r.fullTeamProbability,r.averageSales,r.reacquisitionRate,r.averageFreeRefreshes,r.averagePaidRefreshes,r.averageGoldSpent,r.checkpoints[15].averageTeamElites,r.checkpoints[20].averageTeamElites,r.checkpoints[30].averageTeamElites];
write('V5.3.1_三十组汇总.csv',[fields.join(','),...results.map(r=>sl(r).map(x=>x??'').join(','))].join('\n')+'\n');
write('V5.3.1_可追溯卖出事件样例.json',JSON.stringify(samples,null,2)+'\n');
const fmt=x=>Number.isFinite(x)?x.toFixed(3):'N/A';
const overview=[
 '# V5.3.1 出售反馈动态卡池与第15回合免费刷新研究','',
 `完成${nTotal}次四人队伍研究性经济模拟，每组${seeds}个种子，共3种构筑场景和10种政策设置。`,
 '本次为研究模型，不属于上游原生 Match 战斗或正式经济验收。','',
 '## 已认可的机制方向','- 同名卡持有0/1/2普通或精锐时，权重不因持有数量变化。',
 '- 玩家出售自己真实持有的卡牌后，该玩家个人商店增加微量权重；不叠加，再次购入后恢复；其他玩家不受影响。',
 '- 第15回合当回合开始，每人每回合5次免费刷新；第6次及以后按原收费；免费次数不结转；初始商店不计入刷新。','',
 '## 候选参数与对照','- 对照A：有限共享库存＋每回合5次免费刷新。',
 '- 对照B：无限固定概率＋免费刷新3/5/8次。',
 '- 对照C：无限出售反馈动态概率＋免费刷新3/5/8次，分别测试出售后权重×1.05与×1.10。',
 '- 统一将第12回合的主动出售作为实验压力场景，出售前要求真实持有一张普通卡，按规则退还资金，回购后清除权重。',
 '- 之前V5.3的持有2张+35%与精锐-28%设计已退出本次实验，但历史文件保持原样。','',
 '## 完成精锐（每队32张目标精锐）','',
 '| 阵容场景 | 政策 | 平均精锐 | 四人全成型率 | 平均出售事件 | 回购率 | 平均付费刷新 |',
 '|---|---|---:|---:|---:|---:|---:|',
 ...results.map(r=>`| ${r.scenario} | ${r.policy} | ${fmt(r.averageElites)} | ${(100*r.fullTeamProbability).toFixed(1)}% | ${fmt(r.averageSales)} | ${r.reacquisitionRate==null?'N/A':(100*r.reacquisitionRate).toFixed(1)+'%'} | ${fmt(r.averagePaidRefreshes)} |`),'',
 '## 灵知第六阶商店抽取概率的精确变化示例',
 `- 出售前：${(100*probabilityProbe.before).toFixed(5)}%；出售后×1.05：${(100*probabilityProbe.after).toFixed(5)}%；回购后：${(100*probabilityProbe.restored).toFixed(5)}%。`,
 `- 绝对概率提高约${probabilityProbe.absolutePercentagePointGain.toFixed(5)}个百分点。5%是相对权重增长，不是5个百分点。`,'',
 '## 研究限制','- 样本是四人队伍而非单人；同一随机种子做配对分析。',
 '- 第12回合卖掉一张目标普通卡是为了触发测试路径，实际玩家未必如此操作。',
 '- 升本价格、商店格、12次上限以及部分干员阶级仍为研究假设。',
 '- 本包没有修改V5.0正式规则，原版Match共享库存仍存在；原生Match经济执行场次为0。',
 '- 若1.05的成型改善不明显，说明权重过小或出售行为过少；不能据此宣布功能无效。','',
 '## 后续建议','下一版需在Stronghold-Protocol原生Match商店购买与出售事件的真实事务边界接入出售权重，逐步替代代理经济模型。'
];
write('V5.3.1_审计报告.md',overview.join('\n')+'\n');
write('V5.3.1_执行完成状态.json',JSON.stringify({success:true,runCount:nTotal,
 sourceLockVerified:true,actualNativeMatchTrials:0,actualBossBattles:0,
 researchOnly:true,seedCount:seeds,files:fs.readdirSync(out).sort()},null,2)+'\n');
console.log(`[V5.3.1] Completed ${nTotal} team economy research runs, native Match = 0, Boss = 0, elapsed ${(Date.now()-at)/1000}s.`);
