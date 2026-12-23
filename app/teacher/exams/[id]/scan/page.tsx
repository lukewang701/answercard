'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle } from 'lucide-react';
import { OMRScanner } from '@/components/OMRScanner';

const AnswerConfirm = dynamic(
  () => import('@/components/AnswerConfirm').then(m => m.AnswerConfirm),
  { ssr: false }
);

type ScanFlowState =
  | { stage: 'scanning' }
  | { stage: 'confirming'; scanResult: any }
  | { stage: 'submitting'; scanResult: any }
  | { stage: 'success' };

export default function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);

  const [flowState, setFlowState] = useState<ScanFlowState>({ stage: 'scanning' });
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleScanComplete = useCallback((result: any) => {
    setFlowState({ stage: 'confirming', scanResult: result });
  }, []);

  const handleCancel = useCallback(() => {
    setFlowState({ stage: 'scanning' });
  }, []);

  const handleConfirm = useCallback(async (finalData: any) => {
    setFlowState(prev =>
      prev.stage === 'confirming'
        ? { stage: 'submitting', scanResult: prev.scanResult }
        : prev
    );
    try {
      const res = await fetch(`/api/exams/${id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...finalData, submittedBy: 'teacher' }),
      });
      
      if (res.ok) {
        // Immediately unmount AnswerConfirm to prevent duplicate submits during cooldown
        setFlowState({ stage: 'success' });
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        resetTimerRef.current = setTimeout(() => {
          resetTimerRef.current = null;
          setFlowState({ stage: 'scanning' });
        }, 2000);
      } else {
        alert('提交失敗');
        setFlowState(prev =>
          prev.stage === 'submitting'
            ? { stage: 'confirming', scanResult: prev.scanResult }
            : prev
        );
      }
    } catch {
      alert('網路錯誤');
      setFlowState(prev =>
        prev.stage === 'submitting'
          ? { stage: 'confirming', scanResult: prev.scanResult }
          : prev
      );
    }
  }, [id]);

  return (
    <div className="container py-8">
      <div className="flex items-center gap-4" style={{ flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        <button type="button" onClick={() => router.back()} className="btn btn-secondary" style={{ padding: '0.45rem 0.65rem', minHeight: '38px', minWidth: '38px' }}>
          <ArrowLeft size={20} />
        </button>
        <h1 style={{ margin: 0, flex: '1 1 200px' }}>批次掃描答案卡</h1>
      </div>

      {flowState.stage === 'success' && (
        <div className="bg-success p-4 rounded-lg flex items-center justify-center gap-2 animate-fade-in" style={{ marginBottom: '1.5rem', color: '#ffffff' }}>
          <CheckCircle size={24} />
          <span style={{ fontWeight: 700, fontSize: '1.05rem' }}>批改成功！請掃描下一張。</span>
        </div>
      )}

      {flowState.stage === 'scanning' && (
        <OMRScanner onScanComplete={handleScanComplete} />
      )}

      {(flowState.stage === 'confirming' || flowState.stage === 'submitting') && (
        <AnswerConfirm
          initialData={flowState.scanResult}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          isSubmitting={flowState.stage === 'submitting'}
        />
      )}
    </div>
  );
}
