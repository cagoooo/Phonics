import { useEffect, useMemo, useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import type {
  PracticeMode,
  PracticeRecord,
  PrintJobConfig,
  Question,
  QuestionCategory,
  QuestionType,
  StudentProfile,
  WeeklyEffortEntry,
  WrongWordEntry,
} from './types';
import { BUILTIN_QUESTIONS } from './data/questions';
import { parseTaskFromSearch } from './lib/taskLink';
import { computeDashboardStats } from './lib/scoring';
import { mergeWrongBooks, recordCorrectReview, recordWrongAttempt } from './lib/srs';
import {
  loadCustomQuestions,
  loadRecords,
  loadStudentProfile,
  loadWrongBook,
  saveCustomQuestions,
  saveRecords,
  saveStudentProfile,
  saveWrongBook,
} from './lib/storage';
import {
  drainRetryQueue,
  fetchCloudCustomQuestions,
  fetchWeeklyLeaderboard,
  syncStudentData,
} from './lib/gasClient';
import { DashboardTab } from './components/DashboardTab';
import { PracticeTab } from './components/PracticeTab';
import { WrongBookTab } from './components/WrongBookTab';
import { PrintCenterTab } from './components/PrintCenterTab';
import { PrintableReport } from './components/PrintableReport';
import { ResourcesTab } from './components/ResourcesTab';
import { BankManagerTab } from './components/BankManagerTab';
import { TeacherWarRoom } from './components/TeacherWarRoom';
import { StudentAuthModal } from './components/StudentAuthModal';
import { SiteFooter } from './components/SiteFooter';
import { SwUpdateBanner } from './components/SwUpdateBanner';

type MainTab = 'dashboard' | 'practice' | 'wrong' | 'print' | 'resources' | 'bank';

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [showTeacherRoom, setShowTeacherRoom] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [practicePreset, setPracticePreset] = useState<{
    mode?: PracticeMode;
    category?: QuestionCategory | 'all';
    type?: QuestionType | 'mixed';
    count?: number;
    title?: string;
  } | null>(null);
  const [leaderboard, setLeaderboard] = useState<WeeklyEffortEntry[]>([]);

  const [profile, setProfile] = useState<StudentProfile | null>(() => loadStudentProfile());
  const [records, setRecords] = useState<PracticeRecord[]>(() => loadRecords());
  const [wrongBook, setWrongBook] = useState<WrongWordEntry[]>(() => loadWrongBook());
  const [customQuestions, setCustomQuestions] = useState<Question[]>(() => loadCustomQuestions());
  const [syncState, setSyncState] = useState<'local' | 'synced' | 'syncing' | 'queued'>(() =>
    loadStudentProfile() ? 'synced' : 'local',
  );
  const [printJob, setPrintJob] = useState<PrintJobConfig | null>(null);

  const allQuestions = useMemo(() => {
    const seen = new Set<string>();
    const list: Question[] = [];
    for (const q of [...customQuestions, ...BUILTIN_QUESTIONS]) {
      if (!seen.has(q.id)) {
        seen.add(q.id);
        list.push(q);
      }
    }
    return list;
  }, [customQuestions]);

  const stats = useMemo(
    () => computeDashboardStats(records, wrongBook, allQuestions),
    [records, wrongBook, allQuestions],
  );

  // 開頁檢查是否為老師派任務連結、載入雲端校本題庫／本週努力榜 & 排乾離線重送佇列
  useEffect(() => {
    const task = parseTaskFromSearch(window.location.search);
    if (task) {
      setPracticePreset({
        mode: 'quick',
        category: task.category,
        type: task.type,
        count: task.count,
        title: task.title || '老師指定練習任務',
      });
      setActiveTab('practice');
    }

    void fetchWeeklyLeaderboard().then((entries) => {
      if (entries.length > 0) setLeaderboard(entries);
    });

    void fetchCloudCustomQuestions().then((cloudQs) => {
      if (cloudQs.length > 0) {
        setCustomQuestions((prev) => {
          const map = new Map<string, Question>();
          prev.forEach((q) => map.set(q.id, q));
          cloudQs.forEach((q) => map.set(q.id, q));
          const merged = Array.from(map.values());
          saveCustomQuestions(merged);
          return merged;
        });
      }
    });
    if (profile) {
      void drainRetryQueue(profile).then((flushed) => {
        if (flushed > 0) setSyncState('synced');
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const triggerSync = async (
    nextRecords: PracticeRecord[],
    nextWrong: WrongWordEntry[],
    prof: StudentProfile | null = profile,
  ) => {
    if (!prof) {
      setSyncState('local');
      return;
    }
    setSyncState('syncing');
    const res = await syncStudentData(prof, nextRecords, nextWrong);
    setSyncState(res.ok ? 'synced' : res.queued ? 'queued' : 'local');
    if (res.ok) {
      void fetchWeeklyLeaderboard().then((entries) => {
        if (entries.length > 0) setLeaderboard(entries);
      });
    }
  };

  const handleCompleteSession = (
    record: PracticeRecord,
    wrongIds: string[],
    reviewedCorrectIds: string[],
  ) => {
    const nextRecords = [...records, record];
    let nextWrong = wrongBook;
    const now = new Date();
    for (const id of wrongIds) {
      nextWrong = recordWrongAttempt(nextWrong, id, now);
    }
    for (const id of reviewedCorrectIds) {
      nextWrong = recordCorrectReview(nextWrong, id, now);
    }
    setRecords(nextRecords);
    setWrongBook(nextWrong);
    saveRecords(nextRecords);
    saveWrongBook(nextWrong);
    void triggerSync(nextRecords, nextWrong);
  };

  const handleMarkWrongManual = (questionId: string) => {
    const nextWrong = recordWrongAttempt(wrongBook, questionId);
    setWrongBook(nextWrong);
    saveWrongBook(nextWrong);
    void triggerSync(records, nextWrong);
  };

  const handleReopenWord = (questionId: string) => {
    const nextWrong = recordWrongAttempt(wrongBook, questionId);
    setWrongBook(nextWrong);
    saveWrongBook(nextWrong);
    void triggerSync(records, nextWrong);
  };

  const handleAuthenticated = (payload: {
    profile: StudentProfile;
    records: PracticeRecord[];
    wrongBook: WrongWordEntry[];
    customQuestions: Question[];
  }) => {
    // 合併本機與雲端紀錄（依 recordId 去重）
    const recMap = new Map<string, PracticeRecord>();
    [...payload.records, ...records].forEach((r) => recMap.set(r.recordId, r));
    const mergedRecords = Array.from(recMap.values()).sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );
    const mergedWrong = mergeWrongBooks(wrongBook, payload.wrongBook);

    setProfile(payload.profile);
    saveStudentProfile(payload.profile);
    setRecords(mergedRecords);
    saveRecords(mergedRecords);
    setWrongBook(mergedWrong);
    saveWrongBook(mergedWrong);

    if (payload.customQuestions.length > 0) {
      const qMap = new Map<string, Question>();
      customQuestions.forEach((q) => qMap.set(q.id, q));
      payload.customQuestions.forEach((q) => qMap.set(q.id, q));
      const mergedQ = Array.from(qMap.values());
      setCustomQuestions(mergedQ);
      saveCustomQuestions(mergedQ);
    }

    void triggerSync(mergedRecords, mergedWrong, payload.profile);
  };

  const handleTriggerPrint = (job: PrintJobConfig) => {
    setPrintJob(job);
    // 確保頂層 #printable-report 渲染完成後再觸發原生列印
    setTimeout(() => {
      window.print();
    }, 180);
  };

  const handleSyncCloudBank = async (): Promise<number> => {
    const cloudQs = await fetchCloudCustomQuestions();
    if (cloudQs.length > 0) {
      const qMap = new Map<string, Question>();
      customQuestions.forEach((q) => qMap.set(q.id, q));
      cloudQs.forEach((q) => qMap.set(q.id, q));
      const merged = Array.from(qMap.values());
      setCustomQuestions(merged);
      saveCustomQuestions(merged);
    }
    return cloudQs.length;
  };

  const navItems: Array<{ key: MainTab; label: string; badge?: number }> = [
    { key: 'dashboard', label: '🏠 努力儀表板' },
    { key: 'practice', label: '🎯 實戰道場' },
    { key: 'wrong', label: '📕 錯字攻克本', badge: stats.activeWrongCount || undefined },
    { key: 'print', label: '🖨️ 紙本模擬卷' },
    { key: 'resources', label: '📚 資源攻略庫' },
    { key: 'bank', label: '🗂️ 題庫管理' },
  ];

  const studentLabel = profile ? `${profile.nickname}（${profile.studentId}）` : '';

  return (
    <>
      {/* 頂層獨立列印節點：絕不被 screen-app-shell 包裹（符合 pdf-export-print-best-practice） */}
      <PrintableReport job={printJob} />

      <div className="screen-app-shell min-h-screen flex flex-col">
        {showTeacherRoom ? (
          <TeacherWarRoom
            allQuestions={allQuestions}
            onBackHome={() => setShowTeacherRoom(false)}
            onTriggerPrint={handleTriggerPrint}
            onCloudQuestionAdded={() => void handleSyncCloudBank()}
          />
        ) : (
          <>
            {/* 頁首 */}
            <header
              className="text-white relative overflow-hidden"
              style={{
                background: 'linear-gradient(135deg, #15263d 0%, #1e3a5f 65%, #2b507e 100%)',
              }}
            >
              <div className="site-container pt-5 pb-6 lg:py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <img
                    src="./icon-192.png"
                    alt="國小國語字音字形訓練平台"
                    width={64}
                    height={64}
                    className="w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 rounded-2xl shadow-lg border-2 border-white/25 bg-white shrink-0"
                  />
                  <div>
                    <h1 className="text-lg sm:text-2xl lg:text-3xl font-extrabold tracking-tight leading-snug">
                      國小國語字音字形訓練平台
                    </h1>
                    <p className="text-xs sm:text-sm lg:text-base text-slate-200 mt-0.5">
                      高年級語文競賽培訓道場｜審訂題庫・艾賓浩斯錯字本・正式 200 題模擬卷
                    </p>
                  </div>
                </div>

                {/* 右上雲端同步狀態膠囊 */}
                <div className="flex items-center gap-2 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 lg:px-5 lg:py-3 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-xs sm:text-sm lg:text-base font-bold text-white cursor-pointer transition"
                  >
                    {syncState === 'syncing' ? (
                      <RefreshCw className="w-4 h-4 animate-spin text-amber-200" />
                    ) : profile ? (
                      <Cloud className="w-4 h-4 text-emerald-300" />
                    ) : (
                      <CloudOff className="w-4 h-4 text-slate-300" />
                    )}
                    <span>
                      {profile
                        ? `${profile.nickname}${syncState === 'queued' ? '（待補送）' : ''}`
                        : '選手登入同步'}
                    </span>
                  </button>
                </div>
              </div>
            </header>

            {/* 置頂響應式導覽列 */}
            <nav className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#e5dcc9] shadow-xs">
              <div className="site-container flex items-center justify-between">
                <div className="flex items-center overflow-x-auto no-scrollbar gap-1.5 lg:gap-2.5 py-2 w-full">
                  {navItems.map((item) => {
                    const active = activeTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setActiveTab(item.key)}
                        className={`shrink-0 px-3.5 py-2.5 lg:px-5 lg:py-3 rounded-xl text-xs sm:text-sm lg:text-base font-bold transition cursor-pointer inline-flex items-center gap-2 ${
                          active
                            ? 'bg-[#1e3a5f] text-white shadow-xs'
                            : 'text-slate-700 hover:bg-[#f3ede0] hover:text-[#1e3a5f]'
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.badge !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                              active ? 'bg-[#c84b31] text-white' : 'bg-[#fdf0ec] text-[#c84b31]'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </nav>

            {/* 主內容 */}
            <main className="flex-1 site-container py-6 lg:py-8">
              {activeTab === 'dashboard' && (
                <DashboardTab
                  stats={stats}
                  leaderboard={leaderboard}
                  onStartQuick={(category) => {
                    setPracticePreset({ mode: 'quick', category });
                    setActiveTab('practice');
                  }}
                  onStartMock200={() => {
                    setPracticePreset({ mode: 'mock200' });
                    setActiveTab('practice');
                  }}
                  onStartWrongReview={() => {
                    setPracticePreset({ mode: 'wrongReview' });
                    setActiveTab('practice');
                  }}
                  onStartPolyphoneTwin={() => {
                    setPracticePreset({ mode: 'polyphoneTwin' });
                    setActiveTab('practice');
                  }}
                  onGoPrint={() => setActiveTab('print')}
                />
              )}

              {activeTab === 'practice' && (
                <PracticeTab
                  allQuestions={allQuestions}
                  wrongBook={wrongBook}
                  initialPreset={practicePreset}
                  onPresetConsumed={() => setPracticePreset(null)}
                  onCompleteSession={handleCompleteSession}
                  onMarkWrongManual={handleMarkWrongManual}
                />
              )}

              {activeTab === 'wrong' && (
                <WrongBookTab
                  allQuestions={allQuestions}
                  wrongBook={wrongBook}
                  onStartWrongReview={() => {
                    setPracticePreset({ mode: 'wrongReview' });
                    setActiveTab('practice');
                  }}
                  onPrintWrongSheet={(qs) =>
                    handleTriggerPrint({
                      kind: 'wrongSheet',
                      title: '個人專屬字音字形錯字加強訂正卷',
                      subtitle: '針對個人待攻克錯字生成，請以正楷工整訂正 3 遍',
                      questions: qs,
                      showAnswers: true,
                      studentLabel,
                    })
                  }
                  onReopenWord={handleReopenWord}
                />
              )}

              {activeTab === 'print' && (
                <PrintCenterTab
                  allQuestions={allQuestions}
                  wrongBook={wrongBook}
                  studentLabel={studentLabel}
                  onTriggerPrint={handleTriggerPrint}
                />
              )}

              {activeTab === 'resources' && <ResourcesTab />}

              {activeTab === 'bank' && (
                <BankManagerTab
                  builtinQuestions={BUILTIN_QUESTIONS}
                  customQuestions={customQuestions}
                  onAddCustomQuestion={(q) => {
                    const next = [q, ...customQuestions];
                    setCustomQuestions(next);
                    saveCustomQuestions(next);
                  }}
                  onImportCustomQuestions={(qs) => {
                    const map = new Map<string, Question>();
                    customQuestions.forEach((q) => map.set(q.id, q));
                    qs.forEach((q) => map.set(q.id, q));
                    const next = Array.from(map.values());
                    setCustomQuestions(next);
                    saveCustomQuestions(next);
                  }}
                  onDeleteCustomQuestion={(id) => {
                    const next = customQuestions.filter((q) => q.id !== id);
                    setCustomQuestions(next);
                    saveCustomQuestions(next);
                  }}
                  onSyncCloudBank={handleSyncCloudBank}
                />
              )}
            </main>

            {/* 完整四區品牌頁尾 */}
            <SiteFooter
              totalQuestions={allQuestions.length}
              onNavigate={(target) => {
                if (target === 'teacher') {
                  setShowTeacherRoom(true);
                } else {
                  setActiveTab(target);
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {/* 前台左下角低調隱藏教師戰情室入口（符合 admin-route-back-to-home） */}
            <button
              type="button"
              onClick={() => setShowTeacherRoom(true)}
              className="hidden-admin-btn no-print"
              title="教師培訓戰情室"
              aria-label="教師培訓戰情室"
            >
              ⚙️
            </button>
          </>
        )}

        <StudentAuthModal
          open={authOpen}
          onClose={() => setAuthOpen(false)}
          currentProfile={profile}
          onAuthenticated={handleAuthenticated}
          onLogout={() => {
            setProfile(null);
            saveStudentProfile(null);
            setSyncState('local');
          }}
        />

        <SwUpdateBanner />
      </div>
    </>
  );
}
