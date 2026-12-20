/** Route-choice transactions. Formal handlers, research effects and research-only selections stay distinct. */
import {V57_CATALOG} from './v57-catalog.mjs';

const catalog = new Map(V57_CATALOG.map(r=>[r.id,r]));
const researchEffects = new Set(['legacy_rule_012','legacy_rule_016','legacy_rule_017','legacy_rule_020',
 'legacy_rule_021','legacy_rule_022','legacy_rule_026','legacy_rule_027',
 'legacy_rule_013','legacy_rule_014','legacy_rule_024','legacy_rule_025','legacy_rule_028',
 'legacy_rule_029','legacy_rule_030','legacy_rule_031','legacy_rule_032','legacy_rule_015','legacy_rule_018',
 'legacy_rule_023','legacy_rule_019','legacy_rule_033']);
export const RESEARCH_BLESSINGS = Object.freeze([
 { id:'martial', name:'武道' }, { id:'forge', name:'铸造' }, { id:'harvest', name:'丰收' },
]);
export const V57_TRIGGER = Object.freeze({threshold:200,distinctMajorMembers:6});
export function validateRouteCatalog(list=V57_CATALOG){
 const names=new Set(), ids=new Set(), by=new Map();
 for(const r of list){
  if(!r||!r.id||!r.covenant||ids.has(r.id))throw Error('Bad/duplicate route ID');
  ids.add(r.id);names.add(r.covenant);by.set(r.covenant,(by.get(r.covenant)||0)+1);
 }
 if(list.length!==22||names.size!==11||[...by.values()].some(x=>x!==2))throw Error('Expected 11 majors and exactly 2 mutually exclusive choices each');
 return {majors:names.size,routes:ids.size,complete:true};
}
validateRouteCatalog();

export function getRouteEligibility({phase,alive=true,ready=false,majorMembers,majorLayers,majorActive=true}={}){
 const reasons=[];
 if(phase!=='PREP')reasons.push('WRONG_PHASE');
 if(!alive||ready)reasons.push('PLAYER_NOT_EDITABLE');
 if(!Number.isInteger(majorMembers)||majorMembers<V57_TRIGGER.distinctMajorMembers)reasons.push('NEED_6_MAJOR_MEMBERS');
 if(!Number.isFinite(majorLayers)||majorLayers<V57_TRIGGER.threshold)reasons.push('NEED_200_MAJOR_LAYERS');
 if(!majorActive)reasons.push('MAJOR_NOT_ACTIVE');
 return {eligible:reasons.length===0,reasons};
}
function choiceResult(ok,error=null,details={}){return ok?{ok:true,...details}:{ok:false,error,...details};}

/** The caller owns both immutable roster evidence and actual Match state.
 * handlers: explicitly approved battle-implementations keyed by route id.
 */
