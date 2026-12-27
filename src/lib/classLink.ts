import type { LevelScope, StudentProfile } from '../types';

/** 石門國小的保留代碼，對應沒有前綴的既有學號（與 gas/Code.gs 的 HOME_CLASS_ID 相同） */
export const HOME_CLASS_ID = 'smes';
export const HOME_CLASS_NAME = '石門國小';

const CLASS_ID = /^[a-hjkmnp-z][a-hjkmnp-z2-9]{7}$/;

/** 從班級連結、網址參數或直接貼上的代碼取出班級代碼；格式不對回傳 null */
export function extractClassId(input: string): string | null {
  const text = input.trim();
  const fromUrl = /[?&]class=([^&#]*)/.exec(text);
  const id = (fromUrl ? fromUrl[1] : text).toLowerCase();
  return id === HOME_CLASS_ID || CLASS_ID.test(id) ? id : null;
}

export function buildClassUrl(baseUrl: string, classId: string, level?: LevelScope): string {
  const url = new URL(baseUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set('class', classId);
  if (level && level !== 'elementary') {
    url.searchParams.set('level', level);
  }
  return url.toString();
}

/** 拿掉網址上的班級代碼，其他參數（例如老師派的任務）保留 */
export function withoutClassParam(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('class');
  return url.toString();
}

export function siteBaseUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

/** 沒有記錄班級的是改版前就登入的石門學生 */
export function classIdOf(profile: Pick<StudentProfile, 'classId'>): string {
  return profile.classId || HOME_CLASS_ID;
}

/** 給人看的班級座號（studentId 可能帶有班級代碼前綴，不直接顯示） */
export function seatLabel(who: { classNo: string; seatNo: string }): string {
  return `${who.classNo}-${who.seatNo.padStart(2, '0')}`;
}
