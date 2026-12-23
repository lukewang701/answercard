'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { Users, Eye, EyeOff, Clock, AlertTriangle, CheckCircle, RotateCcw, X } from 'lucide-react';
import { deriveExamPhase, parseTimestamp } from '@/lib/examPhase';

const DateTimePicker = dynamic(
  () => import('@/components/DateTimePicker').then((mod) => mod.DateTimePicker),
  { ssr: false }
);

const MAX_TIMEOUT_MS = 2_147_483_647;
const SETTINGS_SYNC_INTERVAL_MS = 5000;
const PANEL_TITLE = '領取答案卡和繳交名單';

type ExamSettings = {
  startTime: string | null;
  deadline: string | null;
  allowLateSubmission: boolean;
  lateDeadline: string | null;
  extraOpen: boolean;
  lateMarkEnabled: boolean;
};

type RealtimeStatsProps = {
  examId: string;
  submissions: any[];
  checkins: any[];
  classStudents: any[];
  examTotalScore: number;
  examSettings: ExamSettings;
  questions: any[];
  onCheckinsChange: (checkins: any[]) => void;
  onSubmissionsChange: (submissions: any[]) => void;
};

type StudentStatus = 'submitted' | 'checkedin' | 'missing';

type StudentEntry = {
  name: string;
  seatNumber: any;
  status: StudentStatus;
  submission: any | null;
  checkin: any | null;
};

type SettingsPatch = Partial<{
  startTime: string;
  deadline: string;
  allowLateSubmission: boolean;
  lateDeadline: string;
  extraOpen: boolean;
  lateMarkEnabled: boolean;
}>;

// ── Pure Helper Functions ──

function formatTimeShort(dateStr: string | null) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function getCountdown(targetMs: number | null, nowMs: number) {
  if (targetMs === null) return null;
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { totalMinutes: 0, secondsStr: '00' };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return {
    totalMinutes,
    secondsStr: String(seconds).padStart(2, '0'),
  };
}

function parseAnswerList(raw: unknown, separator: string): string {
  if (typeof raw !== 'string') return '';
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.join(separator) : raw;
  } catch {
    return raw;
  }
}

function normalizeSeat(seatNumber: unknown): string {
  const raw = String(seatNumber ?? '').trim();
  return raw ? raw.padStart(2, '0') : '';
}

function getStudentKey(seatNumber: unknown, name: string): string {
  const seat = normalizeSeat(seatNumber);
  return seat ? `${seat}__${name}` : name;
}

// ── Hoisted Static Styles ──

const ROOT_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  maxHeight: '100%',
  minHeight: 0,
  overflow: 'hidden',
};

const TOP_CARDS_WRAPPER_STYLE: CSSProperties = {
  flexShrink: 0,
  padding: '6px 6px 3px 6px',
  margin: '-4px -4px 0.35rem -4px',
};

const HEADER_WRAPPER_STYLE: CSSProperties = {
  flexShrink: 0,
  marginBottom: '0.65rem',
};

const HEADER_TITLE_STYLE: CSSProperties = {
  margin: 0,
  display: 'flex',
  alignItems: 'center',
  gap: '0.45rem',
  fontSize: '1rem',
};

const SETTINGS_BUTTON_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.35rem',
  padding: '0.35rem 0.75rem',
  minHeight: '34px',
  borderRadius: '8px',
  fontSize: '0.78rem',
  fontWeight: 600,
  backgroundColor: 'var(--primary)',
  color: 'white',
  cursor: 'pointer',
  border: 'none',
  boxShadow: 'var(--shadow-sm)',
  transition: 'opacity 0.2s',
  whiteSpace: 'nowrap',
};

const EMPTY_STUDENTS_STYLE: CSSProperties = {
  textAlign: 'center',
  padding: '2rem',
  opacity: 0.5,
};

const GRID_SCROLL_CONTAINER_STYLE: CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  WebkitOverflowScrolling: 'touch',
};

const CARD_ROW_STYLE: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '0.25rem',
};

const STUDENT_NAME_STYLE: CSSProperties = {
  fontSize: '0.8rem',
  fontWeight: 600,
  color: 'var(--foreground)',
};

const SEAT_NUMBER_STYLE: CSSProperties = {
  opacity: 0.5,
  fontSize: '0.7rem',
  marginRight: '0.2rem',
};

const SUBMITTED_BADGE_STYLE: CSSProperties = {
  fontSize: '0.65rem',
  fontWeight: 700,
  color: 'var(--success)',
  background: 'rgba(34,197,94,0.15)',
  padding: '0.1rem 0.3rem',
  borderRadius: '4px',
  flexShrink: 0,
  border: '1px solid rgba(34,197,94,0.3)',
};

const CHECKEDIN_BADGE_STYLE: CSSProperties = {
  fontSize: '0.65rem',
  fontWeight: 700,
  color: 'var(--primary-text)',
  background: 'rgba(56,189,248,0.15)',
  padding: '0.1rem 0.3rem',
  borderRadius: '4px',
  flexShrink: 0,
  border: '1px solid rgba(56,189,248,0.35)',
  display: 'flex',
  alignItems: 'center',
  gap: '0.2rem',
};

const CHECKEDIN_DOT_STYLE: CSSProperties = {
  width: '4px',
  height: '4px',
  borderRadius: '50%',
  backgroundColor: 'var(--primary-text)',
  display: 'inline-block',
  animation: 'pulse 1.5s infinite',
};

const MISSING_BADGE_STYLE: CSSProperties = {
  fontSize: '0.65rem',
  fontWeight: 500,
  color: 'var(--foreground)',
  opacity: 0.4,
  padding: '0.1rem 0.2rem',
  flexShrink: 0,
};

