import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { getData, loadData, versionDataDir } from '../Stronghold-Protocol/server/data.js';
import { GameData } from '../Stronghold-Protocol/server/match/gamedata.js';
import { makeBattle, enemyRec } from '../Stronghold-Protocol/test/helpers/battleHarness.js';
import { enemyStealthed } from '../Stronghold-Protocol/server/sim/targeting.js';
import { setGameData } from '../Stronghold-Protocol/server/sim/content/support/index.js';

const data = getData();
const regulation = loadData(versionDataDir('act3autochess@V3_1'),{ expected:[] });
const regulationMatchData = new GameData(regulation,'mode_multi_abyss');
afterEach(() => setGameData(null));

function deploy(chessId, { allies = [], skillIndex = 0, timeLimit, defs, bundle = data } = {}) {
  setGameData(bundle);
  const source = defs ? { defs } : { data:bundle };
  const h = makeBattle({ ...source,autoFinish:false,timeLimit,players:[{ playerId:'p1',units:[
    { uid:1,chessId,row:10,col:6,dir:'RIGHT',skillIndex },...allies,
  ] }] });
  h.step();
  const actor = h.unit(1);
  assert.ok(actor?.deployed);
  function enemy(col, row = 10, stats = {}) {
    const def = enemyRec({ key:'talent_condition_target', hp:100000,def:0,atk:0,speed:0,...stats });
    return h.b.spawnEnemy(def.key,{ def,pos:[row,col] });
  }
  return { ...h,actor,enemy };
}

for (const form of ['a','b']) {
  test('Mostima slows opponents in range and leaves distant opponents untouched in form ' + form,() => {
    const id = 'chess_char_4_02_' + form;
    const { b,actor,enemy,run } = deploy(id);
    const near = enemy(7), far = enemy(1,12);
    run(0.7);
    const slow = near.findBuff('mostma:slow:' + actor.id);
    const talent = data.chess[id].talents.find(row=>row.name==='主观缓时').bb;
    assert.equal(slow?.mods.moveMul,1 + talent.move_speed);
    assert.equal(far.findBuff('mostma:slow:' + actor.id),null);
    assert.equal(b.errorCount,0);
  });

  test('Mountain applies one critical roll, the extra damage and the enemy attack debuff in form ' + form,() => {
    const id = 'chess_char_5_17_' + form;
    const { b,actor,enemy } = deploy(id);
    const talent = data.chess[id].talents.find(row=>row.name==='巨力重拳').bb;
    const target = enemy(7,10,{ atk:100 });
    const chance = b.rng.chance.bind(b.rng);
    let proc = false, rolls = 0;
    b.rng.chance = probability => {
      if (probability !== talent.prob) return chance(probability);
      rolls++;
      return proc;
    };
    const start = target.hp;
    assert.ok(b.forceAttack(actor,[target]));
    const standard = start - target.hp;
    const before = target.hp, attack = target.s.atk;
    proc = true;
    assert.ok(b.forceAttack(actor,[target]));
    assert.equal(rolls,2);
    assert.ok(standard > 0 && Math.abs(before - target.hp - standard * talent.atk_scale) < 1e-7);
    assert.ok(target.s.atk < attack);
    assert.equal(b.errorCount,0);
  });
}

test('elite Forcer applies DEF ignore only above the native weight gate',() => {
  const id = 'chess_char_3_07_b';
  const { b,actor,enemy } = deploy(id);
  const t = data.chess[id].talents.find(row=>row.name==='技巧射击').bb;
  const light = enemy(7,10,{ mass:t.value - 1,def:300 });
  const heavy = enemy(7,11,{ mass:t.value,def:300 });
  const hit = target => b.dealDamage({ source:actor,target,amount:1000,type:'phys',isAttack:true,canDodge:false });
  assert.equal(hit(light),700);
  assert.equal(hit(heavy),700 + t.def_penetrate_fixed);
  assert.equal(b.errorCount,0);
});

test('elite Suzuran applies fragile to sluggish opponents within native aura range',() => {
  const { b,actor,enemy,run } = deploy('chess_char_5_10_b',{ skillIndex:2 });
  const near = enemy(7), far = enemy(1,12);
  for (const target of [near,far]) b.applyStatus(target,'sluggish',{ source:actor,duration:4 });
  run(0.7);
  assert.ok(near.findBuff('fragile'));
  assert.equal(far.findBuff('fragile'),null);
  assert.equal(b.errorCount,0);
});

test('elite Carnelian boosts recovery only after storing a skill charge',() => {
  const id = 'chess_char_4_24_b';
  const { b,actor,run } = deploy(id,{ skillIndex:1 });
  const prior = actor.s.spRecovery;
  const t = data.chess[id].talents.find(row=>row.name==='蓄势待发').bb;
  assert.equal(actor.skill.charges,0);
  actor.skill.addCharge(1);
  run(0.7);
  assert.ok(Math.abs(actor.s.spRecovery - prior - t.sp_recovery_per_sec) < 1e-7);
  assert.equal(b.errorCount,0);
});

test('elite Dusk summons once on her first attack and gains a stack for a summon kill',() => {
  const id = 'chess_char_5_12_b';
  const { b,actor,enemy,step } = deploy(id);
  const target = enemy(7);
  const tokens = () => b.allyUnits.filter(unit => unit.ownerUnit === actor &&
    unit.defId === 'token_10015_dusk_drgn' && unit.alive);
  assert.equal(tokens().length,0);
  step();
  if (!tokens().length) assert.ok(b.forceAttack(actor,[target]));
  const [token] = tokens();
  assert.equal(tokens().length,1);
  assert.deepEqual([token.tileR,token.tileC],[10,7]);
  const expiry = token.mem.duskUntil;
  assert.ok(b.forceAttack(actor,[target]));
  assert.deepEqual(tokens(),[token]);
  assert.equal(token.mem.duskUntil,expiry);
  const atk = actor.s.atk;
  b.dealDamage({ source:token,target,amount:target.hp,type:'true',canDodge:false });
  assert.equal(actor.findBuff('dusk:realm')?.stacks,1);
  const rate = data.chess[id].talents.find(row => row.name === '化境').bb.atk;
  assert.ok(Math.abs(actor.s.atk - atk * (1 + rate)) < 1e-7);
  assert.equal(b.errorCount,0);
});

