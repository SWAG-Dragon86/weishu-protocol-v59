import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { measureBattle } from '../src/v59-battle-measurement.mjs';
import { rcDigest } from '../src/v59-rc1-data.mjs';
import { candidateDigest, engine } from './prepare-v59-rc1.mjs';

const engineImport=file=>import(pathToFileURL(path.join(engine,file)));
const [{getData},{setGameData},{makeBattle,enemyRec},{GameData}]=await Promise.all([
  engineImport('server/data.js'),engineImport('server/sim/content/support/index.js'),
  engineImport('test/helpers/battleHarness.js'),engineImport('server/match/gamedata.js'),
]);

const read=name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url),'utf8'));
const report=new URL('../reports/v59-rc2/',import.meta.url);
const proposal=read('../rc2/RC2_数值候选与验证边界.json');
const data=getData(), base=data.config.weishuRC1;
assert.equal(proposal.rc1Digest,rcDigest);
assert.equal(base.digest,rcDigest);
const gd=new GameData(data,'mode_multi_normal');
const gear=['chess_item_1_01_e_b','chess_item_1_02_e_b'];
const checkpoints=[200,300,1001,1600,3000,10000];
const scenarios=[
  {id:'single',def:100,res:20,targets:1},{id:'high-def',def:3500,res:20,targets:4},
  {id:'high-res',def:100,res:85,targets:4},{id:'boss',def:600,res:40,targets:4,boss:true},
];
const tiles=[[9,6],[10,6],[11,6],[12,6],[9,5],[10,5],[11,5],[12,5]];
const near=(x,y)=>assert.ok(Math.abs(x-y)<=1e-6*Math.max(1,Math.abs(x),Math.abs(y)),`${x} != ${y}`);

function unitsOf(bondId,count=8){
  const identities=new Set();
  const candidates=Object.values(data.chess).filter(row=>row.weishuRC1Id&&!row.isGolden&&row.visible&&
    row.bonds.includes(bondId)&&gd.poolCopies(row.chessId)>0&&gd.mergeCount(row.chessId)>1&&
    data.chess[gd.goldenIdOf(row.chessId)]?.isGolden)
    .sort((a,b)=>a.tier-b.tier||a.chessId.localeCompare(b.chessId));
  const selected=candidates.filter(row=>identities.size<count&&!identities.has(row.charId)&&identities.add(row.charId));
  assert.equal(selected.length,count,bondId+' needs distinct originally obtainable identities');
  return selected.map((row,i)=>{
    const [tileRow,col]=tiles[i]??[13,6];
    return {uid:i+1,kind:'chess',chessId:gd.goldenIdOf(row.chessId),row:tileRow,col,dir:'RIGHT',items:gear.slice()};
  });
}

