import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..');
const source=path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const cloud=path.join(root,'运行环境/v59-rc3-cloud-r22');
const load=(file)=>import(pathToFileURL(path.join(source,file)));
const {loadData}=await load('server/data.js');
const {GameData}=await load('server/match/gamedata.js');
const {shopWeightScale}=await load('server/match/bondsMeta.js');
const {SharedPool}=await load('server/match/pool.js');
const {v54Weights}=await load('server/match/weishuV54.mjs');
const data=loadData(path.join(cloud,'data'));
const prices=[];
for(const mode of Object.keys(data.config.modes)){
 const gd=new GameData(data,mode);
 for(const id of gd.visibleChess.filter(id=>gd.tierOf(id)===6)){ assert.equal(gd.chessPrice(id),3);prices.push({mode,id,price:gd.chessPrice(id)}); }
}
const gd=new GameData(data,'mode_multi_normal');
const majors=Object.keys(data.config.weishuRC1.bonds);
const out=[];
for(const major of majors){
 const candidates=gd.visibleChess.filter(id=>gd.chess(id).bonds.includes(major)&&!gd.chess(id).bonds.includes('investShip'));
 if(candidates.length<6)continue;
 const investor=gd.visibleChess.find(id=>gd.chess(id).bonds.includes('investShip')&&!gd.chess(id).bonds.includes(major));
 const probe={board:new Map(),hand:[],temp:[],layers:{},bondCountBonus:{},m:{disabledBonds:new Set(),staticInactiveBonds:new Set(),rules:null}};
 for(const count of [0,3,6]){
  probe.board=new Map(candidates.slice(0,count).map((id,i)=>[String(i),{id,kind:'chess',uid:i+1,items:[]} ]));
  const scale=shopWeightScale(gd,probe);
  const majorRate=scale(candidates[0]),investorRate=scale(investor);
  assert.equal(majorRate,count===0?1:count===3?1.25:1.6,major);
  assert.equal(investorRate,.6,major);
  out.push({major,count,majorRate,investorRate});
 }
}
const pool=new SharedPool(gd);
const target=gd.visibleChess[0];
const baseline=v54Weights(pool,{maxTier:6}).find(r=>r.id===target).weight;
pool.take(target,pool.cap(target)+1,{overdraw:true});
const afterPurchase=v54Weights(pool,{maxTier:6}).find(r=>r.id===target).weight;
const own=v54Weights(pool,{maxTier:6},{_v54SoldBoosts:new Set([target])}).find(r=>r.id===target).weight;
const other=v54Weights(pool,{maxTier:6},{_v54SoldBoosts:new Set()}).find(r=>r.id===target).weight;
assert.equal(afterPurchase,baseline);assert.equal(other,baseline);assert.ok(Math.abs(own/baseline-1.05)<1e-9);
const report={scope:'isolated native price and weight evaluation',priceChecks:prices,weightChecks:out,stockFeedback:{target,baseline,afterPurchase,own,other,remaining:pool.left(target)}};
fs.mkdirSync(path.join(root,'reports/v59-economy-v2'),{recursive:true});fs.writeFileSync(path.join(root,'reports/v59-economy-v2/cloud-tier6-weights.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({priceChecks:prices.length,weightChecks:out.length,majors:new Set(out.map(x=>x.major)).size}));

