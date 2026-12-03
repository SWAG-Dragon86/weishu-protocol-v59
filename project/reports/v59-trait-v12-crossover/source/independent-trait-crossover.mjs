import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { engine, candidateDigest, traitDigest } from './prepare-v59-rc1.mjs';
import { measureBattle } from '../src/v59-battle-measurement.mjs';

const engineImport=file=>import(pathToFileURL(path.join(engine,file)));
const [{getData},{makeMatch},{GameData},{aggregateMods}]=await Promise.all([
  engineImport('server/data.js'),engineImport('test/match/harness.js'),
  engineImport('server/match/gamedata.js'),engineImport('server/sim/buffs.js'),
]);

const data=getData(), gd=new GameData(data,'mode_multi_abyss');
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const bossId='boss_5', char='char_437_mizuki';
const candidate=read('../rc2/RC2_数值候选与验证边界.json');
const report=new URL('../reports/v59-rc2/boss-native.json',import.meta.url);
assert.equal(candidate.rc1Digest,data.config.weishuRC1.digest);
const natural=read('../results/v59-rc1-next-C/20261124-mature-bridge-adaptive-layout.json');
const inputsOf=record=>record.bossPreview?.battleInputs?.flatMap(field=>field.players)??[];
const fixture=inputsOf(natural);
const mizuki=fixture.flatMap(p=>p.units).find(u=>data.chess[u.chessId]?.charId===char);
assert.ok(mizuki&&mizuki.items.length===2);
const mizukiSlot=mizuki.uid;
const isMizuki=unit=>unit?.def?.charId===char;
const close=(a,b)=>assert.ok(Math.abs(a-b)<.05,`${a} != ${b}`);

