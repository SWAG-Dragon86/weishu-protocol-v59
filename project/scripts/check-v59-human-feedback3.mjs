import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.SP_WEISHU_V54 = '1';
process.env.SP_WEISHU_V57 = '1';
process.env.SP_WEISHU_V58 = '1';
process.env.SP_WEISHU_V59_ROUTES = 'research';
const engine = new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/', import.meta.url);
const load = relative => import(new URL(relative, engine));
const { DATA, makeMatch, give } = await load('test/match/harness.js');
const { makeBattle, enemyRec } = await load('test/helpers/battleHarness.js');
const { GameData } = await load('server/match/gamedata.js');
const { shopWeightScale } = await load('server/match/bondsMeta.js');
const { v54Weights } = await load('server/match/weishuV54.mjs');
const { generateDraft } = await load('server/match/choices.js');
const { createRng } = await load('server/sim/rng.js');
const { getData: originalData } = await import('../Stronghold-Protocol/server/data.js');
const angel2 = Object.values(DATA.chess).find(card => card.weishuRC1Id === 'op_113' && !card.isGolden);

function prep(t) {
  const h = makeMatch({ mode:'solo', difficulty:'NORMAL', seed:1 }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1);
  return { match:h.m, player:h.m.order[0] };
}

test('终末狙击 uses native ammo at every layer while 炽天弹幕 still stacks', t => {
  const samples = [];
  for (const layers of [200, 445, 1001, 10000]) {
    const cast = routeId => {
      const paused = routeId === 'paused';
      const battle = makeBattle({ players:[{
        playerId:'p1', seat:0, side:'L', colOffset:0,
        units:[{ uid:1, chessId:angel2.chessId, row:10, col:3, skillIndex:2 },
          { uid:2, chessId:'chess_char_6_19_a', row:10, col:4 }],
        bonds:routeId ? { lateranoShip:{ active:true, count:paused ? 5 : 6, tier:paused ? 1 : 2, layers } } : {},
        ...(paused ? { weishuSuppressLateranoAmmo:true } : routeId ? { weishuResearchRoutes:[{ routeId, bondId:'lateranoShip' }] } : {}),
      }] });
      battle.step();
      const unit = battle.unit(1);
      assert.equal(unit.skill.kind, 'ammo');
      if (unit.skill.active) unit.skill.end('recast for test');
      assert.ok(unit.skill.activate('test', { free:true }));
      assert.equal(battle.b.errorCount,0);
      return unit;
    };
    const [sniper, salvo, paused, control] = ['legacy_rule_013', 'legacy_rule_012', 'paused', null].map(cast);
    assert.ok(sniper.findBuff('custom:laterano:overrule'));
    assert.ok(salvo.findBuff('custom:laterano:salvo'));
    assert.ok(control.skill.ammoMax >= control.skill.ammo, 'the skill can grant bonus ammo itself');
    assert.equal(sniper.skill.ammoMax, control.skill.ammoMax);
    assert.equal(paused.skill.ammoMax, control.skill.ammoMax);
    assert.ok(salvo.skill.ammoMax > control.skill.ammoMax);
    sniper.skill.battle.emit('ammoUsed', { unit:sniper });
    assert.ok(sniper.findBuff('bond:laterano:ammo'), 'six-member ATK scaling still applies');
    samples.push({ layers, sniper:sniper.skill.ammoMax, paused:paused.skill.ammoMax, salvo:salvo.skill.ammoMax });
  }
  t.diagnostic(JSON.stringify(samples));
});

test('the native route choice sends the ammo override even after dropping below six members', t => {
  const { match, player } = prep(t);
  const ids = match.gd.bond('lateranoShip').visibleMembers.filter(id => match.pool.has(id)).slice(0,6);
  assert.equal(ids.length,6);
  ids.forEach((id,i) => give(match, player, id, 'board', [7,i]));
  assert.equal(player.addLayers('lateranoShip',445),445);
  assert.deepEqual(match.handle(player.playerId, { t:'g.weishu.route', routeId:'legacy_rule_013' }).ok,true);
  const active = player.battleInput();
  assert.ok(active.weishuSuppressLateranoAmmo);
  assert.equal(active.weishuResearchRoutes.find(route => route.bondId==='lateranoShip').routeId,'legacy_rule_013');
  const [last] = [...player.board.keys()].slice(-1);
  player.board.delete(last);
  player.recompute();
  const paused = player.battleInput();
  assert.equal(paused.weishuResearchRoutes?.some(route => route.bondId==='lateranoShip') ?? false,false);
  assert.ok(paused.weishuSuppressLateranoAmmo);
});

