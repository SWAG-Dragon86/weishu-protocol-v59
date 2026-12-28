import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research'});
const engine = new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const { DATA, makeMatch, give, checkInvariants } = await import(new URL('test/match/harness.js',engine));
const { makeBattle, enemyRec } = await import(new URL('test/helpers/battleHarness.js',engine));
const { v54Weights }=await import(new URL('server/match/weishuV54.mjs',engine));
const { shopWeightScale }=await import(new URL('server/match/bondsMeta.js',engine));
const forms = id=>Object.values(DATA.chess).filter(card=>card.weishuRC1Id===id && !card.isHidden).sort((a,b)=>Number(a.isGolden)-Number(b.isGolden));

function prep(t,seed=20261127) {
  const h=makeMatch({mode:'solo',seed}).start();
  t.after(()=>h.m.dispose());
  h.toPrep(1);
  const player=h.m.order[0];
  player.bandId=null;
  return {match:h.m,player};
}

for (const [id,tier] of [['op_003',2],['op_020',3],['op_057',5],['op_064',3],['op_091',4],['op_100',5],['op_101',5],['op_132',1],['op_133',2],['op_134',2],['op_135',4],['op_136',5]]) {
  test(`${forms(id)[0].name}: tier ${tier}, native shop and elite merge`,t=>{
    const [normal,elite]=forms(id);
    assert.equal(normal.tier,tier);
    assert.equal(elite.tier,tier);
    // W's only covenant is intentionally banned in the original 20261127 sample.
    const {match,player}=prep(t,id==='op_135'?20261124:20261127);
    assert.ok(match.pool.has(normal.chessId));
    // Isolated purchase fixture: exercise the actual shop RNG, payments and merge.
    player.funds+=5000;
    player.shop.level=tier;
    let bought=0;
    let refreshes=0;
    while(bought<3 && refreshes<2000) {
      assert.equal(match.handle(player.playerId,{t:'g.refresh'}).ok,true);
      refreshes++;
      for(const [slot,offer] of player.shop.slots.entries()) {
        if(bought===3 || offer?.kind!=='chess' || offer.id!==normal.chessId || offer.sold) continue;
        const price=player.priceOf(offer), balance=player.funds;
        assert.equal(match.handle(player.playerId,{t:'g.buy',slot}).ok,true);
        assert.equal(balance-player.funds,price);
        bought++;
      }
    }
    assert.equal(bought,3);
    assert.ok(player.allChess().some(piece=>piece.id===elite.chessId && piece.poolCopies===3));
    checkInvariants(match);
    assert.equal(match.errorCount,0);
    t.diagnostic(`refreshes=${refreshes}`);
  });
}

test('new bonds appear on both forms and in the playable catalogue',()=>{
  for (const [id,bond] of [['op_101','soloShip'],['op_064','steadShip']]) {
    const [normal,elite]=forms(id);
    assert.ok(normal.bonds.includes(bond) && elite.bonds.includes(bond));
    assert.ok(DATA.bonds[bond].visibleMembers.includes(normal.chessId));
    assert.ok(DATA.bonds[bond].members.includes(normal.chessId));
  }
});

test('Irene: native ATK reader uses active Iberia layers and updates during battle',()=>{
  for(const card of forms('op_101')) {
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:4}],bonds:{iberiaShip:{active:true,count:3,layers:201}}});
    const unit=h.unit(1), gid=card.garrisonIds[0];
    const div=card.isGolden?1:2;
    assert.equal(unit.findBuff(`gar:${gid}`).mods.atkPct,Math.floor(201/div)*0.01);
    h.b.addLayers('p1','iberiaShip',3,'test');
    h.step(2);
    assert.equal(unit.findBuff(`gar:${gid}`).mods.atkPct,Math.floor(204/div)*0.01);
    assert.equal(h.b.errorCount,0);
  }
});