test('elite Blaze the Igniting Storm adds elemental damage and heals on a burn burst only',() => {
  const id = 'chess_char_5_03_b';
  const { b,actor,enemy } = deploy(id);
  const wrongElement = enemy(1,12);
  const burnTarget = enemy(1,11);
  const talent = data.chess[id].talents.find(row => row.name === '熔点引爆').bb;
  const hits = [];
  b.on('hpChanged',event => {
    if (event.dmg?.tags?.includes('blazeMelt')) hits.push(event);
  });
  actor.hp *= 0.5;
  const hp = actor.hp;
  b.dealElementDamage({ source:actor,target:wrongElement,element:'apoptosis',amount:1000 });
  b.dealElementDamage({ source:actor,target:burnTarget,element:'burn',amount:900 });
  assert.equal(hits.length,0);
  assert.equal(actor.hp,hp);
  const attack = actor.s.atk;
  b.dealElementDamage({ source:actor,target:burnTarget,element:'burn',amount:100 });
  assert.equal(hits.length,1);
  assert.equal(hits[0].target,burnTarget);
  assert.equal(hits[0].dmg.type,'elemental');
  assert.ok(Math.abs(hits[0].hpRemoved - attack * talent.ep_damage_scale) < 1e-7);
  assert.ok(Math.abs(actor.hp - hp - actor.s.maxHp * talent.hp_ratio) < 1e-7);
  assert.equal(b.errorCount,0);
});

test('elite Harold attenuates element gauge gain above half only for allies in range',() => {
  const id = 'chess_char_2_05_b';
  const { b,actor,unit,enemy } = deploy(id,{ allies:[
    { uid:2,chessId:'chess_char_1_19_a',row:10,col:7,dir:'RIGHT' },
    { uid:3,chessId:'chess_char_1_19_a',row:12,col:1,dir:'RIGHT' },
  ] });
  const near = unit(2), far = unit(3), source = enemy(2,12);
  const talent = data.chess[id].talents.find(row => row.name === '我即军营').bb;
  const hit = (target,amount) => b.dealElementDamage({ source,target,element:'burn',amount });
  assert.ok(actor.rangeKeys.includes(near.tileR * b.grid.cols + near.tileC));
  hit(near,500);
  hit(near,100);
  assert.equal(near.elem.burn,600);
  hit(far,600);
  hit(near,100);
  hit(far,100);
  assert.ok(Math.abs(near.elem.burn - (600 + 100 * (1 - talent.ep_damage_resistance))) < 1e-7);
  assert.equal(far.elem.burn,700);
  assert.equal(b.errorCount,0);
});

test('elite Rockrock gains timed ATK stacks up to the talent cap',() => {
  const id = 'chess_char_2_10_b';
  const t = data.chess[id].talents.find(row => row.name === '立于磐石').bb;
  const { b,actor,run } = deploy(id,{ timeLimit:t.interval * (t.max_stack_cnt + 3) });
  const atk = actor.s.atk;
  assert.equal(actor.findBuff('rockr:rock'),null);
  run(t.interval + 0.3);
  assert.equal(actor.findBuff('rockr:rock')?.stacks,1);
  assert.ok(Math.abs(actor.s.atk - atk * (1 + t.atk)) < 1e-7);
  run(t.interval * (t.max_stack_cnt + 1));
  assert.equal(actor.findBuff('rockr:rock')?.stacks,t.max_stack_cnt);
  assert.ok(Math.abs(actor.s.atk - atk * (1 + t.atk * t.max_stack_cnt)) < 1e-7);
  assert.equal(b.errorCount,0);
});

test('elite Archetto grants sniper attack-SP and turns her broken shield into SP',() => {
  const id = 'chess_char_3_21_b';
  const { b,actor,unit,enemy,run } = deploy(id,{ allies:[
    { uid:2,chessId:'chess_char_3_17_a',row:11,col:6,dir:'RIGHT',skillIndex:0 },
    { uid:3,chessId:'chess_char_1_12_a',row:12,col:6,dir:'RIGHT',skillIndex:0 },
  ] });
  const t0 = data.chess[id].talents.find(row => row.name === '兰登战术').bb;
  const t1 = data.chess[id].talents.find(row => row.name === '铁弦').bb;
  assert.equal(unit(2).skill.spType,'attack');
  assert.ok(actor.findBuff('talent:archet_shield'));
  const events = [];
  b.on('spGain',event => { if (event.reason === 'talent') events.push(event); });
  actor.skill.sp = 0;
  const foe = enemy(1);
  b.dealDamage({ source:foe,target:actor,amount:100,type:'phys',isAttack:true,canDodge:false });
  assert.equal(actor.findBuff('talent:archet_shield'),null);
  assert.ok(events.some(event => event.unit === actor && event.amount === t1.sp));
  run(t0.interval + 0.3);
  assert.ok(events.some(event => event.unit === unit(2) && event.amount === t0.sp));
  assert.ok(events.every(event => event.unit !== unit(3)));
  assert.equal(b.errorCount,0);
});

test('elite Vigil ignores DEF only on attacks against an enemy blocked by his wolves',() => {
  const id = 'chess_char_3_19_b';
  const { b,actor,enemy,runUntil } = deploy(id,{ defs:{ chess:{
    [id]:{ ...data.chess[id],garrisonIds:[] },
  } } });
  const wolf = actor.trait.reinforcement;
  assert.ok(wolf?.alive);
  assert.equal(wolf.mem.wolves,2);
  const blocked = enemy(wolf.tileC,wolf.tileR,{ def:300 });
  const free = enemy(2,12,{ def:300 });
  assert.ok(runUntil(() => blocked.blockedBy === wolf,2));
  assert.equal(free.blockedBy,null);
  const hit = (target,isAttack) => b.dealDamage({
    source:actor,target,amount:1000,type:'phys',isAttack,canDodge:false,
  });
  const pen = data.chess[id].talents.find(row => row.name === '狼群天性').bb.def_penetrate_fixed;
  assert.equal(hit(free,true),700);
  assert.equal(hit(blocked,false),700);
  assert.equal(hit(blocked,true),700 + pen);
  assert.equal(b.errorCount,0);
});

