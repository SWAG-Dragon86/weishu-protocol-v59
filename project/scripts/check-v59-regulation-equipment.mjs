import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

const engine=new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/',import.meta.url);
const load=relative=>import(new URL(relative,engine));
const { DATA,makeMatch,checkInvariants }=await load('test/match/harness.js');
const { makeBattle,enemyRec,chessRec }=await load('test/helpers/battleHarness.js');
const { getVersionData }=await load('server/data.js');
const { hasBattleEffect,installItem,itemGrants,install:installItems }=await load('server/sim/content/items/battle.js');

const records=Object.values(DATA.items);
const lookup=(name,elite=false)=>records.find(row=>row.name===name && row.isGolden===elite) ??
  records.find(row=>row.name===name);
const regulation=getVersionData('act3autochess@V3_1');
const settings=DATA.config.weishuHumanPlaytest.regulationEquipment;
const carrier='chess_char_6_19_a';
const pairs=[
  ['天马之枪','天马之盔','天马之耀'],
  ['驱逐者警棍','驱逐者瓦斯','驱逐者防暴装备'],
  ['不退者之盾','不退者力场','不退者卫护系统'],
  ['动能单手弩','动能加速器','动能轰击弩'],
  ['汲取者之喙','汲取者之心','汲取者之镰'],
];

function prep(t) {
  const h=makeMatch({mode:'solo',seed:6}).start();
  t.after(()=>h.m.dispose());
  h.toPrep(1);
  return {m:h.m,p:h.m.order[0]};
}

test('all 70 regulation identities resolve to their own values, icons and linked variants', t=>{
  const {m}=prep(t);
  const reference=Object.values(regulation.items);
  assert.equal(new Set(reference.map(row=>row.name)).size,70);
  assert.equal(settings.missing.length,32);
  const ids=new Map(records.filter(row=>row.regulationId).map(row=>[row.regulationId,row.id]));
  for(const row of reference) {
    const item=DATA.items[ids.get(row.id)];
    assert.equal(item.name,row.name);
    assert.equal(item.price,row.price);
    assert.equal(item.tier,row.tier);
    assert.equal(item.effectId,row.effectId);
    assert.deepEqual(item.buffs.map(b=>b.bb),row.buffs.map(b=>b.bb),item.name);
    for(const key of ['baseId','upgradeChessId','fuseWith','fuseResult']) {
      if(row[key])assert.equal(item[key],ids.get(row[key]),item.name+' '+key);
    }
    const url=DATA.assets.items[item.iconId];
    assert.ok(url&&existsSync(new URL('public'+url,engine)),item.name+' icon');
    if(!item.isGolden && !item.shopExcluded && !item.hideInShop) assert.ok(m.gd.shopItemsByTier[item.tier].includes(item.id),item.name);
  }
  const legacy=['骑士戒律','耶拉冈德之泪','蒸汽之心','黄沙罗盘','突变细胞'];
  assert.ok(legacy.every(name=>lookup(name)));
  assert.equal(DATA.items[DATA.config.weishuHumanPlaytest.endlessEntryItem].name,'人事部文档');
});

for(const [first,second,result] of pairs) test(first+' and '+second+' fuse into '+result,t=>{
  const {m,p}=prep(t);
  const a=lookup(first).id,b=lookup(second).id,c=lookup(result).id;
  const u=p.acquireChess(carrier);
  const firstItem=p.acquireItem(a);
  assert.deepEqual(p.equip(firstItem.uid,u.uid),{ok:true});
  const product=p.acquireItem(b);
  assert.equal(product.id,c);
  assert.equal(p.find(firstItem.uid),null);
  assert.equal(p.temp.filter(item=>item?.id===b || item?.id===a).length,0);
  assert.deepEqual(p.equip(product.uid,u.uid),{ok:true});
  assert.deepEqual(u.items.map(item=>item.id),[c]);
  const other=p.acquireItem(lookup('坚守盾牌').id);
  assert.deepEqual(p.equip(other.uid,u.uid),{ok:true});
  assert.deepEqual(u.items.map(item=>item.id),[c,other.id]);
  assert.equal(p.stats.itemMerges,1);
  checkInvariants(m);
});