for (const where of ['hand','board']) {
  for(const elite of [false,true]) {
    test(`Lee: ${where}, ${elite?'elite':'normal'} funds are queued at prep end`,t=>{
      const {match,player}=prep(t);
      const card=forms('op_100')[Number(elite)];
      give(match,player,card.chessId,where,where==='board'?[10,4]:null);
      const before=player.pendingFunds;
      match.dispatch(player,'onPrepEnd',{round:match.round});
      assert.equal(player.pendingFunds-before,elite?2:1);
      assert.equal(match.errorCount,0);
    });
  }
}

test('Texas: physical/Arts weakness damage chooses lower resistance and sale no longer grants refreshes',t=>{
  for (const card of forms('op_003')) {
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:3}]});
    const unit=h.unit(1);
    h.step();
    for (const [def,type,expected] of [[enemyRec({key:'weak-phys',hp:10000,def:100,res:80,speed:0}),'arts',900],
      [enemyRec({key:'weak-arts',hp:10000,def:700,res:0,speed:0}),'phys',1000]]) {
      const enemy=h.spawn(def.key,{def,pos:[12,10]});
      assert.equal(h.b.dealDamage({source:unit,target:enemy,amount:1000,type}),expected);
    }
    assert.equal(h.b.errorCount,0);
    const {match,player}=prep(t);
    const piece=give(match,player,card.chessId);
    const before=player.shop.freeRefreshes;
    assert.equal(match.handle(player.playerId,{t:'g.sell',uid:piece.uid}).ok,true);
    assert.equal(player.shop.freeRefreshes,before);
  }
});

test('V2 economy digest, existing weights and tier VI price remain fixed',()=>{
  assert.equal(DATA.config.weishuEconomyV2.digest,'45a2f61fe09b53dfafba71eaadde0cfb0d1fe4da509f03bdb8256202942a4d1d');
  assert.deepEqual(DATA.config.weishuHumanPlaytest.shopWeights,{investor:0.6,activeMajor:1.25,sixMembers:1.6});
  for(const mode of Object.values(DATA.config.modes)) assert.equal(mode.economy.chessPrice[6].normal,3);
});


test('Doc: three restored identities use the requested bonds and native catalogue',()=>{
  for(const [id,name,bonds] of [['op_132','褐果',['docShip']],['op_133','赫默',['docShip']],['op_134','调香师',['deputShip','docShip']]]) {
    const [normal,elite]=forms(id);
    assert.equal(normal.name,name);
    for(const card of [normal,elite]) assert.deepEqual(card.bonds,bonds);
    for(const bond of bonds) {
      assert.ok(DATA.bonds[bond].visibleMembers.includes(normal.chessId));
      assert.ok(DATA.bonds[bond].members.includes(normal.chessId));
    }
  }
  assert.ok(!DATA.bonds.emptyShip.visibleMembers.includes('chess_char_2_14_a'));
  assert.equal(DATA.chess.chess_char_1_15_a.charId,'char_616_pithst');
  assert.deepEqual(DATA.chess.chess_char_1_10_a.bonds,['steadShip']);
});

test('Chestnut: normal/elite sale queues 1/2 next-round funds and uses the native healing kit',t=>{
  for(const card of forms('op_132')) {
    const {match,player}=prep(t);
    const piece=give(match,player,card.chessId);
    const before=player.pendingFunds;
    assert.equal(match.handle(player.playerId,{t:'g.sell',uid:piece.uid}).ok,true);
    assert.equal(player.pendingFunds-before,card.isGolden?2:1);
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:4},{chessId:'chess_char_1_10_a',row:10,col:5}]});
    h.b.on('battleStart',()=>{h.unit(1).atkCd=999;h.unit(2).hp=100;h.unit(2).elem.burn=1000;});
    h.step();
    const medic=h.unit(1), patient=h.unit(2);
    assert.equal(medic.skill.id,'skchr_chnut_1');
    medic.skill.gainSp(9999,'test');
    assert.ok(medic.skill.activate('test'));
    h.step();
    assert.ok(patient.hp>100);
    assert.ok(patient.elem.burn<1000);
    assert.equal(h.b.errorCount,0);
  }
});

