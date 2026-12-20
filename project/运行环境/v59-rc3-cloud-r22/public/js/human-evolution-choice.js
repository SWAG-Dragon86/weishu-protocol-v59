import { html } from './ui/components.js';
import { useEffect, useRef, useState } from '../vendor/hooks.module.js';
import { RouteDescription } from './human-covenant-info.js';
import { useStore } from './store.js';

const blessingNames = { martial:'武道', forge:'铸造', harvest:'丰收' };

export function HumanEvolutionChoice({ majors, busy, error, choose }) {
  const [open,setOpen] = useState(false);
  const [armed,setArmed] = useState(null);
  const [selected,setSelected] = useState(null);
  const shown = useRef(new Set());
  const privateState = useStore(state => state.match?.private);
  const pending = majors.filter(major=>!major.chosen && major.routes.some(route=>route.selectable));
  const newChoices = pending.map(major=>major.major).join('|');
  const major = majors.find(row=>row.major===selected) ?? pending[0] ?? majors[0];
  useEffect(()=>{
    if (privateState?.shop?.rewardOffer || privateState?.choice) return;
    const unseen = newChoices.split('|').filter(name=>name && !shown.current.has(name));
    if (!unseen.length) return;
    for (const name of unseen) shown.current.add(name);
    setSelected(unseen[0]);
    setOpen(true);
  },[newChoices,privateState?.shop?.rewardOffer,privateState?.choice]);
  useEffect(()=>{
    if (armed && !pending.some(major=>major.routes.some(route=>route.id===armed.id && route.selectable))) setArmed(null);
  },[newChoices,majors,armed]);

  function close() {
    setArmed(null);
    setOpen(false);
  }
  async function confirm() {
    if (!armed || busy) return;
    const route = pending.flatMap(major=>major.routes).find(row=>row.id===armed.id);
    if (route && await choose(route, armed.blessing ? { blessing:armed.blessing } : {})) close();
  }

  return html`<div class="ws58-routes">
    <button type="button" class="ws58-open" aria-expanded=${open} onClick=${()=>open?close():setOpen(true)}>
      盟约进化${pending.length?' · '+pending.length:''}
    </button>
    ${open ? html`<div class="spov ws-evolution-choice" role="dialog" aria-modal="true" aria-label="盟约进化"
      onKeyDown=${event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
      <div class="spov__veil" aria-hidden="true"></div>
      <div class="spov__inner">
        <header class="spov__head">
          <div class="spov__titles"><h2 class="spov__title">盟约进化</h2>
          <p>达到 200 层且有 6 名不同成员后，每个大盟约可永久选定一条路线。</p></div>
          <button class="ws58-open" type="button" onClick=${close}>收起</button>
        </header>
        ${!major ? html`<p>当前没有可选的进化路线。</p>` : html`<section class="ws-evolution-major">
          <label>大盟约
            <select class="ws58-open" value=${major.major} onChange=${event=>{setSelected(event.currentTarget.value);setArmed(null);}}>
              ${majors.map(row=>html`<option key=${row.major} value=${row.major}>${row.major}${pending.includes(row)?' · 可选择':''}</option>`)}
            </select>
          </label>
          <p>${major.layers} 层 · ${major.memberCount} 名不同成员</p>
          ${major.chosen ? html`<p>已锁定 ${major.chosen.name}${major.chosen.blessing ? ' · '+blessingNames[major.chosen.blessing] : ''}
            ${major.effectsPaused?' · 当前暂停':''}</p>
            ${major.upgradeOptions?.map(item=>html`<button class="ws58-open" key=${item.uid} disabled=${busy} type="button"
              onClick=${()=>choose({id:major.chosen.id,selectable:true},{itemUid:item.uid})}>升级 ${typeof item.name==='string'?item.name:item.name?.zh_CN||item.id}</button>`)}`
          : null}
          <div class="ws-evolution-grid">${major.routes.map(route=>html`
            <article key=${route.id} class=${'spcard ws-evolution-card'+(armed?.id===route.id?' is-armed':'')}>
              <h4>${route.name}</h4>
              <${RouteDescription} id=${route.id} layers=${major.layers} />
              <div class="ws-evolution-actions">
                ${(route.blessings?.length ? route.blessings : [{id:null,name:'选中路线'}]).map(blessing=>html`
                  <button key=${blessing.id??route.id} class="ws58-open" type="button"
                    aria-pressed=${armed?.id===route.id && armed?.blessing===blessing.id}
                    disabled=${busy||!route.selectable} onClick=${()=>setArmed({id:route.id,name:route.name,blessing:blessing.id})}>
                    ${blessing.name}
                  </button>`)}
              </div>
            </article>`)}</div>
        </section>`}
        <footer>${error?html`<p role="alert">${error}</p>`:null}
          ${armed?html`<p>确认后将永久锁定「${armed.name}」${armed.blessing?' · '+blessingNames[armed.blessing]:''}。</p>`:null}
          <button class="btn btn--primary" data-testid="evolution-confirm" type="button" disabled=${!armed||busy} onClick=${confirm}>确认进化</button>
        </footer>
      </div>
    </div>` : null}
  </div>`;
}

