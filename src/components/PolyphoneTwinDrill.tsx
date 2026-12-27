import { useState } from 'react';
import { CheckCircle2, XCircle, Sparkles, RotateCcw } from 'lucide-react';
import { ReportQuestion } from './ReportQuestion';
import type { LevelScope } from '../types';
import { POLYPHONE_PAIRS, type PolyphonePair } from '../data/polyphonePairs';
import { shuffleArray, withShuffledChoices } from '../data/questions';
import { filterByLevelScope, getLevelMeta } from '../lib/level';
import { playCorrectFx, playWrongFx } from '../lib/soundFx';

interface PolyphoneTwinDrillProps {
  levelScope?: LevelScope;
  onExit: () => void;
  onFinish?: (correctPairs: number, totalPairs: number, durationSec: number) => void;
}

function buildRound(levelScope: LevelScope): PolyphonePair[] {
  const pool = filterByLevelScope(POLYPHONE_PAIRS, levelScope);
  return shuffleArray(pool).slice(0, 12).map(withShuffledChoices);
}

function highlightChar(phrase: string, char: string) {
  const idx = phrase.indexOf(char);
  if (idx < 0) return phrase;
  return (
    <>
      {phrase.slice(0, idx)}
      <span className="inline-block mx-0.5 px-2 py-0.5 rounded-xl bg-[#fdf0ec] text-[#c84b31] border-2 border-[#c84b31]">
        {phrase[idx]}
      </span>
      {phrase.slice(idx + 1)}
    </>
  );
}

