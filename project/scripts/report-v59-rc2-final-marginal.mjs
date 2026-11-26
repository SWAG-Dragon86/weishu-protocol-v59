import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildRc1Data } from '../src/v59-rc1-data.mjs';
import { candidateDigest, root } from './prepare-v59-rc1.mjs';
import { trial, unitsOf, scenarios, data, setGameData } from './run-v59-rc2-battle.mjs';

assert.equal(data.config.weishuRC1.candidateDigest,candidateDigest);
assert.ok(candidateDigest);
const reference=buildRc1Data(root).data;
const measured=JSON.parse(fs.readFileSync(new URL('../reports/v59-rc2/phase-growth.json',import.meta.url),'utf8'));
const ids=['yanShip','victoriaShip','siracusaShip','lethaniaShip'];
const rows=[];
try {
  for(const bondId of ids){
    const rate=measured.growth.find(row=>row.id===bondId).transition.mature.layersPer90GameSeconds;
    const layers=300+Math.round(rate), units=unitsOf(bondId);
    const measurements=scenarios.map(scenario=>{
      const input={units,bondId,scenario};
      const measure=bundle=>{
        const start=trial({...input,bundle,layers:300});
        const end=trial({...input,bundle,layers});
        return {startDps:start.dps,endDps:end.dps,gain:end.dps/start.dps-1,
          sampleAtk:[start.operators[0].atk,end.operators[0].atk],sampleAspd:[start.operators[0].aspd,end.operators[0].aspd]};
      };
      return {scenario:scenario.id,baseline:measure(reference),candidate:measure(data)};
    });
    const average=Object.fromEntries(['baseline','candidate'].map(key=>[key,
      measurements.reduce((sum,scenario)=>sum+scenario[key].gain,0)/measurements.length]));
    rows.push({bondId,rate,from:300,to:layers,average,measurements});
  }
  fs.writeFileSync(new URL('../reports/v59-rc2-final/marginal-native.json',import.meta.url),
    JSON.stringify({scope:'RC2_RESEARCH_ONLY',candidateDigest,rows},null,2)+'\n');
  console.log(JSON.stringify(rows.map(r=>[r.bondId,r.average])));
} finally {setGameData(null);}
