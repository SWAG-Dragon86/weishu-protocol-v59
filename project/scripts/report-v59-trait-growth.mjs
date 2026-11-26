import assert from 'node:assert/strict';
import fs from 'node:fs';
import {traitDigest,candidateDigest} from './prepare-v59-rc1.mjs';
import {trial,unitsOf,scenarios,data,setGameData} from './run-v59-rc2-battle.mjs';

const report=new URL('../reports/v59-trait-v12/',import.meta.url);
const get=url=>JSON.parse(fs.readFileSync(url,'utf8'));
const admission=get(new URL('admission.json',report));
assert.ok(traitDigest&&traitDigest===admission.traitDigest);
const prior=get(new URL('../reports/v59-rc2-final/admission.json',import.meta.url));
const starting=Object.fromEntries(Object.entries(data.config.weishuRC1.bonds).map(([id,config])=>[id,{name:data.bonds[id].name,base:config.slope,raw:[],previous:[]}]))

function collect(run,key){
  const ledger=get(new URL('../'+run.source,import.meta.url));
  for(const receipt of ledger.receipts){
    const bondId=receipt.majorLayerBondId, step=starting[bondId];
    if(!step)continue;
    const rounds=new Map(ledger.rounds.filter(row=>row.player===receipt.player).map(row=>[row.round,row]));
    const targets=new Set(receipt.eligibleIds);
    for(const field of ledger.combats.filter(row=>row.kind==='normal'&&row.players[receipt.player]&&row.seconds>0)){
      const start=rounds.get(field.round), end=rounds.get(field.round+1);
      if(!start?.alive||!end?.alive||!start.nativeBond?.active)continue;
      const ids=new Set(start.lineup.filter(piece=>piece.area==='board'&&piece.elite&&targets.has(data.chess[piece.id]?.baseId))
        .map(piece=>data.chess[piece.id].charId));
      const phase=field.round<15?'early':ids.size===8&&(start.nativeBond.count??0)>=6&&start.nativeBond.layers>=200?'mature':'mid';
      step[key].push({seed:ledger.seed,player:receipt.player,round:field.round,phase,seconds:field.seconds,
        prepComputeMs:start.actions.find(row=>row.type==='prep-compute')?.wallMs??null,
        permanent:(end.layers[bondId]??0)-(start.layers[bondId]??0),
        settled:field.players[receipt.player].settledLayers?.[bondId]??0,source:run.source});
    }
  }
}
for(const row of admission.runs)collect(row,'raw');
for(const row of prior.runs.filter(row=>!row.replicaOf))collect(row,'previous');
const sum=(rows,field)=>rows.reduce((n,row)=>n+(row[field]??0),0);
function summarize(rows){
  const layers=sum(rows,'permanent'), seconds=sum(rows,'seconds');
  return {n:rows.length,seeds:[...new Set(rows.map(row=>row.seed))].sort(),layers,seconds,
    layersPerRound:rows.length?layers/rows.length:null,layersPer90:seconds?90*layers/seconds:null,
    nativeBattleLayerSum:sum(rows,'settled'),prepComputeMs:sum(rows,'prepComputeMs')};
}
const phaseSummary=rows=>Object.fromEntries(['all','early','mid','mature'].map(phase=>
  [phase,summarize(phase==='all'?rows:rows.filter(row=>row.phase===phase))]));

function sensitivity(id,layers,slope){
  const config=data.config.weishuRC1;
  const bundle=slope===starting[id].base?data:{...data,config:{...data.config,weishuRC1:{...config,bonds:{...config.bonds,
    [id]:{...config.bonds[id],slope}}}}};
  const units=unitsOf(id), seconds=id==='sargonShip'?150:60;
  const results=scenarios.map(scenario=>{
    const input={bundle,units,bondId:id,scenario,seconds};
    const before=trial({...input,layers:300}),after=trial({...input,layers});
    return {scenario:scenario.id,dps:[before.dps,after.dps],increase:before.dps>0?after.dps/before.dps-1:null,
      living:[before.operators.filter(row=>row.alive).length,after.operators.filter(row=>row.alive).length],
      healing:[sum(before.operators,'healing'),sum(after.operators,'healing')],nativeErrors:before.errors+after.errors,
      nestedExtra:before.nestedExtra+after.nestedExtra};
  });
  const found=results.map(row=>row.increase).filter(Number.isFinite);
  return {slope,results,mean:found.length?found.reduce((a,b)=>a+b,0)/found.length:null};
}

try {
  const bonds=Object.entries(starting).map(([id,entry])=>{
    const phases=phaseSummary(entry.raw), previous=phaseSummary(entry.previous);
    const hasMature=phases.mature.seeds.length>=2;
    const chosen=hasMature?phases.mature:phases.all;
    const count=Math.max(0,Math.round(chosen.layersPer90??0));
    const control=sensitivity(id,300+count,entry.base);
    const eligible=hasMature&&count>0&&Number.isFinite(control.mean)&&control.mean>0.055&&id!=='sargonShip';
    const testSlope=eligible?Number((entry.base*Math.max(.5,.0333333333/control.mean)).toPrecision(7)):null;
    const candidate=testSlope===null?null:sensitivity(id,300+count,testSlope);
    return {id,name:entry.name,phases,previous,phaseForSensitivity:hasMature?'mature':'all',measureLayers:300+count,
      control,candidate,defaultSlope:entry.base,approval:'RESEARCH_ONLY',raw:entry.raw};
  });
  fs.writeFileSync(new URL('growth.json',report),JSON.stringify({scope:'TRAIT_V12_CANDIDATE_ONLY',traitDigest,candidateDigest,bonds})+'\n');
  const csv=['盟约,早期层/回合,中期层/回合,成型层/回合,全样本层/90秒,成熟层/90秒,成熟独立种子,灵敏度采样阶段,当前斜率,受控DPS局部增量,验证候选斜率,候选DPS增量',
    ...bonds.map(row=>[row.name,row.phases.early.layersPerRound,row.phases.mid.layersPerRound,row.phases.mature.layersPerRound,
      row.phases.all.layersPer90,row.phases.mature.layersPer90,row.phases.mature.seeds.length,row.phaseForSensitivity,
      row.defaultSlope,row.control.mean,row.candidate?.slope,row.candidate?.mean].join(','))];
  fs.writeFileSync(new URL('growth.csv',report),'\ufeff'+csv.join('\n')+'\n');
  console.log(JSON.stringify(bonds.map(x=>[x.name,x.phases.all.n,x.phases.mature.seeds.length,x.control.mean,x.candidate?.slope,x.candidate?.mean])));
} finally {setGameData(null);}
