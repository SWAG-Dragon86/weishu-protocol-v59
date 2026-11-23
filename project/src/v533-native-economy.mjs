/** V5.3.3 EXPERIMENTAL NATIVE MATCH ADAPTER. Does not write to the pinned upstream files.
 * Installs only on ONE live Match instance; controlled tests only until in-game event parity is established.
 * The ordinary Match and all original rules remain available and unmodified when not installed.
 */
export const EXPERIMENTAL_POLICY = Object.freeze({freeFromRound:15,freePerRound:5,soldWeight:1.05});

const ok = r => !!r && r.ok === true && !r.error;
const cleanInt = n => Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;

/** Native SharedPool values are original stock CAPS. Infinite-roll weights use caps as constant base weights,
 * not the leftover number of copies. DIY private stock remains finite and uses its original `extra` list. */
export function weightsFor(pool, opts = {}, owner = null, bonus = 1.05) {
  const options = opts ?? {};
  const list = [];
  const scan = (entries, extra = false) => {
    if (!entries) return;
    for (const [id,e] of entries) {
      if (!e || typeof id !== 'string') continue;
      if (options.tier != null ? e.tier !== options.tier :
        (e.tier > (options.maxTier ?? 6) && !(extra && e.tierExempt === true))) continue;
      if (options.filter && !options.filter(id,e)) continue;
      const base = extra ? Math.max(0, Number(e.left)||0) : Math.max(0, Number(e.cap)||0);
      if (base <= 0) continue;
      const w = options.ignoreCounts ? 1 : base;
      const boost = !extra && owner?._v533SoldBoosts?.has(id) ? bonus : 1;
      list.push({id,weight:w*boost,kind:extra?'diy':'shared'});
    }
  };
  scan(pool.entries);
  scan(options.extra, true);
  return list;
}
export function weightedProbability(pool,id,options={},owner=null,bonus=1.05) {
  const list=weightsFor(pool,options,owner,bonus);
  const total=list.reduce((s,x)=>s+x.weight,0);
  return total>0?list.filter(x=>x.id===id).reduce((s,x)=>s+x.weight,0)/total:0;
}
export function pickWeighted(pool,rng,opts={},owner=null,bonus=1.05) {
  const list=weightsFor(pool,opts,owner,bonus);
  let sum=0;for (const x of list) sum+=x.weight;
  if (!(sum>0))return null;
  let q=rng()*sum;
  for(const x of list){q-=x.weight;if(q<0)return x.id;}
  return list.at(-1).id;
}

/** IMPORTANT: model is installed after new Match(), before the first playable shop draw.
 * The pinned native engine may rebuild its SharedPool while a regulation bond group is selected;
 * install again on the new pool in that case, or install after the choice is settled.
 */
