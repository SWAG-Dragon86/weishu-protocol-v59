#!/usr/bin/env node
/** V4.0 narrow, reversible adaptation of upstream engine. No other features altered. */
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const args=process.argv.slice(2);
const arg=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null};
const repo=arg('--repo')?path.resolve(arg('--repo')):null;
const apply=args.includes('--apply');
const restore=args.includes('--restore');
if(!repo || (apply&&restore)) {
  console.error('Usage: node bin/patch-upstream.mjs --repo <Stronghold-Protocol> [--apply | --restore]');
  process.exit(2);
}
const files=[
  {
    rel:'server/sim/units.js',
    old:'s.flags.stun = !!(flags.stun || flags.freeze || flags.sleep || flags.levitate);',
    add:'s.flags.stun = !!(flags.stun || (flags.freeze && !(this.isBoss && flags.virtualFreeze)) || flags.sleep || flags.levitate); // YOSHU_V40_VIRTUAL_FREEZE',
    rationale:'Only Boss with the custom virtualFreeze flag avoids freeze-caused stun. Genuine stun/sleep/levitate remain.'
  },
  {
    rel:'server/sim/attack/effects.js',
    old:'const buffs = target.buffs.filter(b => typeof b.injury',
    add:"const buffs = target.buffs.filter(b => !(context?.dmg?.tags?.includes('custom:kjerag:eternal') && b.source?.side === 'ally') && (typeof b.injury",
    tailOld:'|| b.mods?.[takenKey] != null).sort(',
    tailNew:'|| b.mods?.[takenKey] != null)).sort(',
    rationale:'An Eternal pulse ignores operator-owned injury modifiers without mutating buff lists; Boss effects persist.'
  },
  {
    rel:'server/sim/attack/hit.js',
    old:'const estimate = estimateTargetDamage(final, type, ts);',
    add:`const estimate = dmg.tags?.includes('custom:kjerag:eternal')
    ? final * target.buffs.reduce((out, buff) => { // YOSHU_V40_ETERNAL_CAP
        if (buff.source?.side === 'ally') return out;
        const mod = (Number.isFinite(buff.mods?.dmgTakenMul) ? buff.mods.dmgTakenMul : 1)
          * (Number.isFinite(buff.mods?.trueTakenMul) ? buff.mods.trueTakenMul : 1);
        const stacks = Math.max(1, buff.stacks ?? 1);
        for (let n = 0; n < stacks; n++) out *= mod;
        return out;
      }, 1)
    : estimateTargetDamage(final, type, ts);`,
    rationale:'Leader single-hit cap uses the same true-damage estimate as the Eternal injury path, excluding allied fragile.'
  },
];
const loc=f=>path.join(repo,f.rel);
const backup=f=>loc(f)+'.yoshu-v40.backup';
let sha=null;
try{sha=execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}
catch{const marker=path.join(repo,'.yoshu-source-revision');if(fs.existsSync(marker))sha=fs.readFileSync(marker,'utf8').trim()}
const pinned='55f528e9fc4872388360ee85e13eca8594856204';
if(apply && sha!==pinned){console.error(`Refusing patch on different revision (actual=${sha}, required=${pinned})`);process.exit(3)}
const prepared=[];
for(const spec of files){
  const f=loc(spec),bk=backup(spec);
  if(!fs.existsSync(f)){console.error('Missing '+f);process.exit(3)}
  const src=fs.readFileSync(f,'utf8');
  if(restore){
    if(!fs.existsSync(bk)){console.error('Missing backup '+bk);process.exit(3)}
    if(!src.includes(spec.add)){console.error('Refusing to restore modified source '+spec.rel);process.exit(3)}
    prepared.push({spec,f,bk,next:fs.readFileSync(bk,'utf8'),status:'restore'});continue;
  }
  if(src.includes(spec.add)){
    prepared.push({spec,f,bk,next:src,status:'already-applied'});continue;
  }
  if(src.split(spec.old).length!==2){console.error('Upstream source changed, cannot locate unique anchor '+spec.rel);process.exit(3)}
  if(spec.tailOld && src.split(spec.tailOld).length!==2){console.error('Upstream injury filter changed '+spec.rel);process.exit(3)}
  let next=src.replace(spec.old,spec.add);
  if(spec.tailOld)next=next.replace(spec.tailOld,spec.tailNew);
  prepared.push({spec,f,bk,next,status:'ready',original:src});
}
if(apply){
  // All files were validated before changing any. Preserve exact original snapshots.
  for(const x of prepared){if(x.status==='already-applied')continue;
    if(fs.existsSync(x.bk)){console.error('Backup already exists: '+x.bk);process.exit(3)}
  }
  for(const x of prepared){if(x.status==='already-applied')continue;
    fs.writeFileSync(x.bk,x.original,'utf8');fs.writeFileSync(x.f,x.next,'utf8');
  }
}else if(restore){for(const x of prepared){fs.writeFileSync(x.f,x.next,'utf8');fs.rmSync(x.bk)}}
const action=restore?'restored':apply?'applied':'dry-run';
console.log(JSON.stringify({action,repository:repo,revision:sha,pinned,changes:prepared.map(x=>({file:x.spec.rel,status:x.status,reason:x.spec.rationale}))},null,2));
