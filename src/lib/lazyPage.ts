import { createElement, lazy, useState, type ComponentType } from 'react';

type LazyPage<P> = ComponentType<P> & {
  /** 先把程式載好；斷線時不會丟錯誤，之後用到會再載一次 */
  preload: () => Promise<void>;
};

/** 用到才下載的分頁；已經先載好的會直接顯示，不會閃一下「載入中」 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>): LazyPage<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;

  const fetchPage = () => {
    pending ??= load().then(
      (page) => (loaded = page),
      (err: unknown) => {
        pending = null;
        throw err;
      },
    );
    return pending;
  };

  const Deferred = lazy(() => fetchPage().then((page) => ({ default: page })));

  function Page(props: P) {
    // 開啟時就固定用哪一個，中途換掉會讓分頁重來，作答到一半的內容會不見
    const [Component] = useState<ComponentType<P>>(() => loaded ?? Deferred);
    return createElement(Component, props);
  }

  return Object.assign(Page, {
    preload: () =>
      fetchPage().then(
        () => undefined,
        () => undefined,
      ),
  });
}
