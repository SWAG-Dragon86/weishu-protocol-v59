import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..'),out=path.join(root,'reports/v59-economy-v2'),engine=path.join(root,'运行环境/v59-economy-v2-engine');
const {GameData}=await import(pathToFileURL(path.join(engine,'server/match/gamedata.js')));
const {loadData}=await import(pathToFileURL(path.join(engine,'server/data.js')));
const data=loadData(path.join(engine,'data')),gd=new GameData(data,'mode_multi_normal');
const majors=Object.keys(data.config.weishuRC1.bonds),budgets=[6,7,9,12,14,15,16,19],freeCounts=[0,3,4,5];
const q=(xs,p)=>xs[Math.max(0,Math.ceil(xs.length*p)-1)]??null;
const rows=[];
for(const dir of [out,path.join(out,'shop-seed-20261124')]) {
 const raw=JSON.parse(fs.readFileSync(path.join(dir,'shop-samples.json')));
 const statPath=path.join(dir,'search-statistics.json');const old=JSON.parse(fs.readFileSync(statPath));
 const filtered=old.filter(r=>r.goal!=='任意可购买装备');
 if(old.length!==filtered.length&&!fs.existsSync(path.join(dir,'search-statistics-initial.json')))fs.copyFileSync(statPath,path.join(dir,'search-statistics-initial.json'));
 for(const [level,shops] of Object.entries(raw.shops)){
  if(gd.shopSlots(Number(level)).item===0)continue;
  for(const major of ['any',...majors]){
   const relevant=id=>{const item=gd.item(id);if(!item||item.itemType!=='EQUIP')return false;if(major==='any')return true;if(item.requiresBondId&&item.requiresBondId!==major)return false;return item.giveBondId===major||Object.keys(item.params??{}).some(k=>['atk','def','max_hp','maxHp','attack_speed','attackSpeed','atk_speed','magic_resistance','magicResistance','dmg_scale','atk_scale'].includes(k));};
   let censored=0;const waits=[],costs=[],prices=[],miss=Object.fromEntries(budgets.flatMap(b=>freeCounts.map(f=>[`${b}/${f}`,0])));
   for(let trial=0;trial<256;trial++){
    let found=false;for(let index=trial*20;index<shops.length;index++){
     const items=shops[index].filter(relevant).sort((a,b)=>gd.itemPrice(a)-gd.itemPrice(b));if(!items.length)continue;
     const price=gd.itemPrice(items[0]),refresh=index-trial*20;waits.push(refresh);prices.push(price);costs.push(price+refresh);found=true;
     for(const b of budgets)for(const f of freeCounts)if(price+Math.max(0,refresh-f)>b)miss[`${b}/${f}`]++;
     break;
    }if(!found)censored++;
   }
   waits.sort((a,b)=>a-b);costs.sort((a,b)=>a-b);
   const row={seed:raw.seed,level:Number(level),goal:major==='any'?'任意可购买装备':data.bonds[major].name+'兼容属性装备',copies:1,hitRate:shops.filter(s=>s.some(relevant)).length/shops.length,samples:waits.length,censored,meanRefresh:waits.reduce((s,v)=>s+v,0)/Math.max(1,waits.length),median:q(waits,.5),p75:q(waits,.75),p90:q(waits,.90),p95:q(waits,.95),meanPrice:prices.reduce((s,v)=>s+v,0)/Math.max(1,prices.length),meanCost:costs.reduce((s,v)=>s+v,0)/Math.max(1,costs.length),p95Cost:q(costs,.95),budgetFailure:Object.fromEntries(Object.entries(miss).map(([k,n])=>[k,(n+censored)/256]))};
   rows.push(row);if(major==='any')filtered.push(row);
  }
 }
 fs.writeFileSync(statPath,JSON.stringify(filtered,null,2));
 const keys=[...new Set(filtered.flatMap(Object.keys))],esc=v=>'"'+String(typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';
 fs.writeFileSync(path.join(dir,'search-statistics.csv'),[keys.map(esc).join(','),...filtered.map(r=>keys.map(k=>esc(r[k])).join(','))].join('\n')+'\n');
}
fs.writeFileSync(path.join(out,'equipment-search-statistics.json'),JSON.stringify(rows,null,2));
const ks=[...new Set(rows.flatMap(Object.keys))],esc=v=>'"'+String(typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,'equipment-search-statistics.csv'),[ks.map(esc).join(','),...rows.map(r=>ks.map(k=>esc(r[k])).join(','))].join('\n')+'\n');
console.log(JSON.stringify({equipmentCases:rows.length,method:'existing native shops, actual item prices, base-attribute or matching-bond compatibility'}));
