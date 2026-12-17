import React, { useState } from 'react';
import type { ERPContract } from '../../types/erp';
import { fetchPortalOrderProgress, type PortalProgress } from '../../lib/portalProgressApi';
import { PortalSampleConfirm } from './PortalSampleConfirm';
import { SAMPLE_STATUS_LABELS, SHIPMENT_STATUS_LABELS, type SampleStatus, type ShipmentStatus } from '../../utils/orderFulfillment';
import { toIsoDay, isoToVi, vietnamTodayIso } from '../../utils/receivables';

/**
 * Tiến độ dự án / đơn cho khách (chỉ đọc). Lưu đồ V10.03: P.KD "trao đổi thông tin hiện trạng đến khách hàng",
 * "thông báo, trao đổi thông tin hàng hóa tới KH".
 * - Mốc nghiên cứu và biên bản nghiệm thu/bàn giao: có sẵn trên hợp đồng khách đã đọc được.
 * - Mốc kế hoạch, hàng mẫu, lô, lô hàng: hàm máy chủ getPortalOrderProgress (kiểm viewerEmails như hợp đồng).
 */
const RESEARCH_STATUS: Record<string, string> = { DANG_LAM: 'Đang thực hiện', DA_NGHIEM_THU: 'Đã nghiệm thu' };

function dayText(value: string): string {
  const iso = toIsoDay(value);
  return iso ? isoToVi(iso) : value || '—';
}

function milestoneState(dueDate: string, today: string): { label: string; tone: string } {
  const due = toIsoDay(dueDate);
  if (!due) return { label: 'Chưa có hạn', tone: 'bg-slate-100 text-slate-600' };
  if (due < today) return { label: 'Đã qua mốc', tone: 'bg-slate-200 text-slate-700' };
  return { label: 'Sắp tới', tone: 'bg-blue-100 text-blue-800' };
}

export function PortalOrderProgress({ contract }: { contract: ERPContract }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<PortalProgress | null>(null);
  const today = vietnamTodayIso();
  const research = contract.researchMilestones || [];
  const acceptances = contract.acceptances || [];

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchPortalOrderProgress(contract.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được tiến độ đơn.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="border-t border-slate-100 pt-2 text-xs">
      <button
        type="button"
        className="font-bold text-blue-700 underline"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !data && !loading) void load();
        }}
      >
        {open ? 'Ẩn tiến độ dự án / đơn hàng' : 'Xem tiến độ dự án / đơn hàng'}
      </button>
      {open && (
        <div className="mt-2 space-y-3 rounded-xl bg-slate-50 p-3 text-slate-700">
          {research.length > 0 && (
            <section>
              <h5 className="font-bold text-slate-900">Mốc nghiên cứu phát triển</h5>
              <ul className="mt-1 space-y-1">
                {research.map((m) => (
                  <li key={m.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      {m.title}
                      {m.deliverable ? <span className="text-slate-500"> — {m.deliverable}</span> : null}
                    </span>
                    <span className="text-slate-500">
                      Hạn {dayText(m.dueDate)} · <strong>{RESEARCH_STATUS[m.status] || m.status}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {loading && <p className="text-slate-500">Đang tải tiến độ…</p>}
          {error && (
            <p className="rounded-lg bg-amber-50 p-2 text-amber-900">
              {error}{' '}
              <button type="button" className="font-bold underline" onClick={() => void load()}>
                Thử lại
              </button>
            </p>
          )}

          {data && (
            <>
              {data.sample && data.sample.required && (
                <p>
                  Hàng mẫu: <strong>{SAMPLE_STATUS_LABELS[data.sample.status as SampleStatus] || 'Chưa bắt đầu'}</strong>
                  {data.sample.decision && (
                    <span className="text-slate-500">
                      {' '}· Ý kiến {data.sample.confirmedByCustomer ? 'của anh/chị' : 'khách (MIG ghi nhận)'}:{' '}
                      {data.sample.decision === 'APPROVED' ? 'đồng ý' : 'không đồng ý'}
                      {data.sample.note ? ` — ${data.sample.note}` : ''}
                      {data.sample.confirmedAt ? ` (${dayText(data.sample.confirmedAt)})` : ''}
                    </span>
                  )}
                </p>
              )}
              {data.sample?.awaitingCustomer && data.sample.id && (
                <PortalSampleConfirm contractId={contract.id} sampleId={data.sample.id} onDone={() => void load()} />
              )}
              {data.plans.map((plan) => (
                <section key={plan.code}>
                  <h5 className="font-bold text-slate-900">
                    {plan.planKind === 'SAN_XUAT' ? 'Kế hoạch sản xuất' : 'Kế hoạch thực hiện'} {plan.code}
                  </h5>
                  {plan.milestones.length === 0 ? (
                    <p className="text-slate-500">Chưa có mốc.</p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {plan.milestones.map((m, index) => {
                        const state = milestoneState(m.dueDate, today);
                        return (
                          <li key={`${m.title}-${index}`} className="flex flex-wrap items-center justify-between gap-2">
                            <span>{m.title}</span>
                            <span className="flex items-center gap-2 text-slate-500">
                              {dayText(m.startDate)} → {dayText(m.dueDate)}
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${state.tone}`}>{state.label}</span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              ))}
              {data.plans.length === 0 && <p className="text-slate-500">Kế hoạch thực hiện chưa được duyệt.</p>}

              <section>
                <h5 className="font-bold text-slate-900">Lô hàng</h5>
                {data.lots.length === 0 ? (
                  <p className="text-slate-500">Chưa có lô nghiệm thu.</p>
                ) : (
                  <table className="mt-1 w-full text-left">
                    <thead className="text-slate-500">
                      <tr>
                        <th className="py-1">Lô</th>
                        <th>Số lượng đạt</th>
                        <th>Chất lượng</th>
                        <th>Giao hàng</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.lots.map((lot) => {
                        const shipment = data.shipments.find((s) => s.lotCode === lot.lotCode);
                        return (
                          <tr key={lot.lotCode} className="border-t border-slate-200">
                            <td className="py-1 font-mono">{lot.lotCode}</td>
                            <td>{lot.quantityAccepted.toLocaleString('vi-VN')}</td>
                            <td>{lot.qualityApproved ? 'Đã duyệt chất lượng' : 'Đang kiểm tra'}</td>
                            <td>
                              {shipment
                                ? `${SHIPMENT_STATUS_LABELS[shipment.status as ShipmentStatus] || shipment.status}${
                                    shipment.deliveredDate
                                      ? ` ngày ${dayText(shipment.deliveredDate)}`
                                      : shipment.shipDate
                                      ? ` ngày ${dayText(shipment.shipDate)}`
                                      : ''
                                  }${shipment.bookingNo ? ` · vận đơn ${shipment.bookingNo}` : ''}`
                                : lot.shipped
                                ? 'Đang chuẩn bị giao'
                                : 'Chưa giao'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </section>
            </>
          )}

          {acceptances.length > 0 && (
            <section>
              <h5 className="font-bold text-slate-900">Biên bản nghiệm thu / bàn giao</h5>
              <ul className="mt-1 space-y-1">
                {acceptances.map((a) => (
                  <li key={a.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      {a.type === 'HANDOVER' ? 'Bàn giao' : 'Nghiệm thu'} đợt {a.batchNumber} ({a.code})
                    </span>
                    <span className="text-slate-500">
                      {a.date} · <strong>{a.status === 'SIGNED' ? 'Đã ký' : 'Chờ ký'}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