test('elite Indigo binds the target only when her talent roll succeeds',() => {
  const id = 'chess_char_1_17_b';
  const { b,actor,enemy,run } = deploy(id);
  const t = data.chess[id].talents.find(row => row.name === '柔光缚目').bb;
  const target = enemy(7);
  const durations = [];
  b.on('statusApplied',event => {
    if (event.target === target && event.status === 'bind') durations.push(event.duration);
  });
  let success = false, rolls = 0;
  const chance = b.rng.chance.bind(b.rng);
  b.rng.chance = probability => {
    if (probability !== t.prob) return chance(probability);
    rolls++;
    return success;
  };
  actor.atkCd = 100;
  assert.ok(b.forceAttack(actor,[target]));
  run(1);
  assert.deepEqual(durations,[]);
  success = true;
  assert.ok(b.forceAttack(actor,[target]));
  run(1);
  assert.equal(rolls,2);
  assert.deepEqual(durations,[t.duration]);
  assert.equal(b.errorCount,0);
});

for (const form of ['a','b']) {
  test('Pepe converts only skill-window kills to capped SP at skill end in form ' + form,() => {
    const id = 'chess_char_6_06_' + form;
    const { b,actor,enemy } = deploy(id,{ skillIndex:1 });
    const t = data.chess[id].talents.find(row => row.name === '往昔传承').bb;
    assert.equal(actor.skill.kind,'duration');
    const gains = [];
    b.on('spGain',event => { if (event.unit === actor && event.reason === 'talent') gains.push(event.amount); });
    const finish = () => {
      const target = enemy(7);
      b.dealDamage({ source:actor,target,amount:target.hp,type:'true',canDodge:false });
      assert.equal(target.alive,false);
    };
    finish();
    assert.deepEqual(gains,[]);
    assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
    for (let i = 0; i < Math.ceil(t.max_sp / t.sp) + 1; i++) finish();
    assert.deepEqual(gains,[]);
    actor.skill.end('targeted-talent-test');
    assert.deepEqual(gains,[t.max_sp]);
    assert.equal(b.errorCount,0);
  });

  test('Virtuosa periodically applies apoptosis and sluggish to enemies inside her range in form ' + form,() => {
    const id = 'chess_char_6_09_' + form;
    const { b,actor,enemy,run } = deploy(id);
    const near = enemy(7), far = enemy(1,12);
    const t = data.chess[id].talents.find(row => row.name === '无词哀歌').bb;
    const gauge = [], status = [];
    b.on('modifierApplied',event => {
      if (event.kind === 'elementDamage' && event.target === near &&
          event.dmg.tags.includes('talent')) gauge.push(event.gaugeAdded);
    });
    b.on('statusApplied',event => {
      if (event.status === 'sluggish' && event.target === near) status.push(event.duration);
    });
    const atk = actor.s.atk;
    run(1.05);
    assert.equal(gauge.length,1);
    assert.ok(gauge[0] >= atk * t.ep_damage_ratio);
    assert.ok(near.elem.apoptosis >= gauge[0]);
    assert.deepEqual(status,[t.sluggish]);
    assert.equal(far.elem.apoptosis,0);
    assert.equal(b.errorCount,0);
  });

  test('Thorns the Lodestar accelerates allies and slows enemies through his passive in form ' + form,() => {
    const id = 'chess_char_5_15_' + form;
    const { b,unit,enemy,run } = deploy(id,{ allies:[
      { uid:2,chessId:'chess_char_1_19_a',row:11,col:6,dir:'RIGHT' },
    ] });
    const ally = unit(2), foe = enemy(1,12);
    const t = data.chess[id].talents.find(row => row.name === '视界').bb;
    assert.equal(ally.findBuff('thorn2:vision'),null);
    assert.equal(foe.findBuff('thorn2:vision'),null);
    run(0.6);
    const allyRate = ally.findBuff('thorn2:vision')?.mods.aspd;
    const enemyRate = foe.findBuff('thorn2:vision')?.mods.aspd;
    assert.ok(allyRate > 0 && [t.attack_speed_ally,t.attack_speed_ally + t.attack_speed_ally_extra].includes(allyRate));
    assert.ok(enemyRate < 0 && [t.attack_speed_enemy,t.attack_speed_enemy + t.attack_speed_enemy_extra].includes(enemyRate));
    assert.equal(b.errorCount,0);
  });
}

test('elite Eyjafjalla the Hvít Aska grants HP and reduces gauge damage only within her aura',() => {
  const id = 'chess_char_6_20_b';
  const { b,actor,unit,run } = deploy(id,{ allies:[
    { uid:2,chessId:'chess_char_1_19_a',row:10,col:7,dir:'RIGHT' },
    { uid:3,chessId:'chess_char_1_19_a',row:12,col:1,dir:'RIGHT' },
  ] });
  const near = unit(2), far = unit(3);
  const talent = data.chess[id].talents.find(row => row.name === '火山灰疗愈').bb;
  const nearHp = near.s.maxHp, farHp = far.s.maxHp;
  run(0.6);
  assert.ok(near.s.maxHp > nearHp);
  assert.equal(far.s.maxHp,farHp);
  assert.ok(actor.alive && near.findBuff('agoat2:ash'));
  for (const ally of [near,far]) b.dealElementDamage({ target:ally,element:'neural',amount:100 });
  assert.ok(Math.abs(near.elem.neural - 100 * (1 - talent.ep_damage_resistance)) < 1e-7);
  assert.equal(far.elem.neural,100);
  assert.equal(b.errorCount,0);
});

