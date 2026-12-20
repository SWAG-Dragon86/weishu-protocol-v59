import assert from 'node:assert/strict';
import { test } from 'node:test';

const engine = new URL('../运行环境/v59-rc3-sargon-fury-engine/v59-trait-v12-engine/',import.meta.url);
const { makeBattle, chessRec, enemyRec } = await import(new URL('test/helpers/battleHarness.js',engine));
const { DataSource, getDefaultSource } = await import(new URL('server/sim/simdata.js',engine));
const bondId = 'sargonShip';
const routeId = 'legacy_rule_020';
const speedKey = 'weishu:sargon:fury:speed';
const furyKey = 'weishu:sargon:fury:rage';
const count = 6;
const op = chessRec({id:'fury-fixture',bonds:[bondId],stats:{atk:100,def:0,maxHp:1e6},rangeGrid:[[0,0],[0,1]]});
const victim = enemyRec({hp:1e8,atk:0,speed:0});
const levels = [200,300,500,1001,1600,2200,3000,10000];

function fight({layers=300, bandId=null, sandy=false, inRange=false, paused=false, setup}={}) {
  const h = makeBattle({players:[{playerId:'p1',bandId,units:[{chessId:op.chessId,row:10,col:3}],
    bonds:{[bondId]:{active:true,layers,count:paused ? 5 : count,tier:2}},
    ...(sandy ? {bondEffectOverrides:{[bondId]:'bondeffect_sargon_2'}} : {}),
    weishuSargonFuryChosen:true, weishuResearchRoutes:paused ? [] : [{bondId,routeId}]}],
    data:new DataSource({config:getDefaultSource().raw.config,chess:{[op.chessId]:op}},getDefaultSource()), timeLimit:60,
    kits:{[op.chessId]:()=>({ skill:{kind:'instant',activation:'manual'} })}, setup,
  });
  const enemy = h.spawn(victim.key,{def:victim,pos:inRange ? [10,4] : [12,10]});
  h.step();
  const unit = h.unit(1);
  return {h,enemy,unit};
}

function launch(h,unit) {
  for(let n=0;n<4;n++) assert.ok(unit.skill.activate('test',{free:true}));
  h.step();
  assert.ok(unit.findBuff(furyKey));
}

test('密林血性 matches the fixed growth curve and engine cap under both Sargon command variants', t => {
  for(const layers of levels) {
    const row=[];
    for(const sandy of [false,true]) {
      const {h,unit}=fight({layers,sandy});
      const baseline=unit.s;
      const bonus=layers*0.22;
      assert.equal(baseline.atk,100);
      assert.ok(Math.abs(unit.findBuff(speedKey).mods.aspd-bonus)<1e-8);
      assert.equal(baseline.aspd,Math.min(600,100+bonus));
      launch(h,unit);
      assert.equal(unit.s.aspd,Math.min(600,150+bonus));
      assert.ok(Math.abs(unit.s.atk-100*(1.5+layers*.005))<1e-7);
      assert.equal(h.b.resistOf(unit),0.5);
      assert.equal(unit.buffs.some(buff=>buff.key.startsWith('bond:sargon')),false);
      assert.equal(h.b.errorCount,0);
      const snap=h.snapshot().weishuResearch?.sargonFury.find(row=>row[0]===unit.id);
      assert.equal(snap[4],unit.s.aspd);
      row.push({layers,rawAspd:snap[3],aspd:snap[4],atk:unit.s.atk});
    }
    assert.deepEqual(row[0],row[1]);
    t.diagnostic(JSON.stringify(row[0]));
  }
});

test('战意 deduplicates attacks, lifesteal uses effective loss, and timer and pause clear the correct state', () => {
  const {h,unit,enemy}=fight();
  const b=h.b;
  const damage = (source,target,attackId,props={}) => b.dealDamage({source,target,attackId,isAttack:true,
    amount:100,type:'phys',...props});
  const view = () => h.snapshot().weishuResearch.sargonFury.find(([id])=>id===unit.id);
  damage(unit,enemy,1001);
  damage(unit,enemy,1001);
  damage(enemy,unit,1002);
  damage(enemy,unit,1002);
  damage(unit,enemy,1003,{attackType:'ADDITION'});
  damage(enemy,unit,1004,{tags:['periodic']});
  assert.equal(view()[1],15);
  launch(h,unit);
  const elapsed = view()[2];
  assert.ok(elapsed > 9.9 && elapsed <= 10);
  unit.hp = unit.s.maxHp-200;
  const before = unit.hp;
  damage(unit,enemy,1005);
  assert.equal(unit.hp,before+25);
  for (const props of [{type:'true'},{tags:['periodic']},{attackType:'ADDITION'}]) damage(unit,enemy,1006,props);
  assert.equal(unit.hp,before+25);
  assert.equal(view()[1],0);
  h.run(10.05);
  assert.equal(view()[2],0);
  assert.equal(b.resistOf(unit),0);
  launch(h,unit);
  b.getPlayer('p1').bonds[bondId].count=5;
  h.step();
  assert.equal(view(),undefined);
  assert.equal(unit.findBuff(speedKey),null);
  assert.equal(unit.findBuff(furyKey),null);
  assert.equal(unit.buffs.some(buff=>buff.key.startsWith('bond:sargon')),false);
  b.getPlayer('p1').bonds[bondId].count=6;
  h.step();
  assert.equal(view()[1],0);
  assert.equal(view()[2],0);
  b.retreat(unit,{permanent:true});
  assert.equal(view(),undefined);
  assert.equal(b.errorCount,0);

  const paused = fight({paused:true});
  assert.ok(paused.unit.skill.activate('test',{free:true}));
  paused.h.step();
  assert.equal(paused.unit.buffs.some(buff=>buff.key.startsWith('bond:sargon') || buff.key.startsWith('weishu:sargon')),false);
});

test('the native normal attack loop itself charges and starts fury', () => {
  let starts = 0;
  const charges = [];
  const {h,unit,enemy}=fight({inRange:true,setup:battle=>{
    battle.on('weishuSargonFuryStarted',() => starts++);
    battle.on('weishuSargonFuryCharge',({source}) => charges.push(source));
  }});
  h.run(12);
  assert.ok(unit.stats.attacks >= 10);
  assert.equal(starts,1);
  assert.deepEqual(charges,Array(10).fill('attack'));
  assert.ok(enemy.hp < enemy.s.maxHp);
  assert.equal(h.b.errorCount,0);
});
