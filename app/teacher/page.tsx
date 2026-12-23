import Link from 'next/link';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { PlusCircle } from 'lucide-react';
import ExamListView from './ExamListView';

export const dynamic = 'force-dynamic';

export default async function TeacherDashboard() {
  const exams = await prisma.exam.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      submissions: {
        select: { totalScore: true }
      },
      _count: {
        select: { submissions: true }
      }
    }
  });

  const classCount = await prisma.class.count();
  if (classCount === 0) {
    redirect('/teacher/classes?welcome=1');
  }

  return (
    <div className="container py-8">
      <div className="teacher-page-header">
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0, letterSpacing: '-0.02em', color: 'var(--foreground)' }}>試卷管理</h2>
          <p style={{ fontSize: '0.8rem', opacity: 0.65, margin: '0.25rem 0 0 0' }}>建立試卷、派發答題連結與管理收卷進度</p>
        </div>
        <Link 
          href="/teacher/exams/new" 
          className="btn btn-primary flex items-center gap-2 shadow-lg"
          style={{
            background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
            boxShadow: '0 4px 14px rgba(59, 130, 246, 0.35)',
            borderRadius: '9px',
            padding: '0.55rem 1.15rem',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            flexShrink: 0,
            minHeight: '40px',
          }}
        >
          <PlusCircle size={18} />
          <span>建立新試卷</span>
        </Link>
      </div>

      {exams.length === 0 ? (
        <div className="card text-center py-12">
          <p style={{ marginBottom: '1rem' }}>目前還沒有建立任何試卷</p>
          <Link href="/teacher/exams/new" className="btn btn-primary">
            立即建立第一份試卷
          </Link>
        </div>
      ) : (
        <ExamListView initialExams={exams} />
      )}
    </div>
  );
}