test('Ordinary refresh prevents a full Doc row, preserves special refresh and frozen slots',t=>{
  const {match,player}=prep(t);
  player.shop.level=2;
  player.funds+=1000;
  const isDoc=id=>DATA.chess[id]?.bonds.includes('docShip');
  const {chess:count}=match.gd.shopSlots(player.shop.level);
  const rows=v54Weights(match.pool,{maxTier:player.shop.level,extra:player.diyRollEntries(),weightScale:shopWeightScale(match.gd,player)},player);
  const docIndex=rows.findIndex(row=>isDoc(row.id));
  assert.ok(docIndex>=0 && rows.some(row=>!isDoc(row.id)));
  const total=rows.reduce((sum,row)=>sum+row.weight,0);
  const forced=(rows.slice(0,docIndex).reduce((sum,row)=>sum+row.weight,0)+rows[docIndex].weight/2)/total;
  const original=match.rngShop;
  match.rngShop=()=>forced;
  t.after(()=>{match.rngShop=original;});
  const offers=()=>player.shop.slots.slice(0,count);
  const fullDoc=()=>offers().every(offer=>offer && isDoc(offer.id));
  const funds=player.funds;
  player.shop.freeRefreshes=0;
  assert.equal(match.handle(player.playerId,{t:'g.refresh'}).ok,true);
  assert.equal(player.funds,funds-match.gd.refreshPrice);
  assert.equal(offers().filter(offer=>offer && isDoc(offer.id)).length,count-1);
  assert.ok(offers().every(offer=>offer?.kind==='chess'));
  player.shop.bondRefresh=[{bond:'docShip',count}];
  assert.equal(match.handle(player.playerId,{t:'g.refresh'}).ok,true);
  assert.ok(fullDoc());
  assert.equal(player.shop.bondRefresh,undefined);
  assert.equal(match.handle(player.playerId,{t:'g.freeze'}).ok,true);
  player.rollShop({keepFrozen:true});
  assert.ok(fullDoc(),'all frozen special offers survive the round boundary');
  assert.equal(match.handle(player.playerId,{t:'g.refresh'}).ok,true);
  assert.ok(!fullDoc());
  player.rollShop({specialRefresh:true});
  assert.ok(fullDoc(),'special command may draw all Doc');
  match.rngShop=original;
  for(let i=0;i<250;i++) {
    assert.equal(match.handle(player.playerId,{t:'g.refresh'}).ok,true);
    assert.ok(!fullDoc());
  }
  assert.equal(match.errorCount,0);
  checkInvariants(match);
});


test('W: tier IV swift layers and Saria copies the original preparation trait',t=>{
  for(const elite of [false,true]){
    const {match,player}=prep(t,20261124);
    const w=forms('op_135')[Number(elite)],saria=forms('op_136')[Number(elite)];
    assert.deepEqual(w.bonds,['swiftShip']);
    give(match,player,w.chessId,'board',[10,5]);
    assert.ok(!player.bonds.swiftShip?.active);
    const initial=player.layers.swiftShip??0;
    match.dispatch(player,'onPrepEnd',{round:match.round});
    assert.equal(player.layers.swiftShip??0,initial);
    give(match,player,forms('op_036')[0].chessId,'board',[9,4]);
    give(match,player,saria.chessId,'board',[10,4]);
    assert.ok(player.bonds.swiftShip.active);
    const before=player.layers.swiftShip??0;
    match.dispatch(player,'onPrepEnd',{round:match.round});
    assert.equal((player.layers.swiftShip??0)-before,elite?48:24);
    assert.equal(match.errorCount,0);
  }
});

