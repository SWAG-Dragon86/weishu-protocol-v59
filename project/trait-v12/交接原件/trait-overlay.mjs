// Isolated first-stage data overlay. Call AFTER the current research data builder.
// Never write SSOT, source game data, archived approval, or original configuration.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const plan=JSON.parse(fs.readFileSync(new URL('./trait-plan-v12.json',import.meta.url),'utf8'));
const copy=structuredClone;
const unique=a=>[...new Set(a)];
export function applyTraitStage1(input, upstream){
  assert.ok(!input.config.weishuTraitStage1,'apply to a fresh baseline build');
  const rhodesIds=new Set(Object.entries(input.bonds).filter(([id,b])=>b.name==='罗德岛'||b.effectName==='罗德岛').map(([id])=>id));
  const data={...input,chess:{...input.chess},garrisons:{...input.garrisons},bonds:{...input.bonds},effects:{...input.effects},config:copy(input.config)};
  const pairs=new Map(), original=new Map(), changes=[];
  const get=(n,e)=>pairs.get(n)[+e];
  for(const row of plan.operators.filter(x=>x.id!=='op_123')){
    const pair=[false,true].map(e=>Object.values(input.chess).find(c=>c.weishuRC1Id===row.id && Boolean(c.isGolden)===e));
    assert.ok(pair.every(Boolean),'missing '+row.name);assert.equal(pair[0].tier,row.tier,row.name);
    pairs.set(row.name,pair.map(c=>{
      const old=c.bonds??[];const assist=old.some(b=>rhodesIds.has(b))||['百炼嘉维尔','阿斯卡纶'].includes(row.name);
      const bonds=unique([...old.filter(b=>!rhodesIds.has(b)&&b!=='visiShip'&&(b!=='investShip'||row.name==='山')),...(assist?['emptyShip']:[])]);
      return {...c,bonds};
    })); original.set(row.name,pair);
  }
  // Source references are kept intact. A full per-owner garrison tree is cloned, including grant/payload children.
  const cloneG=(source,owner,suffix,modify=()=>{})=>{
    const map=new Map();
    const resolve=id=>input.garrisons[id]??upstream.garrisons[id];
    const rec=(id)=>{
      if(map.has(id)) return map.get(id);
      const g=resolve(id);assert.ok(g,'missing garrison '+id);
      const key='trait12_'+owner.weishuRC1Id+'_'+(owner.isGolden?'b':'a')+'_'+suffix+'_'+id;
      map.set(id,key);const row=copy(g);row.garrisonId=key;row.owners=[owner.chessId];row.bbStr??={};
      for(const field of ['give_garrison_id','garrison_trigger_buff_garrison_key']){
        const ref=row.bbStr[field];if(ref){
          // RC1 imported rows sometimes reference season-local IDs. Prefer the donor's alias.
          const prefix=id.match(/^(garrison_rc1_op_\d+_)/)?.[1];
          const resolved=prefix&&resolve(prefix+ref)?prefix+ref:ref;
          assert.ok(resolve(resolved),'missing child '+ref);row.bbStr[field]=rec(resolved);
        }
      }
      if(row.bbStr.garrison_key)row.bbStr.garrison_key=key;
      modify(row,id);data.garrisons[key]=row;return key;
    };
    return source.map(rec);
  };
  const set=(name,fn)=>{
    for(const e of [false,true]){const c=get(name,e);c.garrisonIds=fn(c,e);}
    changes.push(name);
  };
  const transfer=(from,to)=>set(to,(c,e)=>cloneG(original.get(from)[+e].garrisonIds??[],c,'move'));
  const template=(name,base,make)=>set(name,(c,e)=>cloneG([base+(e?'_b':'_a')],c,'new',r=>make(r,e)));
  // Low-tier acquisition entries with existing dispatch keys.
  const direct={幽灵鲨:['egirShip',2],慕斯:['victoriaShip',2],拉普兰德:['siracusaShip',2],安哲拉:['egirShip,iberiaShip,deputShip',4],折光:['lethaniaShip',4],泡泡:['sargonShip,steadShip',4],洛洛:['victoriaShip,arcaneShip',4],矩:['yanShip',6],莎草:['sargonShip',4],蓝毒:['iberiaShip',4],送葬人:['lateranoShip,preciShip',4], 'Miss.Christine':['victoriaShip,arcaneShip',4]};
  for(const [name,[bonds,amount]] of Object.entries(direct))template(name,'garrison_25',(r,e)=>{
    r.effectType=r.effectKey='SERVER_ADD_BOND';r.bb={count:amount*(e?2:1)};r.bbStr={bond:bonds};r.desc=r.descRaw=`<获得时>${bonds.split(',').map(b=>input.bonds[b]?.name??b).join('、')}层数+${r.bb.count}（无需激活盟约）`;
  });
  for(const [name,amount] of Object.entries({隐现:2,小满:4,瑰盐:4}))template(name,'garrison_25',(r,e)=>{r.bb={count:amount*(e?2:1)};r.desc=r.descRaw=`<获得时>自身所属盟约层数+${r.bb.count}（无需激活盟约）`;});
  transfer('拉普兰德','忍冬');transfer('新约能天使','能天使');transfer('隐现','新约能天使');transfer('森蚺','菲莱');transfer('佩佩','森蚺');transfer('洛洛','涤火杰西卡');transfer('涤火杰西卡','号角');transfer('瑰盐','引星棘刺');transfer('荒芜拉普兰德','贝洛内');transfer('贝洛内','荒芜拉普兰德');
  for(const n of ['灵知','阿斯卡纶'])template(n,'garrison_08',(r,e)=>{r.bb={sp_recovery_per_sec:e?0.30:0.15};});
  for(const [name,bond,amount,cap] of [['安洁莉娜','siracusaShip',3,12],['星熊','yanShip',4,16],['银灰','kjeragShip',4,16]])template(name,'garrison_128',(r,e)=>{
    r.bb={bond_add_count:amount*(e?2:1),max_add_count_per_battle:cap*(e?2:1)};r.bbStr.bond_id=bond;r.desc=r.descRaw=`<战斗中>开启技能时，使已激活的【${input.bonds[bond].name}】层数+${r.bb.bond_add_count}（每场至多${r.bb.max_add_count_per_battle}层）`;
  });
  for(const [name,bonds] of [['斯卡蒂','egirShip,steadShip,raidShip'],['海霓','egirShip,arcaneShip']])template(name,'garrison_69',(r,e)=>{r.bb={count:e?6:3};r.bbStr.bond=bonds;r.desc=r.descRaw=`<休整期结束时>使已激活的${bonds.split(',').map(b=>'【'+input.bonds[b].name+'】').join('')}层数+${r.bb.count}`;});
  // Per-owner odd-round flag is read by the narrowly-scoped native hook patch supplied with this module.
  set('凯瑟琳',(c,e)=>cloneG(original.get('凯瑟琳')[+e].garrisonIds,c,'odd',r=>{delete r.bbStr.round_list;r.bbStr.weishu_round_parity='odd';}));
  // No partial replacement of a direct equipment gift may leave BOTH donors giving it.
  // Both new positional/skill event keys require the native hook patch below.
  for(const [name,key,amount,cap] of [['佩佩','weishu_trait_pepe',2,24],['薇薇安娜','weishu_trait_viviana',2,28]])template(name,'garrison_128',(r,e)=>{
    r.effectKey=key;r.bb={bond_add_count:amount*(e?2:1),max_add_count_per_battle:cap*(e?2:1)};r.bbStr={key};
    const row=plan.operators.find(x=>x.name===name);r.desc=r.descRaw='<战斗中>'+(e?row.elite:row.normal);
  });
  // Real original assist definition, not a newly invented alliance.
  assert.deepEqual(upstream.bonds.emptyShip.bb,{damage_resistance:.2,damage_scale_normal:1.2,damage_scale_extra:1.4});
  assert.equal(upstream.bonds.emptyShip.activeCount,2);
  data.bonds.emptyShip=copy(upstream.bonds.emptyShip);data.effects.bondeffect_empty=copy(upstream.effects.bondeffect_empty);
  const mlyss=plan.operators.find(r=>r.id==='op_123');
  const mPair=[false,true].map(e=>{
    const src=Object.values(upstream.chess).find(c=>c.charId===mlyss.charId && !c.isDiy && Boolean(c.isGolden)===e && !c.isHidden);
    assert.ok(src,'mlyss '+e);assert.equal(src.tier,6);const c={...copy(src),weishuRC1Id:'op_123',bonds:['emptyShip'],visible:!e};
    for(const gid of c.garrisonIds??[])assert.ok(data.garrisons[gid]??upstream.garrisons[gid]);
    for(const k of c.tokens??[])assert.ok(data.tokens[k]??upstream.tokens[k]);return c;
  });
  pairs.set('缪尔赛思',mPair);changes.push('缪尔赛思');
  assert.ok(data.items.chess_item_6_09_e_a && data.items.chess_item_6_09_e_b);
  for(const pair of pairs.values())for(const c of pair)data.chess[c.chessId]=c;
  // Maintain bond indexes for current forms. Leave unrelated historical stock entries alone.
  const live=[...pairs.values()].map(p=>p[0]);const baseIds=new Set(live.map(c=>c.baseId));
  for(const [id,bond] of Object.entries(data.bonds)){
    const add=live.filter(c=>c.bonds.includes(id)).map(c=>c.baseId);
    data.bonds[id]={...bond,members:unique([...(bond.members??[]).filter(k=>!baseIds.has(k)),...add]),visibleMembers:unique([...(bond.visibleMembers??[]).filter(k=>!baseIds.has(k)),...add])};
  }
  const inv=data.bonds.investShip;
  const investDesc='1名投资人激活；获得时类特性额外触发1次，不随层数变化';
  data.bonds.investShip={...inv,activeCount:1,thresholds:[1],layerMilestones:[],bb:{...inv.bb,layer:0,count:2},buffs:inv.buffs?.filter(b=>!b.bb?.layer),weishuTraitFixedRepeat:2,desc:investDesc,descRaw:investDesc,effectDesc:investDesc,effectDescRaw:investDesc};
  if(inv.effectId && data.effects[inv.effectId]){const effect=data.effects[inv.effectId];data.effects[inv.effectId]={...effect,desc:investDesc,descRaw:investDesc,buffs:effect.buffs?.filter(b=>!b.bb?.layer),params:{...effect.params,layer:0,count:2}};}
  for(const mode of Object.values(data.config.modes??{})){
    if(mode.activeBondIds?.length)mode.activeBondIds=unique([...mode.activeBondIds.filter(b=>b!=='visiShip'&&!rhodesIds.has(b)),'emptyShip']);
    mode.inactiveBondIds=unique([...(mode.inactiveBondIds??[]).filter(b=>b!=='emptyShip'),'visiShip',...rhodesIds]);
  }
  data.config.weishuTraitStage1={status:'PARTIAL_RESEARCH_ONLY',baseTarget:'3e4a4a7',changes:unique(changes),fullPlanCount:123};
  const forms=Object.values(data.chess).filter(c=>c.weishuRC1Id);
  assert.equal(forms.length,246);assert.equal(new Set(forms.map(c=>c.weishuRC1Id)).size,123);
  for(const c of forms){assert.ok(c.skill);for(const id of c.garrisonIds??[])assert.ok(data.garrisons[id],'missing '+id);}
  return {data,changes:unique(changes),plan};
}