function trial({bundle=data,units,bondId,layers,route,blessing,scenario,seconds=60,setup}) {
  setGameData(bundle);
  const players=[{playerId:'p1',units,bonds:{[bondId]:{active:true,count:units.length,tier:3,layers}},
    ...(route?{weishuResearchRoutes:[{bondId,routeId:route,...(blessing?{blessing,members:units.length}:{})}]}:{})}];
  const h=makeBattle({data:bundle,players,seed:217,autoFinish:false,recordEvents:false,hooks:[],
    kind:scenario.boss?'boss':'normal',timeLimit:seconds,flags:{layerGainsEnabled:false,bondLayerCap:Number.MAX_SAFE_INTEGER}});
  const measured=measureBattle(h.b), hpLedger={}, observed=[], times={}, nativeHits={}, devotion=[], lifecycle=[];
  h.b.on('hpChanged',({target,credit,dmg,hpRemoved,amount,kind})=>{
    if(target.side!=='enemy'||hpRemoved<=0)return;
    const key=credit?.ownerUnit?.defId??credit?.defId??'environment';
    const row=hpLedger[key]??={damage:0,byType:{},byTag:{},hits:0};
    row.damage+=hpRemoved; row.hits++;
    row.byType[dmg?.type??kind]=(row.byType[dmg?.type??kind]??0)+hpRemoved;
    for(const tag of dmg?.tags??[])row.byTag[tag]=(row.byTag[tag]??0)+hpRemoved;
    if(dmg?.tags?.some(t=>String(t).startsWith('custom:'))){
      const tag=dmg.tags.find(t=>String(t).startsWith('custom:'));
      const piece=nativeHits[tag]??={count:0,largestInput:0,largestApplied:0,removed:0};
      piece.count++; piece.largestInput=Math.max(piece.largestInput,dmg.amount??0);
      piece.largestApplied=Math.max(piece.largestApplied,amount??0); piece.removed+=hpRemoved;
    }
  });
  h.b.on('weishuDevourInheritance',e=>devotion.push({time:h.b.time,uid:e.unit?.uid??null,mods:{...e.mods},
    targets:e.targets?.map(v=>({uid:v.uid,id:v.defId,atk:v.base.atk,hp:v.base.maxHp}))??[]}),{priority:-1000});
  for(const type of ['deploy','death'])h.b.on(type,({unit})=>{
    if(unit.side==='ally'&&unit.kind==='op')lifecycle.push({time:h.b.time,type,uid:unit.uid,id:unit.defId});
  });
  let championDamage=0;
  h.b.on('hpChanged',({credit,target,hpRemoved})=>{
    if(target.side==='enemy'&&hpRemoved>0&&credit?.findBuff('custom:kazimierz:champion'))championDamage+=hpRemoved;
  });
  h.b.on('skillStart',({unit,skill})=>{ if(unit.side==='ally'&&unit.kind==='op'){
    const row=times[unit.uid]??=[];row.push({t:h.b.time,skill:skill.id});
  }});
  h.step();
  const e=enemyRec({key:'rc2_highhp_probe',hp:1e11,def:scenario.def,res:scenario.res,speed:0,atk:450,
    range:2,immunities:scenario.boss?{frozen:true,stun:true}:undefined});
  const enemies=Array.from({length:scenario.targets},(_,i)=>h.b.spawnEnemy(e.key,{def:e,
    pos:[scenario.boss?[2,3,4,5][i]:9+i,7],...(scenario.boss&&i===0?{tag:'boss'}:{})}));
  assert.ok(enemies.every(Boolean));
  setup?.(h,enemies);
  const names=['bond:egir:devour','custom:kazimierz:champion','custom:ursus:merit','bond:sargon'];
  const buffs={};
  for(let step=0;step<seconds*2;step++){
    h.run(.5);
    for(const u of h.b.allyUnits){
      if(u.kind!=='op')continue;
      for(const key of names){
        const buff=u.findBuff(key);
        if(!buff)continue;
        const info=buffs[u.uid+'|'+key]??={uid:u.uid,id:u.defId,key,seconds:0,mods:buff.mods,attackCountMin:u.stats.attacks};
        info.seconds+=.5;info.attackCountMax=u.stats.attacks;
      }
    }
    if([0,1,9,29,59,119,239].includes(step)) observed.push({time:h.b.time,units:h.b.allyUnits.filter(u=>u.kind==='op')
      .map(u=>({uid:u.uid,id:u.defId,alive:u.alive,deployed:u.deployed,atk:u.s.atk,interval:u.s.interval,
        maxHp:u.s.maxHp,hp:u.hp,aspd:u.s.aspd,atkBase:u.base.atk,attackCount:u.stats.attacks}))});
  }
  const measuredBattle=measured();
  assert.equal(h.b.errorCount+measuredBattle.nestedExtra,0);
  assert.ok(enemies.every(enemy=>enemy.hp>0),'High-HP sensitivity run reached the cap');
  const operators=h.b.allyUnits.filter(u=>u.kind==='op').map(u=>({uid:u.uid,id:u.defId,alive:u.alive,atk:u.s.atk,
    def:u.s.def,maxHp:u.s.maxHp,aspd:u.s.aspd,
    interval:u.s.interval,skill:u.skill?.id,module:u.def.loadout?.moduleId,attackCount:u.stats.attacks,
    damage:u.stats.dmg,healing:u.stats.heal,taken:u.stats.taken}));
  return {...measuredBattle,operators,observed,buffs,devotion,times,hpLedger,nativeHits,lifecycle,championDamage,
    mechanics:h.b.weishuResearchStats?.p1?.[route]??null};
}

