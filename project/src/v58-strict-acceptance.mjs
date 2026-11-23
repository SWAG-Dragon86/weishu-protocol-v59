/** Formal-acceptance engine. Every check must be backed by a native source and a replayable receipt.
 * Research and candidate experiments can be recorded, but never elevate the pass count.
 */
export const FORMAL_CONTRACT=Object.freeze({players:4,elitesPerPlayer:8,equippedPerPlayer:16,
 majorLayers:300,gameSeconds:60,minBossPoolShare:0.25,verifiedRoutesPerPlayer:1});

export function playerSourceGate(p){
 const b=[];
 if(!p || typeof p!=='object')return {eligible:false,reasons:['NO_PLAYER_SOURCE']};
 if(!p.player || typeof p.player!=='string')b.push('NO_PLAYER_ID');
 if(p.rosterMapped!==8)b.push('MISSING_EXACT_V50_ROSTER');
 if(p.targetElite!==8)b.push('NOT_EIGHT_OWNED_ELITES');
 if(p.targetEliteGear!==16)b.push('NOT_SIXTEEN_EQUIPPED_ITEMS');
 if(p.equipmentProven!==true)b.push('NO_COMPLETE_BUY_EQUIP_RECEIPTS');
 if(p.modulesVerified!==true||p.skillsVerified!==true)b.push('SKILL_MODULE_NOT_APPROVED');
 if(!Number.isFinite(p.majorLayers)||p.majorLayers<FORMAL_CONTRACT.majorLayers)b.push('NOT_NATURAL_300_MAJOR_LAYERS');
 if(p.layerEventsVerified!==true||p.layerEventsInjected===true)b.push('LAYER_PROGRESSION_NOT_AUDITED');
 if(p.route?.chosenAtOrAbove200!==true||p.route?.distinctMajorMembersAtChoice<6||
   p.route?.handlerVerified!==true||p.route?.effectsAppliedInBattle!==true)b.push('ROUTE_EFFECT_NOT_VERIFIED');
 if(p.matchCombatSource!=='NATIVE_SERVER' || p.fakeCombatUsed===true)b.push('MATCH_SURVIVAL_NOT_REAL_COMBAT');
 return {eligible:b.length===0,reasons:b};
}

/** A full, single-seed, single-Match cohort, followed by its own real final Boss encounter. */
export function evaluateFormalTeam(evidence){
 const blockers=[];
 if(!evidence||typeof evidence!=='object')return {accepted:false,reasons:['NO_EVIDENCE'],playerGates:[]};
 if(evidence.canonicalV50ShaVerified!==true)blockers.push('V50_CANONICAL_NOT_VERIFIED');
 if(evidence.cardDataApproved!==true)blockers.push('122_CARD_COMBAT_DATA_NOT_APPROVED');
 if(evidence.evolutionHandlersApproved!==22)blockers.push('22_EVOLUTION_EFFECTS_NOT_APPROVED');
 if(evidence.realBattleSequence!==true||evidence.fakeProgressionUsed===true)blockers.push('NO_REAL_SURVIVAL_PROOF');
 if(evidence.boss?.engine!=='NATIVE_SERVER'||evidence.boss?.fromSameMatch!==true)blockers.push('BOSS_NOT_FROM_OWN_NATIVE_MATCH');
 if(evidence.boss?.sharedPool!==true)blockers.push('BOSS_POOL_NOT_SHARED');
 if(evidence.boss?.gameSeconds!==FORMAL_CONTRACT.gameSeconds)blockers.push('BOSS_WINDOW_NOT_60_GAME_SECONDS');
 const group=Array.isArray(evidence.players)?evidence.players:[];
 if(group.length!==FORMAL_CONTRACT.players)blockers.push('TEAM_SIZE_NOT_FOUR');
 if(new Set(group.map(x=>x.player)).size!==group.length)blockers.push('DUPLICATE_PLAYER_IDS');
 if(new Set(group.map(x=>x.seed)).size!==1||group.some(x=>x.seed!==evidence.seed))blockers.push('NOT_SAME_SEED_SESSION');
 const playerGates=group.map(playerSourceGate);
 if(playerGates.some(x=>!x.eligible))blockers.push('ONE_OR_MORE_PLAYERS_NOT_ADMITTED');
 const maxHp=evidence.boss?.maxHp;
 const damages=evidence.boss?.damageByPlayer;
 if(!Number.isFinite(maxHp)||maxHp<=0||!damages||typeof damages!=='object')blockers.push('BOSS_DAMAGE_NOT_AUDITABLE');
 else {
  let teamDamage=0;
  for(const p of group){const dealt=damages[p.player];
    if(!Number.isFinite(dealt)||dealt<0)blockers.push('INVALID_PLAYER_BOSS_DAMAGE_'+p.player);
    else teamDamage+=dealt;
  }
  // User-approved objective: the FOUR-PLAYER TEAM jointly removes >=25% of one shared Boss pool.
  // Do not misread this as >=25% *per player*, which would require 100% total damage.
  if(teamDamage/maxHp<FORMAL_CONTRACT.minBossPoolShare)blockers.push('TEAM_BOSS_DAMAGE_UNDER_25_PERCENT');
}
 return {accepted:blockers.length===0,reasons:blockers,playerGates,
  label:blockers.length===0?'FORMAL_NATIVE_BOSS_ACCEPTED':'NOT_FORMALLY_ACCEPTED'};
}

export function evaluateLegacyStudyRuns(runs){
 if(!Array.isArray(runs))throw Error('P1 study runs required');
 const teams=[];
 for(const x of runs){
  if(!x||!Array.isArray(x.players))continue;
  const players=x.players.map(p=>({player:p.player,seed:x.seed,rosterMapped:p.rosterMapped,
   targetElite:p.targetElite,targetEliteGear:p.targetEliteGear,majorLayers:p.majorLayers,
   equipmentProven:false,modulesVerified:false,skillsVerified:false,layerEventsVerified:false,
   route:null,matchCombatSource:'UPSTREAM_FAKEBATTLE',fakeCombatUsed:true}));
  const report=evaluateFormalTeam({seed:x.seed,players,canonicalV50ShaVerified:true,cardDataApproved:false,
    evolutionHandlersApproved:0,realBattleSequence:false,fakeProgressionUsed:true,
    boss:{engine:'NONE',sharedPool:false,fromSameMatch:false,gameSeconds:0}});
  teams.push({seed:x.seed,accepted:report.accepted,reasons:report.reasons,
    players:players.map((p,i)=>({player:p.player,eligible:report.playerGates[i]?.eligible||false,
      reasons:report.playerGates[i]?.reasons||[]}))});
 }
 return {schema:'weishu.v58.research-evidence-gate/1',teamsChecked:teams.length,
    formallyAccepted:teams.filter(x=>x.accepted).length,teams};
}
