import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getData } from '../运行环境/v59-rc1-engine/server/data.js';

const read=name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url),'utf8'));
const write=(name,value)=>fs.writeFileSync(new URL('../reports/v59-rc2/'+name,import.meta.url),JSON.stringify(value,null,2)+'\n');
const packageData=read('../rc2/RC2_数值候选与验证边界.json');
const admission=read('../reports/v59-rc2/admission.json'), data=getData();
assert.equal(admission.rc1Digest,packageData.rc1Digest);
const previous=read('../reports/v59-rc1-next/admission.json');
const stages=new Map(packageData.bondTrials.map(row=>[row.bondId,{name:row.name,fixed:[],transition:[]}]));
const lead=new Set(['维多利亚','卡西米尔','谢拉格']);
const audit=[];
for(const run of admission.runs){
  const ledger=read('../'+run.source);
  assert.ok(ledger.moneyLedger?.changes.length>0 && ledger.rc2ShopAudit?.offers.length>0);
  const profile=ledger.rc2ShopAudit.profile;
  const group=run.source.split('/')[1].at(-1);
  const cohort=previous.runs.find(row=>row.seed===run.seed&&row.source.split('/')[1].endsWith('-'+group));
  if(profile==='fixed'&&cohort){
    assert.equal(run.reached,cohort.reached);
    assert.deepEqual(run.seats.map(row=>[row.major,row.layers,row.targetElite,row.equipment]),
      cohort.seats.map(row=>[row.major,row.layers,row.targetElite,row.equipment]));
  }
  for(const [index,rec] of ledger.receipts.entries()){
    const seat=run.seats[index];
    const intervals=stages.get(rec.majorLayerBondId)?.[profile];
    const targets=new Set(rec.eligibleIds);
    const roundData=ledger.rounds.filter(row=>row.player===seat.player);
    const rounds=new Map(roundData.map(row=>[row.round,row]));
    const actualBoard=round=>round.lineup.filter(piece=>piece.area==='board');
    const boardTargetElites=round=>actualBoard(round).filter(piece=>piece.elite&&targets.has(data.chess[piece.id]?.baseId)).length;
    if(intervals)for(const battle of ledger.combats.filter(row=>row.kind==='normal' && row.players[seat.player])){
      const t=battle.round, start=rounds.get(t), end=rounds.get(t+1);
      if(!start?.alive || !end?.alive || !start.nativeBond?.active || !(battle.seconds>0))continue;
      const members=new Set(actualBoard(start).filter(p=>data.chess[p.id]?.bonds.includes(rec.majorLayerBondId))
        .map(p=>data.chess[p.id].charId)).size;
      const mature=members>=6 && boardTargetElites(start)===8 && start.nativeBond.layers>=200;
      const settled=battle.players[seat.player].settledLayers?.[rec.majorLayerBondId]??0;
      intervals.push({seed:run.seed,group,player:seat.player,round:t,battleSeconds:battle.seconds,
        prepComputeMs:start.actions.find(row=>row.type==='prep-compute')?.wallMs??null,
        layers:(end.layers[rec.majorLayerBondId]??0)-(start.layers[rec.majorLayerBondId]??0),settled,
        six200:members>=6 && start.nativeBond.layers>=200,mature});
    }
    if(!lead.has(seat.major))continue;
    const rolls=ledger.rc2ShopAudit.offers.filter(row=>row.player===seat.player);
    const actions=ledger.rc2ShopAudit.actions.filter(row=>row.player===seat.player);
    const window=rolls.filter(row=>row.round>=7&&row.round<=15);
    const soldItemMap=Object.groupBy(actions.filter(row=>row.type==='buy'&&row.ok),row=>row.item);
    const missing=seat.missingTargetElites.map(card=>{
      const cardOffers=rolls.flatMap(row=>row.slots.filter(slot=>slot?.id===card.id&&!slot.sold).map(slot=>({row,slot})));
      const legal=cardOffers.filter(({row,slot})=>row.funds>=(slot.printedPrice??data.chess[card.id].price??3)&&row.hand.length<10);
      return {...card,offerCount:cardOffers.length,earliestOffer:cardOffers[0]?.row.round??null,
        liquidOfferCount:legal.length,shopTier:data.chess[card.id]?.tier,nativeWeight:data.chess[card.id]?.weight,
        successfulPurchases:soldItemMap[card.id]?.length??0,failedBuy:actions.filter(row=>row.type==='buy'&&row.item===card.id&&!row.ok),
        earlyOffers:cardOffers.filter(x=>x.row.round>=7&&x.row.round<=15).length};
    });
    audit.push({profile,group,seed:run.seed,player:seat.player,major:seat.major,r50:run.reached,
      alive:seat.alive,elimination:seat.eliminationRound,elites:seat.targetElite,equipment:seat.equipment,
      layers:seat.layers,admission:seat.failures.length===0&&run.reached===50,failures:seat.failures,
      lateShopLevel:rolls.at(-1)?.level??null,rolls:rolls.length,
      r7r15:{rolls:window.length,targetOffers:window.flatMap(row=>row.slots).filter(s=>s&&!s.sold&&targets.has(s.id)).length,
        claims:actions.filter(row=>row.round>=7&&row.round<=15&&row.type==='buy'&&row.ok).length,
        fullBenchRolls:window.filter(r=>r.hand.length>=10).length,
        combat:ledger.combats.filter(row=>row.round>=7&&row.round<=15&&row.kind==='normal'&&row.players[seat.player])
          .map(row=>({round:row.round,damage:row.players[seat.player].damage,leaks:row.players[seat.player].leaks}))},
      missing});
  }
}
function summarize(rows){
  const sums=rows.reduce((s,row)=>({gameSeconds:s.gameSeconds+row.battleSeconds,
    prepComputeMs:s.prepComputeMs+(row.prepComputeMs??0),layers:s.layers+row.layers,battleLayers:s.battleLayers+row.settled}),
    {gameSeconds:0,prepComputeMs:0,layers:0,battleLayers:0});
  return {...sums,n:rows.length,seeds:[...new Set(rows.map(row=>row.seed))].sort(),
    layersPerRound:rows.length?sums.layers/rows.length:null,
    layersPer90GameSeconds:sums.gameSeconds?sums.layers*90/sums.gameSeconds:null};
}
const growth=[...stages].map(([id,row])=>({id,name:row.name, ...Object.fromEntries(['fixed','transition'].map(key=>[key,{
  all:summarize(row[key]),six200:summarize(row[key].filter(r=>r.six200)),mature:summarize(row[key].filter(r=>r.mature)),raw:row[key],
}]))}));
const paired=admission.runs.filter(row=>/[ABC]\//.test(row.source));
const results=Object.fromEntries(['fixed','transition'].map(key=>{
  const side=paired.filter(row=>row.source.includes('rc2-'+key));
  return [key,{runs:side.length,r50:side.filter(row=>row.reached===50).length,fourMature:side.filter(row=>row.technicallyAdmitted).length,
    victoryResearch:side.filter(row=>row.technicalBossPassed).length,
    majors:Object.fromEntries([...lead].map(name=>{
      const a=audit.filter(row=>row.profile===key&&row.major===name&&['A','B','C'].includes(row.group));
      return [name,{observed:a.length,eightElite:a.filter(r=>r.elites===8).length,fullyAdmitted:a.filter(r=>r.admission).length}];
    }))}];
}));
write('natural-audit.json',{results,forEachSeat:audit});
write('phase-growth.json',{scope:'MEASURED_PERMANENT_GROWTH',growth});
console.log(JSON.stringify({results,matureSampleSeeds:growth.map(row=>[row.name,row.transition.mature.seeds])}));