function mechanismTrials(){
  const out=[];
  for(const layers of checkpoints){
    const egir={units:unitsOf('egirShip'),bondId:'egirShip',layers,scenario:scenarios[2]};
    const native=trial(egir);
    const evolved=trial({...egir,route:'legacy_rule_022'});
    assert.ok(evolved.mechanics?.devours>0,'Eligible native sacrifices must exist');
    out.push({route:'legacy_rule_022',layers,control:native,active:evolved,dpsChange:evolved.dps-native.dps});

    const cavalry={units:unitsOf('kazimierzShip'),bondId:'kazimierzShip',layers,scenario:scenarios[2]};
    const common=trial(cavalry);
    const champion=trial({...cavalry,route:'legacy_rule_026'});
    assert.ok(champion.mechanics?.champions>0);
    out.push({route:'legacy_rule_026',layers,control:common,active:champion,dpsChange:champion.dps-common.dps});

    const input={units:unitsOf('ursusShip'),bondId:'ursusShip',layers,scenario:scenarios[2],route:'legacy_rule_032'};
    const quiet=trial(input);
    const merit=trial({...input,setup(h){
      const u=h.unit(1);
      h.b.after(10,()=>{
        const def=enemyRec({key:'rc2_merit_counted',hp:20,def:0,speed:0,atk:0});
        const target=h.b.spawnEnemy(def.key,{def,pos:[10,7]});
        h.b.dealDamage({source:u,target,amount:50,type:'true',canDodge:false});
      });
    }});
    const nextBattle=trial(input);
    assert.ok(merit.mechanics?.merit>0);
    assert.equal(nextBattle.mechanics?.merit??0,0);
    assert.ok(!Object.keys(nextBattle.buffs).some(key=>key.includes('custom:ursus:merit')));
    out.push({route:'legacy_rule_032',layers,control:quiet,active:merit,nextBattle,dpsChange:merit.dps-quiet.dps});
  }
  return out;
}

function withBondSlope(id,slope){
  return {...data,config:{...data.config,weishuRC1:{...base,
    bonds:{...base.bonds,[id]:{...base.bonds[id],slope}}}}};
}
function withRoutePatch(id,patch){
  return {...data,config:{...data.config,weishuRC1:{...base,routes:{...base.routes,[id]:{...base.routes[id],...patch}}}}};
}
function statusStimulus(status) {
  return (h,[target])=>{
    // A controlled status opportunity through Battle's status API, shared by all variants.
    const u=h.unit(1);
    for(const time of [5,15,25,35,45]) h.b.after(time,()=>h.b.applyStatus(target,status,{source:u,duration:4}));
  };
}

function slopeMatrix(){
  const rows=[];
  for(const row of proposal.bondTrials){
    const id=row.bondId, units=unitsOf(id);
    near(base.bonds[id].slope,row.controlSlope);
    for(const layers of checkpoints){
      for(const scenario of scenarios){
        const input={units,bondId:id,layers,scenario,seconds:id==='sargonShip'?150:60};
        const control=trial(input);
        const trials=row.testSlopes.map(slope=>({slope,result:trial({...input,bundle:withBondSlope(id,slope)})}));
        if(layers===200)for(const variation of trials)near(control.damage,variation.result.damage);
        rows.push({bondId:id,name:row.name,layers,scenario:scenario.id,controlSlope:row.controlSlope,
          roster:units.map(unit=>unit.chessId),control,trials,hold:row.status==='HOLD'});
      }
    }
    console.log(id,units.map(unit=>unit.chessId).join(','));
  }
  return rows;
}

