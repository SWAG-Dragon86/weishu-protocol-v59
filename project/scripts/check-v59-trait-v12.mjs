import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,traitDigest,candidateDigest} from './prepare-v59-rc1.mjs';

const load=file=>import(pathToFileURL(path.join(engine,file)));
const [{getData},{makeBattle,enemyRec},{makeMatch,legalTileFor},{GameData},{setGameData}]=await Promise.all([
  load('server/data.js'),load('test/helpers/battleHarness.js'),load('test/match/harness.js'),
  load('server/match/gamedata.js'),load('server/sim/content/support/index.js'),
]);
const data=getData(), profile=data.config.weishuTraitV12;
assert.ok(traitDigest&&profile?.digest===traitDigest);
assert.equal(data.config.weishuRC1.candidateDigest,candidateDigest);
const candidates=Object.values(data.chess).filter(c=>c.weishuRC1Id).sort((a,b)=>a.weishuRC1Id.localeCompare(b.weishuRC1Id)||a.isGolden-b.isGolden);
const cardOf=(id,golden=false)=>candidates.find(row=>row.weishuRC1Id===id&&!!row.isGolden===golden);
const plan=JSON.parse(fs.readFileSync(new URL('../trait-v12/交接原件/trait-plan-v12.json',import.meta.url),'utf8'));
const plans=new Map(plan.operators.map(row=>[row.id,row]));
const baseline=JSON.parse(fs.readFileSync(new URL('../运行环境/v59-rc2-final-engine/data/chess.json',import.meta.url),'utf8'));
const report=new URL('../reports/v59-trait-v12/',import.meta.url);
const ally=(card,uid,row=10,col=6,dir='RIGHT',extra={})=>({chessId:card.chessId,uid,row,col,dir,...extra});
const activeBonds=Object.fromEntries(Object.keys(data.bonds).filter(id=>!profile.blockedBonds.includes(id))
  .map(id=>[id,{active:true,count:2,tier:1,layers:300}]));
const opponent=(b,pos,key='trait-probe',hp=1000,tags=[])=>{
  const def=enemyRec({key,hp,atk:0,speed:0,def:60,res:15,mass:6});
  def.tags=tags;
  return b.spawnEnemy(def.key,{def,pos});
};

