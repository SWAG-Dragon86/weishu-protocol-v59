import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { THORN2_Y as Y } from '../rc3/thorn2-y.mjs';

const engine = path.resolve(import.meta.dirname,'../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const load = file => import(pathToFileURL(path.join(engine,file)));
const { makeBattle, enemyRec, flatStage } = await load('test/helpers/battleHarness.js');
const { getData } = await load('server/data.js');
const { loadoutOptions } = await load('shared/protocol.js');
const { seaBoundary, inSea } = await load('server/sim/content/kits/ops/thorn2-y-battle.js');
const X = 'uniequip_002_thorn2';
const elite = 'chess_char_5_15_b';
const base = 'chess_char_5_15_a';

function battle({ moduleId = Y, skillIndex = 2, allies = [[12,3]], stage, bonds, dir = 'RIGHT' } = {}) {
  const h = makeBattle({ timeLimit:40, autoFinish:false, stage, bonds, hooks:['damaged'], captureNoisy:true,
    units:[
      { uid:1,chessId:elite,row:10,col:3,dir,skillIndex,moduleId },
      ...allies.map(([row,col],i) => ({ uid:i+2,chessId:'chess_char_1_02_a',row,col,dir:'UP' })),
    ],
  });
  h.step();
  const thorn = h.unit(1);
  function enemy(row,col,motion='WALK',atk=100,def=100,res=30) {
    const defn = enemyRec({ key:'test_sea_enemy',hp:1e8,speed:0,motion,atk,def,res });
    return h.b.spawnEnemy(defn.key,{ def:defn,pos:[row,col] });
  }
  function cast() {
    thorn.skill.gainSp(999,'test');
    assert.ok(thorn.skill.activate('manual'));
  }
  const fx = kind => h.eventsOf('fx').filter(([,name]) => name === kind);
  const hits = (target,tag='mySea') => h.hooksOf('damaged').filter(c =>
    c.target===target && c.dmg?.tags?.includes(tag));
  return { ...h,thorn,enemy,cast,fx,hits };
}

test('RC3 keeps X as default and exposes Y to the existing loadout validator', () => {
  const records = getData().chess;
  const choices = loadoutOptions(records[base],records[elite]);
  assert.equal(choices.defaultModule,X);
  assert.ok(choices.modules.includes(Y));
  const h = battle();
  assert.equal(h.thorn.def.raw?.module?.id ?? h.thorn.def.module?.id,Y);
  assert.equal(h.thorn.base.atk,records[elite].statsBase.atk+55);
  assert.equal(h.thorn.base.def,records[elite].statsBase.def+13);
  const x = battle({moduleId:X});
  assert.equal(x.thorn.base.atk,records[elite].stats.atk);
  assert.ok(!x.thorn.mem.thorn2Y);
});

test('Y throws to the farthest forward S3 tile. Its 3×3 and a six-tile road each double ASPD once', t => {
  const tiles = flatStage({ rows:{
    9:'###rrrrrrrrrrrrrrr###',
    10:'##hrrrrhh############',
    11:'####h#hhh############',
    12:'##hhhhhhh############',
  } });
  const h = battle({ stage:tiles,allies:[[11,8],[11,4],[9,6]] });
  const area = h.enemy(11,7), out = h.enemy(11,4), road = h.enemy(9,7);
  h.run(0.2);
  assert.equal(h.thorn.mem.thorn2Y.boundary.landed,false);
  h.run(0.55);
  const node = h.thorn.mem.thorn2Y.boundary;
  assert.deepEqual([node.x,node.y,node.landed],[7,10,true]);
  assert.deepEqual(h.fx('thorn2BoundaryThrow').map(e=>e.slice(2,4)),[[7,10]]);
  const effect = u => u.findBuff('thorn2:vision')?.mods.aspd;
  assert.deepEqual([h.unit(2),h.unit(3),h.unit(4),area,out,road].map(effect),[16,8,16,-16,-8,-16]);
  h.b.retreat(h.thorn,{ permanent:true });
  assert.equal(h.thorn.mem.thorn2Y.boundary,null);
  assert.ok([h.unit(2),h.unit(3),h.unit(4),area,out,road].every(u=>effect(u)===undefined));
  t.diagnostic('Y2: +8/-8 outside, +16/-16 in the 3×3 or on a long road.');
});

test('The native S3 Y triangle hits the boundary-only area and flies, applies one debuff and survives withdrawal', t => {
  const h=battle();
  const ground=h.enemy(11,5), air=h.enemy(11,5,'FLY'), outside=h.enemy(12,7);
  h.run(0.9);
  const expectedAtk = h.thorn.s.atk*1.15;
  h.cast();
  h.run(1.15);
  assert.equal(h.hits(ground).length,1);
  assert.equal(h.hits(air).length,1);
  assert.equal(h.hits(outside).length,0);
  assert.equal(h.thorn.mem.thorn2Y.seas[0].attack,expectedAtk);
  const shape = h.fx('thorn2SeaArea').at(-1)[4].vertices;
  assert.deepEqual(shape,[[3,10],[7,10],[3,12]]);
  const debuff = ground.findBuff('thorn2:sea');
  assert.ok(debuff?.mods.atkPct < 0 && debuff.mods.defPct < 0 && debuff.mods.resMul < 1);
  const oldDamage = h.hits(ground)[0].amount;
  const boundary = h.thorn.mem.thorn2Y.seas[0].boundary;
  h.b.retreat(h.thorn,{ permanent:true });
  assert.equal(ground.findBuff('thorn2:vision'),null);
  h.run(4);
  assert.ok(h.hits(ground).at(-1).amount > oldDamage);
  assert.ok(h.fx('thorn2AlchemyNode').some(e=>e[4].effect==='thorn2_token_03_buff' && e[4].key.endsWith('boundary-'+boundary.id)));
  t.diagnostic(JSON.stringify({ vertices:shape,first:oldDamage,afterWithdrawal:h.hits(ground).at(-1).amount }));
  h.run(24);
  assert.equal(h.thorn.mem.thorn2Y.seas.length,0);
  assert.equal(ground.findBuff('thorn2:sea'),null);
  assert.ok(h.fx('thorn2AlchemyNode').length > 0);
  const end = h.fx('thorn2AlchemyNode').length;
  h.run(2);
  assert.equal(h.fx('thorn2AlchemyNode').length,end);
  assert.equal(h.b.errorCount,0);
});

test('Crossing independent S3 casts each deal damage while their debuff uses the strongest', () => {
  const h=battle();
  const enemy=h.enemy(11,5);
  h.run(0.9);
  h.cast();
  h.run(2);
  h.cast();
  h.run(2);
  assert.equal(h.thorn.mem.thorn2Y.seas.length,2);
  assert.ok(h.hits(enemy).some((c,i,all) => i > 0 && c.t === all[i-1].t),'overlapping casts each hit');
  assert.equal(enemy.buffs.filter(b=>b.key==='thorn2:sea').length,1);
  assert.ok(enemy.findBuff('thorn2:sea').mods.defPct < h.thorn.def.skill.bb.def);
});

test('Y S2 caches 115% of the attack at throw time while X keeps its SP recovery', () => {
  const h=battle({skillIndex:1,allies:[]});
  const x=battle({moduleId:X,skillIndex:1,allies:[]});
  for (const trial of [h,x]) {
    trial.enemy(10,5);
    trial.run(0.6);
    const atk=trial.thorn.s.atk;
    trial.cast();
    const zone=trial.thorn.mem.zones[0];
    assert.equal(zone.cachedAtk,trial===h?atk*1.15:undefined);
    trial.run(1.2);
    assert.equal(trial.thorn.findBuff('thorn2:module')?.mods.spRecoveryFlat,trial===x?0.1:undefined);
  }
});

test('S3 counts a naturally blocked enemy whose centre is outside the triangle', () => {
  const h=battle({allies:[[11,3]]});
  const enemy=h.enemy(11.6,3);
  h.run(0.8);
  assert.equal(enemy.blockedBy,h.unit(2));
  h.cast();
  h.run(1.1);
  const vertices=h.fx('thorn2SeaArea').at(-1)[4].vertices.map(([x,y])=>({x,y}));
  assert.equal(inSea(vertices,enemy),false);
  assert.equal(h.hits(enemy).length,1);
});


test('Y S3 still activates Iberia from the alchemy owner without giving the damage an attack source', () => {
  const h=battle({bonds:{iberiaShip:{active:true,count:3,tier:1,layers:20}}});
  const target=h.enemy(11,5);
  h.thorn.atkCd=60;
  h.run(0.8);
  h.cast();
  h.run(1.25);
  assert.equal(h.hits(target).length,1);
  assert.equal(h.hits(target)[0].source,null);
  assert.equal(h.hits(target)[0].credit,h.thorn);
  assert.equal(target.mem.iberia?.stacks,1);
});


test('S3 uses a point, a 0.65-wide segment or the expanded outer hull', () => {
  const p=(x,y)=>({x,y});
  const a=p(0,0), b=p(3,0), c=p(0,3);
  assert.deepEqual(seaBoundary([a,p(1,1),c,b]),[a,b,c]);
  assert.equal(inSea([a,b,c],p(-0.32,1)),true);
  assert.equal(inSea([a,b,c],p(-0.33,1)),false);
  assert.deepEqual(seaBoundary([b,p(1,0),a]),[a,b]);
  assert.equal(inSea([a,b],p(2,0.324)),true);
  assert.equal(inSea([a,b],p(2,0.326)),false);
  assert.equal(inSea([a],p(0,0)),true);
  assert.equal(inSea([a],p(0.01,0)),false);
});