export function installNativeDynamicEconomy(m,policy=EXPERIMENTAL_POLICY) {
  if(!m?.pool?.entries || !Array.isArray(m.order) || typeof m.pool.roll!=='function')
    throw new Error('A constructed pinned upstream Match is required');
  if(m._v533NativeEconomy)throw new Error('V5.3.3 adapter is already installed');
  if(!(policy.freeFromRound>=1 && Number.isInteger(policy.freePerRound) && policy.freePerRound>=0 && policy.soldWeight>1))
    throw new Error('Invalid V5.3.3 experimental policy');
  const pool=m.pool,patches=[],soldTrace=[];
  function override(object,key,fn){const before=Object.getOwnPropertyDescriptor(object,key);
    const value=object[key];Object.defineProperty(object,key,{value:fn,configurable:true,writable:true});
    patches.push(()=>{if(before)Object.defineProperty(object,key,before);else delete object[key]});return value;}
  const originalRoll=pool.roll.bind(pool);
  const originalTake=pool.take.bind(pool);
  const originalGive=pool.give.bind(pool);
  override(pool,'roll',(rng,opts={})=>pickWeighted(pool,rng,opts,pool._v533Owner,policy.soldWeight));
  // Critical fix: use native signed stock ledger with overdraw enabled. No hard purchase cap,
  // while all stock invariants remain intact: left + sum(held copies) === cap.
  override(pool,'take',(id,n=1,opts={})=>originalTake(id,n,{...opts,overdraw:true}));
  // Native give() repays negative balances on sale/elimination. Do not replace accounting.
  // Native left() is intentionally retained (clamped to zero). The custom roll bypasses the gate.

  // The native item shop derives tier chances from copies remaining in the CHESS pool.
  // In an infinite pool that weight is the constant cap, not the temporarily held number.
  override(pool,'tierShares',maxTier=>{const out={}, all=weightsFor(pool,{maxTier});
    const total=all.reduce((s,x)=>s+x.weight,0);
    for(const x of all){const tier=pool.entries.get(x.id).tier;out[tier]=(out[tier]??0)+x.weight/Math.max(total,1);}
    return out;});
  let installed=0;
  for(const ps of m.order){
    ps._v533SoldBoosts=new Set();ps._v533FreeQuotaRemaining=0;
    const oldRollShop=override(ps,'rollShop',function(...a){
      const before=pool._v533Owner;pool._v533Owner=this;
      try{return oldRollShop.apply(this,a)}finally{pool._v533Owner=before}});
    const oldStartRound=override(ps,'startRound',function(r,...a){
      // Unspent experimental free clicks expire; native free refresh effects are preserved
      // as far as the engine can account for them separately.
      const carry=Math.min(cleanInt(this.shop.freeRefreshes),cleanInt(this._v533FreeQuotaRemaining));
      this.shop.freeRefreshes=Math.max(0,cleanInt(this.shop.freeRefreshes)-carry);
      this._v533FreeQuotaRemaining=0;
      const result=oldStartRound.call(this,r,...a);
      if(r>=policy.freeFromRound){this.shop.freeRefreshes+=policy.freePerRound;this._v533FreeQuotaRemaining=policy.freePerRound;}
      return result;
    });
    const oldRefresh=override(ps,'refresh',function(...a){
      const count=this.shop.freeRefreshes;const r=oldRefresh.apply(this,a);
      if(ok(r)&&count>0&&this._v533FreeQuotaRemaining>0)this._v533FreeQuotaRemaining--;
      return r;
    });
    const oldSell=override(ps,'sell',function(uid,...a){
      const loc=this.find(uid);const card=loc?.piece?.kind==='chess'?this.gd.baseIdOf(loc.piece.id):null;
      const r=oldSell.call(this,uid,...a);
      if(ok(r)&&card){this._v533SoldBoosts.add(card);soldTrace.push({type:'sale',playerId:this.playerId,card,round:this.m.round});}
      return r;
    });
    const oldBuy=override(ps,'buy',function(slot,...a){
      const o=this.shop.slots[slot];const card=o?.kind==='chess'?this.gd.baseIdOf(o.id):null;
      const r=oldBuy.call(this,slot,...a);
      if(ok(r)&&card){this._v533SoldBoosts.delete(card);soldTrace.push({type:'buy',playerId:this.playerId,card,round:this.m.round});}
      return r;
    });
    installed++;
  }
  const api={policy:Object.freeze({...policy}),soldTrace,installed,
    probability:(ps,id,options={})=>weightedProbability(pool,id,options,ps,policy.soldWeight),
    uninstall(){for(let i=patches.length-1;i>=0;i--)patches[i]();delete pool._v533Owner;
      for(const ps of m.order){delete ps._v533SoldBoosts;delete ps._v533FreeQuotaRemaining;}
      delete m._v533NativeEconomy;},
    get hasOriginalRoll(){return typeof originalRoll==='function'&&typeof originalTake==='function'&&typeof originalGive==='function';}};
  m._v533NativeEconomy=api;return api;
}
