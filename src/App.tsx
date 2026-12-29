import { Suspense, useEffect, useMemo, useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import type {
  ClassInfo,
  LevelScope,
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
import { BUILTIN_QUESTIONS, ELEMENTARY_QUESTIONS, JUNIOR_QUESTIONS } from './data/questions';
import { filterByLevelScope, parseLevelFromSearch } from './lib/level';
import {
  classIdOf,
  extractClassId,
  HOME_CLASS_ID,
  HOME_CLASS_NAME,
  seatLabel,
  withoutClassParam,
} from './lib/classLink';
import { toCurrentCategory } from './lib/category';
import { parseTaskFromSearch } from './lib/taskLink';
import { computeDashboardStats } from './lib/scoring';
import { mergeWrongBooks, recordCorrectReview, recordWrongAttempt } from './lib/srs';
import {
  isDataOwner,
  loadActiveClass,
  loadCustomQuestions,
  loadLevelScope,
  loadPrintHeaderOrg,
  loadRecords,
  loadStudentProfile,
  loadWrongBook,
  saveActiveClass,
  saveCustomQuestions,
  saveDataOwner,
  saveLevelScope,
  saveRecords,
  saveStudentProfile,
  saveWrongBook,
} from './lib/storage';
import {
  drainRetryQueue,
  fetchCloudCustomQuestions,
  fetchWeeklyLeaderboard,
  getClassInfo,
  syncStudentData,
} from './lib/gasClient';
import { DashboardTab } from './components/DashboardTab';
import { LevelSwitcher } from './components/LevelSwitcher';
import { PrintableReport } from './components/PrintableReport';
import { StudentAuthModal } from './components/StudentAuthModal';
import { SiteFooter } from './components/SiteFooter';
import { SwUpdateBanner } from './components/SwUpdateBanner';
import { loadResumable } from './lib/practiceResume';
import { lazyPage } from './lib/lazyPage';

// 首頁用不到的分頁另外下載，第一次開啟才不用等全部程式
const PracticeTab = lazyPage(() => import('./components/PracticeTab').then((m) => m.PracticeTab));
const WrongBookTab = lazyPage(() => import('./components/WrongBookTab').then((m) => m.WrongBookTab));
const PrintCenterTab = lazyPage(() => import('./components/PrintCenterTab').then((m) => m.PrintCenterTab));
const ResourcesTab = lazyPage(() => import('./components/ResourcesTab').then((m) => m.ResourcesTab));
const BankManagerTab = lazyPage(() => import('./components/BankManagerTab').then((m) => m.BankManagerTab));
const TeacherWarRoom = lazyPage(() => import('./components/TeacherWarRoom').then((m) => m.TeacherWarRoom));
const LAZY_PAGES = [PracticeTab, WrongBookTab, PrintCenterTab, ResourcesTab, BankManagerTab, TeacherWarRoom];

const pageLoading = (
  <p role="status" className="min-h-[60vh] py-24 text-center text-base font-bold text-[#1e3a5f]">
    載入中，請稍等一下…
  </p>
);

type MainTab = 'dashboard' | 'practice' | 'wrong' | 'print' | 'resources' | 'bank';

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [teacherRoom, setTeacherRoom] = useState<'enter' | 'create' | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [practicePreset, setPracticePreset] = useState<{
    mode?: PracticeMode;
    category?: QuestionCategory | 'all';
    type?: QuestionType | 'mixed';
    count?: number;
    title?: string;
    taskKey?: string;
    level?: LevelScope;
    wrongQuestionIds?: string[];
    wrongLabel?: string;
  } | null>(null);
  const [practiceBusy, setPracticeBusy] = useState(false);
  const [leaderboard, setLeaderboard] = useState<WeeklyEffortEntry[]>([]);
  const [levelScope, setLevelScope] = useState<LevelScope>(
    () => parseLevelFromSearch(window.location.search) ?? loadLevelScope(),
  );

  const [profile, setProfile] = useState<StudentProfile | null>(() => loadStudentProfile());
  const [records, setRecords] = useState<PracticeRecord[]>(() => loadRecords());
  const [wrongBook, setWrongBook] = useState<WrongWordEntry[]>(() => loadWrongBook());
  const [customQuestions, setCustomQuestions] = useState<Question[]>(() => loadCustomQuestions());
  const [activeClass, setActiveClass] = useState<ClassInfo | null>(() => loadActiveClass());
  const [pendingClassLink, setPendingClassLink] = useState('');
  const [authNotice, setAuthNotice] = useState('');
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

  const scopedQuestions = useMemo(() => {
    const seen = new Set<string>();
    const list: Question[] = [];
    for (const q of [...customQuestions, ...filterByLevelScope(BUILTIN_QUESTIONS, levelScope)]) {
      if (!seen.has(q.id)) {
        seen.add(q.id);
        list.push(q);
      }
    }
    return list;
  }, [customQuestions, levelScope]);

  const handleChangeLevel = (next: LevelScope) => {
    setLevelScope(next);
    saveLevelScope(next);
  };

  const stats = useMemo(
    () => computeDashboardStats(records, wrongBook, scopedQuestions),
    [records, wrongBook, scopedQuestions],
  );

  // 榮譽牆只顯示自己班的；還沒加入班級的訪客看不到任何人的榮譽牆
  const wallClassId = profile ? classIdOf(profile) : (activeClass?.classId ?? '');
  const wallClassName = !wallClassId
    ? null
    : wallClassId === activeClass?.classId
      ? activeClass.className
      : wallClassId === HOME_CLASS_ID
        ? HOME_CLASS_NAME
        : '我們班';

  useEffect(() => {
    let stale = false;
    setLeaderboard([]);
    if (wallClassId) {
      void fetchWeeklyLeaderboard(wallClassId).then((entries) => {
        if (!stale) setLeaderboard(entries);
      });
    }
    return () => {
      stale = true;
    };
  }, [wallClassId]);

  const logout = () => {
    if (profile) saveDataOwner(profile);
    setProfile(null);
    saveStudentProfile(null);
    setSyncState('local');
  };

  const joinClass = (info: ClassInfo) => {
    setActiveClass(info);
    saveActiveClass(info);
    // 班級已經記住才從網址拿掉：太早拿掉，查詢途中重新整理就會遺失；不拿掉，離開班級後又會被加回去
    window.history.replaceState(null, '', withoutClassParam(window.location.href));
    setPendingClassLink('');
    if (profile && classIdOf(profile) === info.classId) return;
    if (profile) logout();
    setAuthOpen(true);
  };

  // 首頁出來後在背景依序載好其他分頁：切換不用等，網站更新後舊檔案被拿掉也不受影響
  useEffect(() => {
    const timer = setTimeout(async () => {
      for (const page of LAZY_PAGES) await page.preload();
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  // 開頁檢查是否為班級連結／老師派任務連結、組別網址參數、載入雲端校本題庫 & 排乾離線重送佇列
  useEffect(() => {
    const urlLevel = parseLevelFromSearch(window.location.search);
    if (urlLevel) {
      setLevelScope(urlLevel);
      saveLevelScope(urlLevel);
    }

    const task = parseTaskFromSearch(window.location.search);
    const taskKey = task
      ? toCurrentCategory([task.title, task.category, task.type, task.count, task.level ?? ''].join('|'))
      : '';
    const unfinished = loadResumable(profile?.studentId ?? '', allQuestions);
    if (unfinished && (!task || unfinished.taskKey === taskKey)) {
      // 上次做到一半（例如不小心重新整理），直接帶到可以接著做的地方，同一個任務也不重新出題
      setActiveTab('practice');
    } else if (task) {
      if (task.level) {
        setLevelScope(task.level);
        saveLevelScope(task.level);
      }
      setPracticePreset({
        mode: 'quick',
        category: task.category,
        type: task.type,
        count: task.count,
        title: task.title || '老師指定練習任務',
        taskKey,
        level: task.level,
      });
      setActiveTab('practice');
    }

    const classParam = new URLSearchParams(window.location.search).get('class');
    if (classParam !== null) {
      const link = `?class=${classParam}`;
      const linkClassId = extractClassId(link);
      const failed = () => {
        setPendingClassLink(link);
        setAuthOpen(true);
      };
      if (linkClassId) void getClassInfo(linkClassId).then(joinClass, failed);
      else failed();
    }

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
    // 忙線重試期間可能已經換人登入，或同一個人又同步了一次，這次的結果就不用顯示
    const current = loadStudentProfile();
    if (res.superseded || current?.studentId !== prof.studentId) return;
    setSyncState(res.ok ? 'synced' : res.queued ? 'queued' : 'local');
    if (res.pinChanged && current.pinHash === prof.pinHash) {
      logout();
      setAuthNotice('你的通關碼已經變更，請用新的通關碼重新登入，這台裝置上的練習都還在，登入後會自動上傳');
      setAuthOpen(true);
    }
    if (res.ok) {
      void fetchWeeklyLeaderboard(classIdOf(prof)).then((entries) => {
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
    // 共用電腦換人登入時，本機留下的是前一位的紀錄，不能併進新帳號
    const isSamePerson = isDataOwner(payload.profile);
    const localRecords = isSamePerson ? records : [];
    const localWrong = isSamePerson ? wrongBook : [];
    saveDataOwner(payload.profile);

    // 合併本機與雲端紀錄（依 recordId 去重）
    const recMap = new Map<string, PracticeRecord>();
    [...payload.records, ...localRecords].forEach((r) => recMap.set(r.recordId, r));
    const mergedRecords = Array.from(recMap.values()).sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );
    const mergedWrong = mergeWrongBooks(localWrong, payload.wrongBook);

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

  const studentLabel = profile ? `${profile.nickname}（${seatLabel(profile)}）` : '';
  const defaultHeaderOrg =
    activeClass && activeClass.classId !== HOME_CLASS_ID ? activeClass.className : '';

  return (
    <>
      {/* 頂層獨立列印節點：絕不被 screen-app-shell 包裹（符合 pdf-export-print-best-practice） */}
      <PrintableReport job={printJob} />

      <div className="screen-app-shell min-h-screen flex flex-col">
        {teacherRoom ? (
          <Suspense fallback={pageLoading}>
            <TeacherWarRoom
              allQuestions={allQuestions}
              initialMode={teacherRoom}
              onBackHome={() => setTeacherRoom(null)}
              onTriggerPrint={handleTriggerPrint}
              onCloudQuestionAdded={() => void handleSyncCloudBank()}
            />
          </Suspense>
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
                    alt="國語字音字形訓練平台（國小・國中語文競賽）"
                    width={64}
                    height={64}
                    className="w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 rounded-2xl shadow-lg border-2 border-white/25 bg-white shrink-0"
                  />
                  <div>
                    <h1 className="text-lg sm:text-2xl lg:text-3xl font-extrabold tracking-tight leading-snug">
                      國語字音字形訓練平台（國小・國中語文競賽）
                    </h1>
                    <p className="text-xs sm:text-sm lg:text-base text-slate-200 mt-0.5">
                      國小・國中語文競賽培訓道場｜自編練習題（對照教育部辭典）・艾賓浩斯錯字本・正式 200 題模擬卷
                    </p>
                  </div>
                </div>

                {/* 右上雲端同步狀態膠囊 */}
                <div className="flex items-center gap-2 self-start sm:self-center sm:shrink-0">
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
              <LevelSwitcher
                value={levelScope}
                elementaryCount={ELEMENTARY_QUESTIONS.length}
                juniorCount={JUNIOR_QUESTIONS.length}
                locked={activeTab === 'practice' && practiceBusy}
                onChange={handleChangeLevel}
              />
              <Suspense fallback={pageLoading}>
                {activeTab === 'dashboard' && (
                  <DashboardTab
                    levelScope={levelScope}
                    stats={stats}
                    leaderboard={leaderboard}
                    wallClassName={wallClassName}
                    onOpenTeacher={() => setTeacherRoom('create')}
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
                    onStartShapeTwin={() => {
                      setPracticePreset({ mode: 'shapeTwin' });
                      setActiveTab('practice');
                    }}
                    onGoPrint={() => setActiveTab('print')}
                  />
                )}

                {activeTab === 'practice' && (
                  <PracticeTab
                    levelScope={levelScope}
                    scopedQuestions={scopedQuestions}
                    allQuestions={allQuestions}
                    ownerId={profile?.studentId ?? ''}
                    wrongBook={wrongBook}
                    initialPreset={practicePreset}
                    onPresetConsumed={() => setPracticePreset(null)}
                    onBusyChange={setPracticeBusy}
                    onCompleteSession={handleCompleteSession}
                    onMarkWrongManual={handleMarkWrongManual}
                  />
                )}

                {activeTab === 'wrong' && (
                  <WrongBookTab
                    allQuestions={allQuestions}
                    wrongBook={wrongBook}
                    onStartWrongReview={(ids, label) => {
                      setPracticePreset({
                        mode: 'wrongReview',
                        wrongQuestionIds: ids,
                        wrongLabel: label,
                      });
                      setActiveTab('practice');
                    }}
                    onPrintWrongSheet={(qs, filterLabel) =>
                      handleTriggerPrint({
                        kind: 'wrongSheet',
                        title: filterLabel
                          ? `個人專屬「${filterLabel}」錯字加強訂正卷`
                          : '個人專屬字音字形錯字加強訂正卷',
                        subtitle: '針對個人待攻克錯字生成，請以正楷工整訂正 3 遍',
                        questions: qs,
                        showAnswers: true,
                        studentLabel,
                        headerOrg: loadPrintHeaderOrg() || defaultHeaderOrg || undefined,
                      })
                    }
                    onReopenWord={handleReopenWord}
                  />
                )}

                {activeTab === 'print' && (
                  <PrintCenterTab
                    levelScope={levelScope}
                    scopedQuestions={scopedQuestions}
                    allQuestions={allQuestions}
                    wrongBook={wrongBook}
                    studentLabel={studentLabel}
                    defaultHeaderOrg={defaultHeaderOrg}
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
              </Suspense>
            </main>

            {/* 完整四區品牌頁尾 */}
            <SiteFooter
              totalQuestions={allQuestions.length}
              onNavigate={(target) => {
                if (target === 'teacher') {
                  setTeacherRoom('enter');
                } else {
                  setActiveTab(target);
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {/* 前台左下角低調隱藏教師戰情室入口（符合 admin-route-back-to-home） */}
            <button
              type="button"
              onClick={() => setTeacherRoom('enter')}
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
          onClose={() => {
            setAuthOpen(false);
            setAuthNotice('');
          }}
          notice={authNotice}
          currentProfile={profile}
          activeClass={activeClass}
          pendingClassLink={pendingClassLink}
          onJoinClass={joinClass}
          onLeaveClass={() => {
            setActiveClass(null);
            saveActiveClass(null);
          }}
          onOpenTeacher={() => {
            setAuthOpen(false);
            setTeacherRoom('create');
          }}
          onAuthenticated={handleAuthenticated}
          onLogout={logout}
        />

        <SwUpdateBanner />
      </div>
    </>
  );
}