test('an existing advanced Pegasus component uses the same fusion recipe',t=>{
  const {p}=prep(t);
  const helm=p.acquireItem('chess_item_5_09_e_b');
  assert.ok(helm);
  const result=p.acquireItem(lookup('天马之枪').id);
  assert.equal(result.id,lookup('天马之耀').id);
  assert.equal(p.find(helm.uid),null);
});

test('every new combat item binds to its native runtime, and prep-only equipment binds its own phase',t=>{
  const {m,p}=prep(t);
  for(const item of records.filter(row=>settings.missing.includes(row.name))) {
    if(!hasBattleEffect(item)) {
      const key=item.id.replace(/_[ab]$/,'');
      assert.ok(m.registry.has('item:'+key),item.name+' prep handler');
      continue;
    }
    const h=makeBattle({units:[{chessId:carrier,row:10,col:3,items:[item.id]}]});
    h.step();
    const unit=h.unit(1);
    assert.ok(itemGrants(h.b,unit).some(row=>row.id===item.id),item.name);
    const def=enemyRec({key:'equipment-target',hp:100000,atk:0,speed:0});
    const e=h.spawn(def.key,{def,pos:[10,4]});
    h.b.dealDamage({source:unit,target:e,amount:600,type:'phys',isAttack:true});
    h.run(2);
    assert.equal(h.b.errorCount,0,item.name);
    assert.ok(unit.s.maxHp>0 && Number.isFinite(unit.s.atk),item.name);
  }
  const op=p.acquireChess(carrier);
  const morph=p.acquireItem(lookup('变形同构体').id);
  const knife=p.acquireItem(lookup('伊比利亚骨刺刀').id);
  assert.deepEqual(p.equip(morph.uid,op.uid),{ok:true});
  assert.deepEqual(p.equip(knife.uid,op.uid),{ok:true});
  assert.ok(p.gd.item(knife.id).giveBondId==='iberiaShip');
});

test('dice can replace the live strategy without refunding or resetting LP',t=>{
  const {m,p}=prep(t);
  const strategy=p.bandId;
  const item=p.acquireItem(lookup('投机骰子').id),op=p.acquireChess(carrier);
  assert.deepEqual(p.equip(item.uid,op.uid),{ok:true});
  assert.equal(p.find(item.uid),null);
  const draft=p.commandDrafts[0];
  assert.equal(draft.cards.length,3);
  assert.equal(p.privateView().commandDraft.cards.length,3);
  assert.deepEqual(m.handle(p.playerId,{t:'g.commandChoice',choiceId:draft.id,idx:0}),{ok:true});
  assert.equal(draft.kind,'band');
  assert.notEqual(p.bandId,strategy);
  assert.equal(p.bandId,draft.cards[0]);
  m.startRound(2);
  assert.equal(p.bandId,draft.cards[0]);
  assert.equal(m.errorCount,0);
});

test('M3 shares one charge budget across basic, advanced and shadow copies',()=>{
  const basic=lookup('M3茧甲').id,advanced=lookup('M3茧甲',true).id;
  for(const [items,shadow,max] of [[[basic,basic],null,1],[[advanced,advanced],null,2],[[basic],advanced,2]]) {
    const h=makeBattle({units:[{chessId:carrier,row:10,col:3,items}]});
    h.step();
    const u=h.unit(1);
    if(shadow)assert.ok(installItem(h.b,u,shadow,{lent:true}));
    for(let life=0;life<=max;life++){
      h.b.dealDamage({source:null,target:u,amount:1e9,type:'true'});
      assert.equal(u.alive,life<max);
    }
    assert.equal(h.b.errorCount,0);
  }
});

test('ultimate hammer reads the new electrical hammer while preserving the old steam item',()=>{
  const items=[lookup('终极维式重锤').id,lookup('电流维式重锤').id];
  const pairs=items.map((id,i)=>({chessId:carrier,row:10,col:3+i,items:[id]}));
  const h=makeBattle({units:pairs});
  h.run(0.7);
  const baseline=makeBattle({units:[{chessId:carrier,row:10,col:3}]});
  baseline.step();
  assert.ok(Math.abs(h.unit(1).s.atk-baseline.unit(1).s.atk*1.2)<0.01);
  assert.ok(hasBattleEffect(lookup('蒸汽之心')));
  assert.equal(h.b.errorCount,0);
});

