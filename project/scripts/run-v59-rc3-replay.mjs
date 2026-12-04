import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { engine, root, candidateDigest, traitDigest, convergenceProfile, rc3Balance, rc3Calibration, rc3Convergence, reportFolder } from './prepare-v59-rc1.mjs';
import { measureBattle } from '../src/v59-battle-measurement.mjs';

assert.ok(rc3Balance, 'Use --rc3-final-balance');
const load = file => import(pathToFileURL(path.join(engine,file)));
const [{getData},{makeMatch},{GameData},{setGameData},{DIR_VEC:facings}] = await Promise.all([
  load('server/data.js'),load('test/match/harness.js'),load('server/match/gamedata.js'),
  load('server/sim/content/support/index.js'),load('server/sim/dir.js'),
]);
const data=getData(), numeric=data.config.weishuRC1;
assert.equal(numeric.candidateDigest,candidateDigest);
assert.equal(data.config.weishuTraitV12.digest,traitDigest);
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
const auditFolder='reports/v59-rc3/audit-source/';
const input=process.argv.find(x=>x.startsWith('--input='))?.slice(8)??auditFolder+'44席分层抽样回放输入.json';
const mode=process.argv.find(x=>x.startsWith('--mode='))?.slice(7)??'standard';
const [part,parts]=(process.argv.find(x=>x.startsWith('--part='))?.slice(7)??'0/1').split('/').map(Number);
assert.ok(Number.isInteger(part)&&Number.isInteger(parts)&&part>=0&&part<parts);
const outputIndex=Number(process.argv.find(x=>x.startsWith('--output-index='))?.slice('--output-index='.length)??part);
assert.ok(Number.isSafeInteger(outputIndex)&&outputIndex>=0);
assert.ok(['search','refine','standard','bosses','team','fresh-team','stress','history','calibrate','main-off',
  'layout-acceptance','layout-stress','convergence-training','convergence-holdout','convergence-stress',
  'devour-diagnosis','boss-credit'].includes(mode),mode);
const grid=process.argv.find(x=>x.startsWith('--grid='))?.slice('--grid='.length)??'rc3/calibration-grid.json';
const calibration=mode==='calibrate'?read(grid):{};
const records=read(input), baseline=JSON.parse(fs.readFileSync(path.join(root,auditFolder,'44席_140场独立对照.json')));
const originalByKey=new Map(baseline.rows.map(r=>[JSON.stringify([r.source,r.target,r.route,r.blessing]),r]));
const rosterSources=new Map();
for(const row of records){
  if(!['team','fresh-team','bosses','boss-credit'].includes(mode)){
    assert.ok(row.target&&row.bondId&&Array.isArray(row.routes),`${mode} needs per-seat replay records: ${input}`);
  }
  const rel=row.source;
  assert.match(rel,/^results\/[-\w]+\/[-\w]+\.json$/u);
  if(!rosterSources.has(rel)){
    const ledger=read(rel);
    assert.ok(ledger.executionPassed&&ledger.reachedPrep===50&&ledger.battleCounters.nativeServerConstructed>0&&
      !ledger.battleCounters.fakeServerConstructed&&ledger.moneyLedger&&ledger.bossPreview?.battleInputs?.length===2,rel);
    assert.equal(ledger.bossPreview.maxHp,12000000);
    rosterSources.set(rel,ledger.bossPreview.battleInputs);
  }
  assert.deepEqual(row.inputs,rosterSources.get(rel),'Snapshot drift '+rel);
}
// Each trial changes an existing mechanism in its own units. The 11 covenant slopes are held
// while measuring the 300-layer anchor. A linear taper is measured separately for Laterano.
const search = {
  'legacy_rule_012':[.35,.8], 'legacy_rule_013':[.35,.55],
  'legacy_rule_014':[.17,.45], 'legacy_rule_015':[.15,.4],
  'legacy_rule_018':[.28,.55], 'legacy_rule_019':[12000,26000],
  'legacy_rule_020':[1,3], 'legacy_rule_021':[.12,.33],
  'legacy_rule_022':[.7,1.8,3.8],
  'legacy_rule_024':[1.2,3.2], 'legacy_rule_025':[.6,1.6],
  'legacy_rule_026':[.8,2.2], 'legacy_rule_027':[.5,1.1],
  'legacy_rule_028':[1.2,3.4], 'legacy_rule_029':[.3,.9],
  'legacy_rule_030':[12,30], 'legacy_rule_031':[.55,1.4],
  'legacy_rule_032':[30,75], 'legacy_rule_033':[.28,.72],
};
const additiveBond = {lateranoShip:[.18,.4],victoriaShip:[.16,.35],lethaniaShip:[.20,.45],
  ursusShip:[.2,.45],yanShip:[.2,.45],kazimierzShip:[.35,.7],egirShip:[.15,.3],siracusaShip:[600,1250],
  iberiaShip:[.04,.10],sargonShip:[2,4]};
