import type { Question, TeacherStudentSummary } from '../types';
import { loadGeminiKey } from './storage';

const PREFERRED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
];
// gemini-2.x 已停用或不開放新金鑰（2026-12-01 起新金鑰會 404），不列入
const isRetired = (m: string) => /^gemini-[12]\./.test(m);

async function pickModel(apiKey: string): Promise<string> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
    );
    if (!res.ok) return PREFERRED_MODELS[0];
    const data = (await res.json()) as { models?: Array<{ name: string; supportedGenerationMethods?: string[] }> };
    const available = new Set(
      (data.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, '')),
    );
    for (const pref of PREFERRED_MODELS) {
      if (available.has(pref)) return pref;
    }
    const firstFlash = Array.from(available).find((m) => /flash/i.test(m) && !isRetired(m));
    return firstFlash || PREFERRED_MODELS[0];
  } catch {
    return PREFERRED_MODELS[0];
  }
}

async function callGemini(prompt: string): Promise<string> {
  const apiKey = loadGeminiKey();
  if (!apiKey) {
    throw new Error('請先在「題庫管理」或右上設定填入自己的 Google Gemini API Key 才能使用 AI 輔助');
  }
  const model = await pickModel(apiKey);
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 500 },
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Gemini API 呼叫失敗（HTTP ${res.status}），請檢查金鑰與額度`);
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error('AI 未回傳文字內容，請稍後再試');
  return text;
}

export function buildMnemonicPrompt(q: Question): string {
  const isJunior = q.level === 'junior';
  const roleLine = isJunior
    ? '你是台灣國中語文競賽國語字音字形金牌指導老師，請用繁體中文、親切俐落口吻（句子不要用句號「。」）為以下國中組題目寫一段 90 字以內的「秒懂記憶口訣」，嚴格遵守教育部《一字多音審訂表》與標準字體，必要時可點出部首義或古文典故：'
    : '你是台灣國小高年級國語字音字形比賽金牌指導老師，請用繁體中文、親切口吻（句子不要用句號「。」）為以下題目寫一段 80 字以內的「秒懂記憶口訣」，嚴格遵守教育部《一字多音審訂表》與標準字體：';

  return `${roleLine}
題型：${q.type === 'sound' ? '字音' : '字形'}
詞語：${q.phrase}
考點：${q.targetChar}
正解：${q.answer}
解析：${q.explanation}
${q.strokeTip ? `筆畫提醒：${q.strokeTip}` : ''}
請給出：1. 一句超好背的順口溜或部首拆字聯想 2. 一個避免跟常見錯字/誤讀搞混的小提醒`;
}

export async function generateMnemonicTip(q: Question): Promise<string> {
  return callGemini(buildMnemonicPrompt(q));
}

export async function generateParentLetter(
  student: TeacherStudentSummary,
  topWrongPhrases: string[],
  school: string,
): Promise<string> {
  const prompt = `你是${school}的國語字音字形指導老師，請用親切自然的台灣老師語氣（繁體中文、不要用句號「。」），寫一封 180 字左右給家長的 LINE 練習回饋短訊：
選手代號：${student.nickname}（${student.classNo}班${student.seatNo}號）
累計練習：${student.practiceCount} 次，共完成 ${student.totalQuestions} 題
近期平均分：${student.avgScore} 分
平均速度：每分鐘 ${student.avgSpeedQpm} 題（正式賽標準為 20 題／分）
目前最需加強的詞語：${topWrongPhrases.length > 0 ? topWrongPhrases.join('、') : '目前掌握度很穩，持續保持手感即可'}
請肯定孩子的努力，簡要提醒回家可抽空複習的重點，語氣溫暖真誠不官腔`;
  return callGemini(prompt);
}
