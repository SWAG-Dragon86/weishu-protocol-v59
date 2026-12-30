import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

process.env.SP_WEISHU_V54='1';
process.env.SP_WEISHU_V57='1';
process.env.SP_WEISHU_V58='1';
process.env.SP_WEISHU_V59_ROUTES='research';
const engine=new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const load=file=>import(new URL(file,engine));
const {DATA,makeMatch,give}=await load('test/match/harness.js');
const {makeBattle,enemyRec,chessRec}=await load('test/helpers/battleHarness.js');
const find=name=>Object.values(DATA.chess).find(c=>!c.isGolden&&!c.isHidden&&c.name===name);
const dummy=chessRec({id:'v12_patient',stats:{maxHp:1e6},skill:null});

test('Foresight is removed from active data and Lappland has Arts on both forms',()=>{
  assert.equal(DATA.bonds.visiShip,undefined);
  assert.equal(DATA.effects.bondeffect_visi,undefined);
  for(const c of Object.values(DATA.chess)){
    assert.ok(!c.bonds?.includes('visiShip'));
    for(const id of c.garrisonIds??[]) assert.ok(DATA.garrisons[id],c.chessId+' '+id);
  }
  for(const row of Object.values(DATA.garrisons))assert.ok(!JSON.stringify(row).includes('visiShip')&&!JSON.stringify(row).includes('远见'),row.garrisonId);
  assert.ok(!Object.values(DATA.config.modes).some(m=>m.inactiveBondIds?.includes('visiShip')));
  const normal=find('荒芜拉普兰德');
  assert.deepEqual(normal.bonds,['siracusaShip','arcaneShip']);
  assert.deepEqual(DATA.chess[normal.goldenId].bonds,normal.bonds);
  assert.ok(DATA.bonds.arcaneShip.visibleMembers.includes(normal.chessId));
});

test('strategy dice changes the selected strategy and retains economy and health',t=>{
  const h=makeMatch({mode:'solo',seed:6}).start();t.after(()=>h.m.dispose());h.toPrep(1);
  const m=h.m, p=m.order[0],old=p.bandId, funds=p.funds, lp=p.lp;
  const op=p.acquireChess(find('荒芜拉普兰德').chessId);
  const item=p.acquireItem('chess_item_reg_5_06_e_a');
  assert.deepEqual(p.equip(item.uid,op.uid),{ok:true});
  const draft=p.privateView().commandDraft;
  assert.equal(draft.kind,'band');
  assert.equal(draft.cards.length,3);
  assert.equal(new Set(draft.cards.map(c=>c.effectId)).size,3);
  assert.ok(!draft.cards.some(c=>c.effectId===old));
  assert.deepEqual(m.handle(p.playerId,{t:'g.commandChoice',choiceId:draft.id,idx:0}),{ok:true});
  assert.equal(p.bandId,draft.cards[0].effectId);
  assert.equal(p.funds,funds);assert.equal(p.lp,lp);
  assert.equal(p.find(item.uid),null);
  m.startRound(2);
  assert.equal(p.bandId,draft.cards[0].effectId);assert.equal(m.errorCount,0);
});

test('native boss enables and persists layers from real deploy/skill events',t=>{
  const h=makeMatch({mode:'solo',difficulty:'NORMAL',seed:6,fake:false}).start();t.after(()=>h.m.dispose());h.toPrep(1);
  const m=h.m,p=m.order[0];
  const card=find('早露');
  const ids=DATA.bonds.ursusShip.visibleMembers.filter(id=>id!==card.chessId&&m.pool.has(id));
  assert.ok(card&&ids.length>=2);
  const formation=[card.chessId,...ids.slice(0,2)];
  formation.forEach((id,i)=>give(m,p,id,'board',[10,3+i]));
  p.addLayers('ursusShip',1001);
  m.startRound(14);
  m.startFinalAssault(false);
  const field=m.fields[0], b=field.battle;
  assert.equal(b.flags.layerGainsEnabled,true);
  const before=p.layers.ursusShip;
  b.step();
  const rosa=b.allyUnits.find(u=>u.def.charId==='char_197_poca');
  assert.ok(rosa?.deployed && rosa.skill.id==='skchr_poca_3');
  const key=rosa.rangeKeys.find(k=>k!==rosa.tileR*b.grid.cols+rosa.tileC);
  assert.ok(Number.isInteger(key));
  const target=enemyRec({key:'v12-boss-lock-target',hp:1e8,atk:0,speed:0});
  b.spawnEnemy(target.key,{def:target,pos:[Math.floor(key/b.grid.cols),key%b.grid.cols]});
  b.step();
  assert.ok(rosa.skill.activate('test',{free:true}));
  const locks=rosa.mem.pocaS3?.links.size;
  assert.ok(locks>0,'S3 must actually lock an enemy');
  const receipt=b.result();
  assert.equal(receipt.perPlayer[p.playerId].layerGains.ursusShip,locks);
  m._finishFinal(false,f=>f.battle.result());
  assert.equal(p.layers.ursusShip,before+locks);
  m._finishFinal(false,f=>f.battle.result());
  assert.equal(p.layers.ursusShip,before+locks,'duplicate completion must not award layers twice');
  assert.equal(p.tempLayers,undefined);
  assert.equal(m.errorCount,0);
  t.diagnostic('boss layers '+before+' -> '+p.layers.ursusShip);
});