function variant({name,roster=fixture,edit,editBattle,expectedRoute,replaceNumeric,mainOnly,seed=20261124}){
  const bundle=replaceNumeric?{...data,config:{...data.config,weishuRC1:{...data.config.weishuRC1,
    routes:{...data.config.weishuRC1.routes,...replaceNumeric}}}}:data;
  const h=makeMatch({data:bundle,mode:'coop',difficulty:'ABYSS',humans:4,bots:0,seed,
    fake:false,clientCombat:false,instant:true,captureFrames:false});
  const m=h.m;
  try{
    h.start(); h.toPrep(1);
    m.gd=replaceNumeric?new GameData(bundle,'mode_multi_abyss'):gd;
    m.round=m.gd.bossRound;m.bossId=bossId;m.bossPairs=null;m.bossWaves=null;
    const seats=structuredClone(roster);
    for(const p of seats)for(const [id,b] of Object.entries(p.bonds)){
      if(b.active&&(!mainOnly||id===mainOnly.get(p.playerId)))b.layers=300;
    }
    edit?.(seats);
    const initial=m.newBattle;
    const fields=[];
    m.newBattle=function(opts,options){
      const players=opts.players.map(p=>{
        const source=seats.find(r=>r.playerId===p.playerId);
        assert.ok(source);
        return {...source,side:p.side,colOffset:p.colOffset,lpForBoss:p.lpForBoss};
      });
      const b=initial.call(this,{...opts,players},options), read=measureBattle(b);
      const report={field:opts.fieldId,seats:players.map(p=>p.playerId),credits:[],devour:[],events:[],samples:[],
        routeStats:null};
      b.on('weishuDevourInheritance',e=>{
        if(!e.unit)return;
        report.devour.push({t:b.time,owner:e.playerId,unit:e.unit.defId,uid:e.unit.uid,
          victims:e.targets.map(v=>({id:v.defId,uid:v.uid,owner:v.ownerId,baseAtk:v.base.atk})),mods:{...e.mods}});
      },{priority:-1000});
      b.on('death',({unit})=>{if(unit.side==='ally')report.events.push({time:b.time,type:'death',uid:unit.uid,id:unit.defId});});
      b.on('deploy',({unit})=>{if(unit.side==='ally'&&unit.kind==='op')
        report.events.push({time:b.time,type:'deploy',uid:unit.uid,id:unit.defId});});
      b.on('skillStart',({unit,skill})=>{if(isMizuki(unit))report.events.push({time:b.time,type:'skill',uid:unit.uid,id:skill.id});});
      b.on('hpChanged',({target,source,credit,hpRemoved,dmg,amount})=>{
        if(!target.isBoss||hpRemoved<=0)return;
        report.credits.push({time:b.time,owner:credit?.ownerId??null,id:credit?.defId??null,
          actor:credit?.ownerUnit?.defId??credit?.defId??null,uid:credit?.uid??null,type:dmg?.type??null,
          input:dmg?.amount??null,addedMultiplier:dmg?.mul??null,applied:amount,hpRemoved,
          tags:dmg?.tags??[],source:source?.defId??null});
      });
      const sample=()=> {
        const u=b.allyUnits.find(isMizuki);
        if(!u)return;
        const {add,mul}=aggregateMods(u.buffs);
        const expected=Math.max(0,((u.base.atk+(add.atkFlat??0))*Math.max(0,1+(add.atkPct??0))+(add.atkFinal??0))*
          (mul.atkMul??1)*(u.cultMul?.atk??1));
        close(u.s.atk,expected);
        report.samples.push({t:b.time,uid:u.uid,atk:u.s.atk,atkBase:u.base.atk,interval:u.s.interval,aspd:u.s.aspd,
          alive:u.alive,dmgDealtMul:u.s.dmgDealtMul,totalHits:u.stats.attacks,
          components:{flat:add.atkFlat??0,percent:add.atkPct??0,final:add.atkFinal??0,
            atkMul:mul.atkMul??1,cultMul:u.cultMul?.atk??1,expected,
            buffs:[...u.buffs.values()].filter(b=>b.mods&&Object.keys(b.mods).some(k=>k.startsWith('atk')))
              .map(b=>({key:b.key,mods:b.mods}))},
          inherited:u.findBuff('bond:egir:devour')?.mods??null,activeSkill:u.skill?.id,active:u.skill?.active,
          carried:u.items.slice()});
      };
      for(const t of [.2,1,5,10,20,30,40,50,59])b.after(t,sample);
      editBattle?.(b);
      fields.push({b,read,report});
      return b;
    };
    m.startFinalAssault(false);
    const pool=m.bossPool,runner=m.runner;
    assert.equal(pool.maxHp,12000000);
    assert.equal(m.fields.length,2);
    assert.ok(m.fields.every(f=>f.battle.sharedBoss===pool));
    while(runner.time<60&&runner.fields.some(f=>f.live))runner._tick();
    runner.stop();
    const results=fields.map(({b,read,report})=>({...report,routeStats:b.weishuResearchStats??{},measured:read()}));
    const hits=results.flatMap(row=>row.credits), damage=pool.maxHp-pool.hp;
    close(damage,hits.reduce((sum,row)=>sum+row.hpRemoved,0));
    assert.equal(m.errorCount+runner.crashes+results.reduce((sum,row)=>sum+row.measured.nestedExtra+row.measured.errors,0),0);
    const ownerHits=hits.filter(row=>data.chess[row.actor]?.charId===char);
    const mizukiDamage=ownerHits.reduce((n,row)=>n+row.hpRemoved,0), perType={};
    for(const row of ownerHits)perType[row.type]=(perType[row.type]??0)+row.hpRemoved;
    return {name,seconds:runner.time,damage,ratio:damage/pool.maxHp,remaining:pool.hp,
      potentialClipping:pool.hp===0,credit:Object.fromEntries(pool.byPlayer),mizukiDamage,mizukiPerType:perType,
      expectedRoute,results};
  } finally{m.dispose();}
}


const cases=[];
for(const [rosterLabel,file] of [['RC2-M','../results/v59-rc2-final-M/20261127-mature-bridge-adaptive-layout.json'],['V12-G','../results/v59-trait-v12-G/20261127-mature-bridge-adaptive-layout.json']]){
  const ledger=read(file), roster=inputsOf(ledger), mainOnly=new Map(ledger.receipts.map(r=>[r.player,r.majorLayerBondId]));
  const missing=roster.flatMap(p=>p.units.filter(u=>u.kind==='chess'&&!data.chess[u.chessId]).map(u=>u.chessId));
  assert.deepEqual(missing,[]);
  const out=variant({name:rosterLabel,roster,mainOnly,seed:ledger.seed});
  cases.push({rosterLabel,engine:traitDigest?'V12':'RC2',main:[...mainOnly],...out});
}
const dest=new URL('../reports/independent-crossover-'+(traitDigest?'V12':'RC2')+'.json',import.meta.url);
fs.writeFileSync(dest,JSON.stringify(cases)+'\n');
console.log(JSON.stringify(cases.map(c=>({name:c.rosterLabel,engine:c.engine,damage:c.damage,credit:c.credit,seconds:c.seconds,ratio:c.ratio}))));
