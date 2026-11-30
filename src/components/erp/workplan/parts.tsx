import React from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import type { PlanWarning, RiskLevel, TaskStatus } from '../../../utils/workPlan';

export const field = 'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none';
export const btn = 'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50';
export const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;
export const btnGhost = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

export const Card: React.FC<{ title?: string; hint?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ title, hint, right, children }) => (
  <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    {(title || right) && (
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          {title && <h3 className="text-sm font-bold text-slate-800">{title}</h3>}
          {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
        </div>
        {right}
      </div>
    )}
    {children}
  </section>
);

export const Warnings: React.FC<{ items: PlanWarning[] }> = ({ items }) => {
  if (!items.length) return null;
  return (
    <ul className="space-y-1">
      {items.map((w, i) => (
        <li
          key={`${w.text}-${i}`}
          className={`flex items-start gap-2 rounded-lg px-3 py-1.5 text-xs ${w.level === 'alert' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}
        >
          {w.level === 'alert' ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>{w.text}</span>
        </li>
      ))}
    </ul>
  );
};

const STATUS_STYLE: Record<TaskStatus, string> = {
  OPEN: 'bg-slate-100 text-slate-600',
  DONE: 'bg-emerald-100 text-emerald-800',
  PARTIAL: 'bg-amber-100 text-amber-800',
  NOT_DONE: 'bg-red-100 text-red-700',
};
const STATUS_TEXT: Record<TaskStatus, string> = { OPEN: 'Đang làm', DONE: 'Hoàn thành', PARTIAL: 'Một phần', NOT_DONE: 'Chưa làm' };

export const StatusBadge: React.FC<{ status: TaskStatus }> = ({ status }) => (
  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[status]}`}>{STATUS_TEXT[status]}</span>
);

export const RISK_STYLE: Record<RiskLevel, string> = {
  XANH: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  VANG: 'bg-amber-100 text-amber-900 border-amber-200',
  DO: 'bg-red-100 text-red-800 border-red-200',
};
export const RISK_SHORT: Record<RiskLevel, string> = { XANH: 'Xanh', VANG: 'Vàng', DO: 'Đỏ' };

export const LoadBar: React.FC<{ value: number; limit: number; capacity: number; label: string }> = ({ value, limit, capacity, label }) => {
  const pct = capacity > 0 ? Math.min(100, (value / capacity) * 100) : value > 0 ? 100 : 0;
  const over = value > limit;
  return (
    <div className="min-w-0">
      <div className="flex justify-between text-[10px] text-slate-500">
        <span className="truncate">{label}</span>
        <span className={over ? 'font-semibold text-red-600' : ''}>{fmtHours(value)}/{fmtHours(capacity)}</span>
      </div>
      <div className="relative mt-0.5 h-1.5 rounded-full bg-slate-100">
        <div className={`h-1.5 rounded-full ${over ? 'bg-red-500' : 'bg-indigo-500'}`} style={{ width: `${pct}%` }} />
        {capacity > 0 && <div className="absolute top-[-2px] h-2.5 w-px bg-slate-500" style={{ left: `${(limit / capacity) * 100}%` }} />}
      </div>
    </div>
  );
};

export function fmtHours(n: number): string {
  return `${String(Math.round(n * 10) / 10).replace('.', ',')}h`;
}

export function fmtDate(d: string): string {
  return d ? d.split('-').reverse().join('/') : '';
}

export function fmtTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getHours())}:${two(d.getMinutes())} ${two(d.getDate())}/${two(d.getMonth() + 1)}`;
}

/** Chỉ hiện liên kết http(s); chuỗi khác hiện dạng chữ để tránh javascript: URL. */
export const SafeLink: React.FC<{ href: string }> = ({ href }) => (
  /^https?:\/\//i.test(href.trim())
    ? <a className="break-all text-indigo-600 underline" href={href.trim()} target="_blank" rel="noreferrer noopener">{href}</a>
    : <span className="break-all">{href}</span>
);
