#!/usr/bin/env node
/** 30 illustrative transaction replays. Synthetic offers, never legal shop odds. */
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {loadSSOT} from '../src/ssot.mjs';import {createRun,apply,eligibility} from '../src/economy.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const rules=loadSSOT(root).rules, names=rules.kjerag.squad;
const gear=JSON.parse(fs.readFileSync(path.join(root,'upstream-adapter/data/V4.3_候选装备_研究用途.json'),'utf8'));
const out=path.join(root,'results','v52');fs.mkdirSync(out,{recursive:true});
function shuffle(a,seed){let s=seed>>>0;const res=[...a];for(let i=res.length-1;i>0;i--){s=(Math.imul(s,1664525)+1013904223)>>>0;const j=s%(i+1);[res[i],res[j]]=[res[j],res[i]]}return res;}
const rows=[];const first=[];
for(let i=0;i<30;i++){
 const supply=i<10?'PLENTIFUL_TWO_PER_ROUND':i<20?'SLOW_ONE_PER_ROUND':'ALTERNATING_ZERO_TWO';
 const st=createRun(rules),order=shuffle([...names,...names,...names],20261117+i);
 let next=0,doneRound=null;const errors=[];
 for(let r=1;r<=30;r++){
  apply(st,{type:'newRound',round:r});
  const offerCount=supply==='PLENTIFUL_TWO_PER_ROUND'?2:supply==='SLOW_ONE_PER_ROUND'?1:r%2===0?2:0;
  const offers=order.slice(next,next+offerCount);
  next+=offers.length;
  apply(st,{type:'setShopOffers',offers,provenance:'V52_SYNTHETIC_ASSUMED_AVAILABILITY'});
  for(const name of offers){if(st.gold>=rules.economy.buyCommon)apply(st,{type:'buy',name});else errors.push(`insufficient gold round ${r}`)}
  for(const name of names)if((st.ownership[name]||0)>=3&&!st.elites[name])apply(st,{type:'mergeElite',name});
  if(!doneRound&&names.every(x=>st.elites[x]))doneRound=r;
 }
 if(!doneRound||errors.length)throw Error('synthetic fixture failed:'+i+': '+errors.join('|'));
 for(const name of names)apply(st,{type:'deploy',name});
 apply(st,{type:'activateBonusStacking',stackerIds:['雪猎','灵知'],evidence:'UNVERIFIED'});
 for(const name of names)for(const itemId of gear.equipment[name])apply(st,{type:'grantGear',name,itemId,receipt:'TEST_ONLY'});
 apply(st,{type:'stack',eventId:`scenario${i}:synthetic200`,amount:200,origin:'SYNTHETIC'});
 apply(st,{type:'chooseEvolution',route:i%2?'永冻':'破冰'});
 apply(st,{type:'stack',eventId:`scenario${i}:synthetic100`,amount:100,origin:'SYNTHETIC'});
 const e=eligibility(st);if(e.status!=='BLOCKED_FORMAL')throw Error('synthetic source unexpectedly approved');
 rows.push({scenario:i+1,supply,firstEliteAllRound:doneRound,endRound:st.round,route:e.route,layers:e.layer,
  eliteCount:Object.keys(st.elites).length,gearCount:Object.values(st.itemsByUnit).reduce((s,a)=>s+a.length,0),
  smokeComplete:e.smokeComplete,formalReady:false,blockers:e.blockers,historyEvents:st.history.length});
 if(i===0)first.push(...st.history);
}
const report={schema:'weishu.v52.synthetic-economy-constraints/1',status:'SYNTHETIC_ONLY',fixtureCount:30,
 smokeCompleteCount:rows.filter(r=>r.smokeComplete).length,formalReadyCount:0,realEconomyTests:0,
 source:'V5.0 event state machine; user-confirmed common coin rules, no authentic shop offer generator',
 unsupported:['four-player shared finite stock quantities','store tier/odds matrix','level-up costs','economic route for golden loot','live stacking rates','true 200/300 layer attainment'],
 warning:'These 30 replays do NOT count as 30 authentic runs. Assumed shop offers and artificial layer grants.',
 results:rows,firstEventLedger:first};
fs.writeFileSync(path.join(out,'V5.2_30种经济约束回放_明确合成.json'),JSON.stringify(report,null,2)+'\n');
const cols=['scenario','supply','firstEliteAllRound','endRound','route','layers','eliteCount','gearCount','smokeComplete','formalReady','historyEvents'];
fs.writeFileSync(path.join(out,'V5.2_30种经济回放摘要.csv'),[cols.join(','),...rows.map(x=>cols.map(k=>JSON.stringify(x[k])).join(','))].join('\n')+'\n');
console.log(`[V5.2 ECON] 30 synthetic state replays; 30 transaction gates consistent, 0 real economy results, 0 formally accepted.`);
