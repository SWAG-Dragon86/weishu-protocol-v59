/**
 * WeiShu V5.4 P0 native Match extension (pinned Stronghold-Protocol 55f528e... only).
 * Loaded inside the native engine. Feature gate: SP_WEISHU_V54=1 or opts.rules.weishuV54===true.
 * No global prototypes or official data are mutated. All changes belong to one Match instance.
 * Original R14 Final Assault and conditional R15 Hidden Core stay reachable. Once their winning
 * settlement is finished, ordinary endless rounds begin, with R13's native ordinary wave reused.
 * This wave reuse is provisional gameplay content, not a tested endless difficulty curve.
 */
export const V54_POLICY = Object.freeze({ endlessFromRound: 15, freeFromRound: 15, freePerRound: 5, soldWeight: 1.05, waveReferenceRound: 13 });
const nint = n => Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
const successful = x => x && x.ok === true && !x.error;

export function v54Weights(pool,opts={},owner=null,bonus=1.05) {
  const result = [];
  const see = (entries, diy=false) => {
    if (!entries) return;
    for (const [id,e] of entries) {
      if (!e || typeof id!=='string') continue;
      if (opts.tier!=null ? e.tier!==opts.tier : e.tier > (opts.maxTier??6) && !(diy && e.tierExempt===true)) continue;
      if (opts.filter && !opts.filter(id,e)) continue;
      const base=diy?(opts.ignoreCounts?1:Math.max(0,Number(e.left)||0)):Math.max(0,Number(e.cap)||0);
      if (!base) continue;
      const weight=(opts.ignoreCounts?1:base)*(!diy && owner?._v54SoldBoosts?.has(id)?bonus:1);
      result.push({id,weight:weight*(opts.weightScale?.(id) ?? 1),tier:e.tier,diy});
    }
  };
  see(pool.entries);
  see(opts.extra,true);  // DIY operator stocks retain all existing native restrictions.
  return result;
}
export function v54Probability(pool,id,opts={},owner=null,bonus=1.05) {
  const rows=v54Weights(pool,opts,owner,bonus),total=rows.reduce((s,x)=>s+x.weight,0);
  return total ? rows.filter(x=>x.id===id).reduce((s,x)=>s+x.weight,0)/total : 0;
}
export function v54Roll(pool,rng,opts={},owner=null,bonus=1.05) {
  const rows=v54Weights(pool,opts,owner,bonus);
  let sum=rows.reduce((s,x)=>s+x.weight,0);
  if(!(sum>0)) return null;
  let v=rng()*sum;
  for(const row of rows) if((v-=row.weight)<0)return row.id;
  return rows.at(-1).id;
}

