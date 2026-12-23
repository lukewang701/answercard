'use client';

import { memo, useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Users, FileText, ChevronRight, BarChart2, Play, X, ChevronLeft } from 'lucide-react';

const TABLE_OPTIONS = ['A', 'B', 'C', 'D', 'E'] as const;
const PRESENTATION_OPTIONS = ['A', 'B', 'C', 'D', 'E', '未作答'] as const;
const SCORE_PRESETS: Array<{ label: string; range: [number, number] }> = [
  { label: '全體學生 (100%)', range: [0, 100] },
  { label: '成績前 25%', range: [0, 25] },
  { label: '成績前 50%', range: [0, 50] },
  { label: '成績後 50%', range: [50, 100] },
  { label: '成績後 25%', range: [75, 100] },
];
const TOP_QUESTION_OPTIONS: Array<{ label: string; value: number | 'all' }> = [
  { label: '全部題目', value: 'all' },
  { label: '前 5 題', value: 5 },
  { label: '前 10 題', value: 10 },
  { label: '前 15 題', value: 15 },
  { label: '前 20 題', value: 20 },
];

type ItemAnalysisStat = {
  number: number;
  correctAnswers: string[];
  totalAnswers: number;
  wrongCount: number;
  optionsCount: Record<string, number>;
  rank: number;
  errorRate: number;
};

