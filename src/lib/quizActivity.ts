let active = false;
const listeners = new Set<(isActive: boolean) => void>();

export function setQuizActive(next: boolean): void {
  if (active === next) return;
  active = next;
  listeners.forEach((fn) => fn(active));
}

export function isQuizActive(): boolean {
  return active;
}

export function subscribeQuizActive(fn: (isActive: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