test('Haruka: all three skills cast for an injured, healable ally without an enemy',t=>{
  const card=find('遥');assert.ok(card);
  for(const id of [card.chessId,card.goldenId])for(let skillIndex=0;skillIndex<3;skillIndex++){
    const h=makeBattle({units:[{chessId:id,uid:1,row:10,col:3,skillIndex},{chessId:dummy.chessId,uid:2,row:10,col:5}],defs:{chess:{[dummy.chessId]:dummy}},autoFinish:false,captureNoisy:true});
    h.step();
    const u=h.unit(1),a=h.unit(2);
    u.skill.addCharge(u.skill.maxCharges);
    a.hp=a.s.maxHp*.5;
    const before=a.hp;
    assert.ok(h.runUntil(()=>u.skill.active,2),id+'/'+skillIndex+' not activated');
    h.run(4);
    assert.ok(a.hp>before,id+'/'+skillIndex+' no heal');
    assert.equal(h.b.errorCount,0);
    t.diagnostic(id+'/'+skillIndex+' restored '+(a.hp-before));
  }
});

test('Eyja: skill-specific cast, elemental recovery, shield and global healing',t=>{
  const card=find('纯烬艾雅法拉');assert.ok(card);
  for(const id of [card.chessId,card.goldenId])for(let skillIndex=0;skillIndex<3;skillIndex++){
    const h=makeBattle({units:[{chessId:id,uid:1,row:10,col:3,skillIndex},{chessId:dummy.chessId,uid:2,row:10,col:skillIndex===2?9:5}],defs:{chess:{[dummy.chessId]:dummy}},autoFinish:false,captureNoisy:true});
    h.step();
    const u=h.unit(1),a=h.unit(2);
    u.skill.addCharge(u.skill.maxCharges);
    a.hp=a.s.maxHp*.5;a.elem.burn=800;
    const before=a.hp;
    assert.ok(h.runUntil(()=>h.hooksOf('skillStart').some(c=>c.unit===u),2),id+'/'+skillIndex+' no cast');
    h.run(3);
    assert.ok(a.hp>before,id+'/'+skillIndex+' no heal');
    assert.ok(a.elem.burn<800,id+'/'+skillIndex+' no element recovery');
    const hits=h.hooksOf('attack').filter(c=>c.attacker===u&&c.isSkill);
    if(skillIndex===0)assert.ok(hits.every(c=>c.targets.length<=2),'S1 should not repeat S3 bullets');
    if(skillIndex===1){
      const old=a.elem.burn;
      h.b.dealDamage(null,a,{type:'element',element:'burn',amount:100});
      assert.equal(a.elem.burn,old,'S2 barrier not absorbing');
    }
    assert.equal(h.b.errorCount,0);
    t.diagnostic(id+'/'+skillIndex+' restored '+(a.hp-before)+' elemental '+(800-a.elem.burn)+' attack events '+hits.length);
  }
});

test('Lemuen ammo increases on the base bond and salvo, terminal sniper keeps base ammo',t=>{
  const rows=[];
  const card=find('蕾缪安');
  for(const id of [card.chessId,card.goldenId])for(let skillIndex=0;skillIndex<3;skillIndex++){
    const capture=(layers,routeId)=>{
      const player={playerId:'p1',seat:0,side:'L',colOffset:0,units:[{chessId:id,uid:1,row:10,col:4,skillIndex}],bonds:{lateranoShip:{active:true,count:6,tier:2,layers}}};
      if(routeId)player.weishuResearchRoutes=[{routeId,bondId:'lateranoShip'}];
      const h=makeBattle({players:[player],autoFinish:false});
      h.step();const u=h.unit(1);
      if(u.skill.active)u.skill.end('test');
      assert.ok(u.skill.activate('test',{free:true}));
      assert.equal(h.b.errorCount,0);
      return u.skill.ammoMax;
    };
    const samples=[0,200,300,1001,1600,10000].map(layers=>({layers,base:capture(layers),salvo:capture(layers,'legacy_rule_012'),sniper:capture(layers,'legacy_rule_013')}));
    assert.ok(samples[2].base>samples[0].base);
    assert.ok(samples[5].base>samples[2].base);
    assert.ok(samples.every(row=>row.salvo>=row.base && row.sniper===samples[0].sniper));
    rows.push({id,skillIndex,samples});
  }
  t.diagnostic(JSON.stringify(rows));
});

