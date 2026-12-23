'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { Camera, QrCode, TrendingUp, Download, ArrowLeft, Menu, ChevronDown, BookOpen, BarChart3, FileQuestion, Users, FileEdit, ScanLine, LogOut } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { RealtimeStats } from './RealtimeStats';

type ExamControlProps = {
  exam: {
    id: string;
    name: string;
    shareCode: string;
    totalScore: number;
    deadline: string | null;
    startTime: string | null;
    allowLateSubmission: boolean;
    lateDeadline: string | null;
    extraOpen: boolean;
    lateMarkEnabled: boolean;
    questions?: any[];
  };
  initialSubmissions: any[];
  initialCheckins: any[];
  classStudents: any[];
  shareUrl: string;
};


export function ExamControl({ exam, initialSubmissions, initialCheckins, classStudents, shareUrl }: ExamControlProps) {
  const [allowScan, setAllowScan] = useState<boolean>(false);
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'list' | 'qr'>('list');
  const router = useRouter();
  const [submissions, setSubmissions] = useState<any[]>(initialSubmissions || []);
  const [checkins, setCheckins] = useState<any[]>(initialCheckins);

  const handleLogout = useCallback(async () => {
    await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    router.push('/');
  }, [router]);

  // Polling for real-time updates: single /checkin endpoint already returns both checkins & full submissions
  useEffect(() => {
    let isMounted = true;
    let inFlight = false;
    let activeController: AbortController | null = null;

    const poll = async () => {
      if (inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      activeController = new AbortController();
      try {
        const ciRes = await fetch(`/api/exams/${exam.id}/checkin`, {
          signal: activeController.signal,
        });
        if (ciRes.ok && isMounted) {
          const d = await ciRes.json();
          if (isMounted) {
            setCheckins(d.checkins);
            setSubmissions(d.submissions);
          }
        }
      } catch {
        /* silent (including AbortError) */
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(poll, 5000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        poll();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      isMounted = false;
      clearInterval(interval);
      activeController?.abort();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [exam.id]);

  const qrUrl = allowScan ? `${shareUrl}?scan=1` : shareUrl;
  const qrLabel = allowScan ? '數位答案卡 (含掃描功能)' : '掃描領取數位答案卡';

  const { average, highest, lowest } = useMemo(() => {
    const count = submissions.length;
    if (count === 0) return { average: 0, highest: 0, lowest: 0 };
    let sum = 0;
    let max = -Infinity;
    let min = Infinity;
    for (let i = 0; i < count; i++) {
      const s = submissions[i].totalScore;
      sum += s;
      if (s > max) max = s;
      if (s < min) min = s;
    }
    return {
      average: Math.round(sum / count),
      highest: Math.round(max),
      lowest: Math.round(min),
    };
  }, [submissions]);

  const examSettings = useMemo(
    () => ({
      startTime: exam.startTime,
      deadline: exam.deadline,
      allowLateSubmission: exam.allowLateSubmission,
      lateDeadline: exam.lateDeadline,
      extraOpen: exam.extraOpen,
      lateMarkEnabled: exam.lateMarkEnabled,
    }),
    [
      exam.startTime,
      exam.deadline,
      exam.allowLateSubmission,
      exam.lateDeadline,
      exam.extraOpen,
      exam.lateMarkEnabled,
    ]
  );

  const emptyQuestions = useMemo(() => exam.questions || [], [exam.questions]);

  return (
    <div className="exam-dashboard-container">
      
      {/* ── Single Unified Header (方案 A) ── */}
      <header className="exam-control-header">
        {/* Left: Back Button + Exam Title + Status Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0, zIndex: 1 }}>
          <button
            onClick={() => router.push('/teacher')}
            className="btn btn-secondary"
            title="返回試卷管理"
            style={{
              padding: '0.35rem 0.6rem',
              minWidth: '36px',
              minHeight: '36px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={18} />
          </button>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
            <h2 style={{
              margin: 0,
              fontSize: 'clamp(1rem, 1.4vw, 1.35rem)',
              fontWeight: 800,
              letterSpacing: '-0.3px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}>
              {exam.name}
            </h2>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
              fontWeight: 700,
              color: 'var(--success)',
              backgroundColor: 'rgba(34, 197, 94, 0.15)',
              border: '1px solid rgba(34, 197, 94, 0.35)',
              padding: '0.15rem 0.45rem',
              borderRadius: '9999px',
              flexShrink: 0,
            }}>
              <span style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: 'var(--success)',
                display: 'inline-block',
                boxShadow: '0 0 6px rgba(34, 197, 94, 0.8)',
              }} />
              <span className="exam-control-status-text">監考進行中</span>
            </span>
          </div>
        </div>

        {/* Center: Current Page Name (Desktop >= 1024px) */}
        <div
          className="exam-control-center-title"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              fontSize: 'clamp(1rem, 1.3vw, 1.25rem)',
              fontWeight: 700,
              color: 'var(--foreground)',
              letterSpacing: '0.5px',
              whiteSpace: 'nowrap',
            }}
          >
            監考主控台
          </span>
        </div>

        {/* Right: 功能選單 ☰ + 深色切換 + 登出 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0, zIndex: 1 }}>
          
          {/* 功能選單按鍵 */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setIsMenuOpen(v => !v)}
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.7rem',
                minHeight: '36px',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 600,
                backgroundColor: isMenuOpen ? 'var(--primary)' : 'var(--secondary)',
                color: isMenuOpen ? 'white' : 'var(--foreground)',
                border: '1px solid var(--border)',
                boxShadow: 'var(--shadow-sm)',
                cursor: 'pointer',
                transition: 'all 0.15s ease-in-out',
                whiteSpace: 'nowrap',
              }}
            >
              <Menu size={16} />
              <span className="exam-control-menu-label">功能選單</span>
              <span className="exam-control-menu-label-short">操作</span>
              <ChevronDown
                size={14}
                style={{
                  transform: isMenuOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.2s',
                }}
              />
            </button>

            {/* 下拉選單內容 */}
            {isMenuOpen && (
              <>
                {/* 點擊遮罩 (Backdrop) */}
                <div
                  onClick={() => setIsMenuOpen(false)}
                  style={{
                    position: 'fixed',
                    inset: 0,
                    zIndex: 99,
                  }}
                />

                <div className="custom-scrollbar exam-control-dropdown">
                  {/* 分組 1：本試卷操作 */}
                  <div style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: 'var(--muted-foreground)',
                    padding: '0.35rem 0.6rem 0.15rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                  }}>
                    本試卷操作
                  </div>

                  <Link
                    href={`/teacher/exams/${exam.id}/scan`}
                    onClick={() => setIsMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: 'var(--foreground)',
                      textDecoration: 'none',
                      transition: 'background 0.15s',
                    }}
                    className="hover:bg-accent/20"
                  >
                    <Camera size={17} style={{ color: 'var(--primary)' }} />
                    老師親自掃描
                  </Link>

                  <Link
                    href={`/teacher/exams/${exam.id}/export`}
                    onClick={() => setIsMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: 'var(--foreground)',
                      textDecoration: 'none',
                      transition: 'background 0.15s',
                    }}
                    className="hover:bg-accent/20"
                  >
                    <Download size={17} style={{ color: 'var(--primary)' }} />
                    匯出學生成績報表
                  </Link>

                  <Link
                    href={`/teacher/exams/${exam.id}/edit`}
                    onClick={() => setIsMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: 'var(--foreground)',
                      textDecoration: 'none',
                      transition: 'background 0.15s',
                    }}
                    className="hover:bg-accent/20"
                  >
                    <FileEdit size={17} style={{ color: 'var(--primary)' }} />
                    編輯試卷題目與設定
                  </Link>

                  {/* 開放學生掃描紙本答案卡開關 */}
                  <div
                    onClick={() => setAllowScan(v => !v)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      backgroundColor: allowScan ? 'rgba(59, 130, 246, 0.12)' : 'transparent',
                      border: allowScan ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid transparent',
                      transition: 'all 0.15s',
                    }}
                    className="hover:bg-accent/20"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <ScanLine size={17} style={{ color: allowScan ? 'var(--primary)' : 'var(--foreground)' }} />
                      <div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>開放學生掃描紙本</div>
                        <div style={{ fontSize: '0.7rem', opacity: 0.65 }}>QR Code 帶入相機掃描</div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={allowScan}
                      onChange={(e) => setAllowScan(e.target.checked)}
                      onClick={(e) => e.stopPropagation()}
                      style={{ width: '18px', height: '18px', accentColor: 'var(--primary)', cursor: 'pointer' }}
                    />
                  </div>

                  {/* 分割線 */}
                  <div style={{ height: '1px', backgroundColor: 'var(--border)', margin: '0.4rem 0' }} />

                  {/* 分組 2：後台系統切換 */}
                  <div style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: 'var(--muted-foreground)',
                    padding: '0.35rem 0.6rem 0.15rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                  }}>
                    後台系統切換
                  </div>

                  <Link
                    href="/teacher"
                    onClick={() => setIsMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: 'var(--foreground)',
                      textDecoration: 'none',
                    }}
                    className="hover:bg-accent/20"
                  >
                    <BookOpen size={17} style={{ opacity: 0.75 }} />
                    試卷管理
                  </Link>

                  <Link
                    href="/teacher/grades"
                    onClick={() => setIsMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: 'var(--foreground)',
                      textDecoration: 'none',
                    }}
                    className="hover:bg-accent/20"
                  >
                    <BarChart3 size={17} style={{ opacity: 0.75 }} />
                    成績管理
                  </Link>

                  <Link
                    href="/teacher/analytics"
                    onClick={() => setIsMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: 'var(--foreground)',
                      textDecoration: 'none',
                    }}
                    className="hover:bg-accent/20"
                  >
                    <FileQuestion size={17} style={{ opacity: 0.75 }} />
                    試題檢討
                  </Link>

                  <Link
                    href="/teacher/classes"
                    onClick={() => setIsMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: 'var(--foreground)',
                      textDecoration: 'none',
                    }}
                  >
                    <Users size={17} style={{ opacity: 0.75 }} />
                    班級管理
                  </Link>

                  <div className="exam-mobile-only-menu-item" style={{ flexDirection: 'column', gap: '0.25rem' }}>
                    <div style={{ height: '1px', backgroundColor: 'var(--border)', margin: '0.35rem 0' }} />
                    <button
                      onClick={() => { setIsMenuOpen(false); handleLogout(); }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.65rem',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '8px',
                        fontSize: '0.88rem',
                        fontWeight: 600,
                        color: 'var(--danger-text)',
                        width: '100%',
                        textAlign: 'left',
                      }}
                    >
                      <LogOut size={17} />
                      登出
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 深色模式切換 */}
          <ThemeToggle />

          {/* 登出按鈕 (Hidden on narrow mobile, available in dropdown menu) */}
          <button
            onClick={handleLogout}
            className="btn btn-secondary exam-control-desktop-logout"
            style={{
              fontSize: '0.85rem',
              padding: '0.35rem 0.85rem',
              borderRadius: '8px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            登出
          </button>
        </div>
      </header>

      {/* ── Mobile Segmented Tab Switcher (< 1024px) ── */}
      <div className="exam-mobile-tabs" role="tablist" aria-label="監考畫面切換">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'list'}
          className={`exam-mobile-tab-btn ${mobileTab === 'list' ? 'active' : ''}`}
          onClick={() => setMobileTab('list')}
        >
          即時名單與計時
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'qr'}
          className={`exam-mobile-tab-btn ${mobileTab === 'qr' ? 'active' : ''}`}
          onClick={() => setMobileTab('qr')}
        >
          QR Code 與分享
        </button>
      </div>

      {/* ── Compact 4-KPI Strip (< 1024px, shown in list tab) ── */}
      {mobileTab === 'list' && (
        <div className="exam-mobile-kpi-strip">
          {[
            { label: '已繳交', value: submissions.length, color: 'var(--primary)' },
            { label: '平均', value: average, color: 'var(--foreground)' },
            { label: '最高', value: highest, color: 'var(--success)' },
            { label: '最低', value: lowest, color: 'var(--danger)' },
          ].map(({ label, value, color }) => (
            <div key={label} className="exam-mobile-kpi-item">
              <div style={{ fontSize: '0.7rem', opacity: 0.7 }}>{label}</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color, lineHeight: 1.2 }}>{value}</div>
            </div>
          ))}
        </div>
      )}

      {/* ── Three Panels ── */}
      <div className="exam-dashboard-panels">

        {/* Panel 1: Stats */}
        <div className="card custom-scrollbar exam-dashboard-panel exam-panel-stats" style={{ flex: 1, minWidth: '140px', justifyContent: 'flex-start', overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', flexShrink: 0 }}>
            <TrendingUp size={22} />
            <span style={{ fontWeight: 600, fontSize: '1.1rem' }}>成績總覽</span>
          </div>
          <div style={{ display: 'grid', gridTemplateRows: 'repeat(4, 1fr)', gap: '0.4rem', flex: 1, minHeight: 0 }}>
            {[
              { label: '已繳交', value: submissions.length, color: 'var(--primary)' },
              { label: '平均分', value: average, color: 'var(--foreground)' },
              { label: '最高分', value: highest, color: 'var(--success)' },
              { label: '最低分', value: lowest, color: 'var(--danger)' },
            ].map(({ label, value, color }) => (
              <div key={label} style={{ backgroundColor: 'var(--background)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.4rem 0.75rem', gap: '0.5rem', minHeight: 0 }}>
                <div style={{ fontSize: '1.088rem', opacity: 0.75, whiteSpace: 'nowrap' }}>{label}</div>
                <div style={{ fontSize: 'clamp(1.3rem, 2vw, 2rem)', fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Panel 2: QR Code */}
        <div
          className={`card custom-scrollbar exam-dashboard-panel exam-panel-qr ${mobileTab === 'qr' ? 'mobile-tab-active' : 'mobile-tab-hidden'}`}
          style={{ flex: 3, justifyContent: 'flex-start', overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', flexShrink: 0 }}>
            <QrCode size={22} />
            <span style={{ fontWeight: 600, fontSize: '1.1rem' }}>{qrLabel}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1, justifyContent: 'flex-start', width: '100%', minHeight: 0 }}>
            <div className="exam-qr-box" style={{ backgroundColor: 'white', padding: '0.75rem', borderRadius: '12px', marginBottom: '0.75rem', width: '99%', maxWidth: '418px', flexShrink: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <QRCodeSVG value={qrUrl} size={800} level="H" style={{ width: '100%', height: 'auto', display: 'block' }} />
            </div>

            <p style={{ fontFamily: 'monospace', fontSize: 'clamp(1.5rem, 3vw, 2.5rem)', letterSpacing: '0.3em', color: 'var(--primary)', fontWeight: 700, margin: '0 0 0.5rem 0', flexShrink: 0 }}>
              {exam.shareCode}
            </p>
            <a href={qrUrl} target="_blank" rel="noreferrer" style={{ fontSize: 'clamp(0.85rem, 1.4vw, 1.1rem)', opacity: 0.75, color: 'var(--primary)', textDecoration: 'underline', wordBreak: 'break-all', display: 'block', textAlign: 'center', marginTop: '0.25rem' }}>
              {qrUrl}
            </a>
          </div>
        </div>

        {/* Panel 3: Submissions / Checkins */}
        <div
          className={`card exam-dashboard-panel exam-panel-list ${mobileTab === 'list' ? 'mobile-tab-active' : 'mobile-tab-hidden'}`}
          style={{ flex: 4, overflow: 'hidden' }}
        >
          <RealtimeStats
            examId={exam.id}
            submissions={submissions}
            checkins={checkins}
            classStudents={classStudents}
            examTotalScore={exam.totalScore}
            examSettings={examSettings}
            questions={emptyQuestions}
            onCheckinsChange={setCheckins}
            onSubmissionsChange={setSubmissions}
          />
        </div>
      </div>
    </div>
  );
}
