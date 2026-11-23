import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { auditSSOT, loadSSOT } from '../src/ssot.mjs';
import { confirmedLoadout } from '../src/v59-confirmed-loadout.mjs';
import { observeLeaderHits, pulseProfiles } from '../src/v59-boss-pulse-study.mjs';
import { authorizeFirstBoss, checkFirstBossPackage, checkNaturalEntry, checkBossResult,
  firstBossSeed, withLockedFirstBossEconomy } from '../src/v59-formal-boss.mjs';
import { GameData } from '../Stronghold-Protocol/server/match/gamedata.js';
import { withHistoricalOperatorResearch } from '../src/v59-research-cards.mjs';
import { selectAvailableRosters, withResearchAurora } from '../src/v59-natural-rosters.mjs';
import {
  buildStrictRoster, buildEconomicReceipt, chooseShopTarget, countGoldens,
  shouldUpgrade, canSpendOnGear, maxRefreshes, canAffordRefresh, formalAdmission, visibleName,
} from '../src/v56-economy-policy.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  'seed-start': { type: 'string', default: '20261119' },
  seeds: { type: 'string', default: '4' },
  'seed-list': { type: 'string' },
  rounds: { type: 'string', default: '30' },
  out: { type: 'string' },
  'bridge-only': { type: 'boolean', default: false },
  'bridge-preserve-egir': { type: 'boolean', default: false },
  'mature-bridge': { type: 'boolean', default: false },
  'reuse-gear': { type: 'boolean', default: false },
  'adaptive-rosters': { type: 'boolean', default: false },
  'adapt-layout': { type: 'boolean', default: false },
  'research-choice': { type: 'string', multiple: true, default: [] },
  'approved-loadouts': { type: 'boolean', default: false },
  'boss-preview': { type: 'boolean', default: false },
  'strict-300': { type: 'boolean', default: false },
  'approval-probe': { type: 'boolean', default: false },
  'historical-operators': { type: 'boolean', default: false },
  acceptance: { type:'string' },
  approval: { type:'string' },
  'upper-study':{ type:'boolean',default:false },
  'reserved-out':{ type:'boolean',default:false },
  'locked-economy':{ type:'boolean',default:false },
} });
const seedStart = Number(values['seed-start']);
const seeds = Number(values.seeds);
const targetRound = Number(values.rounds);
assert.ok(Number.isSafeInteger(seedStart) && seedStart >= 0 && seedStart + seeds <= 0x100000000, 'Invalid seed range');
assert.ok(Number.isInteger(seeds) && seeds >= 1 && seeds <= 200, 'Expected 1–200 seed pairs');
const seedList = values['seed-list']
  ? values['seed-list'].split(',').map(value => /^\d+$/.test(value) ? Number(value) : NaN)
  : Array.from({ length:seeds }, (_, offset) => seedStart + offset);
assert.ok(seedList.length <= 200 && new Set(seedList).size === seedList.length &&
  seedList.every(seed => Number.isSafeInteger(seed) && seed >= 0 && seed < 0x100000000), 'Invalid seed list');
assert.ok(Number.isInteger(targetRound) && targetRound >= 2 && targetRound <= 50, 'Expected 2–50 rounds');
const researchChoices = new Map();
const routesById = new Map([
  ['legacy_rule_012', '拉特兰'], ['legacy_rule_016', '谢拉格'], ['legacy_rule_017', '谢拉格'],
  ['legacy_rule_022', '阿戈尔'],
  ['legacy_rule_023', '阿戈尔'], ['legacy_rule_013', '拉特兰'],
  ['legacy_rule_024', '叙拉古'], ['legacy_rule_025', '叙拉古'],
]);
for (const id of values['research-choice']) {
  const major = routesById.get(id);
  assert.ok(major && !researchChoices.has(major), 'Expected at most one implemented candidate per major');
  researchChoices.set(major, id);
}
assert.ok(!(researchChoices.size || values['approved-loadouts'] || values['boss-preview'] ||
  values['bridge-preserve-egir'] || values['mature-bridge']) || values['bridge-only'],
  'Optional loadout and boss research needs --bridge-only');
assert.ok(!(values['mature-bridge'] && values['bridge-preserve-egir']), 'Choose one bridge policy');
assert.ok(!values['reuse-gear'] || values['mature-bridge'], '--reuse-gear requires --mature-bridge');
assert.ok(!values['adaptive-rosters'] || values['reuse-gear'], '--adaptive-rosters requires --reuse-gear');
assert.ok(!values['adapt-layout'] || values['adaptive-rosters'], '--adapt-layout requires --adaptive-rosters');
assert.ok(!values['strict-300'] || (values['boss-preview'] && values['adaptive-rosters']),
  '--strict-300 needs natural adaptive rosters and --boss-preview');
assert.ok(!values['approval-probe'] || values['strict-300'], '--approval-probe needs --strict-300');
assert.ok(!values['historical-operators'] || values['adaptive-rosters'], '--historical-operators needs --adaptive-rosters');

const engine = path.join(root, 'Stronghold-Protocol');
const pin = fs.readFileSync(path.join(engine, '.yoshu-source-revision'), 'utf8').trim();
assert.equal(pin, '55f528e9fc4872388360ee85e13eca8594856204');
const ssotAudit = auditSSOT(root);
assert.ok(ssotAudit.ok, JSON.stringify(ssotAudit.errors));
const data = loadSSOT(root);
const lockedNames = new Set(data.cards.cards.map(card => card.name));
const policies = values['bridge-only'] ? [values['adapt-layout'] ? 'mature-bridge-adaptive-layout' : values['adaptive-rosters'] ? 'mature-bridge-adaptive' : values['reuse-gear'] ? 'mature-bridge-reuse-gear' : values['mature-bridge'] ? 'mature-bridge'
  : values['bridge-preserve-egir'] ? 'bridge-preserve-egir' : 'bridge']
  : ['standard', 'efficient'];
