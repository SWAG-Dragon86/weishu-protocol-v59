import test from 'node:test';import assert from 'node:assert/strict';
import {evaluateFormalTeam,evaluateLegacyStudyRuns} from '../src/v58-strict-acceptance.mjs';
const player=i=>({player:`p_${i}`,seed:20261119,rosterMapped:8,targetElite:8,targetEliteGear:16,
 equipmentProven:true,modulesVerified:true,skillsVerified:true,majorLayers:300,
 layerEventsVerified:true,layerEventsInjected:false,
 route:{chosenAtOrAbove200:true,distinctMajorMembersAtChoice:6,handlerVerified:true,effectsAppliedInBattle:true},
 matchCombatSource:'NATIVE_SERVER',fakeCombatUsed:false});
const full=()=>({seed:20261119,canonicalV50ShaVerified:true,cardDataApproved:true,evolutionHandlersApproved:22,
 realBattleSequence:true,fakeProgressionUsed:false,players:[0,1,2,3].map(player),
 boss:{engine:'NATIVE_SERVER',fromSameMatch:true,sharedPool:true,gameSeconds:60,maxHp:100000,
 damageByPlayer:{p_0:25000,p_1:25000,p_2:25000,p_3:25000}}});
test('all 300-layer 60s formal criteria explicitly met => accepted',()=>assert.equal(evaluateFormalTeam(full()).accepted,true));
test('four-player combined 25% damage is the pass criterion',()=>{
 const v=full();v.boss.damageByPlayer={p_0:25000,p_1:0,p_2:0,p_3:0};
 assert.equal(evaluateFormalTeam(v).accepted,true);
 v.boss.damageByPlayer.p_0=24999;
 assert.equal(evaluateFormalTeam(v).reasons.includes('TEAM_BOSS_DAMAGE_UNDER_25_PERCENT'),true);
});
test('fake battle in economy disqualifies formal P2',()=>{
 const v=full();v.players[2].fakeCombatUsed=true;
 assert.equal(evaluateFormalTeam(v).accepted,false);
});
test('route transaction shell without actual effect never counts as finished',()=>{
 const v=full();v.players[0].route.effectsAppliedInBattle=false;
 assert.equal(evaluateFormalTeam(v).accepted,false);
});
test('predefined 300 stacks and unverifiable gear fail the gate',()=>{
 const v=full();v.players[1].layerEventsInjected=true;v.players[1].equipmentProven=false;
 assert.equal(evaluateFormalTeam(v).accepted,false);
});
test('mismatched match seeds and duplicate players fail independent of combat damage',()=>{
 const v=full();v.players[3].seed=999;v.players[2].player='p_1';
 assert.equal(evaluateFormalTeam(v).accepted,false);
});
test('earlier P1 FakeBattle results cannot pass even with eight elite',()=>{
 const v=evaluateLegacyStudyRuns([{seed:123,players:[0,1,2,3].map(i=>({player:'p_'+i,rosterMapped:8,targetElite:8,targetEliteGear:16,majorLayers:400}))}]);
 assert.equal(v.formallyAccepted,0);assert.equal(v.teamsChecked,1);
});