const DETAILS_OVERLAY_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(0, 0, 0, 0.75)',
  backdropFilter: 'blur(6px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
  padding: '1rem',
};

const DETAILS_MODAL_STYLE: CSSProperties = {
  backgroundColor: 'var(--secondary)',
  border: '1.5px solid var(--border)',
  borderRadius: '16px',
  boxShadow: 'var(--shadow-lg)',
  maxWidth: '560px',
  width: '100%',
  maxHeight: '85vh',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  padding: '1.5rem',
};

const RECALL_OVERLAY_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.6)',
  backdropFilter: 'blur(4px)',
  zIndex: 50,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '1rem',
};

const SETTINGS_OVERLAY_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(0, 0, 0, 0.65)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 100,
  padding: '1rem',
};

const SETTINGS_MODAL_STYLE: CSSProperties = {
  maxWidth: '680px',
  width: '100%',
  maxHeight: '90vh',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  padding: 0,
  borderRadius: '16px',
  backgroundColor: 'var(--secondary)',
  border: '1.5px solid var(--border)',
  boxShadow: 'var(--shadow-lg)',
};

// ── Isolated Subcomponents ──

type DualCountdownCardsProps = {
  startTime: string;
  deadline: string;
  lateDeadline: string;
  allowLateSubmission: boolean;
  extraOpen: boolean;
  clockOffsetMs: number;
  inModal?: boolean;
};