test('奇迹 applies exactly 10% to the current paid refresh and never gains layers', t => {
  const { match, player } = prep(t);
  const ids = match.gd.bond('miraShip').visibleMembers.filter(id => match.pool.has(id)).slice(0,2);
  assert.equal(ids.length,2);
  let roll = 0;
  let rolled = 0;
  match.rngMeta = Object.assign(() => { rolled++; return roll; }, match.rngMeta);
  player.shop.freeRefreshes = 0;
  const price = match.gd.refreshPrice;
  const funds = player.funds;
  assert.deepEqual(player.refresh(),{ok:true});
  assert.equal(player.funds,funds-price);
  assert.equal(rolled,0);
  ids.forEach(id => give(match, player, id));
  assert.ok(player.bonds.miraShip.active);
  assert.equal(DATA.bonds.miraShip.noStack,true);
  assert.equal(player.addLayers('miraShip',1000),0);
  assert.equal(player.bonds.miraShip.layers,0);
  roll = 0.099;
  assert.deepEqual(player.refresh(),{ok:true});
  assert.equal(player.funds,funds-price);
  assert.equal(player.shop.freeRefreshes,0);
  assert.equal(rolled,1);
  roll = 0.1;
  assert.deepEqual(player.refresh(),{ok:true});
  assert.equal(player.funds,funds-2*price);
  assert.equal(rolled,2);
  player.shop.freeRefreshes = 1;
  assert.deepEqual(player.refresh(),{ok:true});
  assert.equal(player.funds,funds-2*price);
  assert.equal(player.shop.freeRefreshes,0);
  assert.equal(rolled,2);
  const battle = makeBattle({ bonds:{ miraShip:{ active:true, count:2, layers:0 } } });
  assert.equal(battle.b.addLayers('p1','miraShip',100),0);
  assert.equal(battle.b.addTempLayers('p1','miraShip',100),0);
  assert.equal(match.errorCount,0);
});

test('能天使 queues one fund per acquisition in both forms and pays it in the next prep', t => {
  const { match, player } = prep(t);
  const forms = Object.values(DATA.chess).filter(card => card.weishuRC1Id === 'op_050');
  assert.equal(forms.length,2);
  for (const card of forms) {
    const funds = player.funds;
    const pending = player.pendingFunds;
    assert.ok(player.acquireChess(card.chessId));
    assert.equal(player.funds,funds);
    assert.equal(player.pendingFunds,pending+1);
  }
  const funds = player.funds;
  match.startRound(2);
  assert.equal(player.funds-funds,match.gd.income(2)+2);
  assert.equal(player.pendingFunds,0);
});

test('异客 uses the regulation reward pool when deployed as a new prep opens', t => {
  const pool = DATA.choices.pools.pool_equip_pasngr;
  const names = ['盟约之币','萨尔贡浓茶','拟态物质'];
  assert.deepEqual(pool.weighted.map(([id, weight])=>[DATA.items[id].name,weight]),
    [[names[0],45],[names[1],45],[names[2],10]]);
  assert.equal(DATA.items[pool.weighted[2][0]].tier,5);
  const forms = Object.values(DATA.chess).filter(card=>card.weishuRC1Id==='op_060');
  assert.equal(forms.length,2);
  for (const [elite, where, rolls, expected] of [
    [false,'board',[0.1],[names[0]]], [false,'board',[0.5],[names[1]]], [false,'board',[0.99],[names[2]]],
    [true,'board',[0.5,0.99],[names[1],names[2]]], [false,'hand',[],[]], [true,'hand',[],[]],
  ]) {
    const {match,player} = prep(t);
    const card = forms.find(form=>form.isGolden===elite);
    assert.deepEqual(card.bonds,['sargonShip','arcaneShip']);
    const loot = () => [...player.hand,...player.temp].filter(piece=>piece?.kind==='item');
    const existing = new Set(loot().map(piece=>piece.uid));
    give(match,player,card.chessId,where,where==='board' ? [7,3] : null);
    assert.deepEqual(loot().filter(piece=>!existing.has(piece.uid)),[]);
    const rng = rolls.slice();
    match.rngMeta = Object.assign(() => {
      assert.ok(rng.length,'unexpected draw');
      return rng.shift();
    },match.rngMeta);
    match.enterPrep();
    assert.deepEqual(loot().filter(piece=>!existing.has(piece.uid)).map(piece=>DATA.items[piece.id].name).sort(),expected.slice().sort());
    assert.deepEqual(rng,[]);
    assert.equal(match.errorCount,0);
  }
});

