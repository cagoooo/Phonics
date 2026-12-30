import type { PrintJobConfig, Question } from '../types';

interface PrintableReportProps {
  job: PrintJobConfig | null;
}

function renderPromptForPrint(q: Question) {
  if (q.type === 'shape') {
    return (
      <span>
        {q.phrase.replace(/（\s*）/, `(${q.targetChar})`)}
      </span>
    );
  }
  const idx = q.targetIndex !== undefined && q.targetIndex >= 0 ? q.targetIndex : q.phrase.indexOf(q.targetChar);
  if (idx < 0) return <span>{q.phrase}</span>;
  return (
    <span>
      {q.phrase.slice(0, idx)}
      <strong style={{ textDecoration: 'underline', textUnderlineOffset: '2px' }}>
        {q.phrase[idx]}
      </strong>
      {q.phrase.slice(idx + 1)}
    </span>
  );
}

interface VerticalSectionProps {
  title: string;
  questions: Question[];
  showAnswers: boolean;
  newPage?: boolean;
}

/** 直書卷的一個大題：一列十題、由右往左排，每格固定高度，才不會超出紙張被切掉 */
function VerticalSection({ title, questions, showAnswers, newPage = false }: VerticalSectionProps) {
  if (questions.length === 0) return null;
  return (
    <div className={newPage ? 'print-page-break' : ''}>
      <div className="print-section-title">{title}</div>
      <div className="print-vertical-grid">
        {questions.map((q, i) => (
          <div key={q.id} className="print-vertical-item">
            <span className="print-vertical-no">{i + 1}</span>
            <span className="print-vertical-text">{renderVerticalPrompt(q)}</span>
            <span className={`print-vertical-box ${showAnswers ? 'print-answer-red' : ''}`}>
              {showAnswers ? q.answer : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 直書題目：國字直排，括號裡的注音維持橫排，調號才看得清楚 */
function renderVerticalPrompt(q: Question) {
  if (q.type !== 'shape') return renderPromptForPrint(q);
  const [before, after = ''] = q.phrase.split(/（\s*）/);
  return (
    <span>
      {before}（<span className="print-vertical-reading">{q.targetChar}</span>）{after}
    </span>
  );
}

export function PrintableReport({ job }: PrintableReportProps) {
  if (!job) {
    return <div id="printable-report" aria-hidden="true" />;
  }

  const sounds = job.questions.filter((q) => q.type === 'sound');
  const shapes = job.questions.filter((q) => q.type === 'shape');
  const today = new Date().toLocaleDateString('zh-TW');

  return (
    <div id="printable-report">
      <div className="print-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h1 style={{ fontSize: '15pt', fontWeight: 800, margin: 0 }}>{job.title}</h1>
          <span style={{ fontSize: '9.5pt' }}>
            {job.headerOrg?.trim() || '桃園市龍潭區石門國民小學 語文競賽培訓'}
          </span>
        </div>
        {job.subtitle && (
          <div style={{ fontSize: '9.5pt', marginTop: '4px', color: '#334155' }}>{job.subtitle}</div>
        )}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: '6px',
            paddingTop: '5px',
            borderTop: '1px dashed #64748b',
            fontSize: '10pt',
          }}
        >
          <span>選手／班級座號：{job.studentLabel || '____________________'}</span>
          <span>日期：{today}</span>
          <span>字音：____ 分 ｜ 字形：____ 分 ｜ 總分：______ 分</span>
        </div>
      </div>

      {job.kind === 'wrongSheet' ? (
        <div>
          <div className="print-section-title">📕 錯字訂正與魔鬼筆畫強化清單（共 {job.questions.length} 題）</div>
          {job.questions.map((q, idx) => (
            <div key={q.id} className="print-wrong-row">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ fontSize: '11.5pt' }}>
                  <strong>{idx + 1}.</strong> [{q.type === 'sound' ? '字音' : '字形'}]{' '}
                  {renderPromptForPrint(q)}
                  <span style={{ marginLeft: '10px' }} className="print-answer-red">
                    正解：{q.answer}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <span className="print-write-box">&nbsp;</span>
                  <span className="print-write-box">&nbsp;</span>
                  <span className="print-write-box">&nbsp;</span>
                </div>
              </div>
              <div style={{ fontSize: '9.5pt', color: '#334155', marginTop: '3px' }}>
                解析：{q.explanation}
                {q.strokeTip ? ` ｜ 筆畫提醒：${q.strokeTip}` : ''}
              </div>
            </div>
          ))}
        </div>
      ) : job.layout === 'vertical' ? (
        <>
          <VerticalSection
            title={`壹、字音測驗【直書賽卷版】（共 ${sounds.length} 題，由上而下、由右而左作答）`}
            questions={sounds}
            showAnswers={job.showAnswers}
          />
          <VerticalSection
            title={`貳、字形測驗【直書賽卷版】（共 ${shapes.length} 題，由上而下、由右而左作答）`}
            questions={shapes}
            showAnswers={job.showAnswers}
            newPage={sounds.length >= 30}
          />
        </>
      ) : (
        <>
          {sounds.length > 0 && (
            <div>
              <div className="print-section-title">
                壹、字音測驗（共 {sounds.length} 題，每題請寫出底線字之標準注音）
              </div>
              <div className="print-grid-200">
                {sounds.map((q, i) => (
                  <div key={q.id} className="print-cell">
                    <span>
                      {i + 1}. {renderPromptForPrint(q)}
                    </span>
                    <span className={`print-write-box ${job.showAnswers ? 'print-answer-red' : ''}`}>
                      {job.showAnswers ? q.answer : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {shapes.length > 0 && (
            <div className={sounds.length >= 80 ? 'print-page-break' : ''}>
              <div className="print-section-title">
                貳、字形測驗（共 {shapes.length} 題，每題請依注音寫出標準繁體國字）
              </div>
              <div className="print-grid-200">
                {shapes.map((q, i) => (
                  <div key={q.id} className="print-cell">
                    <span>
                      {i + 1}. {renderPromptForPrint(q)}
                    </span>
                    <span className={`print-write-box ${job.showAnswers ? 'print-answer-red' : ''}`}>
                      {job.showAnswers ? q.answer : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
