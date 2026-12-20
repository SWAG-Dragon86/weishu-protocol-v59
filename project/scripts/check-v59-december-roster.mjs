import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

process.env.SP_WEISHU_V54 = '1';
process.env.SP_WEISHU_V57 = '1';
process.env.SP_WEISHU_V58 = '1';
process.env.SP_WEISHU_V59_ROUTES = 'research';
const engine = new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/', import.meta.url);
const { DATA, makeMatch, give, checkInvariants } = await import(new URL('test/match/harness.js', engine));
const { makeBattle, enemyRec } = await import(new URL('test/helpers/battleHarness.js', engine));
const forms = id => Object.values(DATA.chess).filter(card => card.weishuRC1Id === id);
const target = enemyRec({ hp:5e6, atk:0, speed:0 });

const batch = [['op_126',6],['op_127',3],['op_129',2],['op_130',1],['op_131',5]];

function prep(t) {
  const h = makeMatch({mode:'solo',seed:1}).start();
  t.after(()=>h.m.dispose());
  h.toPrep(1);
  return {match:h.m,player:h.m.order[0]};
}

for (const [id,tier] of batch) {
  test(`${forms(id)[0]?.name ?? id}: native shop purchases merge into a playable elite`,t=>{
    const [normal,elite] = forms(id);
    assert.equal(normal.tier,tier);
    assert.equal(elite.tier,tier);
    const {match,player}=prep(t);
    assert.ok(match.pool.has(normal.chessId),normal.name);
    // Give the fixture enough gold to exercise the real refresh and buy operations.
    player.funds+=1200;
    player.shop.level=tier;
    let bought=0;
    let refreshes=0;
    while (bought<3 && refreshes<1000) {
      assert.equal(match.handle(player.playerId,{t:'g.refresh'}).ok,true);
      refreshes++;
      for (const [slot,offer] of player.shop.slots.entries()) {
        if (bought===3 || offer?.kind!=='chess' || offer.id!==normal.chessId || offer.sold) continue;
        const price=player.priceOf(offer);
        if (id==='op_130') assert.equal(price,2);
        const funds=player.funds;
        assert.equal(match.handle(player.playerId,{t:'g.buy',slot}).ok,true);
        assert.equal(funds-player.funds,price);
        bought++;
      }
    }
    assert.equal(bought,3);
    const merged=player.allChess().find(piece=>piece.id===elite.chessId);
    assert.ok(merged);
    assert.equal(merged.poolCopies,3);
    checkInvariants(match);
    assert.equal(match.errorCount,0);
    t.diagnostic(JSON.stringify({name:normal.name,tier,refreshes,bought,elite:merged.id}));
  });
}

test('酒神 scales only his own effective damage from active Victoria layers', () => {
  for (const card of forms('op_126')) {
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:3},{chessId:'chess_char_6_19_a',row:10,col:4}],
      bonds:{victoriaShip:{active:true,count:3,layers:300}}});
    h.step();
    const enemy=h.spawn(target.key,{def:target,pos:[12,10]});
    const hit=source=>h.b.dealDamage({source,target:enemy,amount:1000,type:'true'});
    assert.equal(hit(h.unit(1)),card.isGolden ? 1300 : 1150);
    assert.equal(hit(h.unit(2)),1000);
    h.b.getPlayer('p1').bonds.victoriaShip.layers=1000;
    assert.equal(hit(h.unit(1)),card.isGolden ? 2000 : 1500);
    h.b.getPlayer('p1').bonds.victoriaShip.active=false;
    assert.equal(hit(h.unit(1)),1000);
    assert.ok(card.tokens.every(id=>DATA.tokens[id]?.variants?.[card.chessId]));
    assert.equal(h.b.errorCount,0);
  }
});

test('水灯心 resolves physical and arts weakness against opposing defenses', () => {
  for (const card of forms('op_127')) {
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:3}]});
    h.step();
    const physical=enemyRec({key:'weak-phys',hp:10000,def:100,res:80,speed:0});
    const arts=enemyRec({key:'weak-arts',hp:10000,def:700,res:0,speed:0});
    for (const [def,type,expected] of [[physical,'arts',900],[arts,'phys',1000]]) {
      const enemy=h.spawn(def.key,{def,pos:[12,10]});
      assert.equal(h.b.dealDamage({source:h.unit(1),target:enemy,amount:1000,type}),expected);
    }
    assert.equal(h.b.errorCount,0);
  }
});

