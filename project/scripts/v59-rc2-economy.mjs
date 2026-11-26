const targetMajors = new Set(['维多利亚','卡西米尔','谢拉格']);

export function observeRc2Economy(match, profile) {
  const offers=[], actions=[];
  let serial=0;
  for(const player of match.order){
    const emit=(type, data)=>({seq:++serial,type,round:match.round,player:player.playerId,...data});
    const roll=player.rollShop;
    player.rollShop=function(...args){
      const result=roll.apply(this,args);
      offers.push(emit('SHOP_ROLL',{level:this.shop.level,funds:this.funds,free:this.shop.freeRefreshes,
        hand:this._chessLocations().filter(row=>row.area==='hand').map(row=>row.piece.id),
        deployCount:this.deployCount,deployCap:this.deployCap,
        slots:this.shop.slots.map(slot=>slot?{id:slot.id,kind:slot.kind,sold:Boolean(slot.sold),
          tier:slot.kind==='chess'?this.gd.tierOf(slot.id):null,
          baseWeight:slot.kind==='chess'?match.pool.entries.get(slot.id)?.cap??null:null,
          personalWeightBoost:slot.kind==='chess'?this._v54SoldBoosts?.has(slot.id)??false:false,
          printedPrice:slot.price??null}:null)}));
      return result;
    };
    for(const method of ['buy','sell','pickReward','equip','move','levelUp','refresh']){
      const original=player[method];
      player[method]=function(...args){
        const slot=method==='buy'?this.shop.slots[args[0]]:method==='pickReward'?this.offers[0]?.slots[args[0]]:null;
        const before=this.funds, merges=this.stats.merges;
        const result=original.apply(this,args);
        actions.push(emit(method,{args,item:slot?.id??null,ok:Boolean(result?.ok),
          reason:result?.error??result?.code??result?.reason??null,fundsBefore:before,fundsAfter:this.funds,
          merges:this.stats.merges-merges,handSpace:this.handSlot('chess'),deployCount:this.deployCount}));
        return result;
      };
    }
  }
  return ()=>({profile,offers,actions});
}

export function useRc2Transition(profile, roster) {
  return profile.startsWith('transition') && (targetMajors.has(roster.major) ||
    (profile==='transition-final' && ['拉特兰','乌萨斯'].includes(roster.major)));
}

export function pickRc2Support(player, roster, placement, held) {
  const early=player.m.round<=15;
  if(!early || player.deployCount>=player.deployCap || player.handSlot('chess')<0)return null;
  const board=[...player.board.values()].filter(piece=>piece.kind==='chess').map(piece=>player.gd.chess(piece.id));
  const candidates=[];
  for(const [slot,offer] of player.shop.slots.entries()){
    if(!offer || offer.kind!=='chess' || offer.sold || player.priceOf(offer)>player.funds ||
      held.some(piece=>player.gd.baseIdOf(piece.id)===offer.id))continue;
    const card=player.gd.chess(offer.id), pos=placement(offer);
    if(!card || !pos || pos.score<=0)continue;
    const ranged=card.canHitFly && !board.some(row=>row?.canHitFly);
    const tank=(card.stats?.blockCnt??0)>=2 && !board.some(row=>(row?.stats?.blockCnt??0)>=2);
    const heal=card.dmgType==='heal' && board.length>=2 && !board.some(row=>row?.dmgType==='heal');
    const same=card.bonds?.includes(roster.bondId);
    const dps=(card.stats?.atk??0)/Math.max(.25,card.stats?.bat??1);
    const score=Number(ranged)*180+Number(tank)*95+Number(heal)*80+Number(same)*70+
      Math.min(160,dps*.35)+Math.min(90,pos.score)-player.priceOf(offer)*8;
    candidates.push({slot,offer,score});
  }
  return candidates.sort((a,b)=>b.score-a.score||a.slot-b.slot)[0]??null;
}