function routeMatrix(){
  const ember=proposal.routeTrials.find(row=>row.route==='legacy_rule_014');
  const shatter=proposal.routeTrials.find(row=>row.route==='legacy_rule_017');
  near(base.routes[shatter.route].base,shatter.controlBase);near(base.routes[shatter.route].perLayer,shatter.controlPerLayer);
  const installed=fs.readFileSync(new URL('../运行环境/v59-rc1-engine/server/sim/weishuResearchEvolution.js',import.meta.url),'utf8');
  assert.ok(installed.includes(`rc2EmberBase ?? ${ember.controlEmberBase}`) &&
    installed.includes(`+ ${ember.perLayer} * (layers - 200)`));
  const yanUnits=unitsOf('yanShip'), kjeragUnits=unitsOf('kjeragShip'), rows=[];
  for(const layers of checkpoints){
    for(const scenario of scenarios){
      const yan={units:yanUnits,bondId:'yanShip',layers,scenario,route:ember.route};
      const control=trial(yan);
      const variants=ember.candidateEmberBases.map(value=>({value,result:trial({...yan,bundle:withRoutePatch(ember.route,
        {extras:{...base.routes[ember.route].extras,rc2EmberBase:value}})})}));
      rows.push({route:ember.route,name:ember.name,layers,scenario:scenario.id,control,variants,
        comparison:trial({...yan,route:'legacy_rule_015',blessing:'martial'})});
    }
    const ice={units:kjeragUnits,bondId:'kjeragShip',layers,scenario:scenarios[3],route:shatter.route,setup:statusStimulus('freeze')};
    const control=trial(ice);
    assert.ok(control.nativeHits['custom:kjerag:break']?.count>0,'No legal direct attack consumed virtual freeze');
    const variants=shatter.candidateCurves.map(curve=>({value:curve.at300,coefficient:curve.base+
      Math.min(layers-200,100)*curve.slope200To300+Math.max(layers-300,0)*curve.slopeAbove300,
      result:trial({...ice,bundle:withRoutePatch(shatter.route,{rc2Slope200To300:curve.slope200To300})})}));
    rows.push({route:shatter.route,name:shatter.name,layers,scenario:'controlled-virtual-freeze',control,variants,
      comparison:trial({...ice,route:'legacy_rule_016'})});
  }
  return rows;
}

function calibrateGrowth(){
  const evidence=read('../reports/v59-rc2/phase-growth.json').growth;
  return proposal.bondTrials.flatMap(row=>{
    const {bondId,name}=row;
    const maturity=evidence.find(entry=>entry.id===bondId).transition.mature;
    if(maturity.layersPer90GameSeconds===null)return [{bondId,name,maturity,unavailable:true}];
    const addedLayers=Math.round(maturity.layersPer90GameSeconds);
    const units=unitsOf(bondId);
    return scenarios.map(scenario=>({bondId,name,maturity,addedLayers,scenario:scenario.id,
      measurements:[row.controlSlope,...row.testSlopes].map(slope=>{
        const input={units,bondId,scenario,bundle:withBondSlope(bondId,slope),seconds:bondId==='sargonShip'?150:60};
        const start=trial({...input,layers:300});
        const end=trial({...input,layers:300+addedLayers});
        return {slope,startDps:start.dps,endDps:end.dps,deltaDps:end.dps-start.dps,
          relativeDps:start.dps?end.dps/start.dps-1:null,
          start:{operators:start.operators,nativeHits:start.nativeHits},
          end:{operators:end.operators,nativeHits:end.nativeHits}};
      })}));
  });
}

export { trial, unitsOf, scenarios, statusStimulus, enemyRec, data, setGameData };

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert.equal(candidateDigest,null,'Use check-v59-rc2-final.mjs for the final candidate');
  const mode=process.argv[2];
  const runners={slopes:slopeMatrix,routes:routeMatrix,mechanisms:mechanismTrials,calibrate:calibrateGrowth};
  assert.ok(Object.hasOwn(runners,mode));
  try {
    const rows=runners[mode]();
    fs.writeFileSync(new URL(mode+'-native.json',report),JSON.stringify({scope:'RC2_ISOLATED_NOT_FORMAL',digest:rcDigest,rows})+'\n');
    console.log(mode,rows.length);
  } finally {setGameData(null);}
}
