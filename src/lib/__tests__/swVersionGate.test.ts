import { describe, expect, it } from 'vitest';
import { createTakeoverGate, isNewerSwVersion, parseSwVersion } from '../swVersionGate';

describe('swVersionGate', () => {
  it('parses semver + git sha + optional run number', () => {
    expect(parseSwVersion('1.2.0-a1b2c3d4-r15')).toEqual({
      semver: [1, 2, 0],
      hash: 'a1b2c3d4',
      run: 15,
    });
    expect(parseSwVersion('1.10.0-ff00aa11')).toEqual({
      semver: [1, 10, 0],
      hash: 'ff00aa11',
      run: null,
    });
  });

  it('accepts newer semver including numeric 1.10 vs 1.9', () => {
    expect(isNewerSwVersion('1.10.0-abc12345', '1.9.9-def67890')).toBe(true);
    expect(isNewerSwVersion('1.9.9-def67890', '1.10.0-abc12345')).toBe(false);
  });

  it('ignores identical versions or older CDN residuals', () => {
    expect(isNewerSwVersion('1.0.0-a1b2c3d4-r5', '1.0.0-a1b2c3d4-r5')).toBe(false);
    expect(isNewerSwVersion('1.0.0-a1b2c3d4-r6', '1.0.0-a1b2c3d4-r5')).toBe(false);
    expect(isNewerSwVersion('0.9.5-zzzz1111', '1.0.0-a1b2c3d4')).toBe(false);
  });

  it('accepts same semver with different commit hash (hotfix)', () => {
    expect(isNewerSwVersion('1.0.0-new12345-r8', '1.0.0-old99999-r7')).toBe(true);
  });

  it('fails open when version string is missing or unparseable', () => {
    expect(isNewerSwVersion('custom-v2', '1.0.0-a1b2c3d4')).toBe(true);
  });
});

describe('createTakeoverGate', () => {
  it('第一次造訪：首次安裝接管不重新整理，之後出新版才重新整理', () => {
    const needsReload = createTakeoverGate(false);
    expect(needsReload()).toBe(false);
    expect(needsReload()).toBe(true);
  });

  it('以前來過：新版接管就重新整理', () => {
    expect(createTakeoverGate(true)()).toBe(true);
  });
});