test('车尔尼、奥尔佳 receive the equipment named in their traits', t => {
  for (const [id,name] of [['op_054','莱塔尼亚小鼓'],['op_039','乌萨斯呼吸器']]) {
    for (const card of Object.values(DATA.chess).filter(row=>row.weishuRC1Id===id)) {
      const {player,match} = prep(t);
      const loot = () => [...player.hand,...player.temp].filter(piece=>piece?.kind==='item');
      const existing = new Set(loot().map(piece=>piece.uid));
      const merges = player.stats.itemMerges;
      assert.ok(player.acquireChess(card.chessId));
      const granted = loot().filter(piece=>!existing.has(piece.uid)).map(piece=>DATA.items[piece.id]);
      assert.deepEqual(granted.map(item=>[item.name,item.isGolden]),[[name,card.isGolden]],card.name);
      assert.equal(player.stats.itemMerges-merges,card.isGolden?1:0,card.name);
      assert.equal(match.errorCount,0);
    }
  }
});

test('终极模拟 scales native enemies from the first wave through endless', t => {
  const original = originalData().config.modes;
  const modes = Object.fromEntries(Object.entries(DATA.config.modes).map(([id, mode])=>[id,{ ...mode,
    enemyScale:original[id].enemyScale, bossHpScale:original[id].bossHpScale, weishuEndlessGrowth:undefined,
  }]));
  const control = { ...DATA, config:{ ...DATA.config, modes } };
  const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
  for (const mode of ['solo','coop']) {
    const options = { mode, difficulty:'ABYSS', humans:mode==='coop'?4:1, seed:1 };
    const old = makeMatch({ ...options, data:control }).start();
    const revised = makeMatch(options).start();
    for (const h of [old,revised]) { t.after(()=>h.m.dispose()); h.toPrep(1); }
    for (const [round,hp,atk] of [[1,1.1,1.1],[4,1.25,1.15],[9,1.5,1.2],[13,1.5,1.2]]) {
      const enemy = h => {
        if (round!==1) h.m.startRound(round);
        const battle = h.m._normalBattle(h.m.order[0]);
        for (let i=0; i<400 && !battle.enemies.length; i++) battle.step();
        assert.ok(battle.enemies.length,`native round ${round}`);
        return battle.enemies[0];
      };
      const a = enemy(old), b = enemy(revised);
      assert.equal(b.defId,a.defId);
      close(b.s.maxHp,a.s.maxHp*hp);
      close(b.s.atk,a.s.atk*atk);
    }
    const scale = revised.m.gd.enemyScale(15);
    close(revised.m.gd.enemyScale(16).hpMul,scale.hpMul);
    close(revised.m.gd.enemyScale(22).hpMul,scale.hpMul*1.12);
    close(revised.m.gd.enemyScale(29).atkMul,scale.atkMul*1.10);
  }
  for (const [id, mode] of Object.entries(DATA.config.modes)) {
    if (mode.difficulty!=='ABYSS') {
      assert.deepEqual(mode.enemyScale,original[id].enemyScale,id);
      assert.deepEqual(mode.bossHpScale,original[id].bossHpScale,id);
    }
  }
});

