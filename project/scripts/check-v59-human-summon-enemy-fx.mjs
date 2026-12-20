import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const engine = new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/',import.meta.url);
const load = relative => import(new URL(relative,engine));
const read = relative => JSON.parse(fs.readFileSync(new URL(relative,engine),'utf8'));
const {coverage,loadRosterData,roster} = await load('tools/vfx-skill-coverage.mjs');
const original = await import('../Stronghold-Protocol/tools/vfx-skill-coverage.mjs');
const {bindingEffects,ENEMY_FX_BINDINGS,auraTargets,modeLoopKeys,resolveSkill} = await load('public/js/render/vfx/skills.js');
const {makeBattle,enemyRec} = await load('test/helpers/battleHarness.js');
const {makeMatch,give} = await load('test/match/harness.js');
const {buildDeployMap,canPlace,positionClass} = await load('server/match/board.js');
const {ERR} = await load('shared/constants.js');
const index = read('public/assets/local/fx/index.json');
const rosterData = loadRosterData();
const fxReport = coverage(index,rosterData);
const keysForHbound = (source,version) => source.roster(source.loadRosterData(version))
  .filter(row=>row.id==='char_4232_hbound').map(row=>row.skill.skillId).sort();
assert.deepEqual(keysForHbound(original),[]);
assert.deepEqual(keysForHbound({roster,loadRosterData}),['skchr_hbound_1','skchr_hbound_2']);
assert.deepEqual(keysForHbound({roster,loadRosterData},'act3autochess-v3_1'),['skchr_hbound_1','skchr_hbound_2']);
assert.ok(fxReport.groups.tokens.resolved/fxReport.groups.tokens.skills>0.8);
const enemyBindings = [];
for (const [id,entries] of Object.entries(ENEMY_FX_BINDINGS)) {
  for (const [kind,bind] of Object.entries(entries)) {
    if (bind.endMode) continue;
    const aura = bind.talent ? auraTargets(index,id,bind.talent) : null;
    const keys = aura ? [...aura.shots,...aura.loops]
      : bind.modeLoops ? modeLoopKeys(index,id,bind.modeLoops) : bindingEffects(index,bind);
    assert.ok(keys.length && keys.every(key=>index.prefabs[key]),id+' '+kind+' '+keys.join(','));
    enemyBindings.push({id,kind,keys});
  }
}
assert.deepEqual(index.units.enemy_1267_nhpbr.talents.PollutedDie.projectiles,['projectile_enemy_nhpbr_polluted']);
assert.deepEqual(index.projectiles.projectile_enemy_nhpbr_polluted.toTargetOnStart,['enemy_nhpbr_attack_range']);
assert.equal(index.prefabs.enemy_nhpbr_attack_range.spawn,5);

const stageId = 'act2autochess_m01';
const dummyKey = 'enemy_1001_origi';
const dummy = enemyRec({key:dummyKey,hp:1e8,atk:0,speed:1.6});
const route = { motion:'WALK', start:[9,10], end:[9,2] };
const obstacle = [10,6];
const stage = read('data/stages.json')[stageId];
const deployMap = buildDeployMap(stage);
const cases = [];
function setup(name,units=[]) {
  const h=makeBattle({stageId,fieldId:name,units,routes:[route],autoFinish:false,timeLimit:80,
    defs:{enemies:{[dummyKey]:dummy}},hooks:['damaged','skillStart'],captureNoisy:true});
  for (const piece of units) {
    const rec = h.unit(piece.uid)?.def.raw;
    assert.ok(rec && canPlace(deployMap,positionClass(rec),piece.row,piece.col),
      `${name}: invalid prep tile ${piece.row},${piece.col}`);
  }
  return h;
}
function save(h,name,initial,events,expect) {
  assert.equal(h.b.errorCount,0,name);
  cases.push({name,...initial,events,expect});
}
const screen = h => {
  for (const u of h.allies()) {
    assert.ok(canPlace(deployMap,positionClass(u.def.raw),u.tileR,u.tileC),
      `${u.defId}: invalid deployed tile ${u.tileR},${u.tileC}`);
  }
  return {field:h.b.fieldMeta(),snapshot:h.snapshot()};
};
const token = (h, id) => h.b.allyUnits.find(u=>u.kind==='token' && u.defId===id);
const taggedDamage = (h,u) => h.hooksOf('damaged').filter(e=>e.source===u);
const fromGate = (h,id=dummyKey) => {
  const foe=h.spawn(id,{route});
  assert.deepEqual([foe.y,foe.x],route.start);
  return foe;
};

