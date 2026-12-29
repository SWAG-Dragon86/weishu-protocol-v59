import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const built = new URL('../运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine/', import.meta.url);
const read = file => JSON.parse(fs.readFileSync(new URL(file, built), 'utf8'));
const cards = Object.values(read('data/chess.json'));
const baseArts = new Set(cards.filter(c => (c.weishuRC1Id || c.visible) &&
  !c.isHidden && !c.isDiy && /^char_\d+_\w+$/.test(c.charId ?? '')).map(c => c.charId));
const forms = cards.filter(c => baseArts.has(c.charId) && !c.isDiy && !c.isHidden && (c.weishuRC1Id || c.visible));
const { makeBattle, enemyRec } = await import(new URL('test/helpers/battleHarness.js', built));
const { FxWiring } = await import(new URL('public/js/render/vfx/wiring.js', built));
const { projSpeed } = await import(new URL('public/js/render/fx/speeds.js', built));
const { DIY_TIERS, diyPool, diyRecord } = await import(new URL('shared/diy.js', built));
const { KITTED_CHARS } = await import(new URL('server/sim/content/kits/index.js', built));
const { standInRecord } = await import(new URL('shared/standIn.js', built));
const index = read('public/assets/local/fx/index.json');
const manifest = read('data/local-fx.json');
const oldIndexName = new URL('../运行环境/v59-rc3-asset-stage/roster-fx-before.json', import.meta.url);
const before = fs.existsSync(oldIndexName) ? JSON.parse(fs.readFileSync(oldIndexName,'utf8')) : null;
const libraries = new Map();
const isOnDisk = url => typeof url === 'string' && url.startsWith('/assets/local/fx/') &&
  fs.existsSync(new URL('public'+url,built));
function available(key) {
  if (!libraries.has(key)) {
    const row = manifest.groups['fx/prefabs'][key];
    libraries.set(key, !!(index.prefabs[key] && isOnDisk(row?.path)));
  }
  return libraries.get(key);
}

function attackFixture(card, {skillIndex,diy,standIn=false} = {}) {
  const h = makeBattle({
    units:[{ uid:1,chessId:card.chessId,row:10,col:5,dir:'RIGHT',skillIndex,standIn,
      ...(diy ? {diy,elite:card.isGolden} : null) },
      { uid:2,chessId:'chess_char_1_01_a',row:11,col:5 }],
    defs:{ enemies:{ enemy_fx_target:enemyRec({key:'enemy_fx_target',hp:1e8,atk:0,speed:0}) } },
    hooks:[],autoFinish:false,timeLimit:17,
  });
  h.step();
  const u = h.unit(1);
  assert.equal(u.def.charId,card.charId,card.chessId);
  const ally = h.unit(2);
  for (const p of [[10,5],[10,6],[10,8],[11,6]]) h.spawn('enemy_fx_target',{pos:p});
  let eventIndex = h.events.length;
  const events = [];
  for (let step=0;step<480;step++) {
    if (ally?.alive && ally.deployed) ally.hp = 1;
    // Start the selected skill after recording the ordinary attacks in the same fixture.
    if (step===240 && u.skill && !u.skill.active && u.skill.kind!=='passive') {
      u.skill.gainSp(999);
      if (u.def.skill?.skillType==='MANUAL') u.skill.activate('manual',{free:true});
    }
    h.step();
    events.push(...h.events.slice(eventIndex).map(event => [h.b.time,event]));
    eventIndex = h.events.length;
  }
  assert.equal(h.b.errorCount,0,card.chessId);
  const infos = new Map([...h.eventsOf('spawn').map(([,info]) => [info.id,info]), ...h.b.fieldMeta().units.map(info => [info.id,info])]);
  return { id:u.id, skillId:u.skill?.id, infos, events };
}

