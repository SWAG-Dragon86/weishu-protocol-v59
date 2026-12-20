import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { applyEconomyV2 } from '../rc3/economy-v2.mjs';
import { observeRc1Funds } from '../src/v59-rc1-economy.mjs';
import { observeRc2Economy } from './v59-rc2-economy.mjs';
const root=path.resolve(import.meta.dirname,'..');
const engine=path.join(root,'运行环境/v59-economy-v2-engine');
const old=JSON.parse(fs.readFileSync(path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/data/config.json'),'utf8'));
const out=path.join(root,'reports/v59-economy-v2/natural');fs.mkdirSync(out,{recursive:true});
Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research',SP_WEISHU_V58_RESEARCH:'0'});
const load=file=>import(pathToFileURL(path.join(engine,file)));
const {DATA,makeMatch}=await load('test/match/harness.js');
const {arrange,equipItems,buyScoreOf}=await load('server/match/bot.js');
const {collectViolations}=await load('server/match/invariants.js');
const majors=Object.keys(DATA.config.weishuRC1.bonds);
const strategies=['fast','steady','low-tier','level5-merge','economic','no-economic'];
const schedules={fast:[2,3,4,5,6],steady:[2,4,7,9,11],'low-tier':[4,7,10,13,17],'level5-merge':[2,4,7,9,22],economic:[2,4,7,9,11],'no-economic':[2,4,7,9,11]};
const original=JSON.parse(fs.readFileSync(path.join(root,'Stronghold-Protocol/data/versions/act2autochess-v2_1/config.json'),'utf8'));
const econKeys=/GOLD|COIN|FUND|REFRESH|DISCOUNT|SELL|COST/;
const isEconomic=id=>(DATA.chess[id]?.garrisonIds??[]).some(g=>econKeys.test(DATA.garrisons[g]?.effectKey??''));
const originalLike=()=>{const c=structuredClone(old);for(const [id,m] of Object.entries(c.modes)){const o=original.modes[id]??original.modes.mode_multi_normal;m.upgradePrices=o.upgradePrices;m.economy={...m.economy,income:o.economy?.income??original.economy.income,incomeCap:o.economy?.incomeCap??original.economy.incomeCap,chessPrice:o.economy?.chessPrice??original.economy.chessPrice,chessSell:o.economy?.chessSell??original.economy.chessSell};}return c;};
const profiles={old:()=>old,original:originalLike,v2:()=>applyEconomyV2(old,DATA.chess),cap14:()=>applyEconomyV2(old,DATA.chess,{cap:14}),cap16:()=>applyEconomyV2(old,DATA.chess,{cap:16}),cap19:()=>applyEconomyV2(old,DATA.chess,{cap:19}),free3:()=>applyEconomyV2(old,DATA.chess,{freeRefreshes:3}),free4:()=>applyEconomyV2(old,DATA.chess,{freeRefreshes:4})};
const [profile='v2',seedText='20261127',groupText='0',limitText='50']=process.argv.slice(2);const seed=Number(seedText),group=Number(groupText),end=Number(limitText);
const strictNoExtra=profile.startsWith('v2-strict');
const raw={...DATA,config:profiles[strictNoExtra?'v2':profile]()};
const digest=createHash('sha256').update(JSON.stringify(raw.config)).digest('hex');
const h=makeMatch({data:raw,mode:'coop',difficulty:'NORMAL',humans:4,seed,captureFrames:false,botRehearsal:0});
const m=h.m;
const money=observeRc1Funds(m),shops=observeRc2Economy(m,profile),rows=[],actions=[],incomeEvents=[],bossPoolEvents=[],battleResults=[];
let livePool=m.bossPool;
let poolRecord=null;
Object.defineProperty(m,'bossPool',{configurable:true,enumerable:true,get(){return livePool;},set(value){
  if(poolRecord&&livePool){poolRecord.final=livePool.hp;poolRecord.damageByPlayer=Object.fromEntries(livePool.byPlayer??[]);}
  livePool=value;poolRecord=null;
  if(value){poolRecord={round:m.round,max:value.maxHp,final:value.hp,damageByPlayer:{}};bossPoolEvents.push(poolRecord);const row=poolRecord;const original=value.damage;value.damage=function(...args){const done=original.apply(this,args);row.final=this.hp;row.damageByPlayer=Object.fromEntries(this.byPlayer);return done;};}
}});
const recordPool=(msg)=>{if(msg.t==='b.pool')bossPoolEvents.push({round:m.round,phase:m.phase,time:m.sched.now(),hp:msg.hp,max:msg.max});};
h.onBroadcast.push(recordPool);
h.onSend.push((id,msg)=>{if(msg.t==='b.pool')recordPool(msg);});
const originalDispatch=m.dispatch;
m.dispatch=function(ps,hook,ev,...args){const before={income:ev?.income,pending:ev?.pending};const result=originalDispatch.call(this,ps,hook,ev,...args);if(hook==='onBattleResult')battleResults.push({round:m.round,player:ps.playerId,result:ev});if(hook==='onIncome')incomeEvents.push({round:m.round,player:ps.playerId,base:before.income,pendingBefore:before.pending,incomeAfter:ev.income,pendingAfter:ev.pending});return result;};
const intent=Object.fromEntries(m.order.map((p,i)=>[p.playerId,{strategy:profile==='v2-strict-all'?'no-economic':strategies[(group*4+i)%strategies.length],major:majors[(group*4+i+(seed%11))%11]}]));
const record=(p,type,detail={})=>actions.push({round:m.round,player:p.playerId,type,...detail});
const snapshot=(p,phase,evaluatedRound=m.round)=>({round:evaluatedRound,nativeRound:m.round,player:p.playerId,...intent[p.playerId],phase,alive:p.alive,lp:p.lp,funds:p.funds,level:p.shop.level,upgradePrice:p.shop.upgradePrice,free:p.shop.freeRefreshes,layer:p.layers[intent[p.playerId].major]??0,members:p.bonds[intent[p.playerId].major]?.count??0,bonds:p.layers,board:[...p.board.values()].filter(q=>q.kind==='chess').map(q=>({id:q.id,uid:q.uid,elite:p.gd.isGolden(q.id),equipment:q.items?.map(i=>({id:i.id,uid:i.uid}))??[],dir:q.dir})),owned:p.allChess().map(q=>({id:q.id,uid:q.uid,elite:p.gd.isGolden(q.id)})),roundStats:{...p.round},stats:{...p.stats},route:m._v57Routes?.status(p.playerId,DATA.bonds[intent[p.playerId].major]?.name)});
function chooseOffers(p,target,strategy,availableFunds=()=>p.funds){for(let i=0;i<12&&p.offers.length;i++){const offer=p.offers[0];const candidates=offer.slots.map((s,idx)=>({s,idx})).filter(({s})=>!s.sold&&p.handSlot(s.kind)>=0&&availableFunds()>=s.price&&(strategy!=='no-economic'||s.kind!=='chess'||!isEconomic(s.id)));candidates.sort((a,b)=>Number(DATA.chess[b.s.id]?.bonds?.includes(target))-Number(DATA.chess[a.s.id]?.bonds?.includes(target))||p.gd.tierOf(b.s.id)-p.gd.tierOf(a.s.id));if(!candidates.length)break;const {idx,s}=candidates[0];const result=p.pickReward(idx);record(p,'reward',{source:offer.source,id:s.id,tier:offer.tier,success:result.ok});if(!result.ok)break;}}
function shop(p){
 const {strategy,major}=intent[p.playerId];
 const strict=strictNoExtra&&strategy==='no-economic';
 const spentAtStart=p.round.spent;let ordinarySale=0;
 const budget=()=>strict?Math.max(0,Math.min(p.funds,p.gd.income(m.round)+ordinarySale-(p.round.spent-spentAtStart))):p.funds;
 const guide=schedules[strategy];const target=(id)=>DATA.chess[id]?.bonds?.includes(major);
 const copies=id=>p.allChess().filter(q=>p.gd.baseIdOf(q.id)===id&&!p.gd.isGolden(q.id)).length;
 const ownedElite=id=>p.allChess().some(q=>p.gd.baseIdOf(q.id)===id&&p.gd.isGolden(q.id));
 const needBoard=()=>p.allChess().length<Math.min(p.deployCap, m.round<4?3:m.round<7?5:8);
 const wantLevel=()=>p.shop.level<6&&m.round>=guide[p.shop.level-1]&&(strategy!=='level5-merge'||p.shop.level<5||m.round>=22);
 const upgrade=()=>{if(wantLevel()&&budget()>=p.shop.upgradePrice){const cost=p.shop.upgradePrice;const res=p.levelUp();record(p,'level',{cost,success:res.ok,level:p.shop.level});return res.ok;}return false;};
 chooseOffers(p,major,strategy,budget);
 if(strategy==='fast') upgrade();
 for(let iter=0;iter<60;iter++){
  if(!p.alive||p.ready)break;
  const known=p.shop.slots.map((s,idx)=>({s,idx})).filter(({s})=>s&&!s.sold&&s.kind==='chess'&&(strategy!=='no-economic'||!isEconomic(s.id)));
  const scores=known.filter(({s})=>!ownedElite(s.id)&&(target(s.id)||needBoard()||copies(s.id)>=2||(strategy==='economic'&&isEconomic(s.id)))).map(({s,idx})=>({s,idx,cost:p.priceOf(s),score:(target(s.id)?35:0)+(copies(s.id)>=2?70:copies(s.id)*14)+(strategy==='economic'&&isEconomic(s.id)?30:0)+Math.min(25,Math.max(-20,buyScoreOf(m,p,s.id)))})).sort((a,b)=>b.score-a.score||a.idx-b.idx);
  const available=scores.find(c=>c.cost<=budget());
  if(available&&p.handSlot('chess')<0){arrange(m,p);const spare=p._chessLocations().find(l=>l.area==='hand'&&!p.gd.isGolden(l.piece.id)&&!target(l.piece.id)&&!(l.piece.items?.length)&&copies(p.gd.baseIdOf(l.piece.id))<2);if(p.handSlot('chess')<0&&spare){const rs=p.sell(spare.piece.uid);if(rs.ok)ordinarySale++;record(p,'sell-spare',{id:spare.piece.id,ok:rs.ok});} }
  if(wantLevel()&&strategy!=='fast'&&(!needBoard()||m.round>=4)&&!scores.some(c=>copies(c.s.id)>=2&&c.cost<=budget())&&budget()>=p.shop.upgradePrice+Math.min(3,p.funds)){if(upgrade())continue;}
  if(available&&p.handSlot('chess')>=0){const res=p.buy(available.idx);record(p,'buy-target',{id:available.s.id,cost:available.cost,target:target(available.s.id),ok:res.ok});if(res.ok){chooseOffers(p,major,strategy,budget);continue;}}
  if(wantLevel()&&upgrade())continue;
  if(!needBoard()&&m.round>=5){const item=p.shop.slots.map((s,idx)=>({s,idx})).find(({s})=>s?.kind==='item'&&!s.sold&&p.priceOf(s)<=budget()&&p.handSlot('item')>=0);if(item&&[...p.board.values()].some(q=>q.kind==='chess'&&(q.items?.length??0)<p.gd.equipSlots(q.id))){const price=p.priceOf(item.s);const res=p.buy(item.idx);record(p,'buy-item',{id:item.s.id,price,ok:res.ok});if(res.ok){equipItems(m,p);continue;}}}
  const outstanding=needBoard()||p.allChess().filter(q=>target(q.id)&&p.gd.isGolden(q.id)).length<8;
  if(!outstanding){record(p,'stop',{reason:'no-target-need'});break;}
  if(strict&&p.shop.freeRefreshes>0&&!(p._v54FreeBase>0)){record(p,'stop',{reason:'declined-extra-refresh'});break;}
  const cost=p.shop.freeRefreshes>0?0:p.gd.refreshPrice;
  if(scores.some(c=>c.cost>budget())){record(p,'unaffordable-target',{ids:scores.filter(c=>c.cost>budget()).map(c=>c.s.id),funds:p.funds});if(!p.shop.frozen)p.freeze();break;}
  if(budget()<3+cost||p.handSlot('chess')<0){record(p,'stop',{reason:budget()<3+cost?'budget-reserve':'hand-full',funds:p.funds});break;}
  const res=p.refresh();record(p,'refresh-search',{cost,ok:res.ok,hit:p.shop.slots.some(s=>s?.kind==='chess'&&!s.sold&&target(s.id))});if(!res.ok)break;
 }
 arrange(m,p);equipItems(m,p);chooseOffers(p,major,strategy,budget);arrange(m,p);
 const names=raw.config.weishuHumanPlaytest.information.majors[major];if(names&&p.bonds[major]?.count>=6&&(p.layers[major]??0)>=200){const result=m._v57Routes?.choose(p.playerId,names.routes[0],names.routes[0]==='legacy_rule_015'?'martial':undefined);record(p,'route',{id:names.routes[0],ok:result?.ok,error:result?.error});}
 if(p.personalChoice)m.autoPickPersonalChoice(p,'bot');if(!p.tempEmpty)p.resolveTemp();if(strict){const spent=p.round.spent-spentAtStart;const allowed=p.gd.income(m.round)+ordinarySale;if(spent>allowed)throw new Error('Strict budget exceeded');record(p,'strict-budget',{spent,allowed,ordinarySale,unusedExtra:Math.max(0,p.funds-budget())});}
}
let failure=null;const started=performance.now();
try {
 h.start();
 for(let r=1;r<=end;r++) {
  if(!h.drive(()=>h.ended!=null||(m.phase==='PREP'&&m.round>=r)))break;
  if(h.ended||m.round!==r)break;
  for(const p of m.order)if(p.alive){rows.push(snapshot(p,'open'));shop(p);rows.push(snapshot(p,'close'));}
  const violations=collectViolations(m);if(violations.length)throw new Error(violations.join('; '));
  for(const p of m.order)if(p.alive&&!p.ready)p.setReady(true);
  h.drive(()=>h.ended!=null||m.round>r||m.phase==='SETTLE');
  for(const p of m.order)rows.push(snapshot(p,'settle',r));
  if(r%5===0||r===14)console.log(profile,seed,group,'R'+r,m.order.map(p=>[p.lp,p.shop.level,p.alive]));
  if(h.ended)break;
 }
} catch(e){failure=e.stack;console.error(e.stack);}
let ledger;try{ledger=money();}catch(e){failure??=e.stack;}
const result={profile,seed,group,digest,intent,round:m.round,phase:m.phase,disabledBonds:[...m.disabledBonds],bannedCards:m.pool.banned,poolCards:[...m.pool.entries.keys()],outcome:h.ended??m.outcome,native:m._v54?.audit(),rows,actions,shopAudit:shops(),incomeEvents,bossPoolEvents,battleResults,ledger,failure,logs:h.logs,seconds:(performance.now()-started)/1000,formalAccepted:0};
fs.writeFileSync(path.join(out,`${profile}-${seed}-${group}.json`),JSON.stringify(result));
console.log(JSON.stringify({profile,seed,group,round:result.round,phase:result.phase,failure,seconds:result.seconds,native:result.native?.stats}));
m.dispose();if(failure)process.exitCode=1;