export class V57EvolutionLedger {
 constructor({catalogRows=V57_CATALOG,handlers={},allowResearchShell=false,allowResearchEffects=false}={}){
  validateRouteCatalog(catalogRows);
  this.byId=new Map(catalogRows.map(x=>[x.id,x]));
  this.handlers=new Map(Object.entries(handlers));
  this.allowResearchShell=allowResearchShell;
  this.researchEffects=allowResearchEffects?researchEffects:new Set();
  this.chosen=new Map();this.events=[];
 }
 inspect({player,major,phase='PREP',alive=true,ready=false,majorMembers=0,majorLayers=0,majorActive=true,
  sargonQuicksandAvailable=true}={}){
  const key=String(player||'');
  const existing=this.chosen.get(key+'\0'+major);
  const elig=getRouteEligibility({phase,alive,ready,majorMembers,majorLayers,majorActive});
  const routes=[...this.byId.values()].filter(r=>r.covenant===major).map(r=>{
   const candidate=this.researchEffects.has(r.id)&&(r.id!=='legacy_rule_021'||sargonQuicksandAvailable);
   return {
   id:r.id,name:r.name,numericStatus:r.numericStatus,
   battleEffectImplemented:this.handlers.has(r.id)||candidate,
   candidateEffect:candidate&&!this.handlers.has(r.id),
   selectable:!existing&&elig.eligible&&(this.allowResearchShell||this.handlers.has(r.id)||candidate)
   };
  });
  return {player,major,majorMembers,majorLayers,majorActive,chosen:existing??null,eligibility:elig,routes};
 }
 choose({player,routeId,phase='PREP',alive=true,ready=false,majorMembers=0,majorLayers=0,majorActive=true,round=null,
  sargonQuicksandAvailable=true,blessing}={}){
  const r=this.byId.get(routeId);
  if(!r)return choiceResult(false,'UNKNOWN_ROUTE');
  if(!player)return choiceResult(false,'UNKNOWN_PLAYER');
  const key=String(player)+'\0'+r.covenant;
  if(this.chosen.has(key))return choiceResult(false,'PERMANENT_ROUTE_LOCKED',{existing:this.chosen.get(key)});
  const eligible=getRouteEligibility({phase,alive,ready,majorMembers,majorLayers,majorActive});
  if(!eligible.eligible)return choiceResult(false,eligible.reasons[0],{reasons:eligible.reasons});
  const candidateEffect=!this.handlers.has(routeId)&&this.researchEffects.has(routeId)&&
   (routeId!=='legacy_rule_021'||sargonQuicksandAvailable);
  if(candidateEffect&&routeId==='legacy_rule_015'&&!RESEARCH_BLESSINGS.some(b=>b.id===blessing)){
   return choiceResult(false,'NEED_BLESSING');
  }
  if(blessing!==undefined&&(!candidateEffect||routeId!=='legacy_rule_015'))return choiceResult(false,'BAD_TARGET');
  if(!this.handlers.has(routeId)&&!candidateEffect&&!this.allowResearchShell)return choiceResult(false,'UNIMPLEMENTED_BATTLE_EFFECT');
  // State commit requires the handler to accept it first; no partial selection if installation failed.
  const handler=this.handlers.get(routeId);
  if(handler){
   if(typeof handler.install!=='function')return choiceResult(false,'INVALID_BATTLE_HANDLER');
   try{const installed=handler.install({player,routeId,major:r.covenant,round});
    if(installed!==true)return choiceResult(false,'HANDLER_REJECTED');
   }catch(e){return choiceResult(false,'HANDLER_ERROR',{detail:String(e)});}
  }
  const value=Object.freeze({id:routeId,major:r.covenant,name:r.name,round,
   effectsActive:!!handler||candidateEffect,researchOnly:!handler,...(candidateEffect?{candidateEffect:true}:{}),
   ...(blessing?{blessing}:{})});
  this.chosen.set(key,value);
  this.events.push({type:'routeChosen',player,...value});
  return choiceResult(true,null,{selection:value});
 }
 snapshot(){return {choices:[...this.chosen.entries()].map(([key,v])=>({player:key.split('\0')[0],...v})),events:[...this.events]};}
}

/** Read native Match state without injecting pieces/layers/money. */
export function nativeEvolutionContext(m,playerId,major){
 const ps=m.players?.get(playerId),gd=m.gd;
 if(!ps||!gd||!ps.alive||ps.left)return null;
 const normalize=v=>typeof v==='string'?v:(v&&typeof v==='object'?v.zh_CN??v['zh-CN']??v.zh??v.default??'':'');
 const bondId=(gd.bondIds||[]).find(id=>normalize(gd.bond(id)?.name)===major);
 const state=bondId?ps.bonds?.[bondId]:null;
 // This route gate needs real distinct members. Virtual counts still apply to the native bond.
 const bonus=ps.bondCountBonus?.[bondId];
 const members=Math.max(0,Number(state?.count??0)-Number(state?.harmony??0)-
  (Number.isInteger(bonus)?bonus:0));
 return {player:playerId,phase:m.phase,alive:ps.alive,ready:!!ps.ready,
  majorMembers:members,majorLayers:Number(ps.layers?.[bondId]??NaN),
  majorActive:!!state?.active,bondId:bondId??null,round:m.round,
  sargonQuicksandAvailable:bondId==='sargonShip'&&(!!gd.raw.config?.weishuRC1||gd.bond(bondId)?.effectId==='bondeffect_sargon_2')};
}

