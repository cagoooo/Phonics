/** 滿幾天沒上線就在戰情室標紅提醒；用一週，才不會每次放完週末全班都變紅 */
export const STALE_DAYS = 7;

export interface LastActive {
  /** 今天、昨天、N 天前，沒有紀錄時為「—」 */
  label: string;
  /** 確切日期與時間，沒有紀錄時為空字串 */
  detail: string;
  stale: boolean;
}

/** 日曆上的第幾天（依瀏覽器時區） */
const dayNumber = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;

/** 把後端給的最後上線時間（登入或交卷時更新）轉成老師一眼看懂的說法 */
export function describeLastActive(value: string | undefined, now: Date = new Date()): LastActive {
  // 試算表若自動轉成日期格式，後端會送來「… GMT+0800 (台北標準時間)」，去掉括號各家瀏覽器才都讀得懂
  const time = new Date((value ?? '').replace(/\s*\(.*\)\s*$/, ''));
  if (Number.isNaN(time.getTime())) return { label: '—', detail: '', stale: false };

  const days = Math.max(0, dayNumber(now) - dayNumber(time));
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    label: days === 0 ? '今天' : days === 1 ? '昨天' : `${days} 天前`,
    detail: `${time.getFullYear()}/${time.getMonth() + 1}/${time.getDate()} ${pad(time.getHours())}:${pad(time.getMinutes())}`,
    stale: days >= STALE_DAYS,
  };
}
