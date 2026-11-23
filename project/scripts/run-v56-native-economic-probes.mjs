#!/usr/bin/env node
/** Replay naturally acquired P1 inventories through native Battle (ordinary R30 wave).
 * Strictly separate this from the prebuilt 300-stack boss research; no layers/equipment/units are injected.
 */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const args=process.argv.slice(2),val=(k,d)=>{let i=args.indexOf(k);return i<0?d:args[i+1]};
const engine=path.resolve(val('--engine','')),dir=path.resolve(val('--input',''));
const out=path.resolve(val('--out',dir));fs.mkdirSync(out,{recursive:true});
const PIN='55f528e9fc4872388360ee85e13eca8594856204';
let revision=null;try{revision=execFileSync('git',['-C',engine,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}catch{}
const marker=path.join(engine,'.yoshu-source-revision');
if(!revision && fs.existsSync(marker))revision=fs.readFileSync(marker,'utf8').trim();
if(revision!==PIN)throw Error('Pinned engine missing');
const {Battle}=await import(pathToFileURL(path.join(engine,'server/sim/Battle.js')).href);
const source=await import(pathToFileURL(path.join(engine,'server/sim/simdata.js')).href);
const getData=source.getDefaultSource;
if(typeof getData!=='function')throw Error('Upstream simdata.getDefaultSource missing');
const entries=fs.readdirSync(dir).filter(x=>/^V5\.6_天然阵容原生普通战斗_.*\.json$/.test(x)).sort();
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const rows=[],errors=[];let fake=0;
for(const file of entries){
 const buf=fs.readFileSync(path.join(dir,file));const input=JSON.parse(buf);const spec=input.opts;
 try{
  if(input.round!==30||input.admittedTo300Boss!==false||spec?.kind!=='normal')throw Error('A natural normal-wave probe expected');
  const base=getData();const b=new Battle({...spec, data:base,content:'full',recordEvents:false,resourceNumbers:false});
  b.start();let ticks=0;const maxTicks=60*31;
  while(!b.finished&&ticks<maxTicks){b.step();ticks++;}
  if(!b.finished)b.forceEnd('forced');
  const res=b.result(),pp=res.perPlayer?.[input.player];
  if(!pp)throw Error('Native Battle lacked the original player result');
  if(Number(res.errors||0)>0)throw Error('Native Battle reported '+res.errors+' simulation errors');
  const row={file,seed:input.seed,player:input.player,round:input.round,
    sourceSha256:sha(buf),economyReceiptHash:input.economyReceiptHash,
    realNativeBattle:true,fakeBattle:false,battleType:'normal-wave 30, replay of naturally-owned team',
    gameSeconds:Number(res.time??0),ticks,reason:res.reason,
    damageDealt:Number(pp?.damageDealt||0),kills:Number(pp?.killed||0),
    leaked:Number(pp?.leaked?.length||0),errors:Number(res.errors||0),
    moduleProvenance:false,routeProvenance:false,fullBossAcceptance:false};
  rows.push(row);console.log('[V5.6 native-probe] PASS',file,'time',row.gameSeconds,'damage',row.damageDealt);
 }catch(e){errors.push({file,error:String(e?.stack||e)});console.error('[V5.6 native-probe] FAIL',file,String(e));break;}
}
const result={schema:'weishu.v56.native-economy-battle-probes/1',source:'R30 native Match generated Battle opts',
 passed:rows.length,planned:entries.length,success:rows.length===entries.length&&errors.length===0&&entries.length>0,
 nativeBattleCount:rows.length,fakeBattleCount:fake,
 boss300NativeCount:0,boss25FormalAccepted:0,noInjectedItems:true,noInjectedLayers:true,
 rows,errors,restrictions:['The probe is an R30 reference ordinary wave, not a 300-layer Boss.',
 'The first 14 battle rounds were upstream FakeBattle in the economic trial, so no real survival is implied.',
 'Candidate 300-layer Boss research runs are separate and must not be counted as formally linked.']};
fs.writeFileSync(path.join(out,'V5.6_P1真实经济到原生普通战斗_桥接审计.json'),JSON.stringify(result,null,2)+'\n');
if(!result.success)process.exitCode=7;