const ItemAnalysisTable = memo(function ItemAnalysisTable({
  itemAnalysis,
  onSelectSlide,
}: {
  itemAnalysis: ItemAnalysisStat[];
  onSelectSlide: (idx: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
        <thead>
          <tr className="analytics-row-head" style={{ borderBottom: '2px solid var(--border)' }}>
            <th className="analytics-sticky-col-1" style={{ padding: '0.5rem 0.5rem', textAlign: 'left', opacity: 0.75, fontWeight: 600, whiteSpace: 'nowrap' }}>排名</th>
            <th className="analytics-sticky-col-2" style={{ padding: '0.5rem 0.65rem', textAlign: 'left', opacity: 0.75, fontWeight: 600, whiteSpace: 'nowrap' }}>題號</th>
            <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center', opacity: 0.75, fontWeight: 600, whiteSpace: 'nowrap', minWidth: '120px' }}>錯誤率</th>
            {TABLE_OPTIONS.map(opt => (
              <th key={opt} style={{ padding: '0.5rem 0.75rem', textAlign: 'center', opacity: 0.75, fontWeight: 600, minWidth: '64px' }}>{opt}</th>
            ))}
            <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center', opacity: 0.75, fontWeight: 600, whiteSpace: 'nowrap' }}>未作答</th>
          </tr>
        </thead>
        <tbody>
          {itemAnalysis.map((stat, idx) => {
            const isAlt = idx % 2 !== 0;
            const rowBg = isAlt ? 'var(--surface-subtle)' : 'transparent';
            const isTop3 = stat.rank <= 3;
            return (
              <tr
                key={stat.number}
                className={isAlt ? 'analytics-row-alt' : undefined}
                onClick={() => onSelectSlide(idx)}
                title="點擊進入簡報檢討此題"
                style={{ backgroundColor: rowBg, borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer' }}
              >
                {/* Rank */}
                <td className="analytics-sticky-col-1" style={{ padding: '0.6rem 0.5rem' }}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    width: '1.75rem', height: '1.75rem', borderRadius: '50%', fontSize: '0.75rem', fontWeight: 700,
                    background: isTop3 ? 'var(--danger)' : 'var(--surface-pill)',
                    color: isTop3 ? 'white' : 'var(--foreground)'
                  }}>#{stat.rank}</span>
                </td>
                {/* Q Number */}
                <td className="analytics-sticky-col-2" style={{ padding: '0.6rem 0.65rem', fontWeight: 600, whiteSpace: 'nowrap' }}>第 {stat.number} 題</td>
                {/* Error Rate Bar */}
                <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center' }}>
                    <div style={{ flex: 1, height: '8px', borderRadius: '4px', background: 'var(--surface-pill)', overflow: 'hidden', minWidth: '60px' }}>
                      <div style={{ height: '100%', borderRadius: '4px', width: `${stat.errorRate}%`, background: isTop3 ? 'var(--danger)' : 'var(--warning)', transition: 'width 0.4s' }} />
                    </div>
                    <span style={{ fontWeight: 700, color: isTop3 ? 'var(--danger)' : 'var(--warning)', minWidth: '3rem', textAlign: 'center' }}>
                      {Math.round(stat.errorRate)}%
                    </span>
                  </div>
                </td>
                {/* Per-option cells */}
                {TABLE_OPTIONS.map(opt => {
                  const count = stat.optionsCount[opt] || 0;
                  const pct = stat.totalAnswers ? Math.round((count / stat.totalAnswers) * 100) : 0;
                  const isCorrect = stat.correctAnswers.includes(opt);
                  return (
                    <td key={opt} style={{ padding: '0.6rem 0.5rem', textAlign: 'center' }}>
                      <div style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px',
                        padding: '0.3rem 0.4rem', borderRadius: '6px',
                        background: isCorrect ? 'rgba(34,197,94,0.12)' : pct > 30 ? 'rgba(239,68,68,0.08)' : 'transparent',
                        border: isCorrect ? '1px solid rgba(34,197,94,0.4)' : '1px solid transparent',
                      }}>
                        <span style={{ fontWeight: 700, fontSize: '0.8rem', color: isCorrect ? 'var(--success)' : pct > 30 ? 'var(--danger)' : 'var(--foreground)' }}>
                          {pct}%
                        </span>
                        <div style={{ width: '36px', height: '5px', borderRadius: '3px', background: 'var(--surface-pill)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${pct}%`, borderRadius: '3px', background: isCorrect ? 'var(--success)' : pct > 30 ? 'var(--danger)' : 'var(--border)' }} />
                        </div>
                      </div>
                    </td>
                  );
                })}
                {/* 未作答 */}
                <td style={{ padding: '0.6rem 0.5rem', textAlign: 'center' }}>
                  {stat.optionsCount['未作答'] > 0 ? (
                    <span style={{ fontSize: '0.78rem', opacity: 0.6 }}>
                      {Math.round((stat.optionsCount['未作答'] / stat.totalAnswers) * 100)}%
                    </span>
                  ) : <span style={{ opacity: 0.2 }}>—</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

const PresentationOverlay = memo(function PresentationOverlay({
  initialSlideIdx,
  itemAnalysis,
  activeFolder,
  cohortText,
  filteredCount,
  onClose,
}: {
  initialSlideIdx: number;
  itemAnalysis: ItemAnalysisStat[];
  activeFolder: string | null;
  cohortText: string;
  filteredCount: number;
  onClose: () => void;
}) {
  const [currentSlideIdx, setCurrentSlideIdx] = useState(initialSlideIdx);
  const touchStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        setCurrentSlideIdx(prev => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        setCurrentSlideIdx(prev => Math.min(itemAnalysis.length - 1, prev + 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [itemAnalysis.length, onClose]);

  const currentQ = itemAnalysis[currentSlideIdx];
  if (!currentQ) return null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const ignored = Boolean(target?.closest('.presentation-jump-row'));
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, ignored };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.ignored) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) {
        setCurrentSlideIdx(i => Math.min(itemAnalysis.length - 1, i + 1));
      } else {
        setCurrentSlideIdx(i => Math.max(0, i - 1));
      }
    }
  };

  return (
    <div className="presentation-overlay">
      {/* Top Bar */}
      <div className="presentation-topbar">
        <div className="presentation-topbar-row1">
          <div className="presentation-topbar-left">
            <span style={{
              padding: '0.25rem 0.65rem',
              borderRadius: '6px',
              backgroundColor: 'var(--primary)',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              whiteSpace: 'nowrap',
            }}>
              <Play size={12} fill="currentColor" /> 簡報檢討<span className="presentation-desktop-only">模式</span>
            </span>
            <span className="presentation-desktop-only" style={{ color: '#ffffff', fontWeight: 700, fontSize: '1.15rem' }}>
              {activeFolder}
            </span>
            <span className="presentation-desktop-only" style={{ color: '#cbd5e1', opacity: 0.8, fontSize: '0.85rem' }}>
              (分析群體：{cohortText}，共 {filteredCount} 人)
            </span>
          </div>

          <div className="presentation-topbar-right">
            <span style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f8fafc', whiteSpace: 'nowrap' }}>
              <span className="presentation-desktop-only">進度：第 </span>
              <strong style={{ color: '#60a5fa' }}>{currentSlideIdx + 1}</strong> / {itemAnalysis.length}
              <span className="presentation-desktop-only"> 題</span>
            </span>
            <button
              onClick={onClose}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.4rem 0.75rem',
                minHeight: '36px',
                borderRadius: '8px',
                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                color: '#f87171',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <X size={16} /> 退出<span className="presentation-desktop-only">簡報 (Esc)</span>
            </button>
          </div>
        </div>

        <div className="presentation-mobile-meta">
          <div style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.98rem', wordBreak: 'break-word' }}>
            {activeFolder}
          </div>
          <div style={{ color: '#cbd5e1', opacity: 0.75, fontSize: '0.78rem' }}>
            分析群體：{cohortText}（共 {filteredCount} 人）
          </div>
        </div>
      </div>

      {/* Upper Half: Question Details & Distribution Bars */}
      <div
        className="presentation-body"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Question Header Card */}
        <div className="presentation-q-header">
          <div className="presentation-q-title-group">
            <div className="presentation-q-number">
              第 {currentQ.number} 題
            </div>
            <div className="presentation-q-answer">
              正確答案：{currentQ.correctAnswers.join(', ') || '無'}
            </div>
          </div>

          <div className="presentation-q-stats">
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '2px', whiteSpace: 'nowrap' }}>全班錯誤率</div>
              <div style={{
                fontSize: 'clamp(1.45rem, 4vw, 2rem)',
                fontWeight: 800,
                color: currentQ.errorRate >= 50 ? '#f87171' : currentQ.errorRate >= 25 ? '#fbbf24' : '#34d399',
              }}>
                {Math.round(currentQ.errorRate)}%
              </div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '2px', whiteSpace: 'nowrap' }}>錯誤率排名</div>
              <div style={{
                fontSize: 'clamp(1.3rem, 3.5vw, 1.6rem)',
                fontWeight: 700,
                color: currentQ.rank <= 3 ? '#f87171' : '#ffffff',
              }}>
                #{currentQ.rank}
              </div>
            </div>
            <div className="presentation-q-counts">
              <div style={{ fontSize: '0.82rem', color: '#cbd5e1', whiteSpace: 'nowrap' }}>總作答：<strong style={{ color: '#ffffff' }}>{currentQ.totalAnswers}</strong> 人</div>
              <div style={{ fontSize: '0.82rem', color: '#f87171', whiteSpace: 'nowrap' }}>答錯：<strong>{currentQ.wrongCount}</strong> 人</div>
              <div style={{ fontSize: '0.82rem', color: '#34d399', whiteSpace: 'nowrap' }}>答對：<strong>{currentQ.totalAnswers - currentQ.wrongCount}</strong> 人</div>
            </div>
          </div>
        </div>

        {/* Big Option Distribution Bars */}
        <div className="presentation-options-card">
          <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#cbd5e1', marginBottom: '0.15rem' }}>
            各選項作答分佈：
          </div>

          {PRESENTATION_OPTIONS.map(opt => {
            const count = currentQ.optionsCount[opt] || 0;
            const pct = currentQ.totalAnswers ? Math.round((count / currentQ.totalAnswers) * 100) : 0;
            const isCorrect = currentQ.correctAnswers.includes(opt);
            const isTrap = !isCorrect && pct >= 30;

            return (
              <div key={opt} className="presentation-option-row">
                {/* Option Label Badge */}
                <div
                  className="presentation-option-badge"
                  style={{
                    backgroundColor: isCorrect ? 'var(--success)' : isTrap ? 'var(--danger)' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  {opt === '未作答' ? '—' : opt}
                </div>

                {/* Bar Container */}
                <div className="presentation-option-bar">
                  {/* Progress Fill */}
                  <div style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: `${pct}%`,
                    borderRadius: '7px',
                    backgroundColor: isCorrect
                      ? 'rgba(16, 185, 129, 0.45)'
                      : isTrap
                      ? 'rgba(239, 68, 68, 0.4)'
                      : 'rgba(255,255,255,0.1)',
                    transition: 'width 0.4s ease-out',
                  }} />

                  {/* Text Overlay inside Bar */}
                  <div className="presentation-option-bar-content">
                    <span
                      className="presentation-option-left"
                      style={{ color: isCorrect ? '#34d399' : isTrap ? '#f87171' : '#ffffff' }}
                    >
                      <span style={{ whiteSpace: 'nowrap' }}>{opt === '未作答' ? '未作答' : `選項 ${opt}`}</span>
                      {isCorrect && (
                        <span
                          className="presentation-option-tag"
                          style={{ fontSize: '0.8rem', padding: '0.1rem 0.45rem', borderRadius: '4px', backgroundColor: 'var(--success)', color: '#ffffff' }}
                        >
                          ★ 正確答案
                        </span>
                      )}
                      {isTrap && (
                        <span
                          className="presentation-option-tag"
                          style={{ fontSize: '0.8rem', padding: '0.1rem 0.45rem', borderRadius: '4px', backgroundColor: 'var(--danger)', color: '#ffffff' }}
                        >
                          ⚠️ 誘答陷阱
                        </span>
                      )}
                    </span>

                    <span className="presentation-option-right">
                      {pct}% <span style={{ fontSize: '0.8em', opacity: 0.75, fontWeight: 500 }}>({count}人)</span>
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Lower Half: Controls & Jump Selector */}
      <div className="presentation-footer">
        {/* Prev / Next Buttons */}
        <div className="presentation-nav-row">
          <button
            onClick={() => setCurrentSlideIdx(i => Math.max(0, i - 1))}
            disabled={currentSlideIdx === 0}
            className="presentation-nav-btn"
            style={{
              backgroundColor: currentSlideIdx === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.12)',
              color: currentSlideIdx === 0 ? 'rgba(255,255,255,0.3)' : '#ffffff',
              border: '1px solid rgba(255,255,255,0.15)',
              cursor: currentSlideIdx === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            <ChevronLeft size={20} /> 上一題
          </button>

          <div style={{ textAlign: 'center', minWidth: 0 }}>
            <div style={{ fontSize: '1rem', fontWeight: 700, color: '#ffffff', whiteSpace: 'nowrap' }}>
              <span className="presentation-desktop-only">第 </span>
              {currentSlideIdx + 1}
              <span className="presentation-desktop-only"> 題</span> / <span className="presentation-desktop-only">共 </span>{itemAnalysis.length}<span className="presentation-desktop-only"> 題</span>
            </div>
            <div className="presentation-keyboard-hint" style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '2px' }}>
              可使用鍵盤 ← / → 或無線簡報筆切換
            </div>
          </div>

          <button
            onClick={() => setCurrentSlideIdx(i => Math.min(itemAnalysis.length - 1, i + 1))}
            disabled={currentSlideIdx === itemAnalysis.length - 1}
            className="presentation-nav-btn"
            style={{
              backgroundColor: currentSlideIdx === itemAnalysis.length - 1 ? 'rgba(255,255,255,0.05)' : 'var(--primary)',
              color: currentSlideIdx === itemAnalysis.length - 1 ? 'rgba(255,255,255,0.3)' : '#ffffff',
              border: '1px solid transparent',
              cursor: currentSlideIdx === itemAnalysis.length - 1 ? 'not-allowed' : 'pointer',
            }}
          >
            下一題 <ChevronRight size={20} />
          </button>
        </div>

        {/* Quick Jump Chips */}
        <div className="presentation-jump-row">
          <span style={{ fontSize: '0.8rem', color: '#94a3b8', flexShrink: 0, marginRight: '0.25rem', whiteSpace: 'nowrap' }}>
            快速跳題：
          </span>
          {itemAnalysis.map((q, idx) => {
            const isCurrent = idx === currentSlideIdx;
            return (
              <button
                key={q.number}
                onClick={() => setCurrentSlideIdx(idx)}
                className="presentation-jump-chip"
                style={{
                  fontWeight: isCurrent ? 700 : 500,
                  backgroundColor: isCurrent ? 'var(--primary)' : 'rgba(255,255,255,0.06)',
                  border: isCurrent ? '1px solid var(--primary)' : '1px solid rgba(255,255,255,0.14)',
                }}
              >
                第{q.number}題 ({Math.round(q.errorRate)}%)
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});

export default function AnalyticsView({ initialExams }: { initialExams: any[] }) {
  const [groupBy, setGroupBy] = useState<'exam' | 'class'>('exam');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  
  // Selected classes/exams inside a folder for aggregation
  const [selectedItems, setSelectedItems] = useState<string[]>([]);

  // Student performance percent range [minPercent, maxPercent] e.g. [0, 100]
  const [scoreRange, setScoreRange] = useState<[number, number]>([0, 100]);

  // Top questions count filter: 'all' | 5 | 10 | 15 | 20
  const [topQuestionCount, setTopQuestionCount] = useState<number | 'all'>('all');

  // Question sorting: 'errorRate' | 'questionNumber'
  const [sortBy, setSortBy] = useState<'errorRate' | 'questionNumber'>('errorRate');

  // Presentation mode (slide index owned by PresentationOverlay to prevent parent re-renders)
  const [presentationStartIdx, setPresentationStartIdx] = useState<number | null>(null);

  // 1. Prepare data mapping
  // Since earlier exams might not have baseName/targetClass, we fallback to parsing the name
  const processedExams = useMemo(() => {
    return initialExams.map(exam => {
      let bName = exam.baseName;
      let tClass = exam.targetClass;
      
      if (!bName) {
        // Try to parse "ExamName - ClassName"
        const parts = exam.name.split(' - ');
        if (parts.length > 1) {
          tClass = parts.pop();
          bName = parts.join(' - ');
        } else {
          bName = exam.name;
          tClass = '預設班級';
        }
      }
      return { ...exam, bName, tClass: tClass || '未設定班級' };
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

    // Calculate stats per group
    const result = Array.from(map.entries()).map(([key, examsInGroup]) => {
      examsInGroup.sort((a, b) => a.name.localeCompare(b.name, 'zh-TW', { numeric: true }));
      let allSubmissions: any[] = [];
      examsInGroup.forEach(e => allSubmissions.push(...e.submissions));
      
      const scores = allSubmissions.map(s => s.totalScore);
      const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
      const max = scores.length ? Math.max(...scores) : 0;
      const min = scores.length ? Math.min(...scores) : 0;

      return {
        key,
        exams: examsInGroup,
        submissionsCount: scores.length,
        avg,
        max,
        min
      };
    });
    
    result.sort((a, b) => a.key.localeCompare(b.key, 'zh-TW', { numeric: true }));
    return result;
  }, [processedExams, groupBy]);

  // Reset active folder when grouping changes
  const handleGroupChange = (e: any) => {
    setGroupBy(e.target.value);
    setActiveFolder(null);
  };

  const handleOpenFolder = (groupKey: string, exams: any[]) => {
    setActiveFolder(groupKey);
    // Auto-select all sub-items
    setSelectedItems(exams.map(e => e.id));
    // Reset filters to defaults
    setScoreRange([0, 100]);
    setTopQuestionCount('all');
    setSortBy('errorRate');
    setPresentationStartIdx(null);
  };

  const toggleSelection = (examId: string) => {
    setSelectedItems(prev => 
      prev.includes(examId) 
        ? prev.filter(id => id !== examId)
        : [...prev, examId]
    );
  };

  const selectedItemsSet = useMemo(() => new Set(selectedItems), [selectedItems]);

  const currentGroup = useMemo(() => {
    if (!activeFolder) return null;
    return groups.find(g => g.key === activeFolder) || null;
  }, [activeFolder, groups]);

  const selectedExams = useMemo(() => {
    if (!currentGroup) return [];
    return currentGroup.exams.filter(e => selectedItemsSet.has(e.id));
  }, [currentGroup, selectedItemsSet]);

  const handleSelectAllClasses = () => {
    if (!currentGroup) return;
    setSelectedItems(currentGroup.exams.map(e => e.id));
  };

  const handleClearAllClasses = () => {
    setSelectedItems([]);
  };

  // All submissions in selected exams, sorted by totalScore descending
  const allSelectedSubmissions = useMemo(() => {
    const list: any[] = [];
    selectedExams.forEach(e => {
      if (Array.isArray(e.submissions)) {
        list.push(...e.submissions);
      }
    });
    return list.sort((a, b) => b.totalScore - a.totalScore);
  }, [selectedExams]);

  // Filtered submissions based on scoreRange [minP, maxP]
  const { filteredSubmissions, totalStudentCount, filteredCount, scoreMin, scoreMax } = useMemo(() => {
    const total = allSelectedSubmissions.length;
    if (total === 0) {
      return { filteredSubmissions: [], totalStudentCount: 0, filteredCount: 0, scoreMin: 0, scoreMax: 0 };
    }
    const [minP, maxP] = scoreRange;
    const startIdx = Math.floor((minP / 100) * total);
    const endIdx = maxP === 100 ? total : Math.ceil((maxP / 100) * total);
    
    const sliced = allSelectedSubmissions.slice(startIdx, Math.max(startIdx + 1, endIdx));
    const scores = sliced.map(s => s.totalScore);
    const sMin = scores.length ? Math.min(...scores) : 0;
    const sMax = scores.length ? Math.max(...scores) : 0;

    return {
      filteredSubmissions: sliced,
      totalStudentCount: total,
      filteredCount: sliced.length,
      scoreMin: sMin,
      scoreMax: sMax,
    };
  }, [allSelectedSubmissions, scoreRange]);

  // 3. Compute Item Analysis for active folder and selected items
  const itemAnalysis = useMemo(() => {
    if (!activeFolder || selectedExams.length === 0) return [];

    const baseExam = selectedExams[0];
    if (!baseExam || !Array.isArray(baseExam.questions)) return [];

    // Map question number -> stats
    const statsMap = new Map<number, {
      number: number,
      correctAnswers: string[],
      totalAnswers: number,
      wrongCount: number,
      optionsCount: Record<string, number>,
      rank: number,
      errorRate: number,
    }>();

    baseExam.questions.forEach((q: any) => {
      statsMap.set(q.number, {
        number: q.number,
        correctAnswers: JSON.parse(q.correctAnswers || '[]'),
        totalAnswers: 0,
        wrongCount: 0,
        optionsCount: { 'A': 0, 'B': 0, 'C': 0, 'D': 0, 'E': 0, '未作答': 0 },
        rank: 0,
        errorRate: 0,
      });
    });

    // Aggregate filtered submissions
    filteredSubmissions.forEach((sub: any) => {
      sub.answers.forEach((ans: any) => {
        const stat = statsMap.get(ans.number);
        if (stat) {
          stat.totalAnswers++;
          if (!ans.isCorrect) stat.wrongCount++;

          const sel = ans.selectedAnswers || '';
          if (sel === '') {
            stat.optionsCount['未作答'] = (stat.optionsCount['未作答'] || 0) + 1;
          } else {
            const opts = sel.split('');
            opts.forEach((o: string) => {
              if (stat.optionsCount[o] !== undefined) {
                stat.optionsCount[o]++;
              } else {
                stat.optionsCount[o] = 1;
              }
            });
          }
        }
      });
    });

    // Calculate error rates
    const calculated = Array.from(statsMap.values()).map(stat => {
      const errorRate = stat.totalAnswers > 0 ? (stat.wrongCount / stat.totalAnswers) * 100 : 0;
      return { ...stat, errorRate };
    });

    // 1. Sort by errorRate descending to assign global rank
    calculated.sort((a, b) => b.errorRate - a.errorRate);
    calculated.forEach((item, idx) => {
      item.rank = idx + 1;
    });

    // 2. Filter by question count (Top N by error rate)
    let questionsToShow = calculated;
    if (topQuestionCount !== 'all') {
      questionsToShow = calculated.slice(0, topQuestionCount);
    }

    // 3. Re-sort if user chose 'questionNumber'
    if (sortBy === 'questionNumber') {
      questionsToShow = [...questionsToShow].sort((a, b) => a.number - b.number);
    }

    return questionsToShow;
  }, [activeFolder, selectedExams, filteredSubmissions, topQuestionCount, sortBy]);

  const handleOpenPresentation = useCallback((idx: number) => {
    setPresentationStartIdx(idx);
  }, []);

  const handleClosePresentation = useCallback(() => {
    setPresentationStartIdx(null);
  }, []);

  const cohortText = scoreRange[0] === 0 && scoreRange[1] === 100
    ? '全體學生'
    : `前 ${scoreRange[0]}% ~ ${scoreRange[1]}%`;

  return (
    <div>
      {/* Dual slider custom thumb styling */}
      <style>{`
        .dual-slider-thumb::-webkit-slider-thumb {
          appearance: none;
          pointer-events: auto;
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: #ffffff;
          border: 3px solid var(--primary);
          cursor: pointer;
          box-shadow: 0 1px 4px rgba(0,0,0,0.5);
          transition: transform 0.1s;
        }
        .dual-slider-thumb::-webkit-slider-thumb:hover {
          transform: scale(1.18);
        }
        .dual-slider-thumb::-moz-range-thumb {
          pointer-events: auto;
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: #ffffff;
          border: 3px solid var(--primary);
          cursor: pointer;
          box-shadow: 0 1px 4px rgba(0,0,0,0.5);
        }
        @media (max-width: 767px) {
          .dual-slider-thumb::-webkit-slider-thumb {
            width: 26px;
            height: 26px;
          }
          .dual-slider-thumb::-moz-range-thumb {
            width: 26px;
            height: 26px;
          }
        }
      `}</style>

      {/* Header & Controls */}
      <div className="folder-toolbar">
        <h2 className="folder-toolbar-title" style={{ color: 'var(--foreground)', fontSize: '1.25rem', fontWeight: 600 }}>
          <BarChart2 className="text-primary" size={24} style={{ flexShrink: 0 }} />
          {activeFolder ? (
            <>
              <button
                style={{
                  fontSize: 'inherit',
                  fontWeight: 'inherit',
                  color: 'var(--foreground)',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
                onClick={() => setActiveFolder(null)}
              >
                所有資料夾
              </button>
              <ChevronRight size={18} style={{ color: 'var(--foreground)', opacity: 0.6, flexShrink: 0 }} />
              <span style={{ fontSize: 'inherit', fontWeight: 'inherit', color: 'var(--foreground)', wordBreak: 'break-word' }}>{activeFolder}</span>
            </>
          ) : (
            <span style={{ fontSize: 'inherit', fontWeight: 'inherit', color: 'var(--foreground)', whiteSpace: 'nowrap' }}>所有資料夾</span>
          )}
        </h2>

        {!activeFolder && (
          <div className="folder-toolbar-controls">
            <label style={{ fontSize: '0.875rem', whiteSpace: 'nowrap', opacity: 0.8 }}>分類方式：</label>
            <select 
              value={groupBy}
              onChange={handleGroupChange}
              className="folder-toolbar-select"
            >
              <option value="exam">依「考試」分群</option>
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
                  opacity: hasSubmissions ? 1 : 0.88,
                }}
                onClick={() => handleOpenFolder(group.key, group.exams)}
              >
                {/* Header: Icon + Title + Submissions Badge */}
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
                          background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.2) 0%, rgba(139, 92, 246, 0.15) 100%)',
                          border: '1px solid rgba(59, 130, 246, 0.25)',
                          color: 'var(--primary-text)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                        className="group-hover:scale-105 transition-transform"
                      >
                        {groupBy === 'exam' ? <BarChart2 size={24} /> : <Users size={24} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="m-0 font-bold" style={{ fontSize: '1.25rem', letterSpacing: '-0.01em', lineHeight: 1.35, wordBreak: 'break-word', color: 'var(--foreground)' }}>
                          {group.key}
                        </h3>
                        <p className="text-xs opacity-60 m-0 mt-0.5">
                          {group.exams.length} 個{groupBy === 'exam' ? '班級' : '考試'} • {group.submissionsCount} 份繳交
                        </p>
                      </div>
                    </div>

                    <span 
                      style={{
                        backgroundColor: hasSubmissions ? 'rgba(59, 130, 246, 0.14)' : 'var(--badge-bg)',
                        color: hasSubmissions ? 'var(--primary-text)' : 'var(--muted-foreground)',
                        border: hasSubmissions ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid var(--border)',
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
                      {hasSubmissions ? `${group.submissionsCount} 卷` : '未收卷'}
                    </span>
                  </div>

                  {/* Group Mini Stats: 3 KPI Blocks or Empty State */}
                  {hasSubmissions ? (
                    <div className="grid-cols-3-always gap-2">
                      <div 
                        style={{
                          backgroundColor: 'rgba(59, 130, 246, 0.08)',
                          border: '1px solid rgba(59, 130, 246, 0.2)',
                          borderRadius: '10px',
                          padding: '0.65rem 0.5rem',
                          textAlign: 'center',
                        }}
                      >
                        <div className="text-xs opacity-60 mb-0.5">平均</div>
                        <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--primary-text)', letterSpacing: '-0.02em' }}>
                          {group.avg}
                        </div>
                      </div>

                      <div 
                        style={{
                          backgroundColor: 'rgba(16, 185, 129, 0.08)',
                          border: '1px solid rgba(16, 185, 129, 0.2)',
                          borderRadius: '10px',
                          padding: '0.65rem 0.5rem',
                          textAlign: 'center',
                        }}
                      >
                        <div className="text-xs opacity-60 mb-0.5">最高</div>
                        <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--success-text)', letterSpacing: '-0.02em' }}>
                          {group.max}
                        </div>
                      </div>

                      <div 
                        style={{
                          backgroundColor: 'rgba(239, 68, 68, 0.08)',
                          border: '1px solid rgba(239, 68, 68, 0.2)',
                          borderRadius: '10px',
                          padding: '0.65rem 0.5rem',
                          textAlign: 'center',
                        }}
                      >
                        <div className="text-xs opacity-60 mb-0.5">最低</div>
                        <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--danger-text)', letterSpacing: '-0.02em' }}>
                          {group.min}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div 
                      style={{
                        backgroundColor: 'var(--surface-subtle)',
                        border: '1px dashed var(--border)',
                        borderRadius: '10px',
                        padding: '0.9rem',
                        textAlign: 'center',
                      }}
                    >
                      <div className="text-xs opacity-60">尚未有學生繳卷 • 暫無統計數據</div>
                    </div>
                  )}
                </div>

                {/* Footer action link */}
                <div 
                  className="pt-3 border-t flex items-center justify-between"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span 
                    style={{
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      color: hasSubmissions ? 'var(--primary-text)' : 'var(--muted-foreground)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                    className="group-hover:translate-x-1 transition-transform"
                  >
                    <span>{hasSubmissions ? '進入試題檢討' : '查看試卷資訊'}</span>
                    <ChevronRight size={16} />
                  </span>

                  <span className="text-xs opacity-50">
                    {groupBy === 'exam' ? '點擊展開分析' : '檢視班級表現'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* View: Folder Details (Item Analysis) */}
      {activeFolder && (
        <div className="animate-fade-in">
          {/* Multi-Dimensional Filter Control Panel */}
          <div className="card" style={{ marginBottom: '1.5rem', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            
            {/* 1. Class Selection */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--foreground)' }}>
                  選擇要合併分析的{groupBy === 'exam' ? '班級' : '考試'}：
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    onClick={handleSelectAllClasses}
                    style={{
                      padding: '0.35rem 0.8rem',
                      minHeight: '36px',
                      borderRadius: '6px',
                      fontSize: '0.82rem',
                      backgroundColor: 'var(--surface-pill)',
                      color: 'var(--foreground)',
                      border: '1px solid var(--border)',
                      cursor: 'pointer',
                    }}
                  >
                    全選
                  </button>
                  <button
                    onClick={handleClearAllClasses}
                    style={{
                      padding: '0.35rem 0.8rem',
                      minHeight: '36px',
                      borderRadius: '6px',
                      fontSize: '0.82rem',
                      backgroundColor: 'var(--surface-pill)',
                      color: 'var(--foreground)',
                      border: '1px solid var(--border)',
                      cursor: 'pointer',
                    }}
                  >
                    清除
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem 1.15rem' }}>
                {currentGroup?.exams.map(exam => (
                  <label 
                    key={exam.id} 
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      cursor: 'pointer',
                      fontSize: '1rem',
                      minHeight: '36px',
                      color: 'var(--foreground)',
                      userSelect: 'none',
                    }}
                  >
                    <input 
                      type="checkbox" 
                      checked={selectedItemsSet.has(exam.id)}
                      onChange={() => toggleSelection(exam.id)}
                      style={{
                        width: '18px',
                        height: '18px',
                        accentColor: 'var(--primary)',
                        cursor: 'pointer',
                        margin: 0,
                      }}
                    />
                    <span>{groupBy === 'exam' ? exam.tClass : exam.bName}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 2. Student Performance Range Filter */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1.1rem' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--foreground)', marginBottom: '0.75rem' }}>
                依學生表現篩選群體：
              </div>

              {/* Preset range buttons */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                {SCORE_PRESETS.map(preset => {
                  const isActive = scoreRange[0] === preset.range[0] && scoreRange[1] === preset.range[1];
                  return (
                    <button
                      key={preset.label}
                      onClick={() => setScoreRange(preset.range)}
                      style={{
                        padding: '0.35rem 0.85rem',
                        borderRadius: '8px',
                        fontSize: '0.85rem',
                        fontWeight: isActive ? 700 : 500,
                        backgroundColor: isActive ? 'var(--primary)' : 'var(--surface-pill)',
                        color: isActive ? '#ffffff' : 'var(--foreground)',
                        border: isActive ? '1px solid var(--primary)' : '1px solid var(--border)',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Dual Range Slider */}
              <div style={{ maxWidth: '620px', padding: '0.25rem 0.5rem' }}>
                <div style={{ position: 'relative', height: '32px', display: 'flex', alignItems: 'center' }}>
                  {/* Background Track */}
                  <div style={{ position: 'absolute', left: 0, right: 0, height: '6px', borderRadius: '3px', backgroundColor: 'var(--border)' }} />
                  {/* Active Highlighted Range */}
                  <div style={{
                    position: 'absolute',
                    left: `${scoreRange[0]}%`,
                    width: `${scoreRange[1] - scoreRange[0]}%`,
                    height: '6px',
                    borderRadius: '3px',
                    backgroundColor: 'var(--primary)',
                  }} />
                  {/* Min range input */}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={scoreRange[0]}
                    onChange={e => {
                      const val = Math.min(Number(e.target.value), scoreRange[1]);
                      setScoreRange([val, scoreRange[1]]);
                    }}
                    className="dual-slider-thumb"
                    style={{
                      position: 'absolute',
                      left: 0,
                      width: '100%',
                      margin: 0,
                      appearance: 'none',
                      background: 'transparent',
                      pointerEvents: 'none',
                      zIndex: scoreRange[0] > 50 ? 5 : 3,
                    }}
                  />
                  {/* Max range input */}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={scoreRange[1]}
                    onChange={e => {
                      const val = Math.max(Number(e.target.value), scoreRange[0]);
                      setScoreRange([scoreRange[0], val]);
                    }}
                    className="dual-slider-thumb"
                    style={{
                      position: 'absolute',
                      left: 0,
                      width: '100%',
                      margin: 0,
                      appearance: 'none',
                      background: 'transparent',
                      pointerEvents: 'none',
                      zIndex: 4,
                    }}
                  />
                </div>

                {/* Range Label & Realtime Student Count Hint */}
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem', gap: '0.5rem', fontSize: '0.88rem' }}>
                  <span style={{ color: 'var(--foreground)', opacity: 0.85 }}>
                    目前區間：前 <strong style={{ color: 'var(--foreground)' }}>{scoreRange[0]}%</strong> ~ 前 <strong style={{ color: 'var(--foreground)' }}>{scoreRange[1]}%</strong>
                  </span>
                  <span style={{ color: 'var(--success-text)', fontWeight: 600 }}>
                    💡 符合資格 {filteredCount} 人 / 總應考 {totalStudentCount} 人
                    {filteredCount > 0 ? ` (成績分佈：${scoreMin} ~ ${scoreMax} 分)` : ''}
                  </span>
                </div>
              </div>
            </div>

            {/* 3. Question Count & Sorting */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1.1rem', display: 'flex', flexWrap: 'wrap', gap: '1.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
              {/* Question Count Filter */}
              <div>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--foreground)', marginBottom: '0.5rem' }}>
                  依錯誤率篩選題數：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {TOP_QUESTION_OPTIONS.map(opt => {
                    const isSelected = topQuestionCount === opt.value;
                    return (
                      <button
                        key={opt.label}
                        onClick={() => setTopQuestionCount(opt.value)}
                        style={{
                          padding: '0.35rem 0.8rem',
                          borderRadius: '6px',
                          fontSize: '0.85rem',
                          fontWeight: isSelected ? 700 : 500,
                          backgroundColor: isSelected ? 'var(--primary)' : 'var(--surface-pill)',
                          color: isSelected ? '#ffffff' : 'var(--foreground)',
                          border: isSelected ? '1px solid var(--primary)' : '1px solid var(--border)',
                          cursor: 'pointer',
                          transition: 'all 0.2s',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sorting Order */}
              <div>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--foreground)', marginBottom: '0.5rem' }}>
                  目前篩選題目的排序方式：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <button
                    onClick={() => setSortBy('errorRate')}
                    style={{
                      padding: '0.4rem 0.85rem',
                      minHeight: '36px',
                      borderRadius: '6px',
                      fontSize: '0.85rem',
                      fontWeight: sortBy === 'errorRate' ? 700 : 500,
                      backgroundColor: sortBy === 'errorRate' ? 'var(--primary)' : 'var(--surface-pill)',
                      color: sortBy === 'errorRate' ? '#ffffff' : 'var(--foreground)',
                      border: sortBy === 'errorRate' ? '1px solid var(--primary)' : '1px solid var(--border)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      transition: 'all 0.2s',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    依錯誤率高至低
                  </button>
                  <button
                    onClick={() => setSortBy('questionNumber')}
                    style={{
                      padding: '0.4rem 0.85rem',
                      minHeight: '36px',
                      borderRadius: '6px',
                      fontSize: '0.85rem',
                      fontWeight: sortBy === 'questionNumber' ? 700 : 500,
                      backgroundColor: sortBy === 'questionNumber' ? 'var(--primary)' : 'var(--surface-pill)',
                      color: sortBy === 'questionNumber' ? '#ffffff' : 'var(--foreground)',
                      border: sortBy === 'questionNumber' ? '1px solid var(--primary)' : '1px solid var(--border)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      transition: 'all 0.2s',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    依題號順序 (1~N)
                  </button>
                </div>
              </div>
            </div>

          </div>

          {/* Item Analysis Table */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <h3 style={{ color: 'var(--foreground)', fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <FileText size={20} className="text-primary" style={{ flexShrink: 0 }} />
                <span>題目錯誤率分析表</span>
                <span style={{ fontSize: '0.78rem', fontWeight: 400, opacity: 0.65 }}>
                  (共 {itemAnalysis?.length || 0} 題，{sortBy === 'errorRate' ? '依錯誤率排序' : '依題號順序排序'}；點擊題目可進入簡報檢討)
                </span>
              </h3>

              <button
                onClick={() => handleOpenPresentation(0)}
                disabled={!itemAnalysis || itemAnalysis.length === 0}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.45rem 1.1rem',
                  borderRadius: '8px',
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  backgroundColor: !itemAnalysis || itemAnalysis.length === 0 ? 'var(--border)' : 'var(--primary)',
                  color: !itemAnalysis || itemAnalysis.length === 0 ? 'var(--muted-foreground)' : '#ffffff',
                  cursor: !itemAnalysis || itemAnalysis.length === 0 ? 'not-allowed' : 'pointer',
                  boxShadow: !itemAnalysis || itemAnalysis.length === 0 ? 'none' : '0 2px 10px rgba(59, 130, 246, 0.4)',
                  transition: 'all 0.2s',
                }}
                className={!itemAnalysis || itemAnalysis.length === 0 ? '' : 'hover:brightness-110'}
              >
                <Play size={15} fill="currentColor" />
                進入簡報檢討模式
              </button>
            </div>

            {itemAnalysis?.length === 0 ? (
              <div className="text-center py-8 opacity-50">請至少選擇一個班級項目，或目前篩選條件下無作答紀錄</div>
            ) : (
              <ItemAnalysisTable itemAnalysis={itemAnalysis} onSelectSlide={handleOpenPresentation} />
            )}
          </div>
        </div>
      )}

      {/* ── Presentation Mode Fullscreen Overlay ── */}
      {presentationStartIdx !== null && itemAnalysis && itemAnalysis.length > 0 && (
        <PresentationOverlay
          initialSlideIdx={presentationStartIdx}
          itemAnalysis={itemAnalysis}
          activeFolder={activeFolder}
          cohortText={cohortText}
          filteredCount={filteredCount}
          onClose={handleClosePresentation}
        />
      )}
    </div>
  );
}
