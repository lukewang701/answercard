'use client';

import { useState, useEffect, useRef } from 'react';
import { Calendar, Clock, X, Check } from 'lucide-react';

interface DateTimePickerProps {
  label: string;
  value: string; // "YYYY-MM-DDTHH:mm" or ""
  onChange: (value: string) => void;
  icon?: React.ReactNode;
  large?: boolean;
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function parseValue(value: string) {
  if (!value) return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
  };
}

function formatDisplay(value: string) {
  const p = parseValue(value);
  if (!p) return '未設定';
  return `${p.year}/${pad(p.month)}/${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

const INPUT_STYLE: React.CSSProperties = {
  padding: '0.6rem 0.8rem',
  borderRadius: '8px',
  border: '1px solid var(--border)',
  background: 'var(--secondary)',
  color: 'var(--foreground)',
  fontSize: '1.1rem',
  cursor: 'pointer',
  width: '100%',
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

function getInitialParts(value: string) {
  const p = parseValue(value);
  if (p) return p;
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: now.getHours(),
    minute: now.getMinutes(),
  };
}

export function DateTimePicker({ label, value, onChange, icon, large = false }: DateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState(() => getInitialParts(value));
  const { year, month, day, hour, minute } = parts;

  // Sync state when value prop changes externally
  useEffect(() => {
    const p = parseValue(value);
    if (p) {
      setParts(p);
    }
  }, [value]);

  const handleOpen = () => {
    setParts(getInitialParts(value));
    setOpen(true);
  };

  const handleConfirm = () => {
    const clampedDay = Math.min(day, daysInMonth(year, month));
    const d = new Date(year, month - 1, clampedDay, hour, minute);
    onChange(d.toISOString());
    setOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setOpen(false);
  };

  const isSet = !!value;

  return (
    <>
      {/* Trigger button */}
      <button
        type="button"
        onClick={handleOpen}
        className="datetime-picker-trigger"
        style={{
          display: 'flex', alignItems: 'center', gap: large ? '0.5rem' : '0.35rem',
          padding: large ? '0.45rem 0.85rem' : '0.2rem 0.55rem', borderRadius: large ? '8px' : '6px',
          border: '1px solid var(--border)',
          background: isSet ? 'var(--primary)' : 'var(--secondary)',
          color: isSet ? 'white' : 'var(--foreground)',
          fontSize: large ? '1.15rem' : '0.72rem', cursor: 'pointer', whiteSpace: 'nowrap',
          transition: 'all 0.15s',
          boxShadow: isSet ? 'var(--shadow-sm)' : 'none',
        }}
      >
        {icon ?? <Clock size={large ? 18 : 12} style={{ flexShrink: 0 }} />}
        <span style={{ fontWeight: isSet ? 700 : 500 }}>
          {label}：{formatDisplay(value)}
        </span>
      </button>

      {/* Modal overlay */}
      {open && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div className="datetime-picker-modal">
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <span style={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Calendar size={16} style={{ color: 'var(--primary)' }} />
                設定{label}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--foreground)', opacity: 0.65, padding: '0.35rem', minWidth: '36px', minHeight: '36px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Date row */}
            <div style={{ marginBottom: '1.25rem' }}>
              <div style={{ fontSize: '0.85rem', opacity: 0.7, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Calendar size={14} /> 日期
              </div>
              <input 
                type="date"
                value={`${year}-${pad(month)}-${pad(day)}`}
                onChange={e => {
                  if (!e.target.value) return;
                  const d = new Date(e.target.value);
                  if (!isNaN(d.getTime())) {
                    const nextYear = d.getFullYear();
                    const nextMonth = d.getMonth() + 1;
                    const nextDay = Math.min(d.getDate(), daysInMonth(nextYear, nextMonth));
                    setParts(prev => ({ ...prev, year: nextYear, month: nextMonth, day: nextDay }));
                  }
                }}
                style={INPUT_STYLE}
              />
            </div>

            {/* Time row */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ fontSize: '0.85rem', opacity: 0.7, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={14} /> 時間
              </div>
              <input 
                type="time"
                value={`${pad(hour)}:${pad(minute)}`}
                onChange={e => {
                  if (!e.target.value) return;
                  const [h, m] = e.target.value.split(':');
                  if (h !== undefined && m !== undefined) {
                    setParts(prev => ({ ...prev, hour: Number(h), minute: Number(m) }));
                  }
                }}
                style={INPUT_STYLE}
              />
            </div>

            {/* Preview */}
            <div style={{ background: 'var(--primary)', color: '#ffffff', borderRadius: '8px', padding: '0.6rem 1rem', marginBottom: '1.25rem', textAlign: 'center', fontWeight: 700, fontSize: '1.1rem', letterSpacing: '0.05em' }}>
              {year}/{pad(month)}/{pad(Math.min(day, daysInMonth(year, month)))} {pad(hour)}:{pad(minute)}
            </div>

            {/* Buttons */}
            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={handleClear}
                style={{ flex: 1, padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--foreground)', opacity: 0.7, cursor: 'pointer', fontSize: '0.875rem' }}
              >
                清除
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                style={{ flex: 2, padding: '0.6rem', borderRadius: '8px', border: 'none', background: 'var(--primary)', color: 'white', fontWeight: 700, cursor: 'pointer', fontSize: '0.875rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
              >
                <Check size={15} /> 確認設定
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
