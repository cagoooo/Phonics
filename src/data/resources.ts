export interface ExternalResource {
  id: string;
  title: string;
  org: string;
  url: string;
  description: string;
  tags: string[];
  badge: string;
}

export interface DeductionTrap {
  id: string;
  title: string;
  severity: '致命（0分）' | '高頻扣分' | '細節提醒';
  rule: string;
  exampleBad: string;
  exampleGood: string;
  tip: string;
}

export interface TrainingWeek {
  week: number;
  phase: string;
  goal: string;
  studentTasks: string[];
  teacherFocus: string;
  targetSpeed: string;
}

export const OFFICIAL_RESOURCES: ExternalResource[] = [
  {
    id: 'moe-dict',
    title: '教育部《重編國語辭典修訂本》',
    org: '中華民國教育部',
    url: 'https://dict.revised.moe.edu.tw/',
    description: '收詞最多，查成語出處與詞義最方便；另外會列出「又音」，比賽要寫的是審訂音，兩邊不同時請對照《國語辭典簡編本》',
    tags: ['官方標準', '查讀音', '查詞義'],
    badge: '必備首選',
  },
  {
    id: 'moe-concise',
    title: '教育部《國語辭典簡編本》',
    org: '中華民國教育部',
    url: 'https://dict.concised.moe.edu.tw/',
    description: '為國小學生編的辭典，解釋淺白、一個詞通常只列一個標準讀音，平常查讀音先看這一本最清楚',
    tags: ['官方標準', '查讀音', '適合國小'],
    badge: '查音優先',
  },
  {
    id: 'moe-language',
    title: '教育部語文成果入口網（含《國語一字多音審訂表》）',
    org: '教育部終身教育司',
    url: 'https://language.moe.gov.tw/',
    description: '完整收錄《國語一字多音審訂表》、《常用國字標準字體表》與歷年全國語文競賽成果專輯',
    tags: ['審訂表', '官方規範', '成果專輯'],
    badge: '唯一準繩',
  },
  {
    id: 'moe-stroke',
    title: '教育部《國字標準字體筆順學習網》',
    org: '中華民國教育部',
    url: 'https://stroke-order.learningweb.moe.edu.tw/',
    description: '查詢每一個標準繁體國字的正確筆畫、點撇勾挑與動畫筆順，避免手寫筆畫錯漏被扣分',
    tags: ['標準字體', '筆順動畫', '手寫校對'],
    badge: '筆畫神器',
  },
  {
    id: 'moe-nlc',
    title: '教育部全國語文競賽官方網站',
    org: '全國語文競賽大會',
    url: 'https://nlc.moe.edu.tw/',
    description: '查詢最新年度全國語文競賽實施要點、國小組與國中組命題範圍、競賽規則與歷屆決賽官方資料',
    tags: ['實施要點', '全國賽規則', '官方公告'],
    badge: '大會官網',
  },
  {
    id: 'taoyuan-lang',
    title: '桃園市語文競賽官方網站',
    org: '桃園市政府教育局',
    url: 'https://lang.twnpo.com/',
    description: '桃園市分區複賽與市決賽簡章、公告、參賽須知與歷年競賽資訊（石門國小選手必查！）',
    tags: ['桃園市賽', '分區賽', '簡章公告'],
    badge: '在地必看',
  },
];