for (const form of ['a','b']) {
  test('Catherine shields the ally in front of her support device only in form ' + form,() => {
    const id = 'chess_char_3_22_' + form;
    const reserve = regulation.chess[id].talents.find(row => row.name === '定向支援信号');
    assert.ok(reserve.bb.cnt >= 3);
    assert.deepEqual(regulationMatchData.placeableTokens(id),[{ tokenId:reserve.tokenKey,count:2 }]);
    const { b,actor,unit,run } = deploy(id,{ bundle:regulation,allies:[
      { uid:2,chessId:'chess_char_1_19_a',row:11,col:6,dir:'RIGHT' },
      { uid:3,chessId:'chess_char_1_19_a',row:12,col:6,dir:'RIGHT' },
      { uid:4,kind:'token',tokenId:reserve.tokenKey,ownerUid:1,row:11,col:5,dir:'RIGHT' },
    ] });
    const target = unit(2), outsider = unit(3), device = unit(4);
    run(0.5);
    const talent = device.def.talents[0].bb;
    assert.ok(device.alive && device.s.flags.invulnerable);
    const shield = target.findBuff('cathy:shield');
    assert.ok(shield);
    assert.ok(Math.abs(shield.shield - actor.s.maxHp * talent.max_shield_ratio) < 1e-7);
    assert.equal(outsider.findBuff('cathy:shield'),null);
    const hp = target.hp;
    b.dealDamage({ target,amount:10,type:'true',canDodge:false });
    assert.equal(target.hp,hp);
    assert.ok(shield.shield < actor.s.maxHp * talent.max_shield_ratio);
    assert.equal(b.errorCount,0);
  });

  test('Yu shares idle self-recovery with his squad only during the third skill in form ' + form,() => {
    const id = 'chess_char_6_03_' + form;
    const { b,actor,unit,run } = deploy(id,{ skillIndex:2,allies:[
      { uid:2,chessId:'chess_char_1_19_a',row:9,col:6,dir:'RIGHT' },
      { uid:3,chessId:'chess_char_1_19_a',row:11,col:6,dir:'RIGHT' },
      { uid:4,chessId:'chess_char_1_19_a',row:12,col:6,dir:'RIGHT' },
    ] });
    assert.equal(actor.skill.id,'skchr_yu_3');
    const ally = unit(2);
    const talent = data.chess[id].talents.find(row => row.name === '闲云隐市').bb;
    const gauge = unit => b.dealElementDamage({ target:unit,element:'burn',amount:500 });
    gauge(actor);
    gauge(ally);
    run(talent.interval + 0.2);
    assert.ok(actor.elem.burn < 500);
    assert.equal(ally.elem.burn,500);
    assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
    run(talent.interval + 0.2);
    assert.ok(500 - ally.elem.burn >= ally.s.maxHp * talent.ep_heal_ratio * talent.interval - 1e-7);
    assert.equal(b.errorCount,0);
  });
}

test('elite Lappland the Decadenza adds a second native drone hit on reaching final wolf stage',() => {
  const id = 'chess_char_6_18_b';
  const talent = data.chess[id].talents.find(row => row.name === '头狼').bb;
  const { b,actor,enemy,runUntil,run } = deploy(id,{ timeLimit:talent.interval * 4 + 10 });
  const target = enemy(7);
  const counts = [];
  b.on('hpChanged',event => {
    if (event.credit === actor && event.target === target && event.dmg?.tags?.includes('funnel')) counts.push(event);
  });
  b.addBuff(actor,{ key:'test:noSp',flags:{ noSp:true },persist:true });
  actor.atkCd = 10000;
  const baseHits = actor.profile.hits;
  assert.ok(baseHits > 0);
  assert.ok(b.forceAttack(actor,[target]));
  run(2);
  assert.equal(counts.length,baseHits);
  assert.ok(runUntil(() => actor.mem.wolfStage === 3,3 * talent.interval + 0.5));
  assert.equal(actor.profile.hits,baseHits + 1);
  assert.ok(b.forceAttack(actor,[target]));
  run(2);
  assert.equal(counts.length,2 * baseHits + 1);
  assert.equal(b.errorCount,0);
});

for (const form of ['a','b']) {
  test('Yu applies the block-only arts pulse and physical protection in form ' + form,() => {
    const id = 'chess_char_6_03_' + form;
    const { b,actor,enemy,runUntil } = deploy(id);
    const t = data.chess[id].talents.find(row => row.name === '礼尚往来').bb;
    const blocked = enemy(actor.tileC,actor.tileR);
    const other = enemy(1,12);
    const pulses = [];
    b.on('hpChanged',event => {
      if (event.credit === actor && event.dmg?.tags?.includes('dot')) pulses.push(event);
    });
    assert.ok(runUntil(() => blocked.blockedBy === actor,2));
    assert.ok(runUntil(() => pulses.length > 0,2));
    assert.ok(pulses.every(event => event.target === blocked && event.dmg.type === 'arts'));
    assert.ok(Math.abs(pulses[0].hpRemoved - actor.s.atk * t['yu_t_1[enemy].atk_scale']) < 1e-7);
    assert.ok(blocked.elem.burn > 0);
    assert.equal(other.elem.burn,0);
    assert.ok(Math.abs(actor.s.physTakenMul - (1 - t.damage_resistance)) < 1e-7);
    assert.equal(actor.s.trueTakenMul,1);
    assert.equal(b.errorCount,0);
  });

  test('Skadi the Corrupting Heart extends her aura through the timed Seaborn in form ' + form,() => {
    const id = 'chess_char_6_04_' + form;
    const { b,actor,unit,run,runUntil } = deploy(id,{ allies:[
      { uid:2,chessId:'chess_char_1_19_a',row:10,col:1,dir:'RIGHT' },
    ],timeLimit:100 });
    const ally = unit(2);
    const key = 'token_10017_skadi2_dedant';
    const hp = ally.hp * 0.5;
    ally.hp = hp;
    run(0.8);
    assert.equal(ally.hp,hp);
    const token = b.spawnToken(actor,key,10,2);
    assert.ok(token?.alive && token.profile.noAttack);
    assert.ok(runUntil(() => ally.hp > hp,3));
    assert.ok(runUntil(() => !token.alive,40));
    run(1);
    assert.ok(!b.allyUnits.some(unit => unit.defId === key && unit.alive));
    assert.equal(b.errorCount,0);
  });
}

test('ordinary Skadi the Corrupting Heart gains the greater predator bonus with an Abyssal ally',() => {
  const id = 'chess_char_6_04_a';
  const t = data.chess[id].talents.find(row => row.name === '捕食习性').bb;
  const rate = chessId => {
    const { b,actor,run } = deploy(id,{ allies:[{ uid:2,chessId,row:11,col:6,dir:'RIGHT' }] });
    run(0.8);
    assert.equal(b.errorCount,0);
    return actor.findBuff('skadi2:predator')?.mods.atkPct;
  };
  const standard = rate('chess_char_1_19_a');
  const abyssal = rate('chess_char_3_05_a');
  assert.equal(standard,t['skadi2_t_2[atk][1].atk']);
  assert.equal(abyssal,t['skadi2_t_2[atk][2].atk']);
  assert.ok(abyssal > standard);
});

