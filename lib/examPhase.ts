export const GRACE_PERIOD_MS = 60 * 1000;

export type ExamPhase = 'scheduled' | 'open' | 'late' | 'extra' | 'closed';

export type ExamTimingInput = {
  startTime?: string | Date | null;
  deadline?: string | Date | null;
  allowLateSubmission: boolean;
  lateDeadline?: string | Date | null;
  extraOpen: boolean;
};

export type DerivedExamPhase = {
  phase: ExamPhase;
  isScheduled: boolean;
  isNormalPhase: boolean;
  isLatePhase: boolean;
  isExtraPhase: boolean;
  isExamEnded: boolean;
  startMs: number | null;
  deadlineMs: number | null;
  lateDeadlineMs: number | null;
};

/** Parse an ISO string or Date into epoch milliseconds, returning null if empty or invalid. */
export function parseTimestamp(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const ts = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ts) ? null : ts;
}

/**
 * Single authoritative state-machine derivation for exam submission phases.
 * Pass `gracePeriodMs = GRACE_PERIOD_MS` on server enforcement endpoints, or `0` for UI countdowns.
 */
export function deriveExamPhase(
  timing: ExamTimingInput,
  nowMs: number,
  gracePeriodMs = 0
): DerivedExamPhase {
  const startMs = parseTimestamp(timing.startTime);
  const deadlineMs = parseTimestamp(timing.deadline);
  const lateDeadlineMs = parseTimestamp(timing.lateDeadline);

  let phase: ExamPhase;

  if (startMs !== null && nowMs < startMs) {
    phase = 'scheduled';
  } else if (deadlineMs === null || nowMs <= deadlineMs + gracePeriodMs) {
    phase = 'open';
  } else if (
    timing.allowLateSubmission &&
    lateDeadlineMs !== null &&
    nowMs <= lateDeadlineMs + gracePeriodMs
  ) {
    phase = 'late';
  } else if (timing.extraOpen) {
    phase = 'extra';
  } else {
    phase = 'closed';
  }

  return {
    phase,
    isScheduled: phase === 'scheduled',
    isNormalPhase: phase === 'open' && deadlineMs !== null,
    isLatePhase: phase === 'late',
    isExtraPhase: phase === 'extra',
    isExamEnded: phase === 'closed',
    startMs,
    deadlineMs,
    lateDeadlineMs,
  };
}