async function probe(fixture, card, catalog) {
  const views = new Map([...fixture.infos].map(([id,info]) => [id,{
    id,info,x:info.x,y:info.y,z:0,visFacing:info.side==='enemy'?-1:1,isEnemy:info.side==='enemy',alive:true,
  }]));
  const tracked = new Set();
  const cast = new Set(), impact = new Set(), trail = new Set(), skill = new Set();
  let bucket = cast;
  const ofx = {
    active:true,time:0,timers:[],
    lib:{ index:async()=>catalog,has:key=>!!catalog.prefabs[key] && (catalog!==index || available(key)),def:()=>null },
    spawn(key,place,opts) {
      if (!this.lib.has(key)) return null;
      (opts?.track && !opts.owner && bucket===cast ? trail : bucket).add(key);
      let live = true;
      const handle = { get alive() { return live; }, stop(){live=false;},kill(){live=false;} };
      if (!opts?.owner && opts?.track) tracked.add({handle,place,opts,at:this.time});
      return handle;
    },
  };
  const wiring = new FxWiring(ofx,{
    record:info=>info.id===fixture.id ? card : null,
    unitKey:info=>info.id===fixture.id ? [info.spine,card.charId] : [info.spine,info.defId],
    view:id=>views.get(id),speed:projSpeed,
  });
  await wiring.ready();
  const actor = views.get(fixture.id);
  const targets = new Set();
  let attacks=0, skillStarts=0, support=0, skillAttacks=0;
  let skillActive=false;
  let time=-1;
  for (const [t,[kind,id,a,b,extra]] of fixture.events) {
    if (time!==t) {
      ofx.time = time = t;
      bucket = impact;
      wiring.tick();
      for (const flight of tracked) {
        if (!flight.handle.alive) { tracked.delete(flight); continue; }
        const fx = { anchor:flight.place.pos.slice(),time:t-flight.at,handle:flight.handle,
          linkLines(){},stop:()=>flight.handle.stop(),kill:()=>flight.handle.kill() };
        flight.opts.track(fx);
      }
    }
    const target = views.get(id);
    if (kind==='skill' && id===fixture.id) {
      bucket = skill;
      wiring.skill(actor,!!a);
      skillActive=!!a;
      if (a) skillStarts++;
    } else if (kind==='atk' && id===fixture.id && views.has(a)) {
      bucket = cast;
      attacks++;
      if (skillActive) skillAttacks++;
      if (!views.get(a).isEnemy) support++;
      targets.add(a);
      wiring.attack(actor,views.get(a),b,t);
    } else if (kind==='dmg' && target && targets.has(id)) {
      bucket = impact;
      wiring.damage(target,b,actor,t);
    } else if (kind==='heal' && target && targets.has(id)) {
      bucket = impact;
      wiring.heal(target,t);
    } else if (kind==='fx' && extra?.id===fixture.id) {
      bucket = skill;
      wiring.simFx(id,a,b,extra);
    }
  }
  const common = new Set(Object.values(catalog.generic.hit ?? {}));
  const ownKeys = arr => [...arr].filter(key=>!common.has(key) && !key.startsWith('common_')).sort();
  return { attacks,support,skillStarts,skillAttacks,unitKey:wiring.unitKeyOf(actor),
    cast:ownKeys(cast),trail:ownKeys(trail),impact:ownKeys(impact),skill:ownKeys(skill),
    all:[...new Set([...cast,...trail,...impact,...skill])].sort() };
}

if (process.argv.includes('--v12-eyja')) {
  const rows=[];
  for(const form of forms.filter(c=>c.charId==='char_1016_agoat2')) for(const skillIndex of [0,1,2]) {
    const fixture=attackFixture(form,{skillIndex});
    const skill=form.skills.find(s=>s.index===skillIndex);
    const fx=await probe(fixture,{...form,skill},index);
    rows.push({id:form.chessId,skill:skill.skillId,fx});
    assert.ok(fx.skillStarts,form.chessId+' '+skill.skillId+' no activation');
  }
  const out=new URL('../reports/v1.2-transformation/eyja-fx.json',import.meta.url);
  fs.mkdirSync(new URL('.',out),{recursive:true});
  fs.writeFileSync(out,JSON.stringify(rows,null,2)+'\n');
  console.log(JSON.stringify(rows));
  process.exit(0);
}

