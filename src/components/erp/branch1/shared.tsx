import React, { useState } from 'react';
import type { StatusEvent } from '../../../utils/qualityLifecycle';
import type { Branch1Record, Branch1User } from '../../../utils/branch1';
import { RejectReasonDialog } from '../RejectReasonDialog';

export const INPUT = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
export const BTN = 'rounded-lg px-2.5 py-1 text-xs font-bold disabled:opacity-60';
export const BTN_PRIMARY = `${BTN} bg-teal-600 text-white hover:bg-teal-700`;
export const BTN_DARK = `${BTN} bg-slate-800 text-white hover:bg-slate-900`;
export const BTN_OK = `${BTN} bg-emerald-600 text-white hover:bg-emerald-700`;
export const BTN_WARN = `${BTN} bg-amber-600 text-white hover:bg-amber-700`;
export const BTN_SOFT = `${BTN} bg-slate-200 text-slate-700 hover:bg-slate-300`;

/** Mọi tab dùng chung: người đang đăng nhập, lưu hồ sơ, báo lỗi, hồ sơ đã tải. */
export interface Branch1Ctx {
  user: Branch1User | null;
  actor: string;
  uid: () => string;
  entity: 'MIG' | 'MVN' | 'MSG';
  busy: boolean;
  records: Branch1Record[];
  /** Lưu một hồ sơ vào erp_ecn và ghi nhật ký. Trả false nếu lỗi (đã báo). */
  save: (record: Branch1Record, summary: string, action: string) => Promise<boolean>;
  toast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const Field: React.FC<{ label: string; hint?: string; className?: string; children: React.ReactNode }> = ({ label, hint, className, children }) => (
  <label className={`block space-y-1 ${className || ''}`}>
    <span className="text-[11px] font-semibold text-slate-600">{label}</span>
    {children}
    {hint && <span className="block text-[10px] text-slate-500">{hint}</span>}
  </label>
);

export const Pill: React.FC<{ tone?: 'slate' | 'amber' | 'blue' | 'emerald' | 'rose' | 'teal'; children: React.ReactNode }> = ({ tone = 'slate', children }) => {
  const tones: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-700',
    amber: 'bg-amber-100 text-amber-800',
    blue: 'bg-blue-100 text-blue-800',
    emerald: 'bg-emerald-100 text-emerald-800',
    rose: 'bg-rose-100 text-rose-800',
    teal: 'bg-teal-100 text-teal-800'
  };
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${tones[tone]}`}>{children}</span>;
};

export const Stat: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
    <div className="text-[10px] font-bold uppercase text-slate-500">{label}</div>
    <div className="text-sm font-bold text-slate-900">{value}</div>
  </div>
);

const STATUS_TEXT: Record<string, string> = {
  DRAFT: 'Nháp',
  PENDING_APPROVAL: 'Chờ duyệt / đã chuyển',
  APPROVED: 'Đã duyệt / chốt',
  REJECTED: 'Trả lại'
};

/** Lịch sử: đổi trạng thái + nhật ký phụ (trạng thái hợp tác, lộ trình), theo thời gian. */
export const Timeline: React.FC<{ history?: StatusEvent[]; extra?: StatusEvent[]; label?: (code: string) => string }> = ({ history = [], extra = [], label }) => {
  const rows = [
    ...history.map((e) => ({ ...e, text: `${e.from ? `${STATUS_TEXT[e.from] || e.from} → ` : ''}${STATUS_TEXT[e.to] || e.to}` })),
    ...extra.map((e) => ({ ...e, text: `${label ? label(e.from) : e.from} → ${label ? label(e.to) : e.to}` }))
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (rows.length === 0) return null;
  return (
    <details className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
      <summary className="cursor-pointer font-semibold">Lịch sử ({rows.length})</summary>
      <ol className="mt-1 space-y-0.5">
        {rows.map((e, i) => (
          <li key={`${e.at}-${i}`}>
            {new Date(e.at).toLocaleString('vi-VN')} · {e.by}: {e.text}
            {e.comment ? ` — ${e.comment}` : ''}
          </li>
        ))}
      </ol>
    </details>
  );
};

export const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '—');

/** Hộp nhập lý do / ghi chú bắt buộc dùng chung (trả lại, từ chối, tạm dừng, phiên bản phát hành…). */
export function useAskText() {
  const [ask, setAsk] = useState<null | {
    title: string;
    message: string;
    fieldLabel: string;
    confirmLabel: string;
    run: (value: string) => void;
  }>(null);
  const dialog = (busy: boolean) => (
    <RejectReasonDialog
      open={!!ask}
      title={ask?.title || ''}
      message={ask?.message || ''}
      fieldLabel={ask?.fieldLabel}
      confirmLabel={ask?.confirmLabel}
      busy={busy}
      onClose={() => setAsk(null)}
      onConfirm={(value) => {
        const current = ask;
        setAsk(null);
        current?.run(value);
      }}
    />
  );
  return { askText: setAsk, dialog };
}

export const EmptyNote: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="text-xs text-slate-500">{children}</p>;