test('elite Lemuen only marks an elite enemy after continuous coverage by Laterano',() => {
  const id = 'chess_char_6_01_b';
  const { b,actor,enemy,run } = deploy(id,{ allies:[
    { uid:2,chessId:'chess_char_1_01_a',row:9,col:6,dir:'RIGHT' },
  ] });
  const t = data.chess[id].talents.find(row => row.name === '跨境追缉许可').bb;
  const elite = enemy(8,9,{ rank:'ELITE' });
  const regular = enemy(7,9);
  run(t.interval - 0.5);
  assert.equal(elite.findBuff('lemuen:wanted'),null);
  run(1);
  assert.ok(elite.findBuff('lemuen:wanted'));
  assert.equal(regular.findBuff('lemuen:wanted'),null);
  const markedHit = b.dealDamage({ source:actor,target:elite,amount:100,type:'phys',isAttack:true,canDodge:false });
  assert.ok(Math.abs(markedHit - 100 * t.damage_scale) < 1e-7);
  assert.equal(b.errorCount,0);
});

test('ordinary Lemuen gains attack and extra ammunition only after the extradition delay',() => {
  const id = 'chess_char_6_01_a';
  const { b,actor,enemy,run } = deploy(id,{ skillIndex:0 });
  const t = data.chess[id].talents.find(row => row.name === '逃犯引渡手续').bb;
  assert.equal(actor.skill.kind,'ammo');
  const read = () => actor.skill.ammoLeft;
  const baseAtk = actor.s.atk;
  enemy(1,12);
  assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
  const initial = read();
  actor.skill.end('targeted-talent-test');
  run(t.interval - 0.5);
  assert.equal(actor.findBuff('lemuen:extradition'),null);
  run(1);
  assert.ok(Math.abs(actor.s.atk - baseAtk * (1 + t.atk)) < 1e-7);
  assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
  assert.equal(read(),initial + t.add_count);
  assert.equal(b.errorCount,0);
});

test('elite Record Herder gains timed ASPD and one SP on an in-range allied skill',() => {
  const id = 'chess_char_5_23_b';
  const { b,actor,unit,run } = deploy(id,{ allies:[
    { uid:2,chessId:'chess_char_1_12_a',row:10,col:7,dir:'RIGHT' },
    { uid:3,chessId:'chess_char_1_12_a',row:12,col:1,dir:'RIGHT' },
  ] });
  const talent = data.chess[id].talents.find(row => row.name === '学成于聚').bb;
  actor.skill.sp = 0;
  const base = actor.s.aspd;
  assert.ok(unit(3).skill.activate('targeted-talent-test',{ free:true }));
  assert.equal(actor.skill.sp,0);
  assert.equal(actor.s.aspd,base);
  assert.ok(unit(2).skill.activate('targeted-talent-test',{ free:true }));
  assert.equal(actor.skill.sp,talent.sp);
  assert.equal(actor.s.aspd,base + talent.attack_speed);
  run(talent.duration + 0.1);
  assert.equal(actor.s.aspd,base);
  assert.equal(b.errorCount,0);
});

test('ordinary Leto gains attack speed while skilled and excludes an unrelated ally',() => {
  const id = 'chess_char_1_16_a';
  const { b,actor,unit,run } = deploy(id,{ bundle:regulation,allies:[
    { uid:2,chessId:'chess_char_1_18_a',row:11,col:6,dir:'RIGHT' },
  ] });
  const t = regulation.chess[id].talents.find(row => row.name === '快点快点！').bb;
  const key = 'leto:rush:' + actor.id;
  assert.equal(actor.findBuff(key),null);
  assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
  run(0.5);
  assert.equal(actor.findBuff(key)?.mods.aspd,t.attack_speed);
  assert.equal(unit(2).findBuff(key),null);
  actor.skill.end('targeted-talent-test');
  run(0.6);
  assert.equal(actor.findBuff(key),null);
  assert.equal(b.errorCount,0);
});

for (const form of ['a','b']) {
  test('Miss Christine deals elemental damage only on newly paralyzed enemies within range in form ' + form,() => {
    const id = 'chess_char_2_09_' + form;
    const { b,actor,enemy,step } = deploy(id,{ bundle:regulation });
    const t = regulation.chess[id].talents.find(row => row.name === '诱人美馔').bb;
    const near = enemy(7), far = enemy(1,12);
    const hits = [];
    b.on('hpChanged',event => { if (event.dmg?.tags.includes('christ:feast')) hits.push(event); });
    step();
    assert.ok(b.enemiesInKeys(actor.rangeKeys,actor,{ canHitFly:true }).includes(near));
    b.applyStatus(far,'palsy',{ source:actor,value:1 });
    b.applyStatus(near,'palsy',{ source:actor,value:1 });
    assert.equal(hits.length,1);
    b.applyStatus(near,'palsy',{ source:actor,value:1 });
    assert.equal(hits.length,1);
    assert.equal(hits[0].target,near);
    assert.equal(hits[0].dmg.type,'elemental');
    assert.ok(Math.abs(hits[0].hpRemoved - actor.s.atk * t.atk_scale) < 1e-7);
    assert.equal(b.errorCount,0);
  });

  test('Liesel raises actual splash damage only at the enemy-count threshold in form ' + form,() => {
    const id = 'chess_char_2_07_' + form;
    const t = regulation.chess[id].talents.find(row => row.name === '执棒素养').bb;
    const hit = count => {
      const { b,actor,enemy,run } = deploy(id,{ bundle:regulation });
      const target = enemy(7);
      for (let index = 1; index < count; index++) enemy(7,10 + index % 2);
      const hp = target.hp;
      assert.ok(b.forceAttack(actor,[target]));
      actor.atkCd = 100;
      run(0.7);
      assert.equal(b.errorCount,0);
      return hp - target.hp;
    };
    const lower = hit(t.min_target_cnt - 1);
    assert.ok(lower > 0);
    assert.ok(Math.abs(hit(t.min_target_cnt) - lower * t.damage_scale) < 1e-7);
  });

  test('Warmy gains warning ATK only for an in-range apoptosis burst in form ' + form,() => {
    const id = 'chess_char_2_01_' + form;
    const { b,actor,enemy,run } = deploy(id,{ bundle:regulation });
    const t = regulation.chess[id].talents.find(row => row.name === '预先告知').bb;
    const target = enemy(7), distant = enemy(1,12);
    const atk = actor.s.atk;
    b.dealElementDamage({ target:distant,element:'apoptosis',amount:1000 });
    run(0.5);
    assert.equal(actor.findBuff('kaitou:warn'),null);
    b.dealElementDamage({ target,element:'apoptosis',amount:1000 });
    run(0.5);
    assert.equal(actor.findBuff('kaitou:warn')?.mods.atkPct,t.atk);
    assert.ok(Math.abs(actor.s.atk - atk * (1 + t.atk)) < 1e-7);
    b.dealDamage({ target,amount:target.hp,type:'true',canDodge:false });
    run(0.7);
    assert.equal(actor.findBuff('kaitou:warn'),null);
    assert.equal(b.errorCount,0);
  });

  test('Highmore heals elemental gauge on a real attack capped by block count in form ' + form,() => {
    const id = 'chess_char_3_04_' + form;
    const { b,actor,enemy } = deploy(id,{ bundle:regulation });
    const t = regulation.chess[id].talents.find(row => row.name === '收割，给养').bb;
    const target = enemy(7);
    b.dealElementDamage({ target:actor,element:'burn',amount:500 });
    const count = actor.s.blockCnt;
    for (let index = 0; index < count + 1; index++) b.dealDamage({
      source:actor,target,amount:200,type:'phys',isAttack:true,canDodge:false,
    });
    assert.equal(actor.elem.burn,500 - count * t.value);
    assert.equal(b.errorCount,0);
  });

  test('Ju leaves a defeated enemy crippled for a teammate to finish and gain SP in form ' + form,() => {
    const id = 'chess_char_2_18_' + form;
    const { b,actor,enemy,unit } = deploy(id,{ bundle:regulation,allies:[
      { uid:2,chessId:'chess_char_1_16_a',row:11,col:6,dir:'RIGHT' },
    ] });
    const t = regulation.chess[id].talents.find(row => row.name === '墨守').bb;
    const target = enemy(7), ally = unit(2);
    ally.skill.sp = 0;
    const hit = source => b.dealDamage({ source,target,amount:100000,type:'true',canDodge:false });
    hit(actor);
    assert.ok(target.alive);
    const dying = target.findBuff('saga:dying');
    assert.equal(dying?.source,actor);
    assert.equal(dying?.mods.moveMul,1 + t.move_speed);
    assert.equal(dying?.data.until,b.time + t.interval);
    assert.ok(target.s.flags.unblockable);
    hit(ally);
    assert.equal(target.alive,false);
    assert.equal(ally.skill.sp,t.sp);
    assert.equal(b.errorCount,0);
  });
}

