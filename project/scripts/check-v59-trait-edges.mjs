import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,traitDigest,candidateDigest} from './prepare-v59-rc1.mjs';

const load=file=>import(pathToFileURL(path.join(engine,file)));
const [{getData},{makeBattle,enemyRec},{makeMatch,legalTileFor},{gainLayers},{GameData}]=await Promise.all([
  load('server/data.js'),load('test/helpers/battleHarness.js'),load('test/match/harness.js'),
  load('server/sim/content/support/index.js'),load('server/match/gamedata.js'),
]);
const data=getData(),profile=data.config.weishuTraitV12;
assert.equal(profile.digest,traitDigest);
const forms=Object.values(data.chess).filter(c=>c.weishuRC1Id);
const card=(id,e=false)=>forms.find(c=>c.weishuRC1Id===id&&Boolean(c.isGolden)===e);
const unit=(id,e,uid,r,c,dir='RIGHT')=>({chessId:card(id,e).chessId,uid,row:r,col:c,dir});
const active={active:true,count:2,tier:1,layers:300};
const results=[];
const test=(name,fn)=>{try{results.push({name,passed:true,evidence:fn()});}catch(e){results.push({name,passed:false,error:e.stack});}};

test('settled layers, grouped independent bonds, clamp, cancellation and no recursive copies',()=>{
  const rows=[];
  for(const elite of [false,true]){
    const h=makeBattle({data,units:[unit('op_082',elite,1,11,6),unit('op_086',elite,2,10,6),
      unit('op_079',false,3,10,7)],bonds:{kjeragShip:{...active},yanShip:{...active}},
      flags:{bondLayerCap:320},autoFinish:false,recordEvents:false});
    h.step();const {b}=h, actor=h.unit(3), sira=h.unit(2);
    const trace=[];
    b.on('weishuLayerSettled',({source,bondId,amount,reason})=>trace.push([source?.uid,bondId,amount,reason]));
    b.on('layerGain',ctx=>{if(ctx.reason==='cancel')ctx.n=0;if(ctx.reason==='reduce')ctx.n=2;});
    assert.equal(b.addLayers('p1','kjeragShip',20,'cancel',{source:actor}),0);
    assert.equal(trace.length,0);
    assert.equal(gainLayers(b,{playerId:'p1',source:actor,bonds:['kjeragShip','yanShip'],n:3,reason:'reduce'}),4);
    assert.deepEqual(trace.filter(x=>x[0]===1).map(x=>x[2]),[2,2]);
    assert.deepEqual(trace.filter(x=>x[0]===2).map(x=>x[2]),[elite?2:1,elite?2:1]);
    const current=trace.length;
    assert.equal(b.addLayers('p1','kjeragShip',4,'next',{source:actor}),4);
    assert.equal(trace.slice(current).some(x=>x[0]===1),elite);
    sira.dir='LEFT';
    const last=trace.length;
    b.addLayers('p1','kjeragShip',2,'wrong-side',{source:actor});
    assert.ok(!trace.slice(last).some(x=>x[0]===2));
    const accepted=b.addLayers('p1','yanShip',100,'clamped',{source:actor});
    assert.ok(accepted>0&&accepted<100);
    assert.equal(b.getPlayer('p1').bonds.yanShip.layers,320);
    assert.equal(b.errorCount,0);
    rows.push({elite,accepted,trace});
  }
  return rows;
});

test('original cooperative damage and damage reduction remain fixed at 10000 layers',()=>{
  const rows=[];
  for(const layers of [0,300,10000]){
    const h=makeBattle({data,units:[unit('op_123',false,1,10,6),unit('op_105',true,2,10,5),unit('op_070',false,3,10,4)],
      bonds:{emptyShip:{...active,layers}},autoFinish:false});
    h.step();
    const buffs=[1,2,3].map(i=>({incoming:h.unit(i).findBuff('bond:emptyShip')?.mods,
      outgoing:h.unit(i).findBuff('bond:emptyShip:dmg')?.mods.dmgDealtMul??1}));
    assert.deepEqual(buffs.map(x=>x.outgoing),[1.2,1.4,1]);
    assert.ok(buffs.every(x=>x.incoming.physTakenMul===0.8&&x.incoming.artsTakenMul===0.8));
    rows.push({layers,buffs});
  }
  return rows;
});

