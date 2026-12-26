/** V5.8 guarded LIVE route-choice transport, installed on one pinned native Match.
 * It exposes choices to existing m.public/m.private and accepts g.weishu.route.
 * No missing numeric Battle effect is fabricated; V5.7 ledger remains authoritative.
 */
const MAJORS = ['拉特兰','炎','谢拉格','维多利亚','萨尔贡','阿戈尔','叙拉古','卡西米尔','莱塔尼亚','伊比利亚','乌萨斯'];
const ROUTE_RE = /^legacy_rule_0(?:1[2-9]|2\d|3[0-3])$/;
const BLESSINGS = [
  { id:'martial', name:'武道' }, { id:'forge', name:'铸造' }, { id:'harvest', name:'丰收' },
];

export function routesForPlayer(m, playerId) {
  const result = [];
  if (!m?._v57Routes || !m.players?.has(playerId)) return result;
  for (const major of MAJORS) {
    const status = m._v57Routes.status(playerId, major);
    if (!status || status.error) continue;
    const elig = status.eligibility || {eligible:false,reasons:['UNKNOWN']};
    const chosen = status.chosen;
    const memberCount = status.majorMembers;
    const majorActive = status.majorActive;
    const stillSupported = !chosen?.candidateEffect || status.routes.some(r => r.id === chosen.id && r.candidateEffect);
    const routeLive = Boolean(chosen?.effectsActive) && memberCount>=6 && status.majorLayers>=200 && majorActive && stillSupported;
    result.push({major,memberCount,majorActive:Boolean(majorActive),layers:Number.isFinite(status.majorLayers)?status.majorLayers:0,
      unlocked:elig.eligible,eligibility:elig,chosen:chosen || null,
      effectsPaused:Boolean(chosen?.effectsActive) && !routeLive,
      researchOnlyNoEffect:Boolean(chosen?.researchOnly && !chosen.effectsActive),
      ...(chosen?.id==='legacy_rule_018'&&chosen.candidateEffect
        ? {upgradeOptions:m._v57Routes.upgradeOptions(playerId)} : {}),
      routes:status.routes.map(r=>({id:r.id,name:r.name,numericStatus:r.numericStatus,
        implemented:Boolean(r.battleEffectImplemented),selectable:Boolean(r.selectable),
        ...(r.candidateEffect?{candidateEffect:true}:{}),
        ...(r.candidateEffect&&r.id==='legacy_rule_015'?{blessings:BLESSINGS}:{})}))});
  }
  return result;
}
export function installV58LiveRouteBridge(m,{researchOnly=false}={}){
  if (!m?._v57Routes || !Array.isArray(m.order)) throw Error('V5.7 route ledger must be installed first');
  if (m._v58Routes) return m._v58Routes;
  // researchOnly makes transaction-only choices possible, but NEVER claims an active effect.
  if (researchOnly) m._v57Routes.ledger.allowResearchShell=true;
  const oldHandle=m.handle,oldPublic=m.publicView;
  const catalog=m.gd.raw.config.weishuHumanPlaytest?.information.majors;
  const ids=catalog&&Object.fromEntries(Object.entries(catalog).map(([id,row])=>[row.name,id]));
  const originals=[];
  m.handle=function (playerId,message,...args) {
    if (message?.t!=='g.weishu.route') return oldHandle.call(this,playerId,message,...args);
    const ps=this.players?.get(playerId);
    if (!ps || ps.isBot || ps.left) return {error:'NOT_IN_ROOM'};
    if (!ROUTE_RE.test(String(message.routeId??'')))return {error:'BAD_TARGET'};
    const outcome=message.itemUid===undefined
      ? this._v57Routes.choose(playerId,message.routeId,message.blessing)
      : message.routeId==='legacy_rule_018'&&message.blessing===undefined
        ? this._v57Routes.upgrade(playerId,message.itemUid) : {error:'BAD_TARGET'};
    if (!outcome.ok)return {error:outcome.error,detail:outcome.detail||outcome.reasons?.join(',')};
    this.markPrivate?.(ps);
    this.markPublic?.();
    this.flush?.();
    return {ok:true};
  };
  originals.push(()=>{m.handle=oldHandle;});
  m.publicView=function(...args){
    const view=oldPublic.apply(this,args);
    return {...view,weishuEvolution:{enabled:true,transactionOnly:researchOnly,
      researchEffectsEnabled:this._v57Routes.ledger.researchEffects.size>0,
      bondLayerCap:m._v54?.bondLayerCap,
      registeredEffectHandlers:this._v57Routes.ledger.handlers.size,
      ...(ids?{
        permanentLayers:Object.fromEntries(m.order.map(ps=>[ps.playerId,{...ps.layers}])),
        publicStates:Object.fromEntries(m.order.map(ps=>[ps.playerId,Object.fromEntries(routesForPlayer(m,ps.playerId)
          .map(row=>[ids[row.major],{layers:row.layers,memberCount:row.memberCount,chosen:row.chosen,
            effectsPaused:row.effectsPaused,eligibility:row.eligibility}]))])),
      }:{}),
      choices:this._v57Routes.ledger.snapshot().choices.map(x=>({player:x.player,major:x.major,
        id:x.id,name:x.name,effectsActive:x.effectsActive===true,researchOnly:x.researchOnly===true}))}};
  };
  originals.push(()=>{m.publicView=oldPublic;});
  for (const ps of m.order) {
    const prior=ps.privateView;
    ps.privateView=function(...args){
      const view=prior.apply(this,args);
      const growth=m._v57Routes.growthForPlayer(this.playerId);
      return {...view,weishuEvolution:{researchOnly,playerId:this.playerId,majors:routesForPlayer(m,this.playerId),
        ...(growth.length?{growth}:{})}};
    };
    originals.push(()=>{ps.privateView=prior;});
  }
  const api=Object.freeze({researchOnly,view:(player)=>routesForPlayer(m,player),
    audit:()=>({schema:'weishu.v58.live-route-transport/1',registeredHandlers:m._v57Routes.ledger.handlers.size,
      researchOnly,acceptedChoices:m._v57Routes.ledger.snapshot().choices,
      note:'Transaction-only choices carry no battle bonuses unless a verified handler is present.'}),
    uninstall:()=>{for(const undo of originals.reverse())undo();delete m._v58Routes;}});
  m._v58Routes=api;
  return api;
}
