import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function getStableBuildVersion(): { appVersion: string; gitSha: string; buildVersion: string } {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'));
  const appVersion = String(pkg.version || '1.0.0');
  let gitSha = process.env.GITHUB_SHA?.slice(0, 8) || '';
  if (!gitSha) {
    try {
      gitSha = execSync('git rev-parse --short=8 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim();
    } catch {
      gitSha = 'localdev';
    }
  }
  const runNumber = process.env.GITHUB_RUN_NUMBER;
  const buildVersion = runNumber ? `${appVersion}-${gitSha}-r${runNumber}` : `${appVersion}-${gitSha}`;
  return { appVersion, gitSha, buildVersion };
}

function pwaVersionStampPlugin() {
  const { appVersion, gitSha, buildVersion } = getStableBuildVersion();
  return {
    name: 'pwa-version-stamp',
    transformIndexHtml(html: string) {
      return html
        .replace(/__APP_VERSION__/g, appVersion)
        .replace(/__PAGE_BUILD_VERSION__/g, buildVersion);
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({
          version: appVersion,
          buildVersion,
          gitSha,
        }, null, 2),
      });
    },
    closeBundle() {
      const distSw = path.resolve(__dirname, 'dist', 'sw.js');
      if (fs.existsSync(distSw)) {
        const raw = fs.readFileSync(distSw, 'utf8');
        const stamped = raw.replace(/__BUILD_VERSION__/g, buildVersion);
        fs.writeFileSync(distSw, stamped, 'utf8');
      }
    },
  };
}

const { appVersion, buildVersion } = getStableBuildVersion();

export default defineConfig({
  base: './',
  build: {
    // Vite 7 起預設只支援 Safari 16.4／Chrome 111 以上，這裡維持原本範圍以相容學校舊平板
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
  },
  plugins: [react(), tailwindcss(), pwaVersionStampPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUILD_VERSION__: JSON.stringify(buildVersion),
  },
});
