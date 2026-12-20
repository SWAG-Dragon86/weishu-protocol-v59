import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');const out=path.join(root,'reports/v59-economy-v2');const dir=path.join(out,'natural');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const roster=read(path.join(out,'actual-roster-weights.json'));const cards=new Map(roster.flatMap(r=>[[r.id,r],[r.golden,r]]));
const names=Object.fromEntries(Object.entries(read(path.join(root,'运行环境/v59-economy-v2-engine/data/bonds.json'))).map(([k,v])=>[k,v.name]));
const csv=(file,rows)=>{const keys=[...new Set(rows.flatMap(Object.keys))];const field=v=>'"'+String(typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,file),[keys.map(field).join(','),...rows.map(r=>keys.map(k=>field(r[k])).join(','))].join('\n')+'\n');};
const sum=(rows,key)=>rows.reduce((s,r)=>s+(Number(r[key])||0),0);
const mean=(rows,key)=>rows.length?sum(rows,key)/rows.length:null;
const resultFiles=fs.readdirSync(dir).filter(n=>/^(v2-strict-all|v2-strict|v2|old|original|cap14|cap16|cap19|free3|free4)-\d+-\d+\.json$/.test(n));
const runs=[],rounds=[],seats=[],failures=[];
for(const file of resultFiles){
 const r=read(path.join(dir,file));
 const pass14=r.native?.transitions?.some(x=>x.from===14&&x.to===15&&x.t.includes('cleared'))??false;
 const fights=r.native?.stats??{};
 runs.push({profile:r.profile,seed:r.seed,group:r.group,round:r.round,phase:r.phase,R14BossCleared:pass14,pastR14:(r.round>14),nativeBattle:fights.nativeServerConstructed??0,fakeBattle:fights.fakeServerConstructed??0,nativeErrors:fights.errors??0,wallSeconds:r.seconds,executionError:r.failure??null,digest:r.digest,file});
 if(r.failure)failures.push({profile:r.profile,seed:r.seed,group:r.group,type:'execution',reason:r.failure});
 if(!pass14)failures.push({profile:r.profile,seed:r.seed,group:r.group,type:'R14',reason:r.round<14?'fell before R14':'R14 native Boss not cleared',round:r.round,outcome:r.outcome});
 for(const [player,intent] of Object.entries(r.intent)){
  const close=r.rows.filter(x=>x.player===player&&x.phase==='close');
  const levelRound=l=>close.find(x=>x.level>=l)?.round??null;
  let actualLevel=1;
  const rewardFromFive=[];
  for(const event of r.shopAudit.actions.filter(a=>a.player===player)) {
    if(event.type==='levelUp'&&event.ok)actualLevel++;
    if(event.type==='pickReward'&&event.ok&&actualLevel===5&&cards.get(event.item)?.tier===6&&r.actions.some(a=>a.player===player&&a.round===event.round&&a.type==='reward'&&a.source==='merge'&&a.id===event.item&&a.success))rewardFromFive.push(event);
  }
  for(const c of close){
   const round=c.round;
   const start=r.rows.find(x=>x.player===player&&x.round===round&&x.phase==='open');
   const settle=r.rows.find(x=>x.player===player&&x.round===round&&x.phase==='settle');
   const events=r.incomeEvents.filter(x=>x.player===player&&x.round===round);
   const income=events[0];
   const acts=r.actions.filter(x=>x.player===player&&x.round===round);
   const wallet=(r.ledger?.changes??[]).filter(x=>x.player===player&&x.round===round);
   const refreshes=r.native?.players?.find(x=>x.id===player)?.freeLedger?.filter(x=>x.round===round&&x.event==='refresh')??[];
   const refreshed=acts.filter(x=>x.type==='refresh-search'&&x.ok);
   const sale=wallet.filter(x=>x.operation==='addFunds'&&x.reason==='sell').reduce((s,x)=>s+x.after-x.before,0);
   const extraWallet=wallet.filter(x=>x.operation==='addFunds'&&x.reason!=='sell'&&x.reason!=='income');
   const extra=extraWallet.reduce((s,x)=>s+x.after-x.before,0);
   const target=c.board.filter(x=>cards.get(x.id)?.major.includes(intent.major));
   const targetElite=target.filter(x=>x.elite).length;
   const distinct=new Set(target.map(x=>cards.get(x.id)?.identity??x.id)).size;
   const equipment=c.board.reduce((s,x)=>s+x.equipment.length,0);
   const buy=sum(acts.filter(x=>x.type==='buy-target'&&x.ok),'cost'),gear=sum(acts.filter(x=>x.type==='buy-item'&&x.ok),'price'),upgrade=sum(acts.filter(x=>x.type==='level'&&x.success),'cost');
   const spent=wallet.filter(x=>x.operation==='spend').reduce((s,x)=>s+x.before-x.after,0);
   const refreshSpend=sum(refreshes,'fundsSpent');
   const paidRefresh=refreshes.filter(x=>x.fundsSpent>0).length;
   const unclassifiedSpend=spent-buy-gear-upgrade-refreshSpend;
   const remainingReason=acts.filter(x=>x.type==='stop'||x.type==='unaffordable-target').at(-1)?.reason??(acts.some(x=>x.type==='unaffordable-target')?'unaffordable-target':'no recorded stop');
   const reward6=acts.filter(x=>x.type==='reward'&&x.source==='merge'&&x.success&&cards.get(x.id)?.tier===6).length;
   const battle=r.battleResults?.filter(x=>x.player===player&&x.round===round).map(x=>x.result.result)??[];
   const row={profile:r.profile,seed:r.seed,group:r.group,player,strategy:intent.strategy,major:names[intent.major]??intent.major,round,baseIncome:income?.base??null,incomeAfterHook:income?.incomeAfter??null,pendingIncome:income?.pendingAfter??null,traitOrOtherFunds:extra,operatorFunds:extraWallet.filter(x=>x.reason==='doll').reduce((s,x)=>s+x.after-x.before,0),bondFunds:extraWallet.filter(x=>x.reason==='bond').reduce((s,x)=>s+x.after-x.before,0),otherFundsSources:extraWallet.map(x=>({reason:x.reason,delta:x.after-x.before})),sellIncome:sale,upgradeSpend:upgrade,operatorSpend:buy,equipmentSpend:gear,paidRefresh,freeRefresh:refreshes.length-paidRefresh,refreshSpend,totalNativeSpend:spent,otherNativeSpend:unclassifiedSpend,shopTargetHits:refreshed.filter(x=>x.hit).length,unaffordableTargets:acts.filter(x=>x.type==='unaffordable-target').length,stopReason:remainingReason,fundsAtPrepStart:start?.funds??null,unusedFunds:c.funds,level:c.level,board:c.board.length,normal:c.board.filter(x=>!x.elite).length,elite:c.board.filter(x=>x.elite).length,targetMembers:distinct,targetElite,targetHighTier:target.filter(x=>(cards.get(x.id)?.tier??0)>=5).length,equipment,majorLayers:c.layer,routeChosen:acts.some(x=>x.type==='route'&&x.ok),reward6,reward6AtLevel5:rewardFromFive.filter(x=>x.round===round).length,alive:settle?.alive??c.alive,lpAfter:settle?.lp??null,damage:sum(battle,'damageDealt'),bossDamage:sum(battle,'bossDamage'),battleEvidence:battle.length};
   rounds.push(row);
  }
  const r14=rounds.find(x=>x.profile===r.profile&&x.seed===r.seed&&x.group===r.group&&x.player===player&&x.round===14);
  const last=close.at(-1);
  seats.push({profile:r.profile,seed:r.seed,group:r.group,player,strategy:intent.strategy,major:names[intent.major]??intent.major,level5Round:levelRound(5),level6Round:levelRound(6),R14Reached:!!r14,R14BossCleared:pass14,R14Members:r14?.targetMembers??null,R14Elite:r14?.elite??null,R14TargetElite:r14?.targetElite??null,R14TargetHighTier:r14?.targetHighTier??null,R14Equipment:r14?.equipment??null,R14Layers:r14?.majorLayers??null,R14Evolution:rounds.some(x=>x.profile===r.profile&&x.seed===r.seed&&x.group===r.group&&x.player===player&&x.round<=14&&x.routeChosen),R14BossDamage:r14?.bossDamage??null,R14SixTierAtLevel5:rewardFromFive.filter(x=>x.round<=14).length,R14SixTierMergeRewards:sum(rounds.filter(x=>x.profile===r.profile&&x.seed===r.seed&&x.group===r.group&&x.player===player&&x.round<=14),'reward6'),lastRound:last?.round??0,eliminated:r.rows.filter(x=>x.player===player&&!x.alive).at(0)?.round??null,bannedTarget:r.disabledBonds?.includes(intent.major)??null});
 }
}
csv('run-summary.csv',runs);csv('seat-summary.csv',seats);csv('round-ledger.csv',rounds);csv('R1-R14-ledger.csv',rounds.filter(x=>x.round<=14));csv('R15-R50-ledger.csv',rounds.filter(x=>x.round>=15));
const comparisons=[];for(const profile of [...new Set(runs.map(r=>r.profile))])for(const strategy of [...new Set(seats.map(x=>x.strategy))])for(const phase of ['standard','endless']){
 const rs=rounds.filter(x=>x.profile===profile&&x.strategy===strategy&&(phase==='standard'?x.round<=14:x.round>=15));if(!rs.length)continue;
 const ss=seats.filter(x=>x.profile===profile&&x.strategy===strategy);
 comparisons.push({profile,strategy,phase,seatRounds:rs.length,seats:ss.length,meanLevel:mean(rs,'level'),meanSpend:mean(rs,'totalNativeSpend'),meanOperatorSpend:mean(rs,'operatorSpend'),meanEquipmentSpend:mean(rs,'equipmentSpend'),meanRefreshSpend:mean(rs,'refreshSpend'),meanFreeRefresh:mean(rs,'freeRefresh'),meanUnused:mean(rs,'unusedFunds'),meanExtraFunds:mean(rs,'traitOrOtherFunds'),meanTargetElite:mean(rs,'targetElite'),unaffordableTargets:sum(rs,'unaffordableTargets'),meanLayers:mean(rs,'majorLayers'),R14Reached:ss.filter(x=>x.R14Reached).length,R14BossCleared:ss.filter(x=>x.R14BossCleared).length,R14SixMembers:ss.filter(x=>x.R14Members>=6).length,R14Evolution:ss.filter(x=>x.R14Evolution).length,meanR14Equipment:mean(ss.filter(x=>x.R14Reached),'R14Equipment')});
}
csv('strategy-comparison.csv',comparisons);csv('major-comparison.csv',Object.values(Object.groupBy(seats,s=>s.profile+'|'+s.major)).map(ss=>({profile:ss[0].profile,major:ss[0].major,samples:ss.length,R14Reached:ss.filter(x=>x.R14Reached).length,R14SixMembers:ss.filter(x=>x.R14Members>=6).length,R14Evolution:ss.filter(x=>x.R14Evolution).length,meanR14Layers:mean(ss.filter(x=>x.R14Reached),'R14Layers'),meanR14BossDamage:mean(ss.filter(x=>x.R14Reached),'R14BossDamage'),meanR14TargetElite:mean(ss.filter(x=>x.R14Reached),'R14TargetElite')})));fs.writeFileSync(path.join(out,'failure-cases.json'),JSON.stringify(failures,null,2));
const summary={runs:runs.length,executed:runs.filter(r=>!r.executionError).length,failed:runs.filter(r=>r.executionError).length,profiles:Object.fromEntries(Object.entries(Object.groupBy(runs,r=>r.profile)).map(([k,rr])=>[k,{runs:rr.length,R14Cleared:rr.filter(x=>x.R14BossCleared).length,R50:rr.filter(x=>x.round>=50).length,nativeBattle:sum(rr,'nativeBattle')}])) ,nativeBattles:sum(runs,'nativeBattle'),fakeBattles:sum(runs,'fakeBattle'),roundRows:rounds.length,ssot:read(path.join(out,'ssot-audit.json')).ok};
fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));




