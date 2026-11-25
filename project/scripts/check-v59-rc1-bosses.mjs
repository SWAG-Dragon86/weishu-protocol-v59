import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getData } from '../运行环境/v59-rc1-engine/server/data.js';
import { makeMatch } from '../运行环境/v59-rc1-engine/test/match/harness.js';
import { makeBattle, enemyRec } from '../运行环境/v59-rc1-engine/test/helpers/battleHarness.js';
import { SharedBossPool, bossPoolHp } from '../运行环境/v59-rc1-engine/server/match/finalAssault.js';
import { GameData } from '../运行环境/v59-rc1-engine/server/match/gamedata.js';
import { measureBattle } from '../src/v59-battle-measurement.mjs';

const data=getData(), digest=data.config.weishuRC1.digest;
const out=new URL('../reports/v59-rc1-next/',import.meta.url);
const levels=[200,300,1001,1600,3000,10000];
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<0.01,label+' '+a+' vs '+b);
const roster=JSON.parse(fs.readFileSync(new URL('../results/v59-rc1-natural-final-C-locked/20261124-mature-bridge-adaptive-layout.json',
  import.meta.url))).bossPreview.battleInputs.flatMap(field=>field.players);
const gd=new GameData(data,'mode_multi_abyss');

function freezeDamage(layers, wind, shatter=false) {
  const bond='kjeragShip', routeId=shatter?'legacy_rule_017':'legacy_rule_016';
  const routeTag=shatter?'custom:kjerag:break':'custom:kjerag:eternal';
  const chessId=Object.values(data.chess).find(row=>row.weishuRC1Id && row.isGolden && row.bonds.includes(bond)).chessId;
  const sharedBoss=new SharedBossPool(20e6);
  const h=makeBattle({data,kind:'boss',sharedBoss,autoFinish:false,flags:{layerGainsEnabled:false},players:[{
    playerId:'p1',units:[{uid:1,chessId,row:10,col:4}],bonds:{[bond]:{active:true,count:6,tier:3,layers}},
    weishuResearchRoutes:[{routeId,bondId:bond}],
  }]});
  const read=measureBattle(h.b);
  h.step();
  const e=enemyRec({key:'eternal_credit_probe',hp:20e6,speed:0,atk:0,immunities:{frozen:true,stun:true}});
  const leader=h.b.spawnEnemy(e.key,{def:e,tag:'boss',pos:[3,18]});
  assert.ok(leader?.isBoss);
  const ticks=[];
  h.b.on('hpChanged',event=>{
    if(event.dmg?.tags?.includes(routeTag)){
      ticks.push({owner:event.credit?.ownerId??null,source:event.source?.defId??null,
        credit:event.credit?.defId??null,removed:event.hpRemoved});
    }
  });
  const actor=h.unit(1);
  const direct=()=>h.b.dealDamage({source:actor,target:leader,amount:1000,type:'phys',isAttack:true,canDodge:false});
  if(shatter) {
    h.b.applyStatus(leader,'cold',{duration:1,source:actor});
    direct();
    assert.equal(ticks.length,0,'Cold alone must not trigger Shatter');
  }
  assert.equal(h.b.applyStatus(leader,'freeze',wind?{duration:2.5,weishuWindOwner:'p1'}:{duration:2.5,source:actor}),true);
  const damage=shatter?actor.s.atk*(38+0.27*(layers-200)):30000+125*(layers-200);
  if(shatter) {
    direct();
    direct();
    assert.equal(ticks.length,1,'Shatter must consume this virtual freeze once');
  } else {
    h.run(2.2);
    assert.ok(ticks.length>=2);
  }
  for(const event of ticks) {
    assert.equal(event.owner,'p1','Eternal damage must reach the triggering seat ledger');
    assert.equal(event.source,null,'Eternal damage must stay sourceless for attack hooks');
    near(event.removed,damage,'Eternal pulse');
  }
  assert.ok(sharedBoss.byPlayer.get('p1')>=ticks.length*damage);
  const measured=read();
  assert.equal(measured.nestedExtra+measured.errors,0);
  return {routeId,layers,wind,ticks,settledDamage:sharedBoss.maxHp-sharedBoss.hp};
}

function defenseProbe() {
  const sharedBoss=new SharedBossPool(20e6);
  const h=makeBattle({data,kind:'boss',sharedBoss,autoFinish:false});
  h.step();
  const def=enemyRec({key:'rc1_defense_probe',hp:20e6,atk:0,def:600,res:40,speed:0});
  const leader=h.b.spawnEnemy(def.key,{def,tag:'boss',pos:[3,18]});
  const hit=(amount,type)=>h.b.dealDamage({source:null,target:leader,amount,type,canDodge:false});
  const types={phys:hit(501000,'phys'),arts:hit(600000,'arts'),true:hit(750000,'true')};
  near(types.phys,500400,'Physical DEF');
  near(types.arts,360000,'Arts RES');
  near(types.true,750000,'True damage');
  h.b.addBuff(leader,{key:'defense-probe:shield',duration:5,shield:200000});
  const shielded=hit(500000,'true');
  near(shielded,300000,'Shield absorption');
  h.b.addBuff(leader,{key:'defense-probe:immune',duration:5,flags:{invulnerable:true}});
  const immune=hit(501000,'phys');
  near(immune,0,'Invulnerability');
  assert.equal(h.b.errorCount,0);
  return {def:600,res:40,types,shielded,immune,actualPoolDrop:sharedBoss.maxHp-sharedBoss.hp};
}

