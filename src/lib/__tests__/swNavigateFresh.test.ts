import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('sw.js safety & freshness contract', () => {
  const swPath = path.resolve(process.cwd(), 'public', 'sw.js');
  const swCode = fs.readFileSync(swPath, 'utf8');

  it('does not precache index.html so Vite hashed chunks never stale-404', () => {
    const precacheMatch = swCode.match(/PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\]/);
    expect(precacheMatch).not.toBeNull();
    expect(precacheMatch?.[1]).not.toMatch(/index\.html/i);
  });

  it('bypasses HTTP cache on navigate requests with redirect manual', () => {
    expect(swCode).toContain("cache: 'no-cache'");
    expect(swCode).toContain("redirect: 'manual'");
  });

  it('implements GET_VERSION and SKIP_WAITING message handlers', () => {
    expect(swCode).toContain("event.data.type === 'GET_VERSION'");
    expect(swCode).toContain("event.data.type === 'SKIP_WAITING'");
  });
});
