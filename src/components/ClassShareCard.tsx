import { useMemo, useState } from 'react';
import { Check, Copy, QrCode } from 'lucide-react';
import qrcode from 'qrcode-generator';
import type { ClassInfo, LevelScope } from '../types';
import { buildClassUrl, siteBaseUrl } from '../lib/classLink';

function QrSvg({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
      }
    }
    return { size: n + 8, path: d };
  }, [text]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="班級專屬連結 QR Code"
      className="w-48 h-48 bg-white rounded-xl border border-[#d6c9b2] shrink-0"
    >
      <path d={path} fill="#000" />
    </svg>
  );
}

interface ClassShareCardProps {
  classInfo: ClassInfo;
  justCreated: boolean;
}

export function ClassShareCard({ classInfo, justCreated }: ClassShareCardProps) {
  const [copied, setCopied] = useState(false);
  const [shareLevel, setShareLevel] = useState<LevelScope>('elementary');
  const url = buildClassUrl(siteBaseUrl(), classInfo.classId, shareLevel);

  return (
    <div className="paper-card p-5 border-2 border-[#2d6a4f]/40 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
      <QrSvg text={url} />
      <div className="flex-1 min-w-0 w-full space-y-3">
        <div>
          <h2 className="text-base font-extrabold text-[#1e3a5f] flex items-center gap-1.5">
            <QrCode className="w-4 h-4 text-[#2d6a4f]" /> 「{classInfo.className}」的專屬連結
          </h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            貼到班級群組，或投影 QR Code 讓學生掃描，學生點開後填班級、座號、通關碼就能加入，不必輸入任何代碼
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-slate-600">預設開啟組別：</span>
          {(
            [
              ['elementary', '🏫 國小組'],
              ['junior', '🎓 國中組'],
              ['all', '🔥 跨組挑戰'],
            ] as const
          ).map(([lv, label]) => (
            <button
              key={lv}
              type="button"
              onClick={() => setShareLevel(lv)}
              className={`px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer transition ${
                shareLevel === lv
                  ? lv === 'junior'
                    ? 'bg-[#c84b31] text-white border-[#c84b31]'
                    : 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                  : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#f3ede0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {justCreated && (
          <div className="p-3 rounded-xl bg-[#eaf5ef] border border-[#b7e4c7] text-xs font-bold text-[#2d6a4f] leading-relaxed">
            ✅ 班級建立完成！請把這條連結存起來，換電腦時要用它和你的密碼才能回到戰情室
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            readOnly
            value={url}
            aria-label="班級專屬連結"
            onFocus={(e) => e.target.select()}
            className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#d6c9b2] bg-[#fbf8f1] text-xs font-mono text-slate-700"
          />
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="neo-press px-5 py-2.5 rounded-xl bg-[#2d6a4f] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? '已複製！' : '複製班級連結'}
          </button>
        </div>
      </div>
    </div>
  );
}
