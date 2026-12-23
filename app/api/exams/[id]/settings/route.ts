import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { cookies } from 'next/headers';

// GET: fetch current exam time settings (no auth - for cross-device polling)
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const exam = await prisma.exam.findUnique({
    where: { id },
    select: { startTime: true, deadline: true, allowLateSubmission: true, lateDeadline: true, extraOpen: true, lateMarkEnabled: true }
  });
  if (!exam) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ...exam, serverTime: new Date().toISOString() });
}

// PATCH: update exam deadline / lateDeadline / extraOpen / lateMarkEnabled
export async function PATCH(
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

    const body = await request.json();
    const { startTime, deadline, allowLateSubmission, lateDeadline, extraOpen, lateMarkEnabled } = body;

    const current = await prisma.exam.findUnique({
      where: { id },
      select: { startTime: true, deadline: true, allowLateSubmission: true, lateDeadline: true },
    });
    if (!current) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const nextStart = 'startTime' in body ? (startTime ? new Date(startTime) : null) : current.startTime;
    const nextDeadline = 'deadline' in body ? (deadline ? new Date(deadline) : null) : current.deadline;
    const nextAllowLate = allowLateSubmission !== undefined ? allowLateSubmission : current.allowLateSubmission;
    const nextLateDeadline = 'lateDeadline' in body ? (lateDeadline ? new Date(lateDeadline) : null) : current.lateDeadline;

    if (nextStart && nextDeadline && nextStart.getTime() >= nextDeadline.getTime()) {
      return NextResponse.json({ error: '開始時間必須早於截止時間' }, { status: 400 });
    }
    if (nextAllowLate && nextDeadline && nextLateDeadline && nextDeadline.getTime() >= nextLateDeadline.getTime()) {
      return NextResponse.json({ error: '截止時間必須早於補交截止時間' }, { status: 400 });
    }

    const updated = await prisma.exam.update({
      where: { id },
      data: {
        ...('startTime' in body    ? { startTime:    nextStart }        : {}),
        ...('deadline'  in body    ? { deadline:     nextDeadline }     : {}),
        ...('lateDeadline' in body ? { lateDeadline: nextLateDeadline } : {}),
        ...(allowLateSubmission !== undefined ? { allowLateSubmission } : {}),
        ...(extraOpen             !== undefined ? { extraOpen }          : {}),
        ...(lateMarkEnabled       !== undefined ? { lateMarkEnabled }    : {}),
      },
      select: { id: true, startTime: true, deadline: true, allowLateSubmission: true, lateDeadline: true, extraOpen: true, lateMarkEnabled: true }
    });

    return NextResponse.json({ success: true, exam: updated });
  } catch (error) {
    console.error('Settings error:', error);
    return NextResponse.json({ error: '伺服器發生錯誤' }, { status: 500 });
  }
}