test('终极模拟 creates one enlarged shared pool for four live boss seats', t => {
  for (const scenario of [{ round:14, hidden:false, id:'boss_2', total:18_000_000 },
    { round:15, hidden:true, id:'boss_9', total:23_700_000 }]) {
    const h = makeMatch({ mode:'coop', difficulty:'ABYSS', humans:4, seed:1 }).start();
    t.after(()=>h.m.dispose());
    h.toPrep(1);
    if (scenario.hidden) h.m.hiddenBossId = scenario.id;
    else h.m.bossId = scenario.id;
    h.m.startRound(scenario.round);
    h.m.startFinalAssault(scenario.hidden);
    assert.equal(h.m.bossPool.maxHp,scenario.total);
    assert.equal(h.m.fields.flatMap(f=>f.players).length,4);
    assert.ok(h.m.fields.every(f=>f.battle.opts.sharedBoss===h.m.bossPool));
    assert.equal(h.m.errorCount,0);
  }
});

test('投资人的获得效果只在场上激活，收回整备区立即恢复为一次', t => {
  const {match,player} = prep(t);
  const id = [...match.pool.entries.keys()].find(key => match.gd.chess(key).bonds.includes('investShip'));
  assert.ok(id);
  const piece = give(match,player,id);
  const repeat = () => match.dispatcher.investRepeat(player);
  const exusiai = Object.values(DATA.chess).find(card => card.weishuRC1Id === 'op_050' && !card.isGolden);
  const gain = expected => {
    const before = player.pendingFunds;
    assert.ok(player.acquireChess(exusiai.chessId));
    assert.equal(player.pendingFunds-before,expected);
  };
  assert.equal(repeat(),1);
  assert.equal(player.bonds.investShip.count,0);
  gain(1);
  const slot = player.hand.indexOf(piece);
  player.hand[slot] = null;
  player.board.set('10,3',piece);
  player.recompute();
  assert.equal(repeat(),2);
  gain(2);
  player.board.delete('10,3');
  player.hand[slot] = piece;
  player.recompute();
  assert.equal(repeat(),1);
});

test('原生商店只提高本席激活大盟约的出现权重，六名不同成员时进一步提升', t => {
  const h = makeMatch({mode:'coop',difficulty:'NORMAL',humans:4,seed:6}).start();
  t.after(() => h.m.dispose());
  h.toPrep(1);
  const match = h.m;
  const [player,other] = match.order;
  const records = [...match.pool.entries.keys()].map(id => match.gd.chess(id));
  const investor = records.find(row => row.bonds.includes('investShip'));
  const bondId = Object.keys(match.gd.raw.config.weishuRC1.bonds).find(id =>
    records.filter(row => row.bonds.includes(id) && !row.bonds.includes('investShip')).length >= 7);
  const members = records.filter(row => row.bonds.includes(bondId) && !row.bonds.includes('investShip'));
  const target = members[6].chessId;
  const weight = () => {
    let opts;
    const roll = match.pool.roll;
    match.pool.roll = function(rng,options) { opts = options; return roll.call(this,rng,options); };
    try { player._rollChessSlot(); } finally { match.pool.roll = roll; }
    return opts.weightScale;
  };
  assert.equal(weight()(target),1);
  assert.equal(weight()(investor.chessId),0.6);
  give(match,player,members[6].chessId,'hand');
  for (let i=0;i<3;i++) give(match,player,members[i].chessId,'board',[10,3+i]);
  assert.equal(weight()(target),1.25);
  for (let i=3;i<5;i++) give(match,player,members[i].chessId,'board',[10,3+i]);
  give(match,player,members[0].chessId,'board',[11,3]);
  assert.equal(weight()(target),1.25);
  give(match,player,members[5].chessId,'board',[11,4]);
  const scale = weight();
  assert.equal(scale(target),1.6);
  assert.equal(shopWeightScale(match.gd,other)(target),1);
  const row = options => v54Weights(match.pool,options).find(entry => entry.id === target);
  assert.equal(row({maxTier:6,weightScale:scale}).weight,row({maxTier:6}).weight*1.6);
  assert.equal(row({maxTier:0,weightScale:scale}),undefined);
});

