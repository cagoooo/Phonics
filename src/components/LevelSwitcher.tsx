import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import type { LevelScope } from '../types';
import { buildLevelShareUrl, getLevelMeta, LEVEL_OPTIONS } from '../lib/level';
import { siteBaseUrl } from '../lib/classLink';

interface LevelSwitcherProps {
  value: LevelScope;
  elementaryCount: number;
  juniorCount: number;
  onChange: (next: LevelScope) => void;
}

export function LevelSwitcher({
  value,
  elementaryCount,
  juniorCount,
  onChange,
}: LevelSwitcherProps) {
  const [copied, setCopied] = useState(false);
  const activeMeta = getLevelMeta(value);
  const totalCount = elementaryCount + juniorCount;

  const countOf = (scope: LevelScope) =>
    scope === 'elementary' ? elementaryCount : scope === 'junior' ? juniorCount : totalCount;

  const handleCopyLevelLink = () => {
    const url = buildLevelShareUrl(siteBaseUrl(), value);
    void navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section
      aria-label="訓練組別切換"
      className="no-print mb-5 rounded-2xl border border-[#e2d7c2] bg-white/95 shadow-xs px-4 py-3 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-extrabold text-[#1e3a5f] tracking-wide whitespace-nowrap">
          📚 訓練組別
        </span>
        <div
          role="group"
          aria-label="選擇國小組、國中組或跨組挑戰"
          className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#f3ede0] border border-[#e5dcc9]"
        >
          {LEVEL_OPTIONS.map((opt) => {
            const active = value === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition inline-flex items-center gap-1.5 ${
                  active
                    ? opt.value === 'junior'
                      ? 'bg-[#c84b31] text-white shadow-xs'
                      : 'bg-[#1e3a5f] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white/80 hover:text-[#1e3a5f]'
                }`}
              >
                <span>{opt.icon}</span>
                <span>{opt.label}</span>
                <span
                  className={`text-[11px] font-extrabold px-1.5 py-0.2 rounded-full ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {countOf(opt.value)}
                </span>
                {opt.value === 'junior' && !active && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#c84b31] text-white text-[10px] font-extrabold">
                    NEW
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 text-xs text-slate-600">
        <span className="leading-snug">{activeMeta.description}</span>
        {value !== 'elementary' && (
          <button
            type="button"
            onClick={handleCopyLevelLink}
            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#fdf0ec] hover:bg-[#fae2db] border border-[#f2b8a8] text-[#c84b31] text-xs font-bold cursor-pointer transition"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
            <span>{copied ? '已複製入口連結' : `複製${activeMeta.label}連結`}</span>
          </button>
        )}
      </div>
    </section>
  );
}
