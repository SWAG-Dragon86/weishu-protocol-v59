/* Additive client overlay. Original game/shop/layout remain untouched. */
import { html } from './ui/components.js';
import { useEffect, useState } from '../vendor/hooks.module.js';
import { net } from './net.js';
import { useStore } from './store.js';
import { battleRunner } from './battle/runner.js';
import { isCombatPhase } from './ui/gameLogic/phases.js';
const blessings = {martial:'武道',forge:'铸造',harvest:'丰收'};
const routeErrors = {
  PERMANENT_ROUTE_LOCKED:'已经永久锁定另一条进化路线',
  NEED_6_MAJOR_MEMBERS:'需要六名不同盟约成员',
  NEED_200_MAJOR_LAYERS:'需要达到200层',
  PLAYER_NOT_EDITABLE:'当前无法修改进化选择',
  MAJOR_NOT_ACTIVE:'盟约尚未激活',
  UNIMPLEMENTED_BATTLE_EFFECT:'该路线尚未开放',
  NEED_BLESSING:'请选择一种祝福',
};

function WeishuBattleRoutes({ fieldId }) {
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    const read = frame => {
      if (frame?.fieldId === fieldId && frame.weishuResearch) setSnapshot(frame);
    };
    const offNet = net.on('b.snap', read);
    const offLocal = battleRunner?.on('snap', read);
    return () => { offNet(); offLocal?.(); };
  }, [fieldId]);
  const value = snapshot?.fieldId === fieldId ? snapshot.weishuResearch : null;
  if (!value) return null;
  return html`<div class="ws58-routes" aria-label="研究进化战斗状态" data-gt=${snapshot.gt}>
    ${value.cannons?.map(row => html`<span class="ws58-open ws59-cannon" key=${row.playerId}
      data-owner=${row.playerId} data-charge=${row.charge} data-shots=${row.shots}>
      伦蒂尼姆重炮 ${Math.floor(row.charge)}/${row.threshold} · 炮击 ${row.shots}
    </span>`)}
    ${value.country ? html`<span class="ws58-open ws59-country" data-owner=${value.country.playerId}
      data-x=${value.country.x} data-y=${value.country.y} data-remaining=${value.country.remaining}>
      皇帝国度 (${value.country.x.toFixed(1)}, ${value.country.y.toFixed(1)}) · ${value.country.remaining.toFixed(1)} 秒
    </span>` : null}
  </div>`;
}

export function WeishuRouteHost() {
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const game = useStore(s=>s.match?.public);
  const own = useStore(s=>s.match?.private);
  const fieldId = useStore(s=>s.match?.field?.fieldId);
  const feature = game?.weishuEvolution;
  if (feature?.researchEffectsEnabled && isCombatPhase(game?.phase) && fieldId) {
    return html`<${WeishuBattleRoutes} key=${fieldId} fieldId=${fieldId} />`;
  }
  if (!feature?.enabled || game?.phase!=='PREP' || !own?.weishuEvolution) return null;
  const state=own.weishuEvolution;
  const majors=(state.majors||[]).filter(m=>m.eligibility?.eligible||m.chosen);
  const research=feature.transactionOnly===true;
  async function choose(route, options = {}) {
    if (!route?.selectable || busy) return;
    setBusy(true);setError('');
    try { await net.request('g.weishu.route',{routeId:route.id,...options});setOpen(false); }
    catch(e){setError(routeErrors[e?.detail] ?? String(e?.message||e).slice(0,150));}
    finally{setBusy(false);}
  }
  return html`<div class="ws58-routes">
    <button type="button" class="ws58-open" onClick=${()=>setOpen(!open)} aria-expanded=${open}>
      盟约进化${majors.length?` · ${majors.length}`:''}
    </button>
    ${open ? html`<div class="ws58-panel" role="dialog" aria-label="盟约进化">
      <div class="ws58-heading"><strong>盟约进化</strong><button type="button" aria-label="关闭" onClick=${()=>setOpen(false)}>×</button></div>
      <p>${feature.researchEffectsEnabled?'研究战斗模式：开放的研究效果使用候选数值。':research?'研究事务模式：选择不会添加战斗效果。':'正式模式：缺少已验收战斗效果的路线暂时不可选择。'}</p>
      ${majors.length===0?html`<p>达到200层且有6名有效成员后才可选择。</p>`:majors.map(m=>html`<section key=${m.major}>
        <header><b>${m.major}</b><small>${m.layers}层 · ${m.memberCount}人</small></header>
        ${m.chosen?html`<p>已锁定：${m.chosen.name}${m.chosen.blessing?' · '+blessings[m.chosen.blessing]:''}${m.chosen.candidateEffect?'（研究数值）':m.chosen.researchOnly?'（研究选择，无战斗加成）':''}${m.effectsPaused?'（当前暂停）':''}</p>
          ${m.upgradeOptions?.length?html`<div class="ws58-picks">${m.upgradeOptions.map(item=>
            html`<button key=${item.uid} type="button" disabled=${busy} onClick=${()=>choose({id:m.chosen.id,selectable:true},{itemUid:item.uid})}>
              升级 ${typeof item.name==='string'?item.name:item.name?.zh_CN||item.id}</button>`)}</div>`:null}`:
          html`<div class="ws58-picks">${m.routes.map(r=>r.blessings? r.blessings.map(b=>html`
            <button key=${b.id} type="button" disabled=${!r.selectable||busy} onClick=${()=>choose(r,{blessing:b.id})}>
              ${r.name}<small>${b.name}</small></button>`):html`<button key=${r.id} type="button" disabled=${!r.selectable||busy} onClick=${()=>choose(r)}>
            ${r.name}<small>${r.candidateEffect?'研究效果':r.implemented?'可选择':research?'仅记录选择':'待实现战斗效果'}</small>
          </button>`)}</div>`}
      </section>`)}
      ${error?html`<p role="alert">${error}</p>`:null}
    </div>`:null}
  </div>`;
}
