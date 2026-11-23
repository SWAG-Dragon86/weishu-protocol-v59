/** V5.1 experiment manifest and strict result accounting. All numeric grids are UNAPPROVED. */
export const PIN='55f528e9fc4872388360ee85e13eca8594856204';
export const BOSSES=['boss_1','boss_2','boss_3','boss_4','boss_5','boss_6','boss_7'];
export const ROUTES=['破冰','永冻'];
export const SEEDS=Object.freeze([20261117,20261118,20261119,20261120,20261121]);
const K300=[55,65,75,80,85,90,95,100,105,110,115,125];
const D300=[35000,40000,45000,50000,55000,60000,65000,70000,75000,90000,95000,100000];
export const PROFILES=Object.freeze(K300.map((k,i)=>{
  const d=D300[i];
  const k200=k===110?65:Math.round(k*0.59);
  const d200=d===90000?60000:Math.round(d*2/3/100)*100;
  return Object.freeze({id:`P${String(i+1).padStart(2,'0')}`,label:`真实破冰K300=${k}; 永冻D300=${d}`,
    status:'RESEARCH_ONLY_UNAPPROVED',break:{damageType:'true',kAt200:k200,growthPerLayer:Number(((k-k200)/100).toFixed(4))},
    eternal:{dpsAt200:d200,growthPerLayer:Number(((d-d200)/100).toFixed(4))},
    virtualFreeze:{degenFinisherColdSeconds:1.5},kAt300:k,dpsAt300:d});
}));
export const ATTRIBUTE_VARIANTS=Object.freeze([1.15,1.30]); // 1.00 baseline is in P10/seed 20261117
export const ATTR_PROFILE='P10'; // K300=110, D300=90000: exact V4.4 high baseline, seed exists in sweep
export function buildJobs(){
  const sweep=PROFILES.flatMap(p=>SEEDS.map(seed=>({id:`${p.id}_S${seed}`,kind:'sweep',profile:p.id,seed,atkScale:1})));
  const attribute=ATTRIBUTE_VARIANTS.map(scale=>({id:`ATTR_${String(scale).replace('.','p')}_${ATTR_PROFILE}_S${SEEDS[0]}`,kind:'attribute',profile:ATTR_PROFILE,seed:SEEDS[0],atkScale:scale}));
  return [...sweep,...attribute];
}
export function buildPlanRows(){return buildJobs().flatMap(j=>BOSSES.flatMap(bossId=>ROUTES.map(route=>({
  jobId:j.id,kind:j.kind,profile:j.profile,seed:j.seed,atkScale:j.atkScale,bossId,route,layer:300,gameSeconds:60,
  allGolden:true,equipment:'V4.3 experimental 16 gold items',formalAccepted:false,status:'PLANNED_NOT_EXECUTED'
}))));}
export function validateNativeBatch(rows,{seed,profile,atkScale}={}){
  if(!Array.isArray(rows)||rows.length!==14)throw new Error(`native batch expected 14 rows, got ${rows?.length}`);
  const seen=new Set();for(const r of rows){
    const k=`${r.bossId}|${r.route}`;
    if(!BOSSES.includes(r.bossId)||!ROUTES.includes(r.route)||seen.has(k))throw new Error('duplicate/unknown boss route: '+k);
    seen.add(k);
    if(r.seed!==seed||r.experiment!==profile||r.atkScale!==atkScale)throw new Error('result signature mismatch: '+k);
    if(r.execStatus!=='UPSTREAM_REFERENCE_ONLY'||r.upstreamErrorCount!==0||!r.allGolden||!r.allModules||!r.gearRuntimeMatched||!r.hasBoss||!(r.actuallyDeployed>=0&&r.actuallyDeployed<=8))
      throw new Error('invalid native battle: '+k+' '+r.execStatus);
    if(!Number.isFinite(r.share)||r.share<0||r.share>100||r.timeGameSeconds < 59.9)throw new Error('invalid numeric output: '+k);
    if(r.formalAccepted!==false||r.hasMatureGear!==false)throw new Error('research result mislabelled as formal: '+k);
  }
  return true;
}
export function summarizeRows(rows){
  const groups=[];
  for(const profile of PROFILES){
    for(const route of ROUTES){
      const sub=rows.filter(r=>r.profile===profile.id&&r.route===route&&r.kind==='sweep');
      const shares=sub.map(r=>r.share);
      const perBoss=BOSSES.map(b=>{
        const ss=sub.filter(r=>r.bossId===b).map(r=>r.share);
        return {bossId:b,count:ss.length,minShare:ss.length?Math.min(...ss):null,meanShare:ss.length?ss.reduce((x,y)=>x+y,0)/ss.length:null,passAll:ss.length===SEEDS.length&&ss.every(v=>v>=25)};
      });
      groups.push({profile:profile.id,route,count:shares.length,complete:shares.length===BOSSES.length*SEEDS.length,
        minShare:shares.length?Math.min(...shares):null,meanShare:shares.length?shares.reduce((x,y)=>x+y,0)/shares.length:null,
        maxShare:shares.length?Math.max(...shares):null,pass25:shares.filter(x=>x>=25).length,
        passAll:shares.length===BOSSES.length*SEEDS.length&&shares.every(x=>x>=25),
        over50:shares.filter(x=>x>50).length,perBoss,formalAccepted:false});
    }
  }
  // Independent choice for each route: must be complete & all 35 runs >=25; prefer mean near 35 while avoiding >50.
  const choices=Object.fromEntries(ROUTES.map(route=>{
    const ok=groups.filter(g=>g.route===route&&g.passAll);
    ok.sort((a,b)=> (Math.abs(a.meanShare-35)+5*a.over50)-(Math.abs(b.meanShare-35)+5*b.over50));
    return [route,ok[0]??null];
  }));
  return {groups,choices,criterion:'35 of 35 per route at >=25% before experimental candidate; no formal approval',formalAccepted:0};
}