function createMatch(seed){
  const h=makeMatch({data,mode:'coop',difficulty:'NORMAL',humans:1,bots:0,seed,fake:false,captureFrames:false});
  h.start();h.toPrep(1);return h;
}
const isCard=id=>Boolean(data.chess[id]?.weishuRC1Id||data.chess[id]?.diyFor);

test('native stock census, paid Mlyss purchase and fusion, promotion and named award pools',()=>{
  const gd=new GameData(data,'mode_multi_normal');
  assert.equal(gd.visibleChess.length,123);
  assert.ok(gd.visibleChess.every(isCard));
  const pooled=new Set(), offers=new Set(), awards=new Set();
  for(const seed of [20261124,20261126,20261127,20261128,20261131,20261134,20261140,20261146]){
    const h=createMatch(seed),m=h.m,ps=h.ps('p_0');
    try{
      for(const id of m.pool.entries.keys()){assert.ok(isCard(id));pooled.add(id);}
      for(let shopLevel=1;shopLevel<=6;shopLevel++){
        ps.shop.level=shopLevel;
        for(let i=0;i<20;i++){
          ps.rollShop();
          for(const slot of ps.shop.slots.filter(x=>x?.kind==='chess')){assert.ok(isCard(slot.id));offers.add(slot.id);}
        }
        for(const pool of ['pool_chess_glady','pool_char_pinus',`pool_chess_shop_${shopLevel}_reward`]){
          const chosen=m.rollPool(pool,{shopLevel});if(chosen){assert.ok(isCard(chosen.id));awards.add(chosen.id);}
        }
      }
      assert.ok(ps.pushRewardOffer('controlled-native-promotion'));
      for(const offer of ps.offers)assert.ok(offer.slots.filter(x=>x?.kind==='chess').every(x=>isCard(x.id)));
    } finally {m.dispose();}
  }
  assert.equal(pooled.size,123);
  const h=createMatch(20261124),m=h.m,ps=h.ps('p_0');
  try{
    const target=card('op_123'), elite=card('op_123',true);
    const purchases=[], origins=[];
    const old=m.dispatch;
    m.dispatch=function(player,hook,event,...args){
      if(hook==='onGain'&&event?.piece?.kind==='item'&&event.source?.startsWith('garrison:SERVER_GAIN_EQUIP'))origins.push(event.piece.id);
      return old.call(this,player,hook,event,...args);
    };
    ps.shop.level=6;
    ps.addFunds(100,{reason:'controlled-paid-purchase'});
    const required=ps.gd.mergeCount(target.chessId);
    for(let n=0;n<500&&purchases.length<required;n++){
      ps.rollShop();
      const index=ps.shop.slots.findIndex(slot=>slot?.id===target.chessId&&!slot.sold);
      if(index<0)continue;
      const before=ps.funds;
      assert.ok(ps.buy(index).ok);
      const price=before-ps.funds;
      assert.ok(price>0);
      purchases.push(price);
    }
    const merged=ps._chessLocations().find(x=>x.piece.id===elite.chessId)?.piece;
    assert.ok(merged&&purchases.length===required);
    const [r,c]=legalTileFor(m,ps,merged.id);
    assert.ok(ps.move(merged.uid,{area:'board',row:r,col:c,dir:'RIGHT'}).ok);
    assert.ok(origins.length===required+1&&origins.every(id=>['chess_item_6_09_e_a','chess_item_6_09_e_b'].includes(id)),
      JSON.stringify({origins,required}));
    assert.equal(m.errorCount,0);
    return {pooled:pooled.size,offered:offers.size,awarded:awards.size,purchases,elite:merged.id,origins};
  } finally {m.dispose();}
});