const majors = Object.fromEntries(data.covenants.major.map(major => [major.name, major]));
const targets = ['谢拉格', '拉特兰', '叙拉古', '阿戈尔'];
process.env.SP_WEISHU_V54 = '1';
process.env.SP_WEISHU_V57 = '1';
process.env.SP_WEISHU_V58 = '1';
process.env.SP_WEISHU_V58_RESEARCH = '0';
process.env.SP_WEISHU_V59_ROUTES = researchChoices.size || values['adaptive-rosters'] ? 'research' : '';
const loadEngine = file => import(pathToFileURL(path.join(engine, file)));
const { makeMatch, legalTileFor } = await loadEngine('test/match/harness.js');
const { collectViolations } = await loadEngine('server/match/invariants.js');
const { legalTiles, ownerRangeKeys, parseKey, placeClass, tileKey } = await loadEngine('server/match/board.js');
const { planLayout } = await loadEngine('server/match/bot.js');
const { getData, loadData, versionDataDir } = await loadEngine('server/data.js');
const adaptiveData = values['adaptive-rosters'] ? withResearchAurora(getData(),
  loadData(versionDataDir('act1autochess'), { expected:['chess','garrisons'] })) : undefined;
const mode = values.acceptance;
const candidateData = values['historical-operators'] ? withHistoricalOperatorResearch(adaptiveData) : adaptiveData;
const lockedEconomy = Boolean(mode || values['locked-economy']);
assert.ok(!lockedEconomy || candidateData,'Locked economy requires actual candidate roster data');
const rosterData = lockedEconomy ? withLockedFirstBossEconomy(candidateData,data.rules.economy) : candidateData;
assert.ok(!values.approval || mode === 'formal','--approval requires formal acceptance');
assert.ok(!values['upper-study'] || mode === 'trial','Upper curve strictly limited to candidate study');
assert.ok(!values['reserved-out'] || (mode && values.out),'Reserved output is limited to the acceptance wrapper');
let proposal;
let approval;
if (mode) {
  assert.ok(['verify','trial','formal'].includes(mode));
  assert.ok(seedList.length === 1 && seedList[0] === firstBossSeed && targetRound === 50 &&
    !values['boss-preview'] && !values['strict-300'] && !researchChoices.size &&
    values['historical-operators'] && values['approved-loadouts'] && values['adapt-layout'],
  'Acceptance requires the exact natural policy and forbids research substitution');
  const table = JSON.parse(fs.readFileSync(path.join(root,'reports/v59-integration/pending-approval.json'),'utf8'));
  assert.match(table.packages.firstBoss.digest ?? '',/^[0-9a-f]{64}$/,'Versioned proposal digest required');
  proposal = checkFirstBossPackage(table,{ root, data:rosterData, ssot:data });
  if (mode === 'formal') {
    approval = values.approval && JSON.parse(fs.readFileSync(values.approval,'utf8'));
    authorizeFirstBoss(proposal,approval);
  } else if (mode === 'verify') {
    console.log(JSON.stringify({ mode, packageId:proposal.pack.id, digest:proposal.digest,
      classifications:proposal.counts, boss:proposal.baseline.bossId, poolHp:proposal.baseline.poolHp, formalBossTrials:0 }));
    process.exit(0);
  }
}
const out = values.out ? path.resolve(values.out) : fs.mkdtempSync(path.join(root,'results',mode ? 'v59-acceptance-' : 'v59-native-'));
if (values['reserved-out']) assert.equal(fs.readdirSync(out).length,0,'Reserved output must be empty');
else if (values.out) fs.mkdirSync(out,{ recursive:false });
const preferredResearchRoutes = new Map([
  ['炎','legacy_rule_014'], ['萨尔贡','legacy_rule_020'], ['维多利亚','legacy_rule_019'],
  ['卡西米尔','legacy_rule_026'], ['莱塔尼亚','legacy_rule_029'], ['伊比利亚','legacy_rule_031'],
  ['乌萨斯','legacy_rule_033'], ['谢拉格','legacy_rule_016'], ['拉特兰','legacy_rule_013'],
  ['叙拉古','legacy_rule_024'], ['阿戈尔','legacy_rule_023'],
]);

const owned = ps => ps._chessLocations().map(loc => loc.piece);
const pieces = ps => ps._chessLocations().map(({ area, piece }) => ({
  area, uid: piece.uid, id: piece.id, elite: ps.gd.isGolden(piece.id),
  equipment: (piece.items ?? []).map(item => ({ uid: item.uid, id: item.id })),
}));

function waveCoverage(match) {
  const walk = new Map(), air = new Map();
  for (const spawn of match.wave?.spawns ?? []) {
    const route = match.wave.routes?.[spawn.routeIndex];
    if (!route?.start || !route?.end) continue;
    const name = route.start.join(',') + '->' + route.end.join(',');
    const flying = route.motion === 'FLY';
    const tiles = !flying && (match.stage.groundPathsWithDevices?.[name] ?? match.stage.groundPaths?.[name]);
    const weights = flying ? air : walk;
    for (const [row, col] of tiles || [route.start, route.end]) {
      const key = tileKey(row, col);
      weights.set(key, (weights.get(key) ?? 0) + (spawn.count ?? 1));
    }
  }
  return { walk, air };
}

