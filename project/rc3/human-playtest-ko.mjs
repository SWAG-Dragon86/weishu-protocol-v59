import { readFileSync } from 'node:fs';
import { applyFileOverlay, buildRecordOverlay, getPath, walkOverlay } from '../Stronghold-Protocol/shared/i18nData.js';

// Official Korean client names by character id, from ArknightsAssets/ArknightsGamedata (kr).
const koreanNames = JSON.parse(readFileSync(new URL('./human-playtest-ko-names.json',import.meta.url),'utf8'));
// These three characters are absent from the Korean client snapshot. Use their established
// Korean transliterations until the client provides their names.
const previewNames = {char_4245_alga:'올가',char_4232_hbound:'홈바운드',char_4244_tocka:'토스카',
  char_4133_logos:'로고스',char_4202_haruka:'하루카',
  char_4177_brigid:'브리기드',char_4078_bdhkgt:'지에윈',char_4169_caledo:'칼레이도'};

const bonds = {
  miraShip: {
    name: '기적',
    rules: ['조달 센터 갱신 시 10% 확률로 이번 갱신에 자금이 들지 않습니다. 대기 구역의 [기적] 오퍼레이터도 활성화 인원에 포함됩니다.'],
    effect: ['조달 센터 갱신 시 10% 확률로 이번 갱신에 자금이 들지 않습니다. 대기 구역의 [기적] 오퍼레이터도 활성화 인원에 포함됩니다.'],
  },
  lethaniaShip: {
    name: '라이타니엔',
    rules: [
      '[라이타니엔] 오퍼레이터와 소환물의 공격력이 증가합니다(중첩 수에 따라 변경). 적이 쓰러지면 근처에 ‘한 소절’을 소환합니다(최대 10개).',
      '<서로 다른 [라이타니엔] 오퍼레이터 6명 배치> 일정 확률로 ‘한 소절’ 대신 ‘한 악단’을 소환합니다. ‘한 악단’이 전장에 있으면 [라이타니엔] 오퍼레이터의 공격 속도가 증가합니다. 소환 한도가 20개로 늘어나며 아군 오퍼레이터가 쓰러질 때도 ‘한 소절’을 소환합니다.',
    ],
    effect: [
      '[라이타니엔] 오퍼레이터와 소환물의 공격력 +{0:0%}(중첩 수에 따라 변경). 적이 쓰러지면 근처에 ‘한 소절’을 소환합니다(최대 10개).',
      '<서로 다른 [라이타니엔] 오퍼레이터 6명 배치> {1:0%} 확률로 ‘한 소절’ 대신 ‘한 악단’을 소환합니다. ‘한 악단’이 전장에 있으면 [라이타니엔] 오퍼레이터의 공격 속도 +20. 소환 한도가 20개로 늘어나며 아군 오퍼레이터가 쓰러질 때도 ‘한 소절’을 소환합니다.',
    ],
  },
  iberiaShip: {
    name: '이베리아',
    rules: [
      '[이베리아] 오퍼레이터나 연금 유닛이 피해를 입히면 대상이 매초 공격력에 비례한 지속 마법 피해를 받습니다(중첩 수에 따라 변경). 최대 10회 중첩되며 10초간 지속됩니다.',
      '<서로 다른 [이베리아] 오퍼레이터 6명 배치> 지속 마법 피해가 2배가 되고 대상의 이동 속도가 10초간 4% 감소합니다(최대 80%). 적중 시 일정 확률로 주변 적에게 튕겨 공격력의 300%만큼 마법 피해를 입힙니다.',
    ],
    effect: [
      '[이베리아] 오퍼레이터나 연금 유닛이 피해를 입히면 대상이 매초 공격력의 {0:0%}만큼 지속 마법 피해를 받습니다(중첩 수에 따라 변경). 최대 10회 중첩되며 10초간 지속됩니다.',
      '<서로 다른 [이베리아] 오퍼레이터 6명 배치> 지속 마법 피해가 2배가 되고 대상의 이동 속도가 10초간 4% 감소합니다(최대 80%). 적중 시 20% 확률로 주변 적에게 튕겨 공격력의 300%만큼 마법 피해를 입힙니다.',
    ],
  },
  ursusShip: {
    name: '우르수스',
    rules: [
      '[우르수스] 오퍼레이터의 공격력과 HP가 증가합니다(중첩 수에 따라 변경). [우르수스] 오퍼레이터가 유닛을 쓰러뜨릴 때 임시 중첩을 2회 얻습니다.',
      '<서로 다른 [우르수스] 오퍼레이터 6명 배치> 받는 피해의 일부가 10초간 지속되는 HP 감소로 전환됩니다(중첩 수에 따라 변경). 피해를 준 유닛이 쓰러지면 HP 감소가 멈춥니다. 저지 중인 적은 매초 해당 오퍼레이터의 공격력에 비례한 마법 피해를 받습니다. 유닛을 쓰러뜨릴 때 얻는 임시 중첩이 4회로 증가합니다.',
    ],
    effect: [
      '[우르수스] 오퍼레이터의 공격력 +{0:0%}, HP +{1:0%}(중첩 수에 따라 변경). [우르수스] 오퍼레이터가 유닛을 쓰러뜨릴 때 임시 중첩을 2회 얻습니다.',
      '<서로 다른 [우르수스] 오퍼레이터 6명 배치> 받는 피해의 {2:0%}가 10초간 지속되는 HP 감소로 전환됩니다. 피해를 준 유닛이 쓰러지면 HP 감소가 멈춥니다. 저지 중인 적은 매초 해당 오퍼레이터 공격력의 {3:0%}만큼 마법 피해를 받습니다. 유닛을 쓰러뜨릴 때 얻는 임시 중첩이 4회로 증가합니다.',
    ],
  },
};

export function addHumanKoreanText(data, overlay) {
  function translate(file,id,fields) {
    const source = data[file][id];
    if (!source) return;
    const records = overlay.files[file] ??= {};
    const prior = records[id];
    const leaves = [];
    if (prior) {
      const current = applyFileOverlay({[id]:source},{[id]:prior}).value[id];
      walkOverlay(prior,(path,en)=>{
        const zh = getPath(source,path);
        if (!Object.hasOwn(fields,path[0]) && typeof zh==='string' && getPath(current,path)===en) leaves.push({path,zh,en});
      });
    }
    leaves.push(...Object.entries(fields).flatMap(([key,value]) =>
      typeof source[key]==='string' ? [{path:[key],zh:source[key],en:value}] : []));
    records[id] = buildRecordOverlay(leaves);
    if (fields.name) overlay.names[source.name] = fields.name;
  }
  for (const [id,{name,rules,effect}] of Object.entries(bonds)) {
    const desc = rules.join('\n'), effectDesc = effect.join('\n');
    translate('bonds',id,{name,desc,descRaw:desc,effectName:name,effectDesc,effectDescRaw:effectDesc});
    translate('effects',data.bonds[id].effectId,{name,desc:effectDesc,descRaw:effectDesc});
  }
  for (const card of Object.values(data.chess).filter(card=>card.weishuRC1Id)) {
    const name=overlay.names[card.name] ?? koreanNames[card.charId] ?? previewNames[card.charId];
    if (name) translate('chess',card.chessId,{name});
  }
  Object.assign(overlay.names, {
    '“一个小节”':'한 소절', '“一个乐部”':'한 악단', '炼金单元':'연금 유닛', '触礁':'좌초', '座浅':'착저',
  });
  for (const [id,name] of [['enemy_9025_aclts','한 소절'],['enemy_9026_acltm','한 악단']]) {
    translate('enemies',id,{name});
  }
  return overlay;
}
