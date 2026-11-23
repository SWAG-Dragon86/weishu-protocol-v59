/** V5.3 research-only shared finite / unbounded fixed / player-sensitive dynamic card-pool.
 * Input records are V5.0 audit identities; 104 / 122 tier values are research candidates.
 * No mutation of SSOT, no asserted availability of unlisted/final cards, no production-shop integration.
 */
export const MODES = Object.freeze(['A_FINITE_REFERENCE', 'B_INFINITE_FIXED', 'C_INFINITE_DYNAMIC']);
// Native upstream GameData DEFAULTS; reference, not an approved custom config.
export const REFERENCE_POOL_COPIES = Object.freeze({1:12, 2:14, 3:18, 4:16, 5:8, 6:5});
// Research parameters; deliberately not in data/rules.json.
export const DYNAMIC_PRESET = Object.freeze({
  normal0: 1.0, normal1: 1.05, normal2: 1.35,
  eliteAlready: 0.72, minWeight: 0.2,
});

function requireCard(c) {
  if (!c || typeof c.name !== 'string' || !Number.isInteger(c.tier?.value)
      || c.tier.value < 1 || c.tier.value > 6 || c.status === '废弃') {
    throw new Error('invalid V5.0 audit-card record (refuse invisible/unknown tier)');
  }
}
export function makeCatalog(cards) {
  if (!Array.isArray(cards) || !cards.length) throw new Error('empty card audit');
  const byName = new Map();
  for (const c of cards) { requireCard(c); if (byName.has(c.name)) throw new Error('duplicate card '+c.name);
    byName.set(c.name, Object.freeze({id:c.id, name:c.name, tier:c.tier.value, tierStatus:c.tier.status,
      major:[...(c.membership?.major??[])], specialEconomy:c.specialEconomy??null}));
  }
  return byName;
}
export function dynamicMultiplier(normalCount, hasElite, config=DYNAMIC_PRESET) {
  if (!Number.isInteger(normalCount) || normalCount<0) throw new Error('invalid normal count');
  if (typeof hasElite!=='boolean') throw new Error('invalid elite state');
  const w=hasElite ? config.eliteAlready : normalCount>=2 ? config.normal2 : normalCount===1 ? config.normal1 : config.normal0;
  return Math.max(config.minWeight, Number(w));
}
export class ResearchPool {
  /** @param {Map<string, object>} catalog * @param {string} mode */
  constructor(catalog,mode,{coopMultiplier=2, dynamic=DYNAMIC_PRESET}={}){
    if (!MODES.includes(mode)) throw new Error('unsupported pool mode: '+mode);
    if (!Number.isInteger(coopMultiplier)||coopMultiplier<1)throw new Error('invalid cooperative multiplier');
    this.catalog=catalog;this.mode=mode;this.dynamic=dynamic;this.pool=new Map();
    for (const c of catalog.values()) {
      const cap=REFERENCE_POOL_COPIES[c.tier]*coopMultiplier;
      this.pool.set(c.name,{cap,left:cap});
    }
    this.oversubscription=0;
  }
  /** Initial copy-weighted tier weights; remains fixed in B/C. Dynamic is player-local. */
  weight(card,player){
    if(card.tier>player.shopLevel)return 0;
    const x=this.pool.get(card.name);
    if(!x)return 0;
    if(this.mode==='A_FINITE_REFERENCE')return Math.max(0,x.left);
    const basic=x.cap;
    return this.mode==='C_INFINITE_DYNAMIC'
      ? basic*dynamicMultiplier(player.normals.get(card.name)||0,player.elites.has(card.name),this.dynamic)
      : basic;
  }
  probability(name,player){
    let total=0,hit=0;
    for(const c of this.catalog.values()){const w=this.weight(c,player);total+=w;if(c.name===name)hit=w;}
    return total>0?hit/total:0;
  }
  /** Every offer is sampled independently (duplicates in a shop are allowed).
   * Only buying a card decrements A stock. Offers do not reserve stock.
   * `u` is a provided uniform variate, preserving paired-seed comparisons across modes.
   */
  draw(player,u){
    if (!(u>=0&&u<1))throw new Error('draw uniform not in [0,1)');
    let total=0;
    for(const c of this.catalog.values())total+=this.weight(c,player);
    if(total<=0)return null;
    let needle=u*total;let last=null;
    for(const c of this.catalog.values()){
      const w=this.weight(c,player);if(w<=0)continue;
      last=c.name;needle-=w;if(needle<0)return c.name;
    }
    return last;
  }
  purchase(name){
    const row=this.pool.get(name);if(!row)throw new Error('invalid card: '+name);
    if(this.mode==='A_FINITE_REFERENCE'){
      // A shown but not reserved offer may legally be purchased after available stock reaches zero.
      if(row.left<=0)this.oversubscription++;
      row.left-=1;
    }
  }
  inspect(){
    return {mode:this.mode,oversubscription:this.oversubscription,
      outstandingNegative:[...this.pool.entries()].filter(([,v])=>v.left<0).map(([name,v])=>({name,left:v.left}))};
  }
}