test('major covenants are first on each operator form and are used by both recruiting items',t=>{
  const majors=new Set(Object.keys(DATA.config.weishuRC1.bonds));
  const playable=Object.values(DATA.chess).filter(card=>card.weishuRC1Id);
  assert.equal(playable.length,264); // V1.1 roster: 132 operators, each with two forms.
  for(const card of Object.values(DATA.chess)) {
    if(card.bonds?.some(id=>majors.has(id)))assert.ok(majors.has(card.bonds[0]),card.chessId);
  }

  for(const major of majors) {
    const {m,p}=prep(t);
    p.shop.level=m.gd.maxShopLevel;
    const card=playable.find(row=>!row.isGolden && m.pool.has(row.chessId) && row.bonds[0]===major);
    assert.ok(card,major);
    const target=p.acquireChess(card.chessId);
    const phone=p.acquireItem(lookup('简易通讯机').id);
    const pager=p.acquireItem(lookup('寻呼模块').id);
    assert.deepEqual(p.equip(phone.uid,target.uid),{ok:true});
    const recruits=p.allChess().filter(piece=>piece.uid!==target.uid);
    assert.equal(recruits.length,1,major);
    assert.ok(m.gd.chess(recruits[0].id).bonds.includes(major),major);
    assert.deepEqual(p.equip(pager.uid,target.uid),{ok:true});
    const offer=p.offers.at(-1);
    assert.ok(offer?.slots.length>0,major);
    assert.ok(offer.slots.every(slot=>m.gd.chess(slot.id).bonds.includes(major)),major);
    assert.equal(m.errorCount,0,major);
  }
});

function controlledBattle(equipment, allies=[]) {
  const chess=chessRec({id:'equipment-test-carrier',rangeGrid:[[0,0],[0,1],[0,2]],
    stats:{maxHp:2000,atk:500,aspd:100},skill:{spCost:60,duration:5}});
  return makeBattle({content:'lite',extraContent:[installItems],defs:{chess:{[chess.chessId]:chess}},
    units:[{chessId:chess.chessId,row:10,col:3,items:equipment},...allies.map(([row,col])=>({chessId:chess.chessId,row,col}))]});
}

test('first-aid kits heal each ally immediately once per carrier',()=>{
  const kit=lookup('聚合急救箱',true).id;
  const h=controlledBattle([kit,kit],[[10,4]]);
  h.step();
  const target=h.unit(2);
  h.b.dealDamage({source:null,target,amount:1600,type:'true'});
  assert.equal(target.hp,1400);
  h.b.dealDamage({source:null,target,amount:1100,type:'true'});
  assert.equal(target.hp,300);
});

test('two overlapping riot auras double resistible status duration only once',()=>{
  const h=controlledBattle([lookup('驱逐者瓦斯').id,lookup('驱逐者防暴装备').id]);
  h.step();
  const def=enemyRec({key:'riot-test',hp:10000,speed:0});
  const target=h.spawn(def.key,{def,pos:[10,4]});
  assert.ok(h.b.applyStatus(target,'stun',{duration:2,source:h.unit(1)}));
  assert.equal(target.findBuff('stun').timeLeft,4);
});

test('one watch discount applies while both attack-speed penalties stack',()=>{
  const h=controlledBattle([lookup('可靠怀表').id,lookup('可靠怀表',true).id]);
  h.step();
  const unit=h.unit(1);
  assert.equal(unit.skill.spCost,36);
  unit.skill.activate('test',{free:true});
  h.run(0.6);
  assert.equal(unit.s.aspd,50);
});

test('crossbow raises the input attack before DEF and skips precomputed damage',()=>{
  const h=controlledBattle([lookup('动能单手弩').id]);
  h.step();
  h.b.rng=Object.assign(()=>0,h.b.rng);
  const def=enemyRec({key:'crossbow-test',hp:10000,def:200,speed:0});
  const target=h.spawn(def.key,{def,pos:[10,6]});
  const request={source:h.unit(1),target,amount:500,type:'phys'};
  assert.equal(h.b.dealDamage(request),450);
  assert.equal(h.b.dealDamage({...request,calculation:'precomputed'}),300);
});
