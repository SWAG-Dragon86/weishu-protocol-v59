#!/usr/bin/env node
/** V5.5 P1 real native-Match economic path; P2 comparison is run separately.
 * Absolutely NO forced offers, injected currency/layers/equipment, or instant elite grants.
 * Upstream FakeBattle is used to reach post-boss rounds; battle/economy separation is explicit.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const args=process.argv.slice(2),arg=(k,d)=>{const i=args.indexOf(k);return i<0?d:args[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const engine=path.resolve(arg('--engine',''));
const out=path.resolve(arg('--out',path.join(root,'results/v55-p1p2')));
const count=Number(arg('--seeds','24')),endRound=Number(arg('--end-round','30'));
const PIN='55f528e9fc4872388360ee85e13eca8594856204';
if(!Number.isInteger(count)||count<1||count>200)throw Error('seeds must be in [1,200]');
if(!Number.isInteger(endRound)||endRound<17||endRound>40)throw Error('endRound must be 17..40');
const marker=path.join(engine,'.yoshu-source-revision');
const git=fs.existsSync(path.join(engine,'.git'))?(()=>{try{return execFileSync('git',['-C',engine,'rev-parse','HEAD'],{encoding:'utf8'}).trim()}catch{return null}})():null;
if((git??(fs.existsSync(marker)?fs.readFileSync(marker,'utf8').trim():null))!==PIN)throw Error('Pinned native engine mismatch');
const {auditSSOT}=await import('../src/ssot.mjs');
assert.ok(auditSSOT(root,{checkLock:true}).ok,'SSOT V5.0 checksum changed');
const cov=JSON.parse(fs.readFileSync(path.join(root,'data/covenants.json'),'utf8'));
const rules=JSON.parse(fs.readFileSync(path.join(root,'data/rules.json'),'utf8'));
const majors=Object.fromEntries(cov.major.map(x=>[x.name,x]));
const targets=['谢拉格','拉特兰','叙拉古','阿戈尔'];
process.env.SP_WEISHU_V54='1';
const {makeMatch,legalTileFor}=await import(pathToFileURL(path.join(engine,'test/match/harness.js')).href);
const {FakeBattle}=await import(pathToFileURL(path.join(engine,'test/match/fakeBattle.js')).href);
const {collectViolations}=await import(pathToFileURL(path.join(engine,'server/match/invariants.js')).href);
const nm=(rec)=>{
 const v=rec?.name;
 if(typeof v==='string')return v;
 if(!v||typeof v!=='object')return String(rec?.charId||'');
 for(const key of ['zh_CN','zh-CN','zh','cn','name','text','default'])if(typeof v[key]==='string')return v[key];
 return String(Object.values(v).find(x=>typeof x==='string')||rec?.charId||'');
};
function roster(m,ps,major){
 const desired=majors[major]?.members||[];
 const candidates=[...m.pool.entries].filter(([,e])=>e.cap>0).map(([id,e])=>({id,full:nm(m.gd.chess(id)),tier:e.tier}));
 const match=desired.flatMap(name=>candidates.filter(c=>c.full===name&&!c.selected).slice(0,1).map(c=>({...c,requested:true}))).slice(0,8);
 const fallback=candidates.filter(x=>!match.some(y=>y.id===x.id)&&m.gd.goldenIdOf(x.id)&&m.gd.mergeCount(x.id)>1)
   .sort((a,b)=>a.tier-b.tier||a.id.localeCompare(b.id)).slice(0,8-match.length).map(x=>({...x,requested:false}));
 return {ids:[...match,...fallback],matched:match.length,expected:desired.length,major};
}
function places(m,ps){
 let changes=0;
 for(const loc of ps._chessLocations().filter(x=>x.area==='hand')){
  if(ps.deployCount>=ps.deployCap)break;
  const xy=legalTileFor(m,ps,loc.piece.id);
  if(!xy)continue;
  const r=ps.move(loc.piece.uid,{area:'board',row:xy[0],col:xy[1]});
  if(r?.ok)changes++;
 }
 return changes;
}
function allOwned(ps){return ps._chessLocations().map(x=>x.piece);}
function nativeGoldCount(ps,ids){
 return ids.filter(id=>allOwned(ps).some(p=>p.id===ps.gd.goldenIdOf(id))).length;
}
function doShop(m,ps,plan,rec){
 // These are strategy attempts, and only successful native API operations are counted.
 let change=true,iterations=0;
 while(change&&iterations++<9){
  change=false;
  const options=ps.shop.slots.map((s,i)=>({s,i})).filter(x=>x.s&&!x.s.sold&&ps.priceOf(x.s)<=ps.funds);
  const scored=options.filter(x=>x.s.kind==='chess').map(x=>{
    const rank=plan.ids.findIndex(y=>y.id===x.s.id);
    const alreadyElite=rank>=0&&allOwned(ps).some(p=>p.id===ps.gd.goldenIdOf(x.s.id));
    const two=rank>=0&&ps.countCopies(ps.gd.baseIdOf(x.s.id))===2;
    return {...x,score:rank<0||alreadyElite?-1000:100+(two?40:0)+(x.s.id===plan.ids[0]?.id?1:0)};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
  if(scored.length){
   if(ps.handSlot('chess')<0)rec.legalMoves+=places(m,ps);
   if(ps.handSlot('chess')<0)break;
   const x=scored[0],before=ps.stats.merges;
   const reply=ps.buy(x.i);
   if(reply?.ok){rec.chessBuys++;rec.merges+=Math.max(0,ps.stats.merges-before);change=true;}
   else rec.buyRejected++;
   continue;
  }
  // Equipment is acquired only from the NATIVE item shop slot. No loot is invented.
  const holder=allOwned(ps).find(p=>p.items?.length<2&&plan.ids.some(t=>ps.gd.baseIdOf(p.id)===t.id));
  if(holder){
    const opt=options.find(x=>x.s.kind==='item'&&m.gd.item(x.s.id)?.itemType==='EQUIP');
    if(opt){
      if(ps.handSlot('item')<0)break;
      const before=new Set(ps.itemCards().map(p=>p.uid));
      if(ps.buy(opt.i)?.ok){
        rec.itemBuys++;
        const bought=ps.itemCards().find(p=>!before.has(p.uid)&&p.id===opt.s.id);
        if(bought){
          let eq=ps.equip(bought.uid,holder.uid);
          if(!eq?.ok){rec.legalMoves+=places(m,ps);eq=ps.equip(bought.uid,holder.uid);}
          if(eq?.ok){rec.itemEquips++;rec.itemOrigins.push({id:opt.s.id,source:'native-shop',target:holder.id,round:m.round});}
          else rec.equipRejected++;
        }
        change=true;
      }
    }
  }
 }
}
const start=Date.now(),full=[],errors=[],rounds=[],blocked=[];
for(let n=0;n<count;n++){
 const seed=20261119+n;
 let h=null;
 try{
  h=makeMatch({mode:'coop',difficulty:'NORMAL',humans:4,bots:0,seed,fake:true,botRehearsal:0,instant:true,captureFrames:false});
  const m=h.m;
  assert.ok(m._v54,'V5.4 game integration missing');
  FakeBattle.script=b=>({duration:b.kind==='boss'||b.kind==='hidden'?Infinity:2,
    bossDps:b.kind==='boss'||b.kind==='hidden'?1e12:0,leaks:{},coins:{},layerGains:{}});
  h.start();
  let plans=null,metrics=null;
  for(let r=1;r<=endRound;r++){
   h.toPrep(r,{maxSteps:500000});
   if(!plans){plans=m.order.map((ps,i)=>roster(m,ps,targets[i]));metrics=m.order.map(ps=>({playerId:ps.playerId,
      chessBuys:0,itemBuys:0,itemEquips:0,equipRejected:0,buyRejected:0,merges:0,legalMoves:0,
      refreshes:0,paidRefreshes:0,levelUps:0,itemOrigins:[]}));}
   for(const [i,ps]of m.order.entries()){
    const rec=metrics[i],plan=plans[i];
    // Level upgrades and every resource payment use the original PlayerState methods.
    if([2,4,6,8,10,12,14,16].includes(r)&&ps.shop.level<ps.gd.maxShopLevel&&ps.funds>=ps.shop.upgradePrice){
     if(ps.levelUp()?.ok)rec.levelUps++;
    }
    rec.legalMoves+=places(m,ps);
    doShop(m,ps,plan,rec);
    const cap=r<15?4:10;
    for(let j=0;j<cap;j++){
      const free=ps.shop.freeRefreshes;
      if(free<=0&&ps.funds<ps.gd.refreshPrice)break;
      // Avoid running out of buying funds after a paid refresh if no valuable cards show up.
      if(free<=0&&ps.funds<ps.gd.refreshPrice+ps.gd.chessPrice(plan.ids[0]?.id||'') )break;
      if(!ps.refresh()?.ok)break;
      rec.refreshes++;if(free<=0)rec.paidRefreshes++;
      doShop(m,ps,plan,rec);
    }
    const own=allOwned(ps);
    const snapshot={seed,round:r,player:ps.playerId,major:targets[i],shopLevel:ps.shop.level,
      rosterMapped:plan.matched,rosterTargetCount:plan.ids.length,eliteTargeted:nativeGoldCount(ps,plan.ids.map(x=>x.id)),
      eliteTotal:own.filter(p=>ps.gd.isGolden(p.id)).length,
      ordinaryTotal:own.filter(p=>!ps.gd.isGolden(p.id)).length,
      equipmentsHeld:own.reduce((t,p)=>t+(p.items?.length||0),0),
      nativeLayersTotal:Object.values(ps.layers||{}).reduce((t,x)=>t+(Number(x)||0),0),
      funds:ps.funds,refreshes:rec.refreshes,chessBuys:rec.chessBuys,itemBuys:rec.itemBuys,
      itemEquips:rec.itemEquips,merges:rec.merges,phase:m.phase,
      bossSimulation:'FAKEBATTLE'};
    rounds.push(snapshot);
   }
   const violations=collectViolations(m);assert.deepEqual(violations,[],`Native invariants R${r}: ${violations.slice(0,6).join('; ')}`);
  }
  const per=m.order.map((ps,i)=>({playerId:ps.playerId,major:targets[i],roster:plans[i],...metrics[i],
     elite:nativeGoldCount(ps,plans[i].ids.map(x=>x.id)),totalElite:allOwned(ps).filter(p=>ps.gd.isGolden(p.id)).length,
     equipmentCount:allOwned(ps).reduce((k,p)=>k+(p.items?.length||0),0),
     nativeLayerTotal:Object.values(ps.layers||{}).reduce((k,v)=>k+(Number(v)||0),0),
     naturalEightElite:nativeGoldCount(ps,plans[i].ids.map(x=>x.id))>=8}));
  const transitions=m._v54.audit().transitions;
  assert.ok(transitions.some(x=>x.t==='boss14-cleared-enter-endless'||x.t==='hidden-core-finished-enter-endless'),'Boss -> endless failed');
  const row={seed,success:true,reached:endRound,per,transitions,
    nativeMatch:true,economicActionsNative:true,realCombat:false,fullFourEightElite:per.every(p=>p.naturalEightElite),
    userSSOTRosterAligned:per.every(p=>p.roster.matched===8),
    approvedCustomRoutesIntegrated:false,legal300StackObserved:false,formalAcceptance:false};
  full.push(row);console.log(`[V5.5 P1] ${n+1}/${count} reached R${endRound}, elite ${per.map(x=>x.elite).join('/')}, verified match economy`);
 }catch(err){errors.push({seed,error:String(err?.stack||err)});console.error(`[V5.5 P1] FAILED ${seed}: ${err?.stack||err}`);break;}
 finally{try{h?.m?.dispose()}catch{}}
}
fs.mkdirSync(out,{recursive:true});
const write=(name,val)=>fs.writeFileSync(path.join(out,name),JSON.stringify(val,null,2)+'\n','utf8');
const summary={schema:'weishu.v55.p1.native-natural-economy/1',pin:PIN,planned:count,completed:full.length,
 success:full.length===count&&errors.length===0,nativeMatch:true,realRoundProgression:true,
 economicMethodSource:'Pinned native PlayerState.rollShop/buy/sell/refresh/levelUp/equip/move',
 combatMethod:'UPSTREAM_FAKEBATTLE',realBossBattles:0,
  byMajor:targets.map((major,i)=>({major,meanEightEliteRatio:full.length?full.reduce((t,r)=>t+r.per[i].elite,0)/(8*full.length):null,
    mappedExactNames:full[0]?.per[i].roster.matched??0,rosterComplete:full.every(r=>r.per[i].roster.matched===8),
    avgElite:full.length?full.reduce((t,r)=>t+r.per[i].elite,0)/full.length:null,
    avgEquips:full.length?full.reduce((t,r)=>t+r.per[i].equipmentCount,0)/full.length:null,
    totalNativeShopEquipment:full.reduce((t,r)=>t+r.per[i].itemBuys,0)})),
 fullFourEightEliteCount:full.filter(x=>x.fullFourEightElite).length,
 fullSSOTMappedCount:full.filter(x=>x.userSSOTRosterAligned).length,
 observed300LayerNatural:0,formalAcceptance:0,
 limitations:['Enemy combat is resolved through FakeBattle, so this cannot prove genuine P1 PvE survival.',
 'The P1 shop is native and seeded; its scripted operating strategy is experimental and cannot represent optimal human performance.',
 'The original Stronghold operator and bond list differs from the user’s bespoke V5.0 SSOT; unmapped operator names are recorded, not silently approved.',
 'Only actual shop EQUIP purchases and equip() successes count as legal gear; no free 2-item loadout is injected.',
 'The complete user-defined 22 branch evolutions/200-300 stack accumulation are not yet wired into pinned native Match.',
 'P2 Boss results are separate experimental native Battle trials and have NO legal P1 economy provenance.'],
 results:full,errors,elapsedMs:Date.now()-start};
write('V5.5_P1_真实经营逐场审计.json',summary);
write('V5.5_P1_执行状态.json',{success:summary.success,completed:summary.completed,planned:count,
 allTeamsEightElite:summary.fullFourEightEliteCount,formalAcceptance:0,realBossBattles:0,failures:errors.length});
if(rounds.length){const cols=Object.keys(rounds[0]);const q=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 fs.writeFileSync(path.join(out,'V5.5_P1_逐回合经济.csv'),[cols.join(','),...rounds.map(r=>cols.map(k=>q(r[k])).join(','))].join('\n')+'\n');}
if(!summary.success)process.exitCode=6;
