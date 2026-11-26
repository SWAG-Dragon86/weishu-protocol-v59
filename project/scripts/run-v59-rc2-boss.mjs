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

function adjustMizuki(seats,change){
  const p=seats.find(x=>x.playerId==='p_3');
  const u=p.units.find(x=>x.uid===mizukiSlot&&x.chessId===mizuki.chessId);
  change(u);
}

function finalBossCases(){
  const reportFolder=traitDigest?'v59-trait-v12':'v59-rc2-final';
  const admission=read(`../reports/${reportFolder}/admission.json`);
  assert.equal(admission.candidateDigest,candidateDigest);
  if(traitDigest)assert.equal(admission.traitDigest,traitDigest);
  assert.equal(data.config.weishuRC1.candidateDigest,candidateDigest);
  const cases=[];
  const group=process.argv.find(arg=>arg.startsWith('--final-group='))?.split('=')[1];
  assert.ok(group===undefined||/^[A-Z]$/.test(group));
  const runs=group?admission.runs.filter(row=>row.source.startsWith(`results/${reportFolder}-${group}/`)):admission.runs;
  assert.ok(runs.length>0);
  const qualified=runs.filter(row=>row.technicallyAdmitted);
  const routeOrigins=[...qualified,...runs.filter(row=>!row.technicallyAdmitted&&row.boss?.pool===12000000)];
  const compare=(ledger,source,opts)=>{
    const roster=inputsOf(ledger);
    const mainOnly=new Map(ledger.receipts.map(row=>[row.player,row.majorLayerBondId]));
    const fate=variant({...opts,roster,mainOnly,seed:ledger.seed});
    cases.push({source,seed:ledger.seed,layers:300,naturalLayers:roster.map(row=>({player:row.playerId,
      main:mainOnly.get(row.playerId),layers:row.bonds[mainOnly.get(row.playerId)]?.layers})),
      ...fate});
  };
  for(const row of qualified){
    compare(read('../'+row.source),row.source,{name:'natural-roster-exact-300'});
  }
  for(const [major,id,alt] of [['炎','legacy_rule_014','legacy_rule_015'],['谢拉格','legacy_rule_017','legacy_rule_016']]){
    const row=routeOrigins.find(row=>row.seats.some(seat=>seat.major===major&&!seat.failures.length));
    if(!row)continue;
    const ledger=read('../'+row.source),seat=ledger.receipts.find(r=>r.major===major);
    const list=major==='炎'?[[id,null],...['martial','forge','harvest'].map(blessing=>[alt,blessing])]:[[id,null],[alt,null]];
    for(const [routeId,blessing] of list){
      compare(ledger,row.source,{name:blessing?`${routeId}-${blessing}`:routeId,expectedRoute:routeId,edit:seats=>{
        const p=seats.find(player=>player.playerId===seat.player);
        const bondId=seat.majorLayerBondId;
        p.weishuResearchRoutes=[{bondId,routeId,...(blessing?{blessing,members:p.bonds[bondId].count}:{})}];
      }});
      if(blessing){
        const caseResult=cases.at(-1);
        const stats=caseResult.results.find(r=>r.seats.includes(seat.player)).routeStats?.[seat.player]?.[routeId];
        assert.ok(stats?.blessed>=8,'Boss comparison omitted the chosen blessing');
      }
    }
  }
  fs.writeFileSync(new URL(`../reports/${reportFolder}/boss-exact-300${group?'-'+group:''}.json`,import.meta.url),
    JSON.stringify({scope:'EXACT_300_RESEARCH_ONLY',candidateDigest,...(traitDigest?{traitDigest}:{}),cases})+'\n');
  console.log(JSON.stringify(cases.map(c=>[c.name,c.seed,c.damage,c.seconds])));
}

if(candidateDigest){finalBossCases();process.exit(0);}

const trials=[variant({name:'mizuki-full-gear-control'})];
trials.push(variant({name:'mizuki-normalize-main-only',
  mainOnly:new Map(natural.receipts.map(row=>[row.player,row.majorLayerBondId]))}));
for(const index of [0,1]) trials.push(variant({name:'mizuki-remove-'+mizuki.items[index],
  edit:seats=>adjustMizuki(seats,u=>{u.items.splice(index,1);})}));
trials.push(variant({name:'mizuki-no-inherited-final-atk',editBattle:b=>b.on('weishuDevourInheritance',e=>{
  if(isMizuki(e.unit))delete e.mods.atkFinal;
},{priority:-500})}));
for(const key of ['bond:suntShip','gar:garrison_07_b','custom:egir:growth']){
  trials.push(variant({name:'mizuki-without-'+key,editBattle:b=>b.on('deploy',({unit})=>{
    if(isMizuki(unit))b.after(0,()=>{
      const buff=unit.findBuff(key);
      assert.ok(buff,key+' missing on Mizuki');
      delete buff.mods.atkPct;
      delete buff.mods.atkFlat;
      unit.markDirty();
    });
  })}));
}