function battleTrial(card,without){
  const bundle=without?{...data,chess:{...data.chess,[card.chessId]:{...card,garrisonIds:[]}}}:data;
  setGameData(bundle);
  const id=card.weishuRC1Id;
  const companionCard=cardOf(({op_102:'op_075',op_106:'op_027',op_110:'op_092'})[id]??'op_079');
  const testSkill=id==='op_064'?card.skills?.find(skill=>skill.skillType!=='PASSIVE'&&skill.index!=null):null;
  const allies=[ally(card,1,10,6,'RIGHT',testSkill?{skillIndex:testSkill.index}:{}),ally(companionCard,2,10,7),
    ally(cardOf('op_088'),3,10,5),ally(cardOf('op_043'),4,11,6)];
  const boosts=structuredClone(activeBonds);
  if(id==='op_110')boosts.ursusShip={active:true,count:6,tier:3,layers:300};
  const h=makeBattle({data:bundle,players:[{playerId:'p1',units:allies,bonds:boosts,
    ...(id==='op_038'?{bench:[{uid:12,chessId:cardOf('op_028').chessId,kind:'chess',cost:0,bonds:['kazimierzShip'],idx:3}]}:{})}],
    seed:1,autoFinish:false,timeLimit:8,recordEvents:false,hooks:[]});
  const hp=[], applied=[], ledger=[], spGains=[];
  h.b.on('weishuLayerSettled',({source,bondId,amount,reason})=>ledger.push({id:source?.uid??null,bondId,amount,reason}));
  h.b.on('hpChanged',({target,source,hpRemoved,dmg})=>{if(hpRemoved>0&&target.side==='enemy')hp.push([source?.uid??null,dmg?.type,hpRemoved]);});
  h.b.on('statusApplied',({status,target,entered})=>{if(entered)applied.push([status,target.side]);});
  h.b.on('spGain',({unit,amount,reason})=>{if(unit.uid===1&&reason==='garrison')spGains.push(amount);});
  h.step();
  const u=h.unit(1), companion=h.unit(2), ammo=h.unit(3), b=h.b;
  assert.ok(u?.deployed&&u.alive);
  assert.equal(u.def.charId,card.charId);
  assert.equal(u.skill.id,testSkill?.skillId??card.skill.skillId);
  const capture=()=>b.allyUnits.filter(x=>x.side==='ally').map(x=>({id:x.uid,kind:x.kind,defId:x.defId,atk:x.s.atk,
    def:x.s.def,hp:x.hp,maxHp:x.s.maxHp,sp:x.sp,spRecovery:x.s.spRecovery,aspd:x.s.aspd,
    ready:x.respawnLeft??null,currentSp:x.skill?.sp??null,skill:x.skill?.active??false,
    buff:[...x.buffs.values()].filter(y=>y.key.startsWith('gar:')||y.key.startsWith('custom:weishu:')).map(y=>[y.key,y.mods])}));
  const onDeploy=capture();
  const key=[...u.rangeKeys].find(k=>k===10*b.grid.cols+8)??[...u.rangeKeys][0]??(10*b.grid.cols+8);
  const pos=id==='op_101'?[10,8]:[Math.floor(key/b.grid.cols),key%b.grid.cols];
  u.hp=Math.min(u.hp,u.s.maxHp*.55);
  const tag=id==='op_046'?data.garrisons[card.garrisonIds[0]]?.bbStr?.check_tag:null;
  const target=opponent(b,pos,'trait-probe-a',50000,tag?[tag]:[]);
  if(target){
    b.applyStatus(target,'freeze',{source:companion,duration:4,force:true});
    b.applyStatus(target,'stun',{source:companion,duration:4,force:true});
    b.applyStatus(target,'slow',{source:companion,duration:4,force:true});
    if(id==='op_056')b.applyStatus(target,'bind',{source:companion,duration:4,force:true});
    if(id==='op_107')b.addBuff(target,{key:'erosionBurst',duration:8,flags:{burstLock:true}});
  }
  for(const actor of [u,companion])actor.skill?.activate('trait-v12-probe',{free:true});
  if(id==='op_101'){
    if(u.skill.active)u.skill.end('trait-v12-sp-probe');
    u.skill.sp=0;
    u.skill.charges=0;
  }
  const duringSkill=capture();
  if(target)for(const actor of [u,companion])b.dealDamage({source:actor,target,amount:900,type:'phys',isSkill:true,canDodge:false});
  for(const actor of [u,ammo]){
    if(actor.skill?.kind!=='ammo')continue;
    for(let cast=0;cast<2;cast++){
      if(!actor.skill.active)actor.skill.activate('trait-v12-ammo',{free:true});
      for(let i=0;i<24&&actor.skill.active;i++)actor.skill.onAttackPerformed(target?[target]:[],true,false);
    }
  }
  for(let i=0;i<(id==='op_036'?12:5);i++){
    const victim=opponent(b,pos,`trait-probe-kill-${i}`,100);
    if(victim){
      if(id==='op_036')b.applyStatus(victim,'freeze',{source:companion,duration:4,force:true});
      b.dealDamage({source:id==='op_110'?companion:u,target:victim,amount:500,type:'true',isAttack:true,canDodge:false});
    }
  }
  b.addLayers(companion.ownerId,'kjeragShip',3,'fixture-legal',{source:companion});
  b.addLayers(companion.ownerId,'kjeragShip',3,'fixture-legal',{source:companion});
  h.run(2.2);
  const erosionCooldown=target?.findBuff('erosionBurst')?.timeLeft??null;
  const after=capture();
  if(u.alive)b.kill(u,target);
  assert.equal(b.errorCount,0);
  const pp=h.result().perPlayer.p1;
  return {onDeploy,duringSkill,after,afterDeath:capture(),ledger,hp,applied,spGains,erosionCooldown,
    temporary:pp.tempLayerGains??{},skillId:u.skill.id};
}

function prepareMatch(bundle,seed=20261124){
  const h=makeMatch({mode:'coop',difficulty:'NORMAL',data:bundle,humans:1,bots:0,seed,fake:false,captureFrames:false});
  h.start();h.toPrep();
  return h;
}

function prepTrial(card,without){
  const bundle=without?{...data,chess:{...data.chess,[card.chessId]:{...card,garrisonIds:[]}}}:data;
  const h=prepareMatch(bundle), m=h.m, ps=h.ps('p_0');
  try {
    // A controlled eligibility fixture for native effects. The neutral natural runs never alter activation or funds.
    m.disabledBonds=[];
    const active=structuredClone(activeBonds);
    delete active.investShip;
    const recompute=ps.recompute;
    ps.recompute=function(...args){const result=recompute.apply(this,args);Object.assign(this.bonds,active);return result;};
    ps.recompute();
    const audit=[];const dispatch=m.dispatch;
    m.dispatch=function(p,hook,event,...args){
      if(['onGain','onMerge','onLayers'].includes(hook))audit.push({hook,kind:event?.piece?.kind,uid:event?.piece?.uid,id:event?.piece?.id,
        source:event?.source,bond:event?.bondId,amount:(event?.to??0)-(event?.from??0)});
      return dispatch.call(this,p,hook,event,...args);
    };
    const piece=ps.acquireChess(card.chessId,{source:'controlled-trait-probe'});
    assert.ok(piece,'native acquire did not accept form');
    assert.equal(piece.id,card.chessId);
    const position=legalTileFor(m,ps,piece.id);
    assert.ok(position);
    const [row,col]=position;
    assert.ok(ps.move(piece.uid,{area:'board',row,col,dir:'RIGHT'}).ok);
    const initial={price:ps.priceOf({id:piece.id,kind:'chess',basePrice:ps.gd.tierOf(piece.id)}),
      pieceMeta:{...piece.meta},free:ps.shop.freeRefreshes,freeNext:ps.shop.freeNext??ps.pendingFreeRefreshes??null};
    const helpers=['op_049','op_005','op_027'].map(id=>ps.acquireChess(cardOf(id).chessId,{source:'controlled-trait-probe'}));
    if(['op_057','op_094','op_104'].includes(card.weishuRC1Id)){
      for(const [i,helper] of helpers.entries()){
        if(!helper)continue;
        const spot=[col+i+1,col-i-1].find(c=>ps.move(helper.uid,{area:'board',row,col:c,dir:'RIGHT'}).ok);
        if(spot===undefined&&card.weishuRC1Id==='op_104')break;
      }
    }
    const item=ps.acquireItem('chess_item_1_01_e_a',{source:'controlled-trait-probe'});
    if(item?.uid)ps.equip(item.uid,piece.uid);
    m.dispatch(ps,'onRefresh',{slots:ps.shop.slots,free:false,price:1});
    ps.tempLayers={...ps.tempLayers,ursusShip:12};
    m.dispatch(ps,'onBattleResult',{result:{tempLayerGains:{ursusShip:12}},tempLayerGains:{ursusShip:12}});
    m.dispatch(ps,'onPrepStart',{round:m.round});
    m.dispatch(ps,'onPrepEnd',{round:m.round});
    const beforeSale={...piece.meta};
    const sale=m.dispatch(ps,'onSold',{piece,gain:0});
    assert.equal(m.errorCount,0);
    return {initial,beforeSale,sale:sale.gain,audit,layers:{...ps.layers},temp:{...ps.tempLayers},
      items:ps.itemCards().map(x=>[x.uid,x.id]), pendingFunds:ps.pendingFunds,free:ps.shop.freeRefreshes};
  } finally {m.dispose();}
}

