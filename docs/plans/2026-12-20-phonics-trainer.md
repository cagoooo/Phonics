# 國小高年級「國語字音字形」全方位訓練平台 — 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Follow strict TDD (`superpowers-tdd`) for every core logic module and verify before done (`superpowers-verify-before-done`).

**Goal:** 打造並正式上線一套超越現有字音字形網站的國小高年級國語字音字形訓練平台（React + Vite + TypeScript + Tailwind + PWA on GitHub Pages + GAS/Google Sheets 後端 via clasp）。

**Architecture:** 前端採模組化 SPA（6 大主頁籤 + 獨立教師培訓戰情室），內建 320+ 題依教育部審訂標準校對的結構化題庫、六模態實戰引擎、艾賓浩斯 SRS 錯題本、頂層獨立 `window.print()` 紙本模擬卷引擎、全網資源攻略總庫、版本閘門 SW 更新通知與三層 Chunk 自癒；後端以 `gas/Code.gs` 透過 `Content-Type: text/plain` POST 與 Google 試算表雙向同步學生進度、錯題與校本題庫。

**Tech Stack:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Lucide React, Vitest, Google Apps Script (`clasp -u school`), Python Pillow (Favicon/OG 生成)。

---

## 檔案架構總覽

```text
h:\Phonics\
├── .gitignore
├── .github/workflows/deploy.yml       # 自動測試、建置並部署至 GitHub Pages
├── index.html                         # 完整繁中 SEO / OG / Twitter / Favicon / Manifest
├── package.json
├── vite.config.ts                     # base './', BUILD_VERSION 注入、version.json & sw.js 蓋章
├── vitest.config.ts
├── tsconfig.json
├── public/
│   ├── manifest.webmanifest
│   ├── sw.js                          # 版本閘門 SW（不 precache index.html、navigate no-cache）
│   ├── favicon.ico / favicon-16.png / favicon-32.png
│   ├── apple-touch-icon.png / icon-192.png / icon-512.png
│   ├── icon-maskable-192.png / icon-maskable-512.png
│   └── og-preview.png                 # 1200x630 繁中社群分享卡
├── scripts/
│   └── generate_assets.py             # 以教育部楷書＋正黑體生成全套圖示與 OG 卡並更新 hash
├── gas/
│   ├── appsscript.json
│   ├── .claspignore
│   └── Code.gs                        # 試算表冪等初始化 setup() + 學生/教師 JSON API
└── src/
    ├── main.tsx                       # SW 註冊、chunk 自癒全域監聽、ErrorBoundary
    ├── App.tsx                        # 主版面、導覽列、頁尾、左下隱藏後台入口、列印兄弟節點
    ├── index.css                      # 書卷暖白主題變數 + 完整 @media print 雙欄考卷規則
    ├── types/index.ts                 # 全站核心 TypeScript 型別
    ├── data/
    │   ├── soundQuestions.ts          # 160+ 字音題（破音多音字、日常易誤讀、聲調鼻音、歷屆高頻）
    │   ├── shapeQuestions.ts          # 160+ 字形題（形近字辨析、成語易錯字、歷屆高頻）
    │   ├── questions.ts               # 題庫彙總與查詢輔助
    │   └── resources.ts               # 全網官方/縣市/學校資源總庫、扣分地雷圖鑑、8 週培訓計畫
    ├── lib/
    │   ├── scoring.ts                 # 計分（0.5 分/題）、速度（題/分）、稱號晉級、儀表板統計
    │   ├── srs.ts                     # 艾賓浩斯錯題排程（1→3→7天、連對3次攻克）
    │   ├── zhuyin.ts                  # 注音鍵盤拼組與標準化比對（輕聲置前、二三四聲置後）
    │   ├── csv.ts                     # 題庫與錯字 CSV 匯入/匯出（含 UTF-8 BOM、引號跳脫）
    │   ├── swVersionGate.ts           # SW 版本閘門比較與防假更新循環邏輯
    │   ├── storage.ts                 # localStorage 持久化、學生設定、離線同步佇列
    │   ├── gasClient.ts               # GAS POST API 封裝與重試機制
    │   ├── geminiClient.ts            # 選配 Gemini API（AI 拆字口訣、家長通知信）
    │   ├── soundFx.ts                 # Web Audio 計時提示音與答題回饋音
    │   └── __tests__/                 # 全套 Vitest 單元測試
    └── components/
        ├── ErrorBoundary.tsx          # 第三層 Chunk 自癒與友善錯誤回饋
        ├── SwUpdateBanner.tsx         # 立體書卷風 SW 更新提示卡（測驗中自動靜默）
        ├── StudentAuthModal.tsx       # 班級+座號+4碼通關碼同步視窗
        ├── SiteFooter.tsx             # 完整四區品牌頁尾（Made with ❤️ by 阿凱老師）
        ├── DashboardTab.tsx           # 努力儀表板 + SVG 雙軌趨勢圖 + 弱項長條分析
        ├── PracticeTab.tsx            # 六模態實戰道場（短測/200題模擬/紙本計時/注音拼組/筆畫/閃卡）
        ├── WrongBookTab.tsx           # SRS 錯字攻克本 + AI 口訣 + 辭典/筆順直連
        ├── PrintCenterTab.tsx         # 紙本模擬卷設定中心
        ├── PrintableReport.tsx        # 頂層 #printable-report（200 題雙欄考卷/紅字解答/錯字加強卷）
        ├── ResourcesTab.tsx           # 全網資源總庫 + 扣分地雷圖鑑 + 8 週備賽計畫
        ├── BankManagerTab.tsx         # 題庫搜尋/新增/CSV 匯入匯出/校本題庫同步
        └── TeacherWarRoom.tsx         # 教師培訓戰情室（登入前後雙邊返回前台鈕、Top 20 錯字榜）
```

---

## 任務拆解

- [x] **Task 1**: 建立 `.gitignore`、初始化專案結構與 Vite/Vitest/Tailwind 配置，確認測試框架可運行。
- [ ] **Task 2**: TDD 開發核心演算法模組（`scoring.ts`、`srs.ts`、`zhuyin.ts`、`csv.ts`、`swVersionGate.ts`），每個模組嚴格先寫 failing test → 看失敗 → 寫實作 → 看全綠。
- [ ] **Task 3**: 編寫 320+ 題教育部審訂校對題庫（`soundQuestions.ts` + `shapeQuestions.ts`）與完整資源攻略庫（`resources.ts`），撰寫自動化題庫完整性測試驗證 0 錯誤。
- [ ] **Task 4**: 實作儲存層、GAS 雙向同步客戶端、Web Audio 音效、Gemini 選配助教，以及六大主頁籤＋頂層 `PrintableReport`＋`TeacherWarRoom`＋完整四區頁尾。
- [ ] **Task 5**: 撰寫 `gas/Code.gs` 與 `appsscript.json`，建立 `scripts/generate_assets.py` 產出全套 Favicon、PWA Icons 與 1200×630 OG 分享卡並填入真實 hash，實作 `sw.js` 版本閘門與三層 chunk 自癒。
- [ ] **Task 6**: 執行全套 Vitest 測試、TypeScript 檢查、Vite 正式建置、本機多視口 RWD 實測（375px / 768px / 1280px）與敏感字串掃描。
- [ ] **Task 7**: 建立 GitHub repo `cagoooo/Phonics` 與 Pages 自動部署，用 `clasp -u school` 建立並部署 GAS 後端試算表，完成正式站與 `/exec` 端點實測驗證。
