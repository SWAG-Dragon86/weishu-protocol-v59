import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.SP_WEISHU_V54 = '1';
process.env.SP_WEISHU_V57 = '1';
process.env.SP_WEISHU_V58 = '1';
const engine = new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/', import.meta.url);
const load = relative => import(new URL(relative, engine));
const { DATA, makeMatch, checkInvariants } = await load('test/match/harness.js');
const { makeBattle, enemyRec, chessRec } = await load('test/helpers/battleHarness.js');
const { install:installItems }=await load('server/sim/content/items/battle.js');

const lance = 'chess_item_6_01_e_a';
const helm = 'chess_item_5_09_e_a';
const shield = 'chess_item_1_02_e_a';
const other = 'chess_item_2_01_e_a';
const degen = Object.values(DATA.chess).find(card => card.weishuRC1Id === 'op_122' && !card.isGolden).chessId;

function match(t) {
  const h = makeMatch({ mode:'solo', seed:6 }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1);
  return h.m;
}

test('equipment uses its own rack and the Pegasus pair consumes a single slot', t => {
  const m = match(t);
  const [p] = m.order;
  const op = p.acquireChess(degen, { silent:true });
  const newItem = id => p.acquireItem(id, { silent:true });
  const equip = (item, replaceUid) => m.handle(p.playerId, {
    t:'g.equip', itemUid:item.uid, targetUid:op.uid, ...(replaceUid && {replaceUid}),
  });
  assert.equal(p.equipHand, true);
  const [head, guard, next] = [helm,shield,other].map(newItem);
  assert.ok(p.hand.includes(op));
  for (const item of [head,guard,next]) {
    assert.ok(p.temp.includes(item));
    assert.ok(!p.hand.includes(item));
  }
  assert.deepEqual(equip(head), {ok:true});
  assert.deepEqual(equip(guard), {ok:true});
  const glory=newItem(lance);
  assert.equal(DATA.items[glory.id].name,'天马之耀');
  assert.equal(p.find(head.uid),null);
  assert.deepEqual(equip(glory), {ok:true});
  assert.deepEqual(op.items.map(item=>item.id), [shield,glory.id]);
  checkInvariants(m);
  assert.deepEqual(equip(next,glory.uid), {ok:true});
  assert.deepEqual(op.items.map(item=>item.id), [shield,other]);
  checkInvariants(m);
});

test('Pegasus Glory restores health and adds one ATK-based true damage instance', () => {
  const id=DATA.items[lance].fuseResult;
  const fixture=chessRec({id:'pegasus-carrier',skill:null,stats:{atk:500,maxHp:2000}});
  const h = makeBattle({content:'lite',extraContent:[installItems],defs:{chess:{[fixture.chessId]:fixture}},
    units:[{chessId:fixture.chessId,row:10,col:3,items:[id]}]});
  h.step();
  const unit = h.unit(1);
  assert.equal(unit.s.atk,750);
  assert.equal(unit.s.maxHp,3200);
  const target = enemyRec({key:'pegasus-target',hp:100000,atk:0,speed:0});
  const enemy = h.spawn(target.key, {def:target,pos:[10,9]});
  const before = enemy.hp;
  h.b.dealDamage({source:unit,target:enemy,amount:100,type:'true'});
  assert.ok(Math.abs(before-enemy.hp-100-unit.s.atk*0.3)<1e-7);
  const after=enemy.hp;
  h.b.dealDamage({source:unit,target:enemy,amount:100,type:'true',attackType:'ADDITION'});
  assert.equal(after-enemy.hp,100);
  unit.hp = unit.s.maxHp/2;
  const baseHp = unit.hp;
  h.run(1);
  assert.ok(Math.abs(unit.hp-baseHp-unit.s.maxHp*0.08)<1e-7);
  assert.equal(h.b.errorCount,0);
});

