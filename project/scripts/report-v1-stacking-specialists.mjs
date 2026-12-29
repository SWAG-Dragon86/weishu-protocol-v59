import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

Object.assign(process.env,{SP_WEISHU_V54:'1',SP_WEISHU_V57:'1',SP_WEISHU_V58:'1',SP_WEISHU_V59_ROUTES:'research'});
const engine=new URL('../运行环境/v59-economy-v2-engine/',import.meta.url);
const [{DATA,makeMatch,give},{makeBattle,chessRec,enemyRec},{SharedPool}]=await Promise.all([
  import(new URL('test/match/harness.js',engine)),import(new URL('test/helpers/battleHarness.js',engine)),import(new URL('server/match/pool.js',engine))]);
const out=path.resolve(fileURLToPath(new URL(process.argv.includes('--v12')?'../reports/v1.2-transformation/stacking/':'../reports/v1-stacking-specialists/',import.meta.url)));
const roster=Object.values(DATA.chess).filter(c=>c.weishuRC1Id&&c.visible&&!c.isGolden&&!c.isDiy&&!c.isHidden);
const byId=new Map(roster.map(c=>[c.weishuRC1Id,c]));
const forms=roster.flatMap(c=>[c,DATA.chess[c.goldenId]]);
const fromId=(id,elite)=>{const card=byId.get(id);return card&&(elite?DATA.chess[card.goldenId]:card);};
const traits=c=>(c.garrisonIds??[]).map(id=>DATA.garrisons[id]).filter(Boolean);
const name=id=>DATA.bonds[id]?.name??id;
const isLayer=t=>/^(SERVER_ADD_(BOND|MULTIPLE_BOND|ACT_BOND)|SERVER_GAIN_BOND_LAYER|SERVER_CONVERT_TEMP_BOND|WEISHU_TRAIT_COUNT_GAINS|weishu_trait_(knockout_layers|skill_layers|first_layer_copy|front_layer_bonus|row_skill_layers|ally_skill_layers|viviana|pepe))/.test(t.effectKey??'')||t.bb?.bond_add_count>0;
const special=new Set(['op_063','op_078','op_110','op_104','op_136','op_103']);
const indirect=new Set(['op_060','op_065','op_094','op_096']);
const candidateForm=c=>traits(c).some(isLayer)||special.has(c.weishuRC1Id)||indirect.has(c.weishuRC1Id);
const candidateIds=new Set(forms.filter(candidateForm).map(c=>c.weishuRC1Id));
const candidate=c=>candidateIds.has(c.weishuRC1Id);
const kind=c=>indirect.has(c.weishuRC1Id)?'间接资源':new Set(['op_010','op_110']).has(c.weishuRC1Id)?'临时层':new Set(['op_082','op_086','op_090','op_104','op_136','op_078']).has(c.weishuRC1Id)?'增幅/复制':traits(c).some(t=>t.eventType==='SERVER_GAIN'&&isLayer(t))?'获得时':'持续叠层';
const role=c=>c.profession==='TANK'?'承伤':['MEDIC','SUPPORT'].includes(c.profession)?'支援':'输出';
const r=(x,n=1)=>Number.isFinite(x)?Number(x.toFixed(n)):null;
const median=xs=>{const a=xs.filter(Number.isFinite).sort((x,y)=>x-y);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null;};
const sum=x=>Object.values(x??{}).reduce((a,b)=>a+(Number(b)||0),0);
const diff=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a??{}),...Object.keys(b??{})])].map(k=>[k,(a?.[k]??0)-(b?.[k]??0)]).filter(([,v])=>v));
const positive=x=>Object.fromEntries(Object.entries(x??{}).filter(([,v])=>v>0));
const merge=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a??{}),...Object.keys(b??{})])].map(k=>[k,(a?.[k]??0)+(b?.[k]??0)]).filter(([,v])=>v));
const txt=x=>Object.entries(x??{}).filter(([,n])=>n).map(([id,n])=>name(id)+':'+r(n,1)).join(' / ');

