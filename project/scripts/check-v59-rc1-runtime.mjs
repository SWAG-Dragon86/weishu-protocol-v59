import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { engine, root } from './prepare-v59-rc1.mjs';
import { operators, covenants, routes, levels, rcRouteValue, rcDigest } from '../src/v59-rc1-data.mjs';

const reports=path.join(root,'reports',process.argv.includes('--next')?'v59-rc1-next':'v59-rc1');
const native=rel=>import(pathToFileURL(path.join(engine,rel)));
const { getData }=await native('server/data.js');
const { makeBattle,enemyRec,chessRec }=await native('test/helpers/battleHarness.js');
const { makeMatch }=await native('test/match/harness.js');
const { GameData }=await native('server/match/gamedata.js');
const { kitOf }=await native('server/sim/content/index.js');
const { leaderHitCancelled }=await native('server/sim/attack/health.js');
const data=getData();
const gd=new GameData(data,'mode_multi_normal');
const config=data.config.weishuRC1;
assert.equal(config.digest,rcDigest);
const summary={scope:'RC1_CANDIDATE',digest:rcDigest,cards:[],bonds:[],routes:[],errors:[]};
const forms=Object.values(data.chess).filter(card=>card.weishuRC1Id);
assert.equal(forms.length,244);
for(const row of operators) {
  const records=forms.filter(card=>card.weishuRC1Id===row.id);
  const entry={id:row.id,name:row.name,forms:[]};
  summary.cards.push(entry);
  for(const record of records) {
    const elite=record.isGolden;
    const role=elite?'elite':'normal';
    const expected=row[role];
    try {
      assert.equal(record.charId,row.charId,row.name);
      assert.ok(gd.visibleChess.includes(record.baseId) && gd.poolCopies(record.baseId)>0);
      assert.equal(gd.goldenIdOf(record.baseId),record.goldenId);
      assert.ok(record.skill);
      const stats=record.weishuRC1PanelMode==='unmodded-reference'?record.statsBase:record.stats;
      const numeric={ hp:stats.maxHp,atk:stats.atk,def:stats.def,res:stats.res,interval:stats.bat*100/(stats.aspd||100),
        block:stats.blockCnt,cost:stats.cost };
      for(const [key,value] of Object.entries(expected)) {
        if(value!=null) assert.ok(Math.abs(numeric[key]-value)<1e-5,row.name+' '+role+' '+key+' '+numeric[key]+' != '+value);
      }
      const h=makeBattle({ data,autoFinish:false,timeLimit:6,players:[{playerId:'p1',units:[
        {uid:1,chessId:record.chessId,row:10,col:6,dir:'RIGHT'},
      ]}]});
      const dummy=enemyRec({key:'rc1_operator_probe',hp:1e6,speed:0,atk:0});
      h.b.spawnEnemy(dummy.key,{def:dummy,pos:[10,7]});
      h.step();
      const unit=h.unit(1);
      assert.equal(unit.def.charId,row.charId);
      assert.ok(unit.alive && unit.deployed);
      assert.equal(unit.skill?.id,record.skill.skillId);
      const cast=unit.skill.kind!=='passive' && unit.skill.activate('rc1-probe',{free:true});
      h.run(3);
      assert.equal(h.b.errorCount,0,JSON.stringify(h.b.errors));
      entry.forms.push({role,id:record.chessId,kit:record.weishuRc1Echo?'RC1 Bassline':Boolean(kitOf(unit.def)),
        skill:unit.skill.id,module:unit.def.raw.module?.id??null,cast,actualDamage:unit.stats.dmg});
    } catch(error) {
      summary.errors.push({id:row.id,name:row.name,role,error:error.message});
    }
  }
}
for(const row of covenants) {
  const source=config.bonds[row.bondId];
  assert.ok(data.bonds[row.bondId]);
  assert.equal(source.slope,row.recommendedSlope);
  const at=L=>row.oldAt200+Math.max(0,L-200)*source.slope;
  summary.bonds.push({id:row.bondId,field:row.feature,above200Slope:source.slope,
    values:Object.fromEntries(levels.map(L=>[L,at(L)]))});
}
for(const row of routes) {
  const curve=config.routes[row.routeId];
  const values=Object.fromEntries(levels.map(L=>[L,rcRouteValue(curve,L)]));
  assert.ok(levels.every(L=>Math.abs(values[L]-row.values[L])<0.00002),row.routeId);
  summary.routes.push({id:row.routeId,values});
}
const defender=forms.find(row=>row.charId==='char_4109_baslin' && row.isGolden);
const adjacent=forms.find(row=>row.charId==='char_183_skgoat' && row.isGolden);
const ward=makeBattle({data,autoFinish:false,timeLimit:10,players:[{playerId:'p1',units:[
  {uid:1,chessId:defender.chessId,row:10,col:6},{uid:2,chessId:adjacent.chessId,row:10,col:7},
],bonds:{lethaniaShip:{active:true,count:6,layers:300}}}]});
ward.step();
const bassline=ward.unit(1), ally=ward.unit(2);
assert.equal(bassline.def.profession,'TANK');
assert.equal(bassline.def.raw.module.id,'uniequip_002_baslin');
const before=ally.hp=ally.s.maxHp*0.25;
assert.ok(bassline.skill.activate('rc1-bassline-probe',{free:true}));
ward.run(1.5);
assert.ok(ally.hp>before && ally.findBuff('custom:weishu:echo:shield')?.shield>0);
assert.equal(ward.b.errorCount,0);
summary.bassline={deployedIdentity:bassline.def.charId,skill:bassline.skill.id,
  artsShield:ally.findBuff('custom:weishu:echo:shield').shield,healed:ally.hp-before};

