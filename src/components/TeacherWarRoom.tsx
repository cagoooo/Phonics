import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  Printer,
  RefreshCw,
  Sparkles,
  Users,
  AlertTriangle,
  Copy,
  Check,
  PlusCircle,
  Link2,
} from 'lucide-react';
import { ClassShareCard } from './ClassShareCard';
import { CreateClassForm } from './CreateClassForm';
import { ResetPinDialog } from './ResetPinDialog';
import {
  buildClassUrl,
  extractClassId,
  HOME_CLASS_ID,
  HOME_CLASS_NAME,
  seatLabel,
  siteBaseUrl,
} from '../lib/classLink';
import { describeLastActive, STALE_DAYS } from '../lib/lastActive';
import { buildTaskShareUrl } from '../lib/taskLink';
import type {
  ClassInfo,
  LevelScope,
  PrintJobConfig,
  Question,
  QuestionCategory,
  QuestionType,
  TeacherDashboardData,
  TeacherStudentSummary,
} from '../types';
import { fetchTeacherDashboard, teacherAddCloudQuestion } from '../lib/gasClient';
import { generateParentLetter } from '../lib/geminiClient';
import {
  loadActiveClass,
  loadGasUrl,
  loadTeacherClass,
  saveGasUrl,
  saveTeacherClass,
} from '../lib/storage';

interface TeacherWarRoomProps {
  allQuestions: Question[];
  initialMode: 'enter' | 'create';
  onBackHome: () => void;
  onTriggerPrint: (job: PrintJobConfig) => void;
  onCloudQuestionAdded: () => void;
}