export const PRACTICE_SITES: ExternalResource[] = [
  {
    id: 'tiandiren',
    title: '天地人 — 國語字音字形線上測驗與歷屆試題',
    org: '天地人語文平台',
    url: 'https://www.tiandiren.tw/language-competition/',
    description: '提供國小／國中／高中分級 200 題線上短測、限時挑戰、辭典串聯與歷屆考題檔案整理',
    tags: ['分級題庫', '歷屆試題', '線上練習'],
    badge: '口碑推爆',
  },
  {
    id: 'hlc-word',
    title: '花蓮字音字形學習網',
    org: '花蓮縣明廉國小建置',
    url: 'https://word.hlc.edu.tw/',
    description: '全台經典超大規模免費字音字形題庫平台，支援闖關晉級、徽章與跨校競技練習',
    tags: ['海量題庫', '闖關晉級', '經典老牌'],
    badge: '萬題寶庫',
  },
  {
    id: 'html5-fun',
    title: 'HTML5 FUN（雄老師語文互動工具）',
    org: '台南大學附小 gsyan',
    url: 'https://gsyan888.github.io/html5_fun/',
    description: '免費免安裝的國語字音字形與生字互動小遊戲，適合培訓初期暖身與提升學習趣味',
    tags: ['互動遊戲', '免安裝', '初期暖身'],
    badge: '趣味暖身',
  },
  {
    id: 'wordwall-zhuyin',
    title: 'Wordwall 國小國語字音字形互動題庫',
    org: '全台第一線教師社群',
    url: 'https://wordwall.net/zh-tw/community/%E5%9C%8B%E5%B0%8F-%E5%AD%97%E9%9F%B3%E5%AD%97%E5%BD%A2',
    description: '彙整各版本國小老師自製的配對、翻牌與搶答小遊戲，適合課間 5 分鐘輕鬆刷詞彙',
    tags: ['課本同步', '配對遊戲', '教師社群'],
    badge: '彈性小練',
  },
  {
    id: 'taipei-doe',
    title: '臺北市教育局語文競賽資源專區',
    org: '臺北市政府教育局',
    url: 'https://www.doe.gov.taipei/Content_List.aspx?n=7486EC501BD468DC',
    description: '直轄市級語文競賽歷年命題趨勢、公告與培訓參考資料，難度貼近全國賽指標',
    tags: ['縣市考古題', '命題趨勢', '官方專區'],
    badge: '名校指標',
  },
  {
    id: 'google-archive-search',
    title: '全網各國小公開歷屆字音字形 PDF 考古題快速檢索',
    org: '全國各校教務處公開資源',
    url: 'https://www.google.com/search?q=%E5%85%A8%E5%9C%8B%E8%AA%9E%E6%96%87%E7%AB%B6%E8%B3%BD+%E5%9C%8B%E5%B0%8F%E7%B5%84+%E5%9C%8B%E8%AA%9E%E5%AD%97%E9%9F%B3%E5%AD%97%E5%BD%A2+%E8%80%83%E5%8F%A4%E9%A1%8C+pdf',
    description: '一鍵搜尋新北市安坑國小、新竹關埔國小、高雄龍華國小等各校無私整理之 100–114 年官方原卷 PDF 與解答',
    tags: ['原卷PDF', '100-114年', '紙本衝刺'],
    badge: '考古挖寶',
  },
  {
    id: 'google-junior-archive-search',
    title: '全國語文競賽「國中學生組」歷屆字音字形考古題快速檢索',
    org: '全國各縣市與國中公開資源',
    url: 'https://www.google.com/search?q=%E5%85%A8%E5%9C%8B%E8%AA%9E%E6%96%87%E7%AB%B6%E8%B3%BD+%E5%9C%8B%E4%B8%AD%E7%B5%84+%E5%9C%8B%E8%AA%9E%E5%AD%97%E9%9F%B3%E5%AD%97%E5%BD%A2+%E8%80%83%E5%8F%A4%E9%A1%8C+pdf',
    description: '搭配本站「國中組」400 題與直書模擬卷使用，快速檢索各縣市國中學生組歷屆試題與標準解答 PDF',
    tags: ['國中組', '歷屆試題', '紙本衝刺'],
    badge: '國中必查',
  },
  {
    id: 'taigi-sister',
    title: '姊妹站：臺灣台語字音字形訓練平台',
    org: '桃園市龍潭區石門國民小學 阿凱老師',
    url: 'https://cagoooo.github.io/TaigiPhonics/',
    description: '準備台語組的同學可以用，800 題練習附真人發音，還有臺羅拼組鍵盤和 15 分鐘模擬卷',
    tags: ['台語版', '姊妹站', '真人發音'],
    badge: '新上線',
  },
];

