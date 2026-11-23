/** V5.6 research-only operator economy policy and evidence gates.
 * Pure decisions. Actual funds, shop, inventory, merges, equipment, and battle
 * consequences remain entirely owned by pinned native Match/PlayerState.
 * No unknown V5.0 roster members, missing tier, or experimental route value is filled in.
 */
export const V56_POLICY=Object.freeze({
  fromRound:1, endRound:30, preferredElites:8, gearPerElite:2, requiredLayer:300,
  evolutionAt:200, minMajorMembers:6, paidRefreshPrice:1,
  maxRefreshBefore15:8,maxRefreshAfter15:14,
  upgradeRoundByLevel:Object.freeze({1:2,2:4,3:6,4:9,5:12}),
});
export function visibleName(rec){
  const v=rec?.name;
  if(typeof v==='string')return v;
  if(v&&typeof v==='object')for(const k of ['zh_CN','zh-CN','zh','cn','name','text','default'])if(typeof v[k]==='string')return v[k];
  return String(rec?.charId||'');
}
export function buildStrictRoster(gd,pool,major,majors,rules,{bondId}={}){
  const declared=majors[major]?.members;
  if(!Array.isArray(declared))throw Error('Unknown official major: '+major);
  const wanted=major==='谢拉格' ? [...rules.kjerag.squad] : declared;
  const available=[...pool.entries].filter(([id,entry])=>entry?.cap>0&&(!bondId||gd.chess(id)?.bonds?.includes(bondId)))
    .map(([id,e])=>({id,name:visibleName(gd.chess(id)),tier:e.tier}));
  const found=[],missing=[];
  for(const name of wanted){
    const all=available.filter(x=>x.name===name && gd.goldenIdOf(x.id) && gd.mergeCount(x.id)>1);
    if(all.length===0){missing.push({name,reason:'not in eligible pinned upstream pool / golden recipe'});continue;}
    all.sort((a,b)=>a.tier-b.tier||a.id.localeCompare(b.id));
    found.push({...all[0],ssotName:name,requested:true});
  }
  const picked=major==='谢拉格' ? found : found.slice().sort((a,b)=>a.tier-b.tier||wanted.indexOf(a.name)-wanted.indexOf(b.name)).slice(0,8);
  // No off-bond fallback: blocked rosters remain blocked and are not misreported as completed.
  return {major,wanted,eligible:found.length,missing,chosen:picked.slice(0,8),
    eightMapped:picked.length>=8,canonicalEight:major==='谢拉格',
    mapBasis:major==='谢拉格'?'V5.0 approved eight-operator squad':'V5.0 major roster, eight chosen by experimental tier-first policy'};
}
export function countGoldens(ps,roster){
  const owned=ps._chessLocations().map(x=>x.piece);
  return roster.chosen.filter(x=>owned.some(p=>p.id===ps.gd.goldenIdOf(x.id))).length;
}
export function targetScore({rank,normalHeld,eliteHeld,tier,round,price,funds}){
  if(rank<0||eliteHeld||price>funds)return -Infinity;
  // A third normal is worth more than first copies. Tier does not alter a card's roll probability.
  const mergeUrgency=normalHeld>=2?130:normalHeld===1?70:0;
  const tierPenalty=Math.max(0,(tier||1)-1)*3;
  return 1000+mergeUrgency-tierPenalty+Math.max(0,10-rank)+(round>=15?2:0);
}
export function chooseShopTarget(ps,roster){
  const owned=ps._chessLocations().map(x=>x.piece);
  const scored=[];
  for(const [slot,offer]of ps.shop.slots.entries()){
    if(!offer||offer.sold||offer.kind!=='chess')continue;
    const rank=roster.chosen.findIndex(x=>x.id===offer.id);
    if(rank<0)continue;
    const name=roster.chosen[rank];const cost=ps.priceOf(offer);
    const goldenId=ps.gd.goldenIdOf(offer.id);
    const eliteHeld=!!goldenId&&owned.some(p=>p.id===goldenId);
    const normalHeld=ps.countCopies(ps.gd.baseIdOf(offer.id));
    const score=targetScore({rank,normalHeld,eliteHeld,tier:name.tier,round:ps.m.round,price:cost,funds:ps.funds});
    if(Number.isFinite(score))scored.push({slot,offer,score,normalHeld,rank});
  }
  return scored.sort((a,b)=>b.score-a.score||a.slot-b.slot)[0]||null;
}
export function shouldUpgrade(ps,round,policy=V56_POLICY){
  const milestone=policy.upgradeRoundByLevel[ps.shop.level];
  return Number.isInteger(milestone)&&round>=milestone&&ps.shop.level<ps.gd.maxShopLevel&&
    ps.funds>=ps.shop.upgradePrice+3;
}
export function canSpendOnGear(ps,roster,round){
  return round>=18&&countGoldens(ps,roster)>=4&&ps.funds>=2;
}
export function maxRefreshes(round,policy=V56_POLICY){return round<15?policy.maxRefreshBefore15:policy.maxRefreshAfter15;}
export function canAffordRefresh(ps,roster){
  if(ps.shop.freeRefreshes>0)return true;
  const minPrice=Math.min(...roster.chosen.map(x=>ps.gd.chessPrice(x.id)));
  return ps.funds>=ps.gd.refreshPrice+(Number.isFinite(minPrice)?minPrice:3);
}
export function routeCatalog(routes,majorCovenants){
  const out=[],seen=new Set();
  for(const major of majorCovenants){
    const matching=routes.filter(x=>x.covenant===major.name);
    for(const r of matching){
      if(seen.has(r.id))throw Error('Duplicate route '+r.id);seen.add(r.id);
      out.push({major:major.name,id:r.id,name:r.name,status:r.status,numericStatus:r.numericStatus,
        mechanic:r.mechanism,implementedInPinnedMatch:false,
        approvedNumeric:r.numericStatus==='已定稿'});
    }
  }
  return {total:out.length,expected:majorCovenants.length*2,byMajor:majorCovenants.map(x=>({major:x.name,count:out.filter(r=>r.major===x.name).length})),routes:out};
}
export function buildEconomicReceipt(ps,roster,{seed,round,transactions=[],legalItems=[]}={}){
  const pieces=ps._chessLocations().map(x=>x.piece);
  const proof=roster.chosen.map(({id,name,tier})=>{
    const golden=ps.gd.goldenIdOf(id);
    const normal=pieces.filter(p=>p.id===id);
    const elites=pieces.filter(p=>p.id===golden);
    return {name,id,tier,goldenId:golden,normalUids:normal.map(p=>p.uid),
      goldenUids:elites.map(p=>p.uid),equipment:elites.map(p=>({uid:p.uid,items:(p.items||[]).map(it=>({uid:it.uid,id:it.id}))}))};
  });
  const bondId=(ps.gd.bondIds||[]).find(id=>visibleName(ps.gd.bond(id))===roster.major)||null;
  const majorLayers=bondId?Number(ps.layers?.[bondId]||0):null;
  const naturalLayerTotal=Object.values(ps.layers||{}).reduce((n,v)=>n+(Number(v)||0),0);
  const eliteCount=proof.filter(x=>x.goldenUids.length>0).length;
  const eliteGearCount=proof.reduce((n,x)=>n+x.equipment.reduce((k,e)=>k+e.items.length,0),0);
  const soldLogs=ps._v54SoldBoosts?[...ps._v54SoldBoosts]:[];
  return {seed,round,player:ps.playerId,major:roster.major,rosterMapped:roster.chosen.length,
    source:'native PlayerState, unmodified economic ownership',roster:proof,
    eligibleIds:roster.chosen.map(x=>x.id),missing:roster.missing,
    targetElite:eliteCount,allEliteCount:pieces.filter(p=>ps.gd.isGolden(p.id)).length,targetEliteGear:eliteGearCount,
    naturalLayerTotal,majorLayers,majorLayerBondId:bondId,allModulesVerified:false,
    goldOnMatchFromOriginalShop:true,installedRoutesVerified:false,
    gearHasNativeReceipts:legalItems.length>0,
    soldPending:soldLogs,transactions,legalItems};
}
export function formalAdmission(receipt,{modulesVerified=false,routesVerified=false,allEquipmentProven=false}={}){
  const reasons=[];
  if(receipt.rosterMapped!==8)reasons.push('strict V5.0 eight-roster mapping incomplete');
  if(receipt.targetElite!==8)reasons.push('eight natural elite units not obtained');
  if(receipt.targetEliteGear!==16)reasons.push('sixteen worn pieces of legal equipment not reached');
  if(!allEquipmentProven)reasons.push('gear acquisition/equip provenance not complete');
  if(!Number.isFinite(receipt.majorLayers)||receipt.majorLayers<300)reasons.push('300-layer major covenant not naturally reached or bond unmapped');
  if(!modulesVerified)reasons.push('all module/skill IDs not verified against V5.0');
  if(!routesVerified)reasons.push('approved 200-layer route event implementation missing');
  return {player:receipt.player,round:receipt.round,eligible:reasons.length===0,reasons};
}
