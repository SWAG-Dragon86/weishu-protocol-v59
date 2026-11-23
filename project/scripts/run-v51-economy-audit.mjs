#!/usr/bin/env node
/** Strict shop/equipment provenance audit against V5.0.1 real source data. No synthetic odds. */
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(ROOT,p),'utf8'));
const rules=read('data/rules.json'),gear=read('upstream-adapter/data/V4.3_候选装备_研究用途.json');
const evidence=read('sources/V5.0.1_16件实验装备商店约束_原生记录.json');
const roster=rules.kjerag.squad;
const slots=roster.flatMap(unit=>(gear.equipment[unit]??[]).map(id=>({unit,id})));
if(slots.length!==16||roster.length!==8||roster.some(n=>(gear.equipment[n]??[]).length!==2))throw Error('8x2 gear plan modified');
const keyed=new Map(evidence.items.map(x=>[x.unit+'|'+x.id,x]));
const enriched=slots.map(x=>{const e=keyed.get(x.unit+'|'+x.id);if(!e)throw Error('native item evidence missing: '+JSON.stringify(x));return {...x,name:e.name,tier:e.tier,shopExcluded:e.shopExcluded,requiresBondId:e.requiresBondId,acquisitionVerified:false};});
const excluded=enriched.filter(x=>x.shopExcluded);
const gated=enriched.filter(x=>x.requiresBondId);
const missing=Object.entries(rules.economyMissing).filter(([key,val])=>key!=='status'&&val===null).map(x=>x[0]);
const report={schema:'weishu.v51.economy-audit/1',status:'BLOCKED_FORMAL_ECONOMY',source:evidence.sourceFileName,sourceSha256:evidence.sourceSHA256,
 sourceRevision:evidence.measuredSourceRevision,operatorCount:roster.length,totalGear:enriched.length,
 goldenGearSelected:16,shopExcludedGearCount:excluded.length,shopExcluded:excluded,
 bondGatedGearCount:gated.length,bondGated:gated,items:enriched,
 eliteCopyMinimumForEight:24,conditionalPurchaseCostAt3Coins:72,
 purchaseCostNote:'24个同名基础棋子按通用3金币全由商店购买时的条件计算，非真实最低成本，精锐奖励与特例另算',
 missingApprovedEconomyKeys:missing,
 economyApproved:false,sharedInventoryVerified:false,shopOddsVerified:false,gearLootVerified:false,fullRunEconomyVerified:false,formalAcceptance:0,
 next:'须从固定版本上游获取共享库存、店铺概率、装备合法获取/合成规则；逐回合回放后方可授予经济验收'};
const out=path.join(ROOT,'results','v51');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'V5.1_装备经济合法性审计.json'),JSON.stringify(report,null,2)+'\n');
console.log(`[V5.1 economy] 16 equipment checked, ${excluded.length} shop-excluded, ${gated.length} bond-gated, economy status: BLOCKED_FORMAL_ECONOMY`);
