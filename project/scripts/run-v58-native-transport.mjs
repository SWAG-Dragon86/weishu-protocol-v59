#!/usr/bin/env node
/** Native match, protocol and browser asset smoke. No bypassed route effects. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const argv=process.argv.slice(2),value=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1]};
const engine=path.resolve(value('--engine','')),out=path.resolve(value('--out','results/v58-p0-p2'));
const manifest=JSON.parse(fs.readFileSync(path.join(engine,'.weishu-v58-patch-manifest.json'),'utf8'));
assert.equal(manifest.pin,'55f528e9fc4872388360ee85e13eca8594856204');
process.env.SP_WEISHU_V54='1';process.env.SP_WEISHU_V57='1';process.env.SP_WEISHU_V58='1';
process.env.SP_WEISHU_V58_RESEARCH='0';
const imp=p=>import(pathToFileURL(path.join(engine,p)).href);
const {makeMatch}=await imp('test/match/harness.js');
const {validateC2S}=await imp('shared/protocol.js');
assert.equal(validateC2S({t:'g.weishu.route',routeId:'legacy_rule_017'}),null);
assert.notEqual(validateC2S({t:'g.weishu.route'}),null);
assert.ok(fs.readFileSync(path.join(engine,'public/js/main.js'),'utf8').includes('WeishuRouteHost'));
assert.ok(fs.readFileSync(path.join(engine,'public/index.html'),'utf8').includes('weishu-routes.css'));
const h=makeMatch({humans:4,bots:0,mode:'coop',difficulty:'NORMAL',seed:20261119,
 instant:true,fake:true,botRehearsal:0,captureFrames:false});
let report;
try{
 const m=h.m;assert.ok(m._v54&&m._v57Routes&&m._v58Routes);
 h.start();h.toPrep(1,{maxSteps:200000});
 const own=m.order[0],state=m._v58Routes.view(own.playerId);
 assert.equal(state.length,11);assert.equal(state.reduce((n,x)=>n+x.routes.length,0),22);
 const before={funds:m.order.map(p=>p.funds),layers:m.order.map(p=>({...p.layers})),stocks:m.pool.snapshot()};
 const response=m.handle(own.playerId,{t:'g.weishu.route',routeId:'legacy_rule_017'});
 assert.equal(response.ok,undefined,'an unapproved effect must not be selectable');
 assert.deepEqual(m.order.map(p=>p.funds),before.funds);
 assert.deepEqual(m.order.map(p=>({...p.layers})),before.layers);
 assert.deepEqual(m.pool.snapshot(),before.stocks);
 assert.equal(own.privateView().weishuEvolution.majors.length,11);
 assert.equal(m.publicView().weishuEvolution.transactionOnly,false);
 assert.equal(m._v57Routes.ledger.snapshot().choices.length,0);
 report={schema:'weishu.v58.native-transport-smoke/1',success:true,
  actualEnginePin:manifest.pin,actualNativeMatch:true,round:m.round,phase:m.phase,
  combatHarness:'FakeBattle',actualNativeCombatVerified:false,
  protocolAccepted:true,clientAssetsInstalled:true,routeCount:22,
  unapprovedSelectionRejected:true,noFundStockOrLayerMutation:true,
  battleEffectsApproved:0,formalAcceptance:false,
  actualRenderedBrowserInteractionTested:false,
  response,notes:['Uses actual pinned Match constructor and actual C2S validator',
    'Does not exercise browser clicks with a real WebSocket','No route damage effect is claimed']};
}finally{h.m.dispose()}
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'V5.8_原生交互协议与路线限制验收.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
