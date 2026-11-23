/** V5.3.1 CANDIDATE turn-economy simulator, not Battle.js and not native Match events.
 * Original confirmed: 4 players; per-round 6..19, no carry; buy regular=3, refund regular=1,
 * refresh=1; from round15 refresh is free. The rest of economy inputs are explicitly experimental.
 */
import {makeCatalog,ResearchPool,MODES,DYNAMIC_PRESET} from './v531-dynamic-pool.mjs';
export const EXPERIMENT=Object.freeze({
  schema:'weishu.v531.sale-feedback-economy-research/1',
  upstreamRef:'55f528e9fc4872388360ee85e13eca8594856204',
  rounds:30,
  checkpointRounds:[15,20,30],
  // Candidate schedule, not a confirmed custom upgrade scheme.
  shopTierEarliestRound:[1,3,5,7,10,13],
  tierUpgradePrice:[5,8,11,12,13],
  // Reference shape: 3/4/4/5/5/5 from upstream GameData fallback.
  shopSlotsByTier:[3,4,4,5,5,5],
  maxRefreshPerRound:12, // candidate safety/click cap; free quota never accumulates
  benchCapacity:10,boardCapacity:8,
  coopMultiplier:2,
  freeRefreshFromRound:15,
  preferredFreeRefreshes:5,
  saleFeedbackMultiplier:1.05,
  stressSaleRound:12, // experimental intentional pivot, not an official sale strategy
  dynamic:DYNAMIC_PRESET,
  cardPoolStatus:'候选',
  sourceDataStatus:'V5.0 122-card AUDIT RANGE ONLY; NOT FINAL POOL',
  commercialDataLimits:'No gear generation, no actual stacking / Boss battles; not formal certification.',
});
function hash32(text){let h=2166136261>>>0;for(let i=0;i<text.length;i++){h=Math.imul(h^text.charCodeAt(i),16777619)>>>0;}return h>>>0;}
function stream(seed,scenario,playerIndex){let s=(seed^hash32(scenario+'|'+playerIndex))>>>0;return ()=>{s=(s+0x6d2b79f5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
export function chooseRoster(major,cards,covenants,rules){
  if(major==='谢拉格')return [...rules.kjerag.squad];
  const rec=covenants.find(x=>x.name===major);if(!rec)throw new Error('unknown major '+major);
  const db=makeCatalog(cards);const members=rec.members.map(n=>db.get(n)).filter(Boolean);
  // Research-only 2 low-tier/6 high-tier composition, not an approved normal lineup.
  const lo=[...members].sort((a,b)=>a.tier-b.tier||a.name.localeCompare(b.name)).slice(0,2);
  const hi=[...members].filter(x=>!lo.some(l=>l.name===x.name)).sort((a,b)=>b.tier-a.tier||a.name.localeCompare(b.name)).slice(0,6);
  const names=[...lo,...hi].map(c=>c.name);if(new Set(names).size!==8)throw new Error('8-name target invalid for '+major);
  return names;
}
export const SCENARIOS=Object.freeze({
  S1_FOUR_KJERAG:['谢拉格','谢拉格','谢拉格','谢拉格'],
  S2_TWO_KJERAG:['谢拉格','谢拉格','拉特兰','叙拉古'],
  S3_FOUR_DISTINCT:['谢拉格','拉特兰','叙拉古','阿戈尔'],
});
const p95=(n)=>n===0?0:n; // keep 0 explicit for rates
function createPlayer(index,major,target){
  return {index,major,target:new Set(target),shopLevel:1,gold:0,
    normals:new Map(),elites:new Set(),purchaseCount:0,paidRefreshes:0,totalRefreshes:0,
    goldPurchases:0,goldUpgrades:0,goldRefreshes:0,firstEightAt:null,
    saleBoost:new Set(),saleEvents:[],saleAttempts:0,saleReacquired:0,
    freeRefreshes:0,refreshAudit:[],
    invalidMoney:false,draws:0,hitOffers:0,rounds:[],normalCopiesPurchased:0};
}
function buyCost(card){
  const spec=card.specialEconomy;
  // One approved exception, do not overwrite unknown price with fake final custom value.
  return spec?.status==='已定稿'&&Number.isFinite(spec.buyPrice)?spec.buyPrice:3;
}
function compareOffer(a,b,p,db){
 const nA=p.normals.get(a)||0,nB=p.normals.get(b)||0;
 const score=(name,n)=> n===2?30:n===1?20:10;
 return score(b,nB)-score(a,nA)||(db.get(b).tier-db.get(a).tier)||a.localeCompare(b);
}
function playerSlots(p){return p.elites.size+[...p.normals.values()].reduce((x,y)=>x+y,0);}
function attemptOfferPurchases(p,offer,pool,db){
  const indices=offer.filter((id)=>id&&p.target.has(id)&&!p.elites.has(id));
  indices.sort((a,b)=>compareOffer(a,b,p,db));
  for(const name of indices){
    if(p.elites.has(name))continue;
    const normals=p.normals.get(name)||0;
    if(normals>=3)throw new Error('impossible 3 held unmerged');
    const cost=buyCost(db.get(name));
    if(p.gold<cost)continue;
    const postMerge=normals===2;
    // The source hand/field model is not yet integrated; bounded proxy under 8 board + 10 bench.
    if(!postMerge && playerSlots(p)+1>EXPERIMENT.boardCapacity+EXPERIMENT.benchCapacity)continue;
    p.gold-=cost;p.goldPurchases+=cost;p.purchaseCount++;p.normalCopiesPurchased++;
    pool.purchase(name,p);
    // One purchase clears any pending boost for this identity, including if two cards were held.
    const outstanding=p.saleEvents.filter(e=>e.name===name && e.repurchaseRound===null);
    if(outstanding.length){for(const e of outstanding)e.repurchaseRound=p._round;p.saleReacquired+=outstanding.length;}
    if(postMerge){p.normals.delete(name);p.elites.add(name);}else p.normals.set(name,normals+1);
  }
}
/** Only an actually owned ordinary copy can be sold. Sale cannot create a card or money. */
export function sellOneOwnedNormal(p,pool,db,round,refund=1) {
  const eligible=[...p.normals].filter(([name,count])=>count>0 && p.target.has(name) && !p.elites.has(name));
  // Stress case: deliberately pivot away from a partially-built target, then seek it again.
  // This is an assumption for testing sale recovery, not an optimal player strategy.
  eligible.sort((a,b)=>a[1]-b[1] || db.get(b[0]).tier-db.get(a[0]).tier || a[0].localeCompare(b[0]));
  if(!eligible.length)return false;
  const [name,count]=eligible[0];
  if(count===1)p.normals.delete(name);else p.normals.set(name,count-1);
  p.gold+=refund;p.sellIncome=(p.sellIncome||0)+refund;
  pool.sale(name,p);
  p.saleEvents.push({name,round,repurchaseRound:null});
  return true;
}
export function simulateTeam(seed,mode,scenario,source,{
  rounds=EXPERIMENT.rounds,
  freeRefreshes=EXPERIMENT.preferredFreeRefreshes,
  freeFromRound=EXPERIMENT.freeRefreshFromRound,
  soldBonus=EXPERIMENT.saleFeedbackMultiplier,
  stressSale=false,
  stressSaleRound=EXPERIMENT.stressSaleRound,
}={}){
  if(!Number.isInteger(freeRefreshes) || freeRefreshes<0 || freeRefreshes>EXPERIMENT.maxRefreshPerRound)throw Error('invalid free quota');
  if(!Number.isInteger(freeFromRound) || freeFromRound<1)throw Error('invalid free start round');
  if(!Number.isFinite(soldBonus) || soldBonus<1 || soldBonus>2)throw Error('invalid sale multiplier');
  if(!MODES.includes(mode))throw new Error('invalid policy');
  const majors=SCENARIOS[scenario];if(!majors)throw new Error('invalid scenario');
  const {cards,covenants,rules}=source;
  const db=makeCatalog(cards);const pool=new ResearchPool(db,mode,{coopMultiplier:EXPERIMENT.coopMultiplier,dynamic:{...DYNAMIC_PRESET,soldBonus}});
  const players=majors.map((major,index)=>createPlayer(index,major,chooseRoster(major,cards,covenants,rules)));
  if(freeFromRound!==rules.economy.endlessFreeRefreshFromRound)throw Error('free refresh start conflicts with canonical round 15');
  const rngs=players.map(p=>stream(seed,scenario,p.index));
  const checkpoints={};
  for(let round=1;round<=rounds;round++){
    for(let pi=0;pi<4;pi++){
      const p=players[pi],rng=rngs[pi];
      p._round=round;
      p.gold=Math.min(rules.economy.goldPerRound.cap,rules.economy.goldPerRound.start+(round-1)*rules.economy.goldPerRound.incrementPerRound);
      // At most one level-up per round. Only when the candidate earliest-round gate and funds permit it.
      const targetLevel=p.shopLevel+1;
      if(targetLevel<=6&&round>=EXPERIMENT.shopTierEarliestRound[targetLevel-1]){
        const cost=EXPERIMENT.tierUpgradePrice[targetLevel-2];
        if(p.gold>=cost){p.gold-=cost;p.shopLevel++;p.goldUpgrades+=cost;}
      }
      // A controlled roster-pivot stress event takes place within this round's budget.
      // Only the player-owned ordinary copy is eligible; the refund is from canonical data.
      if(stressSale && round===stressSaleRound){
        p.saleAttempts++;
        sellOneOwnedNormal(p,pool,db,round,rules.economy.sellCommon);
      }
      // 1 initial roll + at most N refreshes. Free quota is per player per round, non-cumulative.
      let freeUsed=0,paidUsed=0;
      for(let pass=0;pass<=EXPERIMENT.maxRefreshPerRound;pass++){
        if(p.elites.size===p.target.size)break;
        if(pass>0){
          // 1st to 5th manual refresh starting on round 15 are free; the 6th costs money.
          const isFree=round>=freeFromRound && pass<=freeRefreshes;
          const cost=isFree?0:rules.economy.refresh;
          if(p.gold<cost)break;
          p.gold-=cost;p.goldRefreshes+=cost;
          if(cost>0){p.paidRefreshes++;paidUsed++;}else {p.freeRefreshes++;freeUsed++;}
          p.totalRefreshes++;
        }
        const nSlots=EXPERIMENT.shopSlotsByTier[p.shopLevel-1], offer=[];
        for(let k=0;k<nSlots;k++)offer.push(pool.draw(p,rng()));
        p.draws+=offer.length;p.hitOffers+=offer.filter(id=>id&&p.target.has(id)&&!p.elites.has(id)).length;
        attemptOfferPurchases(p,offer,pool,db);
      }
      p.refreshAudit.push({round,free:freeUsed,paid:paidUsed});
      if(freeUsed>freeRefreshes || (round<freeFromRound && freeUsed!==0))throw Error('refresh free quota corrupted');
      if(p.gold<0){p.invalidMoney=true;throw new Error('negative gold at round '+round);}
      if(p.elites.size===8&&p.firstEightAt===null)p.firstEightAt=round;
      p.rounds.push({round,elites:p.elites.size,shopLevel:p.shopLevel});
    }
    if(EXPERIMENT.checkpointRounds.includes(round)){
      checkpoints[round]={elites:players.reduce((x,p)=>x+p.elites.size,0),
        allFourComplete:players.every(p=>p.elites.size===8),
        playersComplete:players.filter(p=>p.elites.size===8).length,
        playersAtSix:players.filter(p=>p.elites.size>=6).length};
    }
  }
  const allPlayerElites=players.map(p=>p.elites.size);
  return {seed,mode,scenario,rounds,checkpoints,
    elites:allPlayerElites,elitesTotal:allPlayerElites.reduce((a,b)=>a+b,0),
    anyComplete:allPlayerElites.some(n=>n===8),allComplete:allPlayerElites.every(n=>n===8),
    allShopLevelSix:players.every(p=>p.shopLevel===6),
    finishedRound:players.every(p=>p.firstEightAt!==null)?Math.max(...players.map(p=>p.firstEightAt)):null,
    freeRefreshPolicy:{freeRefreshes,freeFromRound,soldBonus,stressSale,stressSaleRound},
    sales:players.reduce((x,p)=>x+p.saleEvents.length,0),
    reacquiredAfterSale:players.reduce((x,p)=>x+p.saleReacquired,0),
    outstandingSaleBoosts:players.reduce((x,p)=>x+p.saleBoost.size,0),
    purchases:players.reduce((x,p)=>x+p.purchaseCount,0),
    paidRefreshes:players.reduce((x,p)=>x+p.paidRefreshes,0),
    freeRefreshes:players.reduce((x,p)=>x+p.freeRefreshes,0),
    refreshes:players.reduce((x,p)=>x+p.totalRefreshes,0),
    goldSpent:players.reduce((x,p)=>x+p.goldPurchases+p.goldRefreshes+p.goldUpgrades,0),
    oversubscription:pool.oversubscription,players:players.map(p=>({major:p.major,elites:p.elites.size,
      target:[...p.target],have:[...p.elites],firstEightAt:p.firstEightAt,
      refreshes:p.totalRefreshes,paidRefreshes:p.paidRefreshes,freeRefreshes:p.freeRefreshes,
      sales:p.saleEvents,saleBoostRemaining:[...p.saleBoost],refreshAudit:p.refreshAudit,
      spent:{purchases:p.goldPurchases,
      rerolls:p.goldRefreshes,upgrade:p.goldUpgrades},finalShopLevel:p.shopLevel}))};
}
export function mean(a){return a.reduce((x,y)=>x+y,0)/Math.max(1,a.length);}
export function summary(rows){
  const checkpoints={};
  for(const r of EXPERIMENT.checkpointRounds){checkpoints[r]={averageTeamElites:mean(rows.map(x=>x.checkpoints[r]?.elites??0)),
    fullTeamProbability:mean(rows.map(x=>+(x.checkpoints[r]?.allFourComplete??false))),
    averageCompletedPlayers:mean(rows.map(x=>x.checkpoints[r]?.playersComplete??0)),
    averagePlayersAtLeastSix:mean(rows.map(x=>x.checkpoints[r]?.playersAtSix??0))};}
  return {trials:rows.length,averageElites:mean(rows.map(x=>x.elitesTotal)),
    fullTeamProbability:p95(mean(rows.map(x=>+(x.allComplete)))),
    anyCompleteProbability:mean(rows.map(x=>+(x.anyComplete))),
    averagePaidRefreshes:mean(rows.map(x=>x.paidRefreshes)),
    averageFreeRefreshes:mean(rows.map(x=>x.freeRefreshes)),
    averageSales:mean(rows.map(x=>x.sales)),
    averageSaleReacquired:mean(rows.map(x=>x.reacquiredAfterSale)),
    reacquisitionRate:(den=>den?rows.reduce((s,r)=>s+r.reacquiredAfterSale,0)/den:null)(rows.reduce((s,r)=>s+r.sales,0)),
    averageGoldSpent:mean(rows.map(x=>x.goldSpent)),
    meanFirstFullTeamRoundAmongSuccesses:(a=>a.length?mean(a):null)(rows.map(x=>x.finishedRound).filter(x=>x!==null)),
    averageOversubscription:mean(rows.map(x=>x.oversubscription)),checkpoints};
}
export function pairedDelta(A,B,field){
  const by=new Map(A.map(r=>[r.seed,r]));const d=B.map(r=>{const a=by.get(r.seed);if(!a)throw Error('unpaired seed');return Number(r[field])-Number(a[field]);});
  const m=mean(d),v=d.length>1?d.reduce((s,x)=>s+(x-m)**2,0)/(d.length-1):0;
  return {meanDifference:m, ci95NormalApprox:[m-1.96*Math.sqrt(v/d.length),m+1.96*Math.sqrt(v/d.length)],
    unit:field==='elitesTotal'?'elite team cards':'other',method:'paired, normal approx, descriptive only'};
}
