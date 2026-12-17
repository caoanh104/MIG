import React from 'react';
import type { Who } from '../../../../functions/src/orderFlow';
import type { DeptWriteInput } from '../../../lib/orderDeptApi';

export type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;
export type Run = (input: DeptWriteInput, ok: string) => Promise<boolean>;

export interface DeptContract {
  id: string;
  code: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  status?: string;
  partnerName?: string;
}

export interface SectionProps {
  contract: DeptContract;
  who: Who;
  busy: boolean;
  run: Run;
  onToast: Toast;
}

export const input = 'w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs';
export const primary = 'rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40';
export const ghost = 'rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40';
export const danger = 'rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-40';

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-0.5">
      <span className="text-[11px] font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}

export function Block({ title, step, children }: { title: string; step: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="text-xs font-bold text-slate-900">
        {title} <span className="font-normal text-slate-500">· {step}</span>
      </h5>
      {children}
    </section>
  );
}

export function Badge({ text, tone = 'slate' }: { text: string; tone?: 'slate' | 'amber' | 'emerald' | 'rose' | 'indigo' }) {
  const map = {
    slate: 'bg-slate-100 text-slate-700',
    amber: 'bg-amber-100 text-amber-800',
    emerald: 'bg-emerald-100 text-emerald-800',
    rose: 'bg-rose-100 text-rose-800',
    indigo: 'bg-indigo-100 text-indigo-800'
  } as const;
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${map[tone]}`}>{text}</span>;
}

export function toneOf(status: string): 'slate' | 'amber' | 'emerald' | 'rose' | 'indigo' {
  if (['OK', 'ARCHIVED', 'APPROVED', 'DONE', 'K', 'H', 'X', 'L', 'T'].includes(status)) return 'emerald';
  if (['FIX', 'RETURNED', 'REJECTED', 'CANCELLED', 'R'].includes(status)) return 'rose';
  if (['REQUESTED', 'HANDED', 'SUBMITTED', 'C', 'W', 'P'].includes(status)) return 'amber';
  if (['IMPLEMENTING', 'A', 'M'].includes(status)) return 'indigo';
  return 'slate';
}
