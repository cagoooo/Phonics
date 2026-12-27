export type QuestionType = 'sound' | 'shape';

/** 題目所屬學程組別（未填或舊校本題預設視為國小組） */
export type GradeLevel = 'elementary' | 'junior';

/** 使用者目前切換的訓練組別範圍 */
export type LevelScope = 'elementary' | 'junior' | 'all';

export type QuestionCategory =
  | '破音多音字'
  | '日常易誤讀'
  | '聲調與鼻音'
  | '形近字辨析'
  | '成語易錯字'
  | '綜合精選題'
  | '校本自訂';

export interface Question {
  id: string;
  type: QuestionType;
  level?: GradeLevel;
  category: QuestionCategory;
  difficulty: 1 | 2 | 3;
  phrase: string;
  targetChar: string;
  targetIndex?: number;
  answer: string;
  choices: string[];
  explanation: string;
  strokeTip?: string;
  source: string;
}

export interface WrongWordEntry {
  questionId: string;
  wrongCount: number;
  consecutiveCorrect: number;
  nextReviewAt: string;
  lastWrongAt: string;
  status: 'active' | 'mastered';
}

export type PracticeMode =
  | 'quick'
  | 'mock200'
  | 'paper200'
  | 'zhuyinBuild'
  | 'strokeDrill'
  | 'wrongReview'
  | 'polyphoneTwin'
  | 'shapeTwin';

export interface PracticeRecord {
  recordId: string;
  timestamp: string;
  mode: PracticeMode;
  soundCorrect: number;
  soundTotal: number;
  shapeCorrect: number;
  shapeTotal: number;
  score: number;
  durationSec: number;
  speedQpm: number;
  wrongIds: string[];
}

export interface ClassInfo {
  classId: string;
  className: string;
}

export interface StudentProfile {
  studentId: string;
  /** 改版前就登入的石門學生沒有這個欄位 */
  classId?: string;
  classNo: string;
  seatNo: string;
  nickname: string;
  pinHash: string;
}

export interface TeacherStudentSummary {
  studentId: string;
  classNo: string;
  seatNo: string;
  nickname: string;
  practiceCount: number;
  totalQuestions: number;
  avgScore: number;
  avgSpeedQpm: number;
  activeWrongCount: number;
  lastActiveAt: string;
  recentRecords: PracticeRecord[];
  activeWrongIds: string[];
}

export interface TeacherDashboardData {
  className?: string;
  students: TeacherStudentSummary[];
  topWrongWords: Array<{
    questionId: string;
    totalWrong: number;
    studentCount: number;
  }>;
  customQuestionCount: number;
  updatedAt: string;
}

export interface PrintJobConfig {
  kind: 'mock200' | 'answer200' | 'wrongSheet' | 'customQuiz';
  title: string;
  subtitle?: string;
  questions: Question[];
  showAnswers: boolean;
  studentLabel?: string;
  headerOrg?: string;
  layout?: 'horizontal' | 'vertical';
}

/** 公開榮譽榜資料：不可加入班級、座號或學號 */
export interface WeeklyEffortEntry {
  nickname: string;
  weeklyQuestions: number;
  weeklyPractices: number;
  masteredCount: number;
  avgSpeedQpm: number;
}
