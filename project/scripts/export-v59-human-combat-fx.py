"""Export the playtest's extra operator effects using the pinned Unity extractor."""

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[1]
UPSTREAM = PROJECT / 'Stronghold-Protocol'
sys.path.insert(0, str(UPSTREAM / 'tools/local-extract'))
import fx

OPERATORS = [
    'char_4247_oxi', 'char_1042_phatm2', 'char_4177_brigid', 'char_4078_bdhkgt',
    'char_4169_caledo', 'char_1047_halo2', 'char_4109_baslin', 'char_4133_logos',
]
FIRE_WAVE = ['oxi_skill_03_trail_01', 'oxi_skill_03_hit_01']
AREA_BINDING_OPERATORS = ['char_4039_horn', 'char_1027_greyy2']
AREA_BINDING_EFFECTS = ['hbound_skill1_hit_01', 'hbound_skill2_hit_01']
REMAINING_EFFECTS = [
    'svash2_eagle_sit_birth_01', 'svash2_eagle_sit_01', 'svash2_eagle_flytohand_01',
    'svash2_eagle_sit_showandhide_01', 'svash2_skill_01_shield_01',
    'svash2_skill_01_shieldhit_01', 'svash2_skill_02_range_02',
    'kalts2_skill_03_indicator_head_01', 'kalts2_skill_03_teleport_02',
    'token_mcnist_mcgraf_skill_03_hit_01',
    'token_mcnist_mcgraf_skill_03_trail_01_left', 'token_mcnist_mcgraf_skill_03_trail_01_right',
    'token_mcnist_mcgraf_skill_03_trail_02_up_left', 'token_mcnist_mcgraf_skill_03_trail_02_up_right',
    'token_mcnist_mcgraf_skill_03_trail_03_down_left', 'token_mcnist_mcgraf_skill_03_trail_03_down_right',
]


def bundle_name(root, relative):
    old = root / relative
    if old.is_file():
        return relative
    # Recent client bundles append a content hash to the original filename.
    matches = [p for p in old.parent.glob('*.ab') if p.name.startswith(old.stem + '.')]
    if len(matches) != 1:
        raise FileNotFoundError(f'Expected one client bundle for {old}, found {len(matches)}')
    return matches[0].relative_to(root).as_posix()