function choosePlacement(match, player, piece, coverage) {
  if (!coverage) {
    const tile = legalTileFor(match, player, piece.id);
    return tile ? { tile, dir: 'RIGHT' } : null;
  }
  const card = player.gd.chess(piece.id);
  const map = player.deployMap();
  let best = null;
  for (const [row, col] of legalTiles(map, placeClass(player, card))) {
    const position = tileKey(row, col);
    if (player.board.has(position)) continue;
    for (const dir of ['RIGHT', 'UP', 'DOWN', 'LEFT']) {
      const range = ownerRangeKeys(card?.rangeGrid, row, col, dir);
      let score = 0;
      if (card?.dmgType === 'heal') {
        for (const key of player.board.keys()) if (range.has(key)) score++;
      } else {
        for (const key of range) score += (coverage.walk.get(key) ?? 0)
          + (card?.canHitFly ? (coverage.air.get(key) ?? 0) : 0);
        if (card?.position === 'MELEE') score += coverage.walk.get(position) ?? 0;
      }
      if (!best || score > best.score) best = { tile: [row, col], dir, score };
    }
  }
  return best;
}

function deploy(match, player, actions, coverage, targets = null) {
  const hand = player._chessLocations().filter(loc => loc.area === 'hand').map(loc => loc.piece);
  if (targets) hand.sort((a, b) => Number(targets.has(player.gd.baseIdOf(b.id))) -
    Number(targets.has(player.gd.baseIdOf(a.id))));
  for (const piece of hand) {
    if (player.deployCount >= player.deployCap) break;
    const placement = choosePlacement(match, player, piece, coverage);
    if (!placement) continue;
    const [row, col] = placement.tile;
    const { dir } = placement;
    if (player.move(piece.uid, { area: 'board', row, col, dir })?.ok) actions.push({ type: 'deploy', uid: piece.uid, row, col, dir });
  }
}

