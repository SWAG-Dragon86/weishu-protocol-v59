#!/usr/bin/env node
/** V5.3 standalone economic research simulation. No Battle.js/real economic receipts. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
import {loadSSOT,auditSSOT} from '../src/ssot.mjs';
import {MODES} from '../src/dynamic-pool.mjs';
import {EXPERIMENT,SCENARIOS,simulateTeam,summary,pairedDelta} from '../src/v53-economy-sim.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function cli(){const arg=process.argv.slice(2), p=arg.indexOf('--seeds'),o=arg.indexOf('--out');
 const seeds=p>=0?Number(arg[p+1]):100;
 if(!Number.isInteger(seeds)||seeds<1||seeds>1000)throw Error('--seeds must be integer 1..1000');
 const out=o>=0?path.resolve(arg[o+1]):path.join(ROOT,'results','v53');return{seeds,out};}
const {seeds,out}=cli();const at=Date.now();
const pre=auditSSOT(ROOT,{checkLock:true});if(!pre.ok)throw Error('V5.0 SSOT verification failed: '+pre.errors.join('; '));
const {cards,covenants,rules}=(()=>{const x=loadSSOT(ROOT);return{cards:x.cards.cards,covenants:x.covenants.major,rules:x.rules};})();
if(cards.length!==122||covenants.length!==11)throw Error('V5.0 count mismatch');
const source={cards,covenants,rules};
const results=[],raw=[],comparisons=[],provenance=[];
for(const [s,layout] of Object.entries(SCENARIOS)){
 const group={};
 for(const mode of MODES){
  const current=[];for(let i=0;i<seeds;i++){
   const trial=simulateTeam(20261118+i,mode,s,source);current.push(trial);
   // Keep small per-seed records; output the first three complete paths for debugging without an enormous ZIP.
   raw.push({seed:trial.seed,scenario:s,mode,elitesTotal:trial.elitesTotal,
    elites:trial.elites,full:trial.allComplete,purchases:trial.purchases,
    paidRefreshes:trial.paidRefreshes,allShopLevelSix:trial.allShopLevelSix,
    refreshes:trial.refreshes,goldSpent:trial.goldSpent,oversubscription:trial.oversubscription,
    elites15:trial.checkpoints['15']?.elites??null,elites20:trial.checkpoints['20']?.elites??null,
    elites30:trial.checkpoints['30']?.elites??null});
   if(i<2)provenance.push(trial);
  }
  group[mode]=current;
  const stats=summary(current);
  results.push({scenario:s,mode,...stats});
  console.log(`[V5.3] ${s} ${mode}: ${current.length} team runs; mean ${stats.averageElites.toFixed(2)}/32 elite, full ${(stats.fullTeamProbability*100).toFixed(1)}%`);
 }
 comparisons.push({scenario:s,comparedTo:'B_INFINITE_FIXED',policy:'C_INFINITE_DYNAMIC',
    deltaElites:pairedDelta(group.B_INFINITE_FIXED,group.C_INFINITE_DYNAMIC,'elitesTotal'),
    deltaSpend:pairedDelta(group.B_INFINITE_FIXED,group.C_INFINITE_DYNAMIC,'goldSpent'),
    deltaRefreshes:pairedDelta(group.B_INFINITE_FIXED,group.C_INFINITE_DYNAMIC,'paidRefreshes')});
 comparisons.push({scenario:s,comparedTo:'A_FINITE_REFERENCE',policy:'C_INFINITE_DYNAMIC',
    deltaElites:pairedDelta(group.A_FINITE_REFERENCE,group.C_INFINITE_DYNAMIC,'elitesTotal')});
}
fs.mkdirSync(out,{recursive:true});
const hashFile=name=>crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'data',name))).digest('hex');
const hashes=Object.fromEntries(['cards.json','covenants.json','rules.json'].map(n=>[n,hashFile(n)]));
const output={schema:'weishu.v53.dynamic-pool-experiment/1',status:'RESEARCH_CANDIDATE_ONLY',
 disclaimer:'JS economy abstraction only. Uses confirmed V5.0 values and explicitly marked assumptions; NO actual native Match shop, equipment, stacking or Boss combat.',
 verified:{v50DataLock:true,sourceAuditCards:cards.length,sourceMajorCovenants:covenants.length,
  tierConfirmed:cards.filter(c=>c.tier.status==='已定稿').length,tierCandidates:cards.filter(c=>c.tier.status!=='已定稿').length,
  specialCardExceptionsUnresolved:cards.filter(c=>c.specialEconomy?.status==='待讨论').map(c=>c.name),dataHashes:hashes},
 experiment:EXPERIMENT,seedStart:20261118,seedCount:seeds,scenarios:SCENARIOS,
 trialUnits:'team-of-four, one scenario per seed and policy',
 runCount:seeds*MODES.length*Object.keys(SCENARIOS).length,
 results,comparisons,elapsedMs:Date.now()-at};
fs.writeFileSync(path.join(out,'V5.3_动态卡池对照_结果.json'),JSON.stringify(output,null,2)+'\n','utf8');
const hdr=['scenario','mode','trials','averageElites','fullTeamProbability','anyCompleteProbability','averagePaidRefreshes','averageGoldSpent','averageOversubscription','meanFirstFullTeamRoundAmongSuccesses','eliteAt15','eliteAt20','eliteAt30'];
const csv=[hdr.join(','),...results.map(r=>[
 r.scenario,r.mode,r.trials,r.averageElites,r.fullTeamProbability,r.anyCompleteProbability,
 r.averagePaidRefreshes,r.averageGoldSpent,r.averageOversubscription,r.meanFirstFullTeamRoundAmongSuccesses,
 r.checkpoints[15].averageTeamElites,r.checkpoints[20].averageTeamElites,r.checkpoints[30].averageTeamElites].map(x=>x??'').join(','))];
fs.writeFileSync(path.join(out,'V5.3_九组汇总.csv'),csv.join('\n')+'\n','utf8');
const hdr2=Object.keys(raw[0]);fs.writeFileSync(path.join(out,'V5.3_逐场经济摘要.csv'),[hdr2.join(','),...raw.map(r=>hdr2.map(k=>Array.isArray(r[k])?'"'+r[k].join(';')+'"':String(r[k])).join(','))].join('\n')+'\n','utf8');
fs.writeFileSync(path.join(out,'V5.3_示例经济路径_每组前两条.json'),JSON.stringify(provenance,null,2)+'\n','utf8');
const fmt=x=>Number.isFinite(x)?x.toFixed(2):'N/A';
const doc=[
 '# V5.3动态卡池经济对照（研究候选）','',
 `测试时间：${new Date().toISOString()}。累计${output.runCount}次四人队伍经济流程模拟，随机种子每组${seeds}个。`,
 '本实验不是Stronghold-Protocol原生Match实战，也没有真实装备/叠层/Boss；正式验收仍为0。','',
 '## 比较方案','A：有限共享库存参考（使用上游默认阶级库存×2，仅模拟商店抽取与库存扣减）。',
 'B：无限库存，按初始阶级库存权重固定抽取。',
 'C：无限库存、个人持有数动态加权：未持有×1.00，持有1普通×1.05，持有2普通×1.35，已精锐×0.72。',
 '所有权重均大于0，不存在隐性硬上限；上述四个数值是实验候选，未获用户参数定稿。','',
 '## 条件与限制',
 'V5.0正式经济仅确认每回合6→19、货币不结转、普通购买3、刷新1、15回合后无尽免费刷新。',
 '升级价格、最早升级回合、商店格数、每回合12次刷新限制、四人共池基线倍率均是参考/候选条件。',
 '122张卡是审核范围，包含未核实阶级；不能称为最终商店卡池。',
 '每位玩家以指定8卡构筑为目标；谢拉格8人采用正式测试阵容，其余盟约为程序临时生成的2低阶+6高阶参考目标。',
 '卡牌价格特殊情况中“真理”仍待定；缺装备获取、专用合成例外、真实300层生成和全部联机经济事件。','',
 '## 结果（每场以四名玩家共32张目标精锐计）','',
 '| 队伍场景 | 模式 | 平均精锐 /32 | 四人均8精锐占比 | 平均付费刷新 | 平均货币支出 |',
 '|---|---|---:|---:|---:|---:|',
 ...results.map(r=>`| ${r.scenario} | ${r.mode} | ${fmt(r.averageElites)} | ${(100*r.fullTeamProbability).toFixed(1)}% | ${fmt(r.averagePaidRefreshes)} | ${fmt(r.averageGoldSpent)} |`),'',
 '## 配对差值（动态相对固定无限）','',
 ...comparisons.filter(c=>c.comparedTo==='B_INFINITE_FIXED').map(c=>{
 const d=c.deltaElites;return `- ${c.scenario}: 平均多${fmt(d.meanDifference)}张精锐，正态近似95%置信区间[${fmt(d.ci95NormalApprox[0])}, ${fmt(d.ci95NormalApprox[1])}]。`; }),
 '', '置信区间是场景模型内的随机波动描述，不能外推到真实游戏。','',
 '## 后续执行',
 '将方案C封装成原生Match商店抽取适配层，继续验证真实购买、手牌/棋盘、特殊精锐合成、真实升本与经济。',
 '当前仅验证候选算法逻辑和模拟行为，不将任何概率写入V5.0正式数据源。',''
].join('\n');
fs.writeFileSync(path.join(out,'V5.3_结论与限制.md'),doc,'utf8');
fs.writeFileSync(path.join(out,'V5.3_执行完成状态.json'),JSON.stringify({success:true,runCount:output.runCount,
 seedCount:seeds,sourceDataLockVerified:true,actualNativeMatchTrials:0,actualBossBattles:0,
 status:'EXPERIMENT_ONLY',files:fs.readdirSync(out).sort()},null,2)+'\n');
console.log(`[V5.3] Finished ${output.runCount} team economy simulations in ${((Date.now()-at)/1000).toFixed(1)}s; 0 native Match runs. Results: ${out}`);