test('鸿雪、矩、风笛、号角退出试玩卡池', t => {
  const {match,player}=prep(t);
  for(const [charId,prefix] of [['char_4055_bgsnow','chess_x_weishu_playtest_bgsnow'],['char_4221_ju','chess_x_weishu_rc1_op_027'],
    ['char_222_bpipe','chess_char_4_07'],['char_4039_horn','chess_char_5_08']]) {
    assert.ok(!Object.values(DATA.chess).some(card=>card.charId===charId&&card.weishuRC1Id),charId);
    for(const form of ['a','b']) {
      const id=`${prefix}_${form}`;
      assert.equal(match.pool.has(id),false);
      assert.equal(player.acquireChess(id),null);
      assert.ok(!Object.values(DATA.bonds).some(bond=>bond.visibleMembers?.includes(id)),id);
    }
  }
  assert.equal(match.errorCount,0);
});

test('维多利亚移除风笛与号角后为十一人', () => {
  const baseline = JSON.parse(readFileSync(new URL('../data/covenants.json',import.meta.url),'utf8'));
  const original = baseline.major.find(bond=>bond.name==='维多利亚').members;
  const active = DATA.bonds.victoriaShip.visibleMembers.map(id=>DATA.chess[id].name);
  assert.equal(original.length,11);
  assert.deepEqual(active.sort(),[...original.filter(name=>!['风笛','号角'].includes(name)),'酒神','水灯心'].sort());
});

test('深律普通和精锐可用急救及沉音宁神', () => {
  for (const card of forms('op_095')) {
    assert.deepEqual(card.skills.map(skill=>skill.name),['急救','沉音宁神']);
    assert.equal(card.skill.name,'沉音宁神');
    for (const skillIndex of [0,1]) {
      const h=makeBattle({autoFinish:false,units:[{chessId:card.chessId,row:10,col:3,skillIndex},
        {chessId:'chess_char_6_19_a',row:10,col:4}]});
      h.step();
      const unit=h.unit(1), ally=h.unit(2);
      assert.equal(unit.skill.id,card.skills[skillIndex].skillId);
      if (skillIndex===0) {
        ally.hp=ally.s.maxHp*0.6;
        h.run(7);
        assert.equal(unit.skill.lastStart,-Infinity);
        const before=ally.hp=ally.s.maxHp*0.35;
        h.run(2);
        assert.ok(ally.hp>before);
        assert.ok(!ally.findBuff('custom:weishu:echo:shield'));
      } else {
        const before=ally.hp=ally.s.maxHp*0.25;
        assert.ok(unit.skill.activate('test',{free:true}));
        assert.ok(ally.hp>before);
        assert.ok(ally.findBuff('custom:weishu:echo:shield')?.shield>0);
      }
      assert.equal(h.b.errorCount,0);
    }
  }
});

test('早露特质与实战永久叠层一致，快照同时带上临时层数和其他盟约', () => {
  for (const card of forms('op_063')) {
    const trait=DATA.garrisons[card.garrisonIds.at(-1)];
    assert.match(trait.desc,/永久层数\+1.*同一次|永久层数\+1.*同次/);
    const h=makeBattle({autoFinish:false,units:[{chessId:card.chessId,row:10,col:4,dir:'RIGHT'}],
      bonds:{ursusShip:{active:true,count:6,tier:3,layers:1001},yanShip:{active:true,count:3,tier:1,layers:10}},
      flags:{bondLayerCap:Number.MAX_SAFE_INTEGER}});
    h.step();
    for (const pos of [[10,6],[11,6]]) h.spawn(target.key,{def:target,pos});
    h.step();
    assert.ok(h.unit(1).skill.activate('test',{free:true}));
    h.run(2);
    assert.equal(h.b.result().perPlayer.p1.layerGains.ursusShip,2);
    h.b.addTempLayers('p1','ursusShip',6);
    h.b.addLayers('p1','yanShip',3);
    assert.deepEqual(h.b.snapshot().weishuBondProgress,{layers:{p1:{ursusShip:1003,yanShip:13}},temporary:{p1:{ursusShip:6}}});
  }
});

