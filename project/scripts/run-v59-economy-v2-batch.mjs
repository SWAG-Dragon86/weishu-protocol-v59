import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..');
const out=path.join(root,'reports/v59-economy-v2/natural');
fs.mkdirSync(out,{recursive:true});
const task=[];
for(const seed of [20261127,20261124])for(const group of [0,1,2])for(const profile of ['v2','old','original'])task.push({seed,group,profile});
for(const profile of ['cap14','cap16','cap19','free3','free4'])for(const seed of [20261127,20261124])task.push({seed,group:0,profile});
const recorded=[];
let next=0;
async function worker(){
 while(next<task.length){const r=task[next++];const tag=`${r.profile}-${r.seed}-${r.group}`;const file=path.join(out,tag+'.json');if(fs.existsSync(file)) {const old=JSON.parse(fs.readFileSync(file));if(!old.failure&&old.bossPoolEvents){recorded.push({...r,exit:0,reused:true});continue;}if(!old.failure&&!old.bossPoolEvents)fs.copyFileSync(file,path.join(out,tag+'-initial.json'));}
 const log=fs.openSync(path.join(out,tag+'.log'),'w');
 const exit=await new Promise(resolve=>{const child=spawn(process.execPath,[path.join(root,'scripts/research-v59-economy-v2-natural.mjs'),r.profile,String(r.seed),String(r.group),'50'],{cwd:root,stdio:['ignore',log,log],windowsHide:true});child.on('error',()=>resolve(-1));child.on('exit',code=>resolve(code));});fs.closeSync(log);recorded.push({...r,exit});console.log(tag+' '+exit);fs.writeFileSync(path.join(out,'batch-status.json'),JSON.stringify({tasks:task.length,recorded},null,2));
 }
}
await Promise.all([worker(),worker(),worker()]);

