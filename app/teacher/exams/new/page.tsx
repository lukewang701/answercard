'use client';

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Save, ArrowLeft, Camera } from 'lucide-react';
import Link from 'next/link';
import {
  DEFAULT_MAPPINGS,
  OPTION_LETTERS,
  type QuestionDef,
  applyScanResultToQuestions,
  buildAllFastInputs,
  buildGroupFastInput,
  parseFastInputValue,
  parseTokenToAnswers,
} from '../_examFormUtils';

const OMRScanner = dynamic(
  () => import('@/components/OMRScanner').then(m => m.OMRScanner),
  { ssr: false }
);

const QuestionRow = memo(function QuestionRow({
  q,
  qIndex,
  onToggleAnswer,
  onUpdatePoints,
  onPointKeyDown,
  pointsInputRef,
}: {
  q: QuestionDef;
  qIndex: number;
  onToggleAnswer: (qIndex: number, opt: string) => void;
  onUpdatePoints: (qIndex: number, points: string) => void;
  onPointKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, qIndex: number) => void;
  pointsInputRef: (el: HTMLInputElement | null) => void;
}) {
  return (
    <div className="exam-question-row">
      <input
        ref={pointsInputRef}
        type="number"
        placeholder="配分"
        className="exam-points-input"
        value={q.points}
        onChange={(e) => onUpdatePoints(qIndex, e.target.value)}
        onKeyDown={(e) => onPointKeyDown(e, qIndex)}
      />

      <span style={{ fontWeight: 'bold', width: '24px', textAlign: 'right', fontSize: '14px', flexShrink: 0 }}>{q.number}.</span>

      <div style={{ display: 'flex', gap: '5px', marginLeft: '2px', flexShrink: 0 }}>
        {OPTION_LETTERS.map(opt => {
          const isSelected = q.correctAnswers.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onToggleAnswer(qIndex, opt)}
              className={`exam-opt-btn ${isSelected ? 'selected' : ''}`}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {q.correctAnswers.length > 1 && (
        <span style={{ fontSize: '10px', color: 'var(--warning)', marginLeft: '2px', fontWeight: 'bold', whiteSpace: 'nowrap', flexShrink: 0 }}>複選</span>
      )}
    </div>
  );
});

export default function NewExamPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    classes: '', // Single class ID or name (API still extracts 'classes' field)
    date: new Date().toISOString().split('T')[0],
    totalQuestions: 75,
    totalScore: 100,
    note: ''
  });

  const [optionMappings, setOptionMappings] = useState<string[]>([...DEFAULT_MAPPINGS]);
  const [showOptionMappings, setShowOptionMappings] = useState(true);

  const [classesList, setClassesList] = useState<{ id: string; name: string }[]>([]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/classes', { signal: controller.signal })
      .then(r => r.json())
      .then(data => {
        setClassesList(data);
        if (data.length > 0) {
          setSelectedClasses([data[0].name]);
        }
      })
      .catch(() => { /* ignore abort */ });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setFormData(prev => ({ ...prev, classes: selectedClasses.join(',') }));
  }, [selectedClasses]);

  const [questions, setQuestions] = useState<QuestionDef[]>(() =>
    Array.from({ length: 75 }, (_, i) => ({
      number: i + 1,
      correctAnswers: [],
      points: '',
    }))
  );

  const [fastInputs, setFastInputs] = useState<string[]>(() => Array(15).fill(''));
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const pointsInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
      }
    };
  }, []);

  // Update questions array when total questions change
  const handleTotalQuestionsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '') {
      setFormData(prev => ({ ...prev, totalQuestions: '' as unknown as number }));
      return;
    }
    
    let num = parseInt(val);
    if (isNaN(num)) return;
    if (num > 150) num = 150;
    if (num < 0) num = 0;
    
    setFormData(prev => ({ ...prev, totalQuestions: num }));
    
    setQuestions(prev => {
      if (num > prev.length) {
        return [...prev, ...Array.from({ length: num - prev.length }, (_, i) => ({
          number: prev.length + i + 1,
          correctAnswers: [] as string[],
          points: '' as number | '',
        }))];
      }
      return prev; // Never shrink to prevent data loss during typing
    });

    const numGroups = Math.ceil(num / 5);
    setFastInputs(prev => {
      if (numGroups > prev.length) {
        return [...prev, ...Array(numGroups - prev.length).fill('')];
      }
      return prev; // Never shrink
    });
  };

  const handleFastInputChange = (index: number, value: string) => {
    const expectedTokens = Math.min(5, Number(formData.totalQuestions) - index * 5);
    const { mappedValue, validTokens } = parseFastInputValue(value, expectedTokens);

    setFastInputs(prev => {
      const next = [...prev];
      next[index] = mappedValue;
      return next;
    });

    // Update questions array immutably
    setQuestions(prev => {
      const newQ = [...prev];
      for (let i = 0; i < expectedTokens; i++) {
        const qIndex = index * 5 + i;
        if (qIndex < newQ.length) {
          newQ[qIndex] = {
            ...newQ[qIndex],
            correctAnswers: parseTokenToAnswers(validTokens[i]),
          };
        }
      }
      return newQ;
    });

    // Auto advance to next input if we have the expected number of tokens and hit space
    if (validTokens.length === expectedTokens && mappedValue.endsWith(' ')) {
      if (index < fastInputs.length - 1) {
        if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
        focusTimerRef.current = setTimeout(() => {
          inputRefs.current[index + 1]?.focus();
        }, 10);
      }
    }
  };

  const handleFastInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === ' ' || e.key === 'Enter') {
      const val = fastInputs[index];
      const validTokens = val.split(' ').filter(Boolean);
      const expectedTokens = Math.min(5, Number(formData.totalQuestions) - index * 5);
      if (validTokens.length >= expectedTokens) {
        e.preventDefault();
        if (index < fastInputs.length - 1) {
          inputRefs.current[index + 1]?.focus();
        }
      }
    } else if (e.key === 'Backspace' && fastInputs[index] === '') {
      e.preventDefault();
      if (index > 0) {
        inputRefs.current[index - 1]?.focus();
      }
    }
  };

  const toggleAnswer = useCallback((qIndex: number, opt: string) => {
    setQuestions(prevQ => {
      const newQ = prevQ.map((q, idx) => {
        if (idx !== qIndex) return q;
        const currentAns = q.correctAnswers;
        const nextAns = currentAns.includes(opt)
          ? currentAns.filter(a => a !== opt)
          : [...currentAns, opt].sort();
        return { ...q, correctAnswers: nextAns };
      });

      const groupIndex = Math.floor(qIndex / 5);
      const nextGroupStr = buildGroupFastInput(newQ, groupIndex);
      setFastInputs(prevF => {
        const nextF = [...prevF];
        nextF[groupIndex] = nextGroupStr;
        return nextF;
      });

      return newQ;
    });
  }, []);

  const updatePoints = useCallback((qIndex: number, points: string) => {
    const nextPoints = points === '' ? '' : Number(points);
    setQuestions(prev =>
      prev.map((q, idx) => (idx === qIndex ? { ...q, points: nextPoints } : q))
    );
  }, []);

  const handlePointKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>, qIndex: number) => {
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      updatePoints(qIndex, e.key);
      if (pointsInputRefs.current[qIndex + 1]) {
        pointsInputRefs.current[qIndex + 1]?.focus();
      }
    }
  }, [updatePoints]);

  const [openSections, setOpenSections] = useState({
    keyboard: true,
    click: true,
    scan: false
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setOpenSections(prev => ({ ...prev, keyboard: false }));
    }
  }, []);

  const toggleSection = (section: keyof typeof openSections) => {
    setOpenSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  const handleScanComplete = useCallback((result: any) => {
    if (result && result.answers) {
      setQuestions(prev => {
        const newQ = applyScanResultToQuestions(prev, result.answers);
        setFastInputs(buildAllFastInputs(newQ, formData.totalQuestions));
        return newQ;
      });
      setOpenSections({ keyboard: false, click: true, scan: false });
    }
  }, [formData.totalQuestions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return alert('請輸入試卷名稱');
    
    setLoading(true);
    try {
      const payload = {
        ...formData,
        optionMappings,
        showOptionMappings,
        questions: questions.slice(0, formData.totalQuestions).map(q => ({
          ...q,
          points: q.points === '' ? null : q.points,
          isMultiple: q.correctAnswers.length > 1 // Auto detect multi-select
        }))
      };

      const res = await fetch('/api/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.exams && data.exams.length > 1) {
          // If multiple exams were created, redirect to dashboard
          router.push('/teacher');
        } else {
          router.push(`/teacher/exams/${data.exams[0].id}`);
        }
      } else {
        alert(data.error || '儲存失敗');
      }
    } catch (err) {
      alert('網路錯誤');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container py-8 relative">
      <div className="flex items-center gap-4" style={{ flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        <button type="button" onClick={() => router.back()} className="btn btn-secondary" style={{ padding: '0.45rem 0.65rem', minHeight: '38px', minWidth: '38px' }}>
          <ArrowLeft size={20} />
        </button>
        <h1 style={{ margin: 0, flex: '1 1 200px' }}>建立新試卷</h1>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ marginBottom: '1rem' }}>基本設定</h2>
          <div className="grid grid-cols-2 gap-4" style={{ marginBottom: '1rem' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.875rem' }}>試卷名稱</label>
              <input
                required
                type="text"
                className="w-full"
                placeholder="例如：第一次段考"
                value={formData.name}
                onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
              />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.875rem' }}>套用班級 <span style={{ fontSize: '0.78rem', opacity: 0.7 }}>(可複選，將自動建立多份試卷)</span></label>
              <div className="flex flex-wrap gap-3" style={{ maxHeight: '110px', overflowY: 'auto', padding: '0.5rem', border: '1px solid var(--border)', borderRadius: '6px', backgroundColor: 'var(--background)' }}>
                {classesList.map(c => (
                  <label key={c.id} className="flex items-center gap-2" style={{ cursor: 'pointer', padding: '0.25rem 0.5rem', borderRadius: '6px', minHeight: '34px' }}>
                    <input 
                      type="checkbox" 
                      style={{ width: '16px', height: '16px', accentColor: 'var(--primary)', cursor: 'pointer' }}
                      checked={selectedClasses.includes(c.name)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedClasses(prev => [...prev, c.name]);
                        } else {
                          setSelectedClasses(prev => prev.filter(name => name !== c.name));
                        }
                      }}
                    />
                    <span style={{ fontSize: '0.9rem' }}>{c.name}</span>
                  </label>
                ))}
                {classesList.length === 0 && <span style={{ fontSize: '0.85rem', opacity: 0.5, padding: '0 0.5rem' }}>無班級資料</span>}
              </div>
            </div>
            <div>
              <label className="block mb-1 text-sm">考試日期</label>
              <input
                required
                type="date"
                className="w-full"
                value={formData.date}
                onChange={e => setFormData(prev => ({ ...prev, date: e.target.value }))}
              />
            </div>
            <div>
              <label className="block mb-1 text-sm">總題數</label>
              <input
                required
                type="number"
                min={1}
                max={150}
                className="w-full"
                value={formData.totalQuestions}
                onChange={handleTotalQuestionsChange}
              />
            </div>
            <div>
              <label className="block mb-1 text-sm">總分 (預設 100 分)</label>
              <input
                required
                type="number"
                min={1}
                className="w-full"
                value={formData.totalScore}
                onChange={e => setFormData(prev => ({ ...prev, totalScore: e.target.value === '' ? '' as unknown as number : parseInt(e.target.value) || 0 }))}
              />
            </div>
          </div>
          <div className="mb-4">
            <label className="block mb-1 text-sm">備註 (選填)</label>
            <input
              type="text"
              className="w-full"
              value={formData.note}
              onChange={e => setFormData(prev => ({ ...prev, note: e.target.value }))}
            />
          </div>
          <p className="text-sm text-warning m-0">註：若題目未設定配分，系統將自動依剩餘總分平均分配。</p>
        </div>

        <div className="card exam-accordion-card">
          <button 
            type="button"
            className="w-full p-4 flex justify-between items-center"
            style={{ textAlign: 'left', borderBottom: openSections.keyboard ? '1px solid var(--border)' : '1px solid transparent', backgroundColor: 'var(--surface-subtle)', minHeight: '52px' }}
            onClick={() => toggleSection('keyboard')}
          >
            <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--foreground)' }}>鍵盤快速輸入答案</h2>
            <span style={{ color: 'var(--muted-foreground)' }}>{openSections.keyboard ? '▼' : '▶'}</span>
          </button>
          
          {openSections.keyboard && (
            <div className="p-4">
              <p style={{ fontSize: '0.875rem', color: 'var(--foreground)', opacity: 0.8, marginBottom: '1rem' }}>
                以 5 題為一個單位，支援數字 (1=A, 2=B, 3=C...) 或字母 (A~E)。請以「空格」區隔每題答案，連續輸入不加空格即代表複選 (例如：12 代表 A與B)。若某題有多種可能解答皆給分，可使用「/」區隔 (例如：A/B/AB 代表選A、選B或同時選AB皆可)。當輸入滿該區塊對應的題數並按下空格，系統將自動跳到下一格。
              </p>
              <div className="exam-fast-grid">
                {fastInputs.map((val, idx) => {
                  const startQ = idx * 5 + 1;
                  const endQ = Math.min(startQ + 4, formData.totalQuestions);
                  if (startQ > formData.totalQuestions) return null;
                  
                  return (
                    <div key={idx} className="flex flex-col items-center">
                      <span style={{ fontSize: '0.78rem', marginBottom: '0.25rem', opacity: 0.7 }}>{startQ}-{endQ}</span>
                      <input
                        ref={el => { inputRefs.current[idx] = el; }}
                        type="text"
                        style={{ backgroundColor: 'var(--background)', textAlign: 'center', fontFamily: 'monospace', letterSpacing: '0.1em', fontSize: '1.05rem', width: '100%', maxWidth: '120px' }}
                        value={val}
                        onChange={(e) => handleFastInputChange(idx, e.target.value)}
                        onKeyDown={(e) => handleFastInputKeyDown(e, idx)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="card exam-accordion-card">
          <button 
            type="button"
            className="w-full p-4 flex justify-between items-center"
            style={{ textAlign: 'left', borderBottom: openSections.click ? '1px solid var(--border)' : '1px solid transparent', backgroundColor: 'var(--surface-subtle)', minHeight: '52px' }}
            onClick={() => toggleSection('click')}
          >
            <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--foreground)' }}>點選快速設定答案</h2>
            <span style={{ color: 'var(--muted-foreground)' }}>{openSections.click ? '▼' : '▶'}</span>
          </button>
          
          {openSections.click && (
            <div className="p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Split into 3 columns dynamically based on max 25 per column */}
                {[0, 1, 2].map(colIndex => {
                  const activeQuestions = questions.slice(0, Number(formData.totalQuestions) || 0);
                  const columnQuestions = activeQuestions.slice(colIndex * 25, (colIndex + 1) * 25);
                  if (columnQuestions.length === 0) return null;
                  
                  return (
                  <div key={colIndex} className="exam-question-col">
                    {columnQuestions.map((q) => (
                      <QuestionRow
                        key={q.number}
                        q={q}
                        qIndex={q.number - 1}
                        onToggleAnswer={toggleAnswer}
                        onUpdatePoints={updatePoints}
                        onPointKeyDown={handlePointKeyDown}
                        pointsInputRef={el => { pointsInputRefs.current[q.number - 1] = el; }}
                      />
                    ))}
                  </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="card exam-accordion-card">
          <button 
            type="button"
            className="w-full p-4 flex justify-between items-center"
            style={{ textAlign: 'left', borderBottom: openSections.scan ? '1px solid var(--border)' : '1px solid transparent', backgroundColor: 'var(--surface-subtle)', minHeight: '52px' }}
            onClick={() => toggleSection('scan')}
          >
            <h2 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--foreground)' }}>
              <Camera size={20} className="text-success" />
              掃描標準答案卡建立答案
            </h2>
            <span style={{ color: 'var(--muted-foreground)' }}>{openSections.scan ? '▼' : '▶'}</span>
          </button>
          
          {openSections.scan && (
            <div className="p-4 bg-background">
              <p style={{ fontSize: '0.875rem', color: 'var(--foreground)', opacity: 0.8, marginBottom: '1rem' }}>
                請將標準答案卡對準鏡頭，系統將自動辨識塗卡內容並為您填入標準答案。
              </p>
              <div style={{ position: 'relative', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--border)', backgroundColor: '#000', maxWidth: '32rem', margin: '0 auto' }}>
                <OMRScanner onScanComplete={handleScanComplete} />
              </div>
            </div>
          )}
        </div>

        {/* ── Option Mappings ── */}
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="exam-mapping-header">
            <h2 style={{ margin: 0 }}>選項轉換</h2>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.88rem', userSelect: 'none' }}>
              <input
                type="checkbox"
                style={{ width: '18px', height: '18px', accentColor: 'var(--primary)', cursor: 'pointer' }}
                checked={showOptionMappings}
                onChange={e => setShowOptionMappings(e.target.checked)}
              />
              顯示在學生數位答案卡
            </label>
          </div>
          <p style={{ fontSize: '0.85rem', opacity: 0.7, marginBottom: '1rem' }}>
            讓學生在只有 A–E 選項的答案卡上填入額外選項（F–J）。每一行格式為「代號=對應選項」，例如 F=AB 代表選 F 等同於同時選 A 與 B。
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            {optionMappings.map((mapping, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <input
                  type="text"
                  value={mapping}
                  onChange={e => {
                    const val = e.target.value.toUpperCase().replace(/[^A-Z=]/g, '');
                    setOptionMappings(prev => { const n = [...prev]; n[idx] = val; return n; });
                  }}
                  style={{ width: '80px', textAlign: 'center', fontWeight: 700, letterSpacing: '0.05em', padding: '0.4rem 0.5rem', fontSize: '1rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)' }}
                  placeholder="F=AB"
                />
                <button
                  type="button"
                  onClick={() => setOptionMappings(prev => prev.filter((_, i) => i !== idx))}
                  style={{ color: 'var(--danger)', opacity: 0.8, padding: '0.35rem', minWidth: '34px', minHeight: '34px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '6px', lineHeight: 1 }}
                  title="移除"
                >✕</button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setOptionMappings(prev => [...prev, ''])}
              className="btn btn-secondary"
              style={{ padding: '0.4rem 0.9rem', fontSize: '0.9rem', minHeight: '38px' }}
            >+ 新增</button>
          </div>
        </div>

        <div className="flex justify-end gap-4 sticky bottom-4 bg-secondary p-4 rounded-lg border shadow-lg" style={{ borderColor: 'var(--border)', zIndex: 10, flexWrap: 'wrap' }}>
          <Link href="/teacher" className="btn btn-secondary" style={{ minHeight: '42px' }}>取消</Link>
          <button type="submit" className="btn btn-primary flex items-center gap-2" style={{ minHeight: '42px' }} disabled={loading}>
            <Save size={18} />
            {loading ? '儲存中...' : '儲存試卷'}
          </button>
        </div>
      </form>

    </div>
  );
}
