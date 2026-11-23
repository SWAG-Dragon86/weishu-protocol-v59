#!/usr/bin/env node
/** Native engine smoke of V57 addon (actual pinned Match constructor). No fabricated route effect. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
const argv=process.argv.slice(2);const get=(k,d)=>{const i=argv.indexOf(k);return i<0?d:argv[i+1]};
const repo=path.resolve(get('--engine','')),out=path.resolve(get('--out','results/v57-p0p2'));
const manifest=JSON.parse(fs.readFileSync(path.join(repo,'.weishu-v57-patch-manifest.json'),'utf8'));
assert.equal(manifest.pin,'55f528e9fc4872388360ee85e13eca8594856204');
process.env.SP_WEISHU_V54='1';process.env.SP_WEISHU_V57='1';
const {makeMatch}=await import(pathToFileURL(path.join(repo,'test/match/harness.js')).href);
const h=makeMatch({humans:4,fake:true,instant:true});
try{
 const m=h.m;assert.ok(m?._v54,'V54 addon missing');
 assert.ok(m?._v57Routes,'V57 route shell missing');
 const before={funds:m.order.map(x=>x.funds),pool:m.pool.snapshot(),layers:m.order.map(x=>({...x.layers}))};
 const status=m._v57Routes.audit();assert.equal(status.catalog.routes,22);
 assert.equal(status.registeredHandlers,0);
 const bad=m._v57Routes.choose(m.order[0].playerId,'legacy_rule_017');
 assert.equal(bad.ok,false,'A no-op route must not be accepted in live mode');
 assert.deepEqual(m.order.map(x=>x.funds),before.funds);
 assert.deepEqual(m.pool.snapshot(),before.pool);
 assert.deepEqual(m.order.map(x=>({...x.layers})),before.layers);
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'V5.7_原生Match_路线事务壳测试.json'),JSON.stringify({
   schema:'weishu.v57.native-route-shell/1',success:true,enginePin:manifest.pin,
   validRoutes:22,battleHandlersRegistered:0,unapprovedRouteRejected:true,
   evidenceNoFundsChanged:true,evidenceNoPoolChanged:true,evidenceNoLayersChanged:true,
   formalBossVerified:0,routeMechanismsVerified:0,liveClientIntegrationVerified:false,
   decisionResult:bad
 },null,2)+'\n');
 console.log('[V57] Native Match constructed; 22 catalog entries; unsupported choice rejected without resource mutation.');
}finally{try{h.m.dispose()}catch{}}