const bossProbe={kind:'boss',data:{raw:data}};
assert.equal(leaderHitCancelled(bossProbe,{isBoss:true},300000),false);
assert.equal(leaderHitCancelled(bossProbe,{isBoss:true},1255000),false);
summary.leaderLimitRemoved=true;

summary.rosa=forms.filter(row=>row.charId==='char_197_poca').map(record=>{
  const h=makeBattle({data,autoFinish:false,flags:{bondLayerCap:Number.MAX_SAFE_INTEGER},players:[{playerId:'p1',
    units:[{uid:1,chessId:record.chessId,row:10,col:4,dir:'RIGHT'}],
    bonds:{ursusShip:{active:true,count:6,tier:3,layers:1001}},
  }]});
  h.step();
  const actor=h.unit(1);
  const def=enemyRec({key:'rc1_rosa_target',hp:2e7,atk:0,speed:0,mass:6});
  for(const pos of [[10,6],[11,6]])assert.ok(h.b.spawnEnemy(def.key,{def,pos}));
  h.step();
  assert.equal(actor.skill.id,'skchr_poca_3');
  assert.ok(actor.skill.activate('rc1-rosa-probe',{free:true}));
  const pending=()=>h.b.result().perPlayer.p1.layerGains.ursusShip;
  assert.equal(pending(),2);
  h.run(3);
  assert.equal(pending(),2);
  assert.equal(h.b.errorCount,0);
  const m=makeMatch({data,seed:20261125,mode:'coop',humans:4,fake:false,clientCombat:false,instant:true});
  try {
    m.start();
    m.toPrep(1);
    const player=m.m.order[0];
    const starting=player.layers.ursusShip??0;
    m.m.lastResults.set(player.playerId,h.b.result().perPlayer.p1);
    m.m.settle(null,null);
    assert.equal(player.layers.ursusShip,starting+2);
    m.toPrep(2);
    assert.equal(player.layers.ursusShip,starting+2);
    assert.equal(m.m.errorCount,0);
    return {id:record.chessId,role:record.isGolden?'elite':'normal',distinctTargets:2,settleableLayers:pending(),
      persistedAtRound2:player.layers.ursusShip-starting};
  } finally { m.m.dispose(); }
});

const sargon='sargonShip', sand='legacy_rule_021', sargonUnit='rc1_sand_probe';
const sargonData={...data,chess:{...data.chess,[sargonUnit]:chessRec({
  id:sargonUnit,bonds:[sargon],rangeGrid:[[0,0],[-1,0]],stats:{bat:100},
  skill:{spCost:100,duration:5,skillType:'MANUAL',initSp:0},
})}};
function sandTrial(layers, selected) {
  const h=makeBattle({data:sargonData,autoFinish:false,flags:{layerGainsEnabled:false},players:[{
    playerId:'p1',units:[{uid:1,chessId:sargonUnit,row:10,col:4}],
    bonds:{[sargon]:{active:true,count:6,tier:2,layers}},
    ...(selected?{weishuResearchRoutes:[{routeId:sand,bondId:sargon}]}:{}),
  }]});
  h.step();
  const def=enemyRec({key:'rc1_sand_target',hp:2e7,speed:0,atk:0});
  const enemy=h.b.spawnEnemy(def.key,{pos:[9,4],def});
  h.run(1.1);
  const move=enemy.findBuff('bond:sargon:slow')?.mods.moveMul??1;
  const actor=h.unit(1);
  assert.ok(actor.skill.activate('rc1-sand-probe',{free:true}));
  const duration=actor.findBuff('bond:sargon')?.duration;
  assert.ok(duration>0);
  assert.equal(h.b.errorCount,0);
  return {move,duration,slowEvents:h.b.weishuResearchStats?.p1?.[sand]?.slowFields??0};
}
summary.quicksand=[199,...levels].map(layer=>{
  const control=sandTrial(layer,false), selected=sandTrial(layer,true);
  assert.equal(control.duration,selected.duration,'Quicksand must preserve the main Sargon skill duration');
  assert.equal(selected.slowEvents>0,layer>=200);
  assert.ok(layer<200 ? control.move===selected.move : selected.move<control.move);
  return {layer,control,selected};
});
fs.writeFileSync(path.join(reports,'runtime-check.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({cards:summary.cards.length,forms:summary.cards.flatMap(c=>c.forms).length,
  kits:summary.cards.flatMap(c=>c.forms).filter(c=>c.kit).length,bonds:summary.bonds.length,routes:summary.routes.length,
  bassline:summary.bassline,errors:summary.errors.slice(0,10),totalErrors:summary.errors.length}));
if(summary.errors.length)process.exitCode=1;