function shop(match, player, roster, policy, actions, equipment, coverage) {
  const round = match.round;
  const reuse = policy !== 'mature-bridge' && policy.startsWith('mature-bridge') && round >= 15;
  const mature = policy.startsWith('mature-bridge') && round >= 15;
  const bridge = policy === 'bridge' || policy.startsWith('mature-bridge') ||
    (policy === 'bridge-preserve-egir' && roster.major !== '阿戈尔');
  const efficient = policy !== 'standard';
  const eligibles = new Set(roster.chosen.map(card => card.id));
  const isTarget = piece => eligibles.has(player.gd.baseIdOf(piece.id));
  const shouldLevel = efficient ? shouldUpgrade(player, round)
    : [2, 4, 6, 8, 10, 12, 14, 16].includes(round)
      && player.shop.level < player.gd.maxShopLevel && player.funds >= player.shop.upgradePrice;
  const write = record => actions.push(record);
  if (shouldLevel && (!bridge || player.deployCount >= Math.min(2, player.deployCap)) &&
      player.levelUp()?.ok) write({ type: 'level', level: player.shop.level });

  function transitionTargets() {
    if (!bridge || player.deployCount < player.deployCap) return;
    for (const { area, piece } of player._chessLocations()) {
      if (area !== 'hand' || !isTarget(piece)) continue;
      const targetDefinition = player.gd.chess(piece.id);
      const nativeElite = player.gd.isGolden(piece.id);
      const onBoard = [...player.board.values()];
      if (onBoard.some(p => player.gd.baseIdOf(p.id) === player.gd.baseIdOf(piece.id))) continue;
      const temporary = onBoard.find(p => !isTarget(p) &&
        (!player.gd.isGolden(p.id) || nativeElite) &&
        placeClass(player, player.gd.chess(p.id)) === placeClass(player, targetDefinition));
      if (temporary && player.sell(temporary.uid)?.ok) {
        write({ type: 'sell', id: temporary.id, uid: temporary.uid, temporary: true });
        deploy(match, player, actions, coverage, eligibles);
      }
    }
  }

  function buyCards() {
    for (let attempt = 0; attempt < 14; attempt++) {
      const held = owned(player);
      let target = chooseShopTarget(player, roster);
      if (bridge && player.deployCount < player.deployCap && player.handSlot('chess') >= 0) {
        const support = player.shop.slots.map((offer, slot) => ({ offer, slot }))
          .filter(({ offer }) => offer?.kind === 'chess' && !offer.sold && player.priceOf(offer) <= player.funds &&
            !eligibles.has(offer.id) && lockedNames.has(visibleName(player.gd.chess(offer.id))) &&
            !held.some(p => p.id === player.gd.goldenIdOf(offer.id)))
          .map(row => {
            const { offer } = row;
            const placement = choosePlacement(match, player, offer, coverage);
            const copies = player.countCopies(offer.id);
            const immediate = !copies && placement && placement.score > 0;
            const price = player.priceOf(offer);
            const score = copies >= 2 ? 200 : immediate ? 100 + Math.min(60, placement.score) - price : 0;
            return { ...row, score };
          })
          .filter(row => row.score > 0).sort((a,b) => b.score-a.score || a.slot-b.slot)[0];
        if (!target && support) target = support;
      }
      if (!target) break;
      deploy(match, player, actions, coverage, bridge ? eligibles : null);
      if (player.handSlot('chess') < 0) {
        const offRoster = player._chessLocations().find(loc => loc.area === 'hand' && !eligibles.has(player.gd.baseIdOf(loc.piece.id)));
        if (!offRoster || !player.sell(offRoster.piece.uid)?.ok) break;
        write({ type: 'sell', uid: offRoster.piece.uid, id: offRoster.piece.id });
      }
      const funds = player.funds;
      const merges = player.stats.merges;
      const before = new Set(owned(player).map(piece => piece.uid));
      if (!player.buy(target.slot)?.ok) break;
      write({ type: 'buy', id: target.offer.id, cost: funds - player.funds,
        ...(bridge ? { temporary: !eligibles.has(target.offer.id), name: visibleName(player.gd.chess(target.offer.id)) } : {}),
        merges: player.stats.merges - merges, newPieces: pieces(player).filter(piece => !before.has(piece.uid)) });
      deploy(match, player, actions, coverage, bridge ? eligibles : null);
      transitionTargets();
    }
  }

  function buyEquipment() {
    const targets = owned(player).filter(piece =>
      eligibles.has(player.gd.baseIdOf(piece.id)) && (!efficient || player.gd.isGolden(piece.id)) && (piece.items?.length ?? 0) < 2);
    if (mature) targets.sort((a, b) => (player.find(b.uid)?.area === 'board') - (player.find(a.uid)?.area === 'board') ||
      (a.items?.length ?? 0) - (b.items?.length ?? 0));
    if (reuse) {
      for (const item of player.itemCards()) {
        const rec = player.gd.item(item.id);
        if (rec?.itemType !== 'EQUIP' || rec.kind?.startsWith('consume_on_equip')) continue;
        for (const target of targets) {
          const used = target.items?.length ?? 0;
          if (used >= Math.min(2, player.gd.equipSlots(target.id)) || !player.equip(item.uid, target.uid)?.ok) continue;
          if (target.items?.some(held => held.uid === item.uid)) {
            const receipt = { id:item.id, itemUid:item.uid, targetUid:target.uid, targetId:target.id, round,
              source:'native-inventory', equippedWithNativeMethod:true };
            equipment.push(receipt);
            write({ type:'equip', ...receipt });
          }
          break;
        }
      }
    }
    if (efficient && !canSpendOnGear(player, roster, round)) return;
    const holder = reuse ? targets.find(target => (target.items?.length ?? 0) < Math.min(2, player.gd.equipSlots(target.id))) : targets[0];
    if (!holder || player.handSlot('item') < 0) return;
    const slot = player.shop.slots.findIndex(offer => offer?.kind === 'item' && !offer.sold
      && player.priceOf(offer) <= player.funds && player.gd.item(offer.id)?.itemType === 'EQUIP'
      && (!mature || !player.gd.item(offer.id)?.kind?.startsWith('consume_on_equip')));
    if (slot < 0) return;
    const { id } = player.shop.slots[slot];
    const itemsBefore = new Set(player.itemCards().map(item => item.uid));
    const funds = player.funds;
    if (!player.buy(slot)?.ok) return;
    const bought = player.itemCards().find(item => item.id === id && !itemsBefore.has(item.uid));
    write({ type: 'buyItem', id, cost: funds - player.funds, uid: bought?.uid ?? null });
    if (bought && player.equip(bought.uid, holder.uid)?.ok) {
      const receipt = { id, itemUid: bought.uid, targetUid: holder.uid, targetId: holder.id, round,
        source: 'native-shop', equippedWithNativeMethod: true };
      equipment.push(receipt);
      write({ type: 'equip', ...receipt });
    }
  }

  function claimPromotion() {
    if (!mature && !(policy === 'mature-bridge-adaptive-layout' && round >= 6)) return;
    for (let i = 0; i < 8; i++) {
      const offer = player.offers[0];
      if (!offer || player.handSlot('chess') < 0) return;
      const held = owned(player);
      const candidates = offer.slots.map((slot, idx) => ({ slot, idx })).filter(({ slot }) =>
        slot?.kind === 'chess' && !slot.sold && eligibles.has(slot.id) &&
        !held.some(piece => piece.id === player.gd.goldenIdOf(slot.id)) && (slot.price ?? 0) <= player.funds);
      candidates.sort((a, b) => player.countCopies(b.slot.id) - player.countCopies(a.slot.id) ||
        player.gd.tierOf(b.slot.id) - player.gd.tierOf(a.slot.id));
      const candidate = candidates[0];
      if (!candidate) return;
      const before = new Set(owned(player).map(piece => piece.uid));
      const funds = player.funds;
      if (!player.pickReward(candidate.idx)?.ok) return;
      write({ type:'reward', id:candidate.slot.id, source:offer.source,
        cost:funds-player.funds, newPieces:pieces(player).filter(piece=>!before.has(piece.uid)) });
      deploy(match, player, actions, coverage, eligibles);
      transitionTargets();
    }
  }

  function fieldOwnedTargetElites() {
    if (!reuse || roster.chosen.length !== 8 || countGoldens(player, roster) !== 8) return;
    const isTargetElite = piece => piece.kind === 'chess' && isTarget(piece) && player.gd.isGolden(piece.id);
    const reserves = player._chessLocations().filter(loc => loc.area === 'hand' && isTargetElite(loc.piece));
    for (const { piece } of reserves) {
      if ([...player.board.values()].some(onField => onField.id === piece.id)) continue;
      const replacements = [...player.board.entries()].filter(([, onField]) => onField.kind === 'chess' && !isTargetElite(onField));
      const swapped = replacements.some(([key, spare]) => {
        const [row, col] = parseKey(key);
        if (!player.move(piece.uid, { area:'board', row, col, dir:spare.dir ?? 'RIGHT' })?.ok) return false;
        write({ type:'swap-target', uid:piece.uid, replacedUid:spare.uid, row, col });
        return true;
      });
      if (swapped) continue;
      const placement = choosePlacement(match, player, piece, coverage);
      const slot = player.handSlot('chess');
      if (!placement || slot < 0 || !replacements.length) continue;
      const [[key, spare]] = replacements;
      const [oldRow, oldCol] = parseKey(key);
      const [row, col] = placement.tile;
      const oldDir = spare.dir ?? 'RIGHT';
      if (!player.move(spare.uid, { area:'hand', idx:slot })?.ok) continue;
      if (player.move(piece.uid, { area:'board', row, col, dir:placement.dir })?.ok) {
        write({ type:'swap-target', uid:piece.uid, replacedUid:spare.uid, row, col });
      } else {
        assert.equal(player.move(spare.uid, { area:'board', row:oldRow, col:oldCol, dir:oldDir }).ok, true);
      }
    }
  }

  deploy(match, player, actions, coverage, bridge ? eligibles : null);
  transitionTargets();
  buyCards();
  claimPromotion();
  buyEquipment();
  const refreshLimit = efficient ? maxRefreshes(round) : (round < 15 ? 4 : 10);
  for (let i = 0; i < refreshLimit && canAffordRefresh(player, roster); i++) {
    const before = player.funds;
    if (!player.refresh()?.ok) break;
    write({ type: 'refresh', cost: before - player.funds });
    buyCards();
    claimPromotion();
    buyEquipment();
  }
  fieldOwnedTargetElites();
  if (policy === 'mature-bridge-adaptive-layout' && round <= 14 && player.deployCount >= 2) {
    const current = [...player.board.values()];
    const chess = current.filter(piece => piece.kind === 'chess');
    const occupied = new Set([...player.board].filter(([, piece]) => piece.kind !== 'chess').map(([key]) => key));
    const plan = planLayout(match, player, chess, undefined, { occupied });
    // Swaps can unlock a blocked plan. Recheck the current position on each pass.
    for (let pass = 0; pass < chess.length; pass++) {
      let moved = false;
      for (const piece of chess) {
        const key = plan.get(piece.uid), dir = plan.dirs.get(piece.uid);
        if (!key || !dir) continue;
        const occupant = player.board.get(key);
        if (occupant === piece && piece.dir === dir) continue;
        if (occupant && occupant !== piece && plan.get(occupant.uid) === key) continue;
        const [row, col] = parseKey(key);
        if (!player.move(piece.uid, { area:'board', row, col, dir })?.ok) continue;
        write({ type:'layout', uid:piece.uid, row, col, dir });
        moved = true;
      }
      if (!moved) break;
    }
  }
}