const DualCountdownCards = memo(function DualCountdownCards({
  startTime,
  deadline,
  lateDeadline,
  allowLateSubmission,
  extraOpen,
  clockOffsetMs,
  inModal = false,
}: DualCountdownCardsProps) {
  const startMs = useMemo(() => parseTimestamp(startTime), [startTime]);
  const deadlineMs = useMemo(() => parseTimestamp(deadline), [deadline]);
  const lateDeadlineMs = useMemo(() => parseTimestamp(lateDeadline), [lateDeadline]);
  const [nowMs, setNowMs] = useState(() => Date.now() + clockOffsetMs);

  useEffect(() => {
    const getServerNow = () => Date.now() + clockOffsetMs;
    const isTickingNeeded = () => {
      const current = getServerNow();
      const scheduledActive = startMs !== null && current < startMs;
      const normalActive = deadlineMs !== null && current <= deadlineMs;
      const lateActive = allowLateSubmission && lateDeadlineMs !== null && current <= lateDeadlineMs;
      return scheduledActive || normalActive || lateActive;
    };

    setNowMs(getServerNow());
    if (!isTickingNeeded()) return;

    const timer = setInterval(() => {
      const current = getServerNow();
      setNowMs(current);
      if (
        (startMs === null || current >= startMs) &&
        (deadlineMs === null || current > deadlineMs) &&
        (!allowLateSubmission || lateDeadlineMs === null || current > lateDeadlineMs)
      ) {
        clearInterval(timer);
      }
    }, 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(getServerNow());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [startMs, deadlineMs, lateDeadlineMs, allowLateSubmission, clockOffsetMs]);

  const { phase, isScheduled, isNormalPhase, isLatePhase } = deriveExamPhase(
    { startTime, deadline, allowLateSubmission, lateDeadline, extraOpen },
    nowMs,
    0
  );

  const startTimeStr = useMemo(() => formatTimeShort(startTime), [startTime]);
  const deadlineTimeStr = useMemo(() => formatTimeShort(deadline), [deadline]);
  const lateDeadlineTimeStr = useMemo(() => formatTimeShort(lateDeadline), [lateDeadline]);
  const normalCountdown = getCountdown(deadlineMs, nowMs);
  const lateCountdown = getCountdown(lateDeadlineMs, nowMs);

  const isLeftPast = Boolean(deadlineMs !== null && nowMs > deadlineMs);

  const cardBg = inModal ? 'var(--surface-subtle)' : '#071626';
  const mutedTextColor = inModal ? 'var(--muted-foreground)' : 'rgba(255, 255, 255, 0.65)';
  const countdownTextColor = inModal ? 'var(--foreground)' : '#ffffff';
  const statusFontSize = inModal ? '1.2rem' : 'clamp(1.1rem, 1.8vw, 1.6rem)';
  const countdownFontSize = inModal ? '1.5rem' : 'clamp(1.4rem, 2.3vw, 2.2rem)';
  const headerFontSize = inModal ? '1.15rem' : 'clamp(1.1rem, 1.44vw, 1.47rem)';
  const cardMinHeight = inModal ? '95px' : '115px';
  const bodyPadding = inModal ? '0.6rem' : '0.85rem';

  return (
    <div className="dual-countdown-grid">
      {/* Left Card: 正常繳交 */}
      <div
        style={{
          backgroundColor: cardBg,
          border: `2px solid ${isLeftPast ? 'var(--border)' : '#3de099'}`,
          borderRadius: '12px',
          overflow: 'hidden',
          minHeight: cardMinHeight,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          boxShadow: isNormalPhase
            ? 'inset 0 0 12px 2px rgba(61, 224, 153, 0.6), inset 0 0 24px 4px rgba(61, 224, 153, 0.35)'
            : 'none',
          animation: isNormalPhase ? 'pulseGlowGreen 2.5s ease-in-out infinite' : 'none',
          opacity: isLeftPast ? 0.6 : 1,
          transition: 'opacity 0.3s',
        }}
      >
        <div
          style={{
            backgroundColor: isLeftPast ? 'rgba(100, 116, 139, 0.12)' : '#3de099',
            borderBottom: isLeftPast ? '1px solid var(--border)' : '1px solid rgba(0, 0, 0, 0.08)',
            padding: '0.6rem 0.85rem',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', width: '100%' }}>
            <span
              style={{
                width: '9px',
                height: '9px',
                borderRadius: '50%',
                backgroundColor: isLeftPast ? 'var(--border)' : '#000000',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontWeight: 600,
                fontSize: headerFontSize,
                color: isLeftPast ? 'var(--foreground)' : '#000000',
                lineHeight: 1.2,
              }}
            >
              {deadlineTimeStr ? `${deadlineTimeStr} 前繳交 (不扣分)` : '未設定截止時間 (不扣分)'}
            </span>
          </div>
        </div>

        <div
          style={{
            padding: bodyPadding,
            textAlign: 'center',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          {isScheduled ? (
            <div style={{ color: mutedTextColor, fontSize: statusFontSize, fontWeight: 400 }}>
              {startTimeStr ? `尚未開始 (${startTimeStr} 開放)` : '尚未開始'}
            </div>
          ) : deadlineMs === null ? (
            <div style={{ color: mutedTextColor, fontSize: statusFontSize, fontWeight: 400 }}>
              未設定截止時間
            </div>
          ) : isLeftPast ? (
            <div style={{ color: mutedTextColor, fontSize: statusFontSize, fontWeight: 400 }}>
              已截止
            </div>
          ) : normalCountdown ? (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                fontSize: countdownFontSize,
                letterSpacing: '-0.5px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ color: countdownTextColor, fontWeight: 400, lineHeight: 1 }}>剩餘</span>
              <span style={{ color: inModal ? 'var(--success-text)' : '#3de099', fontWeight: inModal ? 600 : 400, lineHeight: 1 }}>
                {normalCountdown.totalMinutes}分
              </span>
              <span style={{ color: countdownTextColor, fontWeight: 400, lineHeight: 1 }}>
                {normalCountdown.secondsStr}秒
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Right Card: 補交時段 */}
      <div
        style={{
          backgroundColor: cardBg,
          border: `2px solid ${
            allowLateSubmission
              ? isLatePhase
                ? '#fbbf24'
                : 'rgba(251, 191, 36, 0.6)'
              : 'var(--border)'
          }`,
          borderRadius: '12px',
          overflow: 'hidden',
          minHeight: cardMinHeight,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          boxShadow: isLatePhase
            ? 'inset 0 0 12px 2px rgba(251, 191, 36, 0.6), inset 0 0 24px 4px rgba(251, 191, 36, 0.35)'
            : 'none',
          animation: isLatePhase ? 'pulseGlowAmber 2.5s ease-in-out infinite' : 'none',
          opacity: allowLateSubmission ? (phase === 'closed' ? 0.5 : 1) : 0.45,
          transition: 'opacity 0.3s',
        }}
      >
        <div
          style={{
            backgroundColor: allowLateSubmission ? '#fbbf24' : 'rgba(100, 116, 139, 0.1)',
            borderBottom: allowLateSubmission ? '1px solid rgba(0, 0, 0, 0.08)' : '1px solid var(--border)',
            padding: '0.6rem 0.85rem',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', width: '100%' }}>
            <span
              style={{
                width: '9px',
                height: '9px',
                borderRadius: '50%',
                backgroundColor: allowLateSubmission ? '#000000' : 'var(--border)',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontWeight: 600,
                fontSize: headerFontSize,
                color: allowLateSubmission ? '#000000' : 'var(--foreground)',
                lineHeight: 1.2,
              }}
            >
              {allowLateSubmission
                ? deadlineTimeStr && lateDeadlineTimeStr
                  ? `${deadlineTimeStr} ~ ${lateDeadlineTimeStr} 繳交 (扣5分)`
                  : lateDeadlineTimeStr
                    ? `${lateDeadlineTimeStr} 前繳交 (扣5分)`
                    : '補交時段 (扣5分)'
                : extraOpen
                  ? '手動補交開放中 (扣5分)'
                  : '未開放補交 (扣5分)'}
            </span>
          </div>
        </div>

        <div
          style={{
            padding: bodyPadding,
            textAlign: 'center',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          {allowLateSubmission ? (
            lateDeadlineMs === null ? (
              <div style={{ color: mutedTextColor, fontSize: statusFontSize, fontWeight: 400 }}>
                未設定補交截止
              </div>
            ) : nowMs > lateDeadlineMs ? (
              <div style={{ color: mutedTextColor, fontSize: statusFontSize, fontWeight: 400 }}>
                已完全截止
              </div>
            ) : lateCountdown ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.45rem',
                  fontSize: countdownFontSize,
                  letterSpacing: '-0.5px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{ color: countdownTextColor, fontWeight: 400, lineHeight: 1 }}>剩餘</span>
                <span style={{ color: inModal ? 'var(--warning-text)' : '#fbbf24', fontWeight: inModal ? 600 : 400, lineHeight: 1 }}>
                  {lateCountdown.totalMinutes}分
                </span>
                <span style={{ color: countdownTextColor, fontWeight: 400, lineHeight: 1 }}>
                  {lateCountdown.secondsStr}秒
                </span>
              </div>
            ) : null
          ) : (
            <div style={{ color: mutedTextColor, fontSize: statusFontSize, fontWeight: 400 }}>
              {extraOpen ? '手動開放中' : '未開啟補交'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

type StudentGridItemProps = {
  student: StudentEntry;
  showScores: boolean;
  onSelect: (student: StudentEntry) => void;
};

const StudentGridItem = memo(function StudentGridItem({
  student,
  showScores,
  onSelect,
}: StudentGridItemProps) {
  const { status, seatNumber, name, submission } = student;

  const cardClass =
    status === 'submitted'
      ? 'transition-all duration-300 cursor-pointer hover:bg-success/20'
      : status === 'checkedin'
        ? 'transition-all duration-300 cursor-pointer animate-pulse'
        : 'transition-all duration-300';

  const isPass = submission ? submission.totalScore >= 60 : false;

  return (
    <div
      onClick={() => onSelect(student)}
      className={`${cardClass} student-status-tile`}
      style={{
        backgroundColor:
          status === 'submitted'
            ? 'rgba(34,197,94,0.16)'
            : status === 'checkedin'
              ? 'rgba(56, 189, 248, 0.14)'
              : 'rgba(148, 163, 184, 0.08)',
        border:
          status === 'submitted'
            ? '2px solid rgba(34,197,94,0.85)'
            : status === 'checkedin'
              ? '2px solid rgba(56,189,248,0.95)'
              : '1.5px solid rgba(148, 163, 184, 0.5)',
        boxShadow:
          status === 'submitted'
            ? '0 0 6px rgba(34,197,94,0.2)'
            : status === 'checkedin'
              ? '0 0 10px rgba(56,189,248,0.3)'
              : 'none',
        borderRadius: '6px',
        padding: '0.4rem 0.5rem',
        opacity: 1,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        minHeight: '44px',
      }}
    >
      <div style={CARD_ROW_STYLE}>
        <span style={STUDENT_NAME_STYLE}>
          <span style={SEAT_NUMBER_STYLE}>{seatNumber}</span>
          {name}
        </span>

        {status === 'submitted' &&
          (showScores && submission ? (
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 800,
                padding: '0.1rem 0.35rem',
                borderRadius: '4px',
                flexShrink: 0,
                backgroundColor: isPass ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.15)',
                color: isPass ? 'var(--success)' : 'var(--danger)',
                border: `1px solid ${isPass ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
              }}
            >
              {submission.isLate && submission.rawScore != null ? (
                <span>
                  <span style={{ textDecoration: 'line-through', opacity: 0.6, fontSize: '0.65rem', marginRight: '2px' }}>
                    {Math.round(submission.rawScore)}
                  </span>
                  {Math.round(submission.totalScore)}
                </span>
              ) : (
                Math.round(submission.totalScore)
              )}
            </span>
          ) : (
            <span style={SUBMITTED_BADGE_STYLE}>✅ 繳交</span>
          ))}

        {status === 'checkedin' && (
          <span style={CHECKEDIN_BADGE_STYLE}>
            <span style={CHECKEDIN_DOT_STYLE} />
            作答中
          </span>
        )}

        {status === 'missing' && <span style={MISSING_BADGE_STYLE}>未繳交</span>}
      </div>
    </div>
  );
});

type StudentGridProps = {
  students: StudentEntry[];
  showScores: boolean;
  onSelectStudent: (student: StudentEntry) => void;
};

const StudentGrid = memo(function StudentGrid({
  students,
  showScores,
  onSelectStudent,
}: StudentGridProps) {
  if (students.length === 0) {
    return (
      <div style={EMPTY_STUDENTS_STYLE}>
        尚無學生資料，請先在「班級管理」建立班級名單
      </div>
    );
  }

  return (
    <div className="custom-scrollbar" style={GRID_SCROLL_CONTAINER_STYLE}>
      <div className="student-status-grid">
        {students.map((st) => (
          <StudentGridItem
            key={getStudentKey(st.seatNumber, st.name)}
            student={st}
            showScores={showScores}
            onSelect={onSelectStudent}
          />
        ))}
      </div>
    </div>
  );
});

type StudentDetailsModalProps = {
  student: StudentEntry;
  questionAnswerMap: Map<number, string>;
  deletingSub: boolean;
  onDeleteSubmission: () => void;
  onClose: () => void;
};

const StudentDetailsModal = memo(function StudentDetailsModal({
  student,
  questionAnswerMap,
  deletingSub,
  onDeleteSubmission,
  onClose,
}: StudentDetailsModalProps) {
  const answerRows = useMemo(() => {
    const rawAnswers = student.submission?.answers ?? [];
    return [...rawAnswers]
      .sort((a: any, b: any) => a.number - b.number)
      .map((ans: any) => ({
        number: ans.number,
        isCorrect: ans.isCorrect,
        pointsEarned: Number(ans.pointsEarned.toFixed(2)),
        studentAnsStr: parseAnswerList(ans.selectedAnswers, ''),
        correctAnsStr: questionAnswerMap.get(ans.number) ?? '',
      }));
  }, [student.submission, questionAnswerMap]);

  return (
    <div style={DETAILS_OVERLAY_STYLE} className="animate-fade-in" onClick={onClose}>
      <div style={DETAILS_MODAL_STYLE} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', flexShrink: 0 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, marginBottom: '0.25rem' }}>
              {student.seatNumber}號 {student.name} - 作答詳情
            </h3>
            <div style={{ fontSize: '0.875rem', opacity: 0.8 }}>
              總分：
              <span style={{ color: 'var(--primary)', fontWeight: 800, fontSize: '1.15rem' }}>
                {Math.round(student.submission.totalScore)}
              </span>
              {student.submission.isLate && (
                <span style={{ color: 'var(--danger)', marginLeft: '0.5rem' }}>
                  (遲交已扣 {student.submission.latePenalty} 分)
                </span>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--foreground)', opacity: 0.7, padding: '0.35rem', minWidth: '36px', minHeight: '36px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={24} />
          </button>
        </div>

        {/* Scrollable Table */}
        <div
          className="custom-scrollbar"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
            paddingRight: '0.25rem',
          }}
        >
          <table style={{ width: '100%', textAlign: 'center', borderCollapse: 'collapse' }}>
            <thead style={{ position: 'sticky', top: 0, backgroundColor: 'var(--secondary)', zIndex: 10 }}>
              <tr style={{ borderBottom: '1.5px solid var(--border)', fontSize: '0.85rem', opacity: 0.8 }}>
                <th style={{ padding: '0.5rem', textAlign: 'center', width: '4rem' }}>題號</th>
                <th style={{ padding: '0.5rem', textAlign: 'center' }}>學生作答</th>
                <th style={{ padding: '0.5rem', textAlign: 'center' }}>正確答案</th>
                <th style={{ padding: '0.5rem', textAlign: 'center' }}>得分</th>
              </tr>
            </thead>
            <tbody>
              {answerRows.map((row) => (
                <tr key={row.number} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.2)' }}>
                  <td style={{ padding: '0.65rem 0.5rem', fontWeight: 600 }}>#{row.number}</td>
                  <td style={{ padding: '0.65rem 0.5rem' }}>
                    <span style={{ fontWeight: 700, color: row.isCorrect ? 'var(--success)' : 'var(--danger)' }}>
                      {row.studentAnsStr || '未作答'}
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem 0.5rem', opacity: 0.85 }}>{row.correctAnsStr}</td>
                  <td style={{ padding: '0.65rem 0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                      {row.isCorrect ? (
                        <CheckCircle size={16} style={{ color: 'var(--success)' }} />
                      ) : (
                        <X size={16} style={{ color: 'var(--danger)' }} />
                      )}
                      <span style={{ fontSize: '0.85rem' }}>{row.pointsEarned} 分</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Buttons */}
        <div
          style={{
            marginTop: '1rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
            flexShrink: 0,
          }}
        >
          <button
            className="btn btn-secondary"
            style={{ color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.4)' }}
            onClick={onDeleteSubmission}
            disabled={deletingSub}
          >
            {deletingSub ? '刪除中...' : '刪除試卷並允許重考'}
          </button>
          <button className="btn btn-secondary" onClick={onClose}>
            關閉
          </button>
        </div>
      </div>
    </div>
  );
});

type RecallModalProps = {
  recallTarget: any;
  recalling: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

const RecallModal = memo(function RecallModal({
  recallTarget,
  recalling,
  onConfirm,
  onClose,
}: RecallModalProps) {
  return (
    <div style={RECALL_OVERLAY_STYLE}>
      <div className="card" style={{ maxWidth: '360px', width: '100%', padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ margin: 0, color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <RotateCcw size={20} /> 收回答案卡
          </h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--foreground)' }}>
            <X size={18} />
          </button>
        </div>
        <p style={{ fontSize: '0.9rem', marginBottom: '1.5rem', opacity: 0.85 }}>
          確認要收回 <strong style={{ color: 'var(--primary)' }}>{recallTarget.seatNumber}號 {recallTarget.studentName}</strong> 的答案卡嗎？
          <br />
          <span style={{ fontSize: '0.8rem', opacity: 0.7 }}>學生的答案卡將失效，可重新掃碼領取。</span>
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button onClick={onClose} className="btn btn-secondary" disabled={recalling}>
            取消
          </button>
          <button
            onClick={onConfirm}
            className="btn btn-primary"
            style={{ background: 'var(--warning)', color: 'black' }}
            disabled={recalling}
          >
            {recalling ? '收回中...' : '確認收回'}
          </button>
        </div>
      </div>
    </div>
  );
});

type SettingsModalProps = {
  isExamEnded: boolean;
  startTime: string;
  deadline: string;
  allowLateSubmission: boolean;
  lateDeadline: string;
  lateMarkEnabled: boolean;
  extraOpen: boolean;
  clockOffsetMs: number;
  onChangeStartTime: (val: string) => void;
  onChangeDeadline: (val: string) => void;
  onChangeAllowLate: (checked: boolean) => void;
  onChangeLateDeadline: (val: string) => void;
  onChangeLateMark: (checked: boolean) => void;
  onChangeExtraOpen: (checked: boolean) => void;
  onClose: () => void;
};

const SettingsModal = memo(function SettingsModal({
  isExamEnded,
  startTime,
  deadline,
  allowLateSubmission,
  lateDeadline,
  lateMarkEnabled,
  extraOpen,
  clockOffsetMs,
  onChangeStartTime,
  onChangeDeadline,
  onChangeAllowLate,
  onChangeLateDeadline,
  onChangeLateMark,
  onChangeExtraOpen,
  onClose,
}: SettingsModalProps) {
  return (
    <div style={SETTINGS_OVERLAY_STYLE}>
      <div className="card" style={SETTINGS_MODAL_STYLE}>
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1.1rem 1.4rem',
            borderBottom: '1px solid var(--border)',
            backgroundColor: 'var(--surface-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Clock size={24} style={{ color: 'var(--primary)' }} />
            <h3 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800 }}>考試時間設定</h3>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--foreground)', opacity: 0.7, padding: '0.35rem', minWidth: '36px', minHeight: '36px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={24} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="custom-scrollbar settings-modal-body">
          {isExamEnded && (
            <div
              style={{
                padding: '0.85rem',
                backgroundColor: 'var(--surface-subtle)',
                borderRadius: '12px',
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--muted-foreground)', marginBottom: '0.6rem' }}>
                作答時間狀態（考試已終止，可在此調整截止時間以重啟考試）
              </div>
              <DualCountdownCards
                startTime={startTime}
                deadline={deadline}
                lateDeadline={lateDeadline}
                allowLateSubmission={allowLateSubmission}
                extraOpen={extraOpen}
                clockOffsetMs={clockOffsetMs}
                inModal
              />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '1rem' }}>
            <DateTimePicker
              label="開始時間"
              value={startTime}
              onChange={onChangeStartTime}
              icon={<Clock size={18} style={{ color: 'var(--primary)' }} />}
              large={true}
            />
            <DateTimePicker
              label="截止時間"
              value={deadline}
              onChange={onChangeDeadline}
              icon={<Clock size={18} style={{ color: 'var(--primary)' }} />}
              large={true}
            />
          </div>

          {/* 補交設定區塊 */}
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--background)',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={allowLateSubmission}
                onChange={(e) => onChangeAllowLate(e.target.checked)}
                style={{ width: '22px', height: '22px', accentColor: 'var(--primary)', cursor: 'pointer', flexShrink: 0 }}
              />
              允許截止時間後補交
            </label>

            {allowLateSubmission && (
              <div className="settings-modal-indent">
                <DateTimePicker
                  label="補交截止時間"
                  value={lateDeadline}
                  onChange={onChangeLateDeadline}
                  icon={<AlertTriangle size={18} style={{ color: 'var(--warning)' }} />}
                  large={true}
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={lateMarkEnabled}
                    onChange={(e) => onChangeLateMark(e.target.checked)}
                    style={{ width: '20px', height: '20px', accentColor: 'var(--warning)', cursor: 'pointer', flexShrink: 0 }}
                  />
                  標記遲交並扣5分
                </label>
              </div>
            )}
          </div>

          {/* 手動補交開關 */}
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--background)',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.8rem',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={extraOpen}
                onChange={(e) => onChangeExtraOpen(e.target.checked)}
                style={{ width: '22px', height: '22px', accentColor: 'var(--primary)', cursor: 'pointer', flexShrink: 0 }}
              />
              開啟補交 (手動覆寫開關)
            </label>
            {extraOpen && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', paddingLeft: '1.2rem' }}>
                <input
                  type="checkbox"
                  checked={lateMarkEnabled}
                  onChange={(e) => onChangeLateMark(e.target.checked)}
                  style={{ width: '20px', height: '20px', accentColor: 'var(--warning)', cursor: 'pointer', flexShrink: 0 }}
                />
                標記遲交並扣5分
              </label>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            padding: '0.9rem 1.4rem',
            borderTop: '1px solid var(--border)',
            backgroundColor: 'var(--surface-subtle)',
          }}
        >
          <button
            onClick={onClose}
            className="btn btn-primary"
            style={{ fontSize: '1.2rem', padding: '0.55rem 1.8rem', borderRadius: '8px' }}
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
});

// ── Main Component ──

export const RealtimeStats = memo(function RealtimeStats({
  examId,
  submissions,
  checkins,
  classStudents,
  examTotalScore: _examTotalScore,
  examSettings,
  questions,
  onCheckinsChange,
  onSubmissionsChange,
}: RealtimeStatsProps) {
  const [showScores, setShowScores] = useState(false);

  // Modals
  const [studentDetailsTarget, setStudentDetailsTarget] = useState<StudentEntry | null>(null);
  const [recallTarget, setRecallTarget] = useState<any | null>(null);
  const [recalling, setRecalling] = useState(false);
  const [deletingSub, setDeletingSub] = useState(false);

  // Settings state
  const [startTime, setStartTime] = useState(examSettings.startTime || '');
  const [deadline, setDeadline] = useState(examSettings.deadline || '');
  const [allowLateSubmission, setAllowLateSubmission] = useState(examSettings.allowLateSubmission);
  const [lateDeadline, setLateDeadline] = useState(examSettings.lateDeadline || '');
  const [lateMarkEnabled, setLateMarkEnabled] = useState(examSettings.lateMarkEnabled);
  const [extraOpen, setExtraOpen] = useState(examSettings.extraOpen);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Server clock offset & mutation epoch guards to prevent stale-poll overwrites
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const mutationEpochRef = useRef(0);
  const inFlightMutationsRef = useRef(0);

  // Track exam ended state via boundary timers instead of 1-second full-component re-renders
  const startMs = useMemo(() => parseTimestamp(startTime), [startTime]);
  const deadlineMs = useMemo(() => parseTimestamp(deadline), [deadline]);
  const lateDeadlineMs = useMemo(() => parseTimestamp(lateDeadline), [lateDeadline]);
  const [isExamEnded, setIsExamEnded] = useState(
    () =>
      deriveExamPhase(
        { startTime, deadline, allowLateSubmission, lateDeadline, extraOpen },
        Date.now(),
        0
      ).isExamEnded
  );

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const evaluateAndSchedule = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }

      const nowMs = Date.now() + clockOffsetMs;
      const { isExamEnded: ended } = deriveExamPhase(
        { startTime, deadline, allowLateSubmission, lateDeadline, extraOpen },
        nowMs,
        0
      );
      setIsExamEnded(ended);

      // Schedule next exact boundary check if a future transition exists
      let nextBoundaryMs: number | null = null;
      if (startMs !== null && nowMs < startMs) {
        nextBoundaryMs = startMs;
      } else if (deadlineMs !== null && nowMs <= deadlineMs) {
        nextBoundaryMs = deadlineMs;
      } else if (allowLateSubmission && lateDeadlineMs !== null && nowMs <= lateDeadlineMs) {
        nextBoundaryMs = lateDeadlineMs;
      }

      if (nextBoundaryMs !== null) {
        const delay = Math.min(Math.max(nextBoundaryMs - nowMs + 50, 50), MAX_TIMEOUT_MS);
        timeoutId = setTimeout(evaluateAndSchedule, delay);
      }
    };

    evaluateAndSchedule();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        evaluateAndSchedule();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [startTime, deadline, lateDeadline, startMs, deadlineMs, lateDeadlineMs, allowLateSubmission, extraOpen, clockOffsetMs]);

  // Sync time settings from server for cross-device sync (with abort + stale-poll guard)
  useEffect(() => {
    let isMounted = true;
    let inFlight = false;
    let activeController: AbortController | null = null;

    const syncSettings = async () => {
      if (inFlight || inFlightMutationsRef.current > 0 || document.visibilityState === 'hidden') return;
      inFlight = true;
      const requestEpoch = mutationEpochRef.current;
      activeController = new AbortController();
      try {
        const res = await fetch(`/api/exams/${examId}/settings`, { signal: activeController.signal });
        if (!res.ok || !isMounted) return;
        const data = await res.json();
        if (!isMounted) return;

        if (typeof data.serverTime === 'string') {
          const serverMs = Date.parse(data.serverTime);
          if (!Number.isNaN(serverMs)) {
            setClockOffsetMs(serverMs - Date.now());
          }
        }

        // Discard stale GET response if a local mutation started/finished after this GET began
        if (inFlightMutationsRef.current > 0 || requestEpoch !== mutationEpochRef.current) {
          return;
        }

        setStartTime(data.startTime || '');
        setDeadline(data.deadline || '');
        setAllowLateSubmission(data.allowLateSubmission ?? false);
        setLateDeadline(data.lateDeadline || '');
        setLateMarkEnabled(data.lateMarkEnabled ?? false);
        setExtraOpen(data.extraOpen ?? false);
      } catch {
        /* silent (including AbortError) */
      } finally {
        inFlight = false;
      }
    };

    syncSettings();
    const intervalId = setInterval(syncSettings, SETTINGS_SYNC_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncSettings();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
      activeController?.abort();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [examId]);

  const saveSettings = useCallback(
    async (patch: SettingsPatch, rollback?: () => void) => {
      mutationEpochRef.current += 1;
      inFlightMutationsRef.current += 1;
      try {
        const res = await fetch(`/api/exams/${examId}/settings`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          rollback?.();
          alert('時間設定儲存失敗，請稍後重試');
        }
      } catch {
        rollback?.();
        alert('網路連線異常，時間設定未儲存');
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      }
    },
    [examId]
  );

  // Memoize question answer lookup map
  const questionAnswerMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const q of questions) {
      map.set(q.number, parseAnswerList(q.correctAnswers || '', ' / '));
    }
    return map;
  }, [questions]);

  // Memoize combined student list keyed by composite seat+name (prevents same-name collisions)
  const allStudents = useMemo<StudentEntry[]>(() => {
    if (classStudents.length === 0) {
      return submissions.map((s) => ({
        name: s.studentName,
        seatNumber: s.seatNumber,
        status: 'submitted' as const,
        submission: s,
        checkin: null,
      }));
    }

    const submittedMap = new Map<string, any>();
    const submittedByName = new Map<string, any>();
    for (const s of submissions) {
      submittedMap.set(getStudentKey(s.seatNumber, s.studentName), s);
      if (!normalizeSeat(s.seatNumber)) {
        submittedByName.set(s.studentName, s);
      }
    }

    const checkinMap = new Map<string, any>();
    const checkinByName = new Map<string, any>();
    for (const c of checkins) {
      checkinMap.set(getStudentKey(c.seatNumber, c.studentName), c);
      if (!normalizeSeat(c.seatNumber)) {
        checkinByName.set(c.studentName, c);
      }
    }

    return classStudents.map((cs) => {
      const key = getStudentKey(cs.seatNumber, cs.name);
      const sub = submittedMap.get(key) ?? submittedByName.get(cs.name) ?? null;
      const ci = checkinMap.get(key) ?? checkinByName.get(cs.name) ?? null;
      return {
        name: cs.name,
        seatNumber: cs.seatNumber,
        status: sub ? 'submitted' : ci ? 'checkedin' : 'missing',
        submission: sub,
        checkin: ci,
      };
    });
  }, [submissions, checkins, classStudents]);

  // Stable handlers
  const handleToggleScores = useCallback(() => setShowScores((v) => !v), []);
  const handleOpenSettings = useCallback(() => setShowSettingsModal(true), []);
  const handleCloseSettings = useCallback(() => setShowSettingsModal(false), []);
  const handleCloseDetails = useCallback(() => setStudentDetailsTarget(null), []);
  const handleCloseRecall = useCallback(() => setRecallTarget(null), []);

  const handleSelectStudent = useCallback((student: StudentEntry) => {
    if (student.status === 'submitted') setStudentDetailsTarget(student);
    else if (student.status === 'checkedin') setRecallTarget(student.checkin);
  }, []);

  const handleRecall = useCallback(async () => {
    if (!recallTarget) return;
    setRecalling(true);
    try {
      await fetch(`/api/exams/${examId}/checkin/${recallTarget.id}`, { method: 'DELETE' });
      onCheckinsChange(checkins.filter((c) => c.id !== recallTarget.id));
      setRecallTarget(null);
    } catch {
      /* silent */
    } finally {
      setRecalling(false);
    }
  }, [recallTarget, examId, checkins, onCheckinsChange]);

  const handleDeleteSubmission = useCallback(async () => {
    if (!studentDetailsTarget?.submission) return;
    if (!confirm(`確定要刪除 ${studentDetailsTarget.name} 的試卷並允許重考嗎？`)) return;

    setDeletingSub(true);
    try {
      const targetId = studentDetailsTarget.submission.id;
      const targetName = studentDetailsTarget.name;
      const targetSeat = normalizeSeat(studentDetailsTarget.seatNumber);
      const res = await fetch(`/api/exams/${examId}/submissions/${targetId}`, { method: 'DELETE' });
      if (res.ok) {
        onSubmissionsChange(submissions.filter((s) => s.id !== targetId));
        onCheckinsChange(
          checkins.filter((c) => {
            const cSeat = normalizeSeat(c.seatNumber);
            if (targetSeat && cSeat) {
              return !(cSeat === targetSeat && c.studentName === targetName);
            }
            return c.studentName !== targetName;
          })
        );
        setStudentDetailsTarget(null);
      } else {
        alert('刪除失敗');
      }
    } catch {
      alert('刪除失敗');
    } finally {
      setDeletingSub(false);
    }
  }, [studentDetailsTarget, examId, submissions, checkins, onSubmissionsChange, onCheckinsChange]);

  const handleStartTimeChange = useCallback(
    (v: string) => {
      if (v && deadline && new Date(v) >= new Date(deadline)) {
        alert('開始時間必須早於截止時間！');
        return;
      }
      const prev = startTime;
      setStartTime(v);
      saveSettings({ startTime: v }, () => setStartTime(prev));
    },
    [startTime, deadline, saveSettings]
  );

  const handleDeadlineChange = useCallback(
    (v: string) => {
      if (v && startTime && new Date(v) <= new Date(startTime)) {
        alert('截止時間必須晚於開始時間！');
        return;
      }
      if (v && allowLateSubmission && lateDeadline && new Date(v) >= new Date(lateDeadline)) {
        alert('截止時間必須早於補交截止時間！請先調整或清除補交截止時間');
        return;
      }
      const prev = deadline;
      setDeadline(v);
      saveSettings({ deadline: v }, () => setDeadline(prev));
    },
    [startTime, deadline, allowLateSubmission, lateDeadline, saveSettings]
  );

  const handleAllowLateChange = useCallback(
    (checked: boolean) => {
      const prev = allowLateSubmission;
      setAllowLateSubmission(checked);
      saveSettings({ allowLateSubmission: checked }, () => setAllowLateSubmission(prev));
    },
    [allowLateSubmission, saveSettings]
  );

  const handleLateDeadlineChange = useCallback(
    (v: string) => {
      if (v && deadline && new Date(v) <= new Date(deadline)) {
        alert('補交截止時間必須晚於截止時間！');
        return;
      }
      const prev = lateDeadline;
      setLateDeadline(v);
      saveSettings({ lateDeadline: v }, () => setLateDeadline(prev));
    },
    [deadline, lateDeadline, saveSettings]
  );

  const handleLateMarkChange = useCallback(
    (checked: boolean) => {
      const prev = lateMarkEnabled;
      setLateMarkEnabled(checked);
      saveSettings({ lateMarkEnabled: checked }, () => setLateMarkEnabled(prev));
    },
    [lateMarkEnabled, saveSettings]
  );

  const handleExtraOpenChange = useCallback(
    (checked: boolean) => {
      const prev = extraOpen;
      setExtraOpen(checked);
      saveSettings({ extraOpen: checked }, () => setExtraOpen(prev));
    },
    [extraOpen, saveSettings]
  );

  const toggleScoreBtnStyle = useMemo<CSSProperties>(
    () => ({
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.35rem',
      padding: '0.2rem 0.65rem',
      borderRadius: '9999px',
      fontSize: '0.75rem',
      fontWeight: 500,
      backgroundColor: showScores ? 'var(--primary)' : 'var(--background)',
      color: showScores ? 'white' : 'var(--foreground)',
      border: '1px solid var(--border)',
      cursor: 'pointer',
      transition: 'all 0.2s',
    }),
    [showScores]
  );

  return (
    <div style={ROOT_STYLE}>
      {/* ── Top Countdown Cards (Shown only while exam is active) ── */}
      {!isExamEnded && (
        <div style={TOP_CARDS_WRAPPER_STYLE}>
          <DualCountdownCards
            startTime={startTime}
            deadline={deadline}
            lateDeadline={lateDeadline}
            allowLateSubmission={allowLateSubmission}
            extraOpen={extraOpen}
            clockOffsetMs={clockOffsetMs}
          />
        </div>
      )}

      {/* ── Header: 領取答案卡和繳交名單 ── */}
      <div style={HEADER_WRAPPER_STYLE}>
        <div className="realtime-header-row">
          <h3 style={{ ...HEADER_TITLE_STYLE, flexWrap: 'wrap' }}>
            <Users size={18} /> {PANEL_TITLE}
            <button onClick={handleToggleScores} style={toggleScoreBtnStyle}>
              {showScores ? <Eye size={12} /> : <EyeOff size={12} />}
              {showScores ? '隱藏成績' : '顯示成績'}
            </button>
          </h3>

          <button onClick={handleOpenSettings} style={SETTINGS_BUTTON_STYLE}>
            <Clock size={13} />
            時間設定
          </button>
        </div>
      </div>

      {/* ── Student Grid ── */}
      <StudentGrid
        students={allStudents}
        showScores={showScores}
        onSelectStudent={handleSelectStudent}
      />

      {/* ── Student Details Modal ── */}
      {studentDetailsTarget && (
        <StudentDetailsModal
          student={studentDetailsTarget}
          questionAnswerMap={questionAnswerMap}
          deletingSub={deletingSub}
          onDeleteSubmission={handleDeleteSubmission}
          onClose={handleCloseDetails}
        />
      )}

      {/* ── Recall Modal ── */}
      {recallTarget && (
        <RecallModal
          recallTarget={recallTarget}
          recalling={recalling}
          onConfirm={handleRecall}
          onClose={handleCloseRecall}
        />
      )}

      {/* ── Settings Modal ── */}
      {showSettingsModal && (
        <SettingsModal
          isExamEnded={isExamEnded}
          startTime={startTime}
          deadline={deadline}
          allowLateSubmission={allowLateSubmission}
          lateDeadline={lateDeadline}
          lateMarkEnabled={lateMarkEnabled}
          extraOpen={extraOpen}
          clockOffsetMs={clockOffsetMs}
          onChangeStartTime={handleStartTimeChange}
          onChangeDeadline={handleDeadlineChange}
          onChangeAllowLate={handleAllowLateChange}
          onChangeLateDeadline={handleLateDeadlineChange}
          onChangeLateMark={handleLateMarkChange}
          onChangeExtraOpen={handleExtraOpenChange}
          onClose={handleCloseSettings}
        />
      )}
    </div>
  );
});
