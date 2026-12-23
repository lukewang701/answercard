'use client';

import { memo, useCallback, useState } from 'react';
import { Save, X } from 'lucide-react';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

type AnswerItem = {
  number: number;
  selectedAnswers: string[];
};

const AnswerConfirmRow = memo(function AnswerConfirmRow({
  idx,
  number,
  selectedAnswers,
  onToggle,
}: {
  idx: number;
  number: number;
  selectedAnswers: string[];
  onToggle: (qIndex: number, option: string) => void;
}) {
  return (
    <div className="flex items-center gap-3" style={{ padding: '0.45rem', borderRadius: '6px' }}>
      <span style={{ width: '2rem', textAlign: 'right', fontSize: '0.88rem', opacity: 0.7, flexShrink: 0 }}>{number}.</span>
      <div className="flex gap-1-5" style={{ flexWrap: 'nowrap' }}>
        {OPTION_LETTERS.map(opt => (
          <button
            key={opt}
            type="button"
            onClick={() => onToggle(idx, opt)}
            className={`answer-confirm-opt-btn ${selectedAnswers.includes(opt) ? 'selected' : ''}`}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
});

export function AnswerConfirm({ 
  initialData, 
  onConfirm, 
  onCancel,
  isSubmitting 
}: { 
  initialData: any; 
  onConfirm: (data: any) => void;
  onCancel: () => void;
  isSubmitting: boolean;
}) {
  const [studentInfo, setStudentInfo] = useState(initialData.studentInfo);
  const [answers, setAnswers] = useState<AnswerItem[]>(initialData.answers);

  const toggleAnswer = useCallback((qIndex: number, option: string) => {
    setAnswers(prev =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        const selectedAnswers = q.selectedAnswers.includes(option)
          ? q.selectedAnswers.filter(a => a !== option)
          : [...q.selectedAnswers, option].sort();
        return { ...q, selectedAnswers };
      })
    );
  }, []);

  return (
    <div className="card w-full mx-auto animate-fade-in" style={{ maxWidth: '56rem' }}>
      <div className="flex justify-between items-center" style={{ flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
        <h2 className="text-primary" style={{ margin: 0 }}>確認辨識結果</h2>
        <button onClick={onCancel} className="btn btn-secondary flex items-center gap-2" style={{ minHeight: '40px' }} disabled={isSubmitting}>
          <X size={18} /> 重新掃描
        </button>
      </div>

      <div className="bg-background border rounded-lg" style={{ borderColor: 'var(--border)', padding: '1.25rem', marginBottom: '1.5rem' }}>
        <h3 style={{ marginBottom: '1rem' }}>學生資料 (可手動修正)</h3>
        <div className="answer-confirm-student-grid">
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.3rem' }}>入學年</label>
            <input 
              type="text" 
              className="w-full text-center" 
              value={studentInfo.year} 
              onChange={e => setStudentInfo({...studentInfo, year: e.target.value})}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.3rem' }}>班級</label>
            <input 
              type="text" 
              className="w-full text-center" 
              value={studentInfo.class} 
              onChange={e => setStudentInfo({...studentInfo, class: e.target.value})}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.3rem' }}>座號</label>
            <input 
              type="text" 
              className="w-full text-center" 
              value={studentInfo.seatNumber} 
              onChange={e => setStudentInfo({...studentInfo, seatNumber: e.target.value})}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.3rem' }}>姓名</label>
            <input 
              type="text" 
              className="w-full text-center" 
              value={studentInfo.name} 
              onChange={e => setStudentInfo({...studentInfo, name: e.target.value})}
            />
          </div>
        </div>
      </div>

      <div className="bg-background border rounded-lg" style={{ borderColor: 'var(--border)', padding: '1.25rem', marginBottom: '1.5rem' }}>
        <h3 style={{ marginBottom: '1rem' }}>作答結果</h3>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
          {answers.map((ans, idx) => (
            <AnswerConfirmRow
              key={ans.number}
              idx={idx}
              number={ans.number}
              selectedAnswers={ans.selectedAnswers}
              onToggle={toggleAnswer}
            />
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-4 sticky bottom-4 p-4 rounded-lg bg-secondary shadow-lg border" style={{ borderColor: 'var(--border)' }}>
        <button 
          onClick={() => onConfirm({ studentInfo, answers })} 
          className="btn btn-primary flex items-center gap-2"
          style={{ minHeight: '44px' }}
          disabled={isSubmitting}
        >
          <Save size={18} />
          {isSubmitting ? '批改中...' : '確認無誤並批改'}
        </button>
      </div>
    </div>
  );
}
