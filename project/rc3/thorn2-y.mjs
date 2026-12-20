import assert from 'node:assert/strict';

export const THORN2_Y = 'uniequip_003_thorn2';

export function addThorn2PlaytestModule(data) {
  const record = data.chess.chess_char_5_15_b;
  assert.equal(record?.charId,'char_1039_thorn2');
  assert.ok(record.modules.some(module => module.isDefault && module.uniEquipId === 'uniequip_002_thorn2'));
  const desc = '投掷时以当前攻击力的115%记录该炼金单元的攻击力';
  const vision = '在场时，友方攻击速度+8，敌方攻击速度-8。部署时向攻击范围内正前方最远的地块投出特殊炼金单元。处于该地块及周围8格，或位于连续至少6格的直线道路上时，攻速效果翻倍。退场后，特殊炼金单元随正在维持的三技能区域结束而消失；未参与三技能时立即消失。';
  record.modules.push({
    uniEquipId:THORN2_Y, name:'“边界感”', typeName:'ALC-Y', typeIcon:'alc-y',
    icon:THORN2_Y, isDefault:false, level:2,
    attr:{ atk:55, def:13 },
    traitOverride:{
      ...record.traitBase,
      bb:{ ...record.traitBase.bb, atk_up:1.15 },
      moduleDesc:desc, moduleDescRaw:desc,
    },
    talentChanges:[{
      talentIndex:1, name:'视界', desc:vision, descRaw:vision,
      bb:{ attack_speed_ally:8, attack_speed_enemy:-8, cnt:6, attack_speed_ally_extra:8, attack_speed_enemy_extra:-8 },
      bbStr:{}, rangeGrid:null, tokenKey:null, hidden:false,
    }],
  });
}

