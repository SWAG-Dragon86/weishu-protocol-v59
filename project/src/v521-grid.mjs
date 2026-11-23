/** V5.2.1 increment only: 140 previously missed gear-build runs + 28 ATK repair runs.
 * Never alter the approved V5.2 build IDs or the V5.0 source of truth.
 */
import {PIN,SEEDS,BOSSES,ROUTES,COEFFICIENTS} from './v52-grid.mjs';
export {PIN,SEEDS,BOSSES,ROUTES,COEFFICIENTS};
export const BUILDS=Object.freeze([
  {id:'B7_GEAR_AD',label:'补测: 极光↔锏装备交换',formationVariant:'reference',skillOverrides:{},gearSwaps:[['极光','锏']]},
  {id:'B8_GEAR_SS',label:'补测: 雪猎↔圣聆初雪装备交换',formationVariant:'reference',skillOverrides:{},gearSwaps:[['雪猎','圣聆初雪']]}
]);
export const ATTRIBUTE_SCALES=Object.freeze([1.15,1.30]);
export const BATTLE_COUNT_PER_JOB=14;
export function buildJobs(){
 const jobs=[];
 for(const b of BUILDS)for(const seed of SEEDS)
   jobs.push({kind:'construction-extension',buildId:b.id,layer:300,seed,atkScale:1,id:`XCON_${b.id}_${seed}`});
 for(const scale of ATTRIBUTE_SCALES)
   jobs.push({kind:'attribute-repair',buildId:'B0_REF',layer:300,seed:SEEDS[0],atkScale:scale,id:`XATK_${String(scale).replace('.','p')}`});
 return jobs;
}
export function candidateFor(id){
 if(id==='B0_REF')return {id:'B0_REF',label:'基线ATK检查',formationVariant:'reference',skillOverrides:{},gearSwaps:[]};
 const b=BUILDS.find(x=>x.id===id);if(!b)throw Error('Unknown V5.2.1 build '+id);return b;
}
export function planRows(){return buildJobs().flatMap(j=>BOSSES.flatMap(bossId=>ROUTES.map(route=>({...j,bossId,route,seconds:60,formalAccepted:false,experiment:true}))));}
export function assertPlan(){
 const jobs=buildJobs(),rows=planRows();
 if(jobs.length!==12||jobs.filter(x=>x.kind==='construction-extension').length!==10||jobs.filter(x=>x.kind==='attribute-repair').length!==2||rows.length!==168||new Set(rows.map(x=>x.id+'|'+x.bossId+'|'+x.route)).size!==168)
  throw Error('V5.2.1 incremental plan mismatch');
 return {batches:12,constructionExtension:140,attributeRepair:28,native:168,priorCompleted:910,combinedIfPassed:1078,formal:0};
}
export function validateBatch(rows,job){
 if(!Array.isArray(rows)||rows.length!==14)throw Error('Expected 14 native battle records');
 const build=candidateFor(job.buildId),keys=new Set();
 for(const r of rows){
  const key=r.bossId+'|'+r.route;
  if(!BOSSES.includes(r.bossId)||!ROUTES.includes(r.route)||keys.has(key))throw Error('Duplicate/unknown boss route '+key);keys.add(key);
  if(r.layer!==job.layer||r.seed!==job.seed||r.buildId!==job.buildId||r.atkScale!==job.atkScale)
    throw Error('Job identity mismatch '+key);
  if(r.sourceRevision!==PIN)throw Error('Incorrect pinned upstream commit '+key);
  if(r.execStatus!=='UPSTREAM_REFERENCE_ONLY'||r.upstreamErrorCount!==0||r.formalAccepted!==false||!r.allGolden||!r.allModules||!r.gearRuntimeMatched||!r.hasBoss)
    throw Error('Engine or eight-elite-loadout validation failed '+key);
  if(!Number.isFinite(r.share)||r.share<0||r.share>100||r.timeGameSeconds<59.9)
    throw Error('Invalid/too short native battle '+key);
  if(!r.hitCapAudit||!Number.isInteger(r.hitCapAudit.total)||r.hitCapAudit.total<0||!Number.isFinite(r.hitCapAudit.cancelledRaw))
    throw Error('Invalid hit-cap ledger '+key);
  if(r.actualGearSwapCount!==build.gearSwaps.length||r.actualSkillOverrideCount!==0||r.formationVariant!==build.formationVariant)
    throw Error('Actual gear/skill/formation mismatches V5.2.1 configuration '+key);
  const aud=r.attackAudit;
  if(!aud||aud.expectedScale!==job.atkScale||!aud.valid||aud.samples.length!==8||new Set(aud.samples.map(x=>x.uid)).size!==8)
    throw Error('Missing per-operator attack validation '+key);
  if(job.atkScale!==1){
    if(aud.changedCount!==8||aud.modType!=='atkMul'||aud.missingExperimentalBuffAtHit!==0)
      throw Error('Missing native ATK buff or attack-event verification '+key);
    if(aud.samples.some(s=>!s.buffApplied || !Number.isFinite(s.baseAtk) || !Number.isFinite(s.before)||s.before<=0 ||
      Math.abs(s.after/s.before-job.atkScale)>1e-8*Math.max(1,job.atkScale)))
      throw Error('Actual native ATK ratio wrong '+key);
  } else if(aud.changedCount!==0)throw Error('Unexpected baseline ATK modification '+key);
 }
 return true;
}
export function summarize(rows){
 const keys=new Set(rows.map(x=>[x.kind,x.buildId,x.route].join('|')));
 return [...keys].map(k=>{const [kind,buildId,route]=k.split('|');const a=rows.filter(x=>x.kind===kind&&x.buildId===buildId&&x.route===route);
 const x=a.map(z=>z.share),count=x.length;
 return {kind,buildId,route,count,meanShare:count?x.reduce((u,v)=>u+v,0)/count:null,
   minShare:count?Math.min(...x):null,maxShare:count?Math.max(...x):null,pass25:a.filter(z=>z.share>=25).length,
   hitCaps:a.reduce((u,v)=>u+(v.hitCapAudit?.total||0),0),formalAccepted:false};});
}