// Three reproducible Battle fixtures at zero layers, without added equipment. Every form has the same role-specific test conditions.
const helperA=chessRec({id:'review_helper_guard_a',profession:'WARRIOR',stats:{maxHp:4000,atk:500,def:300,res:10,bat:1.5},rangeGrid:[[0,0],[0,1],[0,2],[1,0],[1,1],[-1,0],[-1,1]],dmgType:'phys',attackKind:'melee'});
const helperB=chessRec({id:'review_helper_ranged_a',profession:'SNIPER',position:'RANGED',stats:{maxHp:3000,atk:450,def:120,res:0,bat:1.2},rangeGrid:[[0,0],[0,1],[0,2],[0,3],[1,0],[1,1],[1,2],[-1,0],[-1,1],[-1,2]],dmgType:'phys',attackKind:'ranged'});
const heroPos=[9,5], helperUnits=[{chessId:helperA.chessId,uid:2,row:10,col:5},{chessId:helperB.chessId,uid:3,row:9,col:4}];
const owner=u=>{for(let n=0;u&&u.ownerUnit&&n<5;n++)u=u.ownerUnit;return u?.uid;};
const includeCell=(h,u,pos)=>u.rangeKeySet?.has(pos[0]*h.b.grid.cols+pos[1]);
function cells(h,u,multi){
  const r=Math.round(u.y),c=Math.round(u.x);
  const all=[];for(let row=9;row<=12;row++)for(let col=2;col<=10;col++)if(includeCell(h,u,[row,col]))all.push([row,col]);
  all.sort((a,b)=>((Math.abs(a[0]-r)+Math.abs(a[1]-c))-(Math.abs(b[0]-r)+Math.abs(b[1]-c)))||b[1]-a[1]);
  const ranged=u.def?.position==='RANGED';
  const near=ranged?all.find(p=>p[1]>c):all.find(p=>p[0]===r&&p[1]===c)??all[0];
  const first=near??all[0]??[r,Math.min(10,c+1)];
  if(!multi)return [first];
  if(!ranged)return [first,first,[r===12?r-1:r+1,c]];
  const other=all.filter(p=>(p[0]!==first[0]||p[1]!==first[1])&&(p[1]>=c));
  return [first,other[0]??first,other[1]??first];
}
function measureCombat(card,scenario='one',controlPos=null){
  const multi=scenario==='multi'||scenario==='control',pressure=scenario==='pressure';
  const units=[...(card?[{chessId:card.chessId,uid:1,row:heroPos[0],col:heroPos[1]}]:[]),...(multi?helperUnits:[])];
  const h=makeBattle({units,defs:{chess:{[helperA.chessId]:helperA,[helperB.chessId]:helperB}},bonds:{},autoFinish:false,seed:20261228,recordEvents:false,hooks:[]});
  h.step();const u=card?h.unit(1):h.unit(2);
  const positions=controlPos??(pressure?[[9,5],[9,6]]:cells(h,u,multi));
  let own=0,ally=0,heal=0,death=null,casts=0,control=0;
  const enemies=[];
  h.b.on('hpChanged',c=>{if(c.target?.side==='enemy'&&c.hpRemoved>0){if(owner(c.source)===1||c.credit?.uid===1)own+=c.hpRemoved;else if(c.source?.side==='ally')ally+=c.hpRemoved;}else if(c.target?.side==='ally'&&c.delta>0&&owner(c.source)===1&&c.target.uid!==1)heal+=c.delta;});
  h.b.on('death',c=>{if(c.unit.uid===1&&death==null)death=h.b.time;});
  h.b.on('skillStart',c=>{if(c.unit.uid===1)casts++;});
  h.b.on('tick',()=>{if(enemies.some(e=>e.alive&&(e.hasBuff('stun')||e.hasBuff('freeze')||e.hasBuff('sleep')||e.hasBuff('bind'))))control++;});
  for(let n=0;n<positions.length;n++){
    const def=enemyRec({key:'review_'+n,hp:1e8,atk:pressure?(n===0?600:400):0,def:scenario==='one'?200:400,res:scenario==='one'?20:35,speed:0,bat:2.5,range:pressure?1.5:0,dmgType:pressure&&n===1?'arts':'phys'});
    enemies.push(h.spawn(def.key,{def,pos:positions[n]}));
  }
  if(multi)for(const uid of [2,3]){const a=h.unit(uid);a.hp=a.s.maxHp*.25;}
  h.run(60);
  // Use net HP removed from enemies as a cross-check; damage without attribution stays unassigned.
  return {own,ally,heal,death:death??60,alive:card?h.unit(1).alive:true,casts,control:control/1800,positions,errors:h.b.errorCount,total:enemies.reduce((v,e)=>v+1e8-e.hp,0)};
}
function combat(card){
  const one=measureCombat(card),multi=measureCombat(card,'multi'),pressure=measureCombat(card,'pressure'),control=measureCombat(null,'control',multi.positions);
  const s=card.stats,phys=Math.max(600-s.def,600*.05),arts=Math.max(400*(1-s.res/100),400*.05);
  return {id:card.chessId,role:role(card),tier:card.tier,gold:card.isGolden,rawDps:s.atk*s.aspd/100/s.bat,ehp:s.maxHp*500/((phys+arts)/2),
    one:one.own/60,multi:multi.own/60,allyDelta:(multi.ally-control.ally)/60,healing:multi.heal/60,control:multi.control,pressure:pressure.death,
    errors:one.errors+multi.errors+pressure.errors+control.errors,raw:{one,multi,pressure,control}};
}
function scores(rows){
  const groups=Map.groupBy(rows,x=>x.tier+'|'+x.gold+'|'+x.role);
  for(const group of groups.values()){
    const keys=['rawDps','ehp','one','multiNet','pressure','team'];
    for(const x of group){x.multiNet=Math.max(0,x.multi+x.allyDelta);x.team=Math.max(0,x.multi+x.allyDelta+x.healing+480*x.control);}
    const med=Object.fromEntries(keys.map(k=>[k,median(group.map(x=>x[k]))]));
    const ratio=(x,k)=>med[k]>0?Math.max(0,x[k]/med[k]):1;
    const white=[],battle=[],combined=[];
    for(const x of group){const w=x.role==='承伤'?.25:x.role==='支援'?.65:.7;
      x.white=w*ratio(x,'rawDps')+(1-w)*ratio(x,'ehp');
      x.battle=x.role==='承伤'?.15*ratio(x,'one')+.1*ratio(x,'multiNet')+.55*ratio(x,'pressure')+.2*ratio(x,'ehp'):
        x.role==='支援'?.8*ratio(x,'team')+.2*ratio(x,'pressure'):.4*ratio(x,'one')+.35*ratio(x,'multiNet')+.25*ratio(x,'pressure');
      combined.push(.25*x.white+.75*x.battle);
    }
    const mid=median(combined);group.forEach((x,i)=>{x.group=group.length;x.score=group.length>=3&&mid?100*combined[i]/mid:null;});
  }
}