test('截云 receives the shop-level trait and his S2 hits and slows the landing area', t => {
  for (const card of forms('op_129')) {
    const {player}=prep(t);
    player.shop.level=5;
    const layers=player.bonds.yanShip?.layers??0;
    assert.ok(player.acquireChess(card.chessId));
    assert.equal(player.bonds.yanShip.layers-layers,card.isGolden?10:5);
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:3,dir:'RIGHT',skillIndex:1}]});
    const enemy=h.spawn(target.key,{def:target,pos:[10,6]});
    h.step();
    const unit=h.unit(1);
    assert.ok(unit.skill.activate('test',{free:true}));
    const attacks=unit.stats.attacks;
    const hp=enemy.hp;
    h.run(1.6);
    assert.ok(hp-enemy.hp>=unit.s.atk);
    assert.ok(enemy.findBuff('jieyun:wheel:slow'));
    assert.equal(unit.stats.attacks,attacks);
    assert.equal(unit.s.defIgnoreFlat,card.isGolden?100:0);
    assert.equal(h.b.errorCount,0);
  }
});

test('镜匠 grants only active listed add-ons, and only elites can do so from the bench', t => {
  for (const card of forms('op_130')) {
    for(const bench of [false,true]){
      const {match,player}=prep(t);
      player.bandId=null; // The default draft also grants 精准 layers at prep end.
      const members=DATA.bonds.preciShip.visibleMembers.filter(id=>match.pool.has(id) &&
        DATA.chess[id].garrisonIds.every(key=>DATA.garrisons[key]?.eventType!=='SERVER_PREP_FIN')).slice(0,2);
      assert.equal(members.length,2);
      members.forEach((id,i)=>give(match,player,id,'board',[8+i,3]));
      give(match,player,card.chessId,bench ? 'hand' : 'board',bench ? null : [7,3]);
      const before=player.bonds.preciShip.layers;
      assert.equal(player.bonds.preciShip.active,true);
      match.dispatch(player,'onPrepEnd',{round:match.round});
      assert.equal(player.bonds.preciShip.layers-before,bench&&!card.isGolden?0:1);
      assert.equal(match.errorCount,0);
    }
  }
});

test('镜匠 S2 converts real damage to rage and triggers a native elemental burst', () => {
  for (const card of forms('op_130')) {
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:3,skillIndex:1}]});
    h.step();
    const unit=h.unit(1);
    const enemy=h.spawn(target.key,{def:target,pos:[12,10]});
    const skill=unit.skill;
    assert.ok(skill.activate('test',{free:true}));
    const damage=h.b.dealDamage({source:enemy,target:unit,amount:1000+unit.s.def,type:'phys'});
    assert.equal(damage,700);
    assert.equal(unit.elem.rampage,150);
    h.b.dealElementDamage({source:enemy,target:unit,amount:1000,element:'rampage'});
    assert.ok(unit.findBuff('rampageBurst'));
    assert.equal(unit.s.aspd,150);
    h.run(1.1);
    assert.ok(h.eventsOf('dmg').some(row=>row[1]===unit.id&&row[2]===100));
    assert.equal(h.b.errorCount,0);
  }
});

test('溯光星源 uses the fifth-tier Arcane/Swift profile, with spent-gold layers and native combat', t => {
  for (const card of forms('op_131')) {
    assert.deepEqual(card.bonds,['arcaneShip','swiftShip']);
    assert.equal(card.tier,5);
    const {match,player}=prep(t);
    player.bandId=null;
    const other=DATA.bonds.arcaneShip.visibleMembers.find(id=>id!==card.baseId && match.pool.has(id) &&
      DATA.chess[id].garrisonIds.every(key=>DATA.garrisons[key]?.eventType!=='SERVER_PREP_FIN'));
    assert.ok(other);
    give(match,player,other,'board',[8,3]);
    give(match,player,card.chessId,'board',[8,4]);
    assert.ok(player.bonds.arcaneShip.active);
    const layers=player.bonds.arcaneShip.layers;
    const before=player.round.spent;
    for(let i=0;i<3;i++) assert.equal(player.refresh().ok,true);
    assert.equal(player.round.spent-before,3);
    match.dispatch(player,'onPrepEnd',{round:match.round});
    assert.equal(player.bonds.arcaneShip.layers-layers,card.isGolden?4:2);
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:3}]});
    const enemy=h.spawn(target.key,{def:target,pos:[10,4]});
    h.step();
    const unit=h.unit(1);
    assert.equal(unit.skill.id,'skchr_halo2_3');
    assert.ok(unit.skill.activate('test',{free:true}));
    h.run(8);
    assert.ok(enemy.hp<enemy.s.maxHp);
    assert.equal(h.b.errorCount,0);
  }
});