const refinement={'legacy_rule_018':[.85,1.1],'legacy_rule_019':[38000,44000],
  'legacy_rule_022':[3.8,5.5],'legacy_rule_025':[3.2,4.6],'legacy_rule_029':[1.2,1.6]};
const sum=(rows,fn)=>rows.reduce((n,x)=>n+fn(x),0);
const buildFor=(probe)=>{
  if(!probe)return data;
  const {family,id,anchorDelta,fields,numbers}=probe;
  const original=numeric[family][id];
  return {...data,config:{...data.config,weishuRC1:{...numeric,[family]:{...numeric[family],
    [id]:{...original,...fields,rc3:{...original.rc3,...numbers,anchorDelta:anchorDelta??original.rc3?.anchorDelta}}}}}};
};
function faceDevourChain(units) {
  const pieces=units.filter(unit=>unit.kind==='chess');
  const tiles=new Map(pieces.map(unit=>[`${unit.row}/${unit.col}`,unit]));
  const first=pieces.find(unit=>unit.chessId==='chess_char_4_09_b');
  if(!first)return;
  function pathFrom(unit,visited) {
    const options=Object.entries(facings).flatMap(([dir,[dr,dc]])=>{
      const next=tiles.get(`${unit.row+dr}/${unit.col+dc}`);
      if(!next||visited.has(next.uid))return [];
      return [[{unit,dir},...pathFrom(next,new Set([...visited,next.uid]))]];
    });
    return options.sort((a,b)=>b.length-a.length)[0]??[];
  }
  for(const {unit,dir} of pathFrom(first,new Set([first.uid])))unit.dir=dir;
}
function run(rec,trial){
  const {route=null,blessing=null,probe=null,layers=300,bossId='boss_5',team=false,natural=false,noMajor=false,
    creditControl=false}=trial;
  const layout=trial.layout??probe?.layout??null;
  const bundle=buildFor(probe);
  setGameData(bundle);
  const h=makeMatch({data:bundle,mode:'coop',difficulty:'ABYSS',humans:4,bots:0,seed:rec.seed,
    fake:false,clientCombat:false,instant:true,captureFrames:false});
  const match=h.m;
  try{
    h.start();h.toPrep(1);
    match.gd=new GameData(bundle,'mode_multi_abyss');
    match.round=match.gd.bossRound;
    match.bossId=bossId;
    match.bossPairs=rec.inputs.map(field=>field.players.map(p=>p.playerId));
    match.bossWaves=null;
    const players=structuredClone(rec.inputs.flatMap(field=>field.players));
    const selected=players.find(p=>p.playerId===rec.target);
    const historicalRoute=selected?.weishuResearchRoutes?.find(r=>r.bondId===rec.bondId);
    const sameHistory=Boolean(historicalRoute?.routeId===route&&
      (route!=='legacy_rule_015'||historicalRoute?.blessing===blessing));
    const originalFacing=selected?.units.filter(u=>u.kind==='chess').map(({uid,row,col,dir})=>({uid,row,col,dir}))??[];
    if(!team){
      assert.ok(selected?.bonds[rec.bondId]?.count>=6);
      assert.ok(selected.units.filter(u=>u.kind==='chess').length===8);
    }
    if(layout){
      if(layout==='carry-chain'){
        assert.ok(rec.bondId==='egirShip'&&(route==='legacy_rule_022'||route===null));
        faceDevourChain(selected.units);
      }else{
        assert.ok(Object.hasOwn(facings,layout),'Unknown facing '+layout);
        for(const unit of selected.units.filter(u=>u.kind==='chess'))unit.dir=layout;
      }
    }
    for(const player of players){
      const receipt=rec.seats.find(x=>x.player===player.playerId);
      assert.ok(receipt&&(team||player!==selected||!receipt.failures.length));
      match.players.get(player.playerId).lp=receipt.lp;
      if(team){
        if(!natural)player.bonds[receipt.bondId].layers=layers;
      }else if(player===selected){
        player.bonds[rec.bondId].layers=layers;
        if(noMajor)Object.assign(player.bonds[rec.bondId],{active:false,count:0,tier:0,layers:0});
        player.weishuResearchRoutes=route?[{bondId:rec.bondId,routeId:route,
          ...(blessing?{blessing,members:player.bonds[rec.bondId].count}:{})}]:[];
        if(!sameHistory)player.weishuGrowth=[];
      }else{
        player.units=[];player.playerEffects=[];player.deviceOverrides={};player.weishuResearchRoutes=[];player.weishuGrowth=[];
        for(const bond of Object.values(player.bonds))Object.assign(bond,{count:0,active:false,tier:0,layers:0});
      }
    }
    const native=match.newBattle, fields=[], hits=[], inheritance=[], lifecycle=[], bossForms=new Set();
    match.newBattle=function(options,other){
      const actual=options.players.map(mapped=>({...players.find(p=>p.playerId===mapped.playerId),
        side:mapped.side,colOffset:mapped.colOffset,lpForBoss:mapped.lpForBoss}));
      const b=native.call(this,{...options,players:actual},other), measure=measureBattle(b);
      fields.push({b,measure,id:options.fieldId,players:actual.map(p=>p.playerId)});
      if(creditControl){
        const dealDamage=b.dealDamage.bind(b);
        b.dealDamage=(...args)=>{
          const [request]=args;
          return args.length===1&&request.source===null&&request.target?.bossPool&&
            request.tags?.includes('bond:sargon')&&request.tags.includes('periodic')
            ? dealDamage({...request,credit:undefined})
            : dealDamage(...args);
        };
      }
      b.on('hpChanged',e=>{
        if(e.hpRemoved<=0)return;
        if(e.dmg?.tags?.includes('bond:egir:devour')){
          lifecycle.push({t:b.time,field:options.fieldId,owner:e.target.ownerId,uid:e.target.uid,
            unit:e.target.defId,kind:'devour-hp-loss',hpRemoved:e.hpRemoved,actorUid:e.credit?.uid,
            hpAfter:e.target.hp,def:e.target.s.def});
        }
        if(!e.target?.isBoss)return;
        bossForms.add(e.target.defId);
        hits.push({t:b.time,owner:e.credit?.side==='ally'?e.credit.ownerId:null,actor:e.credit?.defId??null,
          actorUid:e.credit?.uid??null,source:e.source?.defId??null,sourceKind:e.source?.kind??null,
          actorAlive:e.credit?.alive??null,actorDeployed:e.credit?.deployed??null,
          target:e.target.defId,damage:e.hpRemoved,type:e.dmg?.type??null,tags:e.dmg?.tags??[]});
      });
      const beforeInheritance=new WeakMap();
      b.on('weishuDevourInheritance',e=>beforeInheritance.set(e.mods,{...e.mods}),{priority:1000});
      b.on('weishuDevourInheritance',e=>inheritance.push({owner:e.playerId,unit:e.unit?.defId,uid:e.unit?.uid,t:b.time,
        inheritor:{atk:e.unit.s.atk,maxHp:e.unit.s.maxHp,def:e.unit.s.def},
        victims:e.targets.map(v=>({uid:v.uid,id:v.defId,atk:v.base.atk,maxHp:v.base.maxHp,def:v.base.def,
          currentHp:v.hp,currentDef:v.s.def})),nativeMods:beforeInheritance.get(e.mods),
        mods:{...e.mods}}),{priority:-1000});
      for(const kind of ['deploy','death'])b.on(kind,({unit,reason})=>{
        if(unit.kind==='op'&&unit.side==='ally')lifecycle.push({t:b.time,field:options.fieldId,owner:unit.ownerId,
          uid:unit.uid,unit:unit.defId,kind,reason});
      });
      return b;
    };
    match.startFinalAssault(false);
    const pool=match.bossPool,runner=match.runner;
    assert.ok(pool.maxHp>0&&fields.length===2&&fields.every(f=>f.b.sharedBoss===pool));
    if(bossId==='boss_5')assert.equal(pool.maxHp,12000000);
    while(runner.time<60&&runner.fields.some(field=>field.live))runner._tick();
    runner.stop();
    const damage=pool.maxHp-pool.hp;
    const totals=Object.fromEntries(players.map(p=>[p.playerId,sum(hits.filter(x=>x.owner===p.playerId),x=>x.damage)]));
    const terrain=sum(hits.filter(x=>x.owner===null),x=>x.damage);
    assert.ok(Math.abs(sum(hits,x=>x.damage)-damage)<.05);
    for(const [id,value] of Object.entries(totals))assert.ok(Math.abs((pool.byPlayer.get(id)??0)-value)<.05,id);
    if(!team)assert.ok(Object.entries(totals).every(([id,value])=>id===rec.target||value===0));
    const results=fields.map(({b,measure,id,players})=>({id,players,measured:measure(),routes:b.weishuResearchStats??{},
      operators:b.allyUnits.filter(u=>u.kind==='op').map(u=>({owner:u.ownerId,uid:u.uid,id:u.defId,
        alive:u.alive,deployed:u.deployed,atk:u.s.atk,maxHp:u.s.maxHp,def:u.s.def,res:u.s.res,
        damage:u.stats.dmg,taken:u.stats.taken,heal:u.stats.heal,attacks:u.stats.attacks}))}));
    const errors=match.errorCount+runner.crashes+sum(results,r=>r.measured.errors), recursion=sum(results,r=>r.measured.nestedExtra);
    assert.equal(errors+recursion,0);
    const credit=team?sum(Object.values(totals),x=>x):totals[rec.target];
    const original=originalByKey.get(JSON.stringify([rec.source,rec.target,route,blessing]));
    return {candidateDigest,seed:rec.seed,source:rec.source,strategy:rec.strategy,major:rec.major,target:rec.target??null,
      route,blessing,probe,layout,bossId,team,natural,noMajor,...(mode==='boss-credit'?{creditControl}:{}),
      layers:natural?null:layers,sameHistory,historyRoute:historicalRoute?.routeId??null,
      ...(layout?{facingChanges:originalFacing.flatMap(row=>{
        const facing=selected.units.find(u=>u.uid===row.uid).dir;
        return facing===row.dir?[]:[{...row,to:facing}];
      })}:{}),
      seconds:runner.time,pool:pool.maxHp,remaining:pool.hp,credit,credits:totals,terrain,damage,errors,recursion,
      meetsSingleFloor:!team&&(runner.time>=60-1e-6||pool.hp===0)&&credit>=3000000,dpsOverStandardWindow:credit/60,
      auditOriginalCredit:original?.credits[rec.target]??null,
      bossForms:[...bossForms],results,inheritance,lifecycle,hits};
  }finally{match.dispose();}
}

