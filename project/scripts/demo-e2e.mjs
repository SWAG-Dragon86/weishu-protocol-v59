/** Start-to-Boss transaction-chain fixture. NOT a valid economic path. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadSSOT} from '../src/ssot.mjs';
import {createRun,apply,eligibility} from '../src/economy.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const rules=loadSSOT(root).rules;
const st=createRun(rules);
const names=rules.kjerag.squad;
// 24 purchases in 12 rounds = 8 elites. Shop fixture is force-fed by this
// program. It cannot establish shop-tier, shop-odds or global-stock legality.
let schedule=[...names,...names,...names];
for(let round=1;round<=12;round++){
 apply(st,{type:'newRound',round});
 const offers=schedule.splice(0,2);
 apply(st,{type:'setShopOffers',offers,provenance:'SYNTHETIC_FOR_PIPELINE_TEST'});
 for(const name of offers)apply(st,{type:'buy',name});
 for(const name of names)if((st.ownership[name]??0)>=3 && !st.elites[name])apply(st,{type:'mergeElite',name});
}
for(const name of names)apply(st,{type:'deploy',name});
apply(st,{type:'activateBonusStacking',stackerIds:['雪猎','灵知'],evidence:'UNVERIFIED'});
for(const name of names){
 for(const id of ['chess_item_5_02_e_b','chess_item_6_06_e_b'])apply(st,{type:'grantGear',name,itemId:id,receipt:'TEST_ONLY'});
}
apply(st,{type:'stack',eventId:'synthetic-start-199',amount:199,origin:'SYNTHETIC'});
apply(st,{type:'stack',eventId:'synthetic-to-200',amount:1,origin:'SYNTHETIC'});
apply(st,{type:'chooseEvolution',route:'破冰'});
apply(st,{type:'stack',eventId:'synthetic-300',amount:100,origin:'SYNTHETIC'});
const result={kind:'V5.0 synthetic end-to-end STATE MACHINE only',
 description:'scripted shop -> 24 copy purchases -> 8 elite merges -> grant 16 items -> 200 evolution -> 300 layers -> STRICT BATTLE GATE',
 verdict:eligibility(st),events:st.history,explicitLimitations:['No real shop pool/odds','No validated upgrades or purchase costs','No real gear income','No real stack sources','No source Battle.js execution']};
const out=path.join(root,'results','V5.0_谢拉格经济到Boss准入_合成事件回放.json');
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({eventCount:result.events.length,verdict:result.verdict,report:out},null,2));
if(result.verdict.status==='FORMAL_READY')throw new Error('Critical: synthetic fixture incorrectly passed formal gate');