test('菲莱 gains Sargon layers from actual casts only while the covenant is active', () => {
  for (const card of forms('op_052')) {
    for (const active of [true, false]) {
      const h = makeBattle({ units:[{chessId:card.chessId,row:10,col:3}],
        bonds:{sargonShip:{active,count:3,layers:20}} });
      h.step();
      assert.ok(h.unit(1).skill.activate('test',{free:true}));
      assert.equal(h.b.getPlayer('p1').bonds.sargonShip.layers, 20 + (active ? card.isGolden ? 12 : 6 : 0));
      assert.equal(h.b.errorCount,0);
    }
  }
});

test('逻各斯 and 遥 have distinct shop identities, native elite merges and working kits', t => {
  for (const id of ['op_124', 'op_125']) {
    const [normal, elite] = forms(id);
    assert.ok(!normal.isGolden && elite.isGolden);
    const match = makeMatch({ mode:'solo', seed:1 }).start();
    t.after(() => match.m.dispose());
    match.toPrep(1);
    const player = match.m.order[0];
    assert.ok(match.m.pool.has(normal.chessId));
    const originalLayers = player.bonds.arcaneShip?.layers ?? 0;
    for (let copy=0; copy<3; copy++) assert.ok(player.acquireChess(normal.chessId));
    assert.ok(player.allChess().some(piece => piece.id === elite.chessId));
    if (id === 'op_124') assert.ok(player.bonds.arcaneShip?.layers > originalLayers);
    assert.equal(match.m.errorCount,0);

    for (const card of [normal,elite]) {
      assert.equal(Object.values(DATA.chess).filter(row => row.identifier === card.identifier).length,1);
      const h = makeBattle({ units:[{chessId:card.chessId,row:10,col:3}],
        bonds:{arcaneShip:{active:true,count:3,layers:30},docShip:{active:true,count:2,layers:0},
          miraShip:{active:true,count:2,layers:0}} });
      const enemy = h.spawn(target.key,{def:target,pos:[10,4]});
      h.step();
      const unit = h.unit(1);
      assert.equal(unit.def.charId, card.charId);
      assert.ok(unit.kit);
      if (id === 'op_124') {
        assert.ok(unit.s.aspd >= unit.base.aspd + (card.isGolden ? 20 : 10));
        assert.ok(unit.skill.activate('test',{free:true}));
        h.run(4);
        assert.ok(enemy.hp < enemy.s.maxHp);
      } else {
        h.run(3);
        assert.ok(unit.findBuff('haruka:bubble'));
        h.b.dealDamage({source:unit,target:enemy,amount:5e6,type:'true'});
        assert.equal(h.b.getPlayer('p1').bonds.docShip.layers,card.isGolden ? 2 : 1);
        assert.equal(h.b.getPlayer('p1').bonds.miraShip.layers,0);
      }
      assert.equal(h.b.errorCount,0);
    }
  }
});

test('锏 attaches 终结斩 to each playable form', () => {
  for (const card of forms('op_122')) {
    const trait = card.garrisonIds.map(id => DATA.garrisons[id]).find(row => row.name === '终结斩');
    assert.equal(trait?.operatorTrait.elite,card.isGolden);
    assert.equal(trait.operatorTrait.charId,card.charId);
  }
});

test('the active six-member Kjerag covenant supplies cold wind to both evolution routes', t => {
  const members = DATA.bonds.kjeragShip.visibleMembers.slice(0,6);
  for (const routeId of ['legacy_rule_016','legacy_rule_017']) {
    const h = makeBattle({ players:[{playerId:'p1', units:members.map((chessId,i) => ({chessId,row:10,col:3+i})),
      bonds:{kjeragShip:{active:true,count:6,layers:300}},
      weishuResearchRoutes:[{routeId,bondId:'kjeragShip'}]}] });
    h.spawn(target.key,{def:target,pos:[12,10]});
    h.run(26);
    const gust = h.eventsOf('fx').find(event => event[1] === 'coldWind');
    assert.ok(gust, routeId);
    t.diagnostic(JSON.stringify({routeId,gust}));
    assert.equal(h.b.errorCount,0);
  }
});
