import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {walkOverlay,getPath,textHash2,buildRecordOverlay} from '../Stronghold-Protocol/shared/i18nData.js';
import {localizeClientFile,replacements} from './human-localization-client.mjs';
const langs=['en','ko','ja','zh-TW'];
const catalog=path.join(import.meta.dirname,'human-localization');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function recordLeaves(base,overlay){
 const leaves=new Map();
 if(!overlay)return leaves;
 if(typeof base==='string'){
  if(typeof overlay._s==='string'&&overlay._h===textHash2(base))leaves.set('',{path:[],zh:base,en:overlay._s});
  return leaves;
 }
 let i=0;
 walkOverlay(overlay,(p,en)=>{
  const zh=getPath(base,p);
  if(typeof zh==='string'&&overlay._h?.slice(i*2,i*2+2)===textHash2(zh))leaves.set(p.map(String).join('\0'),{path:p,zh,en});
  i++;
 });
 return leaves;
}
export function installHumanLocalization(engine){
 const touched=[];
 const write=(file,value)=>{const dest=path.join(engine,file);const previous=fs.readFileSync(dest,'utf8');fs.writeFileSync(dest,JSON.stringify(value)+(previous.endsWith('\n')?'\n':''));touched.push(file);};
 const ui=read(path.join(catalog,'ui.json'));
 for(const lang of langs){
  const delta=read(path.join(catalog,lang+'.json'));
  const file='data/i18n/'+lang+'.json',prior=read(path.join(engine,file));
  const fields=new Set([...Object.keys(prior.files),...Object.keys(delta.files)]);
  for(const f of fields){
   const rawFile=path.join(engine,'data',f+'.json');if(!fs.existsSync(rawFile))continue;
   const data=read(rawFile),old=prior.files[f]??{},extra=delta.files[f]??{},merged={};
   for(const id of new Set([...Object.keys(old),...Object.keys(extra)])){
    const rec=data[id];if(rec==null)continue;
    const leaves=recordLeaves(rec,old[id]);
    for(const [k,v]of recordLeaves(rec,extra[id]))leaves.set(k,v);
    if(leaves.size)merged[id]=buildRecordOverlay([...leaves.values()]);
   }
   prior.files[f]=merged;
  }
  prior.meta={...prior.meta,weishuLocalization:delta.meta.weishuLocalization};
  prior.names={...prior.names,...delta.names};
  write(file,prior);
  const uiFile='public/i18n/'+lang+'.json',messages=read(path.join(engine,uiFile));
  Object.assign(messages,ui[lang]);write(uiFile,messages);
 }
 for(const name of Object.keys(replacements)){
  const file='public/js/'+name,dest=path.join(engine,file);
  fs.writeFileSync(dest,localizeClientFile(name,fs.readFileSync(dest,'utf8')));
  touched.push(file);
 }
 return touched;
}
export function updateLocalizationManifest(engine,files){
 const file=path.join(engine,'rc1-build.json'),build=read(file);
 for(const name of files)build.sha256[name]=createHash('sha256').update(fs.readFileSync(path.join(engine,name))).digest('hex');
 fs.writeFileSync(file,JSON.stringify(build,null,2)+'\n');
}