const blessings=route=> route==='legacy_rule_015'?['martial','forge','harvest']:[null];
const candidateLayout=route=>rc3Calibration&&route==='legacy_rule_022'?'carry-chain':null;
const convergenceLayout=route=>convergenceProfile?.facing?.[route]??(route==='legacy_rule_030'?'RIGHT':candidateLayout(route));
const jobs=[];
for(const [index,record] of records.entries()){
  if(mode==='team'||mode==='fresh-team'){
    jobs.push([record,{team:true}],[record,{team:true,natural:true}]);
  }else if(mode==='boss-credit'){
    assert.ok(rc3Convergence);
    jobs.push([record,{team:true,natural:true,creditControl:true}],[record,{team:true,natural:true}]);
  }else if(mode==='bosses'){
    if(index===0)for(const bossId of Object.keys(data.bosses))jobs.push([record,{bossId,team:true}]);
  }else if(mode==='stress'){
    if(records.findIndex(x=>x.bondId===record.bondId)!==index)continue;
    for(const route of record.routes)for(const layers of [200,300,1001,1600,2200,3000,10000]){
      jobs.push([record,{route,layers,blessing:blessings(route)[0],layout:candidateLayout(route)}]);
    }
  }else if(mode==='history'){
    assert.equal(record.routes.length,1);
    const [route]=record.routes;
    const layout=candidateLayout(route);
    if(layout)jobs.push([record,{layout}]);
    jobs.push([record,{route,blessing:record.historicalBlessing,layout}]);
  }else if(mode==='main-off'){
    jobs.push([record,{noMajor:true}]);
  }else if(mode==='layout-acceptance'||mode==='layout-stress'){
    assert.ok(rc3Calibration);
    const route='legacy_rule_030';
    if(!record.routes.includes(route))continue;
    if(mode==='layout-acceptance')jobs.push([record,{route,layout:'RIGHT'}]);
    else if(records.findIndex(x=>x.bondId===record.bondId)===index){
      for(const layers of [200,300,1001,1600,2200,3000,10000])jobs.push([record,{route,layers,layout:'RIGHT'}]);
    }
  }else if(mode.startsWith('convergence-')){
    assert.ok(rc3Convergence);
    for(const route of record.routes){
      const series=mode==='convergence-stress'?[200,300,1001,1600,2200,3000,10000]:[300];
      const selectedBlessings=route==='legacy_rule_015'&&record.historicalBlessing?[record.historicalBlessing]:blessings(route);
      for(const layers of series)for(const blessing of selectedBlessings){
        jobs.push([record,{route,blessing,layers,layout:convergenceLayout(route)}]);
      }
    }
  }else if(mode==='devour-diagnosis'){
    for(const layout of [null,'carry-chain','RIGHT','DOWN']){
      jobs.push([record,{route:'legacy_rule_022',layout}]);
    }
    jobs.push([record,{route:'legacy_rule_022',layout:'carry-chain',
      probe:{id:'legacy_rule_022',family:'routes',anchorDelta:32}}]);
  }else if(mode==='calibrate'){
    for(const route of record.routes){
      if(!calibration[route])continue;
      for(const blessing of record.historicalBlessing?[record.historicalBlessing]:blessings(route)){
        jobs.push([record,{route,blessing}]);
        for(const {anchorDelta,fields,numbers,layout} of calibration[route]){
          jobs.push([record,{route,blessing,probe:{family:'routes',id:route,anchorDelta,fields,numbers,layout}}]);
        }
      }
    }
  }else{
    if(mode==='search'){
      const everyBond=records.filter(r=>r.bondId===record.bondId);
      if(![everyBond[0],everyBond[2]].includes(record))continue;
    }
    jobs.push([record,{}]);
    for(const route of record.routes)for(const blessing of blessings(route)){
      if(mode==='refine'&&!refinement[route])continue;
      const cfg={route,blessing,layout:mode==='standard'?candidateLayout(route):null};
      jobs.push([record,cfg]);
      if(mode==='refine')for(const anchorDelta of refinement[route]){
        jobs.push([record,{...cfg,probe:{family:'routes',id:route,anchorDelta}}]);
      }
      if(mode==='search'){
        for(const anchorDelta of search[route]??[])jobs.push([record,{...cfg,probe:{family:'routes',id:route,anchorDelta}}]);
        for(const anchorDelta of additiveBond[record.bondId]??[]){
          jobs.push([record,{...cfg,probe:{family:'bonds',id:record.bondId,anchorDelta}}]);
        }
      }
    }
  }
}
const reportDir=path.join(root,'reports',mode==='calibrate'&&!rc3Convergence?'v59-rc3-calibration':reportFolder);
const output=path.join(reportDir,mode+'-'+outputIndex+'.jsonl');
try{
  const writer=fs.openSync(output,'wx');
  try{
    for(const [index,[rec,trial]] of jobs.entries()){
      if(index%parts!==part)continue;
      const result=run(rec,trial);
      fs.writeSync(writer,JSON.stringify(result)+'\n');
      console.log(JSON.stringify({index,seed:result.seed,route:result.route,probe:result.probe,credit:result.credit,seconds:result.seconds}));
    }
  }finally{fs.closeSync(writer);}
}finally{setGameData(null);}