// Native Match fixtures: a maximum of eight real roster identities, actual bond membership, four paid purchases and one paid refresh.
const activeNames=new Set(Object.keys(DATA.bonds).filter(id=>!['visiShip','miraShip'].includes(id)));
const specialFront={op_136:'op_135',op_104:'op_124',op_086:'op_079',op_078:'op_028'};
const specialSupport={op_076:['op_014','op_088','op_113'],op_036:['op_070','op_032','op_036'],op_084:['op_135','op_099'],op_099:['op_135','op_084'],op_082:['op_052','op_073','op_029','op_079','op_036','op_070'],op_106:['op_064','op_004','op_005'],op_102:['op_079','op_036'],op_063:['op_127','op_085'],op_098:[]};
const positions=[[10,5],[10,6],[10,4],[9,5],[11,5],[9,6],[11,6],[10,3]];
function wantedBonds(card){const result=new Set(card.bonds?.filter(x=>activeNames.has(x))??[]);for(const g of traits(card))if(isLayer(g))for(const b of (g.bbStr?.bond??g.bbStr?.bond_id??'').split(','))if(activeNames.has(b))result.add(b);return result;}
function formation(card){
  const elite=card.isGolden, chosen=[card], seen=new Set([card.charId]);
  const add=c=>{if(c&&!seen.has(c.charId)&&chosen.length<8){chosen.push(c);seen.add(c.charId);}};
  const id=card.weishuRC1Id, wanted=wantedBonds(card);
  const front=specialFront[id];if(front)add(fromId(front,elite));
  if(id==='op_136')wanted.add('swiftShip');
  if(id==='op_082'){wanted.add('sargonShip');wanted.add('kjeragShip');}
  if(id==='op_048')add(fromId('op_031',elite));
  if(id==='op_042')add(fromId('op_093',elite));
  if(id==='op_053'){add(fromId('op_031',elite));add(fromId('op_048',elite));}
  if(id==='op_098'){for(let tier=1;tier<=6;tier++)if(!chosen.some(c=>c.tier===tier))add(fromId(roster.find(c=>c.tier===tier&&c.bonds.includes('victoriaShip'))?.weishuRC1Id,elite));}
  if(['op_033','op_110'].includes(id)){for(const c of roster.filter(c=>c.bonds.includes('ursusShip')))if(chosen.filter(c=>c.bonds.includes('ursusShip')).length<6)add(fromId(c.weishuRC1Id,elite));}
  for(const key of specialSupport[id]??[])if(key!==id&&byId.has(key))add(fromId(key,elite));
  if(traits(card).some(t=>t.eventType==='IN_BATTLE'&&isLayer(t))&&!['op_110','op_082'].includes(id))wanted.add('swiftShip');
  // Need at least the required active covenant count; never place duplicate identities.
  for(let i=0;i<8&&chosen.length<8;i++){
    const counts={};for(const c of chosen)for(const b of c.bonds)counts[b]=(counts[b]??0)+1;
    let best=null,bestScore=-1;
    for(const c of roster){if(seen.has(c.charId))continue;let score=0;for(const b of c.bonds)if(wanted.has(b)&&((counts[b]??0)<(DATA.bonds[b]?.activeCount??3)))score+=DATA.bonds[b]?.isCore?5:3;
      if(!score&&wanted.has(c.bonds[0])&&!['op_033','op_110'].includes(id))score=.3;
      if(id==='op_097'&&c.bonds.includes('lethaniaShip'))score+=.3;
      if(score>bestScore){best=c;bestScore=score;}}
    if(bestScore<=0&&chosen.length>=5)break;
    add(fromId(best.weishuRC1Id,elite));
  }
  return chosen;
}
function nativePrep(card,chosen,disabled=false,onlyGain=false){
  // Strip unrelated preparation traits only in this test fixture. Retain the actual donor for copy effects.
  const donor=['op_104','op_136'].includes(card.weishuRC1Id)?chosen[1]?.chessId:null;
  const chess={...DATA.chess};
  for(const c of chosen) if(c.chessId!==card.chessId&&c.chessId!==donor) chess[c.chessId]={...c,garrisonIds:c.garrisonIds.filter(id=>DATA.garrisons[id]?.eventType==='IN_BATTLE')};
  if(disabled)chess[card.chessId]={...card,garrisonIds:[]};
  const bundle={...DATA,chess};
  const h=makeMatch({data:bundle,mode:'coop',difficulty:'NORMAL',humans:1,bots:0,seed:20261124,fake:false,captureFrames:false});h.start();h.toPrep(1);const m=h.m,ps=m.order[0];
  try{
    ps.bandId=null;m.disabledBonds=[];m.pool=new SharedPool(m.gd,{banned:[]});ps.shop.level=6;ps.deployCapMin=8;ps.funds=15;ps.shop.freeRefreshes=0;
    const initial=chosen;
    for(const [i,c] of initial.entries())give(m,ps,c.chessId,'board',positions[i]);
    ps.recompute();const active=structuredClone(Object.fromEntries(Object.entries(ps.bonds).filter(([,b])=>b.active)));
    const receipts=[];const dispatch=m.dispatch;
    m.dispatch=function(p,hook,event,...args){if(hook==='onGain'&&event?.piece)receipts.push({kind:event.piece.kind,id:event.piece.id,source:event.source??''});return dispatch.call(this,p,hook,event,...args);};
    const layers=()=>({...ps.layers});let before=layers();
    if(onlyGain){const obtained=ps.acquireChess(card.chessId,{source:'stacking-review-controlled'});return {layers:diff(layers(),before),obtained:Boolean(obtained),active,receipts};}
    m.dispatch(ps,'onPrepStart',{round:m.round});const start=diff(layers(),before);before=layers();
    const neutral=roster.filter(c=>!initial.some(x=>x.charId===c.charId)&&!traits(c).some(t=>t.eventType==='SERVER_GAIN')).slice(0,4);
    const purchases=[];
    for(const c of neutral){ps.shop.slots[0]={kind:'chess',id:c.chessId,basePrice:m.gd.chessPrice(c.chessId),frozen:false,sold:false};const f=ps.funds;const ret=ps.buy(0);if(ret.ok)purchases.push(f-ps.funds);}
    const acquisition=diff(layers(),before);before=layers();ps.refresh();const refresh=diff(layers(),before);before=layers();
    m.dispatch(ps,'onPrepEnd',{round:m.round});const end=diff(layers(),before);before=layers();
    let convert={};if(card.weishuRC1Id==='op_033'){ps.tempLayers={...ps.tempLayers,ursusShip:12};m.dispatch(ps,'onBattleResult',{result:{tempLayerGains:{ursusShip:12}},tempLayerGains:{ursusShip:12}});convert=diff(layers(),before);}
    return {active,start,acquisition,refresh,end,convert,purchases,spent:ps.round.spent,gained:ps.round.gainedChess,errors:m.errorCount,receipts};
  }finally{m.dispose();}
}
function benchBattle(card,chosen,active,scenario,disabled=false,alternate=null){
  const units=chosen.map((c,i)=>({chessId:c.chessId,uid:i+1,row:positions[i][0],col:positions[i][1],dir:'RIGHT',...(i===0&&alternate!=null?{skillIndex:alternate}: {})}));
  if(card.weishuRC1Id==='op_097')for(let i=0;i<Math.min(6,units.length);i++){units[i].row=10;units[i].col=3+i;}
  const def={};if(disabled)def[card.chessId]={...card,garrisonIds:[]};
  const bonds=Object.fromEntries(Object.entries(active).map(([id,x])=>[id,{...x,layers:scenario==='early'?0:(DATA.bonds[id]?.isCore?300:id==='swiftShip'?229:id==='indomShip'&&scenario==='pressure'?205:100)}]));
  const h=makeBattle({units,defs:{chess:def},bonds,autoFinish:false,seed:20261228,recordEvents:false,hooks:[]});
  const ledger=[];let kills=0,casts=0;
  h.b.on('weishuLayerSettled',x=>ledger.push({source:x.source?.uid??null,id:x.bondId,amount:x.amount,reason:x.reason,t:h.b.time}));
  h.b.on('skillStart',x=>{if(x.unit.uid===1)casts++;});h.b.on('death',x=>{if(x.unit.side==='enemy')kills++;});
  h.step();const target=h.unit(1);const pos=cells(h,card.weishuRC1Id==='op_086'?h.unit(2):target,true);
  if(scenario==='early'||scenario==='late'){
    for(let i=0;i<3;i++){const d=enemyRec({key:'stack_sustain'+i,hp:1e9,atk:120,def:200,res:20,speed:0,bat:1.5});h.spawn(d.key,{def:d,pos:pos[i]??pos[0]});}
  } else if(scenario==='pressure') {
    for(let i=0;i<3;i++){const d=enemyRec({key:'stack_pressure'+i,hp:1e9,atk:1200,def:200,res:20,speed:0,bat:1.5});h.spawn(d.key,{def:d,pos:pos[i]??pos[0]});}
  } else {
    for(let i=0;i<20;i++)h.b.after(i*2.8,()=>{const d=enemyRec({key:'stack_wave'+i,hp:2000,atk:100,def:150,res:10,speed:0,bat:1.5});h.b.spawnEnemy(d.key,{def:d,pos:pos[i%pos.length]});});
  }
  h.run(60);const p=h.result().perPlayer.p1;
  return {permanent:p?.layerGains??{},temporary:p?.tempLayerGains??{},ledger,kills,casts,errors:h.b.errorCount};
}
function detail(card,stats){
  const chosen=formation(card),actual=nativePrep(card,chosen),control=nativePrep(card,chosen,true),type=kind(card);
  const preparation={};for(const key of ['start','acquisition','refresh','end','convert'])preparation[key]=diff(actual[key],control[key]);
  const requiresGain=traits(card).some(t=>t.eventType==='SERVER_GAIN');
  const gainOn=requiresGain?nativePrep(card,chosen,false,true):null,gainOff=requiresGain?nativePrep(card,chosen,true,true):null;
  const acquired=gainOn?diff(gainOn.layers,gainOff.layers):{};
  const receiptCounts=rs=>{const result={};for(const x of rs??[]){if(x.id===card.chessId)continue;const key=x.kind+':'+x.id;result[key]=(result[key]??0)+1;}return result;};
  const resourceGains={prep:positive(diff(receiptCounts(actual.receipts),receiptCounts(control.receipts))),gain:positive(diff(receiptCounts(gainOn?.receipts),receiptCounts(gainOff?.receipts)))};
  const prepTotal=Object.values(preparation).reduce(merge,{});
  const battle={};const needsBattle=traits(card).some(t=>t.eventType==='IN_BATTLE'&&isLayer(t))||['op_063','op_078','op_110','op_103'].includes(card.weishuRC1Id);
  if(needsBattle){for(const scene of ['early','late','wave',...(['op_028','op_047','op_061','op_077','op_078','op_083','op_108'].includes(card.weishuRC1Id)?['pressure']:[])]){
    const on=benchBattle(card,chosen,actual.active,scene),off=benchBattle(card,chosen,actual.active,scene,true);
    const direct={};for(const x of on.ledger)if(x.source===1&&(/garrison|trait-v12|weishu:poca/.test(x.reason??'')))direct[x.id]=(direct[x.id]??0)+x.amount;
    battle[scene]={permanent:card.weishuRC1Id==='op_063'?Object.fromEntries(Object.entries(direct).filter(([id])=>id==='ursusShip')):diff(on.permanent,off.permanent),temporary:diff(on.temporary,off.temporary),sourceAttributed:direct,kills:on.kills,casts:on.casts,controlKills:off.kills,errors:on.errors+off.errors,ledger:on.ledger.filter(x=>x.source===1)};
  }}
  let alternate=null;
  if(['op_064','op_067','op_095'].includes(card.weishuRC1Id)){
    const skill=card.skills?.find(s=>s.skillType!=='PASSIVE'&&s.index!==card.skill?.index);
    if(skill){const value=benchBattle(card,chosen,actual.active,'late',false,skill.index),baseline=benchBattle(card,chosen,actual.active,'late',true,skill.index);const direct={};for(const x of value.ledger)if(x.source===1&&/garrison|trait-v12|weishu:poca/.test(x.reason??''))direct[x.id]=(direct[x.id]??0)+x.amount;alternate={name:skill.name,permanent:diff(value.permanent,baseline.permanent),sourceAttributed:direct,casts:value.casts,errors:value.errors+baseline.errors};}
  }
  return {id:card.chessId,operatorId:card.weishuRC1Id,name:card.name,tier:card.tier,elite:card.isGolden,type,bonds:card.bonds,trait:traits(card).map(t=>t.desc).filter(Boolean).join(' / '),formation:chosen.map(c=>c.name),active:Object.keys(actual.active),purchases:actual.purchases,spent:actual.spent,gained:actual.gained,acquired,preparation,prepTotal,resourceGains,battle,alternate,errors:actual.errors+control.errors+(alternate?.errors??0)+Object.values(battle).reduce((s,b)=>s+b.errors,0),combat:{score:stats.score,group:stats.group,role:stats.role,one:stats.one,multi:stats.multi,allyDelta:stats.allyDelta,healing:stats.healing,pressure:stats.pressure,rawDps:stats.rawDps,ehp:stats.ehp}};
}
const quick=process.argv.includes('--quick');
const selected=quick?forms.filter(c=>['op_135','op_136','op_090','op_052','op_098','op_082','op_063','op_091','op_033','op_104','op_124'].includes(c.weishuRC1Id)):forms;
const combatRows=[];for(const card of selected){combatRows.push(combat(card));if(combatRows.length%40===0)console.log('combat',combatRows.length,'/',selected.length);}
scores(combatRows);const byForm=new Map(combatRows.map(x=>[x.id,x]));
const rows=[];for(const card of selected.filter(candidate)){try{rows.push(detail(card,byForm.get(card.chessId)));}catch(e){rows.push({id:card.chessId,operatorId:card.weishuRC1Id,name:card.name,tier:card.tier,elite:card.isGolden,type:kind(card),error:e.message});}if(rows.length%20===0)console.log('stacking',rows.length);}
fs.mkdirSync(out,{recursive:true});
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const result={scope:'CONTROLLED_CURRENT_NATIVE_RESEARCH',head,operators:roster.length,forms:forms.length,combat:combatRows,stacking:rows,errors:rows.filter(x=>x.error||x.errors).map(x=>[x.name,x.elite,x.error??x.errors])};
const file=path.join(out,quick?'quick.json':'native-results.json');fs.writeFileSync(file,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({forms:combatRows.length,combatErrors:combatRows.reduce((s,x)=>s+x.errors,0),stacking:rows.length,errors:result.errors}));
