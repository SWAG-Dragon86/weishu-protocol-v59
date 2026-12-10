import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export function installHumanPlaytestAssets(root, engine) {
  const source = path.join(root, '运行环境', 'v59-rc3-human-assets');
  const provenance = path.join(source, 'asset-bundle.json');
  if (!fs.existsSync(provenance)) return [];
  const stamp = fs.readFileSync(provenance);
  const marker = path.join(engine, '.weishu-human-asset-bundle');
  const hash = createHash('sha256').update(stamp).digest('hex');
  if (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8') !== hash) {
    for (const folder of ['public/assets', 'public/fonts']) {
      if (fs.existsSync(path.join(source, folder))) {
        fs.cpSync(path.join(source, folder), path.join(engine, folder), {recursive:true});
      }
    }
    fs.writeFileSync(marker, hash);
  }
  const manifests = ['data/assets.json','data/local-assets.json','data/local-fx.json']
    .filter(file => fs.existsSync(path.join(source, file)));
  for (const file of manifests) fs.copyFileSync(path.join(source,file),path.join(engine,file));
  return manifests;
}