export const DEDUCTION_TRAPS: DeductionTrap[] = [
  {
    id: 'trap-erase',
    title: '1. 嚴禁塗改，一經塗改該題直接 0 分',
    severity: '致命（0分）',
    rule: '比賽限用藍色或黑色原子筆（或鋼筆）書寫，禁止使用立可帶、修正液，亦不可在原字上塗黑重寫',
    exampleBad: '把「勵」塗黑改成「厲」，或把二聲「ˊ」改描成三聲「ˇ」',
    exampleGood: '落筆前先默念 0.5 秒確認，下筆俐落工整不回頭塗抹',
    tip: '平常印本平台的紙本模擬卷練習時，就強制用藍筆、把立可帶收進鉛筆盒外，養成一次寫對的肌肉記憶',
  },
  {
    id: 'trap-polyphone',
    title: '2. 破音字只注「該詞語當下讀音」，不可加注本音',
    severity: '高頻扣分',
    rule: '題目給定語境詞語時，只需寫出該詞彙中依《國語一字多音審訂表》規定的唯一讀音',
    exampleBad: '「說服」的說寫成「ㄕㄨㄛ」，或同時寫「ㄕㄨㄟˋ（ㄕㄨㄛ）」',
    exampleGood: '直接工整寫出審訂音「ㄕㄨㄟˋ」',
    tip: '特別注意與口語習慣不同的高頻審訂音：說服（ㄕㄨㄟˋ）、混淆（ㄧㄠˊ）、綜合（ㄗㄨㄥˋ）、驟雨（ㄗㄡˋ）、品質（ㄓˊ）、友誼（ㄧˋ）、企業（ㄑㄧˋ）',
  },
  {
    id: 'trap-tone-pos',
    title: '3. 注音聲調位置與輕聲符號規範',
    severity: '高頻扣分',
    rule: '二聲「ˊ」、三聲「ˇ」、四聲「ˋ」標在最後一個注音符號右上方；輕聲「˙」必須標在第一個注音符號正上方（直式）或最前面',
    exampleBad: '三聲「ˇ」寫太扁像橫線、二聲「ˊ」與四聲「ˋ」傾斜方向模糊、輕聲點得太小看不見',
    exampleGood: '聲調角度清楚銳利：二聲由左下往右上撇、四聲由左上往右下頓、三聲明顯折角',
    tip: '閱卷老師 10 秒看一欄，聲調模糊不清一律從嚴判定失分！',
  },
  {
    id: 'trap-stroke',
    title: '4. 魔鬼筆畫：多一點、少一撇、部首混用全扣分',
    severity: '高頻扣分',
    rule: '一律依教育部《常用國字標準字體表》評閱，寫簡體字、異體字或俗字一律不計分',
    exampleBad: '示字旁「視、祝」多寫一點變衣字旁；「拔、跋」漏右上點；「己、已、巳」封口不分；「戌、戍、戊、戎」混寫',
    exampleGood: '對照《國字標準字體筆順網》記住每組易錯字的魔鬼部位',
    tip: '本平台「字形魔鬼筆畫・九宮格盲寫」與「形近字雙胞胎對決」已將國小與國中組最愛考的筆畫地雷逐題標紅，每週刷一次最有效',
  },
  {
    id: 'trap-time',
    title: '5. 時間管理：10 分鐘 200 題＝每分鐘至少 20 題！',
    severity: '細節提醒',
    rule: '每題僅有 3 秒思考加書寫時間，時間到聽到「起立」口令必須立刻停筆，逾時作答將受違規處分',
    exampleBad: '卡在某一題冷僻字苦思 30 秒，導致後面 20 題會寫的根本沒寫完',
    exampleGood: '3 秒想不出來立刻先空下跳過，全部掃完一輪有餘裕再回頭補寫',
    tip: '設定目標：第 5 分鐘必須完成第 100 題（字音全完），進度落後立刻加速！',
  },
];