const terrainEvidence = (() => {
  const h=makeMatch({mode:'solo',difficulty:'NORMAL',seed:11}).start();
  h.toPrep(1);
  h.setStage(stageId);
  const ps=h.ps('p_0');
  for (const p of [...ps.board.values(),...ps.hand.filter(Boolean)]) if(p.kind==='chess') ps.returnCopies(p);
  ps.board.clear(); ps.hand.fill(null); ps.recompute();
  const move=(piece,row,col)=>h.m.handle('p_0',{t:'g.move',uid:piece.uid,to:{area:'board',row,col},dir:'RIGHT'});
  const vigil=give(h.m,ps,'chess_char_3_19_a');
  assert.deepEqual(move(vigil,10,4),{ok:true});
  const wolf=[...ps.hand,...ps.temp].find(p=>p?.kind==='token'&&p.id==='token_10028_vigil_wolf');
  assert.ok(wolf);
  assert.equal(move(wolf,...obstacle).error,ERR.BAD_TILE);
  assert.ok(!ps.board.has(obstacle.join(',')));
  assert.deepEqual(move(wolf,9,7),{ok:true});

  const pathBattle=setup('occupied-wall-path');
  const walker=fromGate(pathBattle);
  const path=[];
  assert.equal(pathBattle.b.grid.canStand(...obstacle),false);
  assert.equal(pathBattle.b.grid.walkable(...obstacle),false);
  pathBattle.runUntil(()=>{
    if (!walker.alive) return true;
    const tile=[Math.round(walker.y),Math.round(walker.x)];
    assert.ok(pathBattle.b.grid.walkable(...tile),`walker crossed an impassable tile: ${tile}`);
    if (path.at(-1)?.join(',')!==tile.join(',')) path.push(tile);
    return false;
  },35);
  assert.equal(walker.alive,false,'the walker must finish the gate-to-goal route');
  assert.ok(path.some(([r,c])=>r===12&&c===6),'walker went around the obstacle on the upper lane');
  assert.deepEqual(path[0],route.start);
  assert.ok(path.at(-1)[1]<=route.end[1]+1);
  return {stage:stageId,blockedTile:obstacle,matchRefusal:ERR.BAD_TILE,legalWolfTile:[9,7],enemyVisitedTiles:path};
})();

for (const wolves of [2,3]) {
  const name='vigil-wolf-'+wolves;
  const wolfId='token_10028_vigil_wolf';
  const h=setup(name,[
    {uid:1,chessId:'chess_char_3_19_b',row:10,col:4},
    {uid:2,kind:'token',tokenId:wolfId,ownerUid:1,row:9,col:7},
  ]);
  h.step();
  const wolf=token(h,wolfId);
  assert.equal(wolf.ownerUnit,h.unit(1));
  if(wolves===3) h.runUntil(()=>wolf.mem.shadows===3,35);
  assert.equal(wolf.mem.shadows,wolves);
  const foe=fromGate(h);
  h.runUntil(()=>foe.blockedBy===wolf,10);
  assert.equal(foe.blockedBy,wolf);
  const initial=screen(h);
  h.runUntil(()=>taggedDamage(h,wolf).length>0,16);
  const attack=h.events.find(e=>e[0]==='atk'&&e[1]===wolf.id&&e[2]===foe.id);
  const hit=h.events.find(e=>e[0]==='dmg'&&e[1]===foe.id);
  assert.ok(attack && hit && taggedDamage(h,wolf).length);
  const keys=['vigil_token_sub_attack_1'];
  if(wolves===3) keys.push('vigil_token_sub_attack_2');
  save(h,name,initial,[attack,hit],keys);
}

for (const [skillIndex,kind] of [[0,'clear'],[1,'quicksand'],[2,'resonance']]) {
  const id='token_10025_doroth_recttp';
  const name='dorothy-'+kind;
  const h=setup(name,[
    {uid:1,diy:{slot:5,charId:'char_4048_doroth',skillIndex},row:10,col:4},
    {uid:2,kind:'token',tokenId:id,ownerUid:1,row:9,col:8},
  ]);
  h.step(3);
  const trap=h.unit(2);
  assert.ok(trap?.alive);
  const foe=fromGate(h);
  h.runUntil(()=>foe.x<9,5);
  assert.ok(trap.alive);
  const initial=screen(h);
  const info=initial.field.units.find(u=>u.id===trap.id);
  assert.equal(info.tokenFxSkill?.skillId,'sktok_doroth_'+(skillIndex+1));
  // Both variants use the same index slot on the wire. The server's selected prefab must beat the base token record.
  const wrong=rosterData.tokens[id] ?? rosterData.backups.tokens[id];
  assert.equal(resolveSkill(index,{info,rec:wrong,unitKey:id}).skillId,info.tokenFxSkill.skillId);
  h.runUntil(()=>!trap.alive,6);
  const explosion=h.eventsOf('fx').find(e=>e[1]==='explode'&&e[4].id===trap.id);
  assert.equal(explosion?.[4]?.kind,'doroth:'+kind);
  assert.ok(taggedDamage(h,trap).length && !trap.alive);
  save(h,name,initial,[explosion],['doroth_bomb_0'+(skillIndex+1)+'_activited','doroth_bomb_hit']);
}

