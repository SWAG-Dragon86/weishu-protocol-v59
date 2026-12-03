import assert from 'node:assert/strict';
import fs from 'node:fs';
import { traitDigest, candidateDigest } from './prepare-v59-rc1.mjs';
import { roleBattleUnits } from '../src/v59-trait-rosters.mjs';
import { trial, data, scenarios, setGameData } from './run-v59-rc2-battle.mjs';

const report = new URL('../reports/v59-trait-v12-crossover/',import.meta.url);
const project = new URL('../',import.meta.url);
const get = url => JSON.parse(fs.readFileSync(url,'utf8'));
const read = file => get(new URL(file,report));
const save = (file,value) => fs.writeFileSync(new URL(file,report),JSON.stringify(value,null,2)+'\n');
const csv = (file,rows) => fs.writeFileSync(new URL(file,report),'\ufeff'+rows.map(row=>row.map(value=>
  '"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
const admission = read('admission.json');
assert.equal(admission.traitDigest,traitDigest);
const inputs = read('cohorts.json');
const old = get(new URL('reports/v59-trait-v12/admission.json',project));
const covenantCfg = data.config.weishuRC1.bonds;
const kjerag = get(new URL('data/rules.json',project)).kjerag.squad;
const researchSlopes = {yanShip:.006811654,lethaniaShip:.001041986};
const routeSource=process.argv.find(arg=>arg.startsWith('--route-evidence='))?.slice('--route-evidence='.length)??inputs.roleRouteEvidence;
const routeEvidence=get(new URL(routeSource,project));
assert.equal(routeEvidence.traitDigest,traitDigest);
assert.equal(routeEvidence.rows.length,22);
const sum = (rows,key) => rows.reduce((n,row)=>n+(row[key]??0),0);
const matureRuns = new Map(Object.keys(covenantCfg).map(id=>[id,new Map()]));
const focused = [], comparisons = [], bossRows = [];
const cleanChoices = rows=>rows.map(({round,player,major,alive,funds,shopLevel,layers,lineup})=>
  ({round,player,major,alive,funds,shopLevel,layers,lineup:lineup.map(({tile,direction,...piece})=>piece)}));
const compared = new Map();

for(const run of admission.runs.filter(row=>row.native)){
  const ledger=get(new URL(run.source,project));
  const isCompared=inputs.comparisonGroups.includes(run.group);
  if(isCompared){
    const byStrategy=compared.get(run.seed)??{};
    byStrategy[run.strategy]={source:run.source,major:run.actual,first14:cleanChoices(ledger.rounds.filter(r=>r.round<15)),
      seats:run.seats.map(row=>({player:row.player,major:row.major,alive:row.alive,targetElite:row.targetElite,
        equipment:row.equipment,layers:row.layers,chosen:row.chosen,failures:row.failures}))};
    compared.set(run.seed,byStrategy);
  }
  if(run.boss?.valid){
    const seats=run.seats.map(row=>{
      const damage=run.boss.creditedBySeat[row.player]??0;
      return {player:row.player,major:row.major,damage,poolShare:damage/run.boss.pool,
        meetsSeat25:damage>=run.boss.pool*.25,individuallyMature:run.reached===50&&!row.failures.length,
        layers:row.layers,failures:row.failures};
    });
    bossRows.push({seed:run.seed,strategy:run.strategy,source:run.source,seconds:run.boss.seconds,
      pool:run.boss.pool,remaining:run.boss.hpLeft,playerDamage:run.boss.playerDamage,
      playerShare:run.boss.playerShare,meetsFourSeat25:run.boss.thresholdMet,
      totalRemoved:run.boss.damage,terrainDamage:run.boss.terrainDamage,technicalAdmission:run.technicallyAdmitted,
      seats});
  }
  for(const receipt of ledger.receipts){
    const bond=receipt.majorLayerBondId, owner=receipt.player;
    const frames=ledger.rounds.filter(row=>row.player===owner);
    const rounds=new Map(frames.map(row=>[row.round,row]));
    const validated=run.boss?.valid&&run.reached===50&&!run.seats.find(row=>row.player===owner).failures.length;
    if(validated&&run.strategy!=='tier-first'){
      const list=matureRuns.get(bond), old=list.get(run.seed);
      const priority=(run.expected.revision==='gear-space'?4:run.expected.revision==='bench-release'?2:0)+
        Number(run.strategy==='role-layout');
      if(!old || priority>old.priority){
        const intervals=[];
        for(const field of ledger.combats.filter(x=>x.kind==='normal'&&x.seconds>0&&x.players[owner])){
          const first=rounds.get(field.round), next=rounds.get(field.round+1);
          if(!first?.alive||!next?.alive||!first.nativeBond?.active||first.nativeBond.layers<300||
            first.nativeBond.count<6||first.lineup.filter(piece=>piece.area==='board'&&piece.elite&&
              receipt.eligibleIds.includes(data.chess[piece.id]?.baseId)).length!==8)continue;
          const settle=field.players[owner].settledLayers?.[bond]??0;
          const permanent=(next.layers[bond]??0)-(first.layers[bond]??0);
          intervals.push({round:field.round,seconds:field.seconds,permanent,settle,preparationNet:permanent-settle,
            damage:field.players[owner].damage,leaks:field.players[owner].leaks});
        }
        if(intervals.length)list.set(run.seed,{strategy:run.strategy,priority,seed:run.seed,source:run.source,player:owner,intervals});
      }
    }
    if(!['victoriaShip','sargonShip'].includes(bond))continue;
    const keyNames=bond==='victoriaShip'?['号角','维娜·维多利亚','焰影苇草','风笛']:['佩佩','缇缇','真言','百炼嘉维尔'];
    const canonical=Object.values(data.chess).filter(row=>row.weishuRC1Id&&!row.isGolden&&keyNames.includes(row.name));
    const preparationSources = ledger.economyEvents.filter(e=>e.player===owner&&e.hook==='onLayers'&&
      e.bondId===bond&&e.reason?.startsWith('garrison:')).flatMap(event=>{
      const effect = event.reason.slice('garrison:'.length);
      const matches=(rounds.get(event.round)?.lineup??[]).filter(piece=>piece.area==='board'&&
        data.chess[piece.id]?.garrisonIds?.some(id=>{
          const g=data.garrisons[id];
          return g?.eventType==='SERVER_PREP_FIN'&&g.effectKey===effect&&g.bbStr?.bond?.split(',').includes(bond);
        }));
      return matches.length===1?[{chessId:matches[0].id,uid:matches[0].uid,round:event.round,effect,
        layers:event.to-event.from,basis:'unique matching deployed prep-end garrison'}]:[];
    });
    const cards=canonical.map(card=>{
      const ids=[card.chessId,card.goldenId], mine=entry=>ids.includes(entry.id);
      const stats=ledger.combats.filter(field=>field.kind==='normal'&&field.players[owner]).flatMap(field=>
        (field.players[owner].unitStats??[]).filter(row=>ids.includes(row.defId)).map(row=>({round:field.round,
          attacks:row.attacks,damage:row.dmg,healing:row.heal,
          position:rounds.get(field.round)?.lineup.find(p=>p.uid===row.uid&&p.area==='board')?.tile??null,
          casts:(field.skillActivations??[]).filter(e=>e.player===owner&&e.uid===row.uid).map(e=>({time:e.time,skill:e.skill})),
          accepted:(field.settledTraitSources??[]).filter(e=>e.player===owner&&e.uid===row.uid&&e.bondId===bond),
          proposed:(field.layerEvents??[]).filter(e=>e.player===owner&&e.uid===row.uid&&e.bondId===bond)})));
      const offers=(ledger.rc2ShopAudit?.offers??[]).filter(e=>e.player===owner&&e.slots.some(s=>s?.id===card.chessId&&!s.sold));
      const prepEvents=preparationSources.filter(e=>ids.includes(e.chessId));
      return {name:card.name,id:card.chessId,tier:card.tier,target:receipt.eligibleIds.includes(card.chessId),
        displayed:offers.length,firstOfferRound:offers[0]?.round??null,
        firstField:frames.find(q=>q.lineup.some(p=>p.area==='board'&&mine(p)))?.round??null,
        firstEliteField:frames.find(q=>q.lineup.some(p=>p.area==='board'&&p.id===card.goldenId))?.round??null,
        legalAcquisition:ledger.economyEvents.filter(e=>e.player===owner&&mine(e)),
        attacks:sum(stats,'attacks'),casts:sum(stats.map(row=>({n:row.casts.length})),'n'),
        accepted:stats.flatMap(row=>row.accepted).reduce((n,row)=>n+row.amount,0),
        prepLayers:sum(prepEvents,'layers'),prepEvents,
        firstEquipment:frames.find(q=>q.lineup.some(p=>p.area==='board'&&mine(p)&&p.equipment.length))?.round??null,
        normalBattles:stats};
    });
    focused.push({seed:run.seed,source:run.source,strategy:run.strategy,player:owner,major:receipt.major,
      finalLayers:receipt.majorLayers,alive:frames.at(-1)?.alive,gear:receipt.targetEliteGearOnBoard,validated,cards});
  }
}

for(const [seed,items] of compared){
  const oldArm=items['tier-first'];
  const arms=Object.entries(items).map(([strategy,{first14,...row}])=>({strategy,...row,
    sameActualCovenants:JSON.stringify(row.major)===JSON.stringify(oldArm.major),
    sameEarlyEconomyAndBoard:JSON.stringify(first14)===JSON.stringify(oldArm.first14)}));
  assert.ok(arms.every(row=>row.sameActualCovenants),'Comparison changed selected covenants for '+seed);
  comparisons.push({seed,arms});
}
save('strategy-comparison.json',comparisons);
save('high-tier-proof.json',focused);
save('boss-credit.json',bossRows);
csv('boss-credit.csv', [['种子','策略','局','玩家','盟约','自然层数','玩家实扣','单席占共享池','单席达到25%','四席玩家实扣','四席占共享池','四席达到25%','场地扣血','四席阵容准入'],
  ...bossRows.flatMap(run=>run.seats.map(seat=>[run.seed,run.strategy,run.source,seat.player,seat.major,seat.layers,
    seat.damage,seat.poolShare,seat.meetsSeat25,run.playerDamage,run.playerShare,run.meetsFourSeat25,run.terrainDamage,run.technicalAdmission]))]);
const routeRows=routeEvidence.rows.map(row=>{
  const {control,candidate}=row;
  const events=Object.fromEntries(Object.entries(candidate.researched??{}).filter(([,n])=>typeof n==='number'&&n>0));
  assert.ok(Object.keys(events).length,row.name+' requires execution evidence');
  return {route:row.route,name:row.name,bondId:row.bondId,units:row.cohort,events,
    noRouteDamage:control.leaderLoss,routeDamage:candidate.leaderLoss,delta:row.damageDifference,
    share:candidate.leaderLoss/row.profile.poolHp,dps:candidate.dps,skillDps:candidate.skillDps,
    burstDps:candidate.burstDps,cycleDps:candidate.cycleDps,taggedDamage:candidate.taggedRouteDamage,
    errorCount:control.errors+candidate.errors,addedRecursion:control.nestedExtra+candidate.nestedExtra};
});
save('route-value.json',{scope:'CONTROLLED_NATIVE_ONE_SEAT',source:routeSource,traitDigest,rows:routeRows});
csv('route-value.csv',[['路线','原生事件','无路线领袖扣血','进化领袖扣血','伤害差','单席占独立1200万池',
  'DPS','技能DPS','爆发DPS','周期DPS','额外伤害','错误','递归'],
  ...routeRows.map(row=>[row.name,JSON.stringify(row.events),row.noRouteDamage,row.routeDamage,row.delta,row.share,
    row.dps,row.skillDps,row.burstDps,row.cycleDps,row.taggedDamage,row.errorCount,row.addedRecursion])]);

const measure = (id,units,layers,slope) => {
  const cfg=data.config.weishuRC1;
  const bundle=slope===cfg.bonds[id].slope?data:{...data,config:{...data.config,weishuRC1:{...cfg,bonds:{
    ...cfg.bonds,[id]:{...cfg.bonds[id],slope}}}}};
  const seconds=id==='sargonShip'?150:60;
  return scenarios.map(scenario=>{
    const opts={bundle,units,bondId:id,scenario,seconds}, a=trial({...opts,layers:300}), b=trial({...opts,layers});
    return {scenario:scenario.id,seconds,at300:a,afterNaturalStep:b,
      dpsGain:b.dps-a.dps,ratio:a.dps>0?b.dps/a.dps-1:null,
      healingGain:sum(b.operators,'healing')-sum(a.operators,'healing'),
      livingGain:b.operators.filter(row=>row.alive).length-a.operators.filter(row=>row.alive).length};
  });
};
const metrics=rows=>{
  const ratios=rows.map(row=>row.ratio).filter(Number.isFinite);
  return {meanRatio:ratios.length?ratios.reduce((n,x)=>n+x,0)/ratios.length:null,
    meanDpsGain:sum(rows,'dpsGain')/rows.length,meanHealingGain:sum(rows,'healingGain')/rows.length,
    meanLivingGain:sum(rows,'livingGain')/rows.length};
};
try{
  const result=Object.entries(covenantCfg).map(([id,config])=>{
    const name=data.bonds[id].name, samples=[...matureRuns.get(id).values()], rounds=samples.flatMap(x=>x.intervals);
    const seconds=sum(rounds,'seconds'), per90=seconds>0?90*sum(rounds,'permanent')/seconds:null;
    const secondary90=seconds>0?90*sum(rounds,'settle')/seconds:null;
    const layer=per90===null?null:300+Math.round(per90);
    const units=roleBattleUnits(data,id,kjerag).map((unit,index)=>({...unit,kind:'chess',uid:index+1}));
    const control=layer===null?[]:measure(id,units,layer,config.slope);
    const candidate=researchSlopes[id]&&layer!==null?measure(id,units,layer,researchSlopes[id]):[];
    return {id,name,slope:config.slope,retainedCandidateSlope:researchSlopes[id]??null,layer,per90,secondary90,
      layersPerRound:rounds.length?sum(rounds,'permanent')/rounds.length:null,
      seeds:samples.map(row=>row.seed).sort(),previousSeeds:admission.priorCoverage[name],passedAtR50:admission.coverage[name],
      combined:admission.combined[name],samples,units,control,candidate,
      currentBenefit:control.length?metrics(control):null,candidateBenefit:candidate.length?metrics(candidate):null};
  });
  save('growth.json',{scope:'ROLE_ROSTER_MATURE_R50_NATIVE_RESEARCH',traitDigest,candidateDigest,
    archived:{scope:old.scope,source:'reports/v59-trait-v12/admission.json'},bonds:result});
  save('candidate-parameters.json',{scope:'RESEARCH_ONLY_NO_NEW_APPROVALS',runtimeCandidateDigest:candidateDigest,
    runtimeChanges:[],formalAccepted:0,baseCommit:inputs.baselineCommit,
    decision:'KEEP_CURRENT_RC2_VALUES_FOR_PLAY; RETAIN_TWO_UNAPPROVED_SLOPES_FOR_RESEARCH',
    bonds:result.map(({id,name,slope,retainedCandidateSlope,seeds,currentBenefit,candidateBenefit})=>
      ({id,name,activeResearchSlope:slope,retainedCandidateSlope,measuredMatureSeeds:seeds,currentBenefit,candidateBenefit}))});
  csv('growth.csv',[['盟约','新策略成型样本种子','新策略R50准入种子','同配置历史种子','去重合计','层/回合','层/90秒','其中原生战斗结算层/90秒','当前斜率','每90秒叠层的受控DPS增益','研究候选','候选DPS增益'],
    ...result.map(r=>[r.name,r.seeds.join(' '),r.passedAtR50.join(' '),r.previousSeeds.join(' '),r.combined.length,
      r.layersPerRound,r.per90,r.secondary90,r.slope,r.currentBenefit?.meanRatio,r.retainedCandidateSlope,r.candidateBenefit?.meanRatio])]);
  console.log(JSON.stringify({comparisons:comparisons.length,bossRuns:bossRows.length,prioritySeats:focused.length,
    bonds:result.map(row=>[row.name,row.seeds.length,row.combined.length,row.per90,row.currentBenefit?.meanRatio,row.candidateBenefit?.meanRatio])}));
}finally{setGameData(null);}
