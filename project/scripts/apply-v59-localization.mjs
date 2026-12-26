import path from 'node:path';
import {installHumanLocalization,updateLocalizationManifest} from '../rc3/human-localization.mjs';
const runtime=path.resolve(import.meta.dirname,'../运行环境');
const engines=['v59-rc3-human-playtest-engine/v59-trait-v12-engine','v59-economy-v2-engine','v59-rc3-cloud-r22','v59-rc3-cloud-r22-upload'];
for(const name of engines){
 const engine=path.join(runtime,name);
 const files=installHumanLocalization(engine);
 updateLocalizationManifest(engine,files);
 console.log(name,files.length,'localized files');
}