export function installWeishuV54(m,policy=V54_POLICY) {
  if (!m?.gd || !m?.pool?.entries || !Array.isArray(m.order)) throw Error('V54 requires a constructed native Match');
  if (m._v54) return m._v54; // idempotent only for one instance
  if (policy.freeFromRound!==15 || !Number.isInteger(policy.freePerRound) || policy.freePerRound<0 ||
      !Number.isFinite(policy.soldWeight) || policy.soldWeight<1 || policy.soldWeight>1.5) throw Error('Invalid V54 policy');
  const patches=[],trace=[],sales=[],fights=[],errors=[];
  const beforeProp=(object,key)=>Object.getOwnPropertyDescriptor(object,key);
  const patch=(object,key,value)=>{
    const before=beforeProp(object,key),old=object[key];
    Object.defineProperty(object,key,{configurable:true,writable:true,value});
    patches.push(()=>{if(before)Object.defineProperty(object,key,before);else delete object[key];});
    return old;
  };
  const stats={nativeServerConstructed:0,fakeServerConstructed:0,otherServerConstructed:0,
    nativeResultCalls:0,fakeResultCalls:0,clientReportsAccepted:0,clientReportsRejected:0,errors:0};
  let owner=null, patchedPool=null, active=true, hiddenSuppressed=false, endlessStarted=false;
  const withOwner=(ps,work)=>{const prev=owner;owner=ps;try{return work();}finally{owner=prev;}};
  const attachPool=(pool)=>{
    if(pool===patchedPool)return;
    if(!pool?.entries||typeof pool.roll!=='function'||typeof pool.take!=='function')throw Error('Invalid rebuilt pool');
    patchedPool=pool;
    const origTake=pool.take.bind(pool);
    patch(pool,'take',(id,n=1,options={})=>origTake(id,n,{...options,overdraw:true}));
    // Signed left and the original give() remain intact; left + held === cap.
    patch(pool,'roll',(rng,opts={})=>v54Roll(pool,rng,opts,owner,policy.soldWeight));
    patch(pool,'tierShares',(maxTier)=>{
      const t={},rows=v54Weights(pool,{maxTier}),sum=rows.reduce((s,x)=>s+x.weight,0);
      for(const x of rows)t[x.tier]=(t[x.tier]??0)+x.weight;
      for(const k of Object.keys(t))t[k]/=sum;
      return t;
    });
    trace.push({t:'pool-attached',round:m.round??0,cards:pool.entries.size});
  };
  // Pool is rebuilt by Solo bond choice and setup votes: intercept assignment to cover *every* rebuild,
  // including paths other than pickBondGroup(). Uninstall restores the original own data property.
  const poolDescriptor=beforeProp(m,'pool');let currentPool=m.pool;
  Object.defineProperty(m,'pool',{configurable:true,enumerable:true,get(){return currentPool;},set(v){currentPool=v;if(active)attachPool(v);}});
  patches.push(()=>{if(poolDescriptor)Object.defineProperty(m,'pool',{...poolDescriptor,value:currentPool});else{delete m.pool;m.pool=currentPool;}});
  attachPool(currentPool);

  for(const ps of m.order){
    ps._v54SoldBoosts=new Set();
    ps._v54FreeBase=0;
    ps._v54FreeLedger=[];
    const roll=patch(ps,'rollShop',function(...a){return withOwner(this,()=>roll.apply(this,a));});
    // Reward offer and meta-effect rolls must also use the requesting player's sale feedback.
    if(typeof ps.pushRewardOffer==='function'){
      const reward=patch(ps,'pushRewardOffer',function(...a){return withOwner(this,()=>reward.apply(this,a));});
    }
    const start=patch(ps,'startRound',function(r,...a){
      // Remove only the unused base quota, never an additional free refresh from a trait/item.
      const remain=Math.min(nint(this.shop.freeRefreshes),nint(this._v54FreeBase));
      this.shop.freeRefreshes-=remain;
      this._v54FreeBase=0;
      const outcome=start.call(this,r,...a);
      if(r>=policy.freeFromRound){
        this.shop.freeRefreshes+=policy.freePerRound;
        this._v54FreeBase=policy.freePerRound;
      }
      this._v54FreeLedger.push({event:'grant',round:r,baseGranted:r>=policy.freeFromRound?policy.freePerRound:0,
        expired:remain,externalFree:this.shop.freeRefreshes-this._v54FreeBase});
      return outcome;
    });
    const refresh=patch(ps,'refresh',function(...a){
      const before=nint(this.shop.freeRefreshes),cash=this.funds,base=nint(this._v54FreeBase);
      const outcome=refresh.apply(this,a);
      if(successful(outcome)){
        let source='paid';
        if(before>0){source=base>0?'base':'external';if(base>0)this._v54FreeBase=Math.max(0,base-1);}
        this._v54FreeLedger.push({event:'refresh',round:this.m.round,source,fundsSpent:cash-this.funds,
          totalFree:this.shop.freeRefreshes,baseFree:this._v54FreeBase});
      }
      return outcome;
    });
    const sell=patch(ps,'sell',function(uid,...a){
      const loc=this.find(uid),card=loc?.piece?.kind==='chess'?this.gd.baseIdOf(loc.piece.id):null;
      const outcome=sell.call(this,uid,...a);
      if(successful(outcome)&&card){this._v54SoldBoosts.add(card);sales.push({action:'sell',who:this.playerId,card,round:this.m.round});}
      return outcome;
    });
    const buy=patch(ps,'buy',function(idx,...a){
      const slot=this.shop.slots[idx],card=slot?.kind==='chess'?this.gd.baseIdOf(slot.id):null;
      const outcome=buy.call(this,idx,...a);
      if(successful(outcome)&&card){
        const wasBoosted=this._v54SoldBoosts.has(card);
        this._v54SoldBoosts.delete(card);
        sales.push({action:wasBoosted?'rebuy':'purchase',who:this.playerId,card,round:this.m.round});
      }
      return outcome;
    });
  }
  // Effects dispatched in the player's context can roll cards outside the main shop.
  if(typeof m.dispatch==='function'){
    const dispatch=patch(m,'dispatch',function(ps,...args){return withOwner(ps,()=>dispatch.call(this,ps,...args));});
  }
  const origRoundCfg=m.gd.roundCfg.bind(m.gd);
  const origEnemyScale=m.gd.baseEnemyScale.bind(m.gd);
  const hiddenRound=m.gd.hiddenRound;
  const firstBoss=m.gd.bossRound;
  const interval=m.gd.raw.config.weishuHumanPlaytest?.endlessBossInterval;
  let nextBoss=firstBoss;
  const rotation=Object.keys(origRoundCfg(firstBoss)?.bossTemplates??{}).filter(id=>m.gd.boss(id));
  const sourceRound=r=>r===nextBoss && interval ? firstBoss :
    interval ? policy.waveReferenceRound - ((r - policy.endlessFromRound) % (interval - 1)) : policy.waveReferenceRound;
  if(interval){
    const original=beforeProp(m.gd,'bossRound');
    Object.defineProperty(m.gd,'bossRound',{configurable:true,get(){return nextBoss;}});
    patches.push(()=>{if(original)Object.defineProperty(m.gd,'bossRound',original);else delete m.gd.bossRound;});
  }
  // Native hidden boss round 15 must remain available when the original unlock conditions are met.
  const originallyHiddenGetter=beforeProp(m.gd,'hiddenRound');
  Object.defineProperty(m.gd,'hiddenRound',{configurable:true,get(){return hiddenSuppressed?null:hiddenRound;}});
  patches.push(()=>{if(originallyHiddenGetter)Object.defineProperty(m.gd,'hiddenRound',originallyHiddenGetter);else delete m.gd.hiddenRound;});
  patch(m.gd,'roundCfg',function(r){
    if(r>=15 && (hiddenSuppressed || r!==hiddenRound))return origRoundCfg(sourceRound(r));
    return origRoundCfg(r);
  });
  // Additional endless tiers begin after R20, R40, R60, ...; preserve the existing cycle scaling.
  const milestone = m.gd.raw.config.weishuHumanPlaytest?.endlessMilestones;
  const stageAt = r => interval && milestone && r > milestone.rounds ? Math.floor((r-1)/milestone.rounds) : 0;
  patch(m.gd,'baseEnemyScale',function(r){
    const growth=this.mode.weishuEndlessGrowth;
    const start=policy.endlessFromRound;
    let base=origEnemyScale(r>=15 && (hiddenSuppressed||r!==hiddenRound) ? policy.waveReferenceRound : r);
    if (growth && interval && r>=start) {
      base=origEnemyScale(start);
      const cycles=Math.floor((r-start)/interval);
      base={...base,hpMul:base.hpMul*(1+cycles*growth.hpPerCycle),atkMul:base.atkMul*(1+cycles*growth.atkPerCycle)};
    }
    const stage=stageAt(r);
    return stage ? {...base,hpMul:base.hpMul*(1+stage*milestone.hpPerStage),atkMul:base.atkMul*(1+stage*milestone.atkPerStage)} : base;
  });
  // Share the same growth across every field of the next endless boss; R14/R15 remain unchanged.
  if (milestone && typeof m.gd.bossPoolShare === 'function') {
    const nativeShare=patch(m.gd,'bossPoolShare',function(...args){
      return nativeShare.apply(this,args)*(1+stageAt(m.round)*milestone.hpPerStage);
    });
  }
  // The pinned wave setup precomputes only 15 picks. Beyond that, roundPick() returns null
  // and placeholder enemies disappear. Carry a known legal R13 pick into EVERY endless round;
  // never overwrite the original eligible R15 Hidden Core pick.
  if(typeof m.startRound==='function'){
    const nativeStartRound=patch(m,'startRound',function(r,...a){
      if(r>=15 && (hiddenSuppressed || r!==hiddenRound)){
        if(interval && r===nextBoss && rotation.length){
          const index=rotation.indexOf(this.bossId);
          this.bossId=rotation[(index+1)%rotation.length];
        }
        const picks=this.factions?.schedule?.picks;
        if(Array.isArray(picks)){
          const fallback=picks[sourceRound(r)] ?? picks[policy.waveReferenceRound] ?? picks.slice(1,14).findLast(Boolean) ?? null;
          if(!fallback)throw Error('V54: no valid normal-wave faction pick to extend the endless schedule');
          picks[r]={...fallback,round:r};
        }
      }
      return nativeStartRound.call(this,r,...a);
    });
  }
  // Give clients an explicit endless marker without altering their official source fields.
  if(typeof m.publicView==='function'){
    const view=patch(m,'publicView',function(...a){
      const base=view.apply(this,a);
      return {...base,weishuEndless:true,weishuEndlessFrom:15,weishuEndlessActive:endlessStarted,...(interval ? {weishuNextBossRound:nextBoss} : {})};
    });
  }
  function awardEndlessEntry() {
    const id=m.gd.raw.config.weishuHumanPlaytest?.endlessEntryItem;
    if(!id)return;
    const item=m.gd.item(id);
    if(!item)throw Error('Endless entry equipment missing: '+id);
    for(const ps of m.alivePlayers()){
      // This round-transition reward is guaranteed. The native pool records any shortfall.
      const piece=ps.acquireItem(id,{source:'endless-entry',displayed:true});
      if(piece)m.toast(ps,'info','进入无尽模式，获得{name}',{name:item.name});
    }
  }
  const finish=patch(m,'finish',function(args){
    const won=args?.victory===true;
    if(won && args?.reason!=='endless-retired' && interval && endlessStarted && this.round===nextBoss && this.phase==='FINAL_ASSAULT'){
      const round=this.round;
      nextBoss=round+interval;
      this.bossPool=null;
      this._finalEnding=null;
      this.startRound(round+1);
      return;
    }
    if(won && this.round===14 && this.phase==='FINAL_ASSAULT' && !endlessStarted){
      hiddenSuppressed=true;endlessStarted=true;
      if(interval)nextBoss=firstBoss+interval;
      trace.push({t:'boss14-cleared-enter-endless',from:14,to:15,at:this.sched.now()});
      this.bossPool=null;
      this._finalEnding=null;
      this.startRound(15,awardEndlessEntry);
      return;
    }
    if(args?.victory===true && this.round===hiddenRound && this.phase==='HIDDEN_CORE' && !endlessStarted){
      hiddenSuppressed=true;endlessStarted=true;
      if(interval)nextBoss=hiddenRound+interval;
      trace.push({t:'hidden-core-finished-enter-endless',from:hiddenRound,to:hiddenRound+1,
        hiddenCleared:args?.hiddenCleared===true,at:this.sched.now()});
      this.bossPool=null;this._finalEnding=null;
      this.startRound(hiddenRound+1,awardEndlessEntry);
      return;
    }
    trace.push({t:'match-finished',round:this.round,reason:args?.reason,victory:args?.victory});
    this.log?.info?.('[V5.4-P0] '+JSON.stringify({phase:this.phase,round:this.round,stats,trace:trace.slice(-12)}));
    return finish.call(this,args);
  });

  // Real server-side Battle construction is logged; client-side combat cannot be asserted from server constructs.
  const originalClass=m.BattleClass;
  if(typeof originalClass==='function'){
    const kind=/^FakeBattle$/.test(originalClass.name)?'FAKE':/^Battle$/.test(originalClass.name)?'NATIVE_SERVER':'OTHER';
    m.BattleClass=new Proxy(originalClass,{
      construct(target,args,newTarget){
        const rec={kind,phase:m.phase,round:m.round,fieldId:args?.[0]?.fieldId??null,
          battleType:args?.[0]?.kind??null,startedAt:m.sched.now(),resultCalls:0};
        const b=Reflect.construct(target,args,newTarget);
        fights.push(rec);
        if(kind==='FAKE')stats.fakeServerConstructed++;
        else if(kind==='NATIVE_SERVER')stats.nativeServerConstructed++;
        else stats.otherServerConstructed++;
        if(typeof b.result==='function'){
          const old=b.result.bind(b);
          b.result=function(...a){const res=old(...a);rec.resultCalls++;rec.reason=res?.reason??null;
            rec.gameTime=res?.time??null;
            if(kind==='FAKE')stats.fakeResultCalls++;else if(kind==='NATIVE_SERVER')stats.nativeResultCalls++;
            return res;};
        }
        return b;
      }
    });
    patches.push(()=>{m.BattleClass=originalClass;});
  }
  if(typeof m.handle==='function'){
    const handle=patch(m,'handle',function(playerId,msg,...more){
      const result=handle.call(this,playerId,msg,...more);
      if(msg?.t==='b.result'){
        const accepted=successful(result);
        stats[accepted?'clientReportsAccepted':'clientReportsRejected']++;
        fights.push({kind:'CLIENT_REPORTED',phase:this.phase,round:this.round,playerId,accepted,
          verified:this.verifyMode==='all'?'REQUESTED_ALL':'NOT_GUARANTEED',reportedAt:this.sched.now()});
      }
      return result;
    });
  }
  const oldReportError=typeof m.reportError==='function'?patch(m,'reportError',function(...a){
    errors.push({round:this.round,phase:this.phase,where:a[0],message:String(a[1]?.message??a[1]??'')});
    stats.errors++;
    return oldReportError.apply(this,a);
  }):null;
  void oldReportError;
  const api={policy:Object.freeze({...policy}),bondLayerCap:0,trace,sales,fights,errors,stats,
    get endlessStarted(){return endlessStarted;},get hiddenSuppressed(){return hiddenSuppressed;},
    probability:(ps,id,opts={})=>v54Probability(m.pool,id,opts,ps,policy.soldWeight),
    audit:()=>({schema:'weishu.v54.native-p0/1',round:m.round,phase:m.phase,endlessStarted,hiddenSuppressed,
      stats:{...stats},transitions:[...trace],saleEvents:[...sales],fights:fights.map(x=>({...x})),errors:[...errors],
      players:m.order.map(ps=>({id:ps.playerId,baseFree:ps._v54FreeBase,totalFree:ps.shop.freeRefreshes,
        freeLedger:ps._v54FreeLedger.map(x=>({...x}))})),
      clientBattleResultsVerified:false,realBossAcceptance:false}),
    uninstall(){
      active=false;
      for(let i=patches.length-1;i>=0;i--)patches[i]();
      for(const ps of m.order){delete ps._v54SoldBoosts;delete ps._v54FreeBase;delete ps._v54FreeLedger;}
      delete m._v54;
    }
  };
  m._v54=api;return api;
}
