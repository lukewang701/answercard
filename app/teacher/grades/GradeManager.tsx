'use client';

import { useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { Download, Search, CheckSquare, Square, FileText, Calendar, Users, TrendingUp, Clock, MoreVertical, ChevronDown, ChevronRight } from 'lucide-react';

export function GradeManager({ exams, classes }: { exams: any[], classes: any[] }) {
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedExams, setSelectedExams] = useState<string[]>([]);
  
  // Sorting state
  const [sortField, setSortField] = useState<'name' | 'date' | 'submitted' | 'average'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const classByNameMap = useMemo(() => {
    const map = new Map<string, any>();
    for (let i = 0; i < classes.length; i++) {
      map.set(classes[i].name, classes[i]);
    }
    return map;
  }, [classes]);

  const classByIdMap = useMemo(() => {
    const map = new Map<string, any>();
    for (let i = 0; i < classes.length; i++) {
      map.set(classes[i].id, classes[i]);
    }
    return map;
  }, [classes]);

  const selectedExamsSet = useMemo(() => new Set(selectedExams), [selectedExams]);

  const processedExams = useMemo(() => {
    return exams.map(exam => {
      let targetClassStr = exam.targetClass;
      if (!targetClassStr) {
        const match = exam.name.match(/\b(\d{3})\b/);
        if (match) targetClassStr = match[1];
      }
      const cls = targetClassStr ? classByNameMap.get(targetClassStr) : undefined;
      const totalExpected = cls?._count?.students || exam.submissions.length || 0;
      const submitted = exam.submissions.length;
      
      let sum = 0;
      let latestSubTime = 0;
      for (let i = 0; i < submitted; i++) {
        const sub = exam.submissions[i];
        const penalty = sub.isLate ? (sub.latePenalty ?? 5) : 0;
        const raw = sub.isLate && sub.rawScore != null ? sub.rawScore : sub.totalScore;
        sum += sub.isLate ? Math.max(0, raw - penalty) : sub.totalScore;
        const ts = new Date(sub.submittedAt).getTime();
        if (ts > latestSubTime) latestSubTime = ts;
      }
      
      const average = submitted > 0 ? sum / submitted : null;
      
      return {
        ...exam,
        totalExpected,
        submitted,
        average,
        lastUpdated: submitted > 0 ? latestSubTime : new Date(exam.date).getTime()
      };
    });
  }, [exams, classByNameMap]);

  const filteredExams = useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();
    const cls = selectedClass ? classByIdMap.get(selectedClass) : undefined;
    const result = processedExams.filter(exam => {
      const matchSearch = exam.name.toLowerCase().includes(normalizedSearch);
      if (!matchSearch) return false;
      if (cls) {
        const hasClassSubmission = exam.submissions.some((s: any) => s.class === cls.name);
        const isTargetClass = exam.targetClass === cls.name || exam.name.includes(cls.name);
        return hasClassSubmission || isTargetClass;
      }
      return true;
    });

    result.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortField === 'date') cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
      else if (sortField === 'submitted') cmp = (a.submitted / (a.totalExpected || 1)) - (b.submitted / (b.totalExpected || 1));
      else if (sortField === 'average') cmp = (a.average || 0) - (b.average || 0);
      return sortOrder === 'asc' ? cmp : -cmp;
    });

    return result;
  }, [processedExams, selectedClass, searchTerm, classByIdMap, sortField, sortOrder]);

  const toggleSort = useCallback((field: 'name' | 'date' | 'submitted' | 'average') => {
    setSortField(prevField => {
      if (prevField === field) {
        setSortOrder(prevOrder => prevOrder === 'asc' ? 'desc' : 'asc');
        return prevField;
      }
      setSortOrder('desc');
      return field;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedExams(prev => prev.length === filteredExams.length ? [] : filteredExams.map(e => e.id));
  }, [filteredExams]);

  const toggleExam = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedExams(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }, []);

  const handleDownload = async () => {
    if (selectedExams.length === 0) {
      alert('請先選擇至少一份試卷');
      return;
    }
    const XLSX = await import('xlsx');
    const examsToExport = exams.filter(e => selectedExamsSet.has(e.id));
    const wb = XLSX.utils.book_new();

    examsToExport.forEach(exam => {
      const sortedSubmissions = [...exam.submissions].sort((a, b) => {
        const seatA = parseInt(a.seatNumber) || 0;
        const seatB = parseInt(b.seatNumber) || 0;
        return seatA - seatB;
      });

      const scoreData = sortedSubmissions.map((sub: any, index: number) => {
        const penalty = sub.isLate ? (sub.latePenalty ?? 5) : 0;
        const raw = sub.isLate && sub.rawScore != null ? sub.rawScore : sub.totalScore;
        const finalScore = sub.isLate ? Math.max(0, raw - penalty) : sub.totalScore;
        
        return {
          年級: sub.year, 班級: sub.class, 座號: sub.seatNumber, 姓名: sub.studentName,
          是否遲交: sub.isLate ? '是' : '否', 原始分數: raw.toFixed(1),
          遲交扣分: sub.isLate ? `-${penalty}` : '-', 最後分數: finalScore.toFixed(1),
          ...(exam.totalScore !== 100 ? { '百分比(%)': ((finalScore / exam.totalScore) * 100).toFixed(1) + '%' } : {}),
          名次: index + 1
        };
      });

      const safeName = exam.name.replace(/[\\/*?:"<>|]/g, '').substring(0, 31);
      const ws = XLSX.utils.json_to_sheet(scoreData);
      let finalName = safeName;
      let counter = 1;
      while (wb.SheetNames.includes(finalName)) {
        finalName = `${safeName.substring(0, 28)}_${counter}`;
        counter++;
      }
      XLSX.utils.book_append_sheet(wb, ws, finalName);
    });

    const classStr = selectedClass ? classByIdMap.get(selectedClass)?.name || '自訂班級' : '多班級';
    const isSingleExam = examsToExport.length === 1;
    const examStr = isSingleExam ? examsToExport[0].name : `共${examsToExport.length}份試卷`;
    XLSX.writeFile(wb, `${classStr}_${examStr}_成績匯總.xlsx`);
  };

  const { totalExams, totalSubmitted, totalExpected, overallAverage, latestUpdate } = useMemo(() => {
    let submittedSum = 0;
    let expectedSum = 0;
    let scoreSum = 0;
    let maxUpdated: number | null = null;
    for (let i = 0; i < filteredExams.length; i++) {
      const e = filteredExams[i];
      submittedSum += e.submitted;
      expectedSum += e.totalExpected || e.submitted;
      scoreSum += (e.average || 0) * e.submitted;
      if (maxUpdated === null || e.lastUpdated > maxUpdated) maxUpdated = e.lastUpdated;
    }
    return {
      totalExams: filteredExams.length,
      totalSubmitted: submittedSum,
      totalExpected: expectedSum,
      overallAverage: submittedSum > 0 ? scoreSum / submittedSum : null,
      latestUpdate: maxUpdated,
    };
  }, [filteredExams]);

  return (
    <div className="w-full">
      
      {/* ── Top Bar ── */}
      <div className="grade-toolbar">
        <div className="grade-filter-group">
          {/* Search Input */}
          <div className="grade-search-wrap">
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.45rem', opacity: 0.85, color: 'var(--foreground)', fontWeight: 600 }}>
              搜尋試卷名稱
            </label>
            <div 
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                backgroundColor: 'var(--secondary)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '0.45rem 0.85rem',
                minHeight: '38px',
                boxSizing: 'border-box',
              }}
            >
              <Search size={16} style={{ color: 'var(--muted-foreground)', flexShrink: 0 }} />
              <input 
                type="text" 
                placeholder="輸入關鍵字..." 
                style={{
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: 'var(--foreground)',
                  fontSize: '0.88rem',
                  width: '100%',
                  padding: 0,
                }}
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          
          {/* Class Filter Select */}
          <div className="grade-class-wrap">
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.45rem', opacity: 0.85, color: 'var(--foreground)', fontWeight: 600 }}>
              依班級篩選
            </label>
            <select 
              value={selectedClass}
              onChange={e => setSelectedClass(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.85rem',
                backgroundColor: 'var(--secondary)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                fontSize: '0.88rem',
                color: 'var(--foreground)',
                minHeight: '38px',
                boxSizing: 'border-box',
                cursor: 'pointer',
              }}
            >
              <option value="" style={{ background: 'var(--secondary)', color: 'var(--foreground)' }}>所有班級</option>
              {classes.map(cls => (
                <option key={cls.id} value={cls.id} style={{ background: 'var(--secondary)', color: 'var(--foreground)' }}>{cls.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Download Button */}
        <button 
          onClick={handleDownload}
          disabled={selectedExams.length === 0}
          className="grade-download-btn"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.55rem 1.25rem',
            borderRadius: '9px',
            fontSize: '0.88rem',
            fontWeight: 600,
            cursor: selectedExams.length > 0 ? 'pointer' : 'not-allowed',
            transition: 'all 0.15s ease',
            backgroundColor: selectedExams.length > 0 ? 'var(--primary)' : 'var(--surface-pill)',
            color: selectedExams.length > 0 ? '#ffffff' : 'var(--muted-foreground)',
            border: selectedExams.length > 0 ? 'none' : '1px solid var(--border)',
            boxShadow: selectedExams.length > 0 ? '0 4px 14px rgba(59, 130, 246, 0.35)' : 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <Download size={16} />
          <span>下載所選成績 ({selectedExams.length})</span>
        </button>
      </div>

      {/* Table Header Tab */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.875rem', fontWeight: 500, marginBottom: '0.75rem', paddingLeft: '0.25rem' }}>
        <span style={{ color: 'var(--primary-text)', fontWeight: 700 }}>全部試卷</span>
        <span style={{ opacity: 0.6 }}>共 {filteredExams.length} 份</span>
      </div>

      {/* ── Desktop Table Container (>= 768px) ── */}
      <div
        className="grade-desktop-table"
        style={{
          backgroundColor: 'var(--secondary)',
          borderRadius: '12px',
          border: '1px solid var(--border)',
          overflow: 'hidden',
        }}
      >
        
        {/* Column Headers */}
        <div 
          style={{ 
            display: 'grid', 
            gridTemplateColumns: '40px 2.5fr 1.2fr 1.2fr 1.2fr 40px', 
            gap: '0.75rem', 
            padding: '0.85rem 1.25rem', 
            borderBottom: '1px solid var(--border-subtle)', 
            fontSize: '0.85rem', 
            fontWeight: 600, 
            opacity: 0.85, 
            alignItems: 'center',
            backgroundColor: 'var(--surface-subtle)',
          }}
        >
          <button onClick={handleSelectAll} style={{ padding: '0.2rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--foreground)' }}>
            {selectedExams.length === filteredExams.length && filteredExams.length > 0 ? (
              <CheckSquare size={18} style={{ color: 'var(--primary-text)' }} />
            ) : (
              <Square size={18} />
            )}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }} onClick={() => toggleSort('name')}>
            試卷名稱 <ChevronDown size={14} style={{ transform: sortField==='name'&&sortOrder==='asc' ? 'rotate(180deg)' : 'none' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }} onClick={() => toggleSort('date')}>
            日期 <ChevronDown size={14} style={{ transform: sortField==='date'&&sortOrder==='asc' ? 'rotate(180deg)' : 'none' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }} onClick={() => toggleSort('submitted')}>
            已繳交 <ChevronDown size={14} style={{ transform: sortField==='submitted'&&sortOrder==='asc' ? 'rotate(180deg)' : 'none' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }} onClick={() => toggleSort('average')}>
            平均分數 <ChevronDown size={14} style={{ transform: sortField==='average'&&sortOrder==='asc' ? 'rotate(180deg)' : 'none' }} />
          </div>
          <div style={{ width: '2rem' }}></div>
        </div>

        {/* Rows (Natural height without awkward scrollbar) */}
        <div>
          {filteredExams.map(exam => {
            const isSelected = selectedExamsSet.has(exam.id);
            const pct = exam.totalExpected > 0 ? Math.round((exam.submitted / exam.totalExpected) * 100) : 0;
            const pctColor = pct === 100 ? 'var(--success-text)' : pct === 0 ? 'var(--muted-foreground)' : 'var(--primary-text)';
            return (
              <div 
                key={exam.id} 
                className={`grade-desktop-row${isSelected ? ' selected' : ''}`}
                style={{ 
                  display: 'grid', 
                  gridTemplateColumns: '40px 2.5fr 1.2fr 1.2fr 1.2fr 40px', 
                  gap: '0.75rem', 
                  padding: '0.9rem 1.25rem', 
                  alignItems: 'center', 
                  fontSize: '0.875rem', 
                  borderBottom: '1px solid var(--border-subtle)', 
                  cursor: 'default', 
                }}
              >
                <button onClick={(e) => toggleExam(exam.id, e)} style={{ padding: '0.2rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: isSelected ? 'var(--primary-text)' : 'var(--foreground)' }}>
                  {isSelected ? <CheckSquare size={18} /> : <Square size={18} />}
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontWeight: 600, fontSize: '0.95rem', cursor: 'pointer', color: 'var(--foreground)' }} onClick={() => window.location.href = `/teacher/exams/${exam.id}`}>
                  <FileText size={18} style={{ color: 'var(--primary-text)', flexShrink: 0 }} />
                  <span className="truncate">{exam.name}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', opacity: 0.75, fontSize: '0.85rem' }}>
                  <Calendar size={14} />
                  <span>{new Date(exam.date).toLocaleDateString('zh-TW')}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Users size={14} style={{ opacity: 0.6 }} />
                  <span style={{ color: pctColor, fontWeight: 600 }}>
                    {exam.submitted} / {exam.totalExpected} 
                    <span style={{ opacity: 0.7, fontSize: '0.75rem', marginLeft: '0.25rem', fontWeight: 400 }}>
                      ({pct}%)
                    </span>
                  </span>
                </div>
                <div style={{ fontWeight: 600, color: exam.average !== null ? 'var(--primary-text)' : 'var(--foreground)', opacity: exam.average !== null ? 1 : 0.4 }}>
                  {exam.average !== null ? `${exam.average.toFixed(1)} 分` : '—'}
                </div>
                <button className="grade-more-btn">
                  <MoreVertical size={16} />
                </button>
              </div>
            );
          })}
          {filteredExams.length === 0 && (
            <div style={{ padding: '3rem', textAlign: 'center', opacity: 0.5 }}>沒有符合條件的試卷</div>
          )}
        </div>
      </div>

      {/* ── Mobile Card List (< 768px) ── */}
      <div className="grade-mobile-list">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexWrap: 'wrap',
            backgroundColor: 'var(--secondary)',
            border: '1px solid var(--border)',
            borderRadius: '10px',
            padding: '0.55rem 0.75rem',
          }}
        >
          <button
            type="button"
            onClick={handleSelectAll}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontSize: '0.88rem',
              fontWeight: 600,
              color: 'var(--foreground)',
              minHeight: '36px',
              padding: '0.2rem 0.4rem',
            }}
          >
            {selectedExams.length === filteredExams.length && filteredExams.length > 0 ? (
              <CheckSquare size={18} style={{ color: 'var(--primary-text)' }} />
            ) : (
              <Square size={18} />
            )}
            <span>{selectedExams.length === filteredExams.length && filteredExams.length > 0 ? '取消全選' : '全選試卷'}</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <select
              value={sortField}
              onChange={e => setSortField(e.target.value as 'name' | 'date' | 'submitted' | 'average')}
              style={{
                padding: '0.3rem 0.55rem',
                fontSize: '0.82rem',
                borderRadius: '7px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--background)',
                color: 'var(--foreground)',
                minHeight: '36px',
              }}
            >
              <option value="date">依日期</option>
              <option value="average">依平均分</option>
              <option value="submitted">依繳交率</option>
              <option value="name">依名稱</option>
            </select>
            <button
              type="button"
              onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
              className="btn btn-secondary"
              style={{ padding: '0.3rem 0.55rem', minHeight: '36px', minWidth: '36px', borderRadius: '7px' }}
              title={sortOrder === 'asc' ? '升冪' : '降冪'}
            >
              <ChevronDown size={16} style={{ transform: sortOrder === 'asc' ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
            </button>
          </div>
        </div>

        {filteredExams.map(exam => {
          const isSelected = selectedExamsSet.has(exam.id);
          const pct = exam.totalExpected > 0 ? Math.round((exam.submitted / exam.totalExpected) * 100) : 0;
          const pctColor = pct === 100 ? 'var(--success-text)' : pct === 0 ? 'var(--muted-foreground)' : 'var(--primary-text)';
          return (
            <div
              key={exam.id}
              style={{
                backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.1)' : 'var(--secondary)',
                border: `1px solid ${isSelected ? 'rgba(59, 130, 246, 0.55)' : 'var(--border)'}`,
                borderRadius: '12px',
                padding: '0.8rem 0.9rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={(e) => toggleExam(exam.id, e)}
                  style={{
                    minWidth: '36px',
                    minHeight: '36px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: isSelected ? 'var(--primary-text)' : 'var(--foreground)',
                    flexShrink: 0,
                  }}
                  aria-label={`選擇 ${exam.name}`}
                >
                  {isSelected ? <CheckSquare size={20} /> : <Square size={20} />}
                </button>
                <Link
                  href={`/teacher/exams/${exam.id}`}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    color: 'var(--foreground)',
                    textDecoration: 'none',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: '0.96rem', lineHeight: 1.35, wordBreak: 'break-word' }}>
                    {exam.name}
                  </span>
                  <ChevronRight size={18} style={{ opacity: 0.45, flexShrink: 0 }} />
                </Link>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.4rem', paddingLeft: '0.2rem' }}>
                <div style={{ backgroundColor: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.4rem 0.5rem' }}>
                  <div style={{ fontSize: '0.7rem', opacity: 0.65 }}>日期</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginTop: '0.1rem', whiteSpace: 'nowrap' }}>
                    {new Date(exam.date).toLocaleDateString('zh-TW')}
                  </div>
                </div>
                <div style={{ backgroundColor: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.4rem 0.5rem' }}>
                  <div style={{ fontSize: '0.7rem', opacity: 0.65 }}>已繳交</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, marginTop: '0.1rem', color: pctColor, whiteSpace: 'nowrap' }}>
                    {exam.submitted}/{exam.totalExpected} ({pct}%)
                  </div>
                </div>
                <div style={{ backgroundColor: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.4rem 0.5rem' }}>
                  <div style={{ fontSize: '0.7rem', opacity: 0.65 }}>平均分</div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 700, marginTop: '0.1rem', color: exam.average !== null ? 'var(--primary-text)' : 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>
                    {exam.average !== null ? `${exam.average.toFixed(1)} 分` : '—'}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {filteredExams.length === 0 && (
          <div style={{ padding: '2.5rem 1rem', textAlign: 'center', opacity: 0.55, backgroundColor: 'var(--secondary)', border: '1px solid var(--border)', borderRadius: '12px' }}>
            沒有符合條件的試卷
          </div>
        )}
      </div>

      {/* ── Summary Footer ── */}
      <div className="grade-summary-footer">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
          <FileText size={28} style={{ color: '#3b82f6', flexShrink: 0 }} strokeWidth={1.6} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', opacity: 0.7, marginBottom: '0.15rem' }}>總試卷數</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{totalExams}</div>
          </div>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
          <Users size={28} style={{ color: '#3b82f6', flexShrink: 0 }} strokeWidth={1.6} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', opacity: 0.7, marginBottom: '0.15rem' }}>已繳交總數</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'baseline', gap: '0.35rem', flexWrap: 'wrap' }}>
              <span>{totalSubmitted} / {totalExpected}</span>
              <span style={{ fontSize: '0.82rem', fontWeight: 400, opacity: 0.7 }}>
                ({totalExpected > 0 ? Math.round((totalSubmitted / totalExpected) * 100) : 0}%)
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
          <TrendingUp size={28} style={{ color: '#22c55e', flexShrink: 0 }} strokeWidth={1.6} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', opacity: 0.7, marginBottom: '0.15rem' }}>平均分數 (已繳交)</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: overallAverage !== null ? '#22c55e' : 'var(--muted-foreground)' }}>
              {overallAverage !== null ? `${overallAverage.toFixed(1)} 分` : '—'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
          <Clock size={28} style={{ color: '#f97316', flexShrink: 0 }} strokeWidth={1.6} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', opacity: 0.7, marginBottom: '0.15rem' }}>最近更新</div>
            <div style={{ fontSize: '0.85rem', fontWeight: 500, wordBreak: 'break-word' }}>
              {latestUpdate ? new Date(latestUpdate).toLocaleString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '無'}
            </div>
          </div>
        </div>
      </div>
      
    </div>
  );
}

