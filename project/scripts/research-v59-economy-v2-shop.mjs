import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { applyEconomyV2 } from '../rc3/economy-v2.mjs';
const root=path.resolve(import.meta.dirname,'..');
const engine=path.join(root,'运行环境/v59-economy-v2-engine');
const source=path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const sampleSeed=Number(process.argv[2]??20261127);const out=path.join(root,'reports/v59-economy-v2',...(sampleSeed===20261127?[]:['shop-seed-'+sampleSeed]));fs.mkdirSync(out,{recursive:true});
Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research',SP_WEISHU_V58_RESEARCH:'0'});
const load=file=>import(pathToFileURL(path.join(engine,file)));
const {DATA,makeMatch}=await load('test/match/harness.js');
const {v54Weights}=await load('server/match/weishuV54.mjs');
const {shopWeightScale}=await load('server/match/bondsMeta.js');
const {GameData}=await load('server/match/gamedata.js');
const old=JSON.parse(fs.readFileSync(path.join(source,'data/config.json'),'utf8'));
const gd=new GameData(DATA,'mode_multi_normal');
const majorIds=Object.keys(DATA.config.weishuRC1.bonds);
const csv=(file,rows)=>{const keys=[...new Set(rows.flatMap(Object.keys))];const field=v=>'"'+String(typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,file),[keys.map(field).join(','),...rows.map(r=>keys.map(k=>field(r[k])).join(','))].join('\n')+'\n');};
const json=(file,value)=>fs.writeFileSync(path.join(out,file),JSON.stringify(value,null,2));
const h=makeMatch({data:DATA,mode:'coop',difficulty:'NORMAL',humans:4,seed:sampleSeed,captureFrames:false}).start();
h.toPrep(1);
const p=h.m.order[0];
const pool=h.m.pool;
const roster=gd.visibleChess.map(id=>{const c=gd.chess(id);return {id,name:c.name,identity:c.weishuRC1Id,tier:gd.tierOf(id),golden:gd.goldenIdOf(id),normalBuy:gd.chessPrice(id),normalSell:gd.sellPrice(id),soloWeight:new GameData(DATA,'mode_single_normal').poolCopies(id),coopWeight:gd.poolCopies(id),availableInSeed:pool.has(id),major:c.bonds.filter(b=>majorIds.includes(b)),bonds:c.bonds};});
csv('actual-roster-weights.csv',roster);json('actual-roster-weights.json',roster);
const distribution=[],statistics=[],raw={seed:sampleSeed,scope:'NATIVE_SHOP_SAMPLING',perLevel:10000,rosterCount:roster.length,shops:{},rewards:[]};
const byId=new Map(roster.map(c=>[c.id,c]));
const budgets=[6,7,9,12,14,15,16,19];
const quantile=(vals,q)=>vals[Math.min(vals.length-1,Math.ceil(q*vals.length)-1)]??null;
function sampleGoal(shops,indices,goalId,pred,copies,level,cost=3) {
  // Each independent starting point sees a native shop for free. The sampled window retains all multi-hit shops.
  // It is a search-only experiment: no cards, rewards or money are injected into a Match.
  const gaps=[],spent=[],budgetFail=Object.fromEntries(budgets.flatMap(b=>[0,3,4,5].map(f=>[`${b}/${f}`,0])));
  let censored=0;
  for(const start of indices){
    let remain=copies, hits=0, refresh=0;
    for(let i=start;i<shops.length&&remain>0;i++) {
      hits=shops[i].filter(pred).length;remain-=Math.min(remain,hits);refresh=i-start;
    }
    if(remain>0){censored++;continue;}
    gaps.push(refresh);spent.push(refresh+copies*cost);
    for(const b of budgets)for(const f of [0,3,4,5])if(copies*cost+Math.max(0,refresh-f)>b)budgetFail[`${b}/${f}`]++;
  }
  gaps.sort((a,b)=>a-b);spent.sort((a,b)=>a-b);
  const empirical=shops.filter(s=>s.some(pred)).length/shops.length;
  const n=gaps.length;
  return {level,goal:goalId,copies,hitRate:empirical,samples:n,censored,meanRefresh:n?gaps.reduce((a,b)=>a+b,0)/n:null,median:quantile(gaps,.5),p75:quantile(gaps,.75),p90:quantile(gaps,.9),p95:quantile(gaps,.95),meanCost:n?spent.reduce((a,b)=>a+b,0)/n:null,p95Cost:quantile(spent,.95),budgetFailure:Object.fromEntries(Object.entries(budgetFail).map(([k,v])=>[k,(v+censored)/indices.length]))};
}
for(let level=1;level<=6;level++) {
  p.shop.level=level;
  const rows=v54Weights(pool,{maxTier:level,extra:p.diyRollEntries(),weightScale:shopWeightScale(gd,p)},p);
  const total=rows.reduce((s,x)=>s+x.weight,0);
  const shops=[];const counts={};
  for(let i=0;i<10000;i++) {
    p.rollShop();const slots=p.shop.slots.filter(Boolean).map(s=>s.id);shops.push(slots);
    for(const id of slots){const c=byId.get(id);if(c)counts[c.tier]=(counts[c.tier]??0)+1;}
  }
  raw.shops[level]=shops;
  const valid=Object.values(counts).reduce((a,b)=>a+b,0);
  for(let tier=1;tier<=6;tier++)distribution.push({level,tier,chessSlots:gd.shopSlots(level).chess,itemSlots:gd.shopSlots(level).item,weightShare:rows.filter(x=>x.tier===tier).reduce((s,x)=>s+x.weight,0)/total,empiricalShare:(counts[tier]??0)/valid});
  const starts=Array.from({length:256},(_,i)=>i*20);
  for(const card of roster.filter(c=>rows.some(row=>row.id===c.id))) {
    for(const copies of [1,3]) statistics.push(sampleGoal(shops,starts,card.id,id=>id===card.id,copies,level));
  }
  for(const major of majorIds) statistics.push(sampleGoal(shops,starts,major,id=>byId.get(id)?.major.includes(major),1,level));
  console.log('shop level',level,'samples',shops.length,'goals',statistics.length);
}
p.shop.level=5;
for(let i=0;i<10000;i++) {
  const offer=p.pushRewardOffer('isolated-probability-probe');
  raw.rewards.push(offer?.slots.map(s=>s.id)??[]);
  if(offer){assert.equal(offer.tier,6);p.offers.pop();}
}
const rewardRows=roster.filter(c=>c.tier===6).map(c=>({id:c.id,name:c.name,tier:6,hitRate:raw.rewards.filter(s=>s.includes(c.id)).length/raw.rewards.length,samples:raw.rewards.length,offerCost:gd.rewardOffer().price}));
json('shop-samples.json',raw);json('search-statistics.json',statistics);csv('search-statistics.csv',statistics);csv('shop-tier-probabilities.csv',distribution);csv('level5-merge-reward-probabilities.csv',rewardRows);
const originalFile=path.join(root,'Stronghold-Protocol/data/versions/act2autochess-v2_1/config.json');
const original=JSON.parse(fs.readFileSync(originalFile,'utf8'));
const origChess=JSON.parse(fs.readFileSync(path.join(path.dirname(originalFile),'chess.json'),'utf8'));
const og=new GameData({...DATA,config:original,chess:origChess},'mode_multi_normal');
const oldGd=new GameData({...DATA,config:old},'mode_multi_normal');
csv('economic-comparison.csv',Array.from({length:50},(_,i)=>({round:i+1,upstreamReplica:og.income(i+1),old:oldGd.income(i+1),v2:gd.income(i+1)})));
json('upstream-parity.json',{pin:fs.readFileSync(path.join(root,'Stronghold-Protocol/.yoshu-source-revision'),'utf8').trim(),source:originalFile,sourceClassification:'PINNED REPLICA CONFIG; official exact values not inferred',incomeFormula:original.economy.incomeFormula,assumedAfterRound:original.economy.incomeAssumedAfterRound,upgradePrices:og.upgradePrices(),priceByTier:original.economy.chessPrice,sellByTier:original.economy.chessSell,slots:Object.fromEntries([1,2,3,4,5,6].map(l=>[l,og.shopSlots(l)])),reward:og.rewardOffer(),lastRound:og.lastRound,refresh:og.refreshPrice,poolCopies:original.economy.poolCopies,currentPoolPolicy:h.m._v54.policy,currentShopWeights:DATA.config.weishuHumanPlaytest.shopWeights});
h.m.dispose();
console.log('Completed native shop sampling; roster='+roster.length+', results='+statistics.length);


