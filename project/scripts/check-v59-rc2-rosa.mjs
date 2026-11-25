import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getData } from '../运行环境/v59-rc1-engine/server/data.js';
import { makeBattle,enemyRec } from '../运行环境/v59-rc1-engine/test/helpers/battleHarness.js';
import { makeMatch } from '../运行环境/v59-rc1-engine/test/match/harness.js';

const data=getData(), forms=Object.values(data.chess).filter(row=>row.weishuRC1Id&&row.charId==='char_197_poca');
const rows=[];
for(const card of forms){
  const h=makeBattle({data,autoFinish:false,flags:{bondLayerCap:Number.MAX_SAFE_INTEGER},players:[{
    playerId:'p1',units:[{uid:1,chessId:card.chessId,row:10,col:4,dir:'RIGHT'}],
    bonds:{ursusShip:{active:true,count:6,tier:3,layers:1001}},
  }]});
  h.step();const u=h.unit(1);
  const def=enemyRec({key:'rc2_rosa_target',hp:2e7,atk:0,speed:0,mass:6});
  for(const pos of [[10,6],[11,6]])assert.ok(h.b.spawnEnemy(def.key,{def,pos}));
  h.step();
  const gains=()=>h.result().perPlayer.p1.layerGains.ursusShip??0;
  const cast=({eligible=true}={})=>{
    if(u.skill.active)u.skill.end('rc2-next-cast');
    h.b.flags.layerGainsEnabled=eligible;
    assert.equal(u.skill.activate('rc2-distinct-cast',{free:true}),true);
    const locked=[...u.mem.pocaS3.links.keys()].map(x=>typeof x==='number'?x:x.id).sort();
    h.run(1);
    return {eligible,locked,permanentGains:gains()};
  };
  const first=cast(),second=cast(),inactive=cast({eligible:false}),restored=cast();
  assert.equal(first.locked.length,2);
  assert.deepEqual(first.locked,second.locked);
  assert.deepEqual([first.permanentGains,second.permanentGains,inactive.permanentGains,restored.permanentGains],[2,4,4,6]);
  assert.equal(h.b.errorCount,0);
  const old=makeMatch({data,seed:20261125,mode:'coop',humans:4,fake:false,instant:true,clientCombat:false});
  const fresh=makeMatch({data,seed:20261125,mode:'coop',humans:4,fake:false,instant:true,clientCombat:false});
  try {
    old.start();old.toPrep(1);const player=old.m.order[0], start=player.layers.ursusShip??0;
    old.m.lastResults.set(player.playerId,h.result().perPlayer.p1);
    old.m.settle(null,null);old.toPrep(2);
    assert.equal(player.layers.ursusShip,start+6);
    fresh.start();fresh.toPrep(1);
    assert.equal(fresh.m.order[0].layers.ursusShip??0,start);
    rows.push({id:card.chessId,first,second,inactive,restored,persistedRound2:player.layers.ursusShip,
      initialNextMatch:fresh.m.order[0].layers.ursusShip??0});
  } finally {old.m.dispose();fresh.m.dispose();}
}
fs.writeFileSync(new URL('../reports/v59-rc2/rosa-native.json',import.meta.url),JSON.stringify({rows},null,2)+'\n');
console.log(JSON.stringify(rows));