test('塔露拉 S3 的火雨跟随原生火浪，命中与落空的波次都正确结束', () => {
  const card = Object.values(DATA.chess).find(row => row.charId === 'char_4247_oxi' && row.isGolden);
  assert.ok(card);
  const h = makeBattle({
    units:[{uid:1,chessId:card.chessId,row:10,col:5,dir:'RIGHT',skillIndex:2}],
    defs:{enemies:{enemy_fire_wave_dummy:enemyRec({key:'enemy_fire_wave_dummy',hp:1e8,atk:0,speed:0})}},
    hooks:['damaged'],captureNoisy:true,autoFinish:false,timeLimit:80,
  });
  h.step();
  const unit = h.unit(1);
  assert.equal(unit.skill.id,'skchr_oxi_3');
  const target = h.spawn('enemy_fire_wave_dummy',{pos:[10,6]});
  unit.skill.gainSp(999);
  assert.ok(h.runUntil(() => unit.skill.active, 3));
  h.run(65);
  const started = new Map();
  const finished = new Set();
  let hits = 0, misses = 0;
  for (const [,kind,x,y,params] of h.eventsOf('fx')) {
    if (kind === 'oxiWaveStart') {
      assert.ok(!started.has(params.shot));
      assert.ok(params.speed > 0 && params.duration > 0);
      started.set(params.shot,{x,y,...params});
    } else if (kind === 'oxiWaveEnd' || (kind === 'blast' && params.skill === 'oxi:heatwave')) {
      assert.ok(started.has(params.shot) && !finished.has(params.shot));
      finished.add(params.shot);
      if (kind === 'blast') {
        assert.deepEqual([x,y],[target.x,target.y]);
        hits++;
      } else misses++;
    }
  }
  assert.ok(hits > 0 && misses > 0);
  assert.equal(started.size,finished.size);
  assert.ok(h.hooksOf('damaged').some(event => event.source === unit && event.target === target && event.dmg.tags.includes('oxi:heatwave')));
  assert.equal(h.b.errorCount,0);
});

test('移动领袖走到楼梯后离场，再从出怪口以原实体返回', () => {
  for (const [bossId,kind] of [['boss_2','boss'],['boss_5','boss'],['boss_9','hidden']]) {
    const record=DATA.bosses[bossId];
    for (const stageId of ['act2autochess_m01','act2autochess_m02','act2autochess_m03','act2autochess_m04']) {
      const template=record.templates.mode_single_normal.template;
      const wave=DATA.waves[template];
      const spawn=wave.spawns.find(row=>(row.enemyKey??row.key)===record.enemyKey);
      assert.ok(spawn,bossId);
      const h=makeBattle({kind,stageId,autoFinish:false,timeLimit:400,waveTemplate:{...wave,spawns:[{...spawn,time:0,tag:'boss'}]},
        setup:battle=>{battle.opts.waveId=template;}});
      h.step();
      const leader=h.enemies().find(enemy=>enemy.isBoss);
      assert.ok(leader,bossId);
      const [line]=h.b.snapshot().weishuBossRoutes;
      assert.ok(line,bossId+' '+stageId);
      assert.equal(line.id,leader.id);
      assert.deepEqual(line.points[0],[10,5]);
      assert.deepEqual(line.points.at(-1),[3,1]);
      assert.ok(line.points.length>2);
      h.runUntil(()=>leader.hidden,360);
      assert.ok(leader.hidden,bossId+' '+stageId);
      assert.deepEqual([leader.y,leader.x],line.stairs);
      const entered=h.b.tickCount;
      h.step(2);
      assert.ok(leader.hidden);
      h.step();
      assert.ok(leader.alive&&!leader.hidden);
      assert.equal(h.b.tickCount-entered,3);
      assert.ok(Math.hypot(leader.y-line.entrance[0],leader.x-line.entrance[1])<0.1);
      assert.equal(h.b.snapshot().weishuBossRoutes[0].id,line.id);
      assert.ok(!h.hooksOf('enemyLeak').length);
      assert.equal(h.b.errorCount,0);
    }
    const template=record.templates.mode_multi_normal.template;
    const players=['L','R'].map((side,seat)=>({playerId:'p'+seat,side,seat,units:[]}));
    const pair=makeBattle({kind,stageId:'act2autochess_m04',players,waveTemplate:template,autoFinish:false,
      setup:battle=>{battle.opts.waveId=template;}});
    pair.run(12);
    const routes=pair.b.snapshot().weishuBossRoutes;
    assert.deepEqual(routes.map(line=>line.stairs[1]).sort((a,b)=>a-b),[3,17]);
    assert.ok(routes.every(line=>line.entrance[0]===5&&line.entrance[1]===10));
  }
});

