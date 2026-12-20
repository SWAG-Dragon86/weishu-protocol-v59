"""Check exported combat FX assets and their texture/mesh dependencies."""
import argparse
from collections import Counter
import json
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def audit(engine, decode=False):
    library = engine / 'public/assets/local/fx'
    index = read(library / 'index.json')
    textures = read(library / 'textures.json')['textures']
    groups = read(engine / 'data/local-fx.json')['groups']
    mesh_index = groups['fx/mesh']
    errors = {}
    shaders = Counter()
    unresolved = {}
    missing_passes = {}
    material_count = 0
    texture_errors = {}
    for key, row in textures.items():
        for field in ('file', 'half'):
            if not row.get(field):
                continue
            file = library / row[field]
            manifest_field = 'path' if field == 'file' else 'half'
            if groups['fx/tex'].get(key, {}).get(manifest_field) != '/assets/local/fx/' + row[field]:
                texture_errors.setdefault(key, []).append(f'{field}: catalog and runtime manifest disagree')
            if not file.is_file() or file.stat().st_size == 0:
                texture_errors.setdefault(key, []).append(f'{field}: missing {row[field]}')
                continue
            if decode:
                from PIL import Image
                try:
                    with Image.open(file) as picture:
                        picture.load()
                        if field == 'file' and picture.size != (row['w'], row['h']):
                            raise ValueError(f'dimensions {picture.size} vs {(row["w"], row["h"])}')
                        if field == 'file' and row.get('alpha') and 'A' not in picture.getbands():
                            raise ValueError('expected alpha channel missing')
                except Exception as error:
                    texture_errors.setdefault(key, []).append(f'{field}: {error}')
    for key, row in index['prefabs'].items():
        try:
            descriptor = read(library / row['file'])
            if groups['fx/prefabs'].get(key, {}).get('path') != '/assets/local/fx/' + row['file']:
                errors.setdefault(key, []).append('prefab catalog and runtime manifest disagree')
            missing = []
            for material in descriptor['materials']:
                material_count += 1
                shader = material.get('shader')
                shaders[shader or '<unresolved>'] += 1
                if not shader:
                    missing.append(material.get('name'))
                elif not material.get('passes'):
                    missing_passes.setdefault(key, []).append(material.get('name'))
                for name, texture in material.get('textures', {}).items():
                    dep = texture.get('tex')
                    if dep and not dep.startswith('builtin:') and dep not in textures:
                        errors.setdefault(key, []).append(f'{material.get("name")} {name}: absent texture {dep}')
            if missing:
                unresolved[key] = missing
            for dep in descriptor.get('textures', []):
                if dep.startswith('builtin:'):
                    continue
                if dep not in textures or dep in texture_errors:
                    errors.setdefault(key, []).append(f'texture {dep}: {texture_errors.get(dep, "not indexed")}')
            for dep in descriptor.get('meshes', []):
                if dep.startswith('builtin:'):
                    continue
                mesh = mesh_index.get(dep)
                if not mesh or not (engine / ('public' + mesh['path'])).is_file():
                    errors.setdefault(key, []).append(f'mesh {dep}: absent')
        except (OSError, ValueError, KeyError) as error:
            errors.setdefault(key, []).append(str(error))
    return {'prefabs': len(index['prefabs']), 'units': len(index['units']),
            'materials': material_count, 'shaderCounts': dict(shaders.most_common()),
            'missingShaderPrefabs': unresolved, 'missingRenderPasses': missing_passes, 'textures': len(textures),
            'textureFiles': sum(bool(row.get(field)) for row in textures.values() for field in ('file', 'half')),
            'decodedTextures': decode, 'textureErrors': texture_errors, 'dependencyErrors': errors}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('engine', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--decode', action='store_true')
    args = parser.parse_args()
    result = audit(args.engine, args.decode)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print({key: result[key] for key in ('prefabs', 'units', 'materials', 'textures', 'textureFiles')},
          'unresolved shaders:', sum(map(len, result['missingShaderPrefabs'].values())),
          'dependency errors:', len(result['dependencyErrors']), 'texture errors:', len(result['textureErrors']))