export const TRAINING_WEEKS: TrainingWeek[] = [
  {
    week: 1,
    phase: '海選與觀念建立',
    goal: '認識 10 分鐘 200 題賽制、建立「審訂音優先於口語」的正確觀念',
    studentTasks: ['完成首次 50 題摸底測驗建立個人基準線', '讀完「評審扣分地雷圖鑑」五大規則'],
    teacherFocus: '透過教師戰情室掌握選手起點速度與字音／字形強弱分布',
    targetSpeed: '10–12 題／分',
  },
  {
    week: 2,
    phase: '破音字地毯式扎根',
    goal: '攻克國小／國中核心破音多音字，根治口語誤讀',
    studentTasks: ['每天「破音多音字」短測 20 題＋注音聲調拼組 10 題', '將答錯字逐筆點開教育部辭典查詞例'],
    teacherFocus: '帶學生朗讀成對破音字（如供不應求 vs 供奉、千載難逢 vs 載歌載舞）',
    targetSpeed: '12–14 題／分',
  },
  {
    week: 3,
    phase: '形近字與魔鬼筆畫',
    goal: '建立部首辨義反射神經，消滅點撇錯誤',
    studentTasks: ['每天「形近字雙胞胎對決」＋「九宮格盲寫」20 題，不看選項手寫對照紅字', '印出錯字加強卷手寫 3 遍'],
    teacherFocus: '特別抽檢 示/衣旁、戌戍戊戎、辨辯辮瓣、燥躁噪、暄喧、搏膊 的手寫字跡',
    targetSpeed: '14–16 題／分',
  },
  {
    week: 4,
    phase: '成語易錯字全面掃描',
    goal: '熟背國小／國中必考高頻易錯成語正字',
    studentTasks: ['每天「成語易錯字」30 題＋錯題消滅戰清零到期錯字', '挑戰週考紙本 100 題（可選純字形衝刺卷）'],
    teacherFocus: '從戰情室印出「全隊共同高頻錯字 Top 20」做團體重點講解',
    targetSpeed: '15–17 題／分',
  },
  {
    week: 5,
    phase: '速度突破訓練期',
    goal: '把反應速度從「想得出來」提升到「3 秒反射作答」',
    studentTasks: ['開始每兩天 1 次 100 題限時測驗', '每日賽前閃卡速讀 3 分鐘'],
    teacherFocus: '訓練「卡題超過 3 秒立刻跳過」的考場節奏紀律',
    targetSpeed: '17–19 題／分',
  },
  {
    week: 6,
    phase: '全真 200 題雙軌模擬',
    goal: '適應 10 分鐘 200 題高壓手寫，站穩 20 題／分大關',
    studentTasks: ['每週至少 2 次印出「正式 200 題模擬卷」搭配本站計時器實寫', '把紙本得分與錯字登回系統追蹤'],
    teacherFocus: '嚴格比照正式評審標準批改：塗改一律畫叉、調號歪斜直接提醒',
    targetSpeed: '20 題／分（達標）',
  },
  {
    week: 7,
    phase: '歷屆高頻與弱點清零',
    goal: '主攻歷屆全國／縣市賽難題，將錯字攻克本全部轉為「已攻克」',
    studentTasks: ['搭配資源庫下載各縣市歷屆原卷實練', '專攻錯字攻克本，做到每題連對 3 次消滅'],
    teacherFocus: '透過 Google 試算表「校本題庫」匯入當年度各校最新模擬難題',
    targetSpeed: '20–22 題／分',
  },
  {
    week: 8,
    phase: '賽前穩定與心態調整',
    goal: '保持手感不熬夜、確認比賽文具與最佳心理狀態',
    studentTasks: ['每日僅做 1 回 200 題模擬保持節奏＋回顧個人錯字清單', '準備 2 支順手不易斷水的 0.5mm 藍／黑原子筆'],
    teacherFocus: '給予正面鼓勵、寄出家長通知信感謝陪伴，賽前一天以閃卡輕鬆複習即可',
    targetSpeed: '穩定 20+ 題／分',
  },
];