{
  const id='token_10027_ironmn_pile3';
  const h=setup('ironmn-crab',[
    {uid:1,diy:{slot:5,charId:'char_4072_ironmn',skillIndex:2},row:10,col:5},
    {uid:2,kind:'token',tokenId:id,ownerUid:1,row:9,col:7,dir:'RIGHT'},
  ]);
  h.step(2);
  const target=fromGate(h); h.runUntil(()=>target.x<9,5);
  const crab=token(h,id);
  const initial=screen(h);
  crab.skill.gainSp(999);
  h.run(3);
  const shot=h.eventsOf('fx').find(e=>e[1]==='ironmnCrabShot'&&e[4].id===crab.id);
  assert.ok(shot && shot[4].target===target.id && taggedDamage(h,crab).length);
  save(h,'ironmn-crab',initial,[shot],['token_ironmn_pile3_skill_03_trail']);
}

for (const id of ['enemy_1267_nhpbr','enemy_1267_nhpbr_2']) {
  const h=setup(id,[{uid:1,chessId:'chess_char_1_02_a',row:9,col:8}]);
  h.step();
  const enemy=fromGate(h,id);
  assert.ok(h.runUntil(()=>enemy.blockedBy===h.unit(1),12));
  const initial=screen(h);
  h.b.kill(enemy,null); h.run(3);
  const zone=h.eventsOf('fx').find(e=>e[1]==='zone'&&e[4].id===enemy.id&&e[4].kind==='pollution');
  const die=h.events.find(e=>e[0]==='die'&&e[1]===enemy.id);
  assert.ok(die&&zone);
  assert.ok(h.unit(1).stats.taken>0);
  save(h,id,initial,[die,zone],['enemy_nhpbr_attack_range']);
}

for (const id of ['enemy_1272_nhtank','enemy_1272_nhtank_2']) {
  const h=setup(id,[{uid:1,chessId:'chess_char_1_02_a',row:9,col:8}]);
  h.step();
  const tank=fromGate(h,id);
  const initial=screen(h);
  h.runUntil(()=>h.eventsOf('fx').some(e=>e[1]==='zone'&&e[4].id===tank.id),12);
  h.run(1.5);
  const zone=h.eventsOf('fx').find(e=>e[1]==='zone'&&e[4].id===tank.id&&e[4].kind==='pollution');
  const cast=h.events.find(e=>e[0]==='cast'&&e[1]===tank.id);
  assert.ok(cast && zone && tank.stats.attacks>0 && h.unit(1).stats.taken>0,id);
  save(h,id,initial,[cast,zone],['enemy_nhtank_attack_range']);
}

{
  const id='enemy_1234_dsubrl';
  const h=setup(id,[{uid:1,chessId:'chess_char_1_02_a',row:9,col:8}]);
  h.step();
  const nest=fromGate(h,id);
  h.runUntil(()=>nest.x<9.7,12);
  const initial=screen(h);
  h.runUntil(()=>taggedDamage(h,nest).length>0,8);
  const pulse=h.eventsOf('fx').find(e=>e[1]==='pulse'&&e[4].id===nest.id&&e[4].element==='neural');
  const damage=h.eventsOf('dmg').find(e=>e[1]===h.unit(1).id);
  assert.ok(pulse && damage && taggedDamage(h,nest).length && nest.stats.attacks===0);
  save(h,id,initial,[pulse,damage],['enemy_dsubrl_attack_hit']);
}

const browserResults=[];
const remainingStart=cases.length;
const sourceAudit=[];

// These records point to passive/common abilities or deck-only summons in the current client.
{
  const h=setup('phatm2-cage',[
    {uid:1,diy:{slot:5,charId:'char_1042_phatm2',skillIndex:2},row:10,col:4},
  ]);
  h.step();
  const op=h.unit(1), foe=fromGate(h);
  op.skill.gainSp(999);
  assert.ok(h.runUntil(()=>op.skill.active,20));
  assert.ok(h.runUntil(()=>h.b.grid.canStand(Math.round(foe.y),Math.round(foe.x)),12));
  foe.elem.neural=999;
  h.b.dealDamage(op,foe,{amount:50,type:'element',element:'neural'});
  const cage=token(h,'token_10055_phatm2_mndclv');
  assert.ok(cage&&foe.blockedBy===cage&&cage.profile.noAttack);
  h.step();
  const deploy=h.events.find(e=>e[0]==='deploy'&&e[1]===cage.id);
  assert.ok(deploy);
  save(h,'phatm2-cage',screen(h),[deploy],['phatm2_skill_03_prison_01']);
  sourceAudit.push({unit:cage.defId,skill:'sktok_phatm2_mndclv_3',native:'passive common ability',case:'phatm2-cage'});
}

