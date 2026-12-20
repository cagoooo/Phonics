import { useState } from 'react';
import { ExternalLink, Search, AlertTriangle, Calendar, Globe, Landmark } from 'lucide-react';
import {
  DEDUCTION_TRAPS,
  OFFICIAL_RESOURCES,
  PRACTICE_SITES,
  TRAINING_WEEKS,
} from '../data/resources';
import { getMoeDictUrl, getMoeStrokeUrl } from '../data/questions';

type SubTab = 'official' | 'sites' | 'traps' | 'roadmap';

export function ResourcesTab() {
  const [sub, setSub] = useState<SubTab>('official');
  const [lookup, setLookup] = useState('');

  const openDict = (e: React.FormEvent) => {
    e.preventDefault();
    const kw = lookup.trim();
    if (!kw) return;
    window.open(getMoeDictUrl(kw), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-5">
      {/* 站內快查教育部辭典與筆順條 */}
      <div
        className="rounded-2xl p-5 sm:p-6 text-white shadow-md"
        style={{
          background: 'linear-gradient(135deg, #15263d 0%, #1e3a5f 60%, #274b78 100%)',
        }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold">📚 全國語文競賽・字音字形全網資源總庫</h2>
            <p className="text-xs text-slate-200 mt-1">
              彙整教育部官方審訂工具、各縣市與名校歷屆考古題、口碑線上練習站、評審扣分地雷與 8 週指導計畫
            </p>
          </div>
          <form onSubmit={openDict} className="flex gap-2 w-full md:w-auto md:min-w-[420px] lg:min-w-[500px]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
                placeholder="輸入生字或成語，直查教育部辭典…"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white text-slate-800 text-xs sm:text-sm focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#c84b31] hover:bg-[#b53e25] text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              查辭典
            </button>
            {lookup.trim().length === 1 && (
              <a
                href={getMoeStrokeUrl(lookup.trim())}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold shrink-0 inline-flex items-center"
              >
                查筆順
              </a>
            )}
          </form>
        </div>
      </div>

      {/* 四大子分頁切換 */}
      <div className="flex flex-wrap gap-2">
        {[
          { k: 'official', label: '🏛️ 教育部與官方權威工具', icon: Landmark },
          { k: 'sites', label: '🌐 各家優質網站與考古題庫', icon: Globe },
          { k: 'traps', label: '⚠️ 評審扣分地雷圖鑑', icon: AlertTriangle },
          { k: 'roadmap', label: '🧭 指導老師 8 週備賽計畫', icon: Calendar },
        ].map((item) => (
          <button
            key={item.k}
            type="button"
            onClick={() => setSub(item.k as SubTab)}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold border cursor-pointer transition ${
              sub === item.k
                ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                : 'bg-white text-slate-700 border-[#d6c9b2] hover:bg-[#f3ede0]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 子分頁 1：官方權威工具 */}
      {sub === 'official' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
          {OFFICIAL_RESOURCES.map((res) => (
            <a
              key={res.id}
              href={res.url}
              target="_blank"
              rel="noopener noreferrer"
              className="paper-card p-5 hover:border-[#1e3a5f] hover:shadow-md transition flex flex-col justify-between gap-3 no-underline group"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-500">{res.org}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31] text-[11px] font-extrabold">
                    {res.badge}
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-[#1e3a5f] mt-1.5 group-hover:text-[#c84b31] flex items-center gap-1.5">
                  {res.title}
                  <ExternalLink className="w-4 h-4 shrink-0 opacity-60" />
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{res.description}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {res.tags.map((t) => (
                  <span key={t} className="px-2 py-0.5 rounded-md bg-[#f3ede0] text-[#1e3a5f] text-[11px] font-semibold">
                    #{t}
                  </span>
                ))}
              </div>
            </a>
          ))}
        </div>
      )}

      {/* 子分頁 2：各家優質網站與考古題 */}
      {sub === 'sites' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#eaf5ef] border border-[#b7e4c7] text-xs sm:text-sm text-[#1b4332]">
            💡 <strong>金牌混合培訓心法</strong>：平時用本站刷題＋艾賓浩斯錯字攻克＋教師戰情室追蹤，再搭配下面這些全台口碑超高的免費題庫與各校歷屆原卷 PDF，線上練速度、紙本練手寫，實力加倍！
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
            {PRACTICE_SITES.map((site) => (
              <a
                key={site.id}
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className="paper-card p-5 hover:border-[#1e3a5f] hover:shadow-md transition flex flex-col justify-between gap-3 no-underline group"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-500">{site.org}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1e3a5f] text-[11px] font-extrabold">
                      {site.badge}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-[#1e3a5f] mt-1.5 group-hover:text-[#c84b31] flex items-center gap-1.5">
                    {site.title}
                    <ExternalLink className="w-4 h-4 shrink-0 opacity-60" />
                  </h3>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{site.description}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {site.tags.map((t) => (
                    <span key={t} className="px-2 py-0.5 rounded-md bg-[#f3ede0] text-[#1e3a5f] text-[11px] font-semibold">
                      #{t}
                    </span>
                  ))}
                </div>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* 子分頁 3：評審扣分地雷圖鑑 */}
      {sub === 'traps' && (
        <div className="space-y-4">
          {DEDUCTION_TRAPS.map((trap) => (
            <div key={trap.id} className="paper-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-[#1e3a5f]">{trap.title}</h3>
                <span
                  className={`px-3 py-0.5 rounded-full text-xs font-extrabold ${
                    trap.severity.includes('致命')
                      ? 'bg-[#c84b31] text-white'
                      : trap.severity.includes('高頻')
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-blue-50 text-[#1e3a5f]'
                  }`}
                >
                  {trap.severity}
                </span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{trap.rule}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#fdf0ec] border border-[#f5c2b6] text-[#9b2c1a]">
                  <div className="font-extrabold mb-1">❌ 常見失分寫法</div>
                  <div>{trap.exampleBad}</div>
                </div>
                <div className="p-3 rounded-xl bg-[#eaf5ef] border border-[#b7e4c7] text-[#1b4332]">
                  <div className="font-extrabold mb-1">✅ 滿分正確做法</div>
                  <div>{trap.exampleGood}</div>
                </div>
              </div>
              <div className="text-xs font-semibold text-[#1e3a5f] bg-[#fbf8f1] px-3.5 py-2 rounded-xl border border-[#e5dcc9]">
                💡 指導心法：{trap.tip}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 子分頁 4：指導老師 8 週備賽計畫 */}
      {sub === 'roadmap' && (
        <div className="space-y-3.5">
          {TRAINING_WEEKS.map((w) => (
            <div key={w.week} className="paper-card p-5 flex flex-col sm:flex-row gap-4 items-start">
              <div className="w-16 h-16 rounded-2xl bg-[#1e3a5f] text-white flex flex-col items-center justify-center shrink-0">
                <span className="text-[10px] opacity-80">WEEK</span>
                <span className="text-2xl font-black leading-none">{w.week}</span>
              </div>
              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-[#1e3a5f]">
                    第 {w.week} 週｜{w.phase}
                  </h3>
                  <span className="px-3 py-0.5 rounded-full bg-[#eaf5ef] text-[#2d6a4f] text-xs font-extrabold">
                    目標速度：{w.targetSpeed}
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-700">核心目標：{w.goal}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs pt-1">
                  <div className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5dcc9]">
                    <div className="font-extrabold text-[#1e3a5f] mb-1">🎒 學生本週任務</div>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700 m-0">
                      {w.studentTasks.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                    <div className="font-extrabold text-amber-900 mb-1">👩‍🏫 指導／陪練老師重點</div>
                    <p className="text-amber-950 m-0 leading-relaxed">{w.teacherFocus}</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
