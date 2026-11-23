/** V5.0 event-driven custom economy prototype. A shop offer supplied by a
 * script is a unit-test fixture, never proof that an official shop could sell it.
 * Shares/costs still require final user configuration before FORMAL_READY.
 */
const err=s=>{throw new Error(s)};
export function createRun(rules,{mode='endless',major='谢拉格',players=4}={}){
  if(players!==4)err('Only the approved four-player test configuration is supported');
  return {mode,major,players,round:0,gold:0,shop:[],offersProvenance:null,
    ownership:{},elites:{},deployed:[],harmonyContribution:0,harmonyEvidence:'UNVERIFIED',bonusStacking:null,inventory:[],itemsByUnit:{},layer:0,evolution:null,
    economyApproved:false,stackingApproved:false,sourceAuthoritative:false,
    layersFromEvent:[],seen:new Set(),history:[],rules};
}
const event=(st,type,data={})=>st.history.push({seq:st.history.length+1,type,round:st.round,gold:st.gold,layer:st.layer,...data});
const hasMajor=(st,name)=>st.rules.kjerag.squad.includes(name);
export const effectiveMajorCount=st=>st.deployed.length+st.harmonyContribution;
function price(st,what){return Number(st.rules.economy[what]);}
export function apply(st,cmd){
 switch(cmd.type){
  case 'newRound':{
    const round=Number(cmd.round);
    if(!Number.isInteger(round) || round!==st.round+1)err('round must advance exactly one');
    st.round=round;st.gold=Math.min(st.rules.economy.goldPerRound.cap,st.rules.economy.goldPerRound.start+(round-1)*st.rules.economy.goldPerRound.incrementPerRound);
    st.shop=[];st.offersProvenance=null;event(st,cmd.type,{goldIncome:st.gold});return st;
  }
  case 'setShopOffers':{
    if(st.round<1)err('begin round first');
    if(!Array.isArray(cmd.offers) || cmd.offers.some(x=>!hasMajor(st,x)))err('invalid shop offers');
    st.shop=[...cmd.offers];st.offersProvenance=cmd.provenance??'UNVERIFIED';
    event(st,cmd.type,{count:st.shop.length,provenance:st.offersProvenance});return st;
  }
  case 'refreshShop':{
    const cost=(st.mode==='endless' && st.round>=15)?0:price(st,'refresh');
    if(st.gold<cost)err('not enough gold to refresh');
    st.gold-=cost;st.shop=[];st.offersProvenance=null;event(st,cmd.type,{cost});return st;
  }
  case 'freezeShop':event(st,cmd.type,{cost:price(st,'freezeShop')});return st;
  case 'buy':{
    if(!hasMajor(st,cmd.name))err('shop purchase not in canonical Kjerag roster');
    const at=st.shop.indexOf(cmd.name);if(at<0)err('requested unit is absent from the current shop');
    // Explicit special prices have to be recorded in the canonical card; no guess.
    const cost=price(st,'buyCommon');if(st.gold<cost)err('not enough gold to purchase');
    st.gold-=cost;st.shop.splice(at,1);st.ownership[cmd.name]=(st.ownership[cmd.name]??0)+1;
    event(st,cmd.type,{name:cmd.name,cost,source:st.offersProvenance});return st;
  }
  case 'sell':{
    const n=st.ownership[cmd.name]??0;if(n<=0)err('cannot sell absent copy');
    st.ownership[cmd.name]--;st.gold+=price(st,'sellCommon');
    event(st,cmd.type,{name:cmd.name});return st;
  }
  case 'mergeElite':{
    if((st.ownership[cmd.name]??0)<3)err('requires 3 copies');
    if(st.elites[cmd.name])err('already an elite; duplicate mechanics not defined');
    st.ownership[cmd.name]-=3;st.elites[cmd.name]=true;
    event(st,cmd.type,{name:cmd.name,usedCopies:3});return st;
  }
  case 'deploy':{
    if(!hasMajor(st,cmd.name))err('deployment name not in Kjerag');
    if(!(st.elites[cmd.name] || (st.ownership[cmd.name]??0)>0))err('cannot deploy unowned operator');
    if(st.deployed.includes(cmd.name))err('operator already deployed');
    if(st.deployed.length>=st.rules.scope.squadSize)err('deployment cap');
    st.deployed.push(cmd.name);event(st,cmd.type,{name:cmd.name});return st;
  }
  case 'setHarmonyContribution':{
    // Harmony grants an EFFECTIVE major member, never a ninth physical operator.
    // Eligibility is verified by upstream affiliation runtime; this prototype only stores its evidence.
    if(cmd.value!==0 && cmd.value!==1)err('Harmony contribution must be 0 or 1');
    st.harmonyContribution=cmd.value;st.harmonyEvidence=cmd.evidence??'UNVERIFIED';
    event(st,cmd.type,{value:cmd.value,evidence:st.harmonyEvidence});return st;
  }
  case 'activateBonusStacking':{
    if(st.layer>=200)err('bonus stacking ends at layer 200');
    if(effectiveMajorCount(st)<st.rules.evolution.minimumUniqueMajorMembers)err('six effective major members required');
    if(!Array.isArray(cmd.stackerIds) || cmd.stackerIds.length!==2 || new Set(cmd.stackerIds).size!==2 ||
       !cmd.stackerIds.every(x=>st.deployed.includes(x)))err('two distinct eligible stackers must be on board');
    st.bonusStacking={stackerIds:[...cmd.stackerIds],evidence:cmd.evidence??'UNVERIFIED'};
    event(st,cmd.type,{stackerIds:cmd.stackerIds,evidence:cmd.evidence??'UNVERIFIED'});return st;
  }
  case 'grantGear':{
    // Grant is NOT proof of acquisition, whether fixture or real scripted reward.
    if(!st.elites[cmd.name])err('equipment recipient must exist in this fixture');
    if(!/^chess_item_/.test(cmd.itemId||''))err('unknown equipment ID format');
    const current=st.itemsByUnit[cmd.name]??[];
    if(current.length>=st.rules.combat.equipmentSlots)err('gear slot capacity exceeded');
    current.push({id:cmd.itemId,receipt:cmd.receipt??'TEST_ONLY'});
    st.itemsByUnit[cmd.name]=current;event(st,cmd.type,{name:cmd.name,itemId:cmd.itemId,receipt:cmd.receipt??'TEST_ONLY'});return st;
  }
  case 'stack':{
    if(!Number.isSafeInteger(cmd.amount)||cmd.amount<=0)err('invalid stack');
    if(typeof cmd.eventId!=='string' || !cmd.eventId)err('stacking event needs deterministic eventId');
    if(cmd.origin==='extraDamage')err('extra damage cannot trigger another stacking effect');
    if(st.seen.has(cmd.eventId))return st; // de-duplicate, do not recurse
    if(cmd.origin==='bonusAcceleration' && !st.bonusStacking)err('extra acceleration requires activated stacker pair');
    if(cmd.origin==='bonusAcceleration' && st.layer>=200)err('200-layer bonus stacking acceleration has stopped');
    st.seen.add(cmd.eventId);
    const old=st.layer;
    const applied=(cmd.origin==='bonusAcceleration')?Math.min(cmd.amount,200-st.layer):cmd.amount;
    st.layer+=applied;
    st.layersFromEvent.push({eventId:cmd.eventId,from:old,to:st.layer,amount:applied,origin:cmd.origin??'UNVERIFIED'});
    event(st,cmd.type,{eventId:cmd.eventId,from:old,to:st.layer,amount:applied,origin:cmd.origin??'UNVERIFIED'});return st;
  }
  case 'chooseEvolution':{
    if(st.layer<st.rules.scope.evolutionAtLayer)err('evolution requires at least 200 layers');
    if(st.evolution)err('evolution is permanently selected');
    if(!['破冰','永冻'].includes(cmd.route))err('not a Kjerag route');
    if(effectiveMajorCount(st)<st.rules.evolution.minimumUniqueMajorMembers)err('6 effective major units not deployed');
    // Two stackers are a PRE-200 acceleration option, never a route-entry hard gate.
    st.evolution={route:cmd.route,atLayer:st.layer,qualification:'SIX_MAJOR_MEMBERS_ONLY_BASELINE',otherConditionsApproved:false};
    event(st,cmd.type,{route:cmd.route,qualification:'SIX_MAJOR_MEMBERS_ONLY_BASELINE'});return st;
  }
  default:err('unsupported event type: '+cmd.type)
 }
}
export function eligibility(st){
 const blockers=[];const names=st.rules.kjerag.squad;
 const actual=names.filter(n=>st.elites[n]);
 if(actual.length!==8)blockers.push(`only ${actual.length}/8 elite operators`);
 if(st.layer<300)blockers.push('layer below 300');
 if(!st.evolution)blockers.push('200-layer evolution not selected');
 if(st.evolution && !st.evolution.otherConditionsApproved)blockers.push('additional evolution selection conditions not verified');
 if(!st.bonusStacking || st.bonusStacking.evidence!=='APPROVED')blockers.push('pre-200 stacker acceleration identity/actual eligibility unverified');
 if(st.harmonyContribution>0 && st.harmonyEvidence!=='APPROVED')blockers.push('Harmony effective-member contribution unverified');
 const missingGear=names.filter(n=>(st.itemsByUnit[n]||[]).length!==2);
 if(missingGear.length)blockers.push('missing two-slot mature gear on: '+missingGear.join(','));
 if(names.some(n=>(st.itemsByUnit[n]||[]).some(x=>x.receipt!=='AUDITED_REAL')))blockers.push('gear acquisition receipts not independently audited');
 if(!st.economyApproved)blockers.push('shop odds, shared stock counts and purchase path unverified');
 if(!st.stackingApproved)blockers.push('300-layer actual stacking source unverified');
 if(!st.sourceAuthoritative)blockers.push('custom normal/elite stats or skill effects not finalized');
 if(st.rules.kjerag.break.kAt200===null || st.rules.kjerag.eternal.dpsAt200===null)blockers.push('route numeric coefficients not approved');
 return {status:blockers.length?'BLOCKED_FORMAL':'FORMAL_READY',smokeComplete:actual.length===8&&st.layer>=300&&!!st.evolution,
   blockers,elites:actual,layer:st.layer,route:st.evolution?.route,round:st.round,gold:st.gold,
   battleRequest: {nativeEngine:'Stronghold-Protocol Battle.js',requested:false,reason:blockers.length?'BLOCKED_FORMAL':'READY_TO_INVOKE'}};
}
