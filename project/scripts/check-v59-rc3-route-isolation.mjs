import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { engine, rc3Calibration } from './prepare-v59-rc1.mjs';

assert.ok(rc3Calibration);
const load=file=>import(pathToFileURL(path.join(engine,file)));
const [{makeBattle,chessRec},{getData},{setGameData}]=await Promise.all([
  load('test/helpers/battleHarness.js'),load('server/data.js'),load('server/sim/content/support/index.js'),
]);
const configs=getData();
function sharedBattle(bond,ids) {
  const names=['first_calibration_actor','second_calibration_actor'];
  const chess=Object.fromEntries(names.map(id=>[id,chessRec({id,bonds:[bond],stats:{atk:100,maxHp:10000,def:150}})]));
  const data={...configs,chess:{...configs.chess,...chess}};
  setGameData(data);
  const h=makeBattle({data,defs:{chess},autoFinish:false,
    players:ids.map((routeId,i)=>({
      playerId:'p'+i,units:[{uid:i+1,chessId:names[i],row:10,col:3+i*3}],
      bonds:{[bond]:{active:true,count:6,tier:3,layers:300}},
      weishuResearchRoutes:[{routeId,bondId:bond}],
    })),
  });
  h.step();
  return h;
}
try{
  const egir=sharedBattle('egirShip',['legacy_rule_022','legacy_rule_023']);
  const inherit=playerId=>{
    const mods={atkFinal:100,hpFlat:100,blockCnt:1};
    egir.b.emit('weishuDevourInheritance',{playerId,mods});
    return mods;
  };
  assert.ok(inherit('p0').atkFinal>2000,'Extreme Devour keeps its own native inheritance');
  assert.deepEqual(inherit('p1'),{atkFinal:100,hpFlat:100,blockCnt:1});
  assert.equal(egir.b.weishuResearchStats.p1?.legacy_rule_023?.devours??0,0);
  assert.equal(egir.b.errorCount,0);

  const laterano=sharedBattle('lateranoShip',['legacy_rule_012','legacy_rule_013']);
  for(const id of ['p0','p1']){
    const unit=laterano.b.allyUnits.find(u=>u.ownerId===id);
    const original=unit.skill;
    const skill={active:true,ammoLeft:10,addAmmo(n){ this.ammoLeft+=n; }};
    try{
      unit.skill=skill;
      laterano.b.emit('weishuLateranoAmmo',{playerId:id,unit,skill});
      assert.equal(skill.ammoLeft,id==='p0'?18:10);
      assert.equal(Boolean(unit.findBuff('custom:laterano:salvo')),id==='p0');
    }finally{
      unit.skill=original;
    }
  }
  assert.equal(laterano.b.errorCount,0);
  console.log(JSON.stringify({passed:true,nativeScenarios:2,egir:'inheritance isolated by owner route',
    laterano:'ammo isolated by owner route'}));
}finally{
  setGameData(null);
}
