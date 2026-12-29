interface QuestionSourceNoteProps {
  builtinCount: number;
}

/** 題目來源說明：讓老師一眼看懂題目是自編練習題，不是歷屆試題或官方審定題庫 */
export function QuestionSourceNote({ builtinCount }: QuestionSourceNoteProps) {
  const items = [
    {
      icon: '✍️',
      title: '自編練習題，逐題對照教育部辭典',
      body: `內建 ${builtinCount.toLocaleString('zh-TW')} 題由本站用 AI 協助編寫，讀音與用字再逐題對照教育部《國語辭典簡編本》《重編國語辭典修訂本》等公開資料`,
    },
    {
      icon: '📅',
      title: '不是歷屆試題，沒有年份',
      body: '題庫沒有收錄任何一年的考卷；常用字詞可能剛好和過去試題相同，目前尚未與歷屆試題逐題比對',
    },
    {
      icon: '🏛️',
      title: '不是教育部審定的題庫',
      body: '《國語一字多音審訂表》是教育部公布的讀音標準，不是題庫；教育部沒有參與本站出題或審題，國小組、國中組也不代表大會命題範圍',
    },
  ];

  return (
    <section aria-labelledby="question-source-title" className="paper-card p-5 space-y-3.5">
      <h2 id="question-source-title" className="text-lg font-extrabold text-[#1e3a5f]">
        📖 題目怎麼來的？
      </h2>
      <ul className="grid grid-cols-1 lg:grid-cols-3 gap-3 list-none p-0">
        {items.map((item) => (
          <li key={item.title} className="flex items-start gap-3 p-4 rounded-2xl bg-[#fbf8f1] border border-[#e5dcc9]">
            <span className="text-xl leading-none mt-0.5 shrink-0" aria-hidden="true">
              {item.icon}
            </span>
            <div className="min-w-0">
              <strong className="block text-sm font-extrabold text-[#1e3a5f]">{item.title}</strong>
              <span className="block text-sm text-slate-700 mt-1 leading-relaxed">{item.body}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-slate-700 leading-relaxed">
        發現讀音或用字有疑問時，請以教育部
        <a
          href="https://dict.concised.moe.edu.tw/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-[#c84b31] underline underline-offset-2 mx-0.5"
        >
          《國語辭典簡編本》
        </a>
        等官方公布的內容為準
      </p>
    </section>
  );
}
