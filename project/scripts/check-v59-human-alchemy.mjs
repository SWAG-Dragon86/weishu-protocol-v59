import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const engine = path.resolve(import.meta.dirname, '../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const { makeBattle, enemyRec } = await import(pathToFileURL(path.join(engine, 'test/helpers/battleHarness.js')));
const cases = [
  ['chess_char_5_15_a', 'skchr_thorn2_1'],
  ['chess_char_5_15_a', 'skchr_thorn2_2'],
  ['chess_char_5_15_a', 'skchr_thorn2_3'],
  ['chess_x_weishu_rc1_op_042_a', 'skchr_hbound_1'],
  ['chess_x_weishu_rc1_op_042_a', 'skchr_hbound_2'],
  ['chess_char_2_19_a', 'skchr_tinman_1'],
  ['chess_char_2_19_a', 'skchr_tinman_2'],
];

for (const [chessId, skillId] of cases) test(skillId, t => {
  const enemy = enemyRec({ key:'target', hp:1e8, speed:0, atk:0, mass:4 });
  const h = makeBattle({
    defs:{ enemies:{ target:enemy } }, autoFinish:false, timeLimit:35, seed:42,
    units:[
      { chessId, row:10, col:3, dir:'RIGHT', skillIndex:Number(skillId.at(-1)) - 1 },
      { chessId:'chess_char_1_02_a', row:10, col:5 },
    ],
    hooks:['damaged'], captureNoisy:true,
  });
  h.step();
  const actor = h.unit(1);
  const ally = h.unit(2);
  assert.equal(actor.skill.id, skillId);
  const near = h.spawn('target', { pos:[10,5] });
  const far = h.spawn('target', { pos:[10,7] });
  const airDef = enemyRec({ key:'air_target', hp:1e8, speed:0, atk:0, motion:'FLY' });
  const air = skillId === 'skchr_thorn2_2' ? h.b.spawnEnemy(airDef.key,{ def:airDef, pos:[10,5] }) : null;
  ally.hp /= 2;
  const halfHp = ally.hp;
  actor.skill.gainSp(999, 'test');
  assert.ok(actor.skill.activate('manual'));
  const damageTo = (target, tag) => h.hooksOf('damaged').filter(hit =>
    hit.target === target && hit.dmg?.tags?.includes(tag));
  const zones = () => h.eventsOf('fx').filter(([,kind,,,payload]) => kind === 'zone' && payload.id === actor.id);

  h.run(1.25);
  assert.ok(zones().length);
  if (skillId === 'skchr_thorn2_1') {
    assert.ok(ally.hp > halfHp);
    assert.ok(ally.buffs.some(buff => buff.mods?.defFlat > 0));
  } else if (skillId === 'skchr_thorn2_2') {
    assert.ok(damageTo(near,'alchemy').length > 0);
    assert.equal(damageTo(far,'alchemy').length, 0);
    h.run(4.75);
    const first = zones()[0], last = zones().at(-1);
    assert.equal(last[4].key,first[4].key);
    assert.ok(last[2] > first[2] && last[4].r > first[4].r);
    assert.ok(damageTo(far,'alchemy').length > 0, 'the growing area reaches the farther enemy');
    assert.ok(air.isFlying);
    assert.equal(damageTo(air,'alchemy').length,0);
    t.diagnostic(JSON.stringify({ from:[first[2],first[4].r], to:[last[2],last[4].r] }));
  } else if (skillId === 'skchr_thorn2_3') {
    assert.ok(damageTo(near,'mySea').length > 0);
    assert.ok(near.buffs.some(buff => buff.key === 'thorn2:sea'));
  } else {
    assert.ok(damageTo(near,'dot').length > 0);
    if (skillId === 'skchr_tinman_2') assert.ok(ally.hp > halfHp);
    if (skillId === 'skchr_tinman_1') assert.ok(near.buffs.some(buff => buff.status === 'weaken'));
    if (skillId.startsWith('skchr_hbound_')) {
      assert.equal(zones()[0][4].skill, skillId);
      assert.equal(zones()[0][4].radius, actor.def.skill.bb.projectile_range);
      assert.equal(zones()[0][4].dur, actor.def.skill.bb.projectile_delay_time);
    }
  }
  assert.equal(h.b.errorCount,0);
});