test('Eyja skill icons and local skill effects are present',()=>{
  for(let i=1;i<=3;i++)assert.ok(fs.existsSync(new URL('public/assets/skill/skchr_agoat2_'+i+'.png',engine)));
  const prefabs=fs.readdirSync(new URL('public/assets/local/fx/prefabs/',engine)).filter(n=>n.startsWith('agoat2_'));
  assert.ok(prefabs.length>0);
});


test('Bellone shares +2/+4 kill layers with own Siracusa members, using the stronger grant once',t=>{
  const bellone=find('贝洛内');
  const brother=find('忍冬');
  const sister=find('伺夜');
  const def=enemyRec({key:'v12-bellone-victim',hp:10,atk:0,speed:0});
  const rows=[];
  for(const form of ['normal','elite','both','inactive','absent']){
    const band={active:form!=='inactive',count:form==='inactive'?2:3,tier:1,layers:0};
    const units=[
      {chessId:brother.chessId,uid:1,row:10,col:4},
      {chessId:sister.chessId,uid:2,row:11,col:4},
      {chessId:dummy.chessId,uid:3,row:10,col:5},
    ];
    if(form!=='absent')units.push({chessId:form==='elite'?bellone.goldenId:bellone.chessId,uid:4,row:9,col:4});
    if(form==='both')units.push({chessId:bellone.goldenId,uid:5,row:12,col:4});
    const h=makeBattle({
      defs:{chess:{[dummy.chessId]:dummy}}, autoFinish:false,
      players:[
        {playerId:'p1',seat:0,side:'L',colOffset:0,units,bonds:{siracusaShip:band}},
        {playerId:'p2',seat:1,side:'R',colOffset:0,units:[{chessId:brother.chessId,uid:6,row:11,col:7}],bonds:{siracusaShip:{active:true,count:3,tier:1,layers:0}}},
      ],
    });
    h.step();
    const value=pid=>h.result().perPlayer[pid].layerGains.siracusaShip??0;
    function defeat(uid){
      const killer=h.unit(uid);
      assert.ok(killer?.alive && killer.deployed,form+' '+uid+' is deployed');
      const victim=h.spawn(def.key,{def,pos:[10,6]});
      h.b.dealDamage(killer,victim,{amount:100000,type:'true',canDodge:false,isAttack:true});
      assert.equal(victim.alive,false);
    }
    const perKill=form==='normal'?2:form==='elite'||form==='both'?4:0;
    defeat(1);
    assert.equal(value('p1'),perKill,form+' teammate kill');
    defeat(2);
    assert.equal(value('p1'),2*perKill,form+' another member kill');
    defeat(3);defeat(6);
    assert.equal(value('p1'),2*perKill,form+' outside kill');
    assert.equal(value('p2'),0,form+' other seat');
    if(perKill){
      defeat(4);
      assert.equal(value('p1'),3*perKill,form+' own kill');
    }
    // Retain the existing per-recipient caps: normal 100, elite 200.
    for(let n=1;n<52;n++)defeat(1);
    const expected=perKill*50+perKill*(perKill?2:0);
    assert.equal(value('p1'),expected,form+' cap and exclusivity');
    assert.equal(h.b.errorCount,0);
    rows.push({form,perKill,total:value('p1'),otherSeat:value('p2')});
  }
  t.diagnostic(JSON.stringify(rows));
});

test('Lemuen S3 fires and lands every grown round of ammunition beyond 33',t=>{
  for(const [layers,expected] of [[300,42],[1001,90]]){
    const h=makeBattle({players:[{playerId:'p1',seat:0,side:'L',colOffset:0,units:[{chessId:find('蕾缪安').chessId,uid:1,row:10,col:4,skillIndex:2}],bonds:{lateranoShip:{active:true,count:6,tier:2,layers}},weishuResearchRoutes:[{routeId:'legacy_rule_012',bondId:'lateranoShip'}]}],autoFinish:false,timeLimit:180});
    h.step();
    const def=enemyRec({key:'v12-lemuen-target',hp:1e9,atk:0,speed:0});
    const target=h.spawn(def.key,{def,pos:[10,6]});h.step();
    const u=h.unit(1);assert.ok(u.skill.activate('test',{free:true}));const ammo=u.skill.ammoMax;
    assert.equal(ammo,expected);
    assert.ok(h.runUntil(()=>!u.skill.active,120));
    const used=h.hooksOf('ammoUsed').filter(c=>c.unit===u).length;
    const hpBefore=target.hp;
    h.run(ammo*0.3+0.5);
    const shells=h.eventsOf('fx').filter(e=>e[1]==='bombardShell'&&e[4]?.id===u.id).length;
    const impacts=h.eventsOf('fx').filter(e=>e[1]==='bombard'&&e[4]?.id===u.id).length;
    assert.equal(used,ammo);assert.equal(shells,ammo);assert.equal(impacts,ammo);
    assert.ok(target.hp<hpBefore);
    assert.equal(h.b.errorCount,0);
    t.diagnostic(JSON.stringify({layers,ammo,used,shells,impacts,bombardDamage:hpBefore-target.hp}));
  }
});