function observeCombat(match, combats) {
  match.BattleClass = new Proxy(match.BattleClass, {
    construct(target, args, newTarget) {
      const round = match.round;
      const battle = Reflect.construct(target, args, newTarget);
      const nativeResult = battle.result;
      const skills = [], layers = [];
      if (values['adaptive-rosters']) {
        battle.on('skillStart', ({ unit, skill }) => {
          if (unit.side === 'ally' && unit.kind === 'op') skills.push({ time:battle.time, player:unit.ownerId,
            uid:unit.uid, chessId:unit.defId, skill:skill.id });
        }, { priority:-1000 });
        battle.on('layerGain', ({ playerId, bondId, n, reason, source }) => {
          layers.push({ time:battle.time, player:playerId, bondId, proposed:n, reason, uid:source?.uid ?? null });
        }, { priority:-1000 });
      }
      let recorded = false;
      battle.result = function (...resultArgs) {
        const result = nativeResult.apply(this, resultArgs);
        if (!recorded && this.finished) {
          recorded = true;
          combats.push({
            round, kind: args[0]?.kind ?? null, reason: result.reason, seconds: result.time,
            sharedBoss: this.sharedBoss ? { maxHp: this.sharedBoss.maxHp, hpLeft: result.bossHpLeft,
              creditedDamageAtSettlement: Object.fromEntries(this.sharedBoss.byPlayer) } : null,
            errors: result.errors ?? 0,
            ...(values['adaptive-rosters'] ? { skillActivations:skills, layerEvents:layers } : {}),
            ...(this.weishuResearchStats ? { researchRouteEvents: structuredClone(this.weishuResearchStats) } : {}),
            players: Object.fromEntries(Object.entries(result.perPlayer ?? {}).map(([id, stats]) => [id, {
              damage: stats.damageDealt ?? null, bossDamage: stats.bossDamage ?? null,
              ...(values['adaptive-rosters'] ? { settledLayers:stats.layerGains ?? {} } : {}),
              kills: stats.creditedKills ?? null, leaks: stats.leaked?.filter(leak => leak.counted !== false).length ?? null,
              leakTypes: stats.leaked?.filter(leak => leak.counted !== false).reduce((byType, leak) => {
                const row = byType[leak.enemyKey] ??= { count: 0, lpWeight: 0 };
                row.count++;
                row.lpWeight += leak.lpr ?? 1;
                return byType;
              }, {}),
              unitStats: stats.unitStats,
            }])),
          });
        }
        return result;
      };
      return battle;
    },
  });
}

function observeEconomy(match, ledger) {
  const dispatch = match.dispatch;
  match.dispatch = function (player, hook, event, ...rest) {
    if (['onGain','onMerge','onSold','onLayers'].includes(hook)) {
      ledger.push({ round:match.round, player:player.playerId, hook,
        id:event?.piece?.id, uid:event?.piece?.uid, kind:event?.kind ?? event?.piece?.kind,
        source:event?.source, consumed:event?.consumed ? [...event.consumed] : undefined,
        bondId:event?.bondId, from:event?.from, to:event?.to, reason:event?.reason });
    }
    return dispatch.call(this, player, hook, event, ...rest);
  };
}