def repair_unit_metadata(root, stage, engine):
    """Recover the two operators' missing buff-template links from the installed client."""
    ids = ['char_4016_kazema', 'char_206_gnosis']
    packs = {f'charpack/{uid}.ab': bundle_name(root, f'charpack/{uid}.ab') for uid in ids}
    aliases = {root / key: root / value for key, value in packs.items()}
    shader_files = tuple(bundle_name(root, rel) for rel in fx.CAB_FILES)
    globals_ = {name: bundle_name(root, getattr(fx, name)) for name in ('PROJECTILES', 'SKILLS', 'BUFF_TEMPLATES')}
    scan, parse_unit, exists = fx.scan_cabs, fx.parse_unit, Path.exists
    dest = stage / 'unit-metadata-fx'
    dest.mkdir(parents=True, exist_ok=True)
    active = json.loads((engine / 'public/assets/local/fx/index.json').read_text(encoding='utf-8'))
    cabs = scan(root, files=shader_files)
    effects = fx.container_index(root, fx.EFFECT_GLOBS, stage / '.cache/fx/effects.json', 8, print)
    with patch.object(Path, 'exists', lambda p: exists(aliases.get(p, p))), \
         patch.object(fx, 'parse_unit', lambda env, rel, *args: parse_unit(env, packs.get(rel, rel), *args)), \
         patch.object(fx, 'scan_cabs', lambda ab: scan(ab, files=shader_files)), \
         patch.multiple(fx, **globals_):
        units, projectiles, skills, _, refs = fx.crawl_units(root, cabs, ids, fx.game_data(engine), effects, {}, {}, print)
        assert set(units) == set(ids)
        # The pinned upstream's vfx-format.md documents Kazema's always-on trait prefab key.
        # The local character-table cache is optional; recover this documented mapping explicitly.
        units[ids[0]].setdefault('talentKeys', {'base': {}, 'trait': ['-1']})
        kazema = next(a for a in units[ids[0]]['abilities'] if a['name'] == 'kazema[switch2stand]')
        assert any(t['template'] == 'kazema_tr' and t['event'] == 'ON_BEFORE_TRY_SET_HP_ZERO' for t in kazema['triggers'])
        assert any(s['mode'] == 'Stand' for s in kazema['switchMode'])
        assert any(t['buff'] == 'gnosis_t_2' for n in units[ids[1]]['talents']['2']['nodes'] for t in n.get('triggers', []))
        assert not (set(projectiles) - set(active['projectiles']))
        restored = {'gnosis_skill_02_buff_01', 'gnosis_skill_02_buff_02',
                    'gnosis_skill_02_range_01', 'gnosis_skill_02_range_02'}
        assert restored <= refs
        missing = sorted((set(refs) - set(active['prefabs'])) | restored)
        if missing:
            fx.export_fx(root, dest / 'local', {}, print, keys=missing, root=stage, fx_manifest=dest/'local-fx.json')
        metadata = {
            'client': fx.client_version(root),
            'sources': {rel: hashlib.sha256((root / rel).read_bytes()).hexdigest()
                        for rel in [*packs.values(), globals_['BUFF_TEMPLATES']]},
            'traitSource': 'Stronghold-Protocol/docs/design/vfx-format.md §33.17',
            'units': units, 'skills': skills, 'missingPrefabs': missing,
        }
        (dest/'unit-metadata.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('client_bundles', type=Path)
    parser.add_argument('stage', type=Path)
    parser.add_argument('--roster', type=Path, help='chess.json from the built human playtest')
    parser.add_argument('--tokens-only', action='store_true', help='add the roster summons to an existing roster export')
    parser.add_argument('--add-operators', type=Path, help='JSON array of extra playable operator IDs for an existing roster export')
    parser.add_argument('--combatants', type=Path, help='JSON array of enemy IDs. Export them and the playable roster summons')
    parser.add_argument('--binding-assets-only', action='store_true', help='add the remaining referenced area effects to a combatant export')
    parser.add_argument('--repair-materials', action='store_true', help='re-export affected prefabs with hashed shader bundles resolved')
    parser.add_argument('--material-audit', type=Path, help='repair every unresolved prefab from a full-library audit')
    parser.add_argument('--repair-unit-metadata', action='store_true', help='recover Kazema and Gnosis visual triggers')
    args = parser.parse_args()
    if args.material_audit and not args.repair_materials:
        parser.error('--material-audit requires --repair-materials')
    if args.tokens_only and not args.roster:
        parser.error('--tokens-only requires --roster')
    if args.add_operators and (not args.roster or args.tokens_only):
        parser.error('--add-operators requires --roster and cannot be combined with --tokens-only')
    if args.combatants and (not args.roster or args.tokens_only or args.add_operators):
        parser.error('--combatants requires --roster and runs as a separate export')
    if args.binding_assets_only and not args.combatants:
        parser.error('--binding-assets-only requires --combatants')
    root = args.client_bundles.resolve()
    stage = args.stage.resolve()
    if args.repair_unit_metadata:
        if not args.roster:
            parser.error('--repair-unit-metadata requires --roster')
        repair_unit_metadata(root, stage, args.roster.resolve().parents[1])
        return
    if args.repair_materials:
        if not args.roster:
            parser.error('--repair-materials requires --roster')
        engine = args.roster.resolve().parents[1]
        active = json.loads((engine / 'public/assets/local/fx/index.json').read_text(encoding='utf-8'))
        keys = [k for k in active['prefabs'] if re.search(r'(^|_)(phatm2|mcnist|kalts2|svash2|duholy|acdums)(_|$)', k)]
        if args.material_audit:
            audit = json.loads(args.material_audit.read_text(encoding='utf-8'))
            keys = sorted(set(audit['missingShaderPrefabs']) | set(audit['dependencyErrors']))
            keys = [key for key in keys if key in active['prefabs']]
            dest = stage / 'all-fx-shaders'
        else:
            dest = stage / 'remaining-fx-shaders'
        if not keys:
            print('No unresolved FX materials or dependencies')
            return
        dest.mkdir(parents=True, exist_ok=True)
        # The current client appends content hashes to the global shader bundles as well.
        scan = fx.scan_cabs
        shader_files = list(fx.CAB_FILES)
        for rel in fx.CAB_FILES:
            try:
                shader_files.append(bundle_name(root, rel))
            except FileNotFoundError:
                continue
        with patch.object(fx, 'scan_cabs', lambda ab: scan(ab, files=tuple(set(shader_files)))), \
             patch.object(fx, 'PROJECTILES', bundle_name(root, fx.PROJECTILES)), \
             patch.object(fx, 'SKILLS', bundle_name(root, fx.SKILLS)), \
             patch.object(fx, 'BUFF_TEMPLATES', bundle_name(root, fx.BUFF_TEMPLATES)):
            fx.export_fx(root, dest / 'local', {}, print, keys=keys, root=stage, fx_manifest=dest/'local-fx.json')
        return
    dest = stage / ('summon-enemy-fx' if args.combatants else 'roster-combat-fx' if args.roster else 'december-combat-fx')
    dest.mkdir(parents=True, exist_ok=True)
    manifest = dest / 'local-fx.json'
    roster = json.loads(args.roster.read_text(encoding='utf-8')) if args.roster else {}
    operators = sorted({row['charId'] for row in roster.values()
                        if (row.get('weishuRC1Id') or row.get('visible'))
                        and not row.get('isHidden') and not row.get('isDiy')
                        and re.fullmatch(r'char_\d+_\w+', row.get('charId') or '')}) if roster else OPERATORS
    tokens = sorted({token for row in roster.values() if row.get('charId') in operators
                     for token in row.get('tokens', []) if token.startswith('token_')})
    add_only = bool(args.tokens_only or args.add_operators or args.binding_assets_only)
    if add_only and not manifest.is_file():
        parser.error('Adding operators or tokens requires an existing roster export')
    if args.add_operators:
        operators = json.loads(args.add_operators.read_text(encoding='utf-8'))
        if not isinstance(operators,list) or not all(isinstance(uid,str) and re.fullmatch(r'char_\d+_\w+',uid) for uid in operators):
            parser.error('--add-operators needs a list of character IDs')
        tokens = []
    game_data = fx.game_data(args.roster.resolve().parents[1] if args.combatants else UPSTREAM)
    enemies = []
    if args.combatants:
        enemies = json.loads(args.combatants.read_text(encoding='utf-8'))
        if not isinstance(enemies,list) or not all(isinstance(uid,str) and re.fullmatch(r'enemy_\d+_\w+',uid) for uid in enemies):
            parser.error('--combatants needs a list of enemy IDs')
        backup_data = json.loads(args.roster.with_name('backups.json').read_text(encoding='utf-8'))
        token_data = json.loads(args.roster.with_name('tokens.json').read_text(encoding='utf-8'))
        linked = sorted(set(token_data) | set(backup_data.get('tokens',{})))
        operators = [uid for uid in linked if uid.startswith('char_')] + AREA_BINDING_OPERATORS
        enemies = sorted(set(enemies) | {uid for uid in linked if uid.startswith('enemy_')})
        tokens = [uid for uid in linked if uid.startswith('token_')]
        for uid, rec in {**backup_data.get('tokens',{}), **token_data}.items():
            skills = set(game_data['tokenSkills'].get(uid, [])) | set(fx.token_skill_ids(rec))
            if skills:
                game_data['tokenSkills'][uid] = sorted(skills)
        if args.binding_assets_only:
            operators, tokens, enemies = AREA_BINDING_OPERATORS, [], []
    charpacks = {}
    for uid in operators:
        rel = f'charpack/{uid}.ab'
        try:
            charpacks[rel] = bundle_name(root, rel)
        except FileNotFoundError:
            if not args.roster:
                raise
            print(f'  no local charpack: {uid}')
    aliases = {root / key: root / value for key, value in charpacks.items()}
    parse_unit = fx.parse_unit
    exists = Path.exists
    game_data.update(chars=[] if args.tokens_only else operators, tokens=tokens, enemies=enemies)
    for row in roster.values():
        skill_id = (row.get('skill') or {}).get('skillId')
        if skill_id and row.get('charId') in operators:
            skills = game_data['skills'].setdefault(row['charId'], [])
            if skill_id not in skills:
                skills.append(skill_id)
    with (
        patch.object(Path, 'exists', lambda file: exists(aliases.get(file, file))),
        patch.object(fx, 'parse_unit', lambda env, rel, *args: parse_unit(env, charpacks.get(rel, rel), *args)),
        patch.object(fx, 'game_data', lambda _: game_data),
        patch.object(fx, 'PROJECTILES', bundle_name(root, fx.PROJECTILES)),
        patch.object(fx, 'SKILLS', bundle_name(root, fx.SKILLS)),
        patch.object(fx, 'BUFF_TEMPLATES', bundle_name(root, fx.BUFF_TEMPLATES)),
    ):
        fx.export_fx(root, dest / 'local', {}, print, selection='used', root=stage,
                     fx_manifest=manifest, add_only=add_only)
        # The skill prefab names differ from the simulation's authored ground projectile.
        if not add_only and not args.combatants:
            fx.export_fx(root, dest / 'local', {}, print, keys=FIRE_WAVE, add_only=True, root=stage, fx_manifest=manifest)
        if args.combatants:
            fx.export_fx(root, dest / 'local', {}, print, keys=AREA_BINDING_EFFECTS + REMAINING_EFFECTS,
                         add_only=True, root=stage, fx_manifest=manifest)


if __name__ == '__main__':
    main()