const csvCell=value=>'"'+String(value??'').replaceAll('"','""')+'"';
const rows=[];
const wanted=process.argv.find(arg=>arg.startsWith('--ids='))?.slice(6)?.split(',');
for(const card of candidates){
  if(wanted&&!wanted.includes(card.weishuRC1Id))continue;
  const record=plans.get(card.weishuRC1Id);
  const original=baseline[card.chessId];
  const baseFields=['charId','tier','stats','statsBase','skill','skills','module','modules','upgradeNum','baseId','goldenId'];
  if(record.id!=='op_123')for(const field of baseFields)assert.deepEqual(card[field],original[field],`${card.chessId}:${field}`);
  const keys=card.garrisonIds.map(id=>data.garrisons[id]);
  const row={id:record.id,name:record.name,form:card.isGolden?'elite':'normal',chessId:card.chessId,
    target:card.isGolden?record.elite:record.normal,old:original?.garrisonIds??[],
    new:keys.map(k=>({id:k.garrisonId,key:k.effectKey,event:k.eventType,text:k.desc})),
    beforeBonds:original?.bonds??[],afterBonds:card.bonds,checks:{}};
  for(const [label,fn,applicable] of [['battle',battleTrial,keys.some(k=>k.eventType==='IN_BATTLE')],
    ['match',prepTrial,keys.some(k=>k.eventType?.startsWith('SERVER_'))]]){
    if(!applicable&&label==='match')continue;
    try {
      const runtime=fn(card,false);
      const control=applicable?fn(card,true):null;
      const changed=control?Object.keys(runtime).filter(k=>!assertionEqual(runtime[k],control[k])):[];
      row.checks[label]={status:!control?'IDENTITY_ONLY':changed.length?'EVENT_EFFECT_OBSERVED':'CONDITIONS_NOT_COVERED',changed,runtime,control};
    } catch(error){row.checks[label]={status:'ERROR',reason:error.message};}
  }
  rows.push(row);
}

function assertionEqual(a,b){return JSON.stringify(a)===JSON.stringify(b);}
setGameData(null);
const counts=Object.fromEntries(Object.entries(Object.groupBy(rows,row=>Object.values(row.checks).some(c=>c.status==='ERROR')?'ERROR':
  Object.values(row.checks).some(c=>c.status==='EVENT_EFFECT_OBSERVED')?'EVENT_EFFECT_OBSERVED':'MORE_EVIDENCE_REQUIRED')).map(([key,list])=>[key,list.length]));
const ending=wanted?(process.argv.includes('--supplement')?'-supplement':'-focus'):'';
fs.writeFileSync(new URL(`per-form${ending}.json`,report),JSON.stringify({scope:'CONTROLLED_NATIVE_PROBES',traitDigest,candidateDigest,counts,rows})+'\n');
if(!wanted)fs.writeFileSync(new URL('per-form.csv',report),'\ufeff'+[['ID','干员','形态','目标','旧驻防','当前驻防','原生Battle','原生Match'],
  ...rows.map(r=>[r.id,r.name,r.form,r.target,r.old.join(' / '),r.new.map(x=>x.text).join(' / '),r.checks.battle?.status,r.checks.match?.status])]
  .map(row=>row.map(csvCell).join(',')).join('\n')+'\n');
console.log(JSON.stringify({counts,errors:rows.flatMap(r=>Object.entries(r.checks).filter(([,v])=>v.status==='ERROR')
  .map(([type,v])=>[r.id,r.form,type,v.reason])).slice(0,15)}));