function previewBoss(match, seats, admission, normalize = null, acceptedProfile = null) {
  const sourceRound = match.round;
  if (match.phase !== 'PREP' || match.alivePlayers().length !== 4) {
    return { status: 'BLOCKED', sourceRound, reason: 'four living seats at natural PREP required' };
  }
  // Replay the default final-assault scenario with the actual same-Match boards and economy.
  // The preview is terminal for this study Match, so the natural progression evidence is captured first.
  const naturalGameData = match.gd;
  const scenarioRound = acceptedProfile?.scenarioRound ?? naturalGameData.bossRound;
  assert.ok(Number.isInteger(scenarioRound) && scenarioRound > 0, 'Missing final assault round');
  match.round = scenarioRound;
  match.bossPairs = null;
  match.bossWaves = null;
  const newBattle = match.newBattle;
  const battleInputs = [];
  if (normalize || acceptedProfile) {
    match.newBattle = function (opts) {
      if (!normalize) {
        battleInputs.push({ fieldId:opts.fieldId, players:structuredClone(opts.players), enemyScale:opts.flags.enemyScale });
        return newBattle.call(this,opts);
      }
      const players = opts.players.map(input => {
        const copy = structuredClone(input);
        const bondId = normalize.get(input.playerId);
        const bond = copy.bonds[bondId];
        assert.ok(bond?.active && bond.layers >= 300, 'Natural input does not meet 300 layers: ' + input.playerId);
        assert.ok(copy.weishuResearchRoutes?.some(route => route.bondId === bondId), 'No naturally selected route');
        const before = bond.layers;
        bond.layers = 300;
        assert.equal(input.bonds[bondId].layers, before);
        return copy;
      });
      battleInputs.push({ fieldId:opts.fieldId, players:structuredClone(players) });
      return newBattle.call(this, { ...opts, players });
    };
  }
  try {
    if (acceptedProfile) match.gd = new GameData(match.data,'mode_multi_abyss');
    match.startFinalAssault(false);
  } finally {
    match.gd = naturalGameData;
    if (normalize || acceptedProfile) match.newBattle = newBattle;
  }
  const fields = match.fields;
  const pool = match.bossPool;
  const runner = match.runner;
  assert.equal(fields.length, 2);
  assert.ok(fields.every(field => field.battle.sharedBoss === pool));
  const bossHits = [];
  const bossSkills = [];
  const hitCaps = [];
  const pulseLedger = [];
  for (const field of fields) {
    field.battle.on('hpChanged', event => {
      if (event.target?.side !== 'enemy' || !event.target.isBoss || !(event.hpRemoved > 0)) return;
      bossHits.push({ seconds:field.battle.time, field:field.fieldId, target:event.target.defId,
        player:event.credit?.side === 'ally' ? event.credit.ownerId : null, operator:event.credit?.defId ?? null,
        kind:event.kind, type:event.dmg?.type ?? null, amount:event.hpRemoved, tags:event.dmg?.tags ?? [] });
    });
    field.battle.on('skillStart', ({ unit, skill }) => {
      if (unit.side === 'ally' && unit.kind === 'op') bossSkills.push({ seconds:field.battle.time,
        field:field.fieldId, player:unit.ownerId, uid:unit.uid, operator:unit.defId, skill:skill.id });
    });
    if (normalize || acceptedProfile) {
      const fx = field.battle.fx;
      field.battle.fx = function (kind, info) {
        if (kind === 'hitCap') hitCaps.push({ seconds:this.time, field:field.fieldId, ...info });
        return fx.call(this, kind, info);
      };
      if (values['approval-probe']) {
        pulseLedger.push(observeLeaderHits(field.battle, { profile:'lower', layers:300, collectPulses:true }));
      }
    }
  }
  const timeline = [{ gameSeconds:0, hp:pool.hp, teamLp:match.teamLp, byPlayer:{} }];
  while (runner.time < 60 && fields.some(field => field.live)) {
    const previousHp = pool.hp;
    const previousLp = match.teamLp;
    runner._tick();
    if (pool.hp !== previousHp || match.teamLp !== previousLp || runner.ticks % 30 === 0) {
      timeline.push({ gameSeconds:runner.time, hp:pool.hp, teamLp:match.teamLp,
        byPlayer:Object.fromEntries(pool.byPlayer) });
    }
  }
  const allFieldsFinished = fields.every(field => !field.live && field.battle.finished);
  if (acceptedProfile && allFieldsFinished) runner._checkDone();
  runner.stop();
  const endState = pool.hp === 0 && allFieldsFinished && runner.done ? 'NATIVE_CLEAR' :
    match.teamLp <= 0 ? 'TEAM_DEFEAT' : runner.time >= 60 ? 'WINDOW_ELAPSED' : 'EARLY_END';
  const damage = pool.maxHp - pool.hp;
  const totalHpChanged = bossHits.reduce((sum, hit) => sum + hit.amount, 0);
  assert.ok(Math.abs(totalHpChanged - damage) < 0.01, 'Boss event ledger does not reconcile to shared pool');
  return { status: normalize ? 'RESEARCH_EXACT_300' : acceptedProfile ? 'NATURAL_ABYSS' : 'RESEARCH',
    sourceRound, scenarioRound, boss: match.bossId,
    seconds: runner.time, requestedSeconds: 60, maxHp: pool.maxHp, hpLeft: pool.hp, damage,
    share: damage / pool.maxHp, thresholdMet: damage >= pool.maxHp * 0.25,
    accepted: false, admission, seats, teamLpEnd: match.teamLp, timeline, bossHits, bossSkills,
    ...(acceptedProfile ? { endState, runnerCrashes:runner.crashes, settledPlayers:match.lastResults.size,
      matchErrors:match.errorCount } : {}),
    creditedBySeat: Object.fromEntries(pool.byPlayer),
    ...(normalize || acceptedProfile ? { battleInputs, hitCaps, hpLedgerTotal:totalHpChanged } : {}),
    ...(pulseLedger.length ? { approvalCandidate:'eternal-lower', pulseLedger } : {}),
    fields: fields.map(field => ({ id: field.fieldId, players: field.players,
      errors: field.battle.errorCount, researchRouteEvents: field.battle.weishuResearchStats ?? {},
      elapsed: field.battle.time, operatorLoadouts: field.battle.allyUnits.filter(unit => unit.kind === 'op')
        .map(unit => ({ playerId: unit.ownerId, uid: unit.uid, chessId: unit.defId, name: unit.name,
          skillId: unit.def?.skill?.id ?? null, moduleId: unit.def?.loadout?.moduleId ?? null,
          standIn: unit.def?.loadout?.standIn === true })) })),
  };
}