/** Attach the native Match transaction and project eligible research choices into each Battle input. */
export function installV57RouteShell(m,{handlers={},allowResearchShell=false,
 allowResearchEffects=Boolean(m?._v54)&&process.env.SP_WEISHU_V59_ROUTES==='research'}={}){
 if(!m?.gd||!m.players)throw Error('Native Match required');
 if(m._v57Routes)return m._v57Routes;
 const ledger=new V57EvolutionLedger({handlers,allowResearchShell,allowResearchEffects});
 const upgrades=new Map();
 const growth=new Map();
 const growthKeys=['atk','hp','def'];
 function addGrowth(target, list, valid) {
  for(const row of list??[]){
   if(!valid.has(row.uid)||!growthKeys.every(k=>Number.isFinite(row[k])&&row[k]>=0))continue;
   const prior=target.get(row.uid)??{uid:row.uid,atk:0,hp:0,def:0};
   target.set(row.uid,{uid:row.uid,atk:prior.atk+row.atk,hp:prior.hp+row.hp,def:prior.def+row.def});
  }
 }
 function upgradeOptions(playerId) {
  const ps=m.players.get(playerId);
  const ctx=nativeEvolutionContext(m,playerId,'维多利亚');
  const selected=ledger.chosen.get(playerId+'\0维多利亚');
  if(!ctx||selected?.id!=='legacy_rule_018'||!selected.candidateEffect||!getRouteEligibility(ctx).eligible)return [];
  const used=upgrades.get(playerId)??0;
  if(used>=1+Math.floor((ctx.majorLayers-V57_TRIGGER.threshold)/100))return [];
  return [...ps.itemCards(),...ps._chessLocations().flatMap(loc=>loc.piece.items??[])]
   .filter(piece=>{
    const item=ps.gd.item(piece.id);
    return item?.itemType==='EQUIP'&&!item.isGolden&&ps.gd.item(item.upgradeChessId||item.goldenId)&&
     m.itemPool.left(piece.id)>=1;
   })
   .map(piece=>({uid:piece.uid,id:piece.id,name:ps.gd.item(piece.id).name}));
 }
 function upgrade(playerId,itemUid) {
  const options=upgradeOptions(playerId);
  const selected=itemUid===undefined?(options.length===1?options[0]:null):options.find(x=>x.uid===itemUid);
  const ps=m.players.get(playerId);
  const piece=selected&&ps.find(selected.uid)?.piece;
  if(!piece||!ps.upgradeItem(piece))return choiceResult(false,'BAD_TARGET');
  upgrades.set(playerId,(upgrades.get(playerId)??0)+1);
  ledger.events.push({type:'routeEquipmentUpgraded',player:playerId,round:m.round,uid:piece.uid,from:selected.id,to:piece.id});
  return choiceResult(true);
 }
 const api=Object.freeze({
  ledger,
  growthForPlayer(playerId){return [...(growth.get(playerId)?.values()??[])];},
  upgradeOptions,
  upgrade,
  status(playerId,major){const ctx=nativeEvolutionContext(m,playerId,major);
   return ctx?ledger.inspect({...ctx,major}):{error:'UNKNOWN_PLAYER_OR_BOND'};},
  choose(playerId,routeId,blessing){const r=catalog.get(routeId);if(!r)return {ok:false,error:'UNKNOWN_ROUTE'};
   const ctx=nativeEvolutionContext(m,playerId,r.covenant);if(!ctx||!ctx.bondId)return {ok:false,error:'UNKNOWN_PLAYER_OR_BOND'};
   const outcome=ledger.choose({...ctx,routeId,blessing});
   if(outcome.ok&&outcome.selection.candidateEffect&&routeId==='legacy_rule_018')upgrade(playerId);
   if(outcome.ok&&outcome.selection.candidateEffect&&routeId==='legacy_rule_023'){
    growth.set(playerId,new Map());
    // Commit permanent progression only from a native server Battle. Clients receive its existing live snapshots.
    m.clientCombat=false;
   }
   return outcome;},
  audit(){return {catalog:validateRouteCatalog(),registeredHandlers:ledger.handlers.size,
   approvedAndEffective:[...ledger.handlers.keys()],...ledger.snapshot()};}
 });
 m._v57Routes=api;
 if(allowResearchEffects){
  const dispatch=m.dispatch;
  m.dispatch=function(ps,hook,event,...rest){
   const stored=growth.get(ps?.playerId);
   if(stored&&hook==='onBattleResult'){
    const valid=new Set(ps._chessLocations().map(loc=>loc.piece.uid));
    addGrowth(stored,event?.result?.weishuGrowth,valid);
    addGrowth(stored,event?.unite?.perPlayer?.[ps.playerId]?.weishuGrowth,valid);
    for(const uid of stored.keys())if(!valid.has(uid))stored.delete(uid);
   }
   if(stored&&hook==='onMerge'&&event?.kind==='chess'){
    const uid=event.piece.uid;
    const imported=event.consumed.flatMap(id=>stored.has(id)?[{...stored.get(id),uid}]:[]);
    addGrowth(stored,imported,new Set([uid]));
    for(const id of event.consumed)stored.delete(id);
   }
   return dispatch.call(this,ps,hook,event,...rest);
  };
 }
 if(allowResearchEffects)for(const ps of m.players.values()){
  const sell=ps.sell;
  ps.sell=function(uid,...args){
   const result=sell.call(this,uid,...args);
   if(result?.ok)growth.get(this.playerId)?.delete(uid);
   return result;
  };
  const battleInput=ps.battleInput;
  ps.battleInput=function(...args){
   const input=battleInput.apply(this,args);
   const active=[];
   if(ledger.chosen.get(this.playerId+'\0炎')?.id==='legacy_rule_014' &&
      ledger.chosen.get(this.playerId+'\0炎')?.candidateEffect)input.weishuSuppressYanyou=true;
   for(const routeId of ledger.researchEffects){
    const {covenant}=catalog.get(routeId);
    const chosen=ledger.chosen.get(this.playerId+'\0'+covenant);
    if(chosen?.id!==routeId||!chosen.candidateEffect)continue;
    const ctx=nativeEvolutionContext(m,this.playerId,covenant);
    if(routeId==='legacy_rule_021'&&!ctx?.sargonQuicksandAvailable)continue;
    if(ctx?.majorActive&&ctx.majorLayers>=V57_TRIGGER.threshold&&ctx.majorMembers>=V57_TRIGGER.distinctMajorMembers){
     active.push({routeId,bondId:ctx.bondId,
      ...(chosen.blessing?{blessing:chosen.blessing,members:ctx.majorMembers}:{})});
    }
   }
   if (this.gd.raw.config.weishuHumanPlaytest && ledger.chosen.get(this.playerId+'\0拉特兰')?.id==='legacy_rule_013') {
    input.weishuSuppressLateranoAmmo=true;
   }
   if (this.gd.raw.config.weishuHumanPlaytest?.sargonFury && ledger.chosen.get(this.playerId+'\0萨尔贡')?.id==='legacy_rule_020') {
    input.weishuSargonFuryChosen=true;
   }
   if(active.length)input.weishuResearchRoutes=active;
   if(active.some(r=>r.routeId==='legacy_rule_023')){
    const persistent=new Map(growth.get(this.playerId));
    const valid=new Set(input.units.map(u=>u.uid));
    if(args[0]?.reached)addGrowth(persistent,m.lastResults?.get(this.playerId)?.weishuGrowth,valid);
    input.weishuGrowth=[...persistent.values()].filter(r=>valid.has(r.uid));
   }
   return input;
  };
 }
 return api;
}
