'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Clock, Download, Camera, Edit2, ArrowLeftRight } from 'lucide-react';
import html2canvas from 'html2canvas';
import { ReviewDownloadCard } from '@/components/ReviewDownloadCard';
import { OMRScanner } from '@/components/OMRScanner';
import { deriveExamPhase, type ExamTimingInput } from '@/lib/examPhase';

type StudentFlowState =
  | { stage: 'identity'; checkingIn: boolean; error: string }
  | { stage: 'answering'; checkinId: string; submitting: boolean; submitError: string; autoSubmitFailed: boolean }
  | { stage: 'recalled' }
  | { stage: 'result'; submission: any };

const OPTIONS = ['A', 'B', 'C', 'D', 'E'];
const QUESTIONS_PER_PAGE = 5;
const UNIFIED_POLL_MS = 8_000;

export function StudentDigitalFlow({
  examId,
  examName,
  totalQuestions,
  targetClass,
  allowPaperScan = false,
  startTime,
  deadline,
  allowLateSubmission = false,
  lateDeadline,
  extraOpen = false,
  optionMappings,
}: {
  examId: string;
  examName: string;
  totalQuestions: number;
  targetClass: string;
  allowPaperScan?: boolean;
  startTime?: string;
  deadline?: string;
  allowLateSubmission?: boolean;
  lateDeadline?: string;
  extraOpen?: boolean;
  optionMappings?: string[];
}) {
  const [flowState, setFlowState] = useState<StudentFlowState>({
    stage: 'identity',
    checkingIn: false,
    error: '',
  });

  // Identity form inputs
  const [className, setClassName] = useState('');
  const [seatNumber, setSeatNumber] = useState('');
  const [name, setName] = useState('');
  const [deviceId, setDeviceId] = useState('');

  useEffect(() => {
    let did = sessionStorage.getItem('student_device_id');
    if (!did) {
      did = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      sessionStorage.setItem('student_device_id', did);
    }
    setDeviceId(did);
  }, []);

  // Answering — page-based (5 questions per page)
  const [answers, setAnswers] = useState<string[][]>(() =>
    Array.from({ length: totalQuestions }, () => [])
  );
  const [currentPage, setCurrentPage] = useState(0);
  const totalPages = Math.ceil(totalQuestions / QUESTIONS_PER_PAGE);
  const [answeringTab, setAnsweringTab] = useState<'manual' | 'scanner'>('manual');

  // Synchronous mutex preventing concurrent manual + auto submission (including during confirm dialog)
  const submittingLockRef = useRef(false);

  // Live exam timing settings synchronized from server + clock offset
  const [liveTiming, setLiveTiming] = useState<ExamTimingInput>(() => ({
    startTime: startTime ?? null,
    deadline: deadline ?? null,
    allowLateSubmission,
    lateDeadline: lateDeadline ?? null,
    extraOpen,
  }));
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  // Live clock
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now() + clockOffsetMs), 1000);
    return () => clearInterval(t);
  }, [clockOffsetMs]);

  const examPhase = useMemo(
    () => deriveExamPhase(liveTiming, nowMs, 0),
    [liveTiming, nowMs]
  );

  // Keep refs for timers & cleanup
  const mappingsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const questionsViewportRef = useRef<HTMLDivElement>(null);
  const pageDotsRef = useRef<HTMLDivElement>(null);
  const activePageDotRef = useRef<HTMLButtonElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  const scrollToQuestionsTop = useCallback(() => {
    requestAnimationFrame(() => {
      if (questionsViewportRef.current) {
        questionsViewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }, []);

  const goToPage = useCallback((nextPage: number) => {
    const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
    setCurrentPage(clamped);
    scrollToQuestionsTop();
  }, [totalPages, scrollToQuestionsTop]);

  useEffect(() => {
    if (flowState.stage !== 'answering' || answeringTab !== 'manual') return;
    const container = pageDotsRef.current;
    const activeBtn = activePageDotRef.current;
    if (container && activeBtn) {
      const targetLeft = activeBtn.offsetLeft - (container.clientWidth - activeBtn.offsetWidth) / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }, [currentPage, flowState.stage, answeringTab]);

  useEffect(() => {
    return () => {
      if (mappingsTimerRef.current) clearTimeout(mappingsTimerRef.current);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  // Option mapping panel toggle
  const [showMappingsPanel, setShowMappingsPanel] = useState(false);
  const openMappingsPanel = () => {
    setShowMappingsPanel(true);
    if (mappingsTimerRef.current) clearTimeout(mappingsTimerRef.current);
    mappingsTimerRef.current = setTimeout(() => setShowMappingsPanel(false), 20000);
  };
  const closeMappingsPanel = () => {
    setShowMappingsPanel(false);
    if (mappingsTimerRef.current) clearTimeout(mappingsTimerRef.current);
  };

  // Auto-save answers to localStorage while answering
  useEffect(() => {
    if (flowState.stage === 'answering' && className && seatNumber) {
      const cacheKey = `answecard_${examId}_${className}_${seatNumber.padStart(2, '0')}`;
      try {
        localStorage.setItem(cacheKey, JSON.stringify(answers));
      } catch (e) {
        console.error('Failed to save answers to cache', e);
      }
    }
  }, [answers, flowState.stage, examId, className, seatNumber]);

  const activeCheckinId = flowState.stage === 'answering' ? flowState.checkinId : '';

  // Unified classroom polling: single endpoint checks recall status + syncs live timing & serverTime
  useEffect(() => {
    if (flowState.stage !== 'answering' || !activeCheckinId || !deviceId) return;

    let isMounted = true;
    let inFlight = false;
    let activeController: AbortController | null = null;

    const pollStatusAndSettings = async () => {
      if (inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      activeController = new AbortController();
      try {
        const res = await fetch(
          `/api/exams/${examId}/checkin/${activeCheckinId}/status?deviceId=${encodeURIComponent(deviceId)}`,
          { signal: activeController.signal }
        );
        if (!isMounted) return;

        // Only treat explicit business invalidation (or 404/410) as recalled — ignore transient 5xx/network errors
        if (res.status === 404 || res.status === 410) {
          setFlowState({ stage: 'recalled' });
          return;
        }
        if (!res.ok) return;

        const data = await res.json();
        if (!isMounted) return;

        if (data.valid === false) {
          setFlowState({ stage: 'recalled' });
          return;
        }

        if (typeof data.serverTime === 'string') {
          const serverMs = Date.parse(data.serverTime);
          if (!Number.isNaN(serverMs)) {
            const offset = serverMs - Date.now();
            setClockOffsetMs(offset);
            setNowMs(Date.now() + offset);
          }
        }

        if (data.settings) {
          setLiveTiming({
            startTime: data.settings.startTime ?? null,
            deadline: data.settings.deadline ?? null,
            allowLateSubmission: data.settings.allowLateSubmission ?? false,
            lateDeadline: data.settings.lateDeadline ?? null,
            extraOpen: data.settings.extraOpen ?? false,
          });
        }
      } catch {
        // Ignore transient network errors & aborts
      } finally {
        inFlight = false;
      }
    };

    pollStatusAndSettings();
    const interval = setInterval(pollStatusAndSettings, UNIFIED_POLL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        pollStatusAndSettings();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      isMounted = false;
      clearInterval(interval);
      activeController?.abort();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flowState.stage, examId, activeCheckinId, deviceId]);

  // If teacher extends deadline or enables extraOpen after a failed auto-submit, clear failure flag
  useEffect(() => {
    if (flowState.stage === 'answering' && flowState.autoSubmitFailed && !examPhase.isExamEnded) {
      setFlowState(prev =>
        prev.stage === 'answering'
          ? { ...prev, autoSubmitFailed: false, submitError: '' }
          : prev
      );
    }
  }, [flowState, examPhase.isExamEnded]);

  const handleDownloadReview = useCallback(async (submittedAtOverride?: string | Date) => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const formatTimestampTag = (input?: string | Date) => {
        const parsed = input ? new Date(input) : new Date();
        const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
        const pad2 = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
      };
      const canvas = await html2canvas(cardRef.current, { scale: 2, backgroundColor: '#0F172A' });
      canvas.toBlob((blob) => {
        if (!blob) {
          setDownloading(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${examName}_答題檢討_${className}_${name}_${formatTimestampTag(submittedAtOverride)}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setDownloading(false);
      }, 'image/png');
    } catch (e) {
      console.error(e);
      alert('產生圖片時發生錯誤');
      setDownloading(false);
    }
  }, [examName, className, name]);

  const handleScanComplete = (result: any) => {
    if (result.success && result.answers) {
      const newAnswers = [...answers];
      result.answers.forEach((ans: any) => {
        const qIdx = ans.number - 1;
        if (qIdx >= 0 && qIdx < totalQuestions) {
          newAnswers[qIdx] = ans.selectedAnswers;
        }
      });
      setAnswers(newAnswers);
      setAnsweringTab('manual');
      alert('已自動填寫掃描結果，請確認答案是否正確再送出！');
    }
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (flowState.stage !== 'identity' || flowState.checkingIn) return;
    const trimmedClass = className.trim();
    const trimmedSeat = seatNumber.trim().padStart(2, '0');
    const trimmedName = name.trim();
    setFlowState({ stage: 'identity', checkingIn: true, error: '' });
    try {
      const res = await fetch(`/api/exams/${examId}/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ className: trimmedClass, seatNumber: trimmedSeat, studentName: trimmedName, deviceId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFlowState({ stage: 'identity', checkingIn: false, error: data.error || '驗證失敗' });
        return;
      }

      const resolvedClass = typeof data.className === 'string' && data.className ? data.className : trimmedClass;
      setClassName(resolvedClass);
      setSeatNumber(trimmedSeat);
      setName(trimmedName);

      // Try to restore cached answers
      const cacheKey = `answecard_${examId}_${resolvedClass}_${trimmedSeat}`;
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length === totalQuestions) {
            setAnswers(parsed);
          }
        }
      } catch (err) {
        console.error('Failed to restore cached answers', err);
      }

      submittingLockRef.current = false;
      setFlowState({
        stage: 'answering',
        checkinId: data.checkinId,
        submitting: false,
        submitError: '',
        autoSubmitFailed: false,
      });
    } catch {
      setFlowState({ stage: 'identity', checkingIn: false, error: '網路發生錯誤，請重試' });
    }
  };

  const toggleOption = (qIndex: number, opt: string) => {
    setAnswers(prev => {
      const next = [...prev];
      const cur = next[qIndex];
      next[qIndex] = cur.includes(opt) ? cur.filter(x => x !== opt) : [...cur, opt].sort();
      return next;
    });
  };

  const handleSubmit = useCallback(async (e?: React.FormEvent | null, isAutoSubmit = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (flowState.stage !== 'answering') return;
    if (submittingLockRef.current) return;

    const unanswered = answers.filter(a => a.length === 0).length;
    if (unanswered > 0 && !isAutoSubmit) {
      submittingLockRef.current = true;
      const confirmed = confirm(`還有 ${unanswered} 題未作答，確定要送出嗎？`);
      if (!confirmed) {
        submittingLockRef.current = false;
        return;
      }
    } else {
      submittingLockRef.current = true;
    }

    const currentCheckinId = flowState.checkinId;
    setFlowState(prev =>
      prev.stage === 'answering'
        ? { ...prev, submitting: true, submitError: '', autoSubmitFailed: false }
        : prev
    );

    try {
      const payload = {
        studentInfo: { year: '', class: className, seatNumber: seatNumber.padStart(2, '0'), name },
        answers: answers.map((selected, idx) => ({ number: idx + 1, selectedAnswers: selected })),
        submittedBy: 'student-digital',
        checkinId: currentCheckinId,
        deviceId,
      };
      const res = await fetch(`/api/exams/${examId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        submittingLockRef.current = false;
        if (res.status === 403 && typeof data.error === 'string' && data.error.includes('已被收回')) {
          setFlowState({ stage: 'recalled' });
          return;
        }
        setFlowState(prev =>
          prev.stage === 'answering'
            ? { ...prev, submitting: false, submitError: data.error || '送出失敗', autoSubmitFailed: isAutoSubmit }
            : prev
        );
        return;
      }

      // Clear ALL cache for this exam on this device to ensure no answers remain on shared tablets
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(`answecard_${examId}_`)) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));
      } catch {}

      // Use submission details directly returned by submit API; fallback fetch only if incomplete
      let finalSubmission = data.submission;
      if (!Array.isArray(finalSubmission?.answers) || !Array.isArray(finalSubmission?.exam?.questions)) {
        try {
          const detailRes = await fetch(`/api/submissions/${data.submission.id}`);
          if (detailRes.ok) {
            const detail = await detailRes.json();
            if (detail?.submission) finalSubmission = detail.submission;
          }
        } catch {}
      }
      setFlowState({ stage: 'result', submission: finalSubmission });
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        if (window.confirm('答題已送出！是否要立即下載答題結果檢討檔案？')) {
          handleDownloadReview(finalSubmission?.submittedAt);
        }
      }, 500);
    } catch {
      submittingLockRef.current = false;
      setFlowState(prev =>
        prev.stage === 'answering'
          ? { ...prev, submitting: false, submitError: '網路發生錯誤，請重試', autoSubmitFailed: isAutoSubmit }
          : prev
      );
    }
  }, [flowState, answers, className, seatNumber, name, deviceId, examId, handleDownloadReview]);

  // Auto-submit ONLY when answering, not already submitting, not previously failed, and phase is 'closed'
  useEffect(() => {
    if (flowState.stage !== 'answering') return;
    if (flowState.submitting || flowState.autoSubmitFailed) return;
    if (submittingLockRef.current) return;
    if (!examPhase.isExamEnded) return;

    handleSubmit(null, true);
  }, [flowState, examPhase.isExamEnded, handleSubmit]);

  // Helper: format seconds as MM:SS or H:MM:SS
  const fmtSecs = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const deadlineSecs = examPhase.deadlineMs !== null ? Math.max(0, Math.floor((examPhase.deadlineMs - nowMs) / 1000)) : null;
  const lateDeadlineSecs = examPhase.lateDeadlineMs !== null ? Math.max(0, Math.floor((examPhase.lateDeadlineMs - nowMs) / 1000)) : null;
  const deadlinePassed = examPhase.deadlineMs !== null ? nowMs >= examPhase.deadlineMs : false;
  const lateDeadlinePassed = examPhase.lateDeadlineMs !== null ? nowMs >= examPhase.lateDeadlineMs : false;

  const answered = answers.filter(a => a.length > 0).length;
  const progress = Math.round((answered / totalQuestions) * 100);

  // ── Stage: Identity ──────────────────────────────────────────────────────
  if (flowState.stage === 'identity') {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--background)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
        <div style={{ width: '100%', maxWidth: '420px' }}>
          <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>📋</div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: 'var(--primary)' }}>{examName}</h1>
            <p style={{ opacity: 0.6, fontSize: '0.9rem', margin: 0 }}>請填寫您的資料以領取數位答案卡</p>
          </div>

          <div className="card" style={{ padding: '1.5rem' }}>
            <form onSubmit={handleCheckIn}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.4rem', fontSize: '0.9rem' }}>班級</label>
                <input
                  type="text"
                  placeholder={targetClass ? `例如：${targetClass}` : '例如：203班'}
                  value={className}
                  onChange={e => setClassName(e.target.value)}
                  required
                  style={{ width: '100%', fontSize: '1rem', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', textAlign: 'center', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.4rem', fontSize: '0.9rem' }}>座號</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  placeholder="例如：05"
                  value={seatNumber}
                  onChange={e => setSeatNumber(e.target.value.replace(/\D/g, ''))}
                  required
                  style={{ width: '100%', fontSize: '1.5rem', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', letterSpacing: '0.3em', textAlign: 'center', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.4rem', fontSize: '0.9rem' }}>姓名</label>
                <input
                  type="text"
                  placeholder="請輸入您的姓名"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  required
                  style={{ width: '100%', fontSize: '1rem', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', textAlign: 'center', boxSizing: 'border-box' }}
                />
              </div>

              {flowState.error && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger)', background: 'rgba(239,68,68,0.1)', padding: '0.75rem', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.9rem' }}>
                  <AlertCircle size={18} /> {flowState.error}
                </div>
              )}

              <button
                type="submit"
                disabled={flowState.checkingIn || !className || !seatNumber || !name}
                className="btn btn-primary"
                style={{ width: '100%', padding: '0.9rem', fontSize: '1.1rem', fontWeight: 700, borderRadius: '10px' }}
              >
                {flowState.checkingIn ? '驗證中...' : '領取數位答案卡'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ── Stage: Recalled ──────────────────────────────────────────────────────
  if (flowState.stage === 'recalled') {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--background)', padding: '2rem' }}>
        <div className="card" style={{ maxWidth: '400px', width: '100%', padding: '2.5rem 1.5rem', textAlign: 'center', border: '1px solid var(--danger)' }}>
          <AlertCircle size={64} className="text-danger mx-auto mb-4" />
          <h2 style={{ margin: '0 0 1rem 0', color: 'var(--danger)', fontSize: '1.4rem' }}>此張答案卡已被收回</h2>
          <p style={{ opacity: 0.8, marginBottom: '2rem', lineHeight: 1.5 }}>請重新領取正確答案卡</p>
          <button className="btn btn-primary w-full" onClick={() => window.location.reload()}>返回首頁</button>
        </div>
      </div>
    );
  }

  // ── Stage: Answering ─────────────────────────────────────────────────────
  if (flowState.stage === 'answering') {
    const pageStart = currentPage * QUESTIONS_PER_PAGE;
    const pageEnd = Math.min(pageStart + QUESTIONS_PER_PAGE, totalQuestions);
    const pageQuestions = Array.from({ length: pageEnd - pageStart }, (_, i) => pageStart + i);
    const isLastPage = currentPage === totalPages - 1;

    return (
      <div className="student-answering-shell">
        {/* Header */}
        <div className="student-answering-header">
          <div className="student-answering-header-inner">
            {showMappingsPanel && optionMappings && optionMappings.length > 0 ? (
              /* ── Mappings panel ── */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, opacity: 0.8 }}>選項轉換</span>
                  <button
                    onClick={closeMappingsPanel}
                    style={{ fontSize: '0.75rem', fontWeight: 600, color: '#84cc16', opacity: 1, padding: '0.2rem 0.5rem', borderRadius: '4px', border: '1px solid #84cc16', background: 'transparent' }}
                  >
                    ✕ 關閉選項轉換
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {optionMappings.map((m, i) => (
                    <span key={i} className="text-option-mapping" style={{ display: 'inline-block', padding: '0.2rem 0.55rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--background)', fontWeight: 700, fontSize: '0.88rem', letterSpacing: '0.04em' }}>
                      {m}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              /* ── Normal header ── */
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.28rem' }}>
                  <span style={{ fontSize: '0.82rem', opacity: 0.7 }}>{name} · {className} {seatNumber}號</span>
                  {/* Middle: option mapping icon */}
                  {optionMappings && optionMappings.length > 0 && (
                    <button
                      onClick={openMappingsPanel}
                      title="選項轉換"
                      className="text-option-mapping"
                      style={{ padding: '0.15rem 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--background)', display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.72rem', fontWeight: 600 }}
                    >
                      <ArrowLeftRight size={12} />
                      <span>選項轉換</span>
                    </button>
                  )}

                  {/* Clock / countdown */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.15rem' }}>
                    {liveTiming.deadline && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem', fontWeight: 600, color: deadlinePassed ? 'var(--danger, #ef4444)' : deadlineSecs !== null && deadlineSecs < 60 ? '#ff6b6b' : '#84cc16' }}>
                        <Clock size={11} />
                        {deadlinePassed ? '已超時' : `截止 ${fmtSecs(deadlineSecs!)}`}
                      </span>
                    )}
                    {liveTiming.allowLateSubmission && liveTiming.lateDeadline && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.72rem', fontWeight: 600, color: lateDeadlinePassed ? 'var(--danger, #ef4444)' : '#84cc16' }}>
                        <Clock size={10} />
                        {lateDeadlinePassed ? '補交已截止' : `補交 ${fmtSecs(lateDeadlineSecs!)} (-5分)`}
                      </span>
                    )}
                    {examPhase.isExtraPhase && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.72rem', fontWeight: 600, color: '#fbbf24' }}>
                        <Clock size={10} />
                        手動補交開放中
                      </span>
                    )}
                    {!liveTiming.deadline && !examPhase.isExtraPhase && (
                      <span style={{ fontSize: '0.75rem', opacity: 0.4 }}>無時間限制</span>
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem', fontSize: '0.72rem', opacity: 0.65 }}>
                    <span>作答進度</span>
                    <span>{answered} / {totalQuestions} 題 ({progress}%)</span>
                  </div>
                  <div style={{ height: '4px', borderRadius: '2px', background: 'var(--border)' }}>
                    <div style={{ height: '100%', borderRadius: '2px', background: 'var(--primary)', width: `${progress}%`, transition: 'width 0.3s' }} />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {allowPaperScan && (
          <div className="student-scan-tabs">
            <div className="student-scan-tabs-inner">
              <button
                onClick={() => setAnsweringTab('manual')}
                style={{ flex: 1, padding: '0.4rem', borderRadius: '8px', border: '1px solid var(--border)', background: answeringTab === 'manual' ? 'var(--primary)' : 'var(--secondary)', color: answeringTab === 'manual' ? 'white' : 'var(--foreground)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', fontWeight: 600, fontSize: '0.85rem' }}
              >
                <Edit2 size={15} /> 直接填寫
              </button>
              <button
                onClick={() => setAnsweringTab('scanner')}
                style={{ flex: 1, padding: '0.4rem', borderRadius: '8px', border: '1px solid var(--border)', background: answeringTab === 'scanner' ? 'var(--primary)' : 'var(--secondary)', color: answeringTab === 'scanner' ? 'white' : 'var(--foreground)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', fontWeight: 600, fontSize: '0.85rem' }}
              >
                <Camera size={15} /> 掃描紙本答案卡
              </button>
            </div>
          </div>
        )}

        {answeringTab === 'scanner' ? (
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1rem' }}>
            <div className="mb-4 text-sm text-foreground/80 p-3 bg-secondary rounded-lg">
              請將鏡頭對準您的紙本答案卡，系統會自動辨識選項並填入下方。若辨識結果有誤，您可以隨後在「直接填寫」中手動修改。
            </div>
            <OMRScanner onScanComplete={handleScanComplete} />
          </div>
        ) : (
          <>
            {/* Questions for this page */}
            <div ref={questionsViewportRef} className="student-questions-viewport">
              <div className={`student-questions-list${pageQuestions.length === QUESTIONS_PER_PAGE ? ' is-full-page' : ''}`}>
                {pageQuestions.map(qIdx => {
                  const qNum = qIdx + 1;
                  const currentAnswers = answers[qIdx];
                  return (
                    <div key={qIdx} className="student-question-item">
                      {/* Question label */}
                      <div className="student-question-label">
                        <span
                          className="student-question-badge"
                          style={{
                            background: currentAnswers.length > 0 ? 'var(--primary)' : 'var(--secondary)',
                            color: currentAnswers.length > 0 ? 'white' : 'var(--foreground)',
                          }}
                        >{qNum}</span>
                        <span style={{ fontSize: '0.82rem', opacity: 0.55 }}>第 {qNum} 題{currentAnswers.length > 1 ? ` (複選：${currentAnswers.join(',')})` : ''}</span>
                      </div>
                      {/* Option buttons in a row */}
                      <div className="student-options-row">
                        {OPTIONS.map(opt => {
                          const selected = currentAnswers.includes(opt);
                          return (
                            <button
                              key={opt}
                              onClick={() => toggleOption(qIdx, opt)}
                              className="student-option-btn"
                              style={{
                                border: `2px solid ${selected ? 'var(--primary)' : 'var(--border)'}`,
                                background: selected ? 'var(--primary)' : 'var(--secondary)',
                                color: selected ? 'white' : 'var(--foreground)',
                              }}
                            >{opt}</button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Navigation footer */}
            <div className="student-answering-footer">
              <div className="student-answering-footer-inner">
                <button
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage === 0}
                  className="btn btn-secondary student-nav-btn"
                >
                  <ChevronLeft size={18} /> 上一頁
                </button>

                {!isLastPage ? (
                  <button
                    onClick={() => goToPage(currentPage + 1)}
                    className="btn btn-primary student-nav-btn"
                  >
                    下一頁 <ChevronRight size={18} />
                  </button>
                ) : (
                  <button
                    onClick={handleSubmit}
                    disabled={flowState.submitting}
                    className="btn btn-primary student-nav-btn"
                    style={{ fontWeight: 700, background: 'var(--success)' }}
                  >
                    {flowState.submitting ? '送出中...' : '✓ 送出答案卡'}
                  </button>
                )}
              </div>
            </div>

            {/* Page nav dots */}
            <div ref={pageDotsRef} className="student-page-dots">
              {Array.from({ length: totalPages }, (_, i) => {
                const pStart = i * QUESTIONS_PER_PAGE;
                const pEnd = Math.min(pStart + QUESTIONS_PER_PAGE, totalQuestions);
                const pageAnswered = answers.slice(pStart, pEnd).every(a => a.length > 0);
                return (
                  <button
                    key={i}
                    ref={i === currentPage ? activePageDotRef : null}
                    onClick={() => goToPage(i)}
                    className="student-page-dot"
                    style={{
                      background: i === currentPage ? 'var(--primary)' : pageAnswered ? 'rgba(34,197,94,0.3)' : 'var(--border)',
                      color: i === currentPage ? 'white' : 'var(--foreground)',
                    }}
                  >
                    第{i + 1}頁
                  </button>
                );
              })}
            </div>

            {flowState.submitError && (
              <div style={{ padding: '0.5rem 0.85rem', color: 'var(--danger)', background: 'rgba(239,68,68,0.1)', textAlign: 'center', fontSize: '0.88rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap', flexShrink: 0 }}>
                <span>{flowState.submitError}</span>
                {flowState.autoSubmitFailed && (
                  <button
                    type="button"
                    onClick={() => handleSubmit(null, true)}
                    disabled={flowState.submitting}
                    className="btn btn-primary"
                    style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
                  >
                    重新送出答案卡
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ── Stage: Result ────────────────────────────────────────────────────────
  const result = flowState.submission;
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: 'var(--background)' }}>
      <div style={{ width: '100%', maxWidth: '420px', textAlign: 'center' }}>
        <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>🎉</div>
        <h2 style={{ color: 'var(--success)', marginBottom: '1.5rem' }}>答案卡已繳交！</h2>

        <div className="card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
          <p style={{ margin: '0 0 0.5rem 0', opacity: 0.7, fontSize: '0.9rem' }}>{className} {seatNumber}號 {name}</p>

          {result?.isLate && result?.latePenalty > 0 ? (
            <>
              <div style={{ fontSize: '1rem', opacity: 0.7, marginBottom: '0.25rem' }}>原始得分</div>
              <div style={{ fontSize: '2.5rem', fontWeight: 700, color: 'var(--foreground)', textDecoration: 'line-through', opacity: 0.5, lineHeight: 1 }}>
                {Math.round(result.rawScore ?? (result.totalScore + result.latePenalty))}
                <span style={{ fontSize: '1.2rem', marginLeft: '4px', textDecoration: 'none', display: 'inline-block' }}>/ {result?.exam?.totalScore || 100}</span>
              </div>
              <div style={{ fontSize: '1rem', color: 'var(--warning)', margin: '0.75rem 0', fontWeight: 600 }}>
                遲交扣 {result.latePenalty} 分
              </div>
              <div style={{ fontSize: '1rem', opacity: 0.7, marginBottom: '0.25rem' }}>扣分後得分</div>
              <div style={{ fontSize: '3.5rem', fontWeight: 700, color: 'var(--primary)', lineHeight: 1 }}>
                {Math.round(result.totalScore)}
                <span style={{ fontSize: '1.6rem', marginLeft: '6px', color: 'var(--foreground)', opacity: 0.6 }}>/ {result?.exam?.totalScore || 100}</span>
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: '1rem', opacity: 0.7, marginBottom: '0.5rem' }}>原始得分</div>
              <div style={{ fontSize: '4rem', fontWeight: 700, color: 'var(--primary)', lineHeight: 1 }}>
                {result?.totalScore != null ? Math.round(result.totalScore) : '--'}
                <span style={{ fontSize: '1.8rem', marginLeft: '8px', color: 'var(--foreground)', opacity: 0.6 }}>/ {result?.exam?.totalScore || 100}</span>
              </div>
            </>
          )}
        </div>

        <p style={{ opacity: 0.6, fontSize: '0.85rem', marginBottom: '1.5rem' }}>老師已即時收到您的答案卡，可以關閉此頁面了。</p>

        <button 
          onClick={() => handleDownloadReview(result?.submittedAt)}
          disabled={downloading}
          className="btn btn-secondary" 
          style={{ width: '100%', padding: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '1rem', fontWeight: 600 }}
        >
          {downloading ? '產生中...' : <><Download size={18} /> 下載答題檢討 (錯題)</>}
        </button>

        <ReviewDownloadCard ref={cardRef} submission={{ ...result, exam: { name: examName, ...result?.exam } }} />
      </div>
    </div>
  );
}