function bossTrial(boss,layers) {
  const h=makeMatch({data,mode:'coop',difficulty:'ABYSS',humans:4,bots:0,seed:20261124,
    fake:false,clientCombat:false,instant:true,captureFrames:false});
  const m=h.m;
  try {
    h.start();
    h.toPrep(1);
    m.gd=gd;
    m.round=boss.hidden?gd.hiddenRound:gd.bossRound;
    if(boss.hidden) {
      m.hiddenBossId=boss.bossId;
      m.teamLp=m.alivePlayers().reduce((sum,p)=>sum+p.lp,0);
    } else m.bossId=boss.bossId;
    m.bossPairs=null;
    m.bossWaves=null;
    const original=m.newBattle;
    const fields=[];
    m.newBattle=function(opts,options) {
      const players=opts.players.map(p=>{
        const fixture=structuredClone(roster.find(x=>x.playerId===p.playerId));
        assert.ok(fixture);
        for(const record of Object.values(fixture.bonds)) if(record.active)record.layers=layers;
        return {...fixture, side:p.side, colOffset:p.colOffset, lpForBoss:p.lpForBoss};
      });
      const battle=original.call(this,{...opts,players},options);
      const read=measureBattle(battle), events=[], defense={};
      battle.on('enemySpawn',({enemy})=>{
        if(enemy.isBoss) Object.assign(defense,{def:enemy.s.def,res:enemy.s.res,enemy:enemy.defId,flags:enemy.s.flags});
      });
      battle.on('hpChanged',event=>{
        if(event.target.isBoss && event.hpRemoved>0)events.push({time:battle.time,enemy:event.target.defId,
          type:event.dmg?.type??null,owner:event.credit?.ownerId??null,source:event.credit?.defId??null,
          tags:event.dmg?.tags??[],amount:event.hpRemoved});
      });
      fields.push({id:opts.fieldId,wave:opts.waveId,read,events,defense,battle});
      return battle;
    };
    m.startFinalAssault(boss.hidden);
    const pool=m.bossPool,runner=m.runner;
    assert.equal(m.fields.length,2);
    assert.ok(m.fields.every(field=>field.battle.sharedBoss===pool));
    near(pool.maxHp,bossPoolHp(gd,boss.bossId,4),'Pool baseline');
    while(runner.time<60 && runner.fields.some(field=>field.live))runner._tick();
    runner.stop();
    const rows=fields.map(({read,battle,...field})=>({...field,result:read(),errors:battle.errors}));
    const events=rows.flatMap(field=>field.events);
    assert.ok(rows.every(field=>field.defense.enemy===boss.enemyKey));
    const removed=pool.maxHp-pool.hp;
    near(events.reduce((sum,e)=>sum+e.amount,0),removed,boss.bossId+' HP event ledger');
    near(Object.values(Object.fromEntries(pool.byPlayer)).reduce((sum,n)=>sum+n,0),
      events.filter(e=>e.owner).reduce((sum,e)=>sum+e.amount,0),boss.bossId+' seat attribution');
    assert.equal(m.errorCount+runner.crashes+rows.reduce((sum,r)=>sum+r.result.errors+r.result.nestedExtra,0),0,
      JSON.stringify({boss:boss.bossId,layers,matchErrors:m.errorCount,crashes:runner.crashes,
        fields:rows.map(r=>({errors:r.errors,count:r.result.errors,nested:r.result.nestedExtra}))}));
    return {boss:boss.bossId,name:boss.name,enemyKey:boss.enemyKey,hidden:boss.hidden,layers,seconds:runner.time,
      pool:pool.maxHp,hp:pool.hp,removed,creditedBySeat:Object.fromEntries(pool.byPlayer),fields:rows};
  } finally { m.dispose(); }
}

const attribution=levels.flatMap(layer=>[freezeDamage(layer,false),freezeDamage(layer,true),freezeDamage(layer,false,true)]);
const trials=[];
if(!process.argv.includes('--eternal-only')){
  const subset=process.argv.find(arg=>arg.startsWith('--boss='))?.slice(7);
  for(const boss of Object.values(data.bosses).filter(boss=>!subset||boss.bossId===subset)){
    for(const layer of levels) trials.push(bossTrial(boss,layer));
    console.log(boss.bossId,boss.name,'6 native trials');
  }
}
fs.writeFileSync(new URL(process.argv.includes('--eternal-only')?'eternal-attribution.json':'boss-matrix.json',out),
  JSON.stringify({scope:'RC1_CONTROLLED_BOSS',digest,attribution,defense:defenseProbe(),trials},null,2)+'\n');
console.log(JSON.stringify({attribution:attribution.length,bosses:new Set(trials.map(x=>x.boss)).size,trials:trials.length}));
