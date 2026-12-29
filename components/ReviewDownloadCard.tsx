'use client';

import { useState, useEffect, forwardRef } from 'react';
import { XCircle, CheckCircle } from 'lucide-react';

export const ReviewDownloadCard = forwardRef<HTMLDivElement, { submission: any }>(
  ({ submission }, ref) => {
    const [isDesktop, setIsDesktop] = useState(false);

    useEffect(() => {
      setIsDesktop(window.innerWidth >= 768);
    }, []);

    if (!submission) return null;

    const { exam, answers } = submission;

    // 從 answers 計算得分作為 fallback（以防 API 未回傳 totalScore）
    const computedRawScore =
      answers?.reduce((sum: number, a: any) => sum + (Number(a.pointsEarned) || 0), 0) ?? 0;

    // 以 nullish coalescing 取得顯示用分數，確保 0 分也能正確顯示
    const displayTotalScore = submission.totalScore ?? computedRawScore;
    const displayRawScore = submission.rawScore ?? computedRawScore;

    // 格式化班級座號：301 班 01 號（避免重複「班」「號」）
    const classNum = String(submission.class ?? '').trim().replace(/班$/, '');
    const seatNum = String(submission.seatNumber ?? '').trim().replace(/號$/, '');
    const classSeatLabel = [classNum ? `${classNum} 班` : '', seatNum ? `${seatNum} 號` : '']
      .filter(Boolean)
      .join(' ');

    // 格式化繳交時間（優先採用資料庫記錄的 submittedAt，確保與後台紀錄一致）
    const submittedDate = submission.submittedAt ? new Date(submission.submittedAt) : null;
    const timestampStr =
      submittedDate && !Number.isNaN(submittedDate.getTime())
        ? submittedDate.toLocaleString('zh-TW')
        : new Date().toLocaleString('zh-TW');

    // 找出答錯的題目
    const wrongAnswers =
      answers?.filter((a: any) => !a.isCorrect).sort((a: any, b: any) => a.number - b.number) || [];

    return (
      <div
        ref={ref}
        style={{
          position: 'absolute',
          left: '-9999px',
          top: '-9999px',
          width: isDesktop ? '1000px' : '600px',
          background: '#0F172A',
          color: '#F8FAFC',
          padding: '2.5rem',
          borderRadius: '16px',
          border: '1px solid #334155',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", sans-serif',
          zIndex: -1,
          display: isDesktop ? 'flex' : 'block',
          gap: '2.5rem',
          alignItems: 'flex-start',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: isDesktop ? '300px' : '100%',
            textAlign: 'center',
            marginBottom: isDesktop ? '0' : '2rem',
            flexShrink: 0,
          }}
        >
          <h2
            style={{
              fontSize: '2.1rem',
              fontWeight: 800,
              margin: '0 0 0.75rem 0',
              color: '#38BDF8',
              letterSpacing: '0.02em',
            }}
          >
            答題檢討報告
          </h2>

          {exam?.name && (
            <div
              style={{
                fontSize: '1.3rem',
                fontWeight: 700,
                color: '#F8FAFC',
                marginBottom: '1.1rem',
                background: '#1E293B',
                border: '1px solid #38BDF8',
                borderRadius: '10px',
                padding: '0.45rem 1rem',
                display: 'inline-block',
              }}
            >
              {exam.name}
            </div>
          )}

          {/* 學生資訊：第 1 行「301 班 01 號」、第 2 行僅留姓名 */}
          <div style={{ margin: '0 0 1.5rem 0', textAlign: 'center' }}>
            {classSeatLabel && (
              <div
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 600,
                  color: '#CBD5E1',
                  lineHeight: 1.45,
                }}
              >
                {classSeatLabel}
              </div>
            )}
            <div
              style={{
                fontSize: '1.9rem',
                fontWeight: 700,
                color: '#FFFFFF',
                lineHeight: 1.45,
                marginTop: '0.15rem',
              }}
            >
              {submission.studentName}
            </div>
          </div>

          {/* 成績卡片 */}
          <div
            style={{
              display: 'block',
              background: '#1E293B',
              padding: '1.6rem 1.5rem',
              borderRadius: '16px',
              border: '1.5px solid #475569',
              width: '100%',
              boxSizing: 'border-box',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontSize: '1.35rem',
                fontWeight: 600,
                color: '#CBD5E1',
                marginBottom: '0.75rem',
                textAlign: 'center',
              }}
            >
              您的分數
            </div>

            {submission.isLate && submission.latePenalty > 0 ? (
              <div style={{ width: '100%', textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: '1.35rem',
                    fontWeight: 600,
                    color: '#CBD5E1',
                    marginBottom: '0.35rem',
                    textAlign: 'center',
                  }}
                >
                  {`原始得分 ${Math.round(displayRawScore)}分`}
                </div>
                <div
                  style={{
                    fontSize: '1.2rem',
                    fontWeight: 600,
                    color: '#FBBF24',
                    marginBottom: '0.5rem',
                    textAlign: 'center',
                  }}
                >
                  {`遲交扣 ${submission.latePenalty} 分`}
                </div>
                <div
                  style={{
                    width: '100%',
                    textAlign: 'center',
                    fontSize: '2.5rem',
                    lineHeight: 1.2,
                    color: '#F87171',
                    fontWeight: 800,
                  }}
                >
                  {`扣分後得分 ${Math.round(displayTotalScore)}分`}
                </div>
              </div>
            ) : (
              <div
                style={{
                  width: '100%',
                  textAlign: 'center',
                  fontSize: '3.2rem',
                  lineHeight: 1.15,
                  color: '#38BDF8',
                  fontWeight: 800,
                }}
              >
                {`${Math.round(displayTotalScore)}分`}
              </div>
            )}
          </div>

          <div
            style={{
              textAlign: 'center',
              marginTop: '1.75rem',
              fontSize: '1.15rem',
              lineHeight: 1.5,
              color: '#94A3B8',
            }}
          >
            <div>繳交時間：</div>
            <div>{timestampStr}</div>
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {wrongAnswers.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '3rem',
                background: '#064E3B',
                border: '1.5px solid #10B981',
                color: '#6EE7B7',
                borderRadius: '16px',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
              }}
            >
              <CheckCircle size={64} style={{ margin: '0 auto 1.5rem auto', color: '#34D399' }} />
              <div style={{ fontSize: '1.9rem', fontWeight: 700, color: '#6EE7B7' }}>
                全對！表現非常優異！
              </div>
            </div>
          ) : (
            <div>
              <h3
                style={{
                  fontSize: '1.7rem',
                  fontWeight: 700,
                  color: '#F8FAFC',
                  margin: '0 0 1.5rem 0',
                  borderBottom: '1.5px solid #475569',
                  paddingBottom: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                }}
              >
                <XCircle size={24} color="#F87171" />
                <span>答錯題目一覽</span>
              </h3>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isDesktop ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)',
                  gap: '1rem',
                }}
              >
                {wrongAnswers.map((ans: any) => {
                  const question = exam?.questions?.find((q: any) => q.number === ans.number);
                  let correctAnsStr = '';
                  if (question) {
                    try {
                      const parsed = JSON.parse(question.correctAnswers);
                      correctAnsStr = Array.isArray(parsed) ? parsed.join(' / ') : String(parsed);
                    } catch {
                      correctAnsStr = question.correctAnswers;
                    }
                  }

                  let studentAnsStr = '';
                  try {
                    const parsed = JSON.parse(ans.selectedAnswers);
                    studentAnsStr = (Array.isArray(parsed) ? parsed.join('') : String(parsed)) || '未作答';
                  } catch {
                    studentAnsStr = ans.selectedAnswers || '未作答';
                  }

                  return (
                    <div
                      key={ans.number}
                      style={{
                        background: '#1E293B',
                        padding: '1rem 1.15rem',
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        border: '1.5px solid #475569',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '1.6rem',
                          fontWeight: 800,
                          minWidth: '54px',
                          color: '#FFFFFF',
                        }}
                      >
                        {`#${ans.number}`}
                      </div>
                      <div
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.45rem',
                          marginLeft: '0.5rem',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span style={{ fontSize: '1.15rem', fontWeight: 500, color: '#CBD5E1' }}>
                            你的作答
                          </span>
                          <span style={{ fontWeight: 700, color: '#F87171', fontSize: '1.45rem' }}>
                            {studentAnsStr}
                          </span>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span style={{ fontSize: '1.15rem', fontWeight: 500, color: '#CBD5E1' }}>
                            正確答案
                          </span>
                          <span style={{ fontWeight: 700, color: '#4ADE80', fontSize: '1.45rem' }}>
                            {correctAnsStr}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);

ReviewDownloadCard.displayName = 'ReviewDownloadCard';