function run(seed, policy) {
  const harness = makeMatch({ mode: 'coop', difficulty: 'NORMAL', humans: 4, bots: 0, seed,
    data:rosterData, fake: false, clientCombat: false, instant: true, botRehearsal: 0, captureFrames: false });
  const match = harness.m;
  const rounds = [], combats = [], economyEvents = [], equipmentByPlayer = new Map(), actionsByPlayer = new Map();
  let natural;
  try {
    assert.ok(match._v54 && match._v58Routes, 'Fixed engine is missing the existing custom hooks');
    if (proposal) {
      const newBattle = match.newBattle;
      match.newBattle = function (opts, options) {
        if (opts.kind !== 'boss' && opts.kind !== 'hidden') return newBattle.call(this,opts,options);
        const curve = values['upper-study'] ? pulseProfiles.upper : proposal.eternal;
        return newBattle.call(this,{ ...opts, flags:{ ...opts.flags,weishuEternalLeaderCurve:curve } },options);
      };
    }
    observeCombat(match, combats);
    if (values['adaptive-rosters']) observeEconomy(match, economyEvents);
    harness.start();
    const selectedLoadouts = {};
    const cohort = rosterData ? selectAvailableRosters(match, majors, data.rules, targets) : null;
    if (values['approved-loadouts']) {
      assert.ok(harness.drive(() => match.phase === 'INFO_CHECK'), 'Loadout window unavailable');
      const ids = Object.keys(match.gd.raw.chess);
      const entries = confirmedLoadout(match.gd, ids, data.rules.kjerag);
      for (const [i, player] of match.order.entries()) {
        if ((cohort?.selected[i]?.major ?? targets[i]) !== '谢拉格') continue;
        assert.ok(Object.keys(entries).length, 'No exact approved loadout available in native Match');
        assert.equal(match.setLoadout(player.playerId, entries).ok, true);
        selectedLoadouts[player.playerId] = entries;
      }
    }
    let rosterByPlayer;
    for (let round = 1; round <= targetRound; round++) {
      const reached = harness.drive(() => Boolean(harness.ended) || (match.round === round && match.phase === 'PREP'), { maxSteps: 600000 });
      assert.ok(reached, 'Native flow stalled at ' + match.phase + ' R' + match.round);
      if (harness.ended) break;
      rosterByPlayer ??= new Map(match.order.map((player, i) => [player.playerId,
        cohort?.selected[i] ?? buildStrictRoster(match.gd, match.pool, targets[i], majors, data.rules)]));
      const coverage = policy === 'standard' ? null : waveCoverage(match);
      for (const player of match.order) {
        const id = player.playerId, roster = rosterByPlayer.get(id);
        const actions = [];
        if (!equipmentByPlayer.has(id)) equipmentByPlayer.set(id, []);
        if (!actionsByPlayer.has(id)) actionsByPlayer.set(id, []);
        const beforeFunds = player.funds;
        if (player.alive) {
          shop(match, player, roster, policy, actions, equipmentByPlayer.get(id), coverage);
          const routeId = researchChoices.get(roster.major) ?? (cohort ? preferredResearchRoutes.get(roster.major) : null);
          if (routeId &&
              match._v58Routes.view(id).find(row => row.major === roster.major)?.routes.some(row => row.id === routeId && row.selectable)) {
            const outcome = match.handle(id, { t: 'g.weishu.route', routeId });
            assert.equal(outcome.ok, true, JSON.stringify(outcome));
            actions.push({ type: 'route', id: routeId, research: true,
              layers: match._v58Routes.view(id).find(row => row.major === roster.major)?.layers });
          }
        }
        actionsByPlayer.get(id).push(...actions.map(action => ({ ...action, round })));
        rounds.push({ round, player: id, major: roster.major, alive: player.alive, lp: player.lp, funds: player.funds,
          shopLevel: player.shop.level, eliteTargets: countGoldens(player, roster), layers: { ...player.layers },
          ...(cohort ? { beforeFunds, nativeBond:roster.bondId ? player.bonds[roster.bondId] : null } : {}),
          routes: match._v58Routes.view(id).filter(row => row.chosen).map(row => row.chosen),
          lineup: pieces(player), actions });
      }
      assert.deepEqual(collectViolations(match), [], 'Native stock invariant at R' + round);
    }
    const audit = match._v54.audit();
    assert.ok(audit.stats.nativeServerConstructed > 0 && combats.length > 0, 'No native Battle settlement');
    assert.equal(audit.stats.fakeServerConstructed + audit.stats.fakeResultCalls + audit.stats.otherServerConstructed, 0);
    assert.equal(match.errorCount + audit.stats.errors + combats.reduce((total, battle) => total + battle.errors, 0), 0);
    const receipts = match.order.map(player => {
      const id = player.playerId;
      const receipt = buildEconomicReceipt(player, rosterByPlayer.get(id), {
        seed, round: match.round, transactions: actionsByPlayer.get(id), legalItems: equipmentByPlayer.get(id),
      });
      const deployed = new Set([...player.board.values()].filter(piece => piece.kind === 'chess').map(piece => piece.uid));
      const targetEliteOnBoard = receipt.roster.filter(card => card.goldenUids.some(uid => deployed.has(uid))).length;
      const proven = new Set(receipt.legalItems.map(item => item.itemUid));
      const worn = receipt.roster.flatMap(card => card.equipment)
        .filter(holder => deployed.has(holder.uid)).flatMap(holder => holder.items);
      const equipmentProven = worn.length === 16 && worn.every(item => proven.has(item.uid));
      const locked = data.rules.kjerag;
      const loadoutChecks = receipt.major === '谢拉格' ? player.battleInput().units.filter(unit => deployed.has(unit.uid))
        .map(unit => {
          const card = player.gd.chess(unit.chessId), name = visibleName(card);
          const skill = card?.skills?.find(record => record.index === unit.skillIndex)?.skillId ?? null;
          const module = unit.moduleId ?? null;
          return { uid:unit.uid, name, skill, module, approved:!unit.standIn && card?.isGolden &&
            locked.squad.includes(name) && skill === locked.skills[name] && module === locked.modules[name] };
        }) : [];
      const modulesVerified = loadoutChecks.length === 8 && loadoutChecks.every(row => row.approved);
      return { ...receipt, deployedCount:deployed.size, targetEliteOnBoard, targetEliteGearOnBoard:worn.length,
        allModulesVerified:modulesVerified, loadoutChecks, equipmentProven,
        admission: formalAdmission({ ...receipt, targetElite:targetEliteOnBoard, targetEliteGear:worn.length }, {
        allEquipmentProven:equipmentProven, modulesVerified,
      }) };
    });
    natural = { seed, policy, executionPassed: true, reachedPrep: rounds.at(-1)?.round ?? 0, phase: match.phase,
      ...(lockedEconomy ? { economyProfile:'V5.0_LOCKED' } : {}),
      ...(cohort ? { cohort, economyEvents, researchStock:'exact first-season Aurora pair', disabledBonds:match.disabledBonds } : {}),
      ...(values['historical-operators'] ? { historicalOperators:['char_4116_blkkgt','char_437_mizuki','char_1045_svash2'] } : {}),
      outcome: harness.ended ?? null, reachedTarget: rounds.at(-1)?.round === targetRound,
      endlessStarted: audit.endlessStarted, battleCounters: audit.stats, rounds, combats, receipts,
      formalBossTrials: 0, formalBossAccepted: 0, selectedLoadouts };
    if (values['boss-preview'] || proposal) {
      const seats = match.order.map(p => {
        const { units, weishuResearchRoutes } = p.battleInput();
        return { playerId: p.playerId, lp: p.lp, units, researchRoutes: weishuResearchRoutes ?? [],
          ...(proposal ? { majorLayers:receipts.find(row => row.player === p.playerId).majorLayers } : {}) };
      });
      const actualLayers = values['strict-300'] ? match.order.map(p => structuredClone(p.layers)) : null;
      const normalize = values['strict-300'] ? new Map(receipts.map(row => [row.player, row.majorLayerBondId])) : null;
      if (proposal) {
        checkNaturalEntry(proposal,match,receipts,seats,rounds,economyEvents);
        natural.formalBossTrials = mode === 'formal' ? 1 : 0;
        natural.bossAcceptance = previewBoss(match,seats,[],null,proposal.baseline);
        const verdict = checkBossResult(proposal,natural.bossAcceptance);
        natural.bossAcceptance = { ...natural.bossAcceptance,...verdict, mode, digest:proposal.digest,
          curve:values['upper-study'] ? 'upper-study' : 'proposal', approvalReference:approval?.reference ?? null,
          approvalIdsValidated:approval?.approvedIds.length ?? 0, accepted:false };
      } else natural.bossPreview = previewBoss(match, seats, receipts.map(row => row.admission), normalize);
      if (actualLayers) {
        assert.ok(isDeepStrictEqual(match.order.map(p => p.layers), actualLayers), 'Research changed the natural layer ledger');
        natural.bossPreview.normalized = receipts.map(row => ({ player:row.player, major:row.major,
          bondId:row.majorLayerBondId, actual:row.majorLayers, research:300 }));
      }
      assert.equal(natural.bossPreview?.fields?.reduce((n, field) => n + field.errors, 0) ?? 0, 0);
    }
    return natural;
  } catch (error) {
    return { seed, policy, rounds, combats, ...natural, executionPassed: false, error: error.stack };
  } finally {
    match.dispose();
  }
}