test('悬赏移除枯朽萃聚使徒，单人和四人仍能抽满不同的悬赏', t => {
  const enemy = 'enemy_1321_wdarft';
  const effect = 'enemyeffect_10_8';
  assert.equal(DATA.enemies[enemy],undefined);
  assert.equal(DATA.effects[effect],undefined);
  const before = originalData().choices.cards.bounty;
  assert.equal(before.find(card=>card.effectId===effect).enemyKey,enemy);
  assert.deepEqual(DATA.choices.cards.bounty,before.filter(card=>card.effectId!==effect));
  const hunter = DATA.choices.bountyDrafts.hunter;
  assert.ok(!hunter.rule.cards.includes(effect));
  for (const group of hunter.groups) {
    assert.ok(!group.cards.includes(effect));
    assert.equal(group.weights.length,group.cards.length);
    assert.equal(group.cards.length+(group.open??0),hunter.rule.size);
  }
  for (const mode of ['mode_single_abyss','mode_multi_abyss']) {
    const gd = new GameData(DATA,mode);
    let drafts = 0;
    for (let seed=1;seed<=512;seed++) {
      const draft = generateDraft(gd,createRng(seed),11,{stageId:'act2autochess_m01'});
      if (draft?.family!=='bounty') continue;
      drafts++;
      const ids = draft.cards.map(card=>card.id);
      assert.equal(ids.length,gd.isSolo?3:6);
      assert.equal(new Set(ids).size,ids.length);
      assert.ok(draft.cards.every(card=>card.id!==effect && card.enemyKey!==enemy && gd.enemy(card.enemyKey)));
    }
    assert.ok(drafts>0);
    t.diagnostic(JSON.stringify({mode,drafts}));
  }
});

test('已确认的干员盟约应用到普通、精锐及盟约名录', () => {
  const expected = {
    莎草:['sargonShip','docShip'], 仇白:['yanShip','skillfulShip'],
    流明:['iberiaShip','docShip'], 佩佩:['sargonShip','skillfulShip'],
    地灵:['lethaniaShip','soloShip'], 卡涅利安:['lethaniaShip','swiftShip'], 史尔特尔:['raidShip','indomShip'],
    折桠:['ursusShip','steadShip','indomShip'], 艾丝黛尔:['sargonShip','soloShip'], 野鬃:['kazimierzShip','deputShip'],
    伺夜:['siracusaShip','miraShip'], 初雪:['kjeragShip','swiftShip'], 斯卡蒂:['egirShip','steadShip','raidShip'],
    深巡:['egirShip','steadShip'], 空弦:['lateranoShip','preciShip'], 耶拉:['kjeragShip','miraShip'],
    异客:['sargonShip','arcaneShip'], 森蚺:['sargonShip','indomShip'], 灵知:['kjeragShip','swiftShip'],
    凛御银灰:['kjeragShip','skillfulShip'], 焰尾:['kazimierzShip','swiftShip'], 纯烬艾雅法拉:['lethaniaShip','docShip'],
    铃兰:['siracusaShip','emptyShip'], 引星棘刺:['iberiaShip','swiftShip','miraShip'],
    浊心斯卡蒂:['egirShip','docShip'], 烛煌:['yanShip','swiftShip'],
  };
  for (const [name, bonds] of Object.entries(expected)) {
    const forms = Object.values(DATA.chess).filter(card => card.weishuRC1Id && card.name===name);
    assert.equal(forms.length,2,name);
    for (const form of forms) assert.deepEqual(form.bonds,bonds,name);
    const base = forms.find(form => !form.isGolden).chessId;
    for (const [id, record] of Object.entries(DATA.bonds)) {
      assert.equal(record.visibleMembers.includes(base),bonds.includes(id),`${name} / ${record.name}`);
    }
  }
});
