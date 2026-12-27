import { useState } from 'react';
import { CheckCircle2, XCircle, Sparkles, ExternalLink, PenTool, RotateCcw } from 'lucide-react';
import { ReportQuestion } from './ReportQuestion';
import { HandwritingPad } from './HandwritingPad';
import type { LevelScope } from '../types';
import { SHAPE_TWIN_PAIRS, type ShapeTwinPair } from '../data/shapeTwinPairs';
import { getMoeDictUrl, getMoeStrokeUrl, shuffleArray, withShuffledChoices } from '../data/questions';
import { filterByLevelScope, getLevelMeta } from '../lib/level';
import { playCorrectFx, playWrongFx } from '../lib/soundFx';

interface ShapeTwinDrillProps {
  levelScope?: LevelScope;
  onExit: () => void;
  onFinish?: (correctPairs: number, totalPairs: number, durationSec: number) => void;
}

function buildRound(levelScope: LevelScope): ShapeTwinPair[] {
  const pool = filterByLevelScope(SHAPE_TWIN_PAIRS, levelScope);
  return shuffleArray(pool).slice(0, 12).map(withShuffledChoices);
}

function renderFilledOrBlank(phrase: string, filledChar?: string, ok?: boolean) {
  const parts = phrase.split(/（\s*）/);
  if (parts.length !== 2) return phrase;
  return (
    <>
      {parts[0]}
      {filledChar ? (
        <span
          className={`inline-block mx-0.5 px-2 py-0.5 rounded-xl border-2 ${
            ok
              ? 'bg-[#eaf5ef] text-[#1b4332] border-[#2d6a4f]'
              : 'bg-[#fdf0ec] text-[#c84b31] border-[#c84b31]'
          }`}
        >
          {filledChar}
        </span>
      ) : (
        <span className="inline-block mx-0.5 px-2.5 py-0.5 rounded-xl bg-white text-[#c84b31] border-2 border-dashed border-[#c84b31]/65">
          ？
        </span>
      )}
      {parts[1]}
    </>
  );
}

