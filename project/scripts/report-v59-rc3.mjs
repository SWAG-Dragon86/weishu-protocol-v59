import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { calibrationProfile, candidateDigest, engine, root, rc3Balance, rc3Calibration, traitDigest, reportFolder } from './prepare-v59-rc1.mjs';
import { anchorAdjustment, levels } from '../rc3/curve.mjs';
import { frozenRoutes } from '../rc3/calibration.mjs';
import { rcRouteValue, covenants } from '../src/v59-rc1-data.mjs';

assert.ok(rc3Balance);
const dest=path.join(root,'reports',reportFolder), old=path.join(root,'reports','v59-trait-v12-crossover');
const pilot=path.join(root,'reports','v59-rc3');
const get=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const local=f=>get(path.join(dest,f));
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const save=(f,o)=>fs.writeFileSync(path.join(dest,f),JSON.stringify(o,null,2)+'\n');
const jsonl=(pattern,directory=dest)=>fs.readdirSync(directory).filter(f=>pattern.test(f)).sort().flatMap(file=>
  fs.readFileSync(path.join(directory,file),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse));
const csv=(f,rows)=>fs.writeFileSync(path.join(dest,f),'\uFEFF'+rows.map(row=>row.map(value=>
  '"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
const base=get(path.join(root,'运行环境','v59-trait-v12-engine','data','config.json')).weishuRC1;
const built=get(path.join(engine,'data','config.json'));
const numeric=built.weishuRC1, manifest=get(path.join(engine,'rc1-build.json'));
assert.equal(manifest.candidateDigest,candidateDigest);
assert.equal(numeric.candidateDigest,candidateDigest);
assert.equal(built.weishuTraitV12.digest,traitDigest);
const change=get(path.join(root,'rc3','candidate.json'));
const previousDir=path.join(root,'reports','v59-rc3-delivery');
const previous=rc3Calibration?get(path.join(previousDir,'runtime-config','config.json')).weishuRC1:null;
const rowIdentity=r=>JSON.stringify([r.source,r.target,r.route,r.blessing]);
const reference=new Map((rc3Calibration?jsonl(/^standard-\d+\.jsonl$/,previousDir):[])
  .map(r=>[rowIdentity(r),r.credit]));
const probes=rc3Calibration?jsonl(/^calibrate-\d+\.jsonl$/):[];
const routeNames=new Map(get(path.join(root,'data','routes.json')).routes.map(r=>[r.id,r]));
const bondNames=new Map(covenants.map(b=>[b.bondId,b.covenant]));
const study=jsonl(/^standard-\d+\.jsonl$/);
const layoutAcceptance=jsonl(/^layout-acceptance-\d+\.jsonl$/);
const layoutStress=jsonl(/^layout-stress-\d+\.jsonl$/);
const history=jsonl(/^history-\d+\.jsonl$/);
const team=jsonl(/^team-\d+\.jsonl$/);
const freshTeam=jsonl(/^fresh-team-\d+\.jsonl$/);
const stress=jsonl(/^stress-\d+\.jsonl$/);
const bosses=jsonl(/^bosses-\d+\.jsonl$/);
const search=jsonl(/^search-\d+\.jsonl$/,pilot);
const refined=jsonl(/^refine-\d+\.jsonl$/,pilot);
const admission=local('admission.json');
assert.equal(admission.candidateDigest,candidateDigest);
for(const row of [...study,...history,...team,...freshTeam,...stress,...bosses,...layoutAcceptance,...layoutStress]){
  assert.equal(row.candidateDigest,candidateDigest,'Mixed candidate battle logs');
}
const rank=x=>x.slice().sort((a,b)=>a-b);
const median=values=>{
  const r=rank(values);
  return r.length?(r[Math.floor((r.length-1)/2)]+r[Math.floor(r.length/2)])/2:null;
};
const sum=values=>values.reduce((s,x)=>s+x,0);
const fired=r=>r.results.flatMap(f=>Object.values(f.routes?.[r.target]?.[r.route]??{}))
  .some(n=>Number.isFinite(n)&&n>0);
const stat=(r,k)=>sum(r.results.flatMap(f=>f.operators.filter(u=>u.owner===r.target).map(u=>u[k]??0)));
const groupKey=r=>JSON.stringify([r.route,r.blessing??null]);
const routeStudy=Object.entries(Object.groupBy(study.filter(r=>r.route),groupKey)).map(([key,rows])=>{
  const [route,blessing]=JSON.parse(key), spec=routeNames.get(route);
  const baseCredit=r=>rc3Calibration?reference.get(rowIdentity(r)):r.auditOriginalCredit;
  const values=rows.map(r=>r.credit), matched=rows.filter(r=>Number.isFinite(baseCredit(r))&&
    (route!=='legacy_rule_023'||r.sameHistory));
  const historicalCostRequired=['legacy_rule_015','legacy_rule_022','legacy_rule_023'].includes(route);
  const actualHistory=[...new Set([...rows,...history.filter(r=>groupKey(r)===key)]
    .filter(r=>r.sameHistory&&r.meetsSingleFloor&&fired(r)).map(r=>r.seed))].sort();
  const historicalBasis=rc3Calibration&&route==='legacy_rule_022'
    ?history.filter(r=>groupKey(r)===key&&r.sameHistory&&r.layout==='carry-chain'):[];
  const layoutBasis=rc3Calibration&&route==='legacy_rule_030'
    ?layoutAcceptance.filter(r=>groupKey(r)===key&&r.layout==='RIGHT'):[];
  const qualifyingRows=historicalBasis.length?historicalBasis:layoutBasis.length?layoutBasis:rows;
  const qualified=new Set(qualifyingRows.map(r=>r.seed)).size>=4&&qualifyingRows.every(r=>r.meetsSingleFloor&&fired(r))&&
    (!historicalCostRequired||actualHistory.length>=4);
  return {route,blessing,name:spec.name,major:spec.covenant,seeds:[...new Set(rows.map(r=>r.seed))].sort(),
    samples:rows.length,seconds:rows.map(r=>r.seconds),min:Math.min(...values),median:median(values),max:Math.max(...values),
    meanDps:sum(values)/rows.length/60,passed:rows.filter(r=>r.meetsSingleFloor).length,
    triggered:rows.filter(fired).length,triggeredAndPassed:rows.filter(r=>r.meetsSingleFloor&&fired(r)).length,
    beforeMedian:median(matched.map(baseCredit)),pairedMedianDelta:median(matched.map(r=>r.credit-baseCredit(r))),
    meanHealing:sum(rows.map(r=>stat(r,'heal')))/rows.length,
    meanReceivedDamage:sum(rows.map(r=>stat(r,'taken')))/rows.length,
    historicalCostRequired,actualHistory,qualified,
    qualificationBasis:historicalBasis.length?'RECORDED_ROUTE_WITH_FACING_ONLY':
      layoutBasis.length?'UNIFORM_NATIVE_FACING_ON_SAME_ROSTER':'STRATIFIED_MATURE_SAMPLES',
    qualifyingSources:qualifyingRows.map(r=>({seed:r.seed,source:r.source,credit:r.credit,meets:r.meetsSingleFloor,layout:r.layout??null})),
    sources:rows.map(x=>({seed:x.seed,source:x.source,player:x.target,credit:x.credit,meets:x.meetsSingleFloor,
      history:x.sameHistory,routeEvents:x.results.find(f=>f.players.includes(x.target))?.routes?.[x.target]?.[x.route]??{}}))};
});
const fresh=admission.runs.filter(r=>r.native&&r.technicallyAdmitted&&r.boss?.valid&&r.boss.thresholdMet);
const devourCosts=study.filter(r=>r.route==='legacy_rule_022').map(row=>{
  const control=study.find(r=>!r.route&&r.source===row.source&&r.target===row.target);
  const victims=[...new Map(row.inheritance.flatMap(event=>event.victims.map(v=>[v.uid,v]))).values()];
  const victimIds=new Set(victims.map(v=>v.id));
  const damage=record=>sum(record.hits.filter(hit=>hit.owner===row.target&&victimIds.has(hit.actor)).map(hit=>hit.damage));
  const returned=Object.groupBy(row.lifecycle.filter(event=>event.owner===row.target&&
    victims.some(v=>v.uid===event.uid)),event=>event.uid);
  const redeploys=sum(Object.values(returned).map(events=>events.filter((event,i)=>event.kind==='deploy'&&
    events.slice(0,i).some(older=>older.kind==='death')).length));
  return {source:row.source,seed:row.seed,credit:row.credit,control:control.credit,victims,
    victimDamageControl:damage(control),victimDamageWithRoute:damage(row),
    inheritances:row.inheritance.length,redeploys};
});
const freshBoss=admission.runs.filter(r=>r.boss?.valid).map(r=>({mode:'R1_R50_NATURAL',source:r.source,
  seed:r.seed,players:r.seats.map(s=>({player:s.player,major:s.major,layers:s.layers,credit:r.boss.creditedBySeat[s.player]??0})),
  technical:r.technicallyAdmitted,seconds:r.boss.seconds,credit:r.boss.playerDamage,pool:r.boss.pool,terrain:r.boss.terrainDamage}));
const savedInputs=new Map();
const snapshotBoss=[...team,...freshTeam].map(r=>{
  if(!savedInputs.has(r.source))savedInputs.set(r.source,get(path.join(root,r.source)));
  const original=savedInputs.get(r.source);
  return {mode:r.natural?'SAVED_NATURAL_LAYERS':'EXACT_300_SNAPSHOT_RESEARCH',source:r.source,
    seed:r.seed,players:Object.entries(r.credits).map(([player,credit])=>{
      const receipt=original.receipts.find(s=>s.player===player);
      const liveLayers=original.bossPreview.battleInputs.flatMap(s=>s.players)
        .find(s=>s.playerId===player).bonds[receipt.majorLayerBondId].layers;
      return {player,credit,major:receipt.major,layers:r.natural?liveLayers:r.layers};
    }),technical:null,seconds:r.seconds,credit:r.credit,pool:r.pool,terrain:r.terrain};
});
const stock=get(path.join(engine,'data','chess.json'));
const phases=new Map([...bondNames].map(([id])=>[id,new Map()]));
for(const run of admission.runs.filter(r=>r.native&&r.reached===50&&r.boss?.valid&&r.strategy!=='tier-first')){
  const ledger=get(path.join(root,run.source));
  for(const seat of run.seats.filter(s=>s.failures.length===0)){
    const receipt=ledger.receipts.find(r=>r.player===seat.player), id=receipt.majorLayerBondId;
    const samples=phases.get(id);
    if(!samples||samples.has(run.seed))continue;
    const rounds=new Map(ledger.rounds.filter(r=>r.player===seat.player).map(r=>[r.round,r]));
    const eligible=new Set(receipt.eligibleIds);
    const details=ledger.combats.filter(f=>f.kind==='normal'&&f.seconds>0&&f.players[seat.player]).flatMap(f=>{
      const before=rounds.get(f.round),after=rounds.get(f.round+1);
      if(!before?.alive||!after?.alive||!before.nativeBond?.active||before.nativeBond.layers<300||
        before.lineup.filter(p=>p.area==='board'&&p.elite&&eligible.has(stock[p.id]?.baseId)).length!==8)return [];
      return [{round:f.round,seconds:f.seconds,delta:(after.layers[id]??0)-(before.layers[id]??0),
        battle:f.players[seat.player].settledLayers?.[id]??0}];
    });
    if(details.length)samples.set(run.seed,{source:run.source,details});
  }
}
const priorGrowth=get(path.join(old,'growth.json'));
const growth=priorGrowth.bonds.map(b=>{
  const picked=[...phases.get(b.id)], rounds=picked.flatMap(([,r])=>r.details), seconds=sum(rounds.map(r=>r.seconds));
  const before=base.bonds[b.id].slope, after=numeric.bonds[b.id].rc3?.longSlope??before;
  const per90=seconds?sum(rounds.map(r=>r.delta))*90/seconds:null;
  const perRound=rounds.length?sum(rounds.map(r=>r.delta))/rounds.length:null;
  return {id:b.id,name:b.name,priorSeeds:b.seeds,priorPer90:b.per90,newSeeds:picked.map(([seed])=>seed),
    per90,perRound,rounds:rounds.length,modelPer90:per90??b.per90,slopeBefore:before,slopeAfter:after,
    incrementPer90:(per90??b.per90)*after,matchedCosts:picked.map(([seed,row])=>({seed,...row})),
    priorControlledDpsGain:b.currentBenefit?.meanRatio??null};
});
const protectedRoutes=['legacy_rule_016','legacy_rule_017'];
for(const id of protectedRoutes)assert.deepEqual(numeric.routes[id],base.routes[id]);
if(previous){
  assert.deepEqual(numeric.bonds,previous.bonds);
  for(const id of frozenRoutes){
    assert.deepEqual(numeric.routes[id],previous.routes[id],id);
    for(const row of study.filter(r=>r.route===id)){
      assert.equal(row.credit,reference.get(rowIdentity(row)),`Cross-impact on ${id}, seed ${row.seed}`);
    }
  }
}
const diff=[];
for(const category of ['bonds','routes']){
  for(const [id,prior] of Object.entries(base[category])){
    const next=numeric[category][id], isRoute=category==='routes';
    const value=L=>isRoute?rcRouteValue(prior,L):covenants.find(b=>b.bondId===id).oldAt200+(L-200)*prior.slope;
    const points=levels.map(layers=>({layers,before:value(layers),after:value(layers)+anchorAdjustment(next,layers,prior.perLayer??prior.slope)}));
    assert.ok(points.every((p,i)=>p.before>=0&&p.after>=0&&(!i||p.after>=points[i-1].after)),id);
    const currentCal=calibrationProfile?.routes[id];
    const byProbe=(currentCal?probes:[...search,...refined]).filter(r=>(currentCal||r.major!=='叙拉古')&&
      r.probe?.family===category&&r.probe.id===id&&r.probe.anchorDelta===next.rc3?.anchorDelta&&
      (!currentCal?.cooldownConversionRatio||r.probe.fields?.cooldownConversionRatio===currentCal.cooldownConversionRatio)&&
      (!currentCal||id!=='legacy_rule_022'||r.sameHistory&&r.layout==='carry-chain'));
    const comparison=byProbe.map(r=>{
      const old=(currentCal?probes:refined.includes(r)?refined:search).find(s=>!s.probe&&s.source===r.source&&s.target===r.target&&s.route===r.route&&s.blessing===r.blessing);
      return {seed:r.seed,route:r.route,blessing:r.blessing,old:old?.credit??null,candidate:r.credit,
        healingBefore:old?stat(old,'heal'):null,healingAfter:stat(r,'heal'),bossSeconds:r.seconds};
    });
    diff.push({id,category,name:isRoute?routeNames.get(id).name:bondNames.get(id),
      code:isRoute?'scripts/prepare-v59-rc1.mjs#researchRoutes':'scripts/prepare-v59-rc1.mjs#coreBonds',
      parameterFile:currentCal?'rc3/calibration.json':'rc3/candidate.json',current:prior,candidate:next,points,comparison,
      changed:Boolean(currentCal)||Object.hasOwn(change[category],id)});
  }
}
const releaseChecks=local('release-checks.json');
assert.equal(releaseChecks.candidateDigest,candidateDigest);
const scenariosLog=fs.readFileSync(path.join(dest,'scenarios.log'),'utf8');
const scenariosName=scenariosLog.trim().split(/\r?\n/).at(-1)?.match(/(v59-combat-matrix-[A-Za-z0-9]+)$/)?.[1];
const scenariosPath=scenariosName?'results/'+scenariosName+'/route-endurance.json':null;
const scenarios=scenariosPath&&fs.existsSync(path.join(root,scenariosPath))?get(path.join(root,scenariosPath)):null;
const scenariosVerified=scenarios?.pin===manifest.pin&&scenarios.seconds===60&&
  scenarios.rows.length===22*8*4&&scenarios.rows.every(r=>r.control.errors===0&&r.candidate.errors===0&&
    r.control.nestedExtra===0&&r.candidate.nestedExtra===0);
const uncancelled=rows=>rows.every(r=>r.results.every(f=>!(f.measured.counts?.bossHitCap)));
const technical={
  singleRoutes:routeStudy.length===24&&routeStudy.every(r=>r.qualified),
  naturalFourSeats:fresh.length>0,
  tenBosses:bosses.length===10&&uncancelled(bosses)&&bosses.every(r=>r.bossForms.length&&r.errors===0&&r.recursion===0),
  highLayers:stress.length===22*7&&(!rc3Calibration||layoutStress.length===7)&&uncancelled([...stress,...layoutStress])&&
    [...stress,...layoutStress].every(r=>r.errors===0&&r.recursion===0),
  scenarioMatrix:Boolean(scenariosVerified),
  regression:releaseChecks.regression,network:releaseChecks.network,cleanWindows:releaseChecks.cleanWindows,
  ...(rc3Calibration?{uiFixtures:releaseChecks.browser.optionalCommerce.passed,routeIsolation:releaseChecks.routeIsolation}:{}),
};
const changed=diff.filter(x=>x.changed);
const report={scope:'RC3_RESEARCH_ONLY',candidateDigest,traitDigest,formalAccepted:0,
  counts:{search:search.length,refinement:refined.length,standard:study.length,history:history.length,stress:stress.length,bosses:bosses.length,
    snapshotTeam:team.length,freshTeam:freshTeam.length,scenarios:scenarios?.rows.length??0,
    natural:admission.runs.length,naturalTechnical:fresh.length,calibrationProbes:probes.length,
    layoutAcceptance:layoutAcceptance.length,layoutStress:layoutStress.length},
  scenariosPath,
  technical,canAcceptAfterApproval:Object.values(technical).every(Boolean),routes:routeStudy,
  bossScenarios:bosses.map(r=>({bossId:r.bossId,forms:r.bossForms,credit:r.credit,pool:r.pool,seconds:r.seconds,
    terrain:r.terrain,recursion:r.recursion})),freshNatural:fresh.map(r=>({source:r.source,seed:r.seed,expected:r.expected}))};
save('validation.json',report);
save('candidate-parameters.json',{candidateDigest,traitDigest,profile:change,calibration:calibrationProfile,changes:changed,
  fullBonds:numeric.bonds,fullRoutes:numeric.routes,evidence:'validation.json'});
save('approval.json',{schema:'weishu.v59.rc3.approval-package/1',candidateDigest,traitDigest,formalAccepted:0,
  runtimeManifestSha256:hash(path.join(engine,'rc1-build.json')),
  status:report.canAcceptAfterApproval?'TECHNICALLY_VALIDATED_PENDING_APPROVAL':'RESEARCH_PENDING_REMAINING_TECHNICAL_GATES_AND_APPROVAL',
  approvals:changed.map(x=>{
    const affected=routeStudy.filter(row=>x.category==='routes'?row.route===x.id:row.major===x.name);
    return {id:`rc3.${x.category}.${x.id}`,target:x.name,candidate:x.candidate.rc3,
      field:x.parameterFile,runtime:x.code,comparison:x.comparison,
      battleEvidence:affected.map(({route,blessing,samples,min,median,max,passed,triggered,pairedMedianDelta})=>
        ({route,blessing,samples,min,median,max,passed,triggered,pairedMedianDelta})),
      risk:affected.every(r=>r.qualified)?'OBSERVED_AT_STANDARD_FLOOR':'SINGLE_SEAT_FLOOR_NOT_PROVEN',
      reason:x.candidate.rc3.anchorDelta?'通过既有机制提高300层成熟收益，表内单独列出300层后成长':
        '保留300层锚点，单独约束后期成长',
      confirmed:false};
  }),
  bossBlockers:Object.entries(technical).filter(([,passed])=>!passed).map(([key])=>key),
  technicalEvidenceSha256:hash(path.join(dest,'validation.json'))});
csv('growth.csv',[['盟约','RC3成熟种子','旧独立种子','旧层/90秒','RC3层/90秒','RC3层/回合','RC3成熟回合样本','用于估算的层/90秒','旧斜率','RC3斜率','按经营时间估算既有机制增量'],
  ...growth.map(r=>[r.name,r.newSeeds.join(' '),r.priorSeeds.join(' '),r.priorPer90,r.per90,r.perRound,r.rounds,r.modelPer90,
    r.slopeBefore,r.slopeAfter,r.incrementPer90])]);
save('growth.json',{scope:'RC3_OBSERVED_AND_PREVIOUS_BASELINE',candidateDigest,bonds:growth});
csv('parameter-diff.csv',[['分类','ID','对象','旧值','候选值',...levels.flatMap(L=>[L+'层旧值',L+'层候选值'])],
  ...diff.map(r=>[r.category,r.id,r.name,JSON.stringify(r.current),JSON.stringify(r.candidate),
    ...r.points.flatMap(point=>[point.before,point.after])])]);
if(previous){
  const value=(spec,layers)=>rcRouteValue(spec,layers)+anchorAdjustment(spec,layers,spec.perLayer);
  csv('calibration-diff.csv',[['路线','ID','86c23c3参数','本轮参数','300层灼燃冷却转化率',
    ...levels.flatMap(L=>[L+'层调整前',L+'层调整后'])],
    ...Object.entries(numeric.routes).map(([id,next])=>{
      const prior=previous.routes[id];
      return [routeNames.get(id).name,id,JSON.stringify(prior),JSON.stringify(next),next.rc3?.cooldownConversionRatio,
        ...levels.flatMap(L=>[value(prior,L),value(next,L)])];
    })]);
}
csv('route-value.csv',[['路线','ID','祝福','分层样本','分层最低伤害','分层中位伤害','分层最高伤害','分层平均DPS','分层达标','分层触发','真实同路线历史达标种子','准入口径','准入样本数','准入达标数','合格'],
  ...routeStudy.map(r=>[r.name,r.route,r.blessing,r.samples,r.min,r.median,r.max,r.meanDps,r.passed,
    r.triggered,r.actualHistory.join(' '),r.qualificationBasis,r.qualifyingSources.length,r.qualifyingSources.filter(s=>s.meets).length,r.qualified])]);
csv('devour-cost.csv',[['种子','来源','无进化扣血','极限吞噬扣血','被吞噬干员无进化扣血贡献','被吞噬干员在本路线扣血贡献','继承事件','被吞噬干员死亡后再部署','被吞噬身份'],
  ...devourCosts.map(r=>[r.seed,r.source,r.control,r.credit,r.victimDamageControl,r.victimDamageWithRoute,
    r.inheritances,r.redeploys,r.victims.map(v=>v.id).join(' ')])]);
csv('boss-credit.csv',[['口径','种子','来源','席','盟约','层数','席位实际伤害','四席累计','池','秒','场地伤害','当轮准入'],
  ...[...freshBoss,...snapshotBoss].flatMap(b=>b.players.map(p=>[b.mode,b.seed,b.source,p.player,p.major,p.layers,p.credit,
    b.credit,b.pool,b.seconds,b.terrain,b.technical]))]);
console.log(JSON.stringify({candidateDigest,counts:report.counts,technical}));
