import path from 'node:path';
import { applyV12Transformation } from '../rc3/v12-transformation.mjs';
const root=path.resolve(import.meta.dirname,'..');
for(const dir of ['v59-rc3-human-playtest-engine/v59-trait-v12-engine','v59-economy-v2-engine','v59-rc3-cloud-r22','v59-rc3-cloud-r22-upload']) {
  const files=applyV12Transformation(path.join(root,'运行环境',dir));
  console.log(dir,files.length,'files synchronized');
}