test('Doc activation and its regeneration, element recovery and shelter use the native battle', () => {
  const catalog = DATA.bonds.docShip.visibleMembers;
  assert.deepEqual(new Set(catalog.map(id=>DATA.chess[id].name)),
    new Set(['哈洛德','瑰盐','乌啾','风絮','莎草','流明','纯烬艾雅法拉','浊心斯卡蒂','遥','褐果','赫默','调香师']));
  const members = ['哈洛德','瑰盐','乌啾'].map(name=>catalog.find(id=>DATA.chess[id].name===name));
  function fight(count) {
    const h = makeBattle({
      units:members.slice(0,count).map((chessId,i)=>({chessId,row:10,col:3+i})),
      bonds:{docShip:{active:true,count,tier:count-1,layers:100}},
    });
    h.step();
    const target = h.unit(1);
    target.hp = 100;
    h.b.dealElementDamage({source:null,target,amount:200,element:'burn'});
    assert.equal(target.elem.burn,200);
    h.run(1.02);
    assert.ok(target.hp>100, 'HP regen ticks');
    assert.ok(target.elem.burn<200, 'element gauge recovers');
    return {h,target};
  }
  const low = fight(2), high = fight(3);
  assert.equal(low.target.findBuff('protect'),null);
  assert.ok(high.target.findBuff('protect'));
  const hp = high.target.hp;
  for (const [type, amount] of [['phys',1000+high.target.s.def],['arts',1000/(1-high.target.s.res/100)],['true',1000]]) {
    high.target.hp = high.target.s.maxHp;
    high.h.b.dealDamage({source:null,target:high.target,amount,type});
    assert.ok(Math.abs(high.target.s.maxHp-high.target.hp-(type==='true'?1000:770))<1e-7,type);
  }
  high.target.hp=hp;
  assert.equal(high.h.b.errorCount,0);
});

test('Degenbrecher uses the larger active Kjerag or Kazimierz total and ignores unrelated bonds', () => {
  const hit = bonds => {
    const h = makeBattle({units:[{chessId:degen,row:10,col:3}],bonds,captureNoisy:true});
    h.step();
    const enemy = h.spawn('enemy_9017_achunt',{pos:[10,8]});
    const before=enemy.hp;
    h.b.dealDamage({source:h.unit(1),target:enemy,amount:1000,type:'true',isAttack:true});
    return { removed:before-enemy.hp, multiplier:h.hooksOf('hit').at(-1).dmg.mul ?? 1 };
  };
  const bond = (layers,active=true) => ({active,count:active?3:0,tier:1,layers});
  const inactive = {kazimierzShip:bond(1000,false),kjeragShip:bond(900,false),swiftShip:bond(1600)};
  const kaz = {kazimierzShip:bond(300),kjeragShip:bond(100)};
  const kjerag = {kazimierzShip:bond(100),kjeragShip:bond(300)};
  const baseline = hit(inactive);
  assert.deepEqual(baseline,{removed:1000,multiplier:1});
  assert.equal(hit(kaz).multiplier,1.15);
  assert.equal(hit(kjerag).multiplier,1.15);
});

test('Degenbrecher S3 applies a single cold effect on its real finisher', () => {
  const h = makeBattle({units:[{chessId:degen,row:10,col:3,dir:'RIGHT',skillIndex:2}],captureNoisy:true});
  h.step();
  const unit = h.unit(1);
  const enemy = h.spawn('enemy_9017_achunt',{pos:[10,4]});
  const hits=[];
  h.b.on('hit', ({source,target,dmg}) => {
    if(source===unit && target===enemy && dmg.isSkill) hits.push({finale:!!unit.mem.dgbFinale,cold:!!target.s.flags.cold});
  },{priority:-1000});
  unit.skill.sp = unit.skill.spCost;
  unit.skill.activate('test',{free:true});
  assert.ok(h.runUntil(()=>hits.some(hit=>hit.finale),4));
  assert.ok(hits.length>1);
  assert.deepEqual(hits.filter(hit=>hit.cold),[{finale:true,cold:true}]);
  assert.equal(h.b.errorCount,0);
});

test('a normal death without Indomitable stays dead', () => {
  const h = makeBattle({units:[{chessId:degen,row:10,col:3}],bonds:{indomShip:{active:false,count:1,tier:0,layers:200}}});
  h.step();
  const unit = h.unit(1);
  h.b.dealDamage({source:null,target:unit,amount:1e9,type:'true'});
  h.run(2);
  assert.equal(unit.alive,false);
  assert.equal(unit.removeReason,'killed');
});

test('M3 armor can still revive its wearer without Indomitable', () => {
  const h=makeBattle({units:[{chessId:degen,row:10,col:3,items:['chess_item_4_12_e_a']}]});
  h.step();
  const unit=h.unit(1);
  h.b.dealDamage({source:null,target:unit,amount:1e9,type:'true'});
  assert.equal(unit.alive,true);
  h.b.dealDamage({source:null,target:unit,amount:1e9,type:'true'});
  assert.equal(unit.alive,false);
});