test('W native mines resolve with correct remapped owner and actual damage',()=>{
  for(const card of forms('op_135')){
    const h=makeBattle({units:[{chessId:card.chessId,row:10,col:4}],autoFinish:false,seed:7});
    h.step();
    const w=h.unit(1);
    assert.equal(w.skill.id,'skchr_cqbw_2');
    const target=h.spawn('mine-target',{def:enemyRec({key:'mine-target',hp:100000,atk:0,def:0,speed:0}),pos:[10,5]});
    w.skill.gainSp(9999,'test');
    const hp=target.hp;
    h.run(5);
    assert.ok(target.hp<hp);
    assert.ok(h.b.units.some(u=>u.kind==='token'&&u.defId==='token_10008_cqbw_box'&&u.ownerUnit===w));
    assert.equal(h.b.errorCount,0);
  }
});

test('Stacking specialists keep their original combat panels and native traits, and Santalla is retired',t=>{
  const {match,player}=prep(t);
  for(const [id,normal,elite] of [['op_090',{atk:499},{atk:608}],['op_136',{maxHp:2268,atk:388,def:514},{maxHp:3003,atk:502,def:586}]]){
    for(const [index,card] of forms(id).entries()) for(const [key,value] of Object.entries(index?elite:normal)) assert.equal(card.stats[key],value);
    assert.ok(match.pool.has(forms(id)[0].chessId));
  }
  for(const form of ['a','b']){const id='chess_char_5_21_'+form;assert.equal(DATA.chess[id].visible,false);assert.equal(DATA.chess[id].isHidden,true);assert.ok(!match.pool.has(id));}
  const operator=forms('op_090')[0];
  give(match,player,operator.chessId,'board',[9,3]);
  assert.ok(player.bonds.investShip.active);
  const before=player.layers.victoriaShip??0;
  assert.ok(player.acquireChess(forms('op_005')[0].chessId,{source:'test-investor'}));
  assert.equal((player.layers.victoriaShip??0)-before,4);
  assert.equal(match.errorCount,0);
});


test('Saria uses Stalwart and Cooperation, holds two enemies and heals her teammate',()=>{
  for(const saria of forms('op_136')){
    const ally=forms('op_064')[Number(saria.isGolden)];
    const mirror=forms('op_130')[Number(saria.isGolden)];
    assert.deepEqual(saria.bonds,['steadShip','emptyShip']);
    assert.ok(DATA.bonds.emptyShip.visibleMembers.includes(saria.baseId));
    assert.ok(!DATA.bonds.soloShip.visibleMembers.includes(saria.baseId));
    const enemy=enemyRec({key:'pressure',hp:1e8,atk:650,def:300,speed:0,bat:1.5});
    const h=makeBattle({units:[{chessId:saria.chessId,row:9,col:5},{chessId:ally.chessId,row:9,col:4},{chessId:mirror.chessId,row:12,col:2}],
      defs:{enemies:{pressure:enemy}},enemies:[{key:'pressure',pos:[9,5]},{key:'pressure',pos:[9,5]}],
      bonds:{steadShip:{active:true,count:2,tier:1,layers:0},emptyShip:{active:true,count:2,tier:1,layers:0}},autoFinish:false,seed:7});
    h.step();const unit=h.unit(1),patient=h.unit(2);patient.hp=100;
    let healed=0;
    h.b.on('heal',c=>{if(c.source===unit&&c.target===patient) healed+=c.amount;},{priority:-1000});
    h.run(60);
    assert.ok(unit.alive&&unit.blocking.length===2);
    assert.ok(healed>0);
    assert.ok(patient.hp>=patient.s.maxHp*0.75);
    for(const [type,amount] of [['phys',1000+unit.s.def],['arts',1000/(1-unit.s.res/100)]]){
      unit.hp=unit.s.maxHp;
      h.b.dealDamage({source:null,target:unit,amount,type});
      assert.ok(Math.abs(unit.s.maxHp-unit.hp-800)<1e-6,type);
    }
    assert.equal(h.b.errorCount,0);
  }
});
