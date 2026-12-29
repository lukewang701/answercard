import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { deriveExamPhase, GRACE_PERIOD_MS } from '@/lib/examPhase';

function parseCorrectAnswers(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const data = await request.json();
    const { studentInfo, answers, submittedBy, checkinId, deviceId } = data;

    const exam = await prisma.exam.findUnique({
      where: { id },
      include: { questions: true }
    });

    if (!exam) return NextResponse.json({ error: 'Exam not found' }, { status: 404 });

    // ── Check-in ownership validation (prevent recalled/invalid devices submitting) ──
    if (submittedBy === 'student-digital' && checkinId) {
      const checkin = await prisma.checkIn.findUnique({
        where: { id: checkinId },
      });
      if (
        !checkin ||
        checkin.examId !== exam.id ||
        (deviceId && checkin.deviceId && checkin.deviceId !== deviceId)
      ) {
        return NextResponse.json(
          { success: false, error: '此張答案卡已被收回或已失效，請重新領取' },
          { status: 403 }
        );
      }
    }

    // ── Timing check ──────────────────────────────────────────────────────────
    const { phase } = deriveExamPhase(exam, Date.now(), GRACE_PERIOD_MS);

    if (phase === 'scheduled') {
      return NextResponse.json({ error: '考試尚未開始，無法繳交答案卡' }, { status: 403 });
    }
    if (phase === 'closed') {
      return NextResponse.json({ error: '繳交時間已截止，無法繳交答案卡' }, { status: 403 });
    }

    let isLate = false;
    let latePenalty = 0;

    if ((phase === 'late' || phase === 'extra') && exam.lateMarkEnabled) {
      isLate = true;
      latePenalty = 5;
    }

    // ── Grading ───────────────────────────────────────────────────────────────
    const definedPoints = exam.questions.reduce((sum, q) => sum + (q.points || 0), 0);
    const questionsWithoutPoints = exam.questions.filter(q => !q.points).length;
    const defaultPointsPerQ = questionsWithoutPoints > 0
      ? Math.max(0, ((exam.totalScore || 100) - definedPoints) / questionsWithoutPoints)
      : 0;

    let rawScore = 0;
    const processedAnswers: Array<{
      number: number;
      selectedAnswers: string;
      isCorrect: boolean;
      pointsEarned: number;
    }> = [];

    for (const ans of answers) {
      const question = exam.questions.find(q => q.number === ans.number);
      if (!question) continue;

      const correctAnsArray = parseCorrectAnswers(question.correctAnswers);
      const studentAnsArray = Array.isArray(ans?.selectedAnswers)
        ? [...ans.selectedAnswers].sort()
        : [];
      const qPoints = question.points || defaultPointsPerQ;

      let isCorrect = false;
      let pointsEarned = 0;
      let validCombos: string[] = [];

      if (correctAnsArray.length === 1 && correctAnsArray[0].includes('/')) {
        validCombos = correctAnsArray[0].split('/').map((part: string) => part.split('').sort().join(''));
      } else if (correctAnsArray.length === 1 && correctAnsArray[0].length >= 1) {
        validCombos = [correctAnsArray[0].split('').sort().join('')];
      } else if (correctAnsArray.length > 0) {
        validCombos = [[...correctAnsArray].sort().join('')];
      }

      const studentJoined = studentAnsArray.join('');
      if (validCombos.includes(studentJoined) && studentJoined.length > 0) {
        isCorrect = true;
        pointsEarned = qPoints;
      }

      rawScore += pointsEarned;
      processedAnswers.push({
        number: ans.number,
        selectedAnswers: JSON.stringify(studentAnsArray),
        isCorrect,
        pointsEarned
      });
    }

    const totalScore = Math.round(Math.max(0, rawScore - latePenalty));
    rawScore = Math.round(rawScore);

    const examPayload = {
      name: exam.name,
      totalScore: exam.totalScore,
      questions: exam.questions.map(q => ({
        number: q.number,
        correctAnswers: q.correctAnswers,
      })),
    };

    // ── Non-interactive idempotency check (avoids pinning PgBouncer connections) ──
    if (
      submittedBy === 'student-digital' &&
      studentInfo?.class &&
      studentInfo?.seatNumber
    ) {
      const existing = await prisma.submission.findFirst({
        where: {
          examId: exam.id,
          class: studentInfo.class,
          seatNumber: studentInfo.seatNumber,
        },
        include: { answers: true },
        orderBy: { submittedAt: 'desc' },
      });
      if (existing) {
        return NextResponse.json({
          success: true,
          duplicate: true,
          submission: {
            ...existing,
            exam: examPayload,
          },
        });
      }
    }

    // ── Single bulk INSERT for all Answer rows via createMany ─────────────────
    const submission = await prisma.submission.create({
      data: {
        examId: exam.id,
        year: studentInfo.year ?? '',
        class: studentInfo.class,
        seatNumber: studentInfo.seatNumber,
        studentName: studentInfo.name || '',
        totalScore,
        rawScore: isLate ? rawScore : null,
        isLate,
        latePenalty,
        submittedBy,
        answers: {
          createMany: {
            data: processedAnswers,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      submission: {
        ...submission,
        answers: processedAnswers,
        exam: examPayload,
      },
    });
  } catch (error) {
    console.error('Submit error:', error);
    const code = typeof (error as any)?.code === 'string' ? (error as any).code : '';
    return NextResponse.json(
      { success: false, error: code ? `伺服器錯誤 (${code})` : '伺服器錯誤' },
      { status: 500 }
    );
  }
}
