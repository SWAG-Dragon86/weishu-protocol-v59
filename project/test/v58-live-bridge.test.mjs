import test from 'node:test';
import assert from 'node:assert/strict';
import {V57EvolutionLedger,installV57RouteShell} from '../src/v57-route-runtime.mjs';
import {installV58LiveRouteBridge,routesForPlayer} from '../src/v58-live-route-bridge.mjs';

function mock({research=true,members=6,layers=200}={}){
 const ps={playerId:'p_0',alive:true,left:false,isBot:false,ready:false,funds:19,
   layers:{gnssShip:layers},bonds:{gnssShip:{count:members,active:members>=6}},privateView(){return {t:'m.private',funds:this.funds};}};
 const m={phase:'PREP',round:20,order:[ps],players:new Map([['p_0',ps]]),gd:{bondIds:['gnssShip'],bond:id=>id==='gnssShip'?{name:'谢拉格'}:null},
   handle(){return {error:'BAD_MSG'};},publicView(){return {t:'m.public',round:this.round};},
   markPrivate(){this.privateChanges=(this.privateChanges||0)+1;},markPublic(){this.publicChanges=(this.publicChanges||0)+1;},flush(){this.flushCount=(this.flushCount||0)+1;}};
 installV57RouteShell(m,{allowResearchShell:research});installV58LiveRouteBridge(m,{researchOnly:research});
 return {m,ps};
}
test('22 route options are exposed without changing original public fields',()=>{
 const {m,ps}=mock();
 assert.equal(m.publicView().round,20);
 assert.equal(m.publicView().weishuEvolution.enabled,true);
 const own=ps.privateView();assert.equal(own.funds,19);
 assert.equal(own.weishuEvolution.majors.length,11);
 const row=own.weishuEvolution.majors.find(x=>x.major==='谢拉格');
 assert.equal(row.major,'谢拉格');assert.equal(row.routes.length,2);
 assert.equal(row.routes.every(x=>x.implemented===false),true);
});
test('live transport selects only authenticated own seat, no resources changed',()=>{
 const {m,ps}=mock();const funds=ps.funds,layers={...ps.layers};
 assert.deepEqual(m.handle('intruder',{t:'g.weishu.route',routeId:'legacy_rule_017'}),{error:'NOT_IN_ROOM'});
 assert.deepEqual(m.handle('p_0',{t:'g.weishu.route',routeId:'evil'}),{error:'BAD_TARGET'});
 assert.deepEqual(m.handle('p_0',{t:'g.buy',slot:1}),{error:'BAD_MSG'});
 assert.deepEqual(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_017'}),{ok:true});
 assert.equal(ps.funds,funds);assert.deepEqual(ps.layers,layers);
 assert.equal(m._v57Routes.ledger.snapshot().choices.length,1);
 assert.equal(m.publicView().weishuEvolution.choices[0].researchOnly,true);
 assert.equal(m.publicView().weishuEvolution.choices[0].effectsActive,false);
 assert.equal(m._v58Routes.view('p_0').find(x=>x.major==='谢拉格').researchOnlyNoEffect,true);
 assert.equal(m.privateChanges,1);
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_016'}).error,'PERMANENT_ROUTE_LOCKED');
});
test('formal mode rejects unimplemented effects and permits no mutation',()=>{
 const {m,ps}=mock({research:false});
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_016'}).error,'UNIMPLEMENTED_BATTLE_EFFECT');
 assert.equal(m._v57Routes.ledger.snapshot().choices.length,0);
 assert.equal(ps.funds,19);
});
test('200 layer, six-member, phase, ready and active requirements enforced',()=>{
 for (const props of [{layers:199},{members:5}]){
  const {m}=mock(props);
  assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_016'}).ok,undefined);
 }
 const {m,ps}=mock();m.phase='COMBAT';
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_016'}).error,'WRONG_PHASE');
 m.phase='PREP';ps.ready=true;
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_016'}).error,'PLAYER_NOT_EDITABLE');
});
test('one player choice cannot consume another player choice',()=>{
 const {m,ps}=mock();const p2={...ps,playerId:'p_1',layers:{gnssShip:210},bonds:{gnssShip:{count:6,active:true}},privateView:ps.privateView};
 m.order.push(p2);m.players.set('p_1',p2);
 // Install a second bridge for newly injected fake user is not required: server route ledger itself is player scoped.
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_017'}).ok,true);
 assert.equal(m.handle('p_1',{t:'g.weishu.route',routeId:'legacy_rule_016'}).ok,true);
 assert.equal(m._v57Routes.ledger.snapshot().choices.length,2);
});
test('original public/private and handle implementations restore on uninstall',()=>{
 const {m,ps}=mock();assert.equal(m._v58Routes.uninstall(),undefined);
 assert.deepEqual(m.publicView(),{t:'m.public',round:20});
 assert.deepEqual(ps.privateView(),{t:'m.private',funds:19});
 assert.deepEqual(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_017'}),{error:'BAD_MSG'});
});
test('route uses distinct members instead of harmony or a native count bonus',()=>{
 const {m,ps}=mock();
 ps.bonds.gnssShip={count:7,active:true,harmony:1};
 ps.bondCountBonus={gnssShip:1};
 const route='legacy_rule_017';
 const view=()=>m._v58Routes.view('p_0').find(row=>row.major==='谢拉格');
 assert.equal(view().memberCount,5);
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:route}).error,'NEED_6_MAJOR_MEMBERS');
 assert.equal(m._v57Routes.ledger.snapshot().choices.length,0);

 m._v57Routes.ledger.handlers.set(route,{install:()=>true});
 ps.bonds.gnssShip.count=8;
 assert.equal(view().memberCount,6);
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:route}).ok,true);
 assert.equal(view().effectsPaused,false);
 ps.bonds.gnssShip.count=7;
 assert.equal(view().effectsPaused,true);
 assert.equal(view().chosen.id,route);
 ps.bonds.gnssShip.count=8;
 assert.equal(view().effectsPaused,false);
 assert.equal(m.handle('p_0',{t:'g.weishu.route',routeId:'legacy_rule_016'}).error,'PERMANENT_ROUTE_LOCKED');
});