test('ordinary Harbinger reduces hit rate more for heavy grounded enemies in her zone',() => {
  const id = 'chess_char_3_05_a';
  const { b,actor,enemy,step } = deploy(id,{ bundle:regulation,skillIndex:0 });
  const t = regulation.chess[id].talents.find(row => row.name === '潜水作业').bb;
  const inZone = enemy(7,10,{ mass:t.value - 1 });
  const heavy = enemy(7,10,{ mass:t.value });
  const outside = enemy(1,12,{ mass:t.value });
  step();
  assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
  assert.equal(actor.mem.hZones,1);
  assert.equal(inZone.weight,t.value - 1);
  assert.equal(heavy.weight,t.value);
  const rng = b.rng;
  b.rng = () => (Math.abs(t.hitrate) + Math.abs(t.heavy_hitrate)) / 2;
  const hit = source => b.dealDamage({ source,target:actor,amount:100,type:'phys',isAttack:true,canDodge:false });
  try {
    assert.ok(hit(inZone) > 0);
    assert.equal(hit(heavy),0);
    assert.ok(hit(outside) > 0);
  } finally { b.rng = rng; }
  assert.equal(b.errorCount,0);
});

for (const form of ['a','b']) {
  test('Gavial healing multiplier changes below half HP in form ' + form,() => {
    const id = 'chess_char_4_23_' + form;
    const { b,actor } = deploy(id);
    const talent = data.chess[id].talents.find(row => row.name === '医学背景').bb;
    for (const [ratio,multiplier] of [[0.6,talent.heal_scale_1],[0.4,talent.heal_scale_2]]) {
      actor.hp = actor.s.maxHp * ratio;
      const before = actor.hp;
      b.heal(actor,actor,100,{ self:true });
      assert.ok(Math.abs(actor.hp - before - 100 * multiplier) < 1e-7);
    }
    assert.equal(b.errorCount,0);
  });

  test('Gnosis grants Kjerag status resistance only after his delay in form ' + form,() => {
    const id = 'chess_char_4_13_' + form;
    const { b,actor,enemy,run } = deploy(id);
    const foe = enemy(1);
    const talent = data.chess[id].talents.find(row => row.name === '殊途同归').bb;
    const durations = [];
    b.on('statusApplied',event => {
      if (event.target === actor && event.status === 'stun') durations.push(event.duration);
    });
    b.applyStatus(actor,'stun',{ source:foe,duration:4 });
    assert.deepEqual(durations,[4]);
    run(talent.interval + 0.5);
    assert.ok(actor.findBuff('resist'));
    b.applyStatus(actor,'stun',{ source:foe,duration:4 });
    assert.ok(Math.abs(durations[1] - 4 * (1 + talent.one_minus_status_resistance)) < 1e-7);
    assert.equal(b.errorCount,0);
  });

  test('Philae reduces element damage and restores SP only for apoptosis in form ' + form,() => {
    const id = 'chess_char_3_06_' + form;
    const { b,actor,enemy } = deploy(id);
    const foe = enemy(1);
    const talent = data.chess[id].talents.find(row => row.name === '神河谕使').bb;
    const gauge = [];
    b.on('modifierApplied',event => {
      if (event.target === actor && event.kind === 'elementDamage') gauge.push(event.gaugeAdded);
    });
    actor.skill.sp = 0;
    b.dealElementDamage({ source:foe,target:actor,element:'burn',amount:100 });
    assert.equal(actor.skill.sp,0);
    b.dealElementDamage({ source:foe,target:actor,element:'apoptosis',amount:100 });
    assert.equal(actor.skill.sp,talent.sp);
    assert.equal(gauge.length,2);
    assert.ok(gauge.every(value => Math.abs(value - 100 * (1 - talent.damage_resistance)) < 1e-7));
    assert.equal(b.errorCount,0);
  });

  test('Gladiia gives her Abyssal hunter ally the passive regeneration in form ' + form,() => {
    const id = 'chess_char_4_12_' + form;
    const { b,run,unit } = deploy(id,{ allies:[
      { uid:2,chessId:'chess_char_3_05_a',row:11,col:6,dir:'RIGHT',skillIndex:0 },
      { uid:3,chessId:'chess_char_1_19_a',row:12,col:6,dir:'RIGHT',skillIndex:0 },
    ] });
    const hunter = unit(2), outsider = unit(3);
    for (const ally of [hunter,outsider]) ally.hp *= 0.5;
    const previous = hunter.hp;
    const talent = data.chess[id].talents.find(row => row.name === '阿戈尔的波涛').bb;
    run(2);
    assert.ok(hunter.hp > previous);
    assert.equal(hunter.findBuff('glady:tide')?.mods.hpRegenRatio,talent.hp_recovery_per_sec_by_max_hp_ratio);
    assert.equal(outsider.findBuff('glady:tide'),null);
    assert.equal(b.errorCount,0);
  });

  test('Snow Hunter adds a distinct beast hit and cold on skill use in form ' + form,() => {
    const id = 'chess_char_3_11_' + form;
    const { b,actor,enemy,step } = deploy(id,{ skillIndex:1 });
    const target = enemy(7);
    step();
    const talent = data.chess[id].talents.find(row => row.name === '裂云一击').bb;
    const amounts = [];
    b.on('hpChanged',event => {
      if (event.target === target && event.dmg?.tags?.includes('cloudbeast')) amounts.push(event.hpRemoved);
    });
    b.forceAttack(actor,[target]);
    assert.deepEqual(amounts,[]);
    assert.ok(b.enemiesInKeys(actor.rangeKeys,actor,actor.profile).includes(target),
      JSON.stringify({ x:target.x,y:target.y, actorX:actor.x,actorY:actor.y,hidden:target.hidden }));
    assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
    assert.ok(Math.abs(amounts[0] - actor.s.atk * talent.atk_scale) < 1e-7,
      JSON.stringify({ amounts, atk:actor.s.atk, scale:talent.atk_scale,skill:actor.skill.id,range:[...actor.rangeKeys] }));
    assert.equal(amounts.length,1);
    assert.ok(target.findBuff('cold'));
    assert.equal(b.errorCount,0);
  });

  test('Blemish targets and amplifies her hit against a sleeping enemy in form ' + form,() => {
    const id = 'chess_char_3_12_' + form;
    const { b,actor,enemy } = deploy(id);
    const target = enemy(7);
    const awake = b.dealDamage({ source:actor,target,amount:100,type:'phys',isAttack:true,canDodge:false });
    b.applyStatus(target,'sleep',{ source:actor,duration:4 });
    const sleeping = b.dealDamage({ source:actor,target,amount:100,type:'phys',isAttack:true,canDodge:false });
    const scale = data.chess[id].talents.find(row => row.name === '仁慈').bb.atk_scale;
    assert.ok(Math.abs(sleeping - awake * scale) < 1e-7);
    assert.equal(b.errorCount,0);
  });

  test('Blemish grants attack SP to a hurt-SP ally in form ' + form,() => {
    const id = 'chess_char_3_12_' + form;
    const { b,unit,enemy } = deploy(id,{ allies:[
      { uid:2,chessId:'chess_char_4_18_b',row:11,col:6,dir:'RIGHT',skillIndex:1 },
    ] });
    const ally = unit(2);
    assert.equal(ally.skill.spType,'hurt');
    ally.skill.sp = 0;
    const target = enemy(7,11);
    b.forceAttack(ally,[target]);
    assert.equal(ally.skill.sp,data.chess[id].talents.find(row => row.name === '剑盾骑士').bb.sp);
    assert.equal(b.errorCount,0);
  });

  test('Passenger gains the isolated bonus only while adjacent tiles are clear in form ' + form,() => {
    const id = 'chess_char_6_05_' + form;
    const { b,actor,enemy,run } = deploy(id);
    const talent = data.chess[id].talents.find(row => row.name === '孤卒').bb;
    run(0.5);
    assert.equal(actor.findBuff('pasngr:lone')?.mods.atkPct,talent.atk);
    assert.equal(actor.findBuff('pasngr:lone')?.mods.spRecoveryFlat,talent.sp_recovery_per_sec ?? 0);
    const target = enemy(7);
    run(0.7);
    assert.equal(actor.findBuff('pasngr:lone'),null);
    b.dealDamage({ source:actor,target,amount:target.hp,type:'true',canDodge:false });
    run(0.7);
    assert.ok(actor.findBuff('pasngr:lone'));
    assert.equal(b.errorCount,0);
  });

  test('Malist applies the insight probability and multiplier to a real attack in form ' + form,() => {
    const id = 'chess_char_3_13_' + form;
    const talent = data.chess[id].talents.find(row => row.name === '忽有所悟').bb;
    const damage = enabled => {
      const { b,actor,enemy,run } = deploy(id);
      const target = enemy(7);
      let examined = 0;
      const chance = b.rng.chance.bind(b.rng);
      b.rng.chance = probability => {
        if (probability !== talent.prob) return chance(probability);
        examined++;
        return enabled;
      };
      const hp = target.hp;
      assert.ok(b.forceAttack(actor,[target]));
      actor.atkCd = 100;
      run(0.7);
      assert.ok(examined > 0);
      assert.equal(b.errorCount,0);
      return hp - target.hp;
    };
    const baseline = damage(false), boosted = damage(true);
    assert.ok(baseline > 0 && Math.abs(boosted - baseline * talent.atk_scale) < 1e-7);
  });
}

