/** Provenance-guarded V5.0 single source of truth. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const F=['cards.json','covenants.json','minor-covenants.json','routes.json','mechanisms.json','rules.json','rejections.json','conflicts.json','source-provenance.json'];
export const STATUS=['已定稿','待讨论','候选','废弃'];
export const DATA_FILES=Object.freeze([...F]);
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
export function getRoot(){return ROOT;}
export function loadSSOT(root=ROOT){
 const ds={};for(const name of F)ds[name.replace('.json','')]=JSON.parse(fs.readFileSync(path.join(root,'data',name),'utf8'));
 return ds;
}
export function auditSSOT(root=ROOT,{checkLock=true}={}){
 const errors=[],ds=loadSSOT(root),c=ds.cards.cards,maj=ds.covenants.major,mi=ds['minor-covenants'].minor,rt=ds.routes.routes;
 const unique=(a)=>new Set(a).size===a.length;
 if(c.length!==122)errors.push('122审计卡不足或有额外未经批准卡');
 if(!unique(c.map(x=>x.name)))errors.push('存在同名重复卡');
 if(maj.length!==11)errors.push('大盟约个数不等于11');
 if(mi.length!==16)errors.push('小盟约个数不等于16');
 if(rt.length!==22)errors.push('路线个数不等于22');
 if(!unique(rt.map(x=>x.name)))errors.push('路线名称重复');
 if(!STATUS.every(st=> typeof st==='string'))errors.push('状态字典无效');
 const names=new Set(c.map(x=>x.name));
 for(const x of c){
   if(!STATUS.includes(x.status))errors.push(x.name+'状态非法');
   if(!STATUS.includes(x.tier.status))errors.push(x.name+'阶级状态非法');
   if(x.status==='已定稿' && !x.membership.evidence)errors.push(x.name+'没有用户批准依据');
   if(x.customElite.status==='已定稿' && x.customElite.stats===null)errors.push(x.name+'精锐数据伪定稿');
   if(x.customNormal.status==='已定稿' && x.customNormal.stats===null)errors.push(x.name+'普通面板伪定稿');
 }
 for(const cov of maj){
  if(cov.members.length!==(cov.name==='炎'?12:11))errors.push(cov.name+'人数不对');
  if(!unique(cov.members))errors.push(cov.name+'成员重复');
  for(const person of cov.members)if(!names.has(person))errors.push(cov.name+'成员不在审计卡中: '+person);
 }
 const rejected=new Set(ds.rejections.history.filter(x=>x.status==='废弃').map(x=>x.name));
 for(const person of c)if(rejected.has(person.name))errors.push(person.name+'废弃卡被重新加入');
 const count={};for(const r of rt)count[r.covenant]=(count[r.covenant]||0)+1;
 for(const cov of maj)if(count[cov.name]!==2)errors.push(cov.name+'路线数量不是2');
 const rules=ds.rules;
 if(rules.scope.testLayer!==300||rules.scope.bossTestSeconds!==60||rules.scope.playerCount!==4||rules.scope.minSingleTeamShare!==0.25)errors.push('正式测试口径被修改');
 if(rules.kjerag.break.kAt200!==null||rules.kjerag.eternal.dpsAt200!==null)errors.push('未批准数值混入正式规则');
 if(checkLock){
   const lockfile=path.join(root,'data','canonical.lock.json');
   if(!fs.existsSync(lockfile))errors.push('缺少SSOT锁文件');else{
     const lock=JSON.parse(fs.readFileSync(lockfile,'utf8'));
     for(const name of F)if(lock.hashes?.[name]!==sha(path.join(root,'data',name)))errors.push('数据被未授权更改: '+name);
   }
 }
 return {ok:errors.length===0,errors,counts:{cards:c.length,major:maj.length,minor:mi.length,routes:rt.length,
    memberships:maj.reduce((n,v)=>n+v.members.length,0),sourceMechanisms:ds.mechanisms.mechanisms.length,
    tierConfirmed:c.filter(x=>x.tier.status==='已定稿').length,
    panelVerified:c.filter(x=>x.originalPanel.isVerifiedFromOriginal).length,
    eliteApproved:c.filter(x=>x.customElite.status==='已定稿').length}};
}
export function sealSSOT(root=ROOT,{decisionId,author='USER'}={}){
 if(typeof decisionId!=='string'||!/^DEC-\d{8}-[A-Z0-9_-]{3,40}$/.test(decisionId))throw new Error('缺少合法审批编号 DEC-YYYYMMDD-...');
 const f=path.join(root,'data','canonical.lock.json');
 const hashes=Object.fromEntries(F.map(name=>[name,sha(path.join(root,'data',name))]));
 const history=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')).history||[]:[];
 history.push({decisionId,author,files:F});
 const lock={schema:'weishu.v5.lock/1',dataVersion:'V5.0',hashes,history};
 fs.writeFileSync(f,JSON.stringify(lock,null,2)+'\n');
 return lock;
}