export function ShapeTwinDrill({ levelScope = 'elementary', onExit, onFinish }: ShapeTwinDrillProps) {
  const [pairs, setPairs] = useState<ShapeTwinPair[]>(() => buildRound(levelScope));
  const levelLabel = getLevelMeta(levelScope).label;
  const [idx, setIdx] = useState(0);
  const [pickA, setPickA] = useState('');
  const [pickB, setPickB] = useState('');
  const [checked, setChecked] = useState(false);
  const [showWritePads, setShowWritePads] = useState(false);
  const [score, setScore] = useState(0);
  const [wrongPairs, setWrongPairs] = useState<ShapeTwinPair[]>([]);
  const [done, setDone] = useState(false);
  const [startTs, setStartTs] = useState(() => Date.now());

  const pair = pairs[idx];

  const resetRound = (nextPairs: ShapeTwinPair[]) => {
    setPairs(nextPairs.map(withShuffledChoices));
    setIdx(0);
    setPickA('');
    setPickB('');
    setChecked(false);
    setShowWritePads(false);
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
      setShowWritePads(false);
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
          <h2 className="text-2xl font-extrabold text-[#1e3a5f]">形近字雙胞胎對決完成！</h2>
          <p className="text-sm text-slate-600">
            本次共挑戰 <strong>{pairs.length} 組</strong>成對形近字，雙邊全對{' '}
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
              📕 本次答錯的形近字組（共 {wrongPairs.length} 組）
            </h3>
            <div className="space-y-2.5">
              {wrongPairs.map((wp) => (
                <div
                  key={wp.id}
                  className="p-3.5 rounded-2xl bg-[#fdfaf5] border border-[#e5dcc9] space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31] text-xs font-extrabold font-kai">
                      {wp.pairLabel}
                    </span>
                    <span className="font-kai text-base font-bold text-[#1e3a5f]">
                      {wp.a.phrase.replace(/（\s*）/, wp.a.answer)}（{wp.a.answer}）
                    </span>
                    <span className="text-xs text-slate-400">vs</span>
                    <span className="font-kai text-base font-bold text-[#1e3a5f]">
                      {wp.b.phrase.replace(/（\s*）/, wp.b.answer)}（{wp.b.answer}）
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
          <span className="px-3 py-1 rounded-full bg-[#c84b31] text-white text-xs font-extrabold">
            第 {idx + 1} / {pairs.length} 組
          </span>
          <span className="text-sm font-bold text-[#1e3a5f]">
            ✍️ {levelLabel}形近字雙胞胎對決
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
            長得超像、讀音相近的形近字一不小心就會寫錯部首！請同時選出左右兩邊空格的正確國字
          </div>
          <div className="inline-flex items-center justify-center px-5 py-2 rounded-2xl bg-[#fbf8f1] border-2 border-[#c84b31]/70 font-kai text-2xl sm:text-3xl font-bold text-[#1e3a5f] shadow-xs">
            {checked ? pair.pairLabel : '🔍 形近字雙胞胎辨析'}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 左側詞語 A */}
          <div className="p-5 rounded-2xl bg-[#fbf8f1] border-2 border-[#e5dcc9] space-y-4">
            <div className="text-center">
              <div className="flex items-center justify-center gap-2">
                <span className="text-xs font-extrabold text-slate-500">詞語 A</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31] text-xs font-extrabold">
                  注音：{pair.a.zhuyin}
                </span>
              </div>
              <div className="font-kai text-3xl lg:text-4xl font-bold text-[#1e3a5f] mt-2">
                {renderFilledOrBlank(pair.a.phrase, checked ? pair.a.answer : undefined, okA)}
              </div>
              {checked && (
                <div className="text-xs font-bold text-slate-600 mt-2">
                  詞義：{pair.a.meaning}（正解：<span className="text-[#2d6a4f] font-kai text-sm">{pair.a.answer}</span>）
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
                    className={`py-3 rounded-xl border-2 font-kai text-2xl sm:text-3xl font-extrabold cursor-pointer transition ${cls}`}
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
              <div className="flex items-center justify-center gap-2">
                <span className="text-xs font-extrabold text-slate-500">詞語 B</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31] text-xs font-extrabold">
                  注音：{pair.b.zhuyin}
                </span>
              </div>
              <div className="font-kai text-3xl lg:text-4xl font-bold text-[#1e3a5f] mt-2">
                {renderFilledOrBlank(pair.b.phrase, checked ? pair.b.answer : undefined, okB)}
              </div>
              {checked && (
                <div className="text-xs font-bold text-slate-600 mt-2">
                  詞義：{pair.b.meaning}（正解：<span className="text-[#2d6a4f] font-kai text-sm">{pair.b.answer}</span>）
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
                    className={`py-3 rounded-xl border-2 font-kai text-2xl sm:text-3xl font-extrabold cursor-pointer transition ${cls}`}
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
              className="neo-press px-8 py-3 rounded-full bg-[#c84b31] text-white font-bold text-base disabled:opacity-40 cursor-pointer"
            >
              確認形近字答案
            </button>
          </div>
        ) : (
          <div
            className={`p-5 rounded-2xl border-2 space-y-3 ${
              okA && okB ? 'bg-[#eaf5ef] border-[#95d5b2]' : 'bg-[#fdf0ec] border-[#f2b8a8]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-base">
                {okA && okB ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-[#2d6a4f]" />
                    <span className="text-[#1b4332]">雙邊全對！這組形近字部首你已經分得一清二楚囉！</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-[#c84b31]" />
                    <span className="text-[#9b2c1a]">
                      記起來！{pair.a.phrase.replace(/（\s*）/, pair.a.answer)}（{pair.a.answer}）vs{' '}
                      {pair.b.phrase.replace(/（\s*）/, pair.b.answer)}（{pair.b.answer}）
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <a
                  href={getMoeDictUrl(pair.a.phrase.replace(/（\s*）/, pair.a.answer))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d6c9b2] text-xs font-bold text-[#1e3a5f] inline-flex items-center gap-1"
                >
                  查「{pair.a.answer}」辭典 <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={getMoeStrokeUrl(pair.a.answer)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d6c9b2] text-xs font-bold text-[#c84b31] inline-flex items-center gap-1"
                >
                  {pair.a.answer}筆順 <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={getMoeStrokeUrl(pair.b.answer)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d6c9b2] text-xs font-bold text-[#c84b31] inline-flex items-center gap-1"
                >
                  {pair.b.answer}筆順 <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="text-sm font-bold text-[#1e3a5f] flex items-start gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-1" />
              <span>部首拆字口訣：{pair.memoryTip}</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowWritePads((v) => !v)}
                className={`px-3.5 py-1.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  showWritePads
                    ? 'bg-[#c84b31] text-white border-[#c84b31]'
                    : 'bg-white text-[#c84b31] border-[#f2b8a8] hover:bg-[#fdf0ec]'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                {showWritePads ? '收起九宮格練寫' : `九宮格練寫「${pair.a.answer}」與「${pair.b.answer}」`}
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="neo-press px-6 py-2.5 rounded-full bg-[#1e3a5f] text-white text-sm font-bold cursor-pointer"
              >
                {idx + 1 < pairs.length ? '下一組形近字 →' : '看本次成績 🏆'}
              </button>
            </div>

            {showWritePads && (
              <div className="flex flex-wrap justify-center gap-4 pt-2">
                <HandwritingPad
                  targetChar={pair.a.answer}
                  hintZhuyin={pair.a.zhuyin}
                  size={185}
                  defaultShowOverlay={true}
                />
                <HandwritingPad
                  targetChar={pair.b.answer}
                  hintZhuyin={pair.b.zhuyin}
                  size={185}
                  defaultShowOverlay={true}
                />
              </div>
            )}

            <ReportQuestion
              key={pair.id}
              questionId={pair.id}
              phrase={`${pair.a.phrase.replace(/（\s*）/, pair.a.answer)}／${pair.b.phrase.replace(/（\s*）/, pair.b.answer)}`}
              answer={`${pair.a.answer}／${pair.b.answer}`}
            />
          </div>
        )}
      </div>
    </div>
  );
}