test('ordinary Titi grants Sargon attack speed only above the HP cutoff',() => {
  const { b,unit,run } = deploy('chess_char_5_02_a',{ allies:[
    { uid:2,chessId:'chess_char_1_12_a',row:11,col:6,dir:'RIGHT',skillIndex:0 },
    { uid:3,chessId:'chess_char_1_19_a',row:12,col:6,dir:'RIGHT',skillIndex:0 },
  ] });
  const sargon = unit(2), outsider = unit(3);
  const t = data.chess.chess_char_5_02_a.talents.find(row => row.name === '勇气的报偿').bb;
  run(0.6);
  assert.equal(sargon.findBuff('titi:vigor')?.mods.aspd,t.attack_speed);
  assert.equal(outsider.findBuff('titi:vigor'),null);
  sargon.hp = sargon.s.maxHp * (t.hp_ratio - 0.1);
  run(1);
  assert.equal(sargon.findBuff('titi:vigor'),null);
  assert.equal(b.errorCount,0);
});

test('elite Mantra applies global insight only at the nearer enemy gate',() => {
  const enemy_walker = enemyRec({ key:'enemy_walker',hp:1e8,speed:0.3,mass:0 });
  const h = makeBattle({ defs:{ enemies:{ enemy_walker } },autoFinish:false,seed:2,units:[
    { uid:1,diy:{ slot:'chess_char_6_diy1_a',charId:'char_4204_mantra',skillIndex:0 },
      elite:true,row:10,col:5 },
  ] });
  h.step();
  const actor = h.unit(1);
  assert.equal(actor.def.charId,'char_4204_mantra');
  assert.ok(actor.def.golden);
  assert.deepEqual(actor.mem.mantraGate,[9,10]);
  const near = h.spawn('enemy_walker',{ routeIndex:0 }), far = h.spawn('enemy_walker',{ routeIndex:1 });
  h.run(0.2);
  assert.equal(near.findBuff('palsy')?.stacks,1);
  assert.equal(far.findBuff('palsy'),null);
  assert.equal(h.b.errorCount,0);
});

