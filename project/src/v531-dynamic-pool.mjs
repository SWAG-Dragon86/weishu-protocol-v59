/** V5.3.1 research-only shared finite / unbounded fixed / player-sensitive dynamic card-pool.
 * Input records are V5.0 audit identities; 104 / 122 tier values are research candidates.
 * No mutation of SSOT, no asserted availability of unlisted/final cards, no production-shop integration.
 */
export const MODES = Object.freeze(['A_FINITE_REFERENCE', 'B_INFINITE_FIXED', 'C_SALE_FEEDBACK']);
// Native upstream GameData DEFAULTS; reference, not an approved custom config.
export const REFERENCE_POOL_COPIES = Object.freeze({1:12, 2:14, 3:18, 4:16, 5:8, 6:5});
// Research parameters; deliberately not in data/rules.json.
export const DYNAMIC_PRESET = Object.freeze({
  base: 1.0, soldBonus: 1.05, minWeight: 0.2,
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
/** Player-local sale feedback: ownership itself never changes the multiplier.
 * A legal sale arms one non-stacking boost, and the next legal purchase clears it.
 * Positive weights mean the card never becomes impossible to draw.
 */
export function saleMultiplier(player, name, config=DYNAMIC_PRESET) {
  if (!player || !(player.saleBoost instanceof Set)) throw new Error('missing player sale state');
  if (!Number.isFinite(config.base) || config.base <= 0 ||
      !Number.isFinite(config.soldBonus) || config.soldBonus < config.base ||
      !Number.isFinite(config.minWeight) || config.minWeight <= 0) {
    throw new Error('invalid sale feedback configuration');
  }
  return Math.max(config.minWeight, player.saleBoost.has(name) ? config.soldBonus : config.base);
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
    // Cached CDF for repeated rolls. Rebuilt only when eligible tier, sale feedback or finite stock changes.
    // This does not change the weighted distribution, but avoids scanning 122 cards for every shop slot.
    this._globalCdf=new Map();
    this._perPlayerCdf=new WeakMap();
    this._stockEpoch=0;
  }
  /** Initial copy-weighted tier weights; remains fixed in B/C. Dynamic is player-local. */
  weight(card,player){
    if(card.tier>player.shopLevel)return 0;
    const x=this.pool.get(card.name);
    if(!x)return 0;
    if(this.mode==='A_FINITE_REFERENCE')return Math.max(0,x.left);
    const basic=x.cap;
    return this.mode==='C_SALE_FEEDBACK'
      ? basic*saleMultiplier(player,card.name,this.dynamic)
      : basic;
  }
  probability(name,player){
    let total=0,hit=0;
    for(const c of this.catalog.values()){const w=this.weight(c,player);total+=w;if(c.name===name)hit=w;}
    return total>0?hit/total:0;
  }
  _distribution(player){
    const level=player.shopLevel;
    if(!Number.isInteger(level)||level<1||level>6)throw Error('invalid shop level');
    const feedback=this.mode==='C_SALE_FEEDBACK' && player.saleBoost.size>0;
    if(this.mode==='A_FINITE_REFERENCE'){
      const cached=this._globalCdf.get(level);
      if(cached&&cached.epoch===this._stockEpoch)return cached;
    }else if(!feedback){
      const cached=this._globalCdf.get(level);if(cached)return cached;
    }else{
      const key=[...player.saleBoost].sort().join('|');
      const cached=this._perPlayerCdf.get(player);
      if(cached?.level===level&&cached?.key===key)return cached;
    }
    let total=0;
    const cards=[];
    for(const card of this.catalog.values()){
      const w=this.weight(card,player);
      if(w<=0)continue;
      total+=w;
      cards.push({name:card.name,cumulative:total});
    }
    const distro={cards,total,epoch:this._stockEpoch,level};
    if(feedback){distro.key=[...player.saleBoost].sort().join('|');this._perPlayerCdf.set(player,distro);}
    else this._globalCdf.set(level,distro);
    return distro;
  }
  /** All offers remain independent; duplicates are legal and only purchases affect finite stock. */
  draw(player,u){
    if (!(u>=0&&u<1))throw new Error('draw uniform not in [0,1)');
    const {cards,total}=this._distribution(player);
    if(total<=0)return null;
    const needle=u*total;
    let lo=0,hi=cards.length-1;
    while(lo<hi){const mid=(lo+hi)>>>1;
      if(cards[mid].cumulative>needle)hi=mid;else lo=mid+1;
    }
    return cards[lo].name;
  }
  purchase(name,player=null){
    const row=this.pool.get(name);if(!row)throw new Error('invalid card: '+name);
    if(this.mode==='C_SALE_FEEDBACK') {
      if(!(player?.saleBoost instanceof Set))throw new Error('purchase needs player-local sale state');
      player.saleBoost.delete(name);
    }
    if(this.mode==='A_FINITE_REFERENCE'){
      // A shown but not reserved offer may legally be purchased after available stock reaches zero.
      if(row.left<=0)this.oversubscription++;
      row.left-=1;this._stockEpoch++;this._globalCdf.clear();
    }
  }
  /** Call only AFTER a real owned copy was sold and refunded. Never stack the same-name bonus. */
  sale(name,player=null){
    const row=this.pool.get(name);if(!row)throw new Error('invalid card: '+name);
    if(this.mode==='A_FINITE_REFERENCE'){row.left=Math.min(row.cap,row.left+1);this._stockEpoch++;this._globalCdf.clear();}
    if(this.mode==='C_SALE_FEEDBACK'){
      if(!(player?.saleBoost instanceof Set))throw new Error('sale needs player-local sale state');
      player.saleBoost.add(name);
    }
  }
  inspect(){
    return {mode:this.mode,oversubscription:this.oversubscription,
      outstandingNegative:[...this.pool.entries()].filter(([,v])=>v.left<0).map(([name,v])=>({name,left:v.left}))};
  }
}
