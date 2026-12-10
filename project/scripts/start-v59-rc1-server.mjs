import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { engine, prepareRc1 } from './prepare-v59-rc1.mjs';

const build=prepareRc1();
process.env.SP_WEISHU_V54='1';
process.env.SP_WEISHU_V57='1';
process.env.SP_WEISHU_V58='1';
process.env.SP_WEISHU_V58_RESEARCH='0';
process.env.SP_WEISHU_V59_ROUTES='research';
process.env.SP_VERSION_DEFAULT='act2autochess';
process.env.SP_VERSIONS='act2autochess';
process.env.SP_COMBAT='server';
const { runMain }=await import(pathToFileURL(path.join(engine,'server/http/boot.js')));
const { startServer,roomCodeFromArgv }=await import(pathToFileURL(path.join(engine,'server/index.js')));
console.log(build.humanPlaytest?'[V5.9 RC3 HUMAN PLAYTEST] '+build.candidateDigest+' / economy '+build.economyDigest:
  build.internalPlaytest?'[V5.9 RC3 INTERNAL PLAYTEST / TEMPORARY ART] '+build.candidateDigest:
  build.scope==='RC3_RESEARCH_ONLY'?'[V5.9 RC3 research] '+build.candidateDigest:
  build.traitDigest?'[V5.9 Trait V1.2 research] '+build.traitDigest:
  build.candidateDigest?'[V5.9 RC2 research] '+build.candidateDigest:'[V5.9 RC1] '+build.rcDigest);
await runMain(()=>startServer({roomCode:roomCodeFromArgv()}));
