import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyFileOverlay } from '../Stronghold-Protocol/shared/i18nData.js';
import { unitPictureUrl } from '../Stronghold-Protocol/public/js/assets.js';
import { pngSize } from '../Stronghold-Protocol/tools/assets/formats.mjs';

const root=path.resolve(import.meta.dirname,'..');
const engine=path.join(root,'运行环境/v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const read=(name)=>JSON.parse(fs.readFileSync(path.join(engine,'data',name+'.json'),'utf8'));
const { DATA, makeMatch, give }=await import(pathToFileURL(path.join(engine,'test/match/harness.js')));
const { GameData }=await import(pathToFileURL(path.join(engine,'server/match/gamedata.js')));

const cards=read('chess'), bonds=read('bonds'), config=read('config'), assets=read('assets');
const gd=new GameData(DATA,'mode_multi_funny');
for (const [id,bond] of Object.entries(bonds)) {
  assert.deepEqual(new Set(bond.visibleMembers),new Set(gd.visibleChess.filter(key=>cards[key]?.weishuRC1Id&&cards[key].bonds.includes(id))),id);
}
const ursus=bonds.ursusShip.visibleMembers.map(id=>cards[id].name);
const expectedUrsus=JSON.parse(fs.readFileSync(path.join(root,'data/covenants.json'),'utf8')).major.find(row=>row.name==='乌萨斯').members;
assert.deepEqual(new Set(ursus),new Set(expectedUrsus));
const tags={
  op_009:['iberiaShip'],
  op_044:['iberiaShip','skillfulShip'],
  op_051:['sargonShip'],
};
for(const [id,expected] of Object.entries(tags)) {
  const forms=Object.values(cards).filter(card=>card.weishuRC1Id===id);
  assert.equal(forms.length,2);
  for (const card of forms) assert.deepEqual(card.bonds,expected,card.chessId);
}

const korean=read('i18n/ko');
const ko=applyFileOverlay(bonds,korean.files.bonds).value;
const localizedCards=applyFileOverlay(cards,korean.files.chess).value;
for(const card of Object.values(localizedCards).filter(card=>card.weishuRC1Id)) {
  assert.doesNotMatch(card.name,/\p{Script=Han}/u,card.chessId);
}
const koNames=Object.keys(config.weishuRC1.bonds).map(id=>{
  const bond=ko[id];
  assert.doesNotMatch([bond.name,bond.descRaw,bond.effectDescRaw].join(''),/\p{Script=Han}/u,id);
  return bond.name;
});
assert.deepEqual(['ursusShip','lethaniaShip','iberiaShip'].map(id=>ko[id].name),['우르수스','라이타니엔','이베리아']);
const bassline=assets.chars.char_4109_baslin;
const art=[bassline.avatar,bassline.avatarE2,bassline.portrait,bassline.portraitE2,
  unitPictureUrl(assets,'enemy_9025_aclts'),unitPictureUrl(assets,'enemy_9026_acltm'),assets.prof.sub.alchemist];
for (const url of art) assert.ok(url && pngSize(fs.readFileSync(path.join(engine,'public',url))),url);

const h=makeMatch({mode:'coop',difficulty:'FUNNY',humans:4,seed:6}).start();
try {
  h.toPrep(1);
  const [ps]=h.m.order;
  const malist='chess_char_3_13_a', indigo='chess_char_1_17_a';
  assert.ok(h.m.disabledBonds.includes('arcaneShip'));
  assert.ok(!h.m.staticInactiveBonds.includes('arcaneShip'));
  assert.ok(h.m.pool.has(indigo),'Indigo remains in the pool when Iberia is available');
  const available=bonds.arcaneShip.visibleMembers.filter(id=>h.m.pool.has(id));
  const removed=bonds.arcaneShip.visibleMembers.filter(id=>!h.m.pool.has(id));
  assert.ok(available.length>=2&&removed.length>0,'Arcane loses some candidates but remains usable');
  for (const [i,id] of available.slice(0,3).entries()) give(h.m,ps,id,'board',[7,i]);
  assert.equal(ps.bonds.arcaneShip.active,true);

  assert.ok(h.m.pool.has(malist));
  const before=ps.funds;
  ps.shop.level=3;
  ps.shop.slots[0]={kind:'chess',id:malist,basePrice:h.m.gd.chessPrice(malist),sold:false,frozen:false};
  assert.equal(ps.privateView().shop.slots[0].price,1);
  assert.deepEqual(h.m.handle(ps.playerId,{t:'g.buy',slot:0}),{ok:true});
  assert.equal(ps.funds,before-1);
  const piece=ps.hand.find(card=>card?.id===malist);
  assert.ok(piece);
  assert.deepEqual(h.m.handle(ps.playerId,{t:'g.sell',uid:piece.uid}),{ok:true});
  assert.equal(ps.funds,before);
  assert.equal(ps.bonds.lethaniaShip?.count ?? 0,0);
  ps.addLayers('lethaniaShip',12);
  ps.recompute();
  const inactive=ps.privateView().bonds.find(row=>row.bondId==='lethaniaShip');
  assert.deepEqual([inactive.count,inactive.layers,inactive.active],[0,12,false]);
  console.log(JSON.stringify({ursus,koNames,art,malist:{buy:1,sell:1,net:0},arcane:{available,removed},inactive},null,2));
} finally {
  h.m.dispose();
}