const rows = [];
for (const form of forms) {
  const fixture = attackFixture(form);
  const fx = await probe(fixture,form,index);
  const source = before ? await probe(fixture,form,before) : null;
  rows.push({ id:form.chessId,name:form.name,charId:form.charId,roster:form.weishuRC1Id ?? null,elite:!!form.isGolden,fx,source });
}
const diyData = { chess:read('data/chess.json'),backups:read('data/backups.json') };
const diyRows = [];
for (const tier of DIY_TIERS) {
  const slot = Object.keys(diyData.backups.diy.slots).find(id=>diyData.backups.diy.slots[id].tier===tier);
  for (const charId of diyPool(tier,{data:diyData,kitted:KITTED_CHARS})) {
    for (const elite of [false,true]) {
      let card, pick;
      for (const skillIndex of [null,0,1,2]) {
        pick = {charId,skillIndex};
        card = diyRecord(slot,pick,{elite,data:diyData});
        if (card) break;
      }
      assert.ok(card,charId+' '+slot);
      const f = attackFixture(card,{diy:{slot,...pick}});
      const fx = await probe(f,card,index);
      diyRows.push({id:card.chessId,charId,name:card.name,elite,tier,diy:true,skillId:f.skillId,fx});
    }
  }
}
const standInRows = [];
for (const preset of forms.filter(c=>c.chessType==='NORMAL' && c.backup?.charId)) {
  const card = standInRecord(preset,diyData.backups);
  assert.ok(card,preset.chessId);
  const f = attackFixture(card,{standIn:true});
  const fx = await probe(f,card,index);
  standInRows.push({id:card.chessId,charId:card.charId,name:card.name,elite:!!card.isGolden,standIn:true,skillId:f.skillId,fx});
}
const volleyChecks = [];
for (const [charId,skillIndex,skillId,marker,trail] of [
  ['char_332_archet',0,'skchr_archet_1','archet_1','archet_skill_01_trail_02'],
  ['char_332_archet',1,'skchr_archet_2','archet_2','archet_skill_02_trail_01'],
  ['char_4211_snhunt',1,'skchr_snhunt_2','snhunt_2','snhunt_skill_02_trail'],
]) {
  for (const card of forms.filter(c=>c.charId===charId)) {
    const f = attackFixture(card,{skillIndex});
    assert.equal(f.skillId,skillId,card.chessId);
    const volleys = f.events.filter(([,e])=>e[0]==='fx' && e[1]==='volley' && e[4]?.skill===marker);
    const bounces = volleys.filter(([,e])=>e[4].from);
    const fx = await probe(f,{...card,skill:{...card.skill,skillId}},index);
    assert.ok(volleys.length && fx.all.includes(trail),card.chessId+' '+skillId);
    if (marker==='archet_2') assert.ok(bounces.length,card.chessId+' needs a visible bounce');
    volleyChecks.push({id:card.chessId,skillId,trail,volleys:volleys.length,bounces:bounces.length});
  }
}
const unique = key => new Set(rows.filter(key).map(row=>row.charId)).size;
const allRows = [...rows,...diyRows,...standInRows];
const allCharacters = new Set(allRows.map(row=>row.charId));
const tokenIds = new Set([
  ...forms.flatMap(card=>card.tokens??[]),
  ...[...allCharacters].flatMap(id=>Object.values(diyData.backups.units[id]?.forms??{})).flatMap(form=>form.tokens??[]),
].map(token=>typeof token==='string' ? token : token.tokenId ?? token.charId ?? token.id).filter(Boolean));
const summary = {
  characterIds:baseArts.size,forms:rows.length,
  mainRosterCards:new Set(rows.map(row=>row.roster).filter(Boolean)).size,
  indexed:unique(row=>row.fx.unitKey),loadedKeys:libraries.size,
  diyCharacters:new Set(diyRows.map(row=>row.charId)).size,diyForms:diyRows.length,
  diyIndexed:new Set(diyRows.filter(row=>row.fx.unitKey).map(row=>row.charId)).size,
  totalDistinctCharacters:allCharacters.size,
  linkedTokens:tokenIds.size,
  linkedTokensIndexed:[...tokenIds].filter(id=>index.units[id]).length,
  standInForms:standInRows.length,
  standInCharacters:new Set(standInRows.map(row=>row.charId)).size,
  standInIndexed:new Set(standInRows.filter(row=>row.fx.unitKey).map(row=>row.charId)).size,
  diySpecificEffects:diyRows.filter(row=>row.fx.cast.length+row.fx.trail.length+row.fx.impact.length+row.fx.skill.length>0).length,
  attackOrHealForms:rows.filter(row=>row.fx.attacks>0).length,
  beforeSpecificEffectForms:before ? rows.filter(row=>row.source.cast.length+row.source.trail.length+row.source.impact.length>0).length : null,
  specificEffectForms:rows.filter(row=>row.fx.cast.length+row.fx.trail.length+row.fx.impact.length>0).length,
  skillEffectForms:rows.filter(row=>row.fx.skill.length>0).length,
  withoutAttack:rows.filter(row=>!row.fx.attacks).map(row=>[row.name,row.id]),
  noSpecificEffect:rows.filter(row=>!row.fx.cast.length&&!row.fx.trail.length&&!row.fx.impact.length).map(row=>[row.name,row.id]),
};
const reportName = process.argv.includes('--materials') ? 'all-materials-attack-fx' : 'attack-fx';
const out = new URL(`../reports/v59-rc3-human-playtest/${reportName}.json`, import.meta.url);
fs.mkdirSync(new URL('.',out),{recursive:true});
fs.writeFileSync(out,JSON.stringify({summary,rows,diyRows,standInRows,volleyChecks},null,2)+'\n');
const quote = value => '"'+String(value).replaceAll('"','""')+'"';
const sheet = [
  ['名称','运行时ID','形态','原生攻击或治疗事件','其中治疗事件','攻击起手素材','弹道素材','命中素材','技能相关素材','通用或其他已触发素材','本轮状态'],
  ...allRows.map(({name,id,elite,diy,tier,standIn,fx}) => [
    name,id,(diy ? tier+'阶甄选 ' : standIn ? '系统补位 ' : '')+(elite?'精锐':'普通'),fx.attacks,fx.support,fx.cast.join(' '),fx.trail.join(' '),fx.impact.join(' '),fx.skill.join(' '),fx.all.join(' '),
    fx.cast.length+fx.trail.length+fx.impact.length+fx.skill.length ? '已触发专属素材' : !fx.attacks ? '本场景没有普攻或治疗事件' : '使用通用效果',
  ]),
];
fs.writeFileSync(new URL(`./${reportName}.csv`,out),'\ufeff'+sheet.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n');
assert.equal(summary.indexed,summary.characterIds,'Every visible operator must resolve to the FX index');
assert.equal(summary.diyIndexed,summary.diyCharacters,'Every legal DIY operator must resolve to the FX index');
assert.equal(summary.standInIndexed,summary.standInCharacters,'Every system stand-in must resolve to the FX index');
assert.equal(summary.linkedTokensIndexed,summary.linkedTokens,'Every linked summon must resolve to the FX index');
for (const row of rows.filter(row=>row.charId==='char_196_sunbr' || row.charId==='char_126_shotst')) {
  const meal = row.charId==='char_196_sunbr';
  const expected = meal ? ['sunbr_skill_01_trail','sunbr_skill_01_hit'] : ['shotst_skill_02_trail','shotst_skill_01_hit'];
  assert.ok(expected.every(key=>row.fx.all.includes(key)),row.id);
}
for (const row of diyRows.filter(row=>row.charId==='char_1043_leizi2')) {
  assert.ok(row.fx.skill.includes('leizi2_skill_01_start_01') && row.fx.skill.includes('leizi2_skill_01_hit'),row.id);
}
console.log(JSON.stringify({summary,report:fileURLToPath(out)}));
