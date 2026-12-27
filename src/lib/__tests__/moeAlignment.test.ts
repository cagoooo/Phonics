import { describe, expect, it } from 'vitest';
import { MOE_EVIDENCE } from '../../data/moeEvidence';
import { getMoeEvidenceText, getQuestionDictUrl } from '../../data/moeReference';
import { BUILTIN_QUESTIONS, SHAPE_QUESTIONS, SOUND_QUESTIONS } from '../../data/questions';
import { POLYPHONE_PAIRS } from '../../data/polyphonePairs';
import { SHAPE_TWIN_PAIRS } from '../../data/shapeTwinPairs';
import { DEDUCTION_TRAPS } from '../../data/resources';

/**
 * 2026-12-27 逐詞查過教育部《國語辭典簡編本》與《重編國語辭典修訂本》，兩部讀音一致的詞語
 * 這些都是以前寫錯、或容易寫錯的字，之後改題庫時由這張表把關
 * 格式：詞語 → [考的字, 讀音]
 */
const VERIFIED_READINGS: Record<string, [string, string]> = {
  湖泊: ['泊', 'ㄅㄛˊ'],
  血泊: ['泊', 'ㄅㄛˊ'],
  停泊: ['泊', 'ㄅㄛˊ'],
  淡泊: ['泊', 'ㄅㄛˊ'],
  混淆: ['淆', 'ㄧㄠˊ'],
  重蹈覆轍: ['轍', 'ㄔㄜˋ'],
  南轅北轍: ['轍', 'ㄔㄜˋ'],
  沒轍: ['轍', 'ㄓㄜˊ'],
  說服: ['說', 'ㄕㄨㄟˋ'],
  遊說: ['說', 'ㄕㄨㄟˋ'],
  說客: ['說', 'ㄕㄨㄟˋ'],
  說話: ['說', 'ㄕㄨㄛ'],
  說明: ['說', 'ㄕㄨㄛ'],
  著涼: ['著', 'ㄓㄠ'],
  著急: ['著', 'ㄓㄠ'],
  睡著: ['著', 'ㄓㄠˊ'],
  著火: ['著', 'ㄓㄠˊ'],
  沉著: ['著', 'ㄓㄨㄛˊ'],
  執著: ['著', 'ㄓㄨㄛˊ'],
  量入為出: ['量', 'ㄌㄧㄤˋ'],
  測量: ['量', 'ㄌㄧㄤˊ'],
  稱心: ['稱', 'ㄔㄥˋ'],
  對稱: ['稱', 'ㄔㄥˋ'],
  稱職: ['稱', 'ㄔㄥˋ'],
  稱讚: ['稱', 'ㄔㄥ'],
  旋轉: ['轉', 'ㄓㄨㄢˇ'],
  轉達: ['轉', 'ㄓㄨㄢˇ'],
  自轉: ['轉', 'ㄓㄨㄢˋ'],
  一模一樣: ['模', 'ㄇㄛˊ'],
  模仿: ['模', 'ㄇㄛˊ'],
  奔波: ['奔', 'ㄅㄣ'],
  寧缺勿濫: ['寧', 'ㄋㄧㄥˊ'],
  寧可: ['寧', 'ㄋㄧㄥˊ'],
  寧願: ['寧', 'ㄋㄧㄥˊ'],
  蠻橫: ['橫', 'ㄏㄥˋ'],
  橫財: ['橫', 'ㄏㄥˋ'],
  連累: ['累', 'ㄌㄟˋ'],
  累積: ['累', 'ㄌㄟˇ'],
  落後: ['落', 'ㄌㄨㄛˋ'],
  落款: ['落', 'ㄌㄨㄛˋ'],
  落枕: ['落', 'ㄌㄠˋ'],
  丟三落四: ['落', 'ㄌㄚˋ'],
  提防: ['提', 'ㄊㄧˊ'],
  一哄而散: ['哄', 'ㄏㄨㄥ'],
  哄堂大笑: ['哄', 'ㄏㄨㄥ'],
  哄騙: ['哄', 'ㄏㄨㄥˇ'],
  折騰: ['折', 'ㄓㄜ'],
  折斷: ['折', 'ㄓㄜˊ'],
  友誼: ['誼', 'ㄧˋ'],
  情誼: ['誼', 'ㄧˋ'],
  鞭辟入裡: ['辟', 'ㄅㄧˋ'],
  曝光: ['曝', 'ㄆㄨˋ'],
  攪和: ['和', 'ㄏㄨㄛˋ'],
  間不容髮: ['間', 'ㄐㄧㄢˋ'],
  間隙: ['間', 'ㄐㄧㄢˋ'],
  離間: ['間', 'ㄐㄧㄢˋ'],
  中間: ['間', 'ㄐㄧㄢ'],
  房間: ['間', 'ㄐㄧㄢ'],
  開花結果: ['結', 'ㄐㄧㄝˊ'],
  結巴: ['結', 'ㄐㄧㄝ'],
  安步當車: ['當', 'ㄉㄤ'],
  勢不可當: ['當', 'ㄉㄤˇ'],
  銳不可當: ['當', 'ㄉㄤˇ'],
  單槍匹馬: ['匹', 'ㄆㄧ'],
  馬匹: ['匹', 'ㄆㄧ'],
  匹夫: ['匹', 'ㄆㄧˇ'],
  匹敵: ['匹', 'ㄆㄧˇ'],
  布匹: ['匹', 'ㄆㄧˇ'],
  口供: ['供', 'ㄍㄨㄥ'],
  供奉: ['供', 'ㄍㄨㄥˋ'],
  記載: ['載', 'ㄗㄞˋ'],
  刊載: ['載', 'ㄗㄞˋ'],
  千載難逢: ['載', 'ㄗㄞˇ'],
  給予: ['給', 'ㄐㄧˇ'],
  供給: ['給', 'ㄐㄧˇ'],
  巷道: ['巷', 'ㄒㄧㄤˋ'],
  從容不迫: ['從', 'ㄘㄨㄥ'],
};

