'use client';

import { Suspense, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Users, Plus, Trash2, Download, Upload, AlertCircle, CheckCircle2, Pencil } from 'lucide-react';

type Student = { seatNumber: string; name: string };
type ClassType = { id: string; name: string; createdAt: string; _count: { students: number } };
type FormMode =
  | { type: 'list' }
  | { type: 'create' }
  | { type: 'edit'; classId: string; loadingRoster: boolean };

function ClassManagementContent() {
  const searchParams = useSearchParams();
  const isWelcome = searchParams?.get('welcome') === '1';

  const [classes, setClasses] = useState<ClassType[]>([]);
  const [loading, setLoading] = useState(true);

  // Explicit form mode state machine
  const [formMode, setFormMode] = useState<FormMode>({ type: 'list' });
  const editFetchControllerRef = useRef<AbortController | null>(null);
  
  const [newClassName, setNewClassName] = useState('');
  const [pastedData, setPastedData] = useState('');
  const [parsedStudents, setParsedStudents] = useState<Student[]>([]);
  const [existingStudents, setExistingStudents] = useState<Student[]>([]);
  
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      editFetchControllerRef.current?.abort();
    };
  }, []);

  const fetchClasses = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/classes', { signal });
      const data = await res.json();
      setClasses(data);
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        console.error(e);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchClasses(controller.signal);
    return () => controller.abort();
  }, [fetchClasses]);

  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([
      ['班級', '座號', '姓名'],
      ['303', '01', '王小明'],
      ['303', '02', '李大華']
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, '學生名單模板.xlsx');
  };

  const handleDownloadClassRoster = async (e: React.MouseEvent, cls: ClassType) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/classes/${cls.id}`);
      const data = await res.json();
      if (data.students && data.students.length > 0) {
        const XLSX = await import('xlsx');
        const rows = data.students.map((s: Student) => [cls.name, s.seatNumber, s.name]);
        const ws = XLSX.utils.aoa_to_sheet([['班級', '座號', '姓名'], ...rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, cls.name);
        XLSX.writeFile(wb, `${cls.name}_學生名單.xlsx`);
      } else {
        alert('此班級目前沒有學生名單');
      }
    } catch (err) {
      console.error(err);
      alert('下載名冊時發生錯誤');
    }
  };

  const parsePastedData = (text: string) => {
    setPastedData(text);
    setErrorMsg('');
    if (!text.trim()) {
      setParsedStudents([]);
      return;
    }
    
    const lines = text.trim().split('\n');
    const students: Student[] = [];
    
    for (let i = 0; i < lines.length; i++) {
      const parts = lines[i].split('\t').map(p => p.trim());
      // Expecting at least 座號 and 姓名. If 班級 is first, it's 3 columns.
      if (parts.length >= 3) {
        if (i === 0 && (parts[0].includes('班級') || parts[1].includes('座號'))) continue;
        const seat = parts[1].padStart(2, '0');
        const name = parts[2];
        if (seat && name) students.push({ seatNumber: seat, name });
      } else if (parts.length === 2) {
        if (i === 0 && (parts[0].includes('座號'))) continue;
        const seat = parts[0].padStart(2, '0');
        const name = parts[1];
        if (seat && name) students.push({ seatNumber: seat, name });
      }
    }
    setParsedStudents(students);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await import('xlsx');
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json<any>(ws, { header: 1 });
        
        const students: Student[] = [];
        data.forEach((row, idx) => {
          if (idx === 0 && (String(row[0]).includes('班級') || String(row[1]).includes('座號'))) return; // header
          
          if (row.length >= 3) {
            const seat = String(row[1] || '').trim().padStart(2, '0');
            const name = String(row[2] || '').trim();
            if (seat && name && seat !== '00') students.push({ seatNumber: seat, name });
          } else if (row.length >= 2) {
             const seat = String(row[0] || '').trim().padStart(2, '0');
             const name = String(row[1] || '').trim();
             if (seat && name && seat !== '00') students.push({ seatNumber: seat, name });
          }
        });
        
        setParsedStudents(students);
        setPastedData(`成功從 Excel 匯入 ${students.length} 筆資料`);
      } catch (err) {
        setErrorMsg('無法解析 Excel 檔案');
      }
    };
    reader.readAsBinaryString(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCreateNew = () => {
    editFetchControllerRef.current?.abort();
    editFetchControllerRef.current = null;
    setFormMode({ type: 'create' });
    setNewClassName('');
    setPastedData('');
    setParsedStudents([]);
    setExistingStudents([]);
    setErrorMsg('');
  };

  const handleEditClick = async (cls: ClassType) => {
    editFetchControllerRef.current?.abort();
    const controller = new AbortController();
    editFetchControllerRef.current = controller;

    setFormMode({ type: 'edit', classId: cls.id, loadingRoster: true });
    setNewClassName(cls.name);
    setErrorMsg('');
    setParsedStudents([]);
    setExistingStudents([]);
    setPastedData('');
    
    try {
      const res = await fetch(`/api/classes/${cls.id}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const data = await res.json();
      if (controller.signal.aborted) return;
      const students = data.students || [];
      setExistingStudents(students);
      setParsedStudents(students);
      
      const pastedStr = students.map((s: Student) => `${s.seatNumber}\t${s.name}`).join('\n');
      setPastedData(pastedStr);
      setFormMode({ type: 'edit', classId: cls.id, loadingRoster: false });
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      console.error(e);
      setErrorMsg('無法載入班級資料');
      setPastedData('');
      setFormMode({ type: 'edit', classId: cls.id, loadingRoster: false });
    }
  };

  const handleCancelForm = () => {
    editFetchControllerRef.current?.abort();
    editFetchControllerRef.current = null;
    setFormMode({ type: 'list' });
    setNewClassName('');
    setPastedData('');
    setParsedStudents([]);
    setExistingStudents([]);
    setErrorMsg('');
  };

  const handleSave = async () => {
    if (formMode.type === 'list') return;
    if (formMode.type === 'edit' && formMode.loadingRoster) return;
    if (!newClassName.trim()) {
      setErrorMsg('請輸入班級名稱');
      return;
    }
    if (parsedStudents.length === 0) {
      setErrorMsg('名單不可為空');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    
    const url = formMode.type === 'edit' ? `/api/classes/${formMode.classId}` : '/api/classes';
    const method = formMode.type === 'edit' ? 'PUT' : 'POST';
    
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newClassName.trim(),
          students: parsedStudents
        })
      });
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || '儲存失敗');
      }

      await fetchClasses();
      handleCancelForm();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('確定要刪除此班級嗎？所有關聯的學生將一併移除，但過去繳交的考卷記錄仍會保留。')) return;
    try {
      await fetch(`/api/classes/${id}`, { method: 'DELETE' });
      await fetchClasses();
    } catch (e) {
      console.error(e);
      alert('刪除失敗');
    }
  };

  // Diff Logic for Edit mode
  const isEditing = formMode.type === 'edit';
  const isLoadingRoster = formMode.type === 'edit' && formMode.loadingRoster;

  const diffResult = useMemo(() => {
    if (!isEditing) return null;
    if (parsedStudents.length === 0 && existingStudents.length === 0) return null;

    const existingMap = new Map(existingStudents.map(s => [s.name, s]));
    const parsedMap = new Map(parsedStudents.map(s => [s.name, s]));

    const added: Student[] = [];
    const removed: Student[] = [];
    const updated: { name: string, oldSeat: string, newSeat: string }[] = [];
    const unchanged: Student[] = [];

    parsedStudents.forEach(s => {
      const existing = existingMap.get(s.name);
      if (!existing) {
        added.push(s);
      } else if (existing.seatNumber !== s.seatNumber) {
        updated.push({ name: s.name, oldSeat: existing.seatNumber, newSeat: s.seatNumber });
      } else {
        unchanged.push(s);
      }
    });

    existingStudents.forEach(s => {
      if (!parsedMap.has(s.name)) {
        removed.push(s);
      }
    });

    return { added, removed, updated, unchanged };
  }, [parsedStudents, existingStudents, isEditing]);

  if (loading) return <div className="container py-12 text-center">載入中...</div>;

  const showForm = formMode.type !== 'list';

  return (
    <div className="container py-8 max-w-5xl">
      {isWelcome && classes.length === 0 && (
        <div className="card mb-8 bg-primary/10 border-primary text-primary">
          <div className="flex items-center gap-3 font-bold text-lg mb-2">
            <CheckCircle2 />
            歡迎使用答案卡掃描批改系統！
          </div>
          <p className="m-0 text-sm">
            在建立第一份試卷之前，請先建立您的班級名單。這樣系統才能為您追蹤學生繳交狀況與進行成績檢討。
          </p>
        </div>
      )}

      <div className="teacher-page-header">
        <h1 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '1.65rem' }}>
          <Users className="text-primary" size={28} style={{ flexShrink: 0 }} />
          班級管理
        </h1>
        {!showForm && (
          <button onClick={handleCreateNew} className="btn btn-primary flex items-center gap-2" style={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: '40px' }}>
            <Plus size={18} />
            建立新班級
          </button>
        )}
      </div>

      {showForm && (
        <div className="card" style={{ marginBottom: '1.5rem', borderColor: 'rgba(59, 130, 246, 0.35)' }}>
          <h2 style={{ fontSize: '1.25rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {isEditing ? <Pencil size={22} className="text-primary" /> : <Plus size={22} className="text-primary" />}
            {isEditing ? '編輯班級與名單' : '建立班級名單'}
          </h2>
          
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.5rem' }}>班級名稱 (必填)</label>
            <input 
              type="text" 
              placeholder="例如：112學年度 303班" 
              className="w-full"
              style={{ padding: '0.65rem 0.75rem', borderRadius: '8px' }}
              value={newClassName}
              onChange={e => setNewClassName(e.target.value)}
            />
          </div>

          <div style={{ marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 700 }}>匯入學生名單</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button
                  onClick={handleDownloadTemplate}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.82rem', padding: '0.4rem 0.75rem', gap: '0.35rem', minHeight: '36px', whiteSpace: 'nowrap' }}
                >
                  <Download size={14} /> 下載 Excel 模板
                </button>
                <input type="file" accept=".xlsx,.xls" className="hidden" ref={fileInputRef} onChange={handleFileUpload} />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.82rem', padding: '0.4rem 0.75rem', gap: '0.35rem', minHeight: '36px', whiteSpace: 'nowrap' }}
                >
                  <Upload size={14} /> 上傳 Excel
                </button>
              </div>
            </div>
            
            <p style={{ fontSize: '0.8rem', opacity: 0.7, marginBottom: '0.5rem' }}>
              您可以直接從 Excel 複製「班級、座號、姓名」三個欄位，然後貼到底下的輸入框。系統會自動解析並更新名單。
            </p>
            
            <textarea
              className="w-full"
              style={{ minHeight: '150px', fontFamily: 'monospace', fontSize: '0.88rem', padding: '0.75rem', borderRadius: '8px' }}
              placeholder={isLoadingRoster ? '載入班級名單中...' : '請貼上學生名單 (座號 \\t 姓名)'}
              value={pastedData}
              disabled={isLoadingRoster}
              onChange={e => parsePastedData(e.target.value)}
            />
          </div>

          {errorMsg && (
            <div
              className="text-danger"
              style={{
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                padding: '0.75rem',
                borderRadius: '8px',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.88rem',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              {errorMsg}
            </div>
          )}

          {/* Diff Preview in Edit Mode */}
          {isEditing && diffResult && parsedStudents.length > 0 && (
            <div style={{ marginBottom: '1.25rem' }}>
              <div className="text-primary" style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                智慧比對預覽 (更新後共 {parsedStudents.length} 人)
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {diffResult.added.length > 0 && (
                  <div style={{ border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: '8px', padding: '0.75rem', backgroundColor: 'rgba(16, 185, 129, 0.08)' }}>
                    <h4 className="text-success" style={{ fontSize: '0.88rem', margin: '0 0 0.5rem 0', fontWeight: 700 }}>🟢 新增學生 ({diffResult.added.length})</h4>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.78rem' }}>
                      {diffResult.added.map(s => (
                        <span key={s.name} style={{ padding: '0.2rem 0.5rem', backgroundColor: 'rgba(16, 185, 129, 0.15)', borderRadius: '6px' }}>{s.seatNumber}號 {s.name}</span>
                      ))}
                    </div>
                  </div>
                )}
                
                {diffResult.removed.length > 0 && (
                  <div style={{ border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '8px', padding: '0.75rem', backgroundColor: 'rgba(239, 68, 68, 0.08)' }}>
                    <h4 className="text-danger" style={{ fontSize: '0.88rem', margin: '0 0 0.5rem 0', fontWeight: 700 }}>🔴 移除學生 ({diffResult.removed.length})</h4>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.78rem' }}>
                      {diffResult.removed.map(s => (
                        <span key={s.name} style={{ padding: '0.2rem 0.5rem', backgroundColor: 'rgba(239, 68, 68, 0.15)', borderRadius: '6px', textDecoration: 'line-through', opacity: 0.75 }}>{s.seatNumber}號 {s.name}</span>
                      ))}
                    </div>
                  </div>
                )}

                {diffResult.updated.length > 0 && (
                  <div className="md:col-span-2" style={{ border: '1px solid rgba(245, 158, 11, 0.35)', borderRadius: '8px', padding: '0.75rem', backgroundColor: 'rgba(245, 158, 11, 0.08)' }}>
                    <h4 className="text-warning" style={{ fontSize: '0.88rem', margin: '0 0 0.5rem 0', fontWeight: 700 }}>🟡 座號異動 ({diffResult.updated.length})</h4>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.78rem' }}>
                      {diffResult.updated.map(s => (
                        <span key={s.name} style={{ padding: '0.2rem 0.5rem', backgroundColor: 'rgba(245, 158, 11, 0.15)', borderRadius: '6px' }}>
                          {s.name}: <span style={{ textDecoration: 'line-through', opacity: 0.7 }}>{s.oldSeat}</span> ➡️ <strong>{s.newSeat}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              
              {diffResult.added.length === 0 && diffResult.removed.length === 0 && diffResult.updated.length === 0 && (
                <div style={{ fontSize: '0.85rem', opacity: 0.7, fontStyle: 'italic', marginTop: '0.5rem' }}>名單完全沒有異動。</div>
              )}
            </div>
          )}

          {/* Simple Preview in Create Mode */}
          {!isEditing && parsedStudents.length > 0 && (
            <div style={{ marginBottom: '1.25rem' }}>
              <div className="text-success" style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                預覽：共解析到 {parsedStudents.length} 位學生
              </div>
              <div
                className="custom-scrollbar"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  maxHeight: '180px',
                  overflowY: 'auto',
                  fontSize: '0.85rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                  gap: '0.5rem',
                }}
              >
                {parsedStudents.map((s, i) => (
                  <div key={i} style={{ display: 'flex', gap: '0.45rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.25rem' }}>
                    <span style={{ opacity: 0.65, width: '1.5rem' }}>{s.seatNumber}</span>
                    <span style={{ fontWeight: 700 }}>{s.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-3 justify-end" style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem', flexWrap: 'wrap' }}>
            <button onClick={handleCancelForm} className="btn btn-secondary" style={{ minHeight: '40px' }} disabled={saving}>
              取消
            </button>
            <button onClick={handleSave} className="btn btn-primary" style={{ minHeight: '40px' }} disabled={saving || isLoadingRoster || parsedStudents.length === 0}>
              {saving ? '儲存中...' : (isEditing ? '確認儲存變更' : '確認建立班級')}
            </button>
          </div>
        </div>
      )}

      {/* Class List */}
      {!showForm && classes.length === 0 && !isWelcome && (
        <div className="text-center py-12 opacity-50 card">
          目前沒有任何班級，請點擊上方按鈕建立。
        </div>
      )}

      {!showForm && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {classes.map(cls => (
            <div 
              key={cls.id} 
              className="card flex flex-col justify-between group transition-all duration-200 hover:border-primary/50 hover:shadow-lg"
              style={{
                backgroundColor: 'var(--secondary)',
                border: '1px solid var(--border)',
                borderRadius: '14px',
                padding: '1.25rem',
                gap: '1rem',
              }}
            >
              <div>
                <div 
                  className="flex justify-between items-start mb-3"
                  style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}
                >
                  <div className="flex items-center gap-3" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div 
                      style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(59, 130, 246, 0.12)',
                        color: 'var(--primary-text)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                      className="group-hover:scale-105 transition-transform"
                    >
                      <Users size={22} />
                    </div>
                    <div>
                      <h3 className="m-0 font-bold" style={{ fontSize: '1.25rem', letterSpacing: '-0.01em', color: 'var(--foreground)' }}>
                        {cls.name}
                      </h3>
                      <p className="text-xs opacity-60 m-0 mt-0.5">
                        建立於 {new Date(cls.createdAt).toLocaleDateString('zh-TW')}
                      </p>
                    </div>
                  </div>
                  <span 
                    style={{
                      backgroundColor: 'rgba(59, 130, 246, 0.14)',
                      color: 'var(--primary-text)',
                      border: '1px solid rgba(59, 130, 246, 0.3)',
                      borderRadius: '9999px',
                      padding: '0.25rem 0.75rem',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      alignSelf: 'flex-start',
                      lineHeight: 1.4,
                      height: 'fit-content',
                      flexShrink: 0,
                    }}
                  >
                    {cls._count.students} 位學生
                  </span>
                </div>

                <div 
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    padding: '0.6rem 0.75rem',
                    fontSize: '0.82rem',
                    color: 'var(--foreground)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ opacity: 0.75 }}>名冊建置狀態</span>
                  <span style={{ fontWeight: 600, color: 'var(--success-text)' }}>已就緒 ({cls._count.students} 人)</span>
                </div>
              </div>

              {/* Action Buttons: Always visible */}
              <div 
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '0.75rem',
                  marginTop: '0.25rem',
                }}
              >
                <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
                  <button 
                    onClick={() => handleEditClick(cls)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.45rem 0.75rem',
                      minHeight: '36px',
                      borderRadius: '7px',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      backgroundColor: 'rgba(59, 130, 246, 0.14)',
                      color: 'var(--primary-text)',
                      border: '1px solid rgba(59, 130, 246, 0.3)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      whiteSpace: 'nowrap',
                    }}
                    title="編輯班級與名單"
                  >
                    <Pencil size={14} />
                    <span>編輯名冊</span>
                  </button>
                  <button 
                    onClick={(e) => handleDownloadClassRoster(e, cls)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.45rem 0.7rem',
                      minHeight: '36px',
                      borderRadius: '7px',
                      fontSize: '0.82rem',
                      backgroundColor: 'var(--surface-pill)',
                      color: 'var(--foreground)',
                      border: '1px solid var(--border)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      whiteSpace: 'nowrap',
                    }}
                    title="匯出此班級名單 Excel"
                  >
                    <Download size={14} />
                    <span>匯出</span>
                  </button>
                </div>

                <button 
                  onClick={() => handleDelete(cls.id)}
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
                  }}
                  title="刪除班級"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ClassManagement() {
  return (
    <Suspense fallback={<div className="container py-12 text-center">載入中...</div>}>
      <ClassManagementContent />
    </Suspense>
  );
}