export function TeacherWarRoom({
  allQuestions,
  initialMode,
  onBackHome,
  onTriggerPrint,
  onCloudQuestionAdded,
}: TeacherWarRoomProps) {
  const [pin, setPin] = useState('');
  const [authedPin, setAuthedPin] = useState('');
  const [mode, setMode] = useState(initialMode);
  const [classInput, setClassInput] = useState(() => {
    const known = loadTeacherClass() ?? loadActiveClass();
    return known && known.classId !== HOME_CLASS_ID ? buildClassUrl(siteBaseUrl(), known.classId) : '';
  });
  const [classInfo, setClassInfo] = useState<ClassInfo>({
    classId: HOME_CLASS_ID,
    className: HOME_CLASS_NAME,
  });
  const [justCreated, setJustCreated] = useState(false);
  const isHome = classInfo.classId === HOME_CLASS_ID;
  const [gasUrl, setGasUrl] = useState(loadGasUrl());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<TeacherStudentSummary | null>(null);
  const [resettingStudent, setResettingStudent] = useState<TeacherStudentSummary | null>(null);

  // AI 家長回報信
  const [letter, setLetter] = useState('');
  const [letterLoading, setLetterLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // 老師一鍵派任務連結
  const [taskLevel, setTaskLevel] = useState<LevelScope>('elementary');
  const [taskCat, setTaskCat] = useState<QuestionCategory | 'all'>('成語易錯字');
  const [taskType, setTaskType] = useState<QuestionType | 'mixed'>('mixed');
  const [taskCount, setTaskCount] = useState<number>(30);
  const [taskTitle, setTaskTitle] = useState<string>('本週成語易錯字特訓');
  const [taskCopied, setTaskCopied] = useState(false);

  // 雲端校本新增題目表單
  const [newType, setNewType] = useState<QuestionType>('sound');
  const [newCat, setNewCat] = useState<QuestionCategory>('校本自訂');
  const [newPhrase, setNewPhrase] = useState('');
  const [newTarget, setNewTarget] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [newWrong, setNewWrong] = useState('');
  const [newExp, setNewExp] = useState('');
  const [addStatus, setAddStatus] = useState('');

  const qMap = useMemo(() => {
    const m = new Map<string, Question>();
    allQuestions.forEach((q) => m.set(q.id, q));
    return m;
  }, [allQuestions]);

  const enterClass = async (classId: string, rawPin: string) => {
    const res = await fetchTeacherDashboard(rawPin, classId);
    const info = { classId, className: res.className || HOME_CLASS_NAME };
    setClassInfo(info);
    saveTeacherClass(info);
    setData(res);
    setAuthedPin(rawPin);
  };

  const handleClassCreated = async (info: ClassInfo, rawPin: string) => {
    // 先記住班級，就算下一步連線失敗也不會弄丟剛建立的連結
    saveTeacherClass(info);
    setClassInput(buildClassUrl(siteBaseUrl(), info.classId));
    setJustCreated(true);
    try {
      await enterClass(info.classId, rawPin);
    } catch {
      setMode('enter');
      setError('班級已建立成功，但連線中斷，請先把下方的班級連結存起來，再輸入密碼進入');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const classId = classInput.trim() ? extractClassId(classInput) : HOME_CLASS_ID;
    if (!classId) {
      setError('這不是完整的班級連結，請重新複製一次');
      return;
    }
    if (gasUrl.trim()) saveGasUrl(gasUrl.trim());
    if (!loadGasUrl()) {
      setError('請先填入已部署的 GAS /exec 後端網址');
      return;
    }
    setLoading(true);
    try {
      await enterClass(classId, pin.trim());
    } catch (err) {
      const msg = err instanceof Error ? err.message : '驗證失敗';
      setError(
        msg.includes('TEACHER_PIN_NOT_CONFIGURED')
          ? '尚未在 Google 試算表設定教師管理密碼，請先於試算表上方選單「🏫 字音字形後台 → 🔑 變更教師戰情室密碼」設定'
          : msg.includes('INVALID_TEACHER_PIN')
            ? classId === HOME_CLASS_ID
              ? '教師管理密碼不正確；其他學校的老師請先貼上自己的班級連結'
              : '老師密碼不正確，請再確認一次'
            : msg.includes('TOO_MANY_ATTEMPTS')
              ? '密碼錯誤太多次，請 10 分鐘後再試'
              : msg.includes('CLASS_NOT_FOUND')
                ? '找不到這個班級，請確認班級連結是否完整'
                : `無法連線至教師戰情室（${msg}）`,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (!authedPin) return;
    setLoading(true);
    try {
      const res = await fetchTeacherDashboard(authedPin, classInfo.classId);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  const handlePrintTopWrong = () => {
    if (!data) return;
    const qs = data.topWrongWords
      .map((w) => qMap.get(w.questionId))
      .filter((q): q is Question => Boolean(q));
    if (qs.length === 0) return;
    onTriggerPrint({
      kind: 'wrongSheet',
      title: `全隊共同高頻錯字週考加強卷（Top ${qs.length}）`,
      subtitle: '由教師培訓戰情室自動彙整全隊最常失分字詞，請工整訂正 3 遍',
      questions: qs,
      showAnswers: true,
      studentLabel: isHome ? '石門國小語文競賽培訓隊' : classInfo.className,
      headerOrg: isHome ? undefined : classInfo.className,
    });
  };

  const handleGenLetter = async (st: TeacherStudentSummary) => {
    setLetterLoading(true);
    setLetter('');
    try {
      const phrases = st.activeWrongIds
        .slice(0, 8)
        .map((id) => qMap.get(id)?.phrase)
        .filter((p): p is string => Boolean(p));
      const text = await generateParentLetter(
        st,
        phrases,
        isHome ? '桃園市龍潭區石門國民小學' : '語文競賽培訓隊',
      );
      setLetter(text);
    } catch (err) {
      setLetter(err instanceof Error ? err.message : 'AI 生成失敗');
    } finally {
      setLetterLoading(false);
    }
  };

  const handleAddCloudQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddStatus('');
    const dist = newWrong
      .split(/[,，|、\s]+/)
      .map((s) => s.trim())
      .filter((s) => s && s !== newAnswer.trim());
    if (!newPhrase.trim() || !newTarget.trim() || !newAnswer.trim() || dist.length < 3) {
      setAddStatus('請填寫詞語、考點、正解與 3 個干擾選項');
      return;
    }
    const q: Question = {
      id: `SC${Date.now().toString(36).toUpperCase()}`,
      type: newType,
      category: newCat,
      difficulty: 2,
      phrase: newPhrase.trim(),
      targetChar: newTarget.trim(),
      answer: newAnswer.trim(),
      choices: [newAnswer.trim(), dist[0], dist[1], dist[2]],
      explanation: newExp.trim() || '學校培訓專用補充題',
      source: '校本試算表題庫',
    };
    try {
      await teacherAddCloudQuestion(authedPin, q);
      setNewPhrase('');
      setNewTarget('');
      setNewAnswer('');
      setNewWrong('');
      setNewExp('');
      setAddStatus('✅ 已寫入 Google 試算表「校本題庫」，全校學生立即同步生效！');
      onCloudQuestionAdded();
      void handleRefresh();
    } catch (err) {
      setAddStatus(`寫入失敗：${err instanceof Error ? err.message : '未知錯誤'}`);
    }
  };

  // ==================== 登入前畫面（必備首屏返回前台按鈕！） ====================
  if (!data) {
    return (
      <div className="min-h-screen bg-[#fbf8f1] py-6 lg:py-10 px-4">
        <div className="max-w-2xl mx-auto space-y-5">
          {/* 必備：登入前首屏可見返回按鈕 */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#d6c9b2] text-sm font-bold text-[#1e3a5f] hover:bg-[#f3ede0] cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>返回前台首頁</span>
            </button>
            <span className="text-xs font-bold text-slate-500">開放全國國小・國中老師免費使用</span>
          </div>

          <div className="paper-card p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#1e3a5f] text-white flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-[#1e3a5f]">🏫 教師培訓戰情室</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  即時查看全隊努力度、答題速度與共同錯字 Top 20（密碼由 GAS 安全驗證）
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#f3ede0]" role="tablist">
              {(
                [
                  ['enter', '🔓 進入我的班級'],
                  ['create', '✨ 建立新班級'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mode === key}
                  onClick={() => {
                    setMode(key);
                    setError('');
                  }}
                  className={`py-2.5 rounded-xl text-sm font-bold cursor-pointer transition ${
                    mode === key ? 'bg-white text-[#1e3a5f] shadow-xs' : 'text-slate-600 hover:text-[#1e3a5f]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === 'create' && <CreateClassForm onCreated={handleClassCreated} />}

            <form onSubmit={handleLogin} className={mode === 'enter' ? 'space-y-4' : 'hidden'}>
              <div>
                <label htmlFor="teacher-class-link" className="block text-xs font-bold text-slate-700 mb-1">
                  班級連結（石門國小老師請留空）
                </label>
                <input
                  id="teacher-class-link"
                  type="text"
                  autoComplete="off"
                  value={classInput}
                  onChange={(e) => setClassInput(e.target.value)}
                  placeholder="貼上建立班級時拿到的連結"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d6c9b2] bg-white text-sm focus:outline-none focus:border-[#1e3a5f]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">老師密碼</label>
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="請輸入這個班級的老師密碼"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d6c9b2] bg-white text-sm focus:outline-none focus:border-[#1e3a5f]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">GAS 後端網址</label>
                <input
                  type="url"
                  value={gasUrl}
                  onChange={(e) => setGasUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#d6c9b2] bg-slate-50 text-xs"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-[#fdf0ec] border border-[#f5c2b6] text-xs font-semibold text-[#c84b31]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="neo-press w-full py-3 rounded-xl bg-[#1e3a5f] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {loading ? '驗證連線中…' : '🔓 進入教師培訓戰情室'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 登入後戰情面板（必備首屏返回前台按鈕！） ====================
  const totalPractices = data.students.reduce((s, st) => s + st.practiceCount, 0);
  const totalAnswered = data.students.reduce((s, st) => s + st.totalQuestions, 0);
  const reachedSpeedCount = data.students.filter((st) => st.avgSpeedQpm >= 20).length;

  return (
    <div className="min-h-screen bg-[#fbf8f1] py-6 lg:py-8">
      <div className="site-container space-y-6">
        {/* 必備：登入後首屏可見返回按鈕 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#d6c9b2] text-sm font-bold text-[#1e3a5f] hover:bg-[#f3ede0] cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>返回前台首頁</span>
            </button>
            <div>
              <h1 className="text-xl font-extrabold text-[#1e3a5f]">🏫 教師培訓戰情室｜{classInfo.className}</h1>
              <div className="text-xs text-slate-500">
                最後更新：{new Date(data.updatedAt).toLocaleString('zh-TW')} · 校本題庫 {data.customQuestionCount} 題
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1e3a5f] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> 重新整理試算表數據
          </button>
        </div>

        <ClassShareCard classInfo={classInfo} justCreated={justCreated} />

        {/* 全隊摘要 KPI */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="paper-card p-4">
            <div className="text-xs font-bold text-slate-500 flex items-center justify-between">
              <span>已登記選手數</span>
              <Users className="w-4 h-4 text-[#1e3a5f]" />
            </div>
            <div className="text-3xl font-black text-[#1e3a5f] mt-1">{data.students.length}</div>
          </div>
          <div className="paper-card p-4">
            <div className="text-xs font-bold text-slate-500">全隊累計練習回數</div>
            <div className="text-3xl font-black text-[#1e3a5f] mt-1">{totalPractices}</div>
          </div>
          <div className="paper-card p-4">
            <div className="text-xs font-bold text-slate-500">全隊累計刷題量</div>
            <div className="text-3xl font-black text-[#2d6a4f] mt-1">{totalAnswered}</div>
          </div>
          <div className="paper-card p-4">
            <div className="text-xs font-bold text-slate-500">速度達 20 題／分人數</div>
            <div className="text-3xl font-black text-[#c84b31] mt-1">
              {reachedSpeedCount} / {data.students.length}
            </div>
          </div>
        </div>

        {/* 全隊選手努力度總表 */}
        <div className="paper-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#1e3a5f]">📊 選手努力度與速度總覽表</h2>
            <span className="text-xs text-slate-500">點選任一位選手可查看詳細弱點與生成家長回饋信</span>
          </div>

          {data.students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 bg-[#fbf8f1] rounded-2xl">
              目前試算表尚無正式學生練習紀錄，學生登入同步練習後就會即時出現在這裡！
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-[#1e3a5f] text-white text-left text-xs break-keep">
                    <th className="py-2.5 px-2 lg:px-3 rounded-tl-xl">班級座號／<wbr />代號</th>
                    <th className="py-2.5 px-2 lg:px-3">最近<wbr />上線</th>
                    <th className="py-2.5 px-2 lg:px-3">練習<wbr />回數</th>
                    <th className="py-2.5 px-2 lg:px-3">累計<wbr />題數</th>
                    <th className="py-2.5 px-2 lg:px-3">平均<wbr />得分</th>
                    <th className="py-2.5 px-2 lg:px-3">平均<wbr />速度</th>
                    <th className="py-2.5 px-2 lg:px-3">待攻克<wbr />錯字</th>
                    <th className="py-2.5 px-2 lg:px-3 rounded-tr-xl">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efe8da]">
                  {data.students.map((st) => {
                    const active = describeLastActive(st.lastActiveAt);
                    return (
                      <tr key={st.studentId} className="hover:bg-[#fbf8f1]">
                        <td className="py-2.5 px-2 lg:px-3 font-bold text-[#1e3a5f]">
                          {st.nickname}{' '}
                          <span className="text-xs font-normal text-slate-500 whitespace-nowrap">({seatLabel(st)})</span>
                        </td>
                        <td
                          className={`py-2.5 px-2 lg:px-3 whitespace-nowrap ${active.stale ? 'font-bold text-[#c84b31]' : ''}`}
                          title={active.detail}
                        >
                          {active.label}
                        </td>
                        <td className="py-2.5 px-2 lg:px-3 whitespace-nowrap">{st.practiceCount} 次</td>
                        <td className="py-2.5 px-2 lg:px-3 font-bold whitespace-nowrap">{st.totalQuestions} 題</td>
                        <td className="py-2.5 px-2 lg:px-3 font-bold text-[#1e3a5f] whitespace-nowrap">{st.avgScore} 分</td>
                        <td className="py-2.5 px-2 lg:px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${
                              st.avgSpeedQpm >= 20
                                ? 'bg-[#eaf5ef] text-[#2d6a4f]'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {st.avgSpeedQpm} 題/分
                          </span>
                        </td>
                        <td className="py-2.5 px-2 lg:px-3 font-bold text-[#c84b31] whitespace-nowrap">{st.activeWrongCount} 字</td>
                        <td className="py-2.5 px-2 lg:px-3">
                          <div className="flex flex-col lg:flex-row gap-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStudent(st);
                                setLetter('');
                              }}
                              className="px-3 py-1 rounded-full bg-[#f3ede0] hover:bg-[#1e3a5f] hover:text-white text-xs font-bold text-[#1e3a5f] cursor-pointer"
                            >
                              查看診斷
                            </button>
                            <button
                              type="button"
                              onClick={() => setResettingStudent(st)}
                              className="px-3 py-1 rounded-full bg-white border border-[#d6c9b2] hover:border-[#c84b31] hover:text-[#c84b31] text-xs font-bold text-slate-600 cursor-pointer"
                            >
                              重設通關碼
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">
                「最近上線」是最後一次登入或交卷的日子，滿 {STALE_DAYS} 天沒上線會變成紅字
              </p>
            </div>
          )}
        </div>

        {/* 單一選手診斷與 AI 家長信 */}
        {selectedStudent && (
          <div className="paper-card p-5 border-2 border-[#1e3a5f]/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#1e3a5f]">
                  🔍 選手個別診斷：{selectedStudent.nickname}（{seatLabel(selectedStudent)}）
                </h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  最近上線（登入或交卷）：{describeLastActive(selectedStudent.lastActiveAt).detail || '沒有紀錄'}
                </div>
              </div>
              <button
                type="button"
                disabled={letterLoading}
                onClick={() => handleGenLetter(selectedStudent)}
                className="px-4 py-2 rounded-full bg-indigo-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {letterLoading ? '生成中…' : 'AI 產生家長練習回報信'}
              </button>
            </div>

            {selectedStudent.activeWrongIds.length > 0 && (
              <div>
                <div className="text-xs font-bold text-[#c84b31] mb-1.5">目前待加強錯字：</div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedStudent.activeWrongIds.slice(0, 20).map((id) => {
                    const q = qMap.get(id);
                    return (
                      <span
                        key={id}
                        className="px-2.5 py-1 rounded-lg bg-[#fdf0ec] border border-[#f5c2b6] text-xs font-bold text-[#9b2c1a]"
                      >
                        {q ? `${q.phrase}（${q.answer}）` : id}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {letter && (
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-indigo-800">💌 家長練習回饋短訊草稿</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(letter);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-bold text-indigo-700 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? '已複製' : '複製給家長'}
                  </button>
                </div>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed m-0">{letter}</p>
              </div>
            )}
          </div>
        )}

        {/* 老師一鍵派發指定任務連結 */}
        <div className="paper-card p-5 space-y-3 border-2 border-[#1e3a5f]/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[#1e3a5f] flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-[#c84b31]" /> 📨 一鍵產生學生指定任務連結
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                貼到班級 LINE 群組，學生點開網址就會直接跳進老師指定的題型與題數開練！
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select
              value={taskLevel}
              onChange={(e) => setTaskLevel(e.target.value as LevelScope)}
              aria-label="指定任務組別"
              className="px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-xs font-bold"
            >
              <option value="elementary">🏫 國小組</option>
              <option value="junior">🎓 國中組</option>
              <option value="all">🔥 跨組挑戰</option>
            </select>
            <select
              value={taskCat}
              onChange={(e) => setTaskCat(e.target.value as QuestionCategory | 'all')}
              className="px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-xs font-bold"
            >
              <option value="all">全部分類混合</option>
              <option value="破音多音字">破音多音字</option>
              <option value="日常易誤讀">日常易誤讀</option>
              <option value="聲調與鼻音">聲調與鼻音</option>
              <option value="形近字辨析">形近字辨析</option>
              <option value="成語易錯字">成語易錯字</option>
              <option value="綜合精選題">綜合精選題</option>
              <option value="校本自訂">校本自訂</option>
            </select>
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as QuestionType | 'mixed')}
              className="px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-xs font-bold"
            >
              <option value="mixed">字音＋字形混合</option>
              <option value="sound">純字音</option>
              <option value="shape">純字形</option>
            </select>
            <select
              value={taskCount}
              onChange={(e) => setTaskCount(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-xs font-bold"
            >
              <option value={15}>15 題</option>
              <option value={20}>20 題</option>
              <option value={30}>30 題</option>
              <option value={50}>50 題</option>
              <option value={100}>100 題</option>
            </select>
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="任務名稱（如：第4週回家練習）"
              className="px-3 py-2 rounded-xl border border-[#d6c9b2] bg-white text-xs"
            />
          </div>
          {(() => {
            const shareUrl = buildTaskShareUrl(siteBaseUrl(), {
              category: taskCat,
              type: taskType,
              count: taskCount,
              title: taskTitle,
              classId: classInfo.classId,
              level: taskLevel,
            });
            return (
              <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#d6c9b2] bg-[#fbf8f1] text-xs font-mono text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(shareUrl);
                    setTaskCopied(true);
                    setTimeout(() => setTaskCopied(false), 2000);
                  }}
                  className="neo-press px-5 py-2.5 rounded-xl bg-[#c84b31] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  {taskCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {taskCopied ? '已複製任務網址！' : '複製派任務網址'}
                </button>
              </div>
            );
          })()}
        </div>

        {/* 全隊共同高頻錯字 Top 20 + 直接寫入雲端試算表校本題庫 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className={`paper-card p-5 space-y-3 ${isHome ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#c84b31] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> 全隊共同高頻錯字 Top 20
              </h2>
              <button
                type="button"
                disabled={data.topWrongWords.length === 0}
                onClick={handlePrintTopWrong}
                className="neo-press px-3.5 py-1.5 rounded-full bg-[#c84b31] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> 一鍵印出全隊週考加強卷
              </button>
            </div>
            {data.topWrongWords.length === 0 ? (
              <p className="text-xs text-slate-500">尚無足夠全隊錯字統計資料</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.topWrongWords.map((item, idx) => {
                  const q = qMap.get(item.questionId);
                  return (
                    <div
                      key={item.questionId}
                      className="p-3 rounded-xl bg-[#fbf8f1] border border-[#e5dcc9] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-kai text-base font-bold text-[#1e3a5f] truncate">
                          {idx + 1}. {q ? q.phrase : item.questionId}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          正解：<strong className="text-[#2d6a4f]">{q?.answer || '—'}</strong> · {item.studentCount} 位選手答錯
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-[#fdf0ec] text-[#c84b31] text-xs font-extrabold shrink-0">
                        錯 {item.totalWrong} 次
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 校本題庫是全站共用的，只開放石門國小管理 */}
          {isHome && (
            <form onSubmit={handleAddCloudQuestion} className="paper-card p-5 lg:col-span-5 space-y-3">
              <h2 className="text-base font-extrabold text-[#1e3a5f] flex items-center gap-1.5">
                <PlusCircle className="w-4 h-4 text-[#2d6a4f]" /> 新增題目到全校 Google 試算表
              </h2>
              <p className="text-xs text-slate-500">寫入後全體選手一打開網站就會同步加入這題！</p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as QuestionType)}
                  className="px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs font-bold bg-white"
                >
                  <option value="sound">字音題</option>
                  <option value="shape">字形題</option>
                </select>
                <select
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value as QuestionCategory)}
                  className="px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs font-bold bg-white"
                >
                  <option value="校本自訂">校本自訂</option>
                  <option value="破音多音字">破音多音字</option>
                  <option value="形近字辨析">形近字辨析</option>
                  <option value="成語易錯字">成語易錯字</option>
                  <option value="綜合精選題">綜合精選題</option>
                </select>
              </div>
              <input
                type="text"
                value={newPhrase}
                onChange={(e) => setNewPhrase(e.target.value)}
                placeholder={newType === 'sound' ? '詞語（如：說服大家）' : '詞語（如：名（　）其實）'}
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newTarget}
                  onChange={(e) => setNewTarget(e.target.value)}
                  placeholder={newType === 'sound' ? '目標字（說）' : '注音（ㄈㄨˋ）'}
                  className="px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
                />
                <input
                  type="text"
                  value={newAnswer}
                  onChange={(e) => setNewAnswer(e.target.value)}
                  placeholder={newType === 'sound' ? '正解（ㄕㄨㄟˋ）' : '正解（副）'}
                  className="px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
                />
              </div>
              <input
                type="text"
                value={newWrong}
                onChange={(e) => setNewWrong(e.target.value)}
                placeholder="3 個干擾選項（逗號分隔）"
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
              />
              <input
                type="text"
                value={newExp}
                onChange={(e) => setNewExp(e.target.value)}
                placeholder="解析與審訂說明"
                className="w-full px-3 py-2 rounded-xl border border-[#d6c9b2] text-xs"
              />
              {addStatus && <div className="text-xs font-bold text-[#2d6a4f]">{addStatus}</div>}
              <button
                type="submit"
                className="neo-press w-full py-2.5 rounded-xl bg-[#2d6a4f] text-white text-xs font-bold cursor-pointer"
              >
                ☁️ 寫入 Google 試算表校本題庫
              </button>
            </form>
          )}
        </div>
      </div>

      {resettingStudent && (
        <ResetPinDialog
          student={resettingStudent}
          classId={classInfo.classId}
          teacherPin={authedPin}
          onClose={() => setResettingStudent(null)}
        />
      )}
    </div>
  );
}
