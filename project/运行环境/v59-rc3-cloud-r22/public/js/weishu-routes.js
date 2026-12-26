/* Additive client overlay. Original game/shop/layout remain untouched. */
import { html } from './ui/components.js';
import { t } from '../../shared/i18n.js';
import { useEffect, useState } from '../vendor/hooks.module.js';
import { net } from './net.js';
import { useStore } from './store.js';
import { battleRunner } from './battle/runner.js';
import { isCombatPhase } from './ui/gameLogic/phases.js';
import { HumanEvolutionChoice } from './human-evolution-choice.js';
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
  return html`<div class="ws58-routes" aria-label=${t('研究进化战斗状态')} data-gt=${snapshot.gt}>
    ${value.cannons?.map(row => html`<span class="ws58-open ws59-cannon" key=${row.playerId}
      data-owner=${row.playerId} data-charge=${row.charge} data-shots=${row.shots}>
      ${t('伦蒂尼姆重炮 {charge}/{threshold} · 炮击 {shots}',{charge:Math.floor(row.charge),threshold:row.threshold,shots:row.shots})}
    </span>`)}
    ${value.country ? html`<span class="ws58-open ws59-country" data-owner=${value.country.playerId}
      data-x=${value.country.x} data-y=${value.country.y} data-remaining=${value.country.remaining}>
      ${t('皇帝国度 ({x}, {y}) · {seconds} 秒',{x:value.country.x.toFixed(1),y:value.country.y.toFixed(1),seconds:value.country.remaining.toFixed(1)})}
    </span>` : null}
  </div>`;
}

export function WeishuRouteHost({ watchOwner = null } = {}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const game = useStore(s=>s.match?.public);
  const own = useStore(s=>s.match?.private);
  const fieldId = useStore(s=>s.match?.field?.fieldId);
  const feature = game?.weishuEvolution;
  if (feature?.researchEffectsEnabled && isCombatPhase(game?.phase) && fieldId) {
    return html`<${WeishuBattleRoutes} key=${fieldId} fieldId=${fieldId} />`;
  }
  if (!feature?.enabled || game?.phase!=='PREP' || !own?.weishuEvolution || (watchOwner && watchOwner !== own.weishuEvolution.playerId)) return null;
  const state=own.weishuEvolution;
  const majors=state.majors??[];
  async function choose(route, options = {}) {
    if (!route?.selectable || busy) return;
    setBusy(true);setError('');
    try { await net.request('g.weishu.route',{routeId:route.id,...options});return true; }
    catch(e){setError(routeErrors[e?.detail] ?? String(e?.message||e).slice(0,150));}
    finally{setBusy(false);}
  }
  return html`<${HumanEvolutionChoice} majors=${majors} busy=${busy} error=${error} choose=${choose} />`;
}