const root=new URL('../results/',import.meta.url);
const search=fs.readdirSync(root).filter(n=>/^v59-rc2-(fixed|transition)-[A-E]$/.test(n)).sort();
const wanted=['victoriaShip','iberiaShip','yanShip','kjeragShip'];
const titles={victoriaShip:'fire-cannon',iberiaShip:'tide-hunter',yanShip:'ember-real-boss',kjeragShip:'shatter-real-boss'};
const names={victoriaShip:'维多利亚',iberiaShip:'伊比利亚',yanShip:'炎',kjeragShip:'谢拉格'};
const cases={victoriaShip:'legacy_rule_019',iberiaShip:'legacy_rule_030',yanShip:'legacy_rule_014',kjeragShip:'legacy_rule_017'};
const sources={};
for(const folder of search)for(const file of fs.readdirSync(new URL(folder+'/',root)).filter(f=>/^\d.*\.json$/.test(f))){
  const source=read('../results/'+folder+'/'+file);
  if(!source.executionPassed||inputsOf(source).length!==4)continue;
  for(const id of wanted){
    const seat=source.receipts.find(r=>r.major===names[id]&&r.targetEliteOnBoard===8&&r.targetEliteGearOnBoard===16&&r.equipmentProven);
    if(!seat||sources[id])continue;
    const input=inputsOf(source).find(p=>p.playerId===seat.player);
    if(!input?.bonds[id]?.active||input.bonds[id].count<6)continue;
    sources[id]={source,seat,file:folder+'/'+file};
  }
}
for(const id of wanted){
  if(!sources[id])continue;
  const {source,seat,file}=sources[id], route=cases[id], roster=inputsOf(source);
  const edit=seats=>{
    const p=seats.find(row=>row.playerId===seat.player);
    p.weishuResearchRoutes=[{bondId:id,routeId:route}];
  };
  const mainOnly=id==='kjeragShip'?new Map(source.receipts.map(row=>[row.player,row.majorLayerBondId])):null;
  const add=result=>trials.push({...result,origin:file,owner:seat.player,
    own:result.results.find(r=>r.seats.includes(seat.player))?.routeStats[seat.player]?.[result.expectedRoute]??null});
  add(variant({name:titles[id],roster,edit,expectedRoute:route,mainOnly}));
  if(id==='yanShip'){
    trials.push({...variant({name:'ember-real-boss-human-artistry',roster,expectedRoute:'legacy_rule_015',edit:seats=>{
      edit(seats);
      const p=seats.find(row=>row.playerId===seat.player);
      p.weishuResearchRoutes=[{bondId:id,routeId:'legacy_rule_015',blessing:'martial',members:p.bonds[id].count}];
    }}),origin:file});
    for(const value of candidate.routeTrials.find(x=>x.route===route).candidateEmberBases){
      const base=data.config.weishuRC1.routes[route];
      trials.push({...variant({name:titles[id]+'-'+value,roster,edit,
        replaceNumeric:{[route]:{...base,extras:{...base.extras,rc2EmberBase:value}}},expectedRoute:route}),origin:file});
    }
  }
  if(id==='kjeragShip'){
    for(const curve of candidate.routeTrials.find(x=>x.route===route).candidateCurves){
      add(variant({name:titles[id]+'-'+curve.at300,roster,edit,mainOnly,expectedRoute:route,
        replaceNumeric:{[route]:{...data.config.weishuRC1.routes[route],rc2Slope200To300:curve.slope200To300}}}));
    }
    add(variant({name:titles[id]+'-eternal',roster,mainOnly,expectedRoute:'legacy_rule_016',edit:seats=>{
      edit(seats);
      seats.find(row=>row.playerId===seat.player).weishuResearchRoutes[0].routeId='legacy_rule_016';
    }}));
  }
}
fs.writeFileSync(report,JSON.stringify({scope:'RC2_CONTROLLED_NATIVE_BOSS_NOT_FORMAL',mizukiItems:mizuki.items,
  missing:wanted.filter(id=>!sources[id]),trials})+'\n');
console.log(JSON.stringify({cases:trials.map(x=>({name:x.name,seconds:x.seconds,damage:x.damage,mizuki:x.mizukiDamage,own:x.own})),
  missing:wanted.filter(id=>!sources[id])}));
