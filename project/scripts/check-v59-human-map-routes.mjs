import assert from 'node:assert/strict';
import fs from 'node:fs';

const engine=new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/',import.meta.url);
const load=p=>import(new URL(p,engine));
const read=p=>JSON.parse(fs.readFileSync(new URL(p,engine),'utf8'));
const {makeBattle,enemyRec}=await load('test/helpers/battleHarness.js');
const {GEO}=await load('shared/constants.js');
const {buildDeployMap,fieldTile,canPlace,positionClass}=await load('server/match/board.js');
const {makeMatch,give}=await load('test/match/harness.js');
const {ERR}=await load('shared/constants.js');
const stages=read('data/stages.json');
const tokenRecords=Object.entries({...read('data/backups.json').tokens,...read('data/tokens.json')})
  .filter(([,t])=>t.placeable&&!t.isHidden);
const walkerKey='enemy_v59_terrain_probe';
const walker=enemyRec({key:walkerKey,hp:1e7,atk:0,speed:2.5});
const gateRecords=[], placementRecords=[], waveRecords=[], failures=[];
const rects={normal:GEO.NORMAL_RECT,unite:GEO.UNITE_RECT,boss:GEO.BOSS_RECT};
const active=Object.entries(stages).filter(([,s])=>s.active&&s.weight>0);
const fail=(what,row)=>failures.push({what,...row});
for (const [stageId,stage] of active) {
  for (const field of ['normal','bossL','bossR']) {
    const rect=field==='normal'?rects.normal:rects.boss;
    const map=buildDeployMap(stage,{field});
    const h=makeBattle({stageId,kind:field==='normal'?'normal':'boss',rect,units:[],autoFinish:false});
    h.step();
    let checked=0;
    const match=makeMatch({mode:'solo',difficulty:'NORMAL',seed:11}).start();
    match.toPrep(1); match.setStage(stageId);
    const ps=match.ps('p_0');
    // Select the real deploy field through the same board-map entry point; player placement uses this mapping.
    if (field!=='normal') match.m.deployFieldOf=()=>field;
    ps.invalidateDeployMap();
    for (const p of [...ps.board.values(),...ps.hand.filter(Boolean)]) if(p.kind==='chess') ps.returnCopies(p);
    ps.board.clear(); ps.hand.fill(null); ps.recompute();
    const owner=give(match.m,ps,'chess_char_3_19_a');
    const move=(piece,r,c)=>match.m.handle('p_0',{t:'g.move',uid:piece.uid,to:{area:'board',row:r,col:c},dir:'RIGHT'});
    let wolf, validWolf=null;
    for (const [key,cls] of map) {
      const [r,c]=key.split(',').map(Number);
      if(!move(owner,r,c).ok) continue;
      wolf=[...ps.hand,...ps.temp].find(p=>p?.kind==='token'&&p.id==='token_10028_vigil_wolf');
      if(!wolf) continue;
      const target=[...map.keys()].map(k=>k.split(',').map(Number)).find(([rr,cc])=>
        !ps.board.has(`${rr},${cc}`)&&ps._legal(wolf,rr,cc));
      if(target){validWolf=target;break;}
    }
    assert.ok(wolf&&validWolf,`${stageId} ${field}: no valid wolf placement`);
    let denied=0;
    for (let r=9;r<=12;r++) for (let c=2;c<=10;c++) {
      const [sr,sc]=fieldTile(field,r,c);
      const tile=h.b.grid.tile(sr,sc);
      const cls=map.get(`${r},${c}`);
      // Independently reconstruct the deployment class from the live Battle and its spawned terrain devices.
      const occupied=h.b.grid.isCrate(sr,sc);
      let actual;
      if(!occupied){
        if(h.b._elevated?.has(sr*21+sc)) actual='ranged';
        else if(!h.b.grid.isBlocked(sr,sc)){
          if(tile.height==='LOW'&&['ALL','MELEE'].includes(tile.build)) actual='melee';
          else if((tile.height==='HIGH'&&['ALL','RANGED'].includes(tile.build))||tile.build==='RANGED') actual='ranged';
        }
      }
      if(cls!==actual) fail('deployable tile differs from terrain',{stageId,field,r,c,cls,actual,tile});
      for (const [tokenId,record] of tokenRecords) {
        const placement=positionClass(record);
        const expected=!!actual&&(placement==='melee'?actual==='melee':placement==='high'?actual==='ranged':true);
        if(canPlace(map,placement,r,c)!==expected) fail('placement class',{stageId,field,r,c,tokenId,placement});
        checked++;
      }
      if(!ps._legal(wolf,r,c)) {
        if(move(wolf,r,c).error!==ERR.BAD_TILE) fail('illegal wolf accepted',{stageId,field,r,c});
        denied++;
      }
    }
    assert.deepEqual(move(wolf,...validWolf),{ok:true});
    // Exercise a real auto-summon skill as well as the hand-piece placement checks.
    const melee=[...map.entries()].filter(([,cls])=>cls==='melee').map(([k])=>k.split(',').map(Number));
    const near=melee.find(([r,c])=>melee.some(([rr,cc])=>Math.max(Math.abs(rr-r),Math.abs(cc-c))===1));
    assert.ok(near,`${stageId} ${field}: no adjacent legal ground`);
    const [ar,ac]=fieldTile(field,...near);
    const auto=makeBattle({stageId,kind:field==='normal'?'normal':'boss',rect,
      units:[{uid:1,chessId:'chess_char_6_07_a',row:ar,col:ac,abs:true}],autoFinish:false});
    auto.step();
    const vina=auto.unit(1);
    vina.skill.gainSp(999);
    assert.ok(vina.skill.activate('manual'));
    auto.step();
    const lions=auto.b.allyUnits.filter(u=>u.defId==='token_10040_siege2_vlion'&&u.alive);
    assert.ok(lions.length,`${stageId} ${field}: S3 made no lions`);
    for(const lion of lions){
      if(!auto.b.grid.canStand(lion.tileR,lion.tileC)||auto.b.grid.isCrate(lion.tileR,lion.tileC))
        fail('auto-summon on invalid ground',{stageId,field,r:lion.tileR,c:lion.tileC});
    }
    placementRecords.push({stageId,field,checked,deployable:map.size,actualDenied:denied,actualPlaced:validWolf,
      autoSummons:lions.map(u=>[u.tileR,u.tileC])});
  }
  for (const [key,original] of Object.entries(stage.groundPaths??{})) {
    const [start,end]=key.split('->').map(p=>p.split(',').map(Number));
    const kind=start[0]<7?'boss':start[1]>10?'unite':'normal';
    const h=makeBattle({stageId,kind,rect:rects[kind],units:[],timeLimit:80,autoFinish:false,
      defs:{enemies:{[walkerKey]:walker}},captureNoisy:true});
    h.step();
    const e=h.spawn(walkerKey,{route:{motion:'WALK',start,end},mods:{atkMul:1}});
    const visited=[], illegal=[];
    h.runUntil(()=>{
      if(!e.alive) return true;
      if(e.hidden) return false;
      const p=[e.y,e.x], tile=p.map(Math.round);
      if(visited.at(-1)?.join()!==tile.join()) visited.push(tile);
      if(!h.b.grid.walkable(...tile)&&!illegal.some(x=>x.join()===tile.join())) illegal.push(tile);
      return false;
    },70);
    const result={stageId,kind,key,visited,illegal,completed:!e.alive,time:h.b.time};
    gateRecords.push(result);
    if(illegal.length||e.alive||h.b.errorCount) fail('gate path',result);
  }
  // Use the original full wave templates in all playable maps, including actual enemy kits and boss circuits.
  for (const [waveId,wave] of Object.entries(read('data/waves.json'))) {
    if(!['normal','boss','hidden'].includes(wave.kind)) continue;
    const kind=wave.kind;
    const paired=kind!=='normal'&&!wave.solo&&!waveId.endsWith('_s');
    const players=paired?[{playerId:'p1',seat:0,side:'L',colOffset:0,units:[]},
      {playerId:'p2',seat:1,side:'R',colOffset:8,units:[]}]:undefined;
    const h=makeBattle({stageId,kind,waveTemplate:waveId,units:[],players,timeLimit:wave.maxPlayTime,autoFinish:false,
      rect:kind==='normal'?rects.normal:rects.boss,round:kind==='normal'?1:14});
    const illegals=new Map();
    const seen=new Set(), circuits=new Map();
    h.b.on('tick',()=>{
      for(const e of h.b.enemies) {
        if(!e.alive||e.hidden) continue;
        seen.add(e.defId);
        if(e.route?.weishuCircuit) circuits.set(e.defId,{...e.route.weishuCircuit,leg:e.route.legIdx});
        if(e.motion==='FLY'||(!e.moving&&!e.mem.ab?.dash)||e.s.flags?.unbalance) continue;
        const tile=[Math.round(e.y),Math.round(e.x)];
        if(!h.b.grid.walkable(...tile)){
          const k=e.defId+'|'+tile.join();
          if(!illegals.has(k)) illegals.set(k,{id:e.defId,tile,time:h.b.time,leg:e.route?.legs[e.route.legIdx]});
        }
      }
    });
    h.run(wave.maxPlayTime+1);
    const row={stageId,waveId,kind,paired,enemyTypes:[...seen],circuits:[...circuits.entries()],illegal:[...illegals.values()],errors:h.b.errorCount};
    waveRecords.push(row);
    if(row.illegal.length||row.errors) fail('wave path',row);
  }
}
const report={active:active.map(([id])=>id),inactive:Object.entries(stages).filter(([,s])=>!s.active||!s.weight).map(([id])=>id),manualTokenTypes:tokenRecords.map(([id])=>id),placementRecords,gateRecords,waveRecords,failures};
fs.writeFileSync(new URL('../reports/v59-rc3-human-playtest/map-routes.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({maps:active.length,placementChecks:placementRecords.reduce((n,r)=>n+r.checked,0),gateRoutes:gateRecords.length,waves:waveRecords.length,failures:failures.map(f=>({what:f.what,stageId:f.stageId,waveId:f.waveId,key:f.key,field:f.field,r:f.r,c:f.c,illegal:f.illegal?.slice(0,3),completed:f.completed,errors:f.errors}))},null,1));
if(failures.length) process.exitCode=1;
