'use client';

import { memo, useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Folder, Users, ChevronRight, FileStack, Trash2, X, Play, ClipboardList, Key, FileText } from 'lucide-react';
import { useRouter } from 'next/navigation';

type DeleteTarget = { key: string; exams: any[] };

const DeleteFolderModal = memo(function DeleteFolderModal({
  target,
  onClose,
  onDeleted,
}: {
  target: DeleteTarget;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [deletePassword, setDeletePassword] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleDeleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) return;

    setIsDeleting(true);
    setDeleteError('');

    try {
      const examIds = target.exams.map(ex => ex.id);
      const res = await fetch('/api/exams/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examIds, password: deletePassword })
      });

      const data = await res.json();
      if (data.success) {
        onDeleted();
      } else {
        setDeleteError(data.message || '刪除失敗');
      }
    } catch {
      setDeleteError('伺服器發生錯誤');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '1rem',
      }}
      className="animate-fade-in"
    >
      <div
        className="card"
        style={{
          maxWidth: '460px',
          width: '100%',
          maxHeight: '90dvh',
          overflowY: 'auto',
          padding: '1.5rem',
          borderRadius: '16px',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div className="flex justify-between items-center" style={{ marginBottom: '1rem', gap: '0.5rem' }}>
          <h3 className="text-danger flex items-center gap-2" style={{ margin: 0 }}>
            <Trash2 size={22} />
            刪除資料夾確認
          </h3>
          <button
            onClick={onClose}
            style={{ padding: '0.4rem', minWidth: '36px', minHeight: '36px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--foreground)', opacity: 0.7, borderRadius: '6px' }}
          >
            <X size={20} />
          </button>
        </div>

        <p style={{ marginBottom: '1.25rem', opacity: 0.9, fontSize: '0.9rem' }}>
          您即將刪除資料夾 <strong className="text-primary">{target.key}</strong>，這將會一併刪除其包含的 <strong>{target.exams.length}</strong> 份試卷，以及所有的學生繳交紀錄。
          <br/><br/>
          <span className="text-danger" style={{ fontWeight: 700 }}>⚠️ 此操作無法復原！</span>
        </p>

        <form onSubmit={handleDeleteSubmit}>
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.5rem', opacity: 0.75 }}>請輸入教師登入密碼以確認刪除</label>
            <input
              type="password"
              value={deletePassword}
              onChange={e => setDeletePassword(e.target.value)}
              className="w-full"
              placeholder="輸入密碼..."
              required
              autoFocus
            />
          </div>

          {deleteError && (
            <div
              className="text-danger"
              style={{
                fontSize: '0.85rem',
                marginBottom: '1rem',
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                border: '1px solid rgba(239, 68, 68, 0.35)',
              }}
            >
              {deleteError}
            </div>
          )}

          <div className="flex justify-end gap-3" style={{ marginTop: '1.25rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: '40px' }}
              onClick={onClose}
              disabled={isDeleting}
            >
              取消
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              style={{ minHeight: '40px' }}
              disabled={isDeleting || !deletePassword}
            >
              {isDeleting ? '刪除中...' : '確認刪除'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});

export default function ExamListView({ initialExams }: { initialExams: any[] }) {
  const [groupBy, setGroupBy] = useState<'exam' | 'class'>('exam');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const router = useRouter();
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<DeleteTarget | null>(null);

  // 1. Prepare data mapping & precompute per-exam submission stats
  const processedExams = useMemo(() => {
    return initialExams.map(exam => {
      let bName = exam.baseName;
      let tClass = exam.targetClass;
      
      if (!bName) {
        const parts = exam.name.split(' - ');
        if (parts.length > 1) {
          tClass = parts.pop();
          bName = parts.join(' - ');
        } else {
          bName = exam.name;
          tClass = '預設班級';
        }
      }

      const submissions = exam.submissions || [];
      const submittedCount = submissions.length || exam._count?.submissions || 0;
      let scoreSum = 0;
      for (let i = 0; i < submissions.length; i++) {
        scoreSum += submissions[i].totalScore || 0;
      }
      const avgScore = submittedCount > 0 ? Math.round(scoreSum / submittedCount) : 0;

      return { ...exam, bName, tClass: tClass || '未設定班級', submittedCount, avgScore };
    });
  }, [initialExams]);

  // 2. Grouping
  const groups = useMemo(() => {
    const map = new Map<string, any[]>();
    processedExams.forEach(exam => {
      const key = groupBy === 'exam' ? exam.bName : exam.tClass;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(exam);
    });

    const result = Array.from(map.entries()).map(([key, examsInGroup]) => {
      examsInGroup.sort((a, b) => a.name.localeCompare(b.name, 'zh-TW', { numeric: true }));
      const submissionsCount = examsInGroup.reduce((sum, e) => sum + (e._count?.submissions || 0), 0);
      return {
        key,
        exams: examsInGroup,
        submissionsCount
      };
    });
    
    result.sort((a, b) => a.key.localeCompare(b.key, 'zh-TW', { numeric: true }));
    return result;
  }, [processedExams, groupBy]);

  const handleGroupChange = (e: any) => {
    setGroupBy(e.target.value);
    setActiveFolder(null);
  };

  const handleOpenFolder = (groupKey: string) => {
    setActiveFolder(groupKey);
    window.history.pushState({ folder: groupKey }, '', `?folder=${encodeURIComponent(groupKey)}`);
  };

  // Sync activeFolder with browser back/forward
  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      setActiveFolder(params.get('folder'));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const activeGroup = useMemo(
    () => (activeFolder ? groups.find(g => g.key === activeFolder) : undefined),
    [groups, activeFolder]
  );

  const handleCloseDeleteModal = useCallback(() => {
    setDeleteFolderTarget(null);
  }, []);

  const handleDeletedFolder = useCallback(() => {
    setDeleteFolderTarget(null);
    router.refresh();
  }, [router]);

  return (
    <div>
      {/* Header & Controls */}
      <div className="folder-toolbar">
        <h2 className="folder-toolbar-title" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--foreground)' }}>
          <FileStack className="text-primary" style={{ flexShrink: 0 }} />
          {activeFolder ? (
            <>
              <button
                style={{ fontSize: 'inherit', fontWeight: 'inherit', color: 'inherit', padding: 0 }}
                onClick={() => { setActiveFolder(null); window.history.pushState({}, '', window.location.pathname); }}
              >
                所有資料夾
              </button>
              <ChevronRight size={18} style={{ opacity: 0.5, flexShrink: 0 }} />
              <span style={{ wordBreak: 'break-word' }}>{activeFolder}</span>
            </>
          ) : (
            <span style={{ color: 'var(--foreground)', whiteSpace: 'nowrap' }}>所有資料夾</span>
          )}
        </h2>

        {!activeFolder && (
          <div className="folder-toolbar-controls">
            <select
              value={groupBy}
              onChange={handleGroupChange}
              className="folder-toolbar-select"
            >
              <option value="exam">依「考卷名稱」分群</option>
              <option value="class">依「班級」分群</option>
            </select>
          </div>
        )}
      </div>

      {/* View: Folders Grid */}
      {!activeFolder && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-fade-in">
          {groups.map(group => {
            const hasSubmissions = group.submissionsCount > 0;
            return (
              <div 
                key={group.key} 
                className="card cursor-pointer transition-all duration-200 group flex flex-col justify-between hover:border-primary/50 hover:shadow-lg"
                style={{
                  backgroundColor: 'var(--secondary)',
                  border: '1px solid var(--border)',
                  borderRadius: '14px',
                  padding: '1.25rem',
                  gap: '1rem',
                  position: 'relative',
                  overflow: 'hidden',
                }}
                onClick={() => handleOpenFolder(group.key)}
              >
                {/* Top Row: Folder Icon + Title + Exam Count Badge */}
                <div>
                  <div 
                    className="flex items-start justify-between gap-3 mb-3"
                    style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0" style={{ display: 'flex', alignItems: 'flex-start' }}>
                      <div 
                        style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '11px',
                          background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.2) 0%, rgba(37, 99, 235, 0.1) 100%)',
                          border: '1px solid rgba(59, 130, 246, 0.25)',
                          color: 'var(--primary-text)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                        className="group-hover:scale-105 transition-transform"
                      >
                        {groupBy === 'exam' ? <Folder size={24} /> : <Users size={24} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="m-0 font-bold" style={{ fontSize: '1.25rem', letterSpacing: '-0.01em', lineHeight: 1.35, wordBreak: 'break-word', color: 'var(--foreground)' }}>
                          {group.key}
                        </h3>
                        <p className="text-xs opacity-60 m-0 mt-0.5">
                          {groupBy === 'exam' ? `分群管理 • ${group.exams.length} 個班級` : `考卷分組 • ${group.exams.length} 份試卷`}
                        </p>
                      </div>
                    </div>
                    
                    <span 
                      style={{
                        backgroundColor: 'var(--badge-bg)',
                        color: 'var(--badge-text)',
                        border: '1px solid var(--border)',
                        borderRadius: '9999px',
                        padding: '0.2rem 0.65rem',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                        display: 'inline-flex',
                        alignItems: 'center',
                        alignSelf: 'flex-start',
                        lineHeight: 1.4,
                        height: 'fit-content',
                      }}
                    >
                      {group.exams.length} 份試卷
                    </span>
                  </div>

                  {/* Submission Stat Box */}
                  <div 
                    style={{
                      backgroundColor: 'var(--surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '10px',
                      padding: '0.75rem 1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div className="text-xs opacity-60">總收卷數</div>
                      <div className="text-sm font-medium mt-0.5" style={{ color: hasSubmissions ? 'var(--success-text)' : 'var(--muted-foreground)' }}>
                        {hasSubmissions ? `${group.submissionsCount} 份已繳交` : '尚未有學生繳卷'}
                      </div>
                    </div>
                    <div 
                      style={{
                        fontSize: '1.5rem',
                        fontWeight: 800,
                        color: hasSubmissions ? 'var(--success-text)' : 'var(--muted-foreground)',
                        letterSpacing: '-0.02em',
                      }}
                    >
                      {group.submissionsCount}
                    </div>
                  </div>
                </div>

                {/* Bottom Row: Enter Folder Button + Safe Delete */}
                <div 
                  className="pt-3 border-t flex items-center justify-between"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span 
                    style={{
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      color: 'var(--primary-text)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                    className="group-hover:translate-x-1 transition-transform"
                  >
                    <span>進入資料夾</span>
                    <ChevronRight size={16} />
                  </span>

                  <button 
                    style={{
                      padding: '0.45rem',
                      minWidth: '36px',
                      minHeight: '36px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '7px',
                      color: 'var(--danger-text)',
                      opacity: 0.8,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      border: 'none',
                      backgroundColor: 'transparent',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteFolderTarget(group);
                    }}
                    title="刪除此資料夾（含底下試卷）"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
          {groups.length === 0 && (
            <div className="col-span-full text-center py-12 opacity-50">
              目前還沒有建立任何試卷
            </div>
          )}
        </div>
      )}

      {/* View: Child Exams in Folder */}
      {activeFolder && activeGroup && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-fade-in">
          {activeGroup.exams.map((exam) => {
            const { submittedCount, avgScore } = exam;

            return (
            <div key={exam.id} className="card flex flex-col" style={{ padding: '1.25rem', gap: '0', background: 'var(--secondary)' }}>

              {/* ── Row 1: Full-width Exam Title ── */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border)' }}>
                <div style={{ width: '2.5rem', height: '2.5rem', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(59,130,246,0.12)', color: 'var(--primary)' }}>
                  <ClipboardList size={20} />
                </div>
                <h3 className="text-foreground m-0" style={{ fontSize: '1.1rem', fontWeight: 700, lineHeight: 1.35, wordBreak: 'break-word', flex: 1, minWidth: 0 }}>
                  {exam.name}
                </h3>
              </div>

              {/* ── Row 2: Share Code | Date | Questions ── */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem 1rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                  <div style={{ width: '2rem', height: '2rem', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(59,130,246,0.12)', color: 'var(--primary)' }}>
                    <Key size={15} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '0.72rem', opacity: 0.6, lineHeight: 1.1 }}>代碼</span>
                    <span style={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: '0.06em', lineHeight: 1.3 }}>{exam.shareCode}</span>
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.72rem', opacity: 0.6, marginBottom: '0.1rem' }}>日期</div>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.3 }}>{new Date(exam.date).toLocaleDateString('zh-TW')}</div>
                </div>

                <div>
                  <div style={{ fontSize: '0.72rem', opacity: 0.6, marginBottom: '0.1rem' }}>題目數</div>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.3 }}>共 {exam.totalQuestions} 題</div>
                </div>
              </div>

              {/* ── Row 3: Stats ── */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderRadius: '12px', marginTop: 'auto', marginBottom: '1.25rem', border: '1px solid var(--border)', background: 'var(--surface-subtle)', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.9rem', borderRight: '1px solid var(--border)' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', opacity: 0.6, marginBottom: '0.15rem' }}>已繳交</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem' }}>
                      <span style={{ fontWeight: 800, fontSize: '1.65rem', lineHeight: 1, color: 'var(--success)' }}>{submittedCount}</span>
                      <span style={{ fontSize: '0.85rem', opacity: 0.6 }}>份</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.9rem' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', opacity: 0.6, marginBottom: '0.15rem' }}>平均分數</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem' }}>
                      <span style={{ fontWeight: 800, fontSize: '1.65rem', lineHeight: 1, color: 'var(--accent)' }}>{avgScore > 0 ? avgScore : '--'}</span>
                      <span style={{ fontSize: '0.85rem', opacity: 0.6 }}>分</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Action Buttons ── */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                <Link href={`/teacher/exams/${exam.id}`} className="btn btn-primary" style={{ padding: '0.65rem 0.5rem', fontSize: '0.92rem', gap: '0.4rem', minHeight: '42px', whiteSpace: 'nowrap' }}>
                  <Play size={16} fill="currentColor" />
                  進入試卷
                </Link>
                <Link href={`/teacher/exams/${exam.id}/export`} className="btn" style={{ padding: '0.65rem 0.5rem', fontSize: '0.92rem', gap: '0.4rem', minHeight: '42px', whiteSpace: 'nowrap', background: 'var(--surface-subtle)', color: 'var(--foreground)', border: '1px solid var(--border)' }}>
                  <FileText size={16} />
                  匯出報表
                </Link>
              </div>

            </div>
            );
          })}
        </div>
      )}

      {/* Delete Folder Modal */}
      {deleteFolderTarget && (
        <DeleteFolderModal
          target={deleteFolderTarget}
          onClose={handleCloseDeleteModal}
          onDeleted={handleDeletedFolder}
        />
      )}
    </div>
  );
}
