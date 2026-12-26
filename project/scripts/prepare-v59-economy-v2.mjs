import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { applyEconomyV2 } from '../rc3/economy-v2.mjs';
import { installHumanLocalization } from '../rc3/human-localization.mjs';
const root = path.resolve(import.meta.dirname, '..');
const runtime = path.join(root, '运行环境');
const source = path.join(runtime, 'v59-rc3-human-playtest-engine/v59-trait-v12-engine');
const destination = path.join(runtime, 'v59-economy-v2-engine');
const reports = path.join(root, 'reports/v59-economy-v2');
const read = file => JSON.parse(fs.readFileSync(path.join(source, file), 'utf8'));
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const baseline = read('rc1-build.json');
assert.equal(baseline.pin, '55f528e9fc4872388360ee85e13eca8594856204');
for (const [file, digest] of Object.entries(baseline.sha256)) assert.equal(hash(path.join(source, file)), digest, file);
const old = read('data/config.json');
const config = applyEconomyV2(old, read('data/chess.json'));
fs.mkdirSync(destination, {recursive:true});
for (const folder of ['server','shared','data','public','packs','schemas','tools','docs','plugins','test','node_modules']) {
  fs.cpSync(path.join(source,folder),path.join(destination,folder),{recursive:true,filter:file=>!['.git','.cache','.studio-key','out'].includes(path.basename(file))});
}
for (const file of ['package.json','package-lock.json','.yoshu-source-revision','CHANGELOG.md']) fs.copyFileSync(path.join(source,file),path.join(destination,file));
fs.writeFileSync(path.join(destination,'data/config.json'), JSON.stringify(config));
const matchFile = path.join(destination,'server/match/Match.js');
const matchSource = fs.readFileSync(matchFile,'utf8');
const oldInstall = "if (process.env.SP_WEISHU_V54 === '1' || opts.rules?.weishuV54 === true) installWeishuV54(this);";
assert.ok(matchSource.includes(oldInstall));
fs.writeFileSync(matchFile,matchSource.replace("import { installWeishuV54 }", "import { installWeishuV54, V54_POLICY }").replace(oldInstall,
  "if (process.env.SP_WEISHU_V54 === '1' || opts.rules?.weishuV54 === true) installWeishuV54(this, {...V54_POLICY, freePerRound: this.gd.raw.config.weishuEconomyV2?.freeRefreshes ?? V54_POLICY.freePerRound});"));
const localizedFiles = installHumanLocalization(destination);
const manifest = {...baseline, scope:'ECONOMY_V2_RESEARCH', formalAccepted:0, economyDigest:config.weishuEconomyV2.digest,
  baselineEconomyDigest:old.weishuHumanPlaytest.economyDigest,
  sha256:{...baseline.sha256,...Object.fromEntries(localizedFiles.map(file=>[file,hash(path.join(destination,file))])),'data/config.json':hash(path.join(destination,'data/config.json')),'server/match/Match.js':hash(matchFile)}};
fs.writeFileSync(path.join(destination,'rc1-build.json'),JSON.stringify(manifest,null,2));
fs.mkdirSync(reports,{recursive:true});
fs.writeFileSync(path.join(reports,'configuration.json'),JSON.stringify({baseline:old.weishuHumanPlaytest.economyDigest, candidate:config.weishuEconomyV2, oldModes:Object.fromEntries(Object.entries(old.modes).map(([id,m])=>[id,{economy:m.economy,upgradePrices:m.upgradePrices}])), manifest},null,2));
console.log(JSON.stringify({runtime:destination,digest:manifest.economyDigest,operators:baseline.counts.operators,priceExceptions:config.weishuEconomyV2.removedFixedPrices}));

