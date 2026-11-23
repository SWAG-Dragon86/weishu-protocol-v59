#!/usr/bin/env node
/** V5.6 paired P1 optimizer vs preserved V5.5 baseline.
 * Calls only native PlayerState methods. Same seeds and original economy rules.
 * No grants, forced shops, layer injection, or card substitutions.
 * Records provenance for every natural inventory and produces a strictly gated P2 bridge.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {V56_POLICY,buildStrictRoster,countGoldens,chooseShopTarget,shouldUpgrade,canSpendOnGear,
  maxRefreshes,canAffordRefresh,routeCatalog,buildEconomicReceipt,formalAdmission} from '../src/v56-economy-policy.mjs';
const argv=process.argv.slice(2),val=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repo=path.resolve(val('--engine',''));
const out=path.resolve(val('--out',path.join(root,'results/v56-p1p2')));
const count=Number(val('--seeds','24')),lastRound=Number(val('--end-round','30'));
const strategy=val('--strategy','efficient');
if(!['efficient','standard'].includes(strategy))throw Error('strategy must be efficient or standard');
const pin='55f528e9fc4872388360ee85e13eca8594856204';
if(!Number.isInteger(count)||count<1||count>200)throw Error('seeds must be 1..200');
if(!Number.isInteger(lastRound)||lastRound<17||lastRound>40)throw Error('end-round must be 17..40');
const marker=path.join(repo,'.yoshu-source-revision');
const rev=fs.existsSync(path.join(repo,'.git'))?(()=>{try{return execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim();}catch{return null;}})():null;
if((rev??(fs.existsSync(marker)?fs.readFileSync(marker,'utf8').trim():null))!==pin)throw Error('Pinned native repo mismatch');
const {auditSSOT}=await import('../src/ssot.mjs');
assert.ok(auditSSOT(root,{checkLock:true}).ok,'V5.0 SSOT checksum drift');
const cov=JSON.parse(fs.readFileSync(path.join(root,'data/covenants.json')));
const rules=JSON.parse(fs.readFileSync(path.join(root,'data/rules.json')));
const routes=JSON.parse(fs.readFileSync(path.join(root,'data/routes.json'))).routes;
const majors=Object.fromEntries(cov.major.map(x=>[x.name,x]));
const targetMajors=['谢拉格','拉特兰','叙拉古','阿戈尔'];
process.env.SP_WEISHU_V54='1';
const imp=(p)=>import(pathToFileURL(path.join(repo,p)).href);
const {makeMatch,legalTileFor}=await imp('test/match/harness.js');
const {FakeBattle}=await imp('test/match/fakeBattle.js');
const {collectViolations}=await imp('server/match/invariants.js');
const {Battle}=await imp('server/sim/Battle.js');
const sha=s=>crypto.createHash('sha256').update(typeof s==='string'?s:JSON.stringify(s)).digest('hex');
fs.mkdirSync(out,{recursive:true});
const write=(name,obj)=>fs.writeFileSync(path.join(out,name),JSON.stringify(obj,null,2)+'\n','utf8');
const allOwned=ps=>ps._chessLocations().map(x=>x.piece);
function moveFromHand(m,ps,trace){
 let moved=0;
 for(const loc of ps._chessLocations().filter(x=>x.area==='hand')){
  if(ps.deployCount>=ps.deployCap)break;
  const xy=legalTileFor(m,ps,loc.piece.id);
  if(!xy)continue;
  if(ps.move(loc.piece.uid,{area:'board',row:xy[0],col:xy[1]})?.ok){moved++;trace.push({type:'move',round:m.round,uid:loc.piece.uid});}
 }
 return moved;
}
function saleIfBlocking(m,ps,roster,metrics){
 if(ps.handSlot('chess')>=0)return false;
 moveFromHand(m,ps,metrics.trace);
 if(ps.handSlot('chess')>=0)return true;
 // A native trait may grant an off-roster ordinary card. Sell only such a card, never a needed copy.
 const eligible=new Set(roster.chosen.map(x=>x.id));
 const loc=ps._chessLocations().find(x=>x.area==='hand'&& !eligible.has(ps.gd.baseIdOf(x.piece.id)));
 if(!loc)return false;
 const before=ps.funds;
 if(ps.sell(loc.piece.uid)?.ok){metrics.sells++;metrics.trace.push({type:'sell',uid:loc.piece.uid,id:loc.piece.id,round:m.round,gain:ps.funds-before});return true;}
 return false;
}
function buyTarget(m,ps,roster,metrics){
 let did=0;
 for(let i=0;i<14;i++){
  const x=chooseShopTarget(ps,roster);if(!x)break;
  if(ps.handSlot('chess')<0&&!saleIfBlocking(m,ps,roster,metrics))break;
  const before=new Set(allOwned(ps).map(p=>p.uid));const merges=ps.stats.merges;
  const money=ps.funds;
  const ans=ps.buy(x.slot);
  if(!ans?.ok){metrics.rejected++;break;}
  const newPieces=allOwned(ps).filter(p=>!before.has(p.uid));
  metrics.chessBuys++;metrics.merges+=ps.stats.merges-merges;did++;
  metrics.trace.push({type:'buy',id:x.offer.id,round:m.round,price:money-ps.funds,
    newOwned:newPieces.map(p=>({uid:p.uid,id:p.id,elite:ps.gd.isGolden(p.id)})),
    merged:ps.stats.merges>merges,from:'native-shop'});
 }
 return did;
}
function gear(m,ps,roster,metrics){
 // No gear before 4 actual matching elites. Never replace good existing equipment just for test counts.
 if(strategy==='efficient'&&!canSpendOnGear(ps,roster,m.round))return 0;
 const options=ps.shop.slots.map((s,i)=>({s,i})).filter(x=>x.s&&!x.s.sold&&x.s.kind==='item'&&
  ps.priceOf(x.s)<=ps.funds&&ps.gd.item(x.s.id)?.itemType==='EQUIP');
 if(!options.length)return 0;
 const own=allOwned(ps),eliteIds=new Set(roster.chosen.map(x=>ps.gd.goldenIdOf(x.id)));
 const normalIds=new Set(roster.chosen.map(x=>x.id));
 const holder=own.find(p=>(eliteIds.has(p.id)||(strategy==='standard'&&normalIds.has(p.id)))&&((p.items||[]).length<2));
 if(!holder||ps.handSlot('item')<0)return 0;
 const opt=options[0],old=new Set(ps.itemCards().map(x=>x.uid));
 const money=ps.funds;
 if(!ps.buy(opt.i)?.ok){metrics.rejected++;return 0;}
 metrics.itemBuys++;
 const fresh=ps.itemCards().find(x=>!old.has(x.uid)&&x.id===opt.s.id);
 metrics.trace.push({type:'buyItem',round:m.round,item:opt.s.id,price:money-ps.funds,
  uid:fresh?.uid??null,from:'native-shop'});
 if(!fresh)return 1; // Native auto-item merge may change UID; no false equip provenance.
 let equip=ps.equip(fresh.uid,holder.uid);
 if(!equip?.ok){moveFromHand(m,ps,metrics.trace);equip=ps.equip(fresh.uid,holder.uid);}
 if(equip?.ok){
  metrics.itemEquips++;
  metrics.legalItems.push({id:opt.s.id,itemUid:fresh.uid,targetUid:holder.uid,
    targetId:holder.id,round:m.round,source:'native-shop',equippedWithNativeMethod:true});
  metrics.trace.push({type:'equip',round:m.round,itemUid:fresh.uid,targetUid:holder.uid});
 }else metrics.equipRejected++;
 return 1;
}
const outputs=[],perRound=[],errors=[],nativeProbes=[];
const routesReport=routeCatalog(routes,cov.major);
write('V5.6_22条进化路线实现阻塞台账.json',{
  ...routesReport,minimumMemberCount:6,minimumLayer:200,
  note:'Mechanism text is preserved in locked V5.0 SSOT. The pinned native Match lacks the bespoke event effects. This file is a verification registry and does not enable or substitute route effects.',
  formalImplemented:0});
for(let index=0;index<count;index++){
 const seed=20261119+index;let h;
 try{
  h=makeMatch({mode:'coop',difficulty:'NORMAL',humans:4,bots:0,seed,
    fake:true,botRehearsal:0,instant:true,captureFrames:false});
  const m=h.m;assert.ok(m._v54,'V5.4 integrated economy patch missing');
  FakeBattle.script=b=>({duration:b.kind==='boss'||b.kind==='hidden'?Infinity:2,
    bossDps:b.kind==='boss'||b.kind==='hidden'?1e12:0,leaks:{},coins:{},layerGains:{}});
  h.start();let rosters=null,stats=null;
  for(let round=1;round<=lastRound;round++){
   h.toPrep(round,{maxSteps:500000});
   if(!rosters){
    rosters=m.order.map((ps,i)=>buildStrictRoster(m.gd,m.pool,targetMajors[i],majors,rules));
    stats=m.order.map(ps=>({player:ps.playerId,chessBuys:0,itemBuys:0,itemEquips:0,merges:0,
      sells:0,rejected:0,equipRejected:0,refreshes:0,paidRefreshes:0,levelUps:0,
      trace:[],legalItems:[]}));
   }
   for(let p=0;p<m.order.length;p++){
    const ps=m.order[p],roster=rosters[p],rec=stats[p];
    if((strategy==='efficient'?shouldUpgrade(ps,round):([2,4,6,8,10,12,14,16].includes(round)&&ps.shop.level<ps.gd.maxShopLevel&&ps.funds>=ps.shop.upgradePrice))&&ps.levelUp()?.ok){rec.levelUps++;rec.trace.push({type:'levelUp',round,level:ps.shop.level});}
    moveFromHand(m,ps,rec.trace);buyTarget(m,ps,roster,rec);
    gear(m,ps,roster,rec);
    for(let j=0;j<(strategy==='standard'?(round<15?4:10):maxRefreshes(round));j++){
      if(!canAffordRefresh(ps,roster))break;
      const cash=ps.funds,free=ps.shop.freeRefreshes;
      if(!ps.refresh()?.ok)break;
      rec.refreshes++;if(free===0)rec.paidRefreshes++;
      rec.trace.push({type:'refresh',round,fromFree:free>0,cost:cash-ps.funds});
      buyTarget(m,ps,roster,rec);gear(m,ps,roster,rec);
    }
    const all=allOwned(ps);
    perRound.push({seed,round,player:ps.playerId,major:roster.major,exactMapped:roster.chosen.length,
      eliteTargeted:countGoldens(ps,roster),nativeGold:all.filter(p=>ps.gd.isGolden(p.id)).length,
      equipsOnElites:all.filter(p=>ps.gd.isGolden(p.id)).reduce((n,p)=>n+(p.items?.length||0),0),
      gold:ps.funds,shopLevel:ps.shop.level,chessBuys:rec.chessBuys,itemBuys:rec.itemBuys,
      paidRefreshes:rec.paidRefreshes,nativeLayers:Object.values(ps.layers).reduce((a,v)=>a+(Number(v)||0),0)});
   }
   const errorsNow=collectViolations(m);
   assert.deepEqual(errorsNow,[],`Native invariant violation seed ${seed} round ${round}: ${errorsNow.slice(0,10).join('; ')}`);
  }
  const receipts=m.order.map((ps,i)=>buildEconomicReceipt(ps,rosters[i],{
    seed,round:m.round,transactions:stats[i].trace,legalItems:stats[i].legalItems}));
  // Reconcile each equipped item UID to a successful shop-buy and native equip receipt.
  const admits=receipts.map((receipt,i)=>{
    const itemIds=new Set(stats[i].legalItems.filter(x=>x.equippedWithNativeMethod).map(x=>x.itemUid));
    const wore=receipt.roster.flatMap(x=>x.equipment.flatMap(e=>e.items)).map(x=>x.uid);
    const proven=wore.length===16&&wore.every(uid=>itemIds.has(uid));
    return formalAdmission(receipt,{allEquipmentProven:proven,modulesVerified:false,routesVerified:false});
  });
  const snapshots=receipts.map((receipt,i)=>({
    ...Object.fromEntries(Object.entries(receipt).filter(([k])=>k!=='transactions')),
    receiptHash:sha(receipt),admission:admits[i],
    counts:{buys:stats[i].chessBuys,gearBuys:stats[i].itemBuys,merges:stats[i].merges,
      gearEquips:stats[i].itemEquips,refreshes:stats[i].refreshes,paid:stats[i].paidRefreshes,sells:stats[i].sells}
  }));
  const transitions=m._v54.audit().transitions;
  assert.ok(transitions.some(x=>x.t==='boss14-cleared-enter-endless'||x.t==='hidden-core-finished-enter-endless'));
  const economicsReady=admits.every(x=>x.eligible);
  outputs.push({seed,success:true,reached:lastRound,source:'PINNED_NATIVE_MATCH',
    combat:'UPSTREAM_FAKEBATTLE',legalEconomy:true,completeBossInput:economicsReady,
    verifiedNatural300Layers:false,formalBossAccepted:0,players:snapshots,
    transitions:transitions.filter(x=>x.t.includes('endless')),blocked:admits.flatMap(x=>x.reasons)});
  // Save immutable, naturally obtained Battle inputs in the actual Match PREP.  These can be
  // replayed by the same native Battle, but are R30 *ordinary-wave* probes, not Boss-300 admission.
  if(index<2){
    for(let i=0;i<m.order.length;i++){
      const ps=m.order[i];const opts=m._normalOpts(ps);
      const entry={schema:'weishu.v56.native-probe/1',seed,player:ps.playerId,round:lastRound,
        actualLayers:{...ps.layers},economyReceiptHash:sha(receipts[i]),
        probeType:'R30 native normal-wave, naturally purchased equipment and owned cards',
        admittedTo300Boss:false,opts};
      const asText=JSON.stringify(entry);
      const name=`V5.6_天然阵容原生普通战斗_${seed}_${ps.playerId}.json`;
      fs.writeFileSync(path.join(out,name),asText+'\n','utf8');
      nativeProbes.push({seed,player:ps.playerId,path:name,sha256:sha(asText),receiptHash:sha(receipts[i])});
    }
  }
  console.log(`[V5.6 P1:${strategy}] ${index+1}/${count} R${lastRound} mapped=${rosters.map(x=>x.chosen.length).join('/')} elite=${receipts.map(x=>x.targetElite).join('/')} bossEligible=${economicsReady}`);
 }catch(e){errors.push({seed,error:String(e?.stack||e)});console.error(`[V5.6 P1] FAILED ${seed} ${String(e?.stack||e)}`);break;}
 finally{try{h?.m?.dispose()}catch{}}
}
const csv=(file,rows)=>{
 const keys=[...new Set(rows.flatMap(x=>Object.keys(x)))],esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 fs.writeFileSync(path.join(out,file),[keys.join(','),...rows.map(x=>keys.map(k=>esc(x[k])).join(','))].join('\n')+'\n');
};
csv('V5.6_P1_逐回合策略统计.csv',perRound);
const report={schema:'weishu.v56.p1.native-study/1',pin,strategy,success:outputs.length===count&&errors.length===0,
 completed:outputs.length,planned:count,playersPerMatch:4,realRoundProgression:true,realMatchEconomy:true,
 realCombat:false,combat:'FAKEBATTLE',realBoss25Acceptance:0,
 strictSSOTRosterMapping:true,missingOfficialCardsNotFilled:true,routeRegistryCount:routesReport.total,
 routeEventsIntegrated:0,natural300LayerProven:0,
 allFourEightElite:outputs.filter(x=>x.players.every(p=>p.targetElite===8)).length,
 allFourStrictMapping:outputs.filter(x=>x.players.every(p=>p.rosterMapped===8)).length,
 eligibleBossConstructs:outputs.filter(x=>x.completeBossInput).length,
 nativeNormalWaveProbesPrepared:nativeProbes.length,
 perMajor:targetMajors.map((major,i)=>({major,mapped:outputs[0]?.players[i].rosterMapped??0,
    missing:outputs[0]?.players[i].missing??[],averageElite:outputs.length?outputs.reduce((s,x)=>s+x.players[i].targetElite,0)/outputs.length:null,
    averageGear:outputs.length?outputs.reduce((s,x)=>s+x.players[i].targetEliteGear,0)/outputs.length:null,
    avgChessBuys:outputs.length?outputs.reduce((s,x)=>s+x.players[i].counts.buys,0)/outputs.length:null})),
 runs:outputs,probes:nativeProbes,errors,formalAcceptance:0,
 limitations:['No replacement cards are counted toward V5.0 eligibility.',
 'R14/15 boss results use upstream FakeBattle; economic survival has not been established with actual Battle.',
 'Full 22 route event effects and V5.0 numeric progression cannot be invented from candidate data.',
 '300 natural stacks and all player module provenance have not been established.',
 'The first eight normal-wave probes use natural R30 units; they are NOT 300-layer Boss simulations.']};
write('V5.6_P1_严格经营审计.json',report);
write('V5.6_P1_执行状态.json',{success:report.success,completed:report.completed,planned:count,
 eightEliteTeams:report.allFourEightElite,strictMappedTeams:report.allFourStrictMapping,
 formalAccepted:0,errors:errors.length});
write('V5.6_P1到P2_来源准入闸门.json',{schema:'weishu.v56.p1-to-p2.gate/1',
 source:'per-seed native Match ownership and item-shop transaction receipts',
 admittedRuns:report.eligibleBossConstructs,totalRuns:outputs.length,
 approvedRouteEffects:false,fullNatural300:false,formalBossTrials:0,
 probes:nativeProbes,requires:['all eight exact SSOT elites', '16 purchased/equipped items',
 '300 naturally earned major stacks','approved choice of one 200-stack route','eight approved module and skill IDs']});
if(!report.success)process.exitCode=6;
