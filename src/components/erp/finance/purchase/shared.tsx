import React, { useState } from 'react';
import { periodBounds, periodLabel } from '../../../../accounting/bankLedger';
import type { StoredJournalDoc } from '../../../../accounting/generalLedger';
import type { ChartAccount, CompanyEntity, DateRange, PeriodMode } from '../../../../accounting/types';

export type Toast = (msg: string, type?: 'success' | 'info' | 'error') => void;
export type SaveEntry = (entry: { id: string } & Record<string, unknown>) => Promise<void>;

/** Phần chung mọi màn con của tab Mua hàng, phải trả. */
export interface PurchaseProps {
  entries: readonly StoredJournalDoc[];
  entity: CompanyEntity;
  todayIso: string;
  mayPrepare: boolean;
  mayApprove: boolean;
  actorName: string;
  onSave: SaveEntry;
  onShowToast: Toast;
}

export const cls = 'p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs';
export const btn = 'px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold disabled:opacity-50';
export const btnDark = 'px-3 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50';
export const btnGreen = 'px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-50';
export const vnd = (n: number) => n.toLocaleString('vi-VN');
export const dash = (n: number) => (n ? vnd(n) : '-');

export function usePurchasePeriod(todayIso: string): { mode: PeriodMode; range: DateRange | null; label: string; controls: React.ReactNode } {
  const [mode, setMode] = useState<PeriodMode>('month');
  const [year, setYear] = useState(Number(todayIso.slice(0, 4)));
  const [month, setMonth] = useState(Number(todayIso.slice(5, 7)));
  const [quarter, setQuarter] = useState(Math.floor((Number(todayIso.slice(5, 7)) - 1) / 3) + 1);
  const range = periodBounds({ mode, year, month, quarter, customFrom: '', customTo: '' });
  const label = range ? periodLabel(mode, range, month, quarter) : '';
  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <select value={mode} onChange={(e) => setMode(e.target.value as PeriodMode)} className={cls} aria-label="Loại kỳ">
        <option value="month">Tháng</option>
        <option value="quarter">Quý</option>
        <option value="year">Năm</option>
      </select>
      {mode === 'month' && (
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={cls} aria-label="Tháng">
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              Tháng {i + 1}
            </option>
          ))}
        </select>
      )}
      {mode === 'quarter' && (
        <select value={quarter} onChange={(e) => setQuarter(Number(e.target.value))} className={cls} aria-label="Quý">
          {[1, 2, 3, 4].map((q) => (
            <option key={q} value={q}>
              Quý {q}
            </option>
          ))}
        </select>
      )}
      <input type="number" value={year} min={2000} max={2100} onChange={(e) => setYear(Number(e.target.value))} className={`${cls} w-20`} aria-label="Năm" />
    </div>
  );
  return { mode, range, label, controls };
}

/** Ô số tiền: gõ số, hiện dấu chấm ngăn hàng nghìn. */
export function MoneyInput({ value, onValue, label, className = '' }: { value: number; onValue: (n: number) => void; label: string; className?: string }) {
  return (
    <input
      inputMode="numeric"
      aria-label={label}
      value={value ? vnd(value) : ''}
      placeholder="0"
      onChange={(e) => onValue(Number(e.target.value.replace(/\D/g, '').slice(0, 15)) || 0)}
      className={`${cls} text-right font-mono ${className}`}
    />
  );
}

export function AccountPicker({ value, onValue, accounts, label, allow, className = '' }: { value: string; onValue: (code: string) => void; accounts: readonly ChartAccount[]; label: string; allow: (code: string) => boolean; className?: string }) {
  const choices = accounts.filter((a) => allow(a.code));
  return (
    <select aria-label={label} value={value} onChange={(e) => onValue(e.target.value)} className={`${cls} ${className}`}>
      <option value="">Chọn tài khoản</option>
      {value && !choices.some((a) => a.code === value) && <option value={value}>{value} không dùng được ở đây</option>}
      {choices.map((a) => (
        <option key={a.code} value={a.code}>
          {a.code} {a.name}
        </option>
      ))}
    </select>
  );
}

export function Notice({ tone = 'amber', children }: { tone?: 'amber' | 'red' | 'slate' | 'green'; children: React.ReactNode }) {
  const tones = {
    amber: 'border-amber-200 bg-amber-50 text-amber-950',
    red: 'border-red-200 bg-red-50 text-red-900',
    slate: 'border-slate-200 bg-slate-50 text-slate-700',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-900'
  };
  return (
    <div role={tone === 'red' ? 'alert' : 'note'} className={`rounded-lg border px-3 py-2 ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function Stat({ label, value, tone = '' }: { label: string; value: number; tone?: string }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-3 ${tone}`}>
      <div className="text-[11px] text-slate-600">{label}</div>
      <div className="font-mono text-sm font-bold">{vnd(value)} đ</div>
    </div>
  );
}

/** Nút cần ghi lý do trước khi làm (từ chối, hủy ghi sổ). */
export function ReasonButton({ label, hint, busy, onConfirm }: { label: string; hint?: string; busy: boolean; onConfirm: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) {
    return (
      <button type="button" disabled={busy} onClick={() => setOpen(true)} className="px-2 py-1 rounded-lg border border-slate-300 bg-white">
        {label}
      </button>
    );
  }
  return (
    <div className="w-full space-y-1 rounded-lg border border-slate-300 bg-slate-50 p-2">
      <label className="block font-semibold">
        Lý do {label.toLowerCase()}
        <input value={reason} onChange={(e) => setReason(e.target.value)} className={`${cls} mt-1 w-full bg-white`} maxLength={500} />
      </label>
      {hint && <p className="text-slate-600">{hint}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="px-2 py-1 rounded-lg border border-slate-300 bg-white">
          Quay lại
        </button>
        <button type="button" disabled={busy || reason.trim().length < 3} title={reason.trim().length < 3 ? 'Ghi lý do trước' : undefined} onClick={() => onConfirm(reason.trim())} className="px-2 py-1 rounded-lg bg-red-700 text-white font-bold disabled:opacity-50">
          {label}
        </button>
      </div>
    </div>
  );
}
