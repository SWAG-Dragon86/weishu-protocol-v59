/** V5.2 A/B build and layer jobs. Every route coefficient remains EXPERIMENTAL. */
export const PIN='55f528e9fc4872388360ee85e13eca8594856204';
export const SEEDS=Object.freeze([20261117,20261118,20261119,20261120,20261121]);
export const BOSSES=Object.freeze(['boss_1','boss_2','boss_3','boss_4','boss_5','boss_6','boss_7']);
export const ROUTES=Object.freeze(['破冰','永冻']);
export const LAYERS=Object.freeze([200,300,500]);
// Exactly the two V5.1 research choices; no canonical SSOT mutation.
export const COEFFICIENTS=Object.freeze({
  break:{damageType:'true',kAt200:38,growthPerLayer:0.27}, // K300 = 65; K500 = 119
  eternal:{dpsAt200:60000,growthPerLayer:300},            // D300 = 90000; D500 = 150000
  virtualFreeze:{degenFinisherColdSeconds:1.5}
});
// All 7 configurations retain 8 operators, native gold skill/modules, 2 pieces each and original source mechanics.
// Gear swaps are reversible experiments, NEVER economic acquisitions. All names are canonical.
export const BUILDS=Object.freeze([
  {id:'B0_REF',label:'完整参考阵容',formationVariant:'reference',skillOverrides:{},gearSwaps:[]},
  {id:'B1_POSITION_AS',label:'极光↔银灰站位',formationVariant:'aurora-silver',skillOverrides:{},gearSwaps:[]},
  {id:'B2_POSITION_AD',label:'极光↔锏站位',formationVariant:'aurora-degen',skillOverrides:{},gearSwaps:[]},
  {id:'B3_SKILL_GNOSIS',label:'灵知S3替代S2',formationVariant:'reference',skillOverrides:{'灵知':'skchr_gnosis_3'},gearSwaps:[]},
  {id:'B4_SKILL_SBELL',label:'圣聆初雪S2替代S3',formationVariant:'reference',skillOverrides:{'圣聆初雪':'skchr_sbell2_2'},gearSwaps:[]},
  {id:'B5_GEAR_GS',label:'灵知↔银灰整套装备交换',formationVariant:'reference',skillOverrides:{},gearSwaps:[['灵知','银灰']]},
  {id:'B6_TACTIC',label:'灵知S3+极光银灰换位+灵知银灰装备交换',formationVariant:'aurora-silver',skillOverrides:{'灵知':'skchr_gnosis_3'},gearSwaps:[['灵知','银灰']]}
]);
export const STRESS_BUILDS=Object.freeze(['B0_REF','B6_TACTIC']);
export const ATTRIBUTE_SCALES=Object.freeze([1.15,1.30]);
export const BATTLE_COUNT_PER_JOB=14;
export function buildJobs(){
 const jobs=[];
 for(const build of BUILDS)for(const seed of SEEDS)jobs.push({kind:'construction',buildId:build.id,layer:300,seed,atkScale:1,id:`CON_${build.id}_${seed}`});
 for(const layer of LAYERS)for(const buildId of STRESS_BUILDS)for(const seed of SEEDS)jobs.push({kind:'layer',buildId,layer,seed,atkScale:1,id:`L${layer}_${buildId}_${seed}`});
 for(const atkScale of ATTRIBUTE_SCALES)jobs.push({kind:'attribute',buildId:'B0_REF',layer:300,seed:SEEDS[0],atkScale,id:`ATK_${String(atkScale).replace('.','p')}`});
 return jobs;
}
export function planRows(){return buildJobs().flatMap(j=>BOSSES.flatMap(bossId=>ROUTES.map(route=>({...j,bossId,route,seconds:60,referenceBossGrowth:false,experimentalGear:true,formalAccepted:false}))));}
export function assertPlan(){const jobs=buildJobs(), plan=planRows();const c=k=>jobs.filter(x=>x.kind===k).length*14;
 if(BUILDS.length!==7||new Set(BUILDS.map(x=>x.id)).size!==7||c('construction')!==490||c('layer')!==420||c('attribute')!==28||jobs.length!==67||plan.length!==938)throw Error('V5.2 job counts do not match approved plan');
 const keys=plan.map(r=>`${r.id}|${r.bossId}|${r.route}`);if(new Set(keys).size!==keys.length)throw Error('duplicate test jobs');return {batches:jobs.length,construction:490,layer:420,attribute:28,native:938,economy:30,total:968};}
export function candidateFor(buildId){const o=BUILDS.find(b=>b.id===buildId);if(!o)throw Error('unknown build ID: '+buildId);return o;}
export function validateBatch(rows,j){
 if(!Array.isArray(rows)||rows.length!==14)throw Error('native result count !=14');
 const keys=new Set();for(const r of rows){const key=r.bossId+'|'+r.route;if(!BOSSES.includes(r.bossId)||!ROUTES.includes(r.route)||keys.has(key))throw Error('bad boss route '+key);keys.add(key);
  if(r.seed!==j.seed||r.layer!==j.layer||r.buildId!==j.buildId||r.atkScale!==j.atkScale)throw Error('scenario metadata mismatch '+key);
  if(r.execStatus!=='UPSTREAM_REFERENCE_ONLY'||r.upstreamErrorCount!==0||r.formalAccepted!==false||!r.allGolden||!r.allModules||!r.gearRuntimeMatched||!r.hasBoss)throw Error('native source integrity or economy label invalid '+key);
  if(!Number.isFinite(r.share)||r.share<0||r.share>100||r.timeGameSeconds<59.9)throw Error('nonfinite/short native battle '+key);
  if(!r.hitCapAudit||!Number.isInteger(r.hitCapAudit.total)||r.hitCapAudit.total<0)throw Error('missing hitCap audit');
  if(!r.attackAudit||r.attackAudit.expectedScale!==j.atkScale)throw Error('missing attack audit');
  if(j.atkScale!==1){if(r.attackAudit.changedCount!==8||r.attackAudit.samples.length!==8||r.attackAudit.samples.some(s=>!(s.after>s.before&&s.after>0)))throw Error('ATK buff NOT applied to all 8 operators '+key);}
  if(r.actualSkillOverrideCount!==Object.keys(candidateFor(j.buildId).skillOverrides).length)throw Error('skill selection override did not occur '+key);
  if(r.actualGearSwapCount!==candidateFor(j.buildId).gearSwaps.length)throw Error('gear experiment did not occur '+key);
  if(r.formationVariant!==candidateFor(j.buildId).formationVariant)throw Error('formation mismatch '+key);
 }return true;
}
export function summarize(rows){
 const groups=[];for(const key of new Set(rows.map(x=>[x.kind,x.buildId,x.layer,x.route].join('|')))){
 const [kind,buildId,layerRaw,route]=key.split('|'), sub=rows.filter(r=>r.kind===kind&&r.buildId===buildId&&String(r.layer)===layerRaw&&r.route===route&&r.atkScale===1);
 const values=sub.map(r=>r.share), m=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
 groups.push({kind,buildId,layer:Number(layerRaw),route,count:values.length,minShare:values.length?Math.min(...values):null,meanShare:m,maxShare:values.length?Math.max(...values):null,pass25:values.filter(v=>v>=25).length,hitCapCount:sub.reduce((s,r)=>s+(r.hitCapAudit?.total||0),0),breakCapCount:sub.reduce((s,r)=>s+(r.hitCapAudit?.break||0),0),formalAccepted:false});
 }return groups;
}
