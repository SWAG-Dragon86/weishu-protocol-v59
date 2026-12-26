import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { applyEconomyV2 } from '../rc3/economy-v2.mjs';
import { installHumanLocalization } from '../rc3/human-localization.mjs';

const root = path.resolve(import.meta.dirname, '..');
const runtime = path.join(root, '运行环境');
const source = path.join(runtime, 'v59-rc3-human-playtest-engine', 'v59-trait-v12-engine');
const read = file => JSON.parse(fs.readFileSync(path.join(source, file), 'utf8'));
const build = read('rc1-build.json');
let config = read('data/config.json');
assert.equal(build.humanPlaytest, true, 'Build the human playtest before packaging it for cloud hosting.');
assert.equal(build.pin, '55f528e9fc4872388360ee85e13eca8594856204');
const revision = config.weishuHumanPlaytest.feedbackRevision;
assert.ok(Number.isInteger(revision));
const output = path.join(runtime, `v59-rc3-cloud-r${revision}`);
fs.mkdirSync(output, { recursive: true });

// Full, prebuilt game runtime. Keep local credentials, caches, tests and Windows node_modules out of the upload.
const folders = ['server', 'shared', 'public', 'data', 'packs', 'schemas', 'tools', 'docs/research', 'test/helpers'];
if (!process.argv.includes('--upload-only')) {
for (const folder of folders) {
  fs.cpSync(path.join(source, folder), path.join(output, folder), { recursive: true,
    filter: file => !['.git', '__pycache__', '.cache'].includes(path.basename(file)) });
}
fs.mkdirSync(path.join(output, 'plugins'), { recursive: true });
for (const file of fs.readdirSync(path.join(source, 'plugins'))) {
  if (file.startsWith('.')) continue;
  fs.cpSync(path.join(source, 'plugins', file), path.join(output, 'plugins', file), { recursive: true });
}
for (const file of ['package.json', 'package-lock.json', 'rc1-build.json', '.yoshu-source-revision',
  'LICENSE', 'NOTICE.md', 'THIRD-PARTY-NOTICES.md', 'CHANGELOG.md']) {
  fs.copyFileSync(path.join(source, file), path.join(output, file));
}
}
// Keep the mobile price correction reproducible from the immutable local r22 baseline.
if (process.argv.includes('--upload-only')) {
  for (const file of ['data/config.json','data/chess.json','data/bonds.json','data/garrisons.json','rc1-build.json','CHANGELOG.md','public/index.html','public/css/screens/briefing.css','public/css/weishu-routes.css','public/js/screens/title.js','public/js/ui/releaseNotes.js','public/js/versions.js','shared/constants.js','server/match/weishuV58.mjs',
    ...['en','ko','ja','zh-TW'].flatMap(lang=>[`data/i18n/${lang}.json`,`public/i18n/${lang}.json`]).filter(file=>fs.existsSync(path.join(source,file))),
    ...['human-covenant-info.js','human-evolution-choice.js','weishu-routes.js','ui/bondStrip.js','data.js'].map(file=>'public/js/'+file)]) {
    fs.copyFileSync(path.join(source,file),path.join(output,file));
  }
}
for (const file of Object.keys(build.sha256)) {
  if (!/^(data|server|shared|public)\//.test(file)) continue;
  const hash = createHash('sha256').update(fs.readFileSync(path.join(output, file))).digest('hex');
  assert.equal(hash, build.sha256[file], file);
}

const write = (file, contents) => fs.writeFileSync(path.join(output, file), contents);
// Mobile hotfix: tier VI normal operators cost 3 consistently in the native shop and the client catalog.
const cloudChess = read('data/chess.json');
const priceChanges = [];
for (const card of Object.values(cloudChess)) {
  if (!card.isGolden && card.tier === 6 && card.weishuRC1Id && card.price !== 3) {
    priceChanges.push({id:card.chessId,name:card.name,old:card.price,new:3});
    card.price = 3;
  }
}
for (const mode of Object.values(config.modes)) {
  mode.economy.chessPrice = { ...mode.economy.chessPrice, 6: { ...mode.economy.chessPrice?.[6], normal:3 } };
}
const priceFix = { baseEconomyDigest:build.economyDigest,tier6NormalBuy:3,priceChanges };
config.weishuHumanPlaytest.cloudPriceFix = priceFix;
config.weishuHumanPlaytest.economyDigest = createHash('sha256').update(JSON.stringify(priceFix)).digest('hex');
if (process.argv.includes('--economy-v2')) {
  const weights = structuredClone(config.weishuHumanPlaytest.shopWeights);
  config = applyEconomyV2(config, cloudChess);
  const validated = JSON.parse(fs.readFileSync(path.join(runtime, 'v59-economy-v2-engine/data/config.json'),'utf8'));
  // The cloud-only VI price fix is already present in its catalog. All candidate config values must match the verified V2 runtime.
  const comparison = structuredClone(config);
  delete comparison.weishuHumanPlaytest.cloudPriceFix;
  delete validated.weishuHumanPlaytest.cloudPriceFix;
  assert.deepEqual(comparison, validated, 'Cloud economy must match the verified V2 candidate');
  assert.deepEqual(config.weishuHumanPlaytest.shopWeights, weights, 'Keep current shop weights');
  build.scope = 'ECONOMY_V2_RESEARCH';
}
write('data/config.json',JSON.stringify(config));
write('data/chess.json',JSON.stringify(cloudChess));
build.economyDigest = config.weishuHumanPlaytest.economyDigest;
const localizedFiles = installHumanLocalization(output);
for (const file of ['data/config.json','data/chess.json',...localizedFiles]) build.sha256[file]=createHash('sha256').update(fs.readFileSync(path.join(output,file))).digest('hex');
write('rc1-build.json',JSON.stringify(build,null,2));
write('cloud-start.mjs', [
  "import fs from 'node:fs';",
  "const build = JSON.parse(fs.readFileSync(new URL('./rc1-build.json', import.meta.url), 'utf8'));",
  "const config = JSON.parse(fs.readFileSync(new URL('./data/config.json', import.meta.url), 'utf8'));",
  "if (!build.humanPlaytest || !config.weishuHumanPlaytest) throw new Error('Wrong playtest build');",
  "process.env.HOST ||= '0.0.0.0';",
  "process.env.PORT ||= '8080';",
  "process.env.SP_TEST_MODE='0';",
  "process.env.SP_STUDIO='off';",
  "process.env.SP_WEISHU_V54='1';",
  "process.env.SP_WEISHU_V57='1';",
  "process.env.SP_WEISHU_V58='1';",
  "process.env.SP_WEISHU_V58_RESEARCH='0';",
  "process.env.SP_WEISHU_V59_ROUTES='research';",
  "process.env.SP_VERSION_DEFAULT='act2autochess';",
  "process.env.SP_VERSIONS='act2autochess';",
  "process.env.SP_COMBAT='server';",
  "const {runMain}=await import('./server/http/boot.js');",
  "const {startServer,roomCodeFromArgv}=await import('./server/index.js');",
  "console.log('[V5.9 RC3 HUMAN PLAYTEST / CLOUD] revision '+config.weishuHumanPlaytest.feedbackRevision+' / '+build.candidateDigest);",
  "await runMain(()=>startServer({roomCode:roomCodeFromArgv()}));",
  '',
].join('\n'));
const dockerfile = [
  'FROM node:22.16.0-alpine',
  'WORKDIR /app',
  'ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080',
  'COPY package.json package-lock.json ./',
  'RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force',
  'COPY . .',
  'RUN mkdir -p .cache plugins && chown -R node:node .cache plugins',
  'USER node',
  'EXPOSE 8080',
  'CMD ["node","cloud-start.mjs"]',
  '',
].join('\n');
write('Dockerfile', dockerfile);
write('railway.json', JSON.stringify({
  $schema: 'https://railway.com/railway.schema.json',
  build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile' },
  deploy: { healthcheckPath: '/healthz', healthcheckTimeout: 300, restartPolicyType: 'ON_FAILURE', restartPolicyMaxRetries: 3 },
}, null, 2) + '\n');
const ignored = ['node_modules/', '.cache/', '.git/', '.railway/', '*.log', '*.zip', 'plugins/.studio-key', '.env', '.env.*'].join('\n')+'\n';
write('.railwayignore', ignored);
write('.dockerignore', ignored);

// Railway source snapshots have size limits. Upload just the code/data and restore the exact private
// asset archive at build time. The separate stage keeps the temporary signed URL out of the final image.
const upload = output+'-upload';
fs.cpSync(output, upload, { recursive:true, filter:file=>{
  const rel = path.relative(output,file).replaceAll('\\','/');
  return !['node_modules','.cache','.railway','.git'].includes(rel.split('/')[0]) &&
    rel !== 'public/assets' && !rel.startsWith('public/assets/') &&
    !rel.endsWith('.log') && !rel.endsWith('.zip') && !rel.startsWith('.env');
}});
const assetsStage = [
  'FROM node:22.16.0-alpine AS assets',
  'ARG ASSET_BUNDLE_URL',
  'ARG ASSET_BUNDLE_SHA256',
  'RUN mkdir -p /bundle && test -n "$ASSET_BUNDLE_URL" && test -n "$ASSET_BUNDLE_SHA256" \\',
  ' && wget -q -O /tmp/assets.tar.gz "$ASSET_BUNDLE_URL" \\',
  ' && printf "%s  /tmp/assets.tar.gz\\n" "$ASSET_BUNDLE_SHA256" | sha256sum -c - \\',
  ' && tar -xzf /tmp/assets.tar.gz -C /bundle && rm /tmp/assets.tar.gz',
  '',
].join('\n');
fs.writeFileSync(path.join(upload,'Dockerfile'),assetsStage+dockerfile.replace('COPY . .',
  'COPY . .\nCOPY --from=assets /bundle/public/assets ./public/assets'));
console.log(JSON.stringify({ output, upload, revision, pin:build.pin, candidateDigest:build.candidateDigest,
  economyDigest:build.economyDigest }));