for(const skillIndex of [0,1,2]) {
  const id='token_10068_kalts2_mtship';
  const name='kalts2-anchor-'+(skillIndex+1);
  const h=setup(name,[
    {uid:1,diy:{slot:6,charId:'char_1052_kalts2',skillIndex},row:9,col:5},
    {uid:2,kind:'token',tokenId:id,ownerUid:1,row:12,col:4},
    {uid:3,chessId:'chess_char_1_02_a',row:9,col:7},
  ]);
  h.step(3);
  const op=h.unit(1), anchor=h.unit(2);
  if(skillIndex<2){
    assert.ok(!anchor?.alive || !anchor.deployed);
    assert.equal(h.b.producesToken(op,id),false);
    sourceAudit.push({unit:id,skill:'sktok_mtship_'+(skillIndex+1),native:'not produced by this skill',case:name});
    continue;
  }
  assert.ok(anchor?.alive && anchor.deployed);
  const initial=screen(h);
  const deploy=h.events.find(e=>e[0]==='deploy'&&e[1]===anchor.id);
  op.skill.gainSp(999);
  h.b.dealDamage(null,h.unit(3),{amount:h.unit(3).hp*0.6,type:'true'});
  if(h.unit(3).hp===h.unit(3).s.maxHp) h.b.dealDamage(null,h.unit(3),{amount:h.unit(3).hp*0.6,type:'true'});
  fromGate(h);
  assert.ok(h.runUntil(()=>op.mem.k2flight||op.mem.k2landed,10));
  assert.ok(h.runUntil(()=>op.mem.k2landed,10));
  const shot=h.eventsOf('fx').find(e=>e[1]==='disappear'&&e[4].skill==='kalts2:transport');
  const landing=h.eventsOf('fx').find(e=>e[1]==='teleport'&&e[4].skill==='kalts2:transport');
  assert.ok(shot&&landing&&!anchor.alive&&op.tileR===12&&op.tileC===4);
  save(h,name,initial,[deploy,shot,landing],['kalts2_skill_03_indicator_ground_01','kalts2_skill_03_teleport_trail_01','kalts2_skill_03_teleport_end_01']);
  sourceAudit.push({unit:id,skill:'sktok_mtship_3',native:'anchor and transport',case:name});
}

{
  const id='token_10069_mcnist_mcgraf';
  const h=setup('mcnist-graf',[
    {uid:1,diy:{slot:5,charId:'char_4230_mcnist',skillIndex:2},row:9,col:8},
    {uid:2,kind:'token',tokenId:id,ownerUid:1,row:9,col:7,dir:'RIGHT'},
  ]);
  h.step();
  const op=h.unit(1), graf=h.unit(2), foe=fromGate(h);
  assert.ok(graf?.alive);
  const initial=screen(h);
  op.skill.gainSp(999);
  assert.ok(h.runUntil(()=>h.eventsOf('fx').some(e=>e[1]==='charge'&&e[4].skill==='mcnist:charge'),12));
  assert.ok(h.runUntil(()=>h.hooksOf('damaged').some(e=>e.source===op&&e.dmg?.tags?.includes('mcnist:charge')),5));
  h.run(0.5);
  const charge=h.eventsOf('fx').find(e=>e[1]==='charge'&&e[4].skill==='mcnist:charge');
  const hit=h.eventsOf('fx').find(e=>e[1]==='aoe'&&e[4].skill==='mcnist:charge');
  const aura=h.eventsOf('fx').find(e=>e[1]==='grafAura'&&e[4].on);
  assert.ok(charge&&hit&&aura&&graf.alive&&h.b.grid.canStand(graf.tileR,graf.tileC));
  save(h,'mcnist-graf',initial,[charge,hit,aura],['token_mcnist_mcgraf_skill_03_trail_01_right','token_mcnist_mcgraf_skill_03_hit_01','token_mcnist_mcgraf_skill_03_buff_01']);
  sourceAudit.push({unit:id,skill:'sktok_mcgraf_1',native:'sktok_mcgraf passive and owner charge',case:'mcnist-graf'});
}

for(const skillIndex of [0,1,2]){
  const name='svash2-eye-'+(skillIndex+1);
  const h=setup(name,[{uid:1,chessId:'chess_char_5_14_a',skillIndex,row:9,col:7}]);
  h.step();
  const op=h.unit(1);
  assert.equal(op.skill.id,'skchr_svash2_'+(skillIndex+1));
  assert.equal(op.mem.eyeCost,[16,14,19][skillIndex]);
  const foe=fromGate(h);
  const initial=screen(h);
  const deploy=h.events.find(e=>e[0]==='deploy'&&e[1]===op.id);
  op.skill.gainSp(999);
  assert.ok(h.runUntil(()=>h.hooksOf('skillStart').some(e=>e.unit===op),16));
  const ev=h.events.find(e=>e[0]==='skill'&&e[1]===op.id&&e[2]);
  const events=[deploy]; if(ev) events.push(ev);
  const expected=['svash2_eagle_sit_birth_01'];
  if(skillIndex===2&&ev) expected.push('svash2_eagle_flytohand_01');
  save(h,name,initial,events,expected);
  sourceAudit.push({unit:'token_10057_svash2_eagle'+(skillIndex+1),skill:'sktok_svash2_2',native:'deck marker / owner talent',case:name});
}

