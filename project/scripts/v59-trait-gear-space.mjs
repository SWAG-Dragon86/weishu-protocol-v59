export function releaseGearSpace(player, isTarget, equipment, write) {
  if (player.equipHand) return;
  const valid = item => {
    const rec=player.gd.item(item.id);
    return rec?.itemType==='EQUIP'&&!rec.kind?.startsWith('consume_on_equip');
  };
  const targets=player._chessLocations().filter(({area,piece})=>area==='board'&&isTarget(piece))
    .map(({piece})=>piece).sort((a,b)=>(a.items?.length??0)-(b.items?.length??0));
  for (const item of player.hand.slice().filter(piece=>piece?.kind==='item'&&valid(piece))) {
    const pos=targets.find(piece=>(piece.items?.length??0)<Math.min(2,player.gd.equipSlots(piece.id)));
    if(!pos||!player.equip(item.uid,pos.uid)?.ok)continue;
    if(pos.items.some(piece=>piece.uid===item.uid)){
      const receipt={id:item.id,itemUid:item.uid,targetUid:pos.uid,targetId:pos.id,round:player.m.round,
        source:'native-inventory',equippedWithNativeMethod:true};
      equipment.push(receipt);
      write({type:'equip',...receipt,reason:'free-hand-slot-for-operator'});
    }
    if(player.handSlot('chess')>=0)return;
  }
  const worn=targets.reduce((n,p)=>n+(p.items?.length??0),0);
  const reserve=Math.max(0,16-worn);
  const surplus=player.itemCards().filter(valid).length>reserve;
  const item=player.hand.find(piece=>piece?.kind==='item'&&(!valid(piece)||surplus));
  if(item&&player.destroy(item.uid)?.ok)write({type:'destroy',id:item.id,uid:item.uid,reason:'surplus-equipment-blocking-operator'});
}