/** 教育部的各部辭典標準讀音彼此不同，拿來考學生不公平，題目一律避開 */
const DISPUTED_WORDS = [
  '投奔', '橫行霸道', '累贅', '擂臺', '擂台', '幹勁', '使勁', '模樣', '模子', '口角', '穿鑿', '鑿壁', '開鑿', '確鑿',
  '良莠不齊', '螳臂當車', '拋頭露面',
];

/**
 * 只有《修訂本》另外註明「又音」的讀音：比賽依審訂音只算一個答案
 * 可以留作陷阱，但解析要講明白，學生查字典才不會以為題目出錯
 */
const ALTERNATE_READINGS: Record<string, [string, string]> = {
  莘莘學子: ['莘', 'ㄒㄧㄣ'],
  瀕臨: ['瀕', 'ㄆㄧㄣˊ'],
  剖析: ['剖', 'ㄆㄡ'],
  徘徊: ['徊', 'ㄏㄨㄟˊ'],
  哺育: ['哺', 'ㄆㄨˇ'],
  教誨: ['誨', 'ㄏㄨㄟˇ'],
  木訥: ['訥', 'ㄋㄚˋ'],
  友誼: ['誼', 'ㄧˊ'],
  附庸風雅: ['庸', 'ㄩㄥˊ'],
  嗟來之食: ['嗟', 'ㄐㄩㄝ'],
  慷慨: ['慨', 'ㄎㄞˋ'],
  對稱: ['稱', 'ㄔㄣˋ'],
  稱心: ['稱', 'ㄔㄣˋ'],
  提防: ['提', 'ㄉㄧ'],
  角色: ['角', 'ㄐㄧㄠˇ'],
};

/** 教育部辭典也收錄的寫法，不能當成錯誤選項 */
const ACCEPTED_SPELLINGS = [
  '走頭無路', '直接了當', '直捷了當', '毛骨聳然', '毛骨竦然', '沒精打彩', '厲精圖治', '憤不顧身', '忿不顧身',
  '游歷山河', '遊刃有餘', '游刃有餘', '唯妙維肖', '惟妙維肖', '伶丁孤苦', '孤苦伶丁', '勢不可當', '芒然無措', '週而復始',
  '帳棚林立', '莫明其妙', '名符其實', '如法泡製', '中流底柱', '挺而走險', '對證下藥', '絡驛不絕', '盛氣陵人',
  '含胡不清', '由豫不決', '游豫不決', '平空捏造',
];

const ZHUYIN = /˙?[\u3105-\u3129]+[ˊˇˋ]?/g;
const fillBlank = (phrase: string, char: string) => phrase.replace(/（\s*）/g, char);

/** 解析文字依「；」分段，每段講一個讀音 */
function clausesWithZhuyin(text: string): Array<{ text: string; readings: string[] }> {
  return text
    .split(/[；;]/)
    .map((part) => ({ text: part, readings: part.match(ZHUYIN) ?? [] }))
    .filter((part) => part.readings.length > 0);
}

