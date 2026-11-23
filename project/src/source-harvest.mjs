/** Machine-source collection from the user's existing pinned repository.
 * Reports source candidates separately; never overrides V5 custom fields.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
const checksum=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
export function getSourceFiles(repo){
 const versions=path.join(repo,'data','versions');
 const out=[path.join(repo,'data','chess.json')];
 if(fs.existsSync(versions))for(const entry of fs.readdirSync(versions,{withFileTypes:true})){
  if(!entry.isDirectory())continue;
  const f=path.join(versions,entry.name,'chess.json');if(fs.existsSync(f))out.push(f);
 }
 return out.filter(f=>fs.existsSync(f));
}
export function extractCandidates(name,records,sourceVersion){
 return Object.entries(records).filter(([id,o])=>o?.name===name && /^chess_char_/.test(id))
  .map(([id,r])=>({version:sourceVersion,id,isGolden:!!r.isGolden,tier:r.tier,
   stats:r.stats??null,charId:r.charId??null,
   skillOptions:(r.skills||[]).map(s=>({id:s.skillId,name:s.name,cost:s.spCost,initial:s.initSp,duration:s.duration,
      spType:s.spType,skillType:s.skillType,blackboard:s.bb})),
   moduleOptions:(r.modules||[]).map(m=>({id:m.uniEquipId,name:m.name,level:m.level,attr:m.attr,
      traitOverride:m.traitOverride,talentChanges:m.talentChanges}))}));
}
export function harvest(repo,canonical,{strictCommit=true}={}){
 if(!fs.existsSync(repo))throw new Error('Repository path missing');
 const files=getSourceFiles(repo);if(!files.length)throw new Error('No game chess.json found');
 const expected=canonical.rules.knownCaveats.v44SourceRevision;
 let sha=null;try{sha=execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim()}catch{}
 if(strictCommit&&sha!==expected)throw new Error(`Pinned source mismatch: expected ${expected}, got ${sha??'UNKNOWN'}`);
 const tables=files.map(file=>({rel:path.relative(repo,file),sha256:checksum(file),data:JSON.parse(fs.readFileSync(file,'utf8'))}));
 const results=canonical.cards.cards.map(card=>{
  const sources=tables.flatMap(t=>extractCandidates(card.name,t.data,t.rel));
  const tiers=[...new Set(sources.map(x=>x.tier))];
  return {name:card.name,customTier:card.tier,sourceRecordCount:sources.length,sourceTierValues:tiers,
   crossVersionTierConflict:tiers.length>1,sourceCandidates:sources,
   selectionStatus:'CANDIDATE_ONLY_DO_NOT_OVERWRITE_CANONICAL'};
 });
 return {schema:'weishu.v5.upstream-original-harvest/1',repo,revision:sha,expected,sourceFiles:tables.map(({rel,sha256})=>({rel,sha256})),
  candidateCount:results.length,matched:results.filter(x=>x.sourceRecordCount>0).length,
  unresolved:results.filter(x=>!x.sourceRecordCount).map(x=>x.name),results};
}