test('one-investor native Match activation and twice each at 0 and 150 layers',()=>{
  const h=createMatch(20261127),ps=h.ps('p_0'),m=h.m;
  try{
    const owner=ps.acquireChess(card('op_090').chessId,{source:'controlled-investor'});
    assert.ok(owner);
    const [r,c]=legalTileFor(m,ps,owner.id);
    assert.ok(ps.move(owner.uid,{area:'board',row:r,col:c,dir:'RIGHT'}).ok);
    assert.ok(ps.bonds.investShip.active&&ps.bonds.investShip.count===1);
    const gains=[];
    for(const level of [0,150]){
      if(level)ps.addLayers('investShip',level,{reason:'controlled-level-boundary'});
      const before=ps.layers.victoriaShip??0;
      assert.ok(ps.acquireChess(card('op_005').chessId,{source:'controlled-investor'}));
      gains.push((ps.layers.victoriaShip??0)-before);
    }
    assert.deepEqual(gains,[4,4]);
    assert.equal(ps.addLayers('visiShip',999,{reason:'legacy-item-probe'}),0);
    assert.deepEqual(forms.filter(c=>!c.isGolden&&c.bonds.includes('investShip')).map(c=>c.name),['山']);
    assert.equal(m.errorCount,0);
    return gains;
  } finally {m.dispose();}
});

test('Rosa approved permanent layers on distinct targets and repeated casts',()=>{
  return [false,true].map(elite=>{
    const h=makeBattle({data,flags:{bondLayerCap:Number.MAX_SAFE_INTEGER},autoFinish:false,recordEvents:false,
      units:[unit('op_063',elite,1,10,4)],bonds:{ursusShip:{active:true,count:6,tier:3,layers:1001}}});
    h.step();const u=h.unit(1);
    const def=enemyRec({key:'trait_rosa_target',hp:2e7,atk:0,speed:0,mass:6});
    for(const pos of [[10,6],[11,6]])assert.ok(h.b.spawnEnemy(def.key,{def,pos}));
    h.step();
    const trace=[];
    for(const enabled of [true,true,false,true]){
      if(u.skill.active)u.skill.end('boundary');
      h.b.flags.layerGainsEnabled=enabled;
      assert.ok(u.skill.activate('trait-rosa-fixture',{free:true}));
      assert.equal(u.mem.pocaS3.links.size,2);
      h.run(1);
      trace.push(h.result().perPlayer.p1.layerGains.ursusShip??0);
    }
    assert.deepEqual(trace,[2,4,4,6]);
    assert.equal(h.b.errorCount,0);
    return {elite,trace};
  });
});

test('Degen direct multiplier and actual finale cold before HP settlement',()=>{
  return [false,true].map(elite=>{
    const h=makeBattle({data,autoFinish:false,recordEvents:false,units:[unit('op_122',elite,1,10,6)],
      bonds:{kjeragShip:{...active,layers:300},kazimierzShip:{...active,layers:700}}});
    h.step();const u=h.unit(1),b=h.b;
    const key=[...u.rangeKeys].find(key=>key!==10*b.grid.cols+6);
    const def=enemyRec({key:'trait_degen',hp:1e8,atk:0,speed:0,mass:6});
    const target=b.spawnEnemy(def.key,{def,pos:[Math.floor(key/b.grid.cols),key%b.grid.cols]});
    assert.ok(target);
    const trace=[];let multiplier;
    b.on('hit',({source,target:t,dmg})=>{
      if(source===u&&t===target&&dmg.tags.includes('trait-test-direct'))multiplier=dmg.mul;
    },{priority:-1000});
    b.on('statusApplied',({target:t,status})=>{if(t===target&&u.mem.dgbFinale)trace.push(status);});
    b.on('hpChanged',({target:t,hpRemoved})=>{if(t===target&&hpRemoved>0&&u.mem.dgbFinale)trace.push('hp');});
    b.dealDamage({source:u,target,amount:100,type:'true',isAttack:true,tags:['trait-test-direct']});
    assert.ok(multiplier>=1.35);
    assert.ok(u.skill.activate('trait-degen-fixture',{free:true}));
    h.run(0.2);u.skill.end('completed');
    assert.ok(trace.includes('cold')&&trace.indexOf('cold')<trace.indexOf('hp'),JSON.stringify(trace));
    assert.equal(b.errorCount,0);
    return {elite,multiplier,trace};
  });
});

const file=new URL('../reports/v59-trait-v12/native-edges.json',import.meta.url);
fs.writeFileSync(file,JSON.stringify({scope:'CONTROLLED_NATIVE_PROBES',traitDigest,candidateDigest,results},null,2)+'\n');
console.log(JSON.stringify(results.map(x=>[x.name,x.passed,x.error?.split('\n')[0]])));
if(results.some(x=>!x.passed))process.exitCode=1;
