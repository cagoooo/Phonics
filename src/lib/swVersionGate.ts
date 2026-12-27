export interface ParsedSwVersion {
  semver: [number, number, number];
  hash: string;
  run: number | null;
}

export function parseSwVersion(v: string): ParsedSwVersion | null {
  const m = v.trim().match(/^(\d+)\.(\d+)\.(\d+)-([0-9a-z]+)(?:-r(\d+))?/i);
  if (!m) return null;
  return {
    semver: [Number(m[1]), Number(m[2]), Number(m[3])],
    hash: m[4].toLowerCase(),
    run: m[5] !== undefined ? Number(m[5]) : null,
  };
}

/**
 * 判斷 waiting / 遠端版本是否真的比目前 active / 頁面版本新：
 * - 完全相同 → false
 * - semver 數值較新 → true；較舊（CDN 殘留）→ false
 * - 同 semver 同 hash（即使重跑 run 不同）→ false（避免假更新循環）
 * - 同 semver 不同 hash（hotfix）→ true
 * - 無法解析 → fail-open (true)
 */
export function isNewerSwVersion(candidateVer: string, currentVer: string): boolean {
  if (!candidateVer || !currentVer) return true;
  if (candidateVer === currentVer) return false;
  const cand = parseSwVersion(candidateVer);
  const curr = parseSwVersion(currentVer);
  if (!cand || !curr) return true;

  for (let i = 0; i < 3; i++) {
    if (cand.semver[i] > curr.semver[i]) return true;
    if (cand.semver[i] < curr.semver[i]) return false;
  }
  return cand.hash !== curr.hash;
}

/**
 * 判斷 Service Worker 接管頁面時要不要重新整理。
 * 第一次造訪時頁面本來就是最新的，重新整理只會打斷正在載入的班級連結；之後的接管才是換版。
 */
export function createTakeoverGate(hasController: boolean): () => boolean {
  let controlled = hasController;
  return () => {
    const isUpdate = controlled;
    controlled = true;
    return isUpdate;
  };
}
