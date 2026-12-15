import React from 'react';

export const inputCls = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
export const primaryBtn = 'rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50';
export const ghostBtn = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50';

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-xs">
      <span className="font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}

export function Pill({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{children}</span>;
}
