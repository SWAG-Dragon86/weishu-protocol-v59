/**
 * V4.1: conservative elite source selector. Pure module, no upstream modification.
 * Sources are full chess.json maps from pinned Stronghold-Protocol versions.
 * Selection changes only record origin and assigns non-colliding CUSTOM identifiers;
 * original skill, module, attributes and ability descriptions are preserved.
 */
const PRIORITY = Object.freeze({current:0,act2:1,act1:2});
const LEGACY_PRIORITY = Object.freeze({act2:0,act1:1,current:2});
const KIT_REF = Object.freeze({
 '雪猎':'chess_char_3_11-snhunt',
 '初雪':'chess_char_3_14-slbell',
 '极光':'ver-aurora',
 '灵知':'chess_char_4_13-gnosis',
 '银灰':'chess_char_4_22-svrash',
 '凛御银灰':'chess_char_5_14-svash2',
 '圣聆初雪':'chess_char_6_02-sbell2',
 '锏':'chess_char_6_19-blkkgt',
});
export const KIT_REF_BY_NAME = KIT_REF;
export const SCORE_POLICY = Object.freeze({HIGH_TIER:'high-tier', LEGACY:'legacy'});
const maps = v => v&&typeof v==='object'?(v.chess&&typeof v.chess==='object'?v.chess:v):{};
const findSkill = (rec,id) => Array.isArray(rec?.skills) ? rec.skills.findIndex(x=>x?.skillId===id||x?.id===id) : -1;
const findModule = (rec,id) => Array.isArray(rec?.modules) ? rec.modules.find(x=>x?.uniEquipId===id||x?.moduleId===id||x?.id===id) : undefined;
const safeClone = x => structuredClone(x);
const validGolden = (id,rec) => id.endsWith('_b') && rec?.name && rec?.isGolden !== false && rec?.status?.phase===2;
/**
 * @param {object[]} sources [{version:'current'|'act2'|'act1',records:<chess.json map>}]
 * @param {object} rules V4.0 project-rules.json
 * @param {{policy:'high-tier'|'legacy'}} opts Legacy allows original V4.0 source priority for audit only.
 */
export function selectEightElites(sources,rules,{policy='high-tier'}={}) {
 if (!['high-tier','legacy'].includes(policy)) throw new Error('unsupported selection policy');
 const records={}, entries=[],errors=[],conflicts=[];
 const squad=rules.squad||[];
 if(squad.length!==8||new Set(squad).size!==8)errors.push('必须恰好8名不重复干员');
 for(let i=0;i<squad.length;i++){
  const name=squad[i],needSkill=rules.skillIds?.[name],needModule=rules.moduleIds?.[name];
  const opts=[];
  for(const s of sources){
   for(const [id,raw] of Object.entries(maps(s.records))){
    if(!validGolden(id,raw)||raw.name!==name)continue;
    const si=findSkill(raw,needSkill), module=findModule(raw,needModule);
    const moduleLevel=Number(module?.level ?? raw?.status?.equipLevel ?? 0);
    opts.push({version:s.version,originalId:id,rec:raw,tier:Number(raw.tier||0),si,mod:!!module,moduleLevel});
   }
  }
  opts.sort((a,b)=>{
   // The policy is a *reference build*. No selection implies the user's bespoke tier is overwritten.
   if(policy==='high-tier')return (b.tier-a.tier) || Number(b.mod)-Number(a.mod) || Number(b.si>=0)-Number(a.si>=0)
     || (PRIORITY[a.version]??10)-(PRIORITY[b.version]??10);
   return (name==='极光' ? Number(b.version==='act1')-Number(a.version==='act1') : 0)
     || (LEGACY_PRIORITY[a.version]??10)-(LEGACY_PRIORITY[b.version]??10);
  });
  const eligible=opts.filter(x=>x.si>=0&&x.mod&&x.moduleLevel>0);
  const chosen=policy==='legacy' ? opts[0] : (eligible[0]??opts[0]);
  if(!chosen){errors.push(`${name}: 未在任何来源找到精锐记录`);continue;}
  if(chosen.si<0)errors.push(`${name}: ${chosen.version} 缺少指定技能 ${needSkill}`);
  if(!chosen.mod||!(chosen.moduleLevel>0))errors.push(`${name}: ${chosen.version} 缺少或未激活指定模组 ${needModule}`);
  if(!KIT_REF[name])errors.push(`${name}: 缺少可核验的原版Kit引用`);
  const logicalId=`custom_kjerag_${String(i+1).padStart(2,'0')}_b`;
  // Every operator gets a unique id: act1 chess_char_5_14_b 银灰 conflicts with current 凛御银灰.
  // kitRef is an *official* file stem; original record holds real skill/module data and talent blackboards.
  records[logicalId]={...safeClone(chosen.rec),chessId:logicalId,baseChessId:logicalId.replace(/_b$/,'_a'),
   isGolden:true,kitRef:KIT_REF[name]};
  const tiers=Object.fromEntries(opts.map(x=>[x.version,x.tier]));
  if(new Set(opts.map(x=>x.tier)).size>1)conflicts.push({name,kind:'tier-divergence',tiers,selected:chosen.tier,policy});
  if(chosen.version!=='current')conflicts.push({name,kind:'historical-record-with-current-kit',selectedVersion:chosen.version,kitRef:KIT_REF[name],needsNativeParityTest:true});
  entries.push({name,id:logicalId,originalId:chosen.originalId,version:chosen.version,tier:chosen.tier,
   charId:chosen.rec.charId,skillId:needSkill,skillIndex:chosen.si,moduleId:needModule,moduleLevel:chosen.moduleLevel,
   nativeKitRef:KIT_REF[name],phase:chosen.rec.status.phase,operatorModuleStatus:'record_present_not_runtime_verified',
   equipmentStatus:'not_supplied',sourceCandidateCount:opts.length});
 }
 if(entries.length!==8)errors.push(`只有${entries.length}名精锐数据完成映射，要求8`);
 return {records,entries,errors,conflicts,policy,fullNativeValidated:false};
}
/** Readable audit of selected data; does not call native Battle. */
export function checkNativeLoadout(ds,entry) {
 const rec=ds.rawChess(entry.id);
 if(!rec)return {name:entry.name,ok:false,error:'源记录缺失'};
 const def=ds.getChess(entry.id,{skillIndex:entry.skillIndex,moduleId:entry.moduleId});
 const issues=[];
 if(!def?.golden)issues.push('不是精锐定义');
 if(def?.skill?.id!==entry.skillId)issues.push(`技能不匹配：实际${def?.skill?.id}`);
 if(def?.loadout?.moduleId!==entry.moduleId)issues.push(`模组装配不匹配：实际${def?.loadout?.moduleId}`);
 if(!def?.raw?.module)issues.push('找不到装配后的模组记录');
 if(def?.raw?.kitRef!==entry.nativeKitRef)issues.push('没有原版Kit引用');
 return {name:entry.name,ok:issues.length===0,issues,stats:def?.stats,selectedSkill:def?.skill?.id,
  selectedModule:def?.loadout?.moduleId,kitRef:def?.raw?.kitRef};
}