for (const form of ['a','b']) {
  test('Texas adds her initial DP using the native start event in form ' + form,() => {
    const id = 'chess_char_1_08_' + form;
    const make = chessId => makeBattle({ data,autoFinish:false,flags:{ dpInit:10,dpPerSec:0 },players:[{ playerId:'p1',units:[
      { uid:1,chessId,row:10,col:6,dir:'RIGHT',skillIndex:0 },
    ] }] });
    const active = make(id), control = make('chess_char_1_19_a');
    active.step();
    control.step();
    const value = data.chess[id].talents.find(row => row.name === '战术快递').bb.cost;
    assert.equal(active.b.getPlayer('p1').dp - control.b.getPlayer('p1').dp,value);
    assert.equal(active.b.errorCount + control.b.errorCount,0);
  });

  for (const [idPrefix,talentName,recipient] of [
    ['chess_char_4_02_','技力光环·术师','chess_char_3_13_a'],
    ['chess_char_5_10_','技力光环·辅助','chess_char_4_13_a'],
  ]) {
    test(talentName + ' only strengthens the matching ally class in form ' + form,() => {
      const id = idPrefix + form;
      const { b,unit,run } = deploy(id,{ allies:[
        { uid:2,chessId:recipient,row:11,col:6,dir:'RIGHT',skillIndex:0 },
        { uid:3,chessId:'chess_char_1_19_a',row:12,col:6,dir:'RIGHT',skillIndex:0 },
      ] });
      const value = data.chess[id].talents.find(row => row.name === talentName).bb.sp_recovery_per_sec;
      run(0.6);
      assert.equal(unit(2).findBuff('aura:spRecovery')?.mods.spRecoveryFlat,value);
      assert.equal(unit(3).findBuff('aura:spRecovery'),null);
      assert.equal(b.errorCount,0);
    });
  }

  test('Angelina grants attack speed and idle-only HP regeneration in form ' + form,() => {
    const id = 'chess_char_5_20_' + form;
    const { b,actor,unit,run } = deploy(id,{ skillIndex:2,allies:[
      { uid:2,chessId:'chess_char_1_19_a',row:11,col:6,dir:'RIGHT',skillIndex:0 },
    ] });
    const ally = unit(2);
    ally.hp *= 0.5;
    const previous = ally.hp;
    run(0.8);
    const talents = data.chess[id].talents;
    assert.equal(ally.findBuff('aglina:field')?.mods.aspd,talents.find(row=>row.name==='加速力场').bb.attack_speed);
    assert.equal(ally.findBuff('aglina:parttime')?.mods.hpRegen,talents.find(row=>row.name==='兼职工作').bb.hp_recovery_per_sec);
    assert.ok(ally.hp > previous);
    assert.ok(actor.skill.activate('targeted-talent-test',{ free:true }));
    run(1);
    assert.equal(ally.findBuff('aglina:parttime'),null);
    assert.ok(ally.findBuff('aglina:field'));
    assert.equal(b.errorCount,0);
  });
}

for (const form of ['a','b']) {
  test('SilverAsh reveals a stealth enemy inside his own range in form ' + form,() => {
    const { b,enemy,run } = deploy('chess_char_4_22_' + form);
    const near = enemy(7);
    const away = enemy(1,12);
    for (const target of [near,away]) b.addBuff(target,{ key:'test:stealth',flags:{ stealth:true } });
    assert.ok(enemyStealthed(near) && enemyStealthed(away));
    run(0.4);
    assert.equal(enemyStealthed(near),false);
    assert.equal(enemyStealthed(away),true);
    assert.equal(b.errorCount,0);
  });

  test('Flametail consumes one native dodge on the next direct attack in form ' + form,() => {
    const { b,actor,enemy } = deploy('chess_char_4_19_' + form);
    const foe = enemy(7);
    let ripostes = 0;
    b.on('hpChanged', event => {
      if (event.credit === actor && event.target === foe && event.dmg?.tags?.includes('riposte')) ripostes++;
    });
    b.forceAttack(actor,[foe]);
    assert.equal(ripostes,0);
    b.addBuff(actor,{ key:'test:guaranteed-dodge', mods:{ dodgePhys:1 } });
    const hp = actor.hp;
    b.dealDamage({ source:foe,target:actor,amount:100,type:'phys',isAttack:true,canDodge:true });
    assert.equal(actor.hp,hp);
    b.forceAttack(actor,[foe]);
    assert.equal(ripostes,1);
    b.forceAttack(actor,[foe]);
    assert.equal(ripostes,1);
    assert.equal(b.errorCount,0);
  });

  test('Estelle heals only for a nearby enemy death in form ' + form,() => {
    const id = 'chess_char_1_12_' + form;
    const { b,actor,enemy } = deploy(id);
    actor.hp *= 0.5;
    const before = actor.hp;
    const away = enemy(1,12);
    const near = enemy(7);
    const finish = target => b.dealDamage({ source:actor,target,amount:target.hp,type:'true',canDodge:false });
    finish(away);
    assert.equal(actor.hp,before);
    finish(near);
    const healing = actor.s.maxHp * data.chess[id].talents[0].bb.hp_ratio;
    assert.ok(Math.abs(actor.hp - before - healing) < 1e-7);
    assert.equal(b.errorCount,0);
  });
}