for(const id of ['enemy_1174_duholy','enemy_1174_duholy_2']){
  const name='holy-'+id;
  const h=setup(name,[{uid:1,chessId:'chess_char_1_02_a',row:9,col:8}]);
  h.step();
  const op=h.unit(1), guard=fromGate(h,id);
  const aspd=op.s.aspd;
  fromGate(h,'enemy_1175_dushdo_2');
  assert.ok(h.runUntil(()=>op.findBuff('ab:forceField'),15));
  const aura=h.eventsOf('fx').filter(e=>e[1]==='holyGuardAura'&&e[4].id===guard.id&&e[4].on).at(-1);
  assert.ok(aura&&op.s.aspd<aspd);
  save(h,name,screen(h),[aura],['enemy_duholy_buff']);
  sourceAudit.push({unit:id,skill:'Flame',native:'traitAbility field',case:name});
}

{
  const id='enemy_9023_acdums', name='echo-pulse-and-ensemble';
  const h=setup(name,[{uid:1,chessId:'chess_char_1_02_a',row:9,col:8}]);
  h.step();
  const op=h.unit(1), echo=h.spawn(id,{route,mods:{hpMul:3}});
  assert.ok(h.runUntil(()=>Math.hypot(echo.x-op.x,echo.y-op.y)<1.5,15));
  const initial=screen(h);
  h.b.dealDamage(op,echo,{amount:100,type:'phys'});
  assert.ok(h.runUntil(()=>h.eventsOf('fx').some(e=>e[1]==='explode'&&e[4].kind.startsWith('ensemble')),12));
  const pulse=h.eventsOf('fx').find(e=>e[1]==='explode'&&e[4].id===echo.id&&e[4].kind==='echoPulse');
  const ensemble=h.eventsOf('fx').find(e=>e[1]==='explode'&&e[4].id===echo.id&&e[4].kind.startsWith('ensemble'));
  assert.ok(pulse&&ensemble&&taggedDamage(h,echo).length);
  save(h,name,initial,[pulse,ensemble],['enemy_acdums_a_skill_start_2',ensemble[4].kind==='ensembleGold'?'enemy_acdums_a_skill_start':'enemy_acdums_b_skill_start']);
  // The shared native form counter is exercised through actual HP strikes. A larger hit-count
  // fixture allows the same echo to survive into both ensemble variants.
  while(echo.alive&&echo.mem.ab.form==='dark') {
    const before=echo.hp;
    h.b.dealDamage(op,echo,{amount:100,type:'phys'});
    assert.ok(echo.hp<before);
  }
  assert.ok(echo.alive&&echo.mem.ab.form==='gold');
  const phase=h.eventsOf('fx').find(e=>e[1]==='phase'&&e[4].id===echo.id&&e[4].switched);
  const goldInitial=screen(h);
  assert.ok(h.runUntil(()=>h.eventsOf('fx').some(e=>e[1]==='explode'&&e[4].id===echo.id&&e[4].kind==='ensembleGold'),12));
  const gold=h.eventsOf('fx').find(e=>e[1]==='explode'&&e[4].id===echo.id&&e[4].kind==='ensembleGold');
  assert.ok(phase&&gold);
  save(h,'echo-gold-ensemble',goldInitial,[phase,gold],['enemy_acdums_switch','enemy_acdums_a_skill_start']);
  sourceAudit.push({unit:id,skill:'Skill',native:'AOE and PassionSkill/DepassionSkill common abilities',case:name});
}

