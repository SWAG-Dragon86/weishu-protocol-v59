import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildRc1Data } from '../src/v59-rc1-data.mjs';
import { engine, root, candidateDigest } from './prepare-v59-rc1.mjs';
import path from 'node:path';
import { trial, unitsOf, scenarios, statusStimulus, enemyRec, data, setGameData } from './run-v59-rc2-battle.mjs';

const candidate=data.config.weishuRC1;
assert.ok(candidateDigest);
assert.equal(candidate.candidateDigest,candidateDigest);
const reference=buildRc1Data(root).data;
const controls=reference.config.weishuRC1;
const out=new URL('../reports/v59-rc2-final/native-directional.json',import.meta.url);
const levels=[200,300,1001,1600,3000,10000];
const rows=[];
const assertNear=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);

function burnSettlement(){
  const trace=[];
  const setup=(h,[target])=>{
    const battle=h.b,actor=h.unit(1);
    assert.ok(actor.s.atk>0);
    for(const ally of battle.allyUnits)battle.addBuff(ally,{key:'test:manual-attacks-only',flags:{disarm:true}});
    const damage=[];
    battle.on('hpChanged',({target:enemy,dmg,hpRemoved})=>{
      const tag=dmg?.tags?.find(t=>t==='custom:evolution:rc1-scorch'||t==='custom:evolution:rc1-ember');
      if(enemy===target&&tag)damage.push({t:battle.time,tag,input:dmg.amount,type:dmg.type,element:dmg.element,hpRemoved,mul:dmg.mul});
    });
    const expected=actor.s.atk*.155;
    assert.ok(expected>0&&expected<target.gaugeMax);
    const hit=()=>battle.dealDamage({source:actor,target,amount:1,type:'true',isAttack:true,canDodge:false});
    hit();
    assertNear(target.elem.burn,expected);
    assert.equal(damage.length,0,'A hit outside cooldown must fill the gauge without an HP conversion');
    target.elem.burn=target.gaugeMax-expected/2;
    hit();
    assert.equal(damage.length,1,'The triggering hit converts only the overflow');
    assertNear(damage[0].input,expected/2);
    hit();
    assert.equal(damage.length,2,'A locked gauge must convert the intended gauge intake');
    assertNear(damage[1].input,expected);
    battle.after(11,()=>{
      const ember=damage.filter(row=>row.tag.endsWith('ember'));
      assert.equal(ember.length,10);
      assert.ok(ember.every(row=>row.type==='elemental'&&row.element==='burn'&&row.input===2500));
      assert.ok(damage.every(row=>row.type==='elemental'));
      const prior=damage.length;
      hit();
      assert.equal(damage.length,prior,'Conversion must end with the cooldown');
      trace.push(...damage);
    });
  };
  const result=trial({units:unitsOf('yanShip'),bondId:'yanShip',route:'legacy_rule_014',
    scenario:scenarios[0],layers:300,seconds:12,setup});
  assert.equal(trace.length,12);
  return {trace,errors:result.errors,nestedExtra:result.nestedExtra};
}

function blessingBoundary(){
  return ['martial','forge','harvest'].map(blessing=>{
    const observed=[8,9].map(count=>{
      let mods;
      const result=trial({units:unitsOf('yanShip',count),bondId:'yanShip',layers:300,route:'legacy_rule_015',blessing,
        scenario:scenarios[0],seconds:5,setup:h=>{mods={...h.unit(1).findBuff('custom:yan:blessing')?.mods};}});
      assert.ok(result.mechanics.blessed>=count);
      return {count,mods,counters:result.mechanics};
    });
    const nineField={martial:'aspd',forge:'dmgTakenMul',harvest:'resFlat'}[blessing];
    assert.ok(!Object.hasOwn(observed[0].mods,nineField) && Object.hasOwn(observed[1].mods,nineField));
    return {blessing,observed};
  });
}

if(process.argv.includes('--blessings-only')){
  try {
    const rows=blessingBoundary();
    fs.writeFileSync(new URL('../reports/v59-rc2-final/blessing-boundary.json',import.meta.url),
      JSON.stringify({scope:'CONTROLLED_BATTLE_BOUNDARY',candidateDigest,rows},null,2)+'\n');
    console.log(JSON.stringify(rows.map(row=>row.blessing)));
  } finally {setGameData(null);}
  process.exit(0);
}

try {
  for(const name of ['chess','enemies','effects','bands','garrisons','tokens','bonds']){
    const raw=fs.readFileSync(path.join(engine,'data',name+'.json'),'utf8').trimEnd();
    assert.ok(raw===JSON.stringify(reference[name]),name+' unexpectedly differs from baseline');
  }
  const burn=burnSettlement();
  for(const bondId of ['yanShip','victoriaShip','siracusaShip','lethaniaShip']){
    const units=unitsOf(bondId);
    for(const layers of levels)for(const scenario of scenarios){
      const input={units,bondId,layers,scenario};
      const control=trial({...input,bundle:reference});
      const result=trial(input);
      if(layers===200)assertNear(control.damage,result.damage);
      rows.push({kind:'bond',bondId,layers,scenario:scenario.id,control,result});
    }
  }
  for(const layers of levels){
    const input={units:unitsOf('kjeragShip'),bondId:'kjeragShip',layers,scenario:scenarios[3],
      route:'legacy_rule_017',setup:statusStimulus('freeze')};
    const control=trial({...input,bundle:reference}),result=trial(input);
    assert.ok(result.nativeHits['custom:kjerag:break']?.count>0);
    if(layers===200)assertNear(control.damage,result.damage);
    rows.push({kind:'shatter',layers,control,result});
  }
  for(const layers of levels)for(const scenario of scenarios){
    const input={units:unitsOf('yanShip'),bondId:'yanShip',layers,scenario};
    const burn=trial({...input,route:'legacy_rule_014'});
    const blessings=Object.fromEntries(['martial','forge','harvest'].map(blessing=>{
      const result=trial({...input,route:'legacy_rule_015',blessing});
      assert.ok(result.mechanics?.blessed>=8,'Artistry comparison must have a live blessing');
      return [blessing,result];
    }));
    rows.push({kind:'yan-routes',layers,scenario:scenario.id,burn,blessings});
  }
  const lethania={units:unitsOf('lethaniaShip'),bondId:'lethaniaShip',layers:300,scenario:scenarios[0],
    setup:(h)=>{for(let i=0;i<8;i++){
      const def=enemyRec({key:'rc2-note-source',hp:1,atk:0,speed:0});
      h.b.spawnEnemy(def.key,{def,pos:[9+i,7]});
    }}};
  rows.push({kind:'lethania-kill-summons',control:trial({...lethania,bundle:reference}),result:trial(lethania)});
  assert.ok(controls.routes.legacy_rule_016.perLayer===candidate.routes.legacy_rule_016.perLayer);
  fs.writeFileSync(out,JSON.stringify({scope:'RESEARCH_NOT_FORMAL',candidateDigest,burn,rows})+'\n');
  console.log(JSON.stringify({rows:rows.length,burnEvents:burn.trace.length,candidateDigest}));
} finally {setGameData(null);}
