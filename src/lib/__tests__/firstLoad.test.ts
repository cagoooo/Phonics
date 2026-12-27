import fs from 'node:fs';
import path from 'node:path';
import { createElement, Suspense, type ComponentType } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptChunkSelfHeal, isChunkLoadError } from '../../components/ErrorBoundary';
import { lazyPage } from '../lazyPage';

describe('第一次開啟：畫面先出來', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

  it('字型設定檔不擋住畫面', () => {
    const blocking = html
      .replace(/<noscript>[\s\S]*?<\/noscript>/g, '')
      .match(/<link[^>]*fonts\.googleapis\.com\/css2[^>]*>/g);
    expect(blocking).toHaveLength(1);
    expect(blocking?.[0]).toContain('media="print"');
    expect(blocking?.[0]).toContain(`onload="this.media='all'"`);
  });

  it('程式還沒下載完，就先看得到網站名稱', () => {
    const root = html.slice(html.indexOf('<div id="root">'), html.indexOf('<script type="module"'));
    expect(root).toContain('國語字音字形訓練平台（國小・國中語文競賽）');
    expect(root).toContain('載入中');
  });
});

describe('分頁程式用到才載入', () => {
  const Page = ({ name }: { name: string }) => createElement('p', null, `這是${name}`);
  const render = (C: ComponentType<{ name: string }>) =>
    renderToString(createElement(Suspense, { fallback: '載入中' }, createElement(C, { name: '道場' })));

  it('先載好的分頁直接顯示，不會閃一下載入中', async () => {
    const Lazy = lazyPage(async () => Page);
    expect(render(Lazy)).toContain('載入中');
    await Lazy.preload();
    expect(render(Lazy)).toContain('這是道場');
    expect(render(Lazy)).not.toContain('載入中');
  });

  it('預先載入時斷線不會跳錯誤，之後可以再載一次，載好後不重複下載', async () => {
    const load = vi
      .fn<() => Promise<ComponentType<{ name: string }>>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValue(Page);
    const Lazy = lazyPage(load);
    await expect(Lazy.preload()).resolves.toBeUndefined();
    await Lazy.preload();
    await Lazy.preload();
    expect(load).toHaveBeenCalledTimes(2);
    expect(render(Lazy)).toContain('這是道場');
  });
});

describe('分頁程式載入失敗', () => {
  const reload = vi.fn();
  const deleteCache = vi.fn(async () => true);
  const unregister = vi.fn(async () => true);
  const flags = new Map<string, string>();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    flags.clear();
    const caches = { keys: async () => ['phonics-static-1'], delete: deleteCache };
    vi.stubGlobal('caches', caches);
    vi.stubGlobal('window', { caches, location: { reload } });
    vi.stubGlobal('navigator', { serviceWorker: { getRegistrations: async () => [{ unregister }] } });
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => flags.get(k) ?? null,
      setItem: (k: string, v: string) => flags.set(k, v),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('只是斷線時，不清掉離線用的檔案，也不重新整理', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await attemptChunkSelfHeal()).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(deleteCache).not.toHaveBeenCalled();
    expect(unregister).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('連得到網站時（舊檔案被新版換掉），清快取並重新整理，而且只做一次', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
    expect(await attemptChunkSelfHeal()).toBe(true);
    expect(await attemptChunkSelfHeal()).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(deleteCache).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    'Failed to fetch dynamically imported module: https://example.test/assets/a.js',
    'error loading dynamically imported module: https://example.test/assets/a.js',
    'Importing a module script failed.',
  ])('認得各種瀏覽器的說法：%s', (message) => {
    expect(isChunkLoadError(message)).toBe(true);
  });
});
