import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { deriveExamPhase, GRACE_PERIOD_MS } from '@/lib/examPhase';
import { verifyToken } from '@/lib/auth';
import { cookies } from 'next/headers';

// GET: teacher fetches all checkins + submissions for this exam
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('teacher_token')?.value;
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload || payload.role !== 'teacher') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [checkins, submissions] = await Promise.all([
      prisma.checkIn.findMany({ where: { examId: id }, orderBy: { checkedInAt: 'asc' } }),
      prisma.submission.findMany({
        where: { examId: id },
        select: { id: true, studentName: true, seatNumber: true, class: true, totalScore: true, rawScore: true, isLate: true, latePenalty: true, submittedAt: true, answers: true }
      }),
    ]);

    return NextResponse.json({ checkins, submissions });
  } catch (error) {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

function normalizeClassName(value: string): string {
  return value
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, '')
    .replace(/班$/, '');
}

// POST: student checks in (identity verification)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const { studentName, seatNumber, className, deviceId } = await request.json();

    const trimmedName = String(studentName ?? '').trim();
    const trimmedClassName = String(className ?? '').trim();
    const normalizedSeat = String(seatNumber ?? '').trim().padStart(2, '0');

    if (!trimmedName || !String(seatNumber ?? '').trim() || !trimmedClassName || !deviceId) {
      return NextResponse.json({ error: '請填寫完整資料與裝置驗證' }, { status: 400 });
    }

    // Verify exam exists
    const exam = await prisma.exam.findUnique({
      where: { id },
      select: {
        id: true,
        totalQuestions: true,
        targetClass: true,
        startTime: true,
        deadline: true,
        allowLateSubmission: true,
        lateDeadline: true,
        extraOpen: true,
      },
    });
    if (!exam) return NextResponse.json({ error: '找不到考試' }, { status: 404 });

    // Check if submission window is open using shared phase state machine
    const { isExamEnded } = deriveExamPhase(exam, Date.now(), GRACE_PERIOD_MS);
    if (isExamEnded) {
      return NextResponse.json({ error: '繳交時間已截止，無法領取答案卡' }, { status: 403 });
    }

    // Verify class + seat + name strictly against exam.targetClass & roster
    if (exam.targetClass) {
      if (normalizeClassName(trimmedClassName) !== normalizeClassName(exam.targetClass)) {
        return NextResponse.json({ error: '班級填寫不符，請確認班級後重試' }, { status: 403 });
      }

      const cls = await prisma.class.findUnique({
        where: { name: exam.targetClass },
        include: { students: true }
      });
      if (cls) {
        const student = cls.students.find(
          s => s.seatNumber.trim().padStart(2, '0') === normalizedSeat && s.name.trim() === trimmedName
        );
        if (!student) {
          return NextResponse.json({ error: '班級、座號或姓名不符，請確認後重試' }, { status: 403 });
        }
      }
    }

    const canonicalClassName = exam.targetClass || trimmedClassName;

    // Check if already checked in by someone else with this seat
    const existing = await prisma.checkIn.findUnique({
      where: {
        examId_seatNumber_className: {
          examId: id,
          seatNumber: normalizedSeat,
          className: canonicalClassName,
        },
      }
    });
    if (existing) {
      if (existing.studentName !== trimmedName) {
        return NextResponse.json({ error: '此座號已有人領取答案卡' }, { status: 409 });
      }
      if (existing.deviceId && existing.deviceId !== deviceId) {
        return NextResponse.json({ error: '答案卡已被其他同學領取，若確認其他同學誤領，請告知老師' }, { status: 409 });
      }
    }

    // Upsert check-in
    const checkIn = await prisma.checkIn.upsert({
      where: {
        examId_seatNumber_className: {
          examId: id,
          seatNumber: normalizedSeat,
          className: canonicalClassName,
        },
      },
      update: { studentName: trimmedName, deviceId, checkedInAt: new Date() },
      create: {
        examId: id,
        studentName: trimmedName,
        seatNumber: normalizedSeat,
        className: canonicalClassName,
        deviceId,
      }
    });

    return NextResponse.json({
      success: true,
      checkinId: checkIn.id,
      className: canonicalClassName,
      totalQuestions: exam.totalQuestions
    });
  } catch (error) {
    console.error('CheckIn error:', error);
    return NextResponse.json({ error: '伺服器發生錯誤' }, { status: 500 });
  }
}