test('Raid relocates a living unit without triggering Indomitable', () => {
  const chessId=DATA.bonds.raidShip.visibleMembers.find(id=>DATA.chess[id].position==='MELEE');
  assert.ok(chessId);
  const h=makeBattle({units:[{chessId,row:12,col:3}],bonds:{raidShip:{active:true,count:2,tier:1,layers:51}}});
  h.step();
  const unit=h.unit(1);
  const def=enemyRec({key:'raid-test-target',hp:100000,atk:0,speed:0});
  h.spawn(def.key,{def,pos:[9,8]});
  h.run(11);
  const withdrawal=h.events.findIndex(event=>event[0]==='die' && event[1]===unit.id && event[2]==='raid');
  assert.ok(withdrawal>=0);
  assert.ok(h.events.slice(withdrawal+1).some(event=>event[0]==='deploy' && event[1]===unit.id));
  assert.equal(unit.alive,true);
  assert.notDeepEqual([unit.tileR,unit.tileC],[12,3]);
});

test('Gun leader can be blocked while walking', () => {
  for (const enemyKey of ['enemy_9017_achunt','enemy_9017_achunt_2']) {
    const h = makeBattle({units:[{chessId:degen,row:10,col:5}]});
    h.step();
    const boss = h.spawn(enemyKey,{pos:[10,5]});
    h.run(0.35);
    assert.ok(!boss.s.flags.unblockable);
    assert.equal(boss.blockedBy,h.unit(1));
    assert.equal(h.b.errorCount,0);
  }
});

test('endless keeps its real round and rotates the encounter before R21 and R28 bosses', t => {
  const m = match(t);
  m.round=14;
  m.phase='FINAL_ASSAULT';
  m.finish({victory:true});
  assert.equal(m.round,15);
  assert.equal(m.publicView().weishuEndlessActive,true);
  assert.equal(m.gd.bossRound,21);
  const waves = [];
  for (let round=15;round<21;round++) {
    if (round!==15) m.startRound(round);
    assert.ok(m.wave?.spawns.length, 'R'+round);
    waves.push(JSON.stringify(m.wave.spawns));
  }
  assert.ok(new Set(waves).size>1);
  for (const round of [21,28]) {
    m.startRound(round);
    const wave=m.bossWaves?.[0]?.wave;
    const boss=m.gd.boss(m.bossId);
    assert.ok(wave?.spawns.some(spawn=>spawn.enemyKey===boss.enemyKey));
    m.phase='FINAL_ASSAULT';
    m.finish({victory:true});
    assert.equal(m.publicView().round,round+1);
    assert.ok(m.wave?.spawns.length);
    assert.equal(m.gd.bossRound,round+7);
    assert.equal(m.publicView().weishuNextBossRound,round+7);
  }
  assert.equal(m.errorCount,0);
});

test('the four survivors receive one Personnel Department Document on entering endless', t => {
  const h=makeMatch({mode:'coop',humans:4,seed:6}).start();
  t.after(()=>h.m.dispose());
  h.toPrep(1);
  const m=h.m;
  const id=DATA.config.weishuHumanPlaytest.endlessEntryItem;
  const [player]=m.order;
  const carrier=player.acquireChess(degen,{silent:true});
  m.round=14;
  m.phase='FINAL_ASSAULT';
  m.finish({victory:true});
  assert.equal(m.round,15);
  for (const ps of m.order) assert.equal(ps.temp.filter(piece=>piece?.id===id).length,1);
  assert.equal(player.deployCap,8);
  const document=player.temp.find(piece=>piece?.id===id);
  h.toPrep(15);
  assert.deepEqual(m.handle(player.playerId,{t:'g.equip',itemUid:document.uid,targetUid:carrier.uid}),{ok:true});
  assert.equal(player.deployCap,9);
  assert.equal(player.find(document.uid),null);
  m.startRound(21);
  m.phase='FINAL_ASSAULT';
  m.finish({victory:true});
  assert.equal(player.deployCap,9);
  assert.equal(player.temp.filter(piece=>piece?.id===id).length,0);
  for (const ps of m.order.slice(1)) assert.equal(ps.temp.filter(piece=>piece?.id===id).length,1);
  checkInvariants(m);
});

test('the hidden-core result gives the same first endless reward', t => {
  const m=match(t);
  const hidden=m.gd.hiddenRound;
  assert.equal(hidden,15);
  m.round=hidden;
  m.phase='HIDDEN_CORE';
  m.finish({victory:true,hiddenCleared:true});
  assert.equal(m.round,16);
  assert.equal(m.gd.bossRound,22);
  const id=DATA.config.weishuHumanPlaytest.endlessEntryItem;
  assert.equal(m.order[0].temp.filter(piece=>piece?.id===id).length,1);
});
