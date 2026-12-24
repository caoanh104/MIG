import React, { useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { approvedCredits } from '../../../utils/afterSale';
import { isDeptMember } from '../../../utils/extraDepartments';
import {
  REMINDER_LABELS,
  agingReport,
  isoToVi,
  receivableReminders,
  remindersForViewer,
  vietnamTodayIso
} from '../../../utils/receivables';

/**
 * Nhắc nợ trong ứng dụng (lưu đồ V10.03 giai đoạn VIII.1 / IX.1 "Yêu cầu thanh toán", IX / X "công nợ hai bên").
 * Tính trên trình duyệt lúc mở màn hình, không gửi thông báo ra ngoài, không chạy định kỳ.
 * Kế toán, Ban TGĐ, Trưởng phòng KD thấy mọi khoản; nhân sự KD thấy khoản của khách mình phụ trách.
 */
function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

export function ReceivableReminderBanner({ selectedEntity, asOf, soonDays = 7 }: { selectedEntity: string; asOf?: string; soonDays?: number }) {
  const { contracts, payments, approvals, customers, deploymentHandovers, currentUser } = useERP();
  const [open, setOpen] = useState(false);
  const day = asOf || vietnamTodayIso();

  const reminders = useMemo(() => {
    const report = agingReport({
      asOf: day,
      contracts: contracts.filter((c) => selectedEntity === 'ALL' || c.entity === selectedEntity),
      payments,
      credits: approvedCredits(approvals as unknown as Array<Record<string, unknown>>),
      customers,
      handovers: deploymentHandovers
    });
    return remindersForViewer(receivableReminders(report, soonDays), currentUser, isDeptMember(currentUser, 'PHONG_KINH_DOANH'));
  }, [day, contracts, payments, approvals, customers, deploymentHandovers, currentUser, selectedEntity, soonDays]);

  if (reminders.length === 0) return null;
  const overdue = reminders.filter((r) => r.level === 'OVERDUE');
  const dueSoon = reminders.length - overdue.length;
  const overdueSum = overdue.reduce((s, r) => s + r.remaining, 0);

  return (
    <div className={`rounded-xl border p-3 text-xs ${overdue.length ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`} role="status">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>
          Nhắc nợ: {overdue.length} khoản quá hạn ({money(overdueSum)}), {dueSoon} khoản đến hạn trong {soonDays} ngày tới.
        </strong>
        <button type="button" className="font-bold underline" onClick={() => setOpen((v) => !v)}>
          {open ? 'Ẩn' : 'Xem chi tiết'}
        </button>
      </div>
      {open && (
        <ul className="mt-2 space-y-1">
          {reminders.slice(0, 50).map((r) => (
            <li key={r.key} className="flex flex-wrap justify-between gap-2">
              <span>
                <strong>{REMINDER_LABELS[r.level]}</strong>
                {r.level === 'OVERDUE' ? ` ${r.daysPastDue} ngày` : ''} · {r.contractCode} · {r.customerName} · {r.label}
              </span>
              <span>
                Hạn {isoToVi(r.dueDate)} · còn {money(r.remaining)}
                {r.salesOwner ? ` · KD: ${r.salesOwner}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