describe('題庫與教育部辭典對齊', () => {
  it('每一題都有教育部詞條當依據，詞語、考的字和讀音都一致', () => {
    // [編號, 完整詞語, 考的字, 讀音]
    const items: Array<[string, string, string, string]> = [
      ...BUILTIN_QUESTIONS.map((q): [string, string, string, string] =>
        q.type === 'sound'
          ? [q.id, q.phrase, q.targetChar, q.answer]
          : [q.id, fillBlank(q.phrase, q.answer), q.answer, q.targetChar],
      ),
      ...POLYPHONE_PAIRS.flatMap((p): Array<[string, string, string, string]> => [
        [`${p.id}a`, p.a.phrase, p.char, p.a.answer],
        [`${p.id}b`, p.b.phrase, p.char, p.b.answer],
      ]),
      ...SHAPE_TWIN_PAIRS.flatMap((p): Array<[string, string, string, string]> => [
        [`${p.id}a`, fillBlank(p.a.phrase, p.a.answer), p.a.answer, p.a.zhuyin],
        [`${p.id}b`, fillBlank(p.b.phrase, p.b.answer), p.b.answer, p.b.zhuyin],
      ]),
    ];
    const wrong: string[] = [];
    for (const [id, phrase, char, reading] of items) {
      const evidence = MOE_EVIDENCE[id];
      if (!evidence) wrong.push(`${id} ${phrase}：還沒有教育部詞條`);
      else if (!phrase.includes(evidence[0]) || !evidence[0].includes(char)) wrong.push(`${id} ${phrase}：詞條「${evidence[0]}」對不上`);
      else if (evidence[1] !== reading) wrong.push(`${id} ${phrase}：${reading} 應為 ${evidence[1]}`);
      else if (!/^[簡修成小]+$/.test(evidence[2])) wrong.push(`${id} ${phrase}：沒有標明辭典`);
    }
    expect(wrong).toEqual([]);
    // 題目刪掉或改編號時，舊的依據也要一起清掉
    expect(Object.keys(MOE_EVIDENCE)).toHaveLength(items.length);
  });

  it('辭典連結直接開到這一題的詞條，優先開比賽取音依據的簡編本', () => {
    const byId = (id: string) => BUILTIN_QUESTIONS.find((q) => q.id === id)!;
    const url = (id: string) => decodeURIComponent(getQuestionDictUrl(byId(id)));
    expect(url('S011')).toBe('https://dict.concised.moe.edu.tw/search.jsp?md=1&word=湖泊');
    expect(getMoeEvidenceText(byId('S011'))).toBe('教育部《國語辭典簡編本》「湖泊」');
    // 簡編本沒收的詞，改開修訂本
    expect(url('S073')).toBe('https://dict.revised.moe.edu.tw/search.jsp?md=1&word=落枕');
    // 老師自訂題沒有核對過的詞條，只查考的字，也不標示教育部依據
    const custom = { ...byId('S011'), id: 'CTEST' };
    expect(decodeURIComponent(getQuestionDictUrl(custom))).toBe('https://dict.revised.moe.edu.tw/search.jsp?md=1&word=泊');
    expect(getMoeEvidenceText(custom)).toBeNull();
  });

  it('解析不使用平板可能顯示不出來的罕用字', () => {
    const bad = BUILTIN_QUESTIONS.filter((q) => /[\u{10000}-\u{10FFFF}]/u.test(`${q.explanation}${q.strokeTip ?? ''}`)).map((q) => q.id);
    expect(bad).toEqual([]);
  });

  it('字音題的正解和教育部讀音一致', () => {
    const wrong: string[] = [];
    for (const q of SOUND_QUESTIONS) {
      for (const [word, [char, reading]] of Object.entries(VERIFIED_READINGS)) {
        if (q.targetChar !== char || !q.phrase.includes(word)) continue;
        if (q.answer !== reading) wrong.push(`${q.id} ${q.phrase}：${q.answer} 應為 ${reading}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('破音雙胞胎的正解和教育部讀音一致', () => {
    const wrong: string[] = [];
    for (const pair of POLYPHONE_PAIRS) {
      for (const side of [pair.a, pair.b]) {
        for (const [word, [char, reading]] of Object.entries(VERIFIED_READINGS)) {
          if (pair.char !== char || !side.phrase.includes(word)) continue;
          if (side.answer !== reading) wrong.push(`${pair.id} ${side.phrase}：${side.answer} 應為 ${reading}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('解析、記憶口訣與扣分提醒裡的例詞沒有教錯讀音', () => {
    // [編號, 考的字（扣分提醒不限字）, 文字]
    const texts: Array<[string, string | null, string]> = [
      ...SOUND_QUESTIONS.map((q): [string, string, string] => [q.id, q.targetChar, q.explanation]),
      ...POLYPHONE_PAIRS.flatMap((p): Array<[string, string, string]> => [
        [`${p.id} A`, p.char, `${p.a.phrase}、${p.a.meaning} ${p.a.answer}`],
        [`${p.id} B`, p.char, `${p.b.phrase}、${p.b.meaning} ${p.b.answer}`],
        [`${p.id} 口訣`, p.char, p.memoryTip],
      ]),
      ...DEDUCTION_TRAPS.flatMap((t): Array<[string, null, string]> =>
        `${t.tip}、${t.exampleGood}`.split('、').map((part): [string, null, string] => [t.id, null, part]),
      ),
    ];
    const wrong: string[] = [];
    for (const [id, target, text] of texts) {
      for (const clause of clausesWithZhuyin(text)) {
        for (const [word, [char, reading]] of Object.entries(VERIFIED_READINGS)) {
          if (target !== null && target !== char) continue;
          if (clause.text.includes(word) && !clause.readings.includes(reading)) {
            wrong.push(`${id}「${word}」應為 ${reading}：${clause.text}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('解析寫的「幾聲」和旁邊的注音符號一致', () => {
    const toneOf = (zhuyin: string) => ({ ˊ: '二', ˇ: '三', ˋ: '四' })[zhuyin.slice(-1)] ?? '一';
    const wrong: string[] = [];
    for (const q of BUILTIN_QUESTIONS) {
      for (const m of q.explanation.matchAll(/([一二三四])聲\s*(˙?[\u3105-\u3129]+[ˊˇˋ]?)/g)) {
        if (toneOf(m[2]) !== m[1]) wrong.push(`${q.id} ${m[0]}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('不考兩部教育部辭典標準讀音不同的詞語', () => {
    const phrases = [
      ...BUILTIN_QUESTIONS.map((q) => [q.id, q.type === 'shape' ? fillBlank(q.phrase, q.answer) : q.phrase]),
      ...POLYPHONE_PAIRS.flatMap((p) => [[p.id, p.a.phrase], [p.id, p.b.phrase]]),
      ...SHAPE_TWIN_PAIRS.flatMap((p) => [
        [`${p.id}a`, fillBlank(p.a.phrase, p.a.answer)],
        [`${p.id}b`, fillBlank(p.b.phrase, p.b.answer)],
      ]),
    ];
    const hits = phrases.filter(([, phrase]) => DISPUTED_WORDS.some((word) => phrase.includes(word)));
    // 「證據確鑿」考的是「證」，讀音沒有爭議
    expect(hits.filter(([, phrase]) => phrase !== '證據確鑿')).toEqual([]);
  });

  it('把「又音」當成錯誤選項時，解析要說明', () => {
    const missing: string[] = [];
    for (const q of SOUND_QUESTIONS) {
      for (const [word, [char, alternate]] of Object.entries(ALTERNATE_READINGS)) {
        if (q.targetChar !== char || !q.phrase.includes(word) || !q.choices.includes(alternate)) continue;
        if (!q.explanation.includes('又音')) missing.push(`${q.id} ${q.phrase} ${alternate}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('字形題只有一個空格，也沒有夾帶出題備註', () => {
    const bad = SHAPE_QUESTIONS.filter((q) => {
      const blanks = q.phrase.match(/（\s*）/g) ?? [];
      return blanks.length !== 1 || /[（）、]/.test(q.phrase.replace(/（\s*）/, ''));
    }).map((q) => `${q.id} ${q.phrase}`);
    expect(bad).toEqual([]);
  });

  it('字形題的錯誤選項，不會剛好是教育部也收錄的寫法', () => {
    const bad: string[] = [];
    for (const q of SHAPE_QUESTIONS) {
      for (const choice of q.choices) {
        if (choice === q.answer) continue;
        const filled = fillBlank(q.phrase, choice);
        if (ACCEPTED_SPELLINGS.includes(filled)) bad.push(`${q.id} ${filled}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('同一個詞語不會重複考同一個字', () => {
    const seen = new Map<string, string>();
    const repeated: string[] = [];
    for (const q of BUILTIN_QUESTIONS) {
      const key = `${q.type}|${q.phrase}|${q.type === 'sound' ? q.targetChar : q.answer}`;
      if (seen.has(key)) repeated.push(`${seen.get(key)} 與 ${q.id}：${q.phrase}`);
      else seen.set(key, q.id);
    }
    expect(repeated).toEqual([]);
  });

  it('解析沒有殘留出題時的自我修正或問號', () => {
    const bad = SHAPE_QUESTIONS.filter((q) => /？|下題|此處考|（實為/.test(`${q.phrase}${q.explanation}${q.strokeTip ?? ''}`)).map(
      (q) => q.id,
    );
    expect(bad).toEqual([]);
  });
});
