import fs from 'node:fs';import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),out=path.join(root,'reports/v59-economy-v2');
const roster=JSON.parse(fs.readFileSync(path.join(out,'actual-roster-weights.json'))),names=new Map(roster.map(c=>[c.id,c.name]));
const rows=[],third=[];
const qs=(a,p)=>a[Math.ceil(a.length*p)-1]??null;
for(const dir of [out,path.join(out,'shop-seed-20261124')]){
 const raw=JSON.parse(fs.readFileSync(path.join(dir,'shop-samples.json')));
 const stats=JSON.parse(fs.readFileSync(path.join(dir,'search-statistics.json')));
 for(const r of stats.filter(r=>r.copies===1&&names.has(r.goal)))third.push({...r,seed:raw.seed,name:names.get(r.goal),objective:'已有两张同身份普通干员，寻找第三张；无出售反馈及盟约提权时，与指定单张相同'});
 for(const card of roster.filter(c=>c.tier===6)){
  const hitRate=raw.rewards.filter(offer=>offer.includes(card.id)).length/raw.rewards.length;
  const waits=[];let missing=0;
  for(let trial=0;trial<256;trial++){let i=trial*20;const start=i;while(i<raw.rewards.length&&!raw.rewards[i].includes(card.id))i++;if(i===raw.rewards.length)missing++;else waits.push(i-start+1);}
  waits.sort((a,b)=>a-b);
  rows.push({seed:raw.seed,id:card.id,name:card.name,hitRate,sampled:waits.length,censored:missing,meanRewardOffers:waits.length?waits.reduce((s,n)=>s+n,0)/waits.length:null,median:qs(waits,.5),p75:qs(waits,.75),p90:qs(waits,.9),p95:qs(waits,.95),rewardPickPrice:0,failsWithin1:1-waits.filter(v=>v<=1).length/256,failsWithin3:1-waits.filter(v=>v<=3).length/256,failsWithin5:1-waits.filter(v=>v<=5).length/256,condition:'独立原生三连奖励抽样；每份奖励必须来自实际合成，所需总金币取决于参与合成的干员与刷新成本'});
 }
}
const csv=(file,rs)=>{const keys=[...new Set(rs.flatMap(Object.keys))];const esc=v=>'"'+String(typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,file),[keys.map(esc).join(','),...rs.map(r=>keys.map(k=>esc(r[k])).join(','))].join('\n')+'\n');};
csv('third-copy-cost.csv',third);csv('level5-specified-sixth-reward-search.csv',rows);fs.writeFileSync(path.join(out,'level5-specified-sixth-reward-search.json'),JSON.stringify(rows,null,2));
console.log(JSON.stringify({thirdCopyCases:third.length,specifiedSixthRewardCases:rows.length}));
