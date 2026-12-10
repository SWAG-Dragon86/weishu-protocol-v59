import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { engine, engineFolder, candidateDigest, root, prepareRc1, traitRedesign, traitDigest, rc3Balance, rc3Convergence } from './prepare-v59-rc1.mjs';
import { rcDigest } from '../src/v59-rc1-data.mjs';
import { adaptTraitNaturalSource } from './v59-trait-natural-source.mjs';

const [mode,...commandArgs]=process.argv.slice(2);
const auditArg=commandArgs.find(arg=>arg.startsWith('--rc2-policy='));
const rc2Policy=auditArg?.split('=')[1]??(traitRedesign&&mode==='natural'?'transition':undefined);
assert.ok(!auditArg || (mode==='natural' && ['fixed','transition'].includes(rc2Policy)));
const args=commandArgs.filter(arg=>arg!==auditArg && !['--rc2-final','--trait-v12','--rc3-final-balance','--rc3-calibration','--rc3-convergence','--rc3-playtest','--rc3-human-playtest','--rc3-pilot'].includes(arg));
assert.ok(['prepare','natural','routes','marginal','browser','browser-combat','browser-market','verify'].includes(mode),
  'Choose prepare, natural, routes, marginal, browser, browser-combat, browser-market or verify');
function readManifest() {
  const built=JSON.parse(fs.readFileSync(path.join(engine,'rc1-build.json'),'utf8'));
  assert.equal(built.rcDigest,rcDigest,'Rebuild after changes to RC1 source data');
  assert.equal(built.candidateDigest??null,candidateDigest,'Build the requested numeric profile before running it');
  assert.equal(built.traitDigest??null,traitDigest,'Build the requested trait profile before running it');
  for(const [file,hash] of Object.entries(built.sha256)) {
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(engine,file))).digest('hex'),hash,file);
  }
  assert.deepEqual(built.counts,{operators:traitRedesign?123:122,covenants:11,routes:22});
  return built;
}
if (mode==='prepare') {
  console.log(JSON.stringify(prepareRc1()));
} else if(mode==='verify') {
  console.log(JSON.stringify(readManifest()));
} else {
  if (traitRedesign && mode==='natural' && !args.some(arg=>arg==='--research-roster'||arg.startsWith('--research-roster='))) {
    args.push('--research-roster=role-layout');
  }
  const manifest=readManifest();
  const files={natural:'run-v59-native-paired.mjs',routes:'run-v59-combat-matrix.mjs',marginal:'run-v59-combat-matrix.mjs',
    browser:'run-v59-browser-coop.mjs','browser-combat':'run-v59-final-browser.mjs','browser-market':'run-v59-browser-route-choices.mjs'};
  const relative='运行环境/'+engineFolder;
  const parent=path.join(root,'scripts');
  let code=fs.readFileSync(path.join(parent,files[mode]),'utf8').replaceAll('\r\n','\n');
  if(traitRedesign&&mode==='natural')code=adaptTraitNaturalSource(code);
  code=code.replaceAll('../Stronghold-Protocol/', '../'+relative+'/')
    .replaceAll("path.join(root, 'Stronghold-Protocol')","path.join(root,'"+relative+"')");
  if(mode==='natural') {
    if(rc3Balance)code=code.replace(/const routesById = new Map\(\[[\s\S]*?\n\]\);/,
      "const routesById = new Map(JSON.parse(fs.readFileSync(path.join(root,'data/routes.json'),'utf8')).routes.map(r=>[r.id,r.covenant]));");
    code=code.replace("import { GameData }","import { abyssBossProfile } from '../src/v59-formal-boss.mjs';\n"+
      "import { observeRc1Funds } from '../src/v59-rc1-economy.mjs';\nimport { GameData }")
      .replace("const targets = ['谢拉格', '拉特兰', '叙拉古', '阿戈尔'];",
        "const targets = JSON.parse(process.env.WEISHU_RC1_TARGETS ?? '[\"谢拉格\",\"萨尔贡\",\"卡西米尔\",\"阿戈尔\"]');")
      .replace(/const adaptiveData = values\['adaptive-rosters'\] \? withResearchAurora\(getData\(\),[\s\S]*?\) : undefined;/,
        "const adaptiveData = getData();")
      .replace("const candidateData = values['historical-operators'] ? withHistoricalOperatorResearch(adaptiveData) : adaptiveData;",
        "const candidateData = adaptiveData;")
      .replace("const lockedEconomy = Boolean(mode || values['locked-economy']);","const lockedEconomy = true;")
      .replace("if (mode) {","assert.ok(!mode,'Use the independent RC1 admission report. The 190-field acceptance belongs to V5.9.');\nif (mode) {")
      .replace("    harness.start();","    const readFunds = observeRc1Funds(match);\n    harness.start();")
      .replace("natural = { seed, policy, executionPassed: true,",
        "natural = { seed, policy, executionPassed: true, moneyLedger:readFunds(), rc1Digest:rosterData.config.weishuRC1.digest, candidateDigest:rosterData.config.weishuRC1.candidateDigest??null, traitDigest:rosterData.config.weishuTraitV12?.digest??null,")
      .replace("previewBoss(match, seats, receipts.map(row => row.admission), normalize);",
        "previewBoss(match, seats, receipts.map(row => row.admission), normalize, abyssBossProfile(rosterData,'boss_5',14));")
      .replace("bossPairs = null;","bossPairs = null;\n  match.bossId = 'boss_5';")
      .replace("approvalScope: mode === 'formal' ?","rc1Digest:rosterData.config.weishuRC1.digest, candidateDigest:rosterData.config.weishuRC1.candidateDigest??null, traitDigest:rosterData.config.weishuTraitV12?.digest??null, approvalScope: mode === 'formal' ?");
    if(candidateDigest)code=code
      .replace("const outcome = match.handle(id, { t: 'g.weishu.route', routeId });",
        "const outcome = match.handle(id, { t: 'g.weishu.route', routeId, ...(routeId==='legacy_rule_015'?{blessing:"+
        (rc3Balance?"(process.env.WEISHU_RC3_YAN_BLESSING ?? 'martial')":"'martial'")+"}:{}) });")
      .replace("      const replacements = [...player.board.entries()].filter(([, onField]) => onField.kind === 'chess' && !isTargetElite(onField));",
        `      const canReplaceDuplicate = countGoldens(player, roster) === 8;
      const represented = new Set();
      const replacements = [...player.board.entries()].filter(([, onField]) => {
        if (onField.kind !== 'chess') return false;
        if (!isTargetElite(onField)) return true;
        if (canReplaceDuplicate && represented.has(onField.id)) return true;
        represented.add(onField.id);
        return false;
      });`);
    assert.ok(code.includes("const adaptiveData = getData();"));
    if (rc2Policy) {
      code="import { observeRc2Economy, useRc2Transition, pickRc2Support } from './v59-rc2-economy.mjs';\n"+
        "const rc2Profile="+JSON.stringify(candidateDigest&&rc2Policy==='transition'?'transition-final':rc2Policy)+";\n"+code
        .replace("const readFunds = observeRc1Funds(match);","const readFunds = observeRc1Funds(match);\n    const readShopAudit = observeRc2Economy(match,rc2Profile);")
        .replace("moneyLedger:readFunds(),","moneyLedger:readFunds(), rc2ShopAudit:readShopAudit(),")
        .replace("  const shouldLevel = efficient", "  const transition = useRc2Transition(rc2Profile,roster);\n  const shouldLevel = efficient")
        .replace("  if (shouldLevel && (!bridge || player.deployCount >= Math.min(2, player.deployCap)) &&",
          "  if (shouldLevel && (!bridge || player.deployCount >= Math.min(transition && round < 15 ? 3 : 2, player.deployCap)) &&")
        .replace("      if (!target) break;","      if (!target && transition) target=pickRc2Support(player,roster,piece=>choosePlacement(match,player,piece,coverage),held);\n      if (!target) break;")
        .replace("    if (!reuse || roster.chosen.length !== 8 || countGoldens(player, roster) !== 8) return;",
          "    if (!reuse || roster.chosen.length !== 8 || (!transition && "+
          (traitRedesign?"!roleBased && ":"")+"countGoldens(player, roster) !== 8)) return;")
        .replace("if (policy === 'mature-bridge-adaptive-layout' && round <= 14 && player.deployCount >= 2)",
          "if (policy === 'mature-bridge-adaptive-layout' && (round <= 14 || transition"+
          (traitRedesign?" || rosterStrategy === 'role-layout'":"")+") && player.deployCount >= 2)")
        .replace("          shop(match, player", "          const prepStart=performance.now();\n          shop(match, player")
        .replace("          const routeId = researchChoices", "          actions.push({type:'prep-compute',wallMs:performance.now()-prepStart});\n          const routeId = researchChoices");
      assert.ok(code.includes('rc2ShopAudit:readShopAudit()'));
    }
  }
  if(rc3Convergence&&mode==='natural'){
    const install="    if (values['adaptive-rosters']) observeEconomy(match, economyEvents);";
    assert.ok(code.includes(install));
    code="import { observeNativeEquipmentReturns } from '../src/v59-rc1-economy.mjs';\n"+code.replace(install,
      install+"\n    observeNativeEquipmentReturns(match, economyEvents);");
  }
  if(mode==='routes' || mode==='marginal') {
    code=code.replace("const regulation = loadData(versionDataDir('act3autochess@V3_1'), { expected:[] });",
      "const regulation = getData();")
      .replace("bundles.set(regulationId + '-research', withResearchCards(regulation));","bundles.set(regulationId + '-research', regulation);")
      .replace("checkpoints:[199,200,2001,2200,4000]",
        "checkpoints:[199,200,300,1001,1600,2200,3000,10000]")
      .replace("const layers = [200, 300, 1001, 1600];","const layers = [200,300,1001,1600,3000,10000];")
      .replace("'Stronghold-Protocol/.yoshu-source-revision'", "'"+relative+"/.yoshu-source-revision'")
      .replace("status:'RESEARCH_ONLY', seconds:60","status:'RC1_CANDIDATE', rc1Digest:getData().config.weishuRC1.digest, seconds:60")
      .replace("profileType:'RESEARCH_ONE_SEAT_MATCHED_BATTLE', researchParameters:route.id === 'legacy_rule_016' ? pulseProfiles.lower :\n"+
        "        { ...researchRouteCoefficients[route.id],...researchRouteSettings[route.id] },",
        "profileType:'RC1_ONE_SEAT_MATCHED_BATTLE', researchParameters:bundle.config.weishuRC1.routes[route.id],")
      .replace("const curves = Object.entries(pulseProfiles).map(([id,config]) => ({ id, ...config }));",
        "const curves = [{ id:'rc1-unbounded', ...bundle.config.weishuRC1.routes[route] }];")
      .replace("return [300,1200,1600].flatMap", "return [200,300,1001,1600,3000,10000].flatMap")
      .replace("const pulse = curve.cap ? Math.min(curve.cap, curve.base + (bondLayers - 200) * curve.perLayer) : null;",
        "const pulse = curve.base + (bondLayers - 200) * curve.perLayer;")
      .replace("return { route, curve, layers:bondLayers, pulse, trace, result };",
        "assert.ok(trace.pulses.length > 0, 'Missing native Eternal hits');\n"+
        "    assert.ok(trace.pulses.every(row=>!row.cancellation), 'An RC1 Eternal hit was rejected');\n"+
        "    return { route, curve, layers:bondLayers, pulse, trace, result };");
    if(traitRedesign)code=code.replace("status:'RC1_CANDIDATE', rc1Digest:getData().config.weishuRC1.digest, seconds:60",
      "status:'TRAIT_V12_RESEARCH_ONLY', rc1Digest:getData().config.weishuRC1.digest, traitDigest:getData().config.weishuTraitV12.digest, seconds:60");
  }
  if (mode==='routes' && args.includes('--focused-only')) {
    code="import { measureRc1Gear } from './measure-v59-rc1-marginal.mjs';\n"+code
      .replace("  if (focusedOnly) fs.writeFileSync(",
        "  if (focusedOnly) fs.writeFileSync(path.join(out,'rc1-gear.json'),JSON.stringify({ pin, rows:"+
        "measureRc1Gear({records:ssot.routes.routes,sourceForRoute,profiles,runTrial}) },null,2)+'\\n');\n"+
        "  if (focusedOnly) fs.writeFileSync(");
  }
  if (mode==='marginal') {
    const reports = args.includes('--next')?'v59-rc1-next':'v59-rc1';
    code="import { measureRc1Marginal } from './measure-v59-rc1-marginal.mjs';\n"+code
      .replace("const standard = !focusedOnly", "const standard = false && !focusedOnly")
      .replace("damage:unit.stats.dmg, healed:unit.stats.heal", "damage:unit.stats.dmg, taken:unit.stats.taken, healed:unit.stats.heal")
      .replace("try {\n  if (wantsRoutes)",
        "try {\n  const observed=JSON.parse(fs.readFileSync(path.join(root,'reports/"+reports+"/growth-and-route-summary.json'),'utf8'));\n"+
        "  const marginal=measureRc1Marginal({observed,records:ssot.routes.routes,sourceForRoute,profiles,runTrial});\n"+
        "  fs.writeFileSync(path.join(out,'rc1-marginal.json'),JSON.stringify(marginal,null,2)+'\\n');\n  if (wantsRoutes)");
  }
  if(mode==='browser') {
    code=code.replace("SP_ASSET_INDEX: '0', SP_STUDIO", "SP_WEISHU_V59_ROUTES:'research', SP_VERSION_DEFAULT:'act2autochess', SP_VERSIONS:'act2autochess', SP_ASSET_INDEX: '0', SP_STUDIO")
      .replace("const report = { schema:", "const report = { rc1Digest:'"+manifest.rcDigest+"', traitDigest:"+JSON.stringify(traitDigest)+", schema:");
  }
  if(mode==='browser-combat') {
    code=code.replace("const report = { pin,", "const report = { pin, rc1Digest:'"+manifest.rcDigest+"', candidateDigest:"+JSON.stringify(candidateDigest)+", traitDigest:"+JSON.stringify(traitDigest)+",");
  }
  if(mode==='browser-market'){
    code=code.replace("const study = { pin,", "const study = { pin, candidateDigest:"+JSON.stringify(candidateDigest)+",");
  }
  const script=path.join(parent,'.rc1-exec-'+mode+'-'+process.pid+'.mjs');
  fs.writeFileSync(script,code,{flag:'wx'});
  try {
    const defaults=mode==='natural'?['--seed-list','20261124,20261126,20261127,20261134','--rounds','50','--bridge-only',
      '--mature-bridge','--reuse-gear','--adaptive-rosters','--adapt-layout','--boss-preview','--approved-loadouts']:
      mode==='routes'&&args.includes('--role-value')?(args.includes('--route-endurance')?[]:['--route-acceptance']):
      mode==='routes'&&!args.includes('--eternal-probe')?['--route-endurance']:
      mode==='browser-combat'&&!args.includes('--closing-routes')?['--snapshot-states']:
      mode==='browser-market'?['--market-only','--replacement','--server-frames']:[];
    const run=spawnSync(process.execPath,[script,...defaults,...args],{cwd:root,stdio:'inherit'});
    if(run.error)throw run.error;
    process.exitCode=run.status ?? 1;
  } finally { fs.unlinkSync(script); }
}