const summary = [];
for (const seed of seedList) {
  for (const policy of policies) {
    const result = run(seed, policy);
    fs.writeFileSync(path.join(out, seed + '-' + policy + '.json'), JSON.stringify(result, null, 2) + '\n');
    const row = { seed, policy, passed: result.executionPassed, reachedPrep: result.reachedPrep ?? 0,
      reachedTarget: result.reachedTarget ?? false, ended: Boolean(result.outcome), nativeSettlements: result.combats.length,
      endlessStarted: result.endlessStarted ?? false, formalBossTrials: result.formalBossTrials ?? 0,
      bossGatePassed:result.bossAcceptance?.passed ?? null,
      formalBossAccepted:result.formalBossAccepted ?? 0, error: result.error };
    summary.push(row);
    console.log(JSON.stringify(row));
  }
}
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({
  schema: 'weishu.v59.p1.native-paired/1', pin, targetRound, policies,
  engine: 'native Match + native server Battle', browserTest: false,
  approvalScope: mode === 'formal' ? 'FORMAL_NATURAL_ABYSS' : mode === 'trial' ? 'CANDIDATE_NATURAL_ABYSS'
    : values['strict-300'] ? 'RESEARCH_EXACT_300' : 'RESEARCH',
  ...(researchChoices.size ? { researchRoutes: [...researchChoices.values()] } : {}),
  formalBossAccepted: summary.reduce((total,row) => total + row.formalBossAccepted,0), summary,
}, null, 2) + '\n');
console.log(out);
if (summary.some(row => !row.passed || mode && !row.bossGatePassed)) process.exitCode = 1;
