#!/usr/bin/env node
/** Paired seed comparison, strictly identical V5.0 roster constraints and Match engine. */
import fs from 'node:fs';import path from 'node:path';
const args=process.argv.slice(2),val=(k,d)=>{let i=args.indexOf(k);return i<0?d:args[i+1]};
const root=path.resolve(val('--out','')),standard=path.resolve(val('--standard',path.join(root,'standard'))),efficient=path.resolve(val('--efficient',path.join(root,'efficient')));
const read=d=>JSON.parse(fs.readFileSync(path.join(d,'V5.6_P1_严格经营审计.json'),'utf8'));
const a=read(standard),b=read(efficient);
if(!a.success||!b.success||a.completed!==b.completed)throw Error('Paired source trials incomplete');
const mapA=new Map(a.runs.map(x=>[x.seed,x]));const mapB=new Map(b.runs.map(x=>[x.seed,x]));
if(mapA.size!==mapB.size||[...mapA.keys()].some(k=>!mapB.has(k)))throw Error('Mismatched paired seed IDs');
const majors=['谢拉格','拉特兰','叙拉古','阿戈尔'],pairs=[];
for(const seed of [...mapA.keys()].sort((x,y)=>x-y))for(let i=0;i<majors.length;i++){
 const p=mapA.get(seed).players[i],q=mapB.get(seed).players[i];
 if(p.major!==q.major||p.rosterMapped!==q.rosterMapped)throw Error('Roster mapping drift in paired trial seed '+seed);
 pairs.push({seed,major:p.major,mapped:p.rosterMapped,standardTargetElite:p.targetElite,efficientTargetElite:q.targetElite,
   deltaElite:q.targetElite-p.targetElite,standardNativeElite:p.allEliteCount,efficientNativeElite:q.allEliteCount,
   standardGear:p.targetEliteGear,efficientGear:q.targetEliteGear,
   standardChessBuys:p.counts.buys,efficientChessBuys:q.counts.buys,
   standardItemBuys:p.counts.gearBuys,efficientItemBuys:q.counts.gearBuys,
   standardPaid:p.counts.paid,efficientPaid:q.counts.paid,
   standardGate:p.admission.eligible,efficientGate:q.admission.eligible});
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const stat=v=>{const m=mean(v),sd=Math.sqrt(v.reduce((s,x)=>s+(x-m)**2,0)/Math.max(1,v.length-1));return{mean:m,sd,ci95:[m-1.96*sd/Math.sqrt(v.length),m+1.96*sd/Math.sqrt(v.length)]}};
const summary=majors.map(major=>{
 const group=pairs.filter(x=>x.major===major);
 return{major,n:group.length,mapped:group[0]?.mapped,
   baselineElite:stat(group.map(x=>x.standardTargetElite)),improvedElite:stat(group.map(x=>x.efficientTargetElite)),
   pairedDelta:stat(group.map(x=>x.deltaElite)),
   baselineBuys:mean(group.map(x=>x.standardChessBuys)),improvedBuys:mean(group.map(x=>x.efficientChessBuys)),
   baselineGearBuys:mean(group.map(x=>x.standardItemBuys)),improvedGearBuys:mean(group.map(x=>x.efficientItemBuys)),
   passedNatural300Gate:group.filter(x=>x.efficientGate).length};
});
const result={schema:'weishu.v56.paired-economy-comparison/1',success:true,pairedSeeds:a.completed,
 pairedPlayers:pairs.length,trackedSSOTRosterSame:true,nativeMatchSame:true,
 note:'This is a paired comparison of scripted operating policies under the same strict V5.0 roster and engine, not a human-play or real-battle survival benchmark.',
 summary,rows:pairs,boss300FormalAcceptance:0};
const csv=(v)=>'"'+String(v).replaceAll('"','""')+'"';
const cols=Object.keys(pairs[0]);
fs.writeFileSync(path.join(root,'V5.6_同种子经营策略逐人对照.csv'),[cols.join(','),...pairs.map(r=>cols.map(c=>csv(r[c])).join(','))].join('\n')+'\n');
fs.writeFileSync(path.join(root,'V5.6_同种子经营策略统计.json'),JSON.stringify(result,null,2)+'\n');
console.log('[V5.6 paired]',JSON.stringify(summary.map(x=>({major:x.major,baseline:x.baselineElite.mean,improved:x.improvedElite.mean,delta:x.pairedDelta.mean}))));