const remainingOnly=process.argv.includes('--remaining');
const materialRun=process.argv.includes('--materials');
const materialCasesOnly=process.argv.includes('--material-cases-only');
const renderRepairs=process.argv.includes('--render-repairs');
assert.ok(!materialCasesOnly||materialRun,'--material-cases-only requires --materials');
assert.ok(!renderRepairs||materialRun&&materialCasesOnly,'--render-repairs requires --materials --material-cases-only');
if(remainingOnly) cases.splice(0,remainingStart);
if(materialRun) {
  if(materialCasesOnly) cases.length=0;
  const chess=read('data/chess.json');
  // Reproduce damaging skill cycles using real operators and the same legal battle map.
  for(const [character,expected] of renderRepairs?[]:[
    ['char_4247_oxi','oxi_skill_03_hit_01'],
    ['char_4133_logos','logos_skill3_hit_01'],
    ['char_4116_blkkgt','blkkgt_skill_03_start_01'],
    ['char_1032_excu2','excu2_skill_02_hit_01'],
    ['char_1047_halo2','halo2_skill_03_hit_01'],
    ['char_1042_phatm2','phatm2_skill_03_hit_01'],
  ]) {
    const card=Object.values(chess).find(row=>row.charId===character&&row.isGolden&&!row.isHidden&&!row.isDiy);
    assert.ok(card,character);
    const pos=[[9,7],[10,5],[10,4],[9,5],[12,4]].find(([r,c])=>canPlace(deployMap,positionClass(card),r,c));
    assert.ok(pos,character);
    const name='material-'+character;
    const h=setup(name,[{uid:1,chessId:card.chessId,row:pos[0],col:pos[1],dir:'RIGHT'}]);
    h.step();
    const op=h.unit(1);
    const foe=fromGate(h);
    h.runUntil(()=>foe.x<=pos[1]+2,12);
    assert.ok(foe.alive,character);
    const initial=screen(h);
    const start=h.events.length;
    op.skill.gainSp(999);
    if(op.def.skill?.skillType==='MANUAL') op.skill.activate('manual',{free:true});
    assert.ok(h.runUntil(()=>h.hooksOf('skillStart').some(e=>e.unit===op)||op.skill.active,15),name+' skill did not start');
    h.run(6);
    const events=h.events.slice(start).filter(e=>['skill','atk','dmg','fx','cast','heal'].includes(e[0]));
    assert.ok(taggedDamage(h,op).length,name+' has no actual damage');
    save(h,name,initial,events,[expected]);
  }
  // The two flag prefabs exercise the dedicated SimSpine material family.
  for(const skillIndex of [1,2]) {
    const name='material-sleach-s'+(skillIndex+1);
    const h=setup(name,[
      {uid:1,diy:{slot:6,charId:'char_479_sleach',skillIndex},row:9,col:7,dir:'RIGHT'},
      {uid:2,chessId:'chess_char_1_02_a',row:9,col:8},
    ]);
    h.step();
    const op=h.unit(1),ally=h.unit(2),foe=fromGate(h);
    h.runUntil(()=>foe.blockedBy===ally,10);
    h.b.dealDamage(null,ally,{amount:ally.hp*0.6,type:'true'});
    const initial=screen(h);
    const start=h.events.length;
    op.skill.gainSp(999);
    if(op.def.skill?.skillType==='MANUAL') op.skill.activate('manual',{free:true});
    assert.ok(h.runUntil(()=>h.events.slice(start).some(e=>e[0]==='fx'&&e[1]==='zone'&&e[4]?.id===op.id),12),name);
    h.run(1);
    const events=h.events.slice(start).filter(e=>['skill','atk','dmg','fx','cast','heal'].includes(e[0]));
    save(h,name,initial,events,['sleach_skill_0'+(skillIndex+1)+'_flag_01']);
  }
  if(renderRepairs) {
    for(const chessId of ['chess_char_2_11_a','chess_char_2_11_b']) {
      const name='material-kazema-'+chessId.at(-1);
      const h=setup(name,[{uid:1,chessId,row:9,col:7,skillIndex:0}]);
      h.step();
      const op=h.unit(1),foe=fromGate(h);
      const initial=screen(h), start=h.events.length;
      h.b.dealDamage(foe,op,{amount:op.hp*3,type:'true'});
      assert.ok(op.alive&&op.form==='doll',name);
      h.step();
      const substitute=h.events.slice(start).find(e=>e[0]==='fx'&&e[1]==='substitute');
      assert.ok(substitute,name);
      h.runUntil(()=>op.form===null,26);
      assert.ok(op.alive&&op.form===null,name+' did not return to normal form');
      assert.ok(h.events.slice(start).some(e=>e[0]==='fx'&&e[1]==='swap'),name);
      save(h,name,initial,[substitute],['kazema_birth_01_start']);
      sourceAudit.push({unit:'char_4016_kazema',case:name,form:chessId,substitute,returned:true});
    }
    for(const elite of [false,true]) {
      const card=chess[elite?'chess_char_4_13_b':'chess_char_4_13_a'];
      const pos=[[10,4],[10,5],[9,5],[12,4]].find(([r,c])=>canPlace(deployMap,positionClass(card),r,c));
      const name='material-gnosis-'+(elite?'b':'a');
      const h=setup(name,[{uid:1,chessId:card.chessId,row:pos[0],col:pos[1],skillIndex:1,dir:'RIGHT'}]);
      h.step();
      const op=h.unit(1);
      h.run(11);
      assert.ok(h.b.resistOf(op)>0,name+' talent resist did not take effect');
      const foe=h.spawn(dummyKey,{pos:[9,7]});
      const initial=screen(h), start=h.events.length;
      op.skill.gainSp(999);
      if(op.def.skill?.skillType==='MANUAL') op.skill.activate('manual',{free:true});
      assert.ok(h.runUntil(()=>h.events.slice(start).some(e=>e[0]==='fx'&&e[1]==='frostNova'&&e[4]?.id===op.id),15),name);
      const events=h.events.slice(start).filter(e=>['skill','atk','dmg','fx','cast','heal'].includes(e[0]));
      assert.ok(taggedDamage(h,op).some(e=>e.target===foe),name+' did not hit enemy');
      save(h,name,initial,events,['gnosis_skill_02_range_01','gnosis_skill_02_range_02']);
      sourceAudit.push({unit:card.charId,case:name,resist:h.b.resistOf(op),frost:events.find(e=>e[0]==='fx'&&e[1]==='frostNova')});
    }
  }
}
const repairedMaterials=[];
for(const [key,entry] of Object.entries(index.prefabs)){
  if(!/(^|_)(phatm2|mcnist|kalts2|svash2|duholy|acdums)(_|$)/.test(key)) continue;
  const prefab=read('public/assets/local/fx/'+entry.file);
  const missing=prefab.materials.filter(m=>!m.shader).map(m=>m.name);
  assert.deepEqual(missing,[],key+' unresolved shader');
  repairedMaterials.push({key,count:prefab.materials.length});
}
const folder = new URL('../reports/v59-rc3-human-playtest/',import.meta.url);
fs.mkdirSync(folder,{recursive:true});
let materialPrograms=null,simSpineProbe=null;
if (process.argv.includes('--browser')) {
  process.env.CHROME_PATH ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const {startRealServer,CHROME}=await load('test/e2e/client.mjs');
  const puppeteer=createRequire(new URL('package.json',engine))('puppeteer-core');
  const server=await startRealServer();
  let browser;
  try {
    browser=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage();
    await page.setViewport({width:1200,height:820});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{
      if (/\[fx\] (program failed|render failed|renderer unavailable|texture failed)/.test(message.text())) errors.push(message.text());
    });
    page.on('response',response=>{if (response.url().includes('/local/fx/') && response.status()>=400) errors.push(response.url());});
    await page.goto(server.base+'/dev/render-demo.html?scene=prep&stage='+stageId+'&board=3d&panel=0');
    await page.waitForFunction(()=>globalThis.__demo?.ready,{timeout:30000});
    for (const sample of cases) {
      await page.evaluate(async s=>{
        const v=globalThis.__demo.view;
        await v.setBoardMode('3d');
        v.enterBattle(s.field); v.setCamera('battle',{rect:s.field.rect,side:'L',instant:true});
        v.pushSnapshot(s.snapshot); v.debug.interp.snapToNewest();
        const w=v.debug.wiring; await w.ready(); await w.ofx.lib.preload(s.expect);
      },sample);
      await page.waitForFunction(s=>s.field.units.every(u=>globalThis.__demo.view.debug.views.has(u.id)),{timeout:15000},sample);
      const drawn=await page.evaluate(async s=>{
        const v=globalThis.__demo.view;
        const w=v.debug.wiring;
        const fx=v.debug.fx;
        const handles=[], spawn=w.ofx.spawn;
        const preexisting=w.ofx.effects.filter(f=>!f.done&&f.handle?.key).map(f=>f.handle.key);
        const cues=[], simFx=fx.simFx;
        const flagDraws={};
        const {FxGL}=await import('/js/render/vfx/gl.js');
        const draw=FxGL.prototype.draw;
        FxGL.prototype.draw=function(items,frame) {
          for(const item of items) if(item.mat.family==='simSpine'&&item.count>0) {
            const key=item.mat.name+'|'+item.kind;
            flagDraws[key]=(flagDraws[key]??0)+1;
          }
          return draw.call(this,items,frame);
        };
        w.ofx.spawn=function(key,...args){const h=spawn.call(this,key,...args);if(h)handles.push(h);return h;};
        fx.simFx=function(kind,x,y,extra){cues.push({kind,type:extra?.kind});return simFx.call(this,kind,x,y,extra);};
        try {
          const queued=v.pushEvents(s.events);
          const until=performance.now()+(s.name.startsWith('material-')?7000:2400);
          do {
            await new Promise(requestAnimationFrame);
            // A paused snapshot does not advance projectile flight. Use the real renderer's
            // battle-time update so an attack's original arrival effect can be observed.
            if(s.name.startsWith('material-')) {
              w.ofx.update(1/30);
              w.tick();
            }
          }
          while(performance.now()<until && (!s.expect.every(key=>preexisting.includes(key)||handles.some(h=>h.key===key&&h.effect)) ||
            (s.name.startsWith('material-sleach')&&(!flagDraws['qizi_02|mesh']||!flagDraws['qizi|strip']))));
          const effects=[...new Set([...preexisting,...handles.filter(h=>h.effect||h.done).map(h=>h.key)])];
          // A paused snapshot has no further battle time. Advance the already-dispatched FX for a visible capture.
          for(let i=0;i<6;i++) w.ofx.update(1/30);
          await new Promise(requestAnimationFrame);
          return {queued,effects,cues,particles:w.ofx.particles,flagDraws,
            zones:fx.zones.map(({x,y,r})=>({x,y,r}))};
        } finally {w.ofx.spawn=spawn;fx.simFx=simFx;FxGL.prototype.draw=draw;}
      },sample);
      assert.equal(drawn.queued,sample.events.length,sample.name);
      for(const key of sample.expect) assert.ok(drawn.effects.includes(key),JSON.stringify({case:sample.name,key,drawn}));
      if(renderRepairs&&sample.name.startsWith('material-sleach')) {
        assert.ok(drawn.flagDraws['qizi_02|mesh']&&drawn.flagDraws['qizi|strip'],JSON.stringify(drawn));
      }
      const pollution=sample.events.find(e=>e[0]==='fx' && e[4]?.kind==='pollution');
      if (pollution) {
        assert.ok(drawn.cues.some(c=>c.kind==='zone' && c.type==='pollution'), sample.name+' missing hazard radius');
        assert.ok(drawn.zones.some(z=>z.x===pollution[2]&&z.y===pollution[3]&&z.r===pollution[4].r),
          sample.name+' hazard draw differs from the native zone');
      }
      const screenshot=(renderRepairs?'render-repairs-':materialRun?'all-materials-fx-':'summon-enemy-fx-')+sample.name+'.png';
      await page.screenshot({path:fileURLToPath(new URL(screenshot,folder))});
      browserResults.push({case:sample.name,...drawn,screenshot});
    }
    if(materialRun) {
      const {compileMaterial}=await load('public/js/render/vfx/materials.js');
      const variants=new Map(), fallbackShaders=new Map();
      let materials=0;
      for(const entry of Object.values(index.prefabs)) {
        for(const material of read('public/assets/local/fx/'+entry.file).materials) {
          materials++;
          const compiled=compileMaterial(material);
          if(compiled.fallback) fallbackShaders.set(compiled.shader,(fallbackShaders.get(compiled.shader)??0)+1);
          for(const lite of [false,true]) {
            const mat=compileMaterial(material,{lite});
            if(!variants.has(mat.key)) variants.set(mat.key,mat);
          }
        }
      }
      const programs=await page.evaluate(variants=>{
        const renderer=globalThis.__demo.view.debug.ofx.glr;
        if(!renderer) throw new Error('No actual WebGL FX renderer');
        return variants.flatMap(mat=>['quad','mesh','strip'].map(kind=>({
          key:mat.key,kind,linked:!!renderer.program(kind,mat)
        })));
      },[...variants.values()]);
      assert.deepEqual(programs.filter(program=>!program.linked),[]);
      materialPrograms={materials,variants:variants.size,programs,fallbackShaders:Object.fromEntries(fallbackShaders)};
      if(renderRepairs) {
        assert.equal(fallbackShaders.size,0);
        // Run the actual GLSL with controlled texels and depth, independently of an effect's animation.
        simSpineProbe=await page.evaluate(async()=>{
          const {vertexSource,fragmentSource}=await import('/js/render/vfx/glsl.js');
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=1;
          const gl=canvas.getContext('webgl2',{depth:true,preserveDrawingBuffer:true});
          if(!gl) throw Error('WebGL2 unavailable for material probe');
          const program=gl.createProgram();
          for(const [kind,code] of [[gl.VERTEX_SHADER,vertexSource('strip','simSpine')],[gl.FRAGMENT_SHADER,fragmentSource('simSpine')]]) {
            const shader=gl.createShader(kind);
            gl.shaderSource(shader,code); gl.compileShader(shader);
            if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
            gl.attachShader(program,shader);
          }
          gl.linkProgram(program);
          if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
          gl.useProgram(program);
          const uniform=name=>gl.getUniformLocation(program,name);
          gl.uniformMatrix4fv(uniform('u_vp'),false,new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]));
          gl.uniform4f(uniform('u_MainTex_ST'),1,1,0,0);
          gl.uniform4f(uniform('u_Color'),1,.5,.25,1);
          gl.uniform1f(uniform('u_Cutoff'),.39);
          gl.uniform1f(uniform('u_BaselineZ'),0);
          gl.uniform1i(uniform('u_MainTex'),0);
          const tex=gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D,tex);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
          const vao=gl.createVertexArray(), buffer=gl.createBuffer();
          gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
          gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
          gl.vertexAttrib2f(10,.5,.5); gl.vertexAttrib4f(11,1,1,1,1);
          gl.clearColor(0,0,0,0); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
          const draw=(alpha,z,depth)=>{
            gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,z,3,-1,z,-1,3,z]),gl.STATIC_DRAW);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([64,128,192,alpha]));
            gl.clearDepth(depth); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
            gl.drawArrays(gl.TRIANGLES,0,3);
            const px=new Uint8Array(4);
            gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
            return [...px];
          };
          return {belowCutoff:draw(64,0,1),aboveCutoff:draw(128,0,1),
            correctedDepthVisible:draw(128,-.1,.35),occluded:draw(128,-.1,.25)};
        });
        assert.deepEqual(simSpineProbe.belowCutoff,[0,0,0,0]);
        assert.deepEqual(simSpineProbe.aboveCutoff,[64,64,48,128]);
        assert.deepEqual(simSpineProbe.correctedDepthVisible,simSpineProbe.aboveCutoff);
        assert.deepEqual(simSpineProbe.occluded,[0,0,0,0]);
      }
    }
    assert.deepEqual(errors,[]);
  } finally { await browser?.close(); await server.stop(); }
}
const report={groups:fxReport.groups,enemyBindings,terrainEvidence,sourceAudit,repairedMaterials,materialPrograms,simSpineProbe,
  unresolved:fxReport.unplanned.filter(row=>['enemy-skill','token-skill','no-unit'].includes(row.reason)),
  cases:cases.map(({name,events,expect})=>({name,events,expect})),browser:browserResults};
fs.writeFileSync(new URL(renderRepairs?'render-repairs-browser.json':materialCasesOnly?'all-materials-operator-browser.json':materialRun?'all-materials-battle-browser.json':remainingOnly?'remaining-summon-enemy-fx.json':'summon-enemy-fx.json',folder),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({summons:fxReport.groups.tokens.resolved,enemyBindings:enemyBindings.length,
  nativeCases:cases.length,browserCases:browserResults.length}));