export function PolyphoneTwinDrill({ levelScope = 'elementary', onExit, onFinish }: PolyphoneTwinDrillProps) {
  const [pairs, setPairs] = useState<PolyphonePair[]>(() => buildRound(levelScope));
  const levelLabel = getLevelMeta(levelScope).label;
  const [idx, setIdx] = useState(0);
  const [pickA, setPickA] = useState('');
  const [pickB, setPickB] = useState('');
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [wrongPairs, setWrongPairs] = useState<PolyphonePair[]>([]);
  const [done, setDone] = useState(false);
  const [startTs, setStartTs] = useState(() => Date.now());

  const pair = pairs[idx];

  const resetRound = (nextPairs: PolyphonePair[]) => {
    setPairs(nextPairs.map(withShuffledChoices));
    setIdx(0);
    setPickA('');
    setPickB('');
    setChecked(false);
    setScore(0);
    setWrongPairs([]);
    setDone(false);
    setStartTs(Date.now());
  };

  const handleCheck = () => {
    if (!pair || !pickA || !pickB || checked) return;
    const ok = pickA === pair.a.answer && pickB === pair.b.answer;
    setChecked(true);
    if (ok) {
      setScore((s) => s + 1);
      playCorrectFx();
    } else {
      setWrongPairs((prev) => (prev.some((p) => p.id === pair.id) ? prev : [...prev, pair]));
      playWrongFx();
    }
  };

  const handleNext = () => {
    if (idx + 1 < pairs.length) {
      setIdx(idx + 1);
      setPickA('');
      setPickB('');
      setChecked(false);
    } else {
      const durationSec = Math.max(1, Math.floor((Date.now() - startTs) / 1000));
      setDone(true);
      onFinish?.(score, pairs.length, durationSec);
    }
  };

  if (done) {
    const pct = Math.round((score / Math.max(1, pairs.length)) * 100);
    return (
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="paper-card p-7 text-center space-y-5">
          <div className="text-5xl">{pct >= 85 ? '🏆' : '🌟'}</div>
          <h2 className="text-2xl font-extrabold text-[#1e3a5f]">破音字雙胞胎對決完成！</h2>
          <p className="text-sm text-slate-600">
            本次共挑戰 <strong>{pairs.length} 組</strong>成對破音字，雙邊全對{' '}
            <strong className="text-[#2d6a4f]">{score} 組（{pct}%）</strong>！
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {wrongPairs.length > 0 && (
              <button
                type="button"
                onClick={() => resetRound(wrongPairs)}
                className="neo-press px-6 py-2.5 rounded-full bg-[#c84b31] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> 立刻重練剛錯的 {wrongPairs.length} 組
              </button>
            )}
            <button
              type="button"
              onClick={() => resetRound(buildRound(levelScope))}
              className="neo-press px-6 py-2.5 rounded-full bg-[#2d6a4f] text-white text-sm font-bold cursor-pointer"
            >
              🎲 再練一回新題目
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-6 py-2.5 rounded-full border border-[#d6c9b2] bg-white text-[#1e3a5f] text-sm font-bold cursor-pointer"
            >
              回到實戰道場
            </button>
          </div>
        </div>

        {wrongPairs.length > 0 && (
          <div className="paper-card p-5 space-y-3">
            <h3 className="font-extrabold text-[#c84b31] text-base">
              📕 本次答錯的破音雙胞胎（共 {wrongPairs.length} 組）
            </h3>
            <div className="space-y-2.5">
              {wrongPairs.map((wp) => (
                <div
                  key={wp.id}
                  className="p-3.5 rounded-2xl bg-[#fdfaf5] border border-[#e5dcc9] space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31] text-xs font-extrabold font-kai">
                      {wp.char}
                    </span>
                    <span className="font-kai text-base font-bold text-[#1e3a5f]">
                      {wp.a.phrase}（{wp.a.answer}）
                    </span>
                    <span className="text-xs text-slate-400">vs</span>
                    <span className="font-kai text-base font-bold text-[#1e3a5f]">
                      {wp.b.phrase}（{wp.b.answer}）
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 m-0">💡 {wp.memoryTip}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!pair) return null;
  const okA = pickA === pair.a.answer;
  const okB = pickB === pair.b.answer;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="paper-card px-5 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="px-3 py-1 rounded-full bg-[#1e3a5f] text-white text-xs font-extrabold">
            第 {idx + 1} / {pairs.length} 組
          </span>
          <span className="text-sm font-bold text-[#1e3a5f]">
            👯 {levelLabel}破音字雙胞胎對決
          </span>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full border border-[#d6c9b2] text-xs font-bold text-slate-600 hover:bg-[#f3ede0] cursor-pointer"
        >
          返回道場
        </button>
      </div>

      <div className="paper-card p-6 lg:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="text-xs font-bold text-slate-500">
            同一個國字在不同詞語裡讀音完全不同！請同時選出左右兩邊的正確審訂音
          </div>
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-[#fbf8f1] border-2 border-[#c84b31] font-kai text-5xl font-bold text-[#1e3a5f] shadow-xs">
            {pair.char}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 左側詞語 A */}
          <div className="p-5 rounded-2xl bg-[#fbf8f1] border-2 border-[#e5dcc9] space-y-4">
            <div className="text-center">
              <span className="text-xs font-extrabold text-slate-500">詞語 A</span>
              <div className="font-kai text-3xl lg:text-4xl font-bold text-[#1e3a5f] mt-2">
                {highlightChar(pair.a.phrase, pair.char)}
              </div>
              {checked && (
                <div className="text-xs font-bold text-slate-600 mt-2">
                  詞義：{pair.a.meaning}（正解：<span className="text-[#2d6a4f]">{pair.a.answer}</span>）
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {pair.choices.map((c) => {
                let cls = 'bg-white border-[#d6c9b2] text-[#1e3a5f] hover:border-[#1e3a5f]';
                if (checked) {
                  if (c === pair.a.answer) cls = 'bg-[#eaf5ef] border-[#2d6a4f] text-[#1b4332]';
                  else if (pickA === c) cls = 'bg-[#fdf0ec] border-[#c84b31] text-[#9b2c1a]';
                  else cls = 'bg-slate-50 border-slate-200 text-slate-400';
                } else if (pickA === c) {
                  cls = 'bg-[#1e3a5f] border-[#1e3a5f] text-white';
                }
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={checked}
                    onClick={() => setPickA(c)}
                    className={`py-3 rounded-xl border-2 text-xl font-extrabold cursor-pointer transition ${cls}`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 右側詞語 B */}
          <div className="p-5 rounded-2xl bg-[#fbf8f1] border-2 border-[#e5dcc9] space-y-4">
            <div className="text-center">
              <span className="text-xs font-extrabold text-slate-500">詞語 B</span>
              <div className="font-kai text-3xl lg:text-4xl font-bold text-[#1e3a5f] mt-2">
                {highlightChar(pair.b.phrase, pair.char)}
              </div>
              {checked && (
                <div className="text-xs font-bold text-slate-600 mt-2">
                  詞義：{pair.b.meaning}（正解：<span className="text-[#2d6a4f]">{pair.b.answer}</span>）
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {pair.choices.map((c) => {
                let cls = 'bg-white border-[#d6c9b2] text-[#1e3a5f] hover:border-[#1e3a5f]';
                if (checked) {
                  if (c === pair.b.answer) cls = 'bg-[#eaf5ef] border-[#2d6a4f] text-[#1b4332]';
                  else if (pickB === c) cls = 'bg-[#fdf0ec] border-[#c84b31] text-[#9b2c1a]';
                  else cls = 'bg-slate-50 border-slate-200 text-slate-400';
                } else if (pickB === c) {
                  cls = 'bg-[#1e3a5f] border-[#1e3a5f] text-white';
                }
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={checked}
                    onClick={() => setPickB(c)}
                    className={`py-3 rounded-xl border-2 text-xl font-extrabold cursor-pointer transition ${cls}`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {!checked ? (
          <div className="text-center">
            <button
              type="button"
              disabled={!pickA || !pickB}
              onClick={handleCheck}
              className="neo-press px-8 py-3 rounded-full bg-[#1e3a5f] text-white font-bold text-base disabled:opacity-40 cursor-pointer"
            >
              確認雙胞胎答案
            </button>
          </div>
        ) : (
          <div
            className={`p-5 rounded-2xl border-2 space-y-2 ${
              okA && okB ? 'bg-[#eaf5ef] border-[#95d5b2]' : 'bg-[#fdf0ec] border-[#f2b8a8]'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold text-base">
              {okA && okB ? (
                <>
                  <CheckCircle2 className="w-5 h-5 text-[#2d6a4f]" />
                  <span className="text-[#1b4332]">雙邊全對！這組破音字你已經徹底分清楚囉！</span>
                </>
              ) : (
                <>
                  <XCircle className="w-5 h-5 text-[#c84b31]" />
                  <span className="text-[#9b2c1a]">
                    記起來！{pair.a.phrase} 讀「{pair.a.answer}」，{pair.b.phrase} 讀「{pair.b.answer}」
                  </span>
                </>
              )}
            </div>
            <div className="text-sm font-bold text-[#1e3a5f] flex items-start gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-1" />
              <span>秒懂對比口訣：{pair.memoryTip}</span>
            </div>
            <ReportQuestion
              key={pair.id}
              questionId={pair.id}
              phrase={`${pair.a.phrase}／${pair.b.phrase}`}
              answer={`${pair.a.answer}／${pair.b.answer}`}
            />
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleNext}
                className="neo-press px-6 py-2.5 rounded-full bg-[#1e3a5f] text-white text-sm font-bold cursor-pointer"
              >
                {idx + 1 < pairs.length ? '下一組雙胞胎 →' : '看本次成績 🏆'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
