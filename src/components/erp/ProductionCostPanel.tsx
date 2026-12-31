import React, { useMemo, useRef, useState } from 'react';
import { Calculator } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { auth, saveErpDocument } from '../../lib/firebase';
import { openProductionCostExcel, uploadProductionCostFile } from '../../lib/productionCostFile';
import { ProductionRfqViewer } from './ProductionRfqFiles';
import { productionRfqFiles } from '../../utils/productionRfqFile';
import { useProductionCosts } from '../../hooks/useProductionCosts';
import type { ERPLead } from '../../types/erp';
import { orderTypeLabel } from '../../utils/salesProcess';
import {
  canEnterProductionCost,
  canEnterTechCost,
  costSourceOf,
  leadsAwaitingCost,
  PRODUCTION_COST_KIND,
  productionCostDocId,
  productionCostFor,
  productionCostIssue,
  techCostDocId,
  type CostSource,
  type ProductionCost
} from '../../utils/productionCost';
import {
  productionCostExcel,
  productionCostFileIssue,
  type ProductionCostAttachment
} from '../../utils/productionCostFile';

interface ProductionCostPanelProps {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  /** CONG_NGHE: Ban Công nghệ đánh giá khả thi và chi phí đầu vào (phân hệ 06, tham khảo).
   *  SAN_XUAT: Quản lý sản xuất gửi báo giá sản xuất (phân hệ 10, không bắt buộc). */
  source?: CostSource;
}

const TEXT: Record<CostSource, {
  title: string; intro: string; waiting: string; none: string; enter: string; costLabel: string; daysLabel: string;
  noteLabel: string; sentTitle: string; empty: string; who: string; saved: string; recordTitle: string; firstStep: string;
}> = {
  CONG_NGHE: {
    title: 'Đánh giá khả thi và chi phí đầu vào dự kiến',
    intro:
      'Ban Công nghệ / Trung tâm nghiên cứu PTSP có thể ghi đánh giá khả thi, chi phí đầu vào dự kiến và thời gian thực hiện. Kinh doanh vẫn trình duyệt nhận làm đơn khi chưa có đánh giá. Nếu đã có, phiếu phê duyệt kèm theo để tham khảo. Lập báo giá vẫn cần đánh giá này.',
    waiting: 'Cơ hội chờ đánh giá',
    none: 'Không có cơ hội nào đang chờ đánh giá.',
    enter: 'Đánh giá',
    costLabel: 'Chi phí đầu vào dự kiến (đồng)',
    daysLabel: 'Thời gian thực hiện dự kiến (ngày)',
    noteLabel: 'Đánh giá khả thi: tính năng, yêu cầu kỹ thuật, BOM, rủi ro',
    sentTitle: 'Đã gửi Kinh doanh',
    empty: 'Chưa có đánh giá nào.',
    who: 'Chỉ Ban Công nghệ, Trung tâm nghiên cứu PTSP hoặc Ban Tổng Giám đốc nhập đánh giá. Phòng khác chỉ xem.',
    saved: 'Đã gửi đánh giá khả thi và chi phí đầu vào',
    recordTitle: 'Đánh giá khả thi',
    firstStep: 'Đánh giá khả thi và chi phí đầu vào'
  },
  SAN_XUAT: {
    title: 'Báo giá sản xuất gửi Kinh doanh',
    intro:
      'Quản lý sản xuất gửi giá thành và thời gian sản xuất cho Kinh doanh khi đơn có sản xuất. Xem tài liệu yêu cầu báo giá do Kinh doanh gửi trên cơ hội. Không bắt buộc đủ tài liệu mới nhập giá. Kinh doanh lập báo giá sau khi có đánh giá của Ban Công nghệ (phân hệ 06).',
    waiting: 'Cơ hội chưa có báo giá sản xuất',
    none: 'Không có cơ hội nào chưa có báo giá sản xuất.',
    enter: 'Nhập giá thành',
    costLabel: 'Giá thành sản xuất (đồng)',
    daysLabel: 'Thời gian sản xuất (ngày)',
    noteLabel: 'Cách tính, điều kiện, rủi ro',
    sentTitle: 'Đã gửi Kinh doanh',
    empty: 'Chưa có giá thành nào.',
    who: 'Chỉ Quản lý sản xuất hoặc Ban Tổng Giám đốc nhập giá thành. Phòng khác chỉ xem.',
    saved: 'Đã gửi giá thành sản xuất',
    recordTitle: 'Giá thành sản xuất',
    firstStep: 'Nhập giá thành sản xuất'
  }
};

const vnd = (value: number) => `${Math.round(value).toLocaleString('vi-VN')} đ`;
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const legalOf = (entity: string | undefined): 'MIG' | 'MVN' | 'MSG' => (entity === 'MVN' || entity === 'MSG' ? entity : 'MIG');

/**
 * Chi phí đầu vào cho báo giá. Ban Công nghệ đánh giá ở phân hệ 06 (tham khảo khi duyệt nhận làm đơn,
 * bắt buộc trước khi lập báo giá). Quản lý sản xuất gửi báo giá sản xuất ở phân hệ 10 (không bắt buộc).
 */
const ProductionCostPanel: React.FC<ProductionCostPanelProps> = ({ onShowToast, source = 'SAN_XUAT' }) => {
  const { leads, currentUser } = useERP();
  const t = TEXT[source];
  const tech = source === 'CONG_NGHE';
  const feed = useProductionCosts(currentUser);
  const records = useMemo(() => feed.filter((item) => costSourceOf(item) === source), [feed, source]);
  // Bản vừa lưu, dùng cho tới khi danh sách đồng bộ lại.
  const [saved, setSaved] = useState<Record<string, ProductionCost>>({});
  const [leadId, setLeadId] = useState('');
  const [cost, setCost] = useState('');
  const [days, setDays] = useState('');
  const [note, setNote] = useState('');
  const [feasible, setFeasible] = useState(true);
  const [excel, setExcel] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const excelRef = useRef<HTMLInputElement>(null);

  const all = useMemo(() => {
    const byLead = new Map(records.map((item) => [item.leadId, item]));
    Object.values(saved).forEach((item) => byLead.set(item.leadId, item));
    return Array.from(byLead.values()).sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)));
  }, [records, saved]);
  const waiting = leadsAwaitingCost(leads, all, source);
  const selected: ERPLead | undefined = leads.find((lead) => lead.id === leadId);
  const keptExcel = !tech && selected ? productionCostExcel(productionCostFor(selected.id, all, source)) : null;
  const mayEnter = tech ? canEnterTechCost : canEnterProductionCost;
  const allowed = (lead: ERPLead | undefined) => mayEnter(currentUser, lead?.entity);
  const mayEnterAny = mayEnter(currentUser, currentUser?.entity === 'ALL' ? 'MIG' : currentUser?.entity);

  const clearExcel = () => {
    setExcel(null);
    if (excelRef.current) excelRef.current.value = '';
  };

  const pick = (lead: ERPLead) => {
    const existing = productionCostFor(lead.id, all, source);
    setLeadId(lead.id);
    setCost(existing ? String(existing.costVnd) : '');
    setDays(existing ? String(existing.leadTimeDays) : '');
    setNote(existing?.costNote || '');
    setFeasible(existing?.feasible !== false);
    clearExcel();
  };

  const chooseExcel = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] || null;
    if (!next) {
      setExcel(null);
      return;
    }
    const issue = productionCostFileIssue(next);
    if (issue) {
      event.target.value = '';
      setExcel(null);
      onShowToast(issue, 'error');
      return;
    }
    setExcel(next);
  };

  const openExcel = (recordId: string, file: ProductionCostAttachment, download: boolean) => {
    const popup = download ? null : window.open('', '_blank');
    if (popup) popup.opener = null;
    void openProductionCostExcel(recordId, file, download, popup).catch((error: unknown) => {
      popup?.close();
      onShowToast(error instanceof Error ? error.message : 'Không mở được tệp.', 'error');
    });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !currentUser) {
      onShowToast('Chọn cơ hội cần nhập.', 'error');
      return;
    }
    if (!allowed(selected)) {
      onShowToast(t.who, 'error');
      return;
    }
    const input = { costVnd: Number(cost), leadTimeDays: Number(days), costNote: note };
    const issue = productionCostIssue(input, source);
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    if (!tech && excel) {
      const fileIssue = productionCostFileIssue(excel);
      if (fileIssue) {
        onShowToast(fileIssue, 'error');
        return;
      }
    }
    const now = new Date().toISOString();
    const actor = currentUser.fullName || 'Nhân sự MIG';
    const uid = auth.currentUser?.uid || currentUser.id;
    const existing = productionCostFor(selected.id, all, source);
    const record: ProductionCost = {
      id: existing?.id || (tech ? techCostDocId(selected.id) : productionCostDocId(selected.id)),
      code: existing?.code || `${tech ? 'KT' : 'GT'}-${selected.code}`.slice(0, 64),
      recordKind: PRODUCTION_COST_KIND,
      costSource: source,
      ...(tech ? { feasible } : {}),
      title: `${t.recordTitle}: ${selected.title}`.slice(0, 300),
      productCode: existing?.productCode || '',
      description: (selected.productInterest || selected.title).slice(0, 4000),
      status: 'DRAFT',
      entity: legalOf(selected.entity),
      requestedBy: existing?.requestedBy || actor,
      requestedByUid: existing?.requestedByUid || uid,
      history: existing?.history || [{ at: now, by: actor, byUid: uid, from: '', to: 'DRAFT', comment: t.firstStep }],
      leadId: selected.id,
      leadCode: selected.code,
      customerName: selected.customerName,
      costVnd: Math.round(input.costVnd),
      leadTimeDays: input.leadTimeDays,
      costNote: note.trim(),
      sentAt: now,
      updatedAt: now
    };
    const kept = !tech ? productionCostExcel(existing) : null;
    if (kept) record.attachments = [kept];
    setBusy(true);
    try {
      await saveErpDocument('erp_ecn', record);
      let stored = record;
      if (!tech && excel) {
        try {
          const uploaded = await uploadProductionCostFile(record.id, excel);
          stored = { ...record, attachments: [uploaded] };
          await saveErpDocument('erp_ecn', stored);
        } catch (error) {
          setSaved((prev) => ({ ...prev, [record.leadId]: record }));
          const detail = error instanceof Error ? error.message : 'Không tải được tệp.';
          onShowToast(`Đã lưu giá thành của ${selected.code}, nhưng chưa đính kèm được tệp Excel. ${detail}`, 'error');
          return;
        }
      }
      setSaved((prev) => ({ ...prev, [stored.leadId]: stored }));
      onShowToast(`${t.saved} của ${selected.code} cho Kinh doanh.`, 'success');
      setLeadId('');
      setCost('');
      setDays('');
      setNote('');
      setFeasible(true);
      clearExcel();
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Calculator className="h-4 w-4 text-indigo-600" /> {t.title}
        </h3>
        <p className="text-xs text-slate-500">{t.intro}</p>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-700">{t.waiting} ({waiting.length})</div>
        {waiting.length === 0 ? (
          <p className="text-xs text-slate-500">{t.none}</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {waiting.map((lead) => (
              <li key={lead.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2">
                <span>
                  <strong>{lead.code}</strong> · {lead.customerName} · {lead.productInterest || lead.title}
                  <span className="ml-2 text-slate-500">
                    {orderTypeLabel(lead.orderType)} · dự kiến {vnd(lead.estimatedValue || 0)}
                    {!tech && productionRfqFiles(lead).length > 0 ? ` · ${productionRfqFiles(lead).length} tài liệu` : ''}
                  </span>
                </span>
                {allowed(lead) && (
                  <button type="button" onClick={() => pick(lead)} className="rounded-lg bg-indigo-600 px-3 py-1 font-bold text-white hover:bg-indigo-700">
                    {t.enter}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected && (
        <form onSubmit={submit} className="grid grid-cols-1 gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 md:grid-cols-4">
          <div className="text-xs md:col-span-4">
            Đang nhập cho <strong>{selected.code}</strong> · {selected.customerName} · {selected.productInterest || selected.title}
          </div>
          {tech && (
            <label className="flex items-center gap-2 text-xs md:col-span-4">
              <span className="font-bold">Kết luận:</span>
              <select aria-label="Kết luận khả thi" value={feasible ? 'yes' : 'no'} onChange={(event) => setFeasible(event.target.value === 'yes')} className="rounded-lg border border-slate-300 bg-white p-1.5 text-xs">
                <option value="yes">Khả thi</option>
                <option value="no">Không khả thi</option>
              </select>
            </label>
          )}
          <input aria-label={t.costLabel} placeholder={t.costLabel} type="number" min={1} value={cost} onChange={(event) => setCost(event.target.value)} className={inputClass} />
          <input aria-label={t.daysLabel} placeholder={t.daysLabel} type="number" min={1} value={days} onChange={(event) => setDays(event.target.value)} className={inputClass} />
          <input aria-label={t.noteLabel} placeholder={t.noteLabel} value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} />
          <button disabled={busy} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
            Gửi Kinh doanh
          </button>
          {!tech && selected && <ProductionRfqViewer lead={selected} onToast={onShowToast} />}
          {!tech && (
            <label className="text-xs text-slate-700 md:col-span-4">
              Tệp Excel tính giá (không bắt buộc, một file .xlsx, tối đa 10 MB). Khi sửa, để trống thì giữ tệp đã gửi.
              <input
                ref={excelRef}
                aria-label="Tệp Excel tính giá"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={chooseExcel}
                className="mt-1 block w-full text-xs"
              />
              {excel ? (
                <span className="mt-1 block text-slate-600">Sẽ gửi: {excel.name}</span>
              ) : keptExcel ? (
                <span className="mt-1 block text-slate-600">Giữ tệp hiện có: {keptExcel.name}</span>
              ) : null}
            </label>
          )}
        </form>
      )}

      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-700">{t.sentTitle} ({all.length})</div>
        {all.length === 0 ? (
          <p className="text-xs text-slate-500">{t.empty}</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {all.map((item) => {
              const lead = leads.find((entry) => entry.id === item.leadId);
              const excelFile = tech ? null : productionCostExcel(item);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <span>
                    <strong>{item.leadCode}</strong> · {item.customerName}
                    {tech && (item.feasible === false ? <strong className="text-red-700"> · không khả thi</strong> : ' · khả thi')}
                    {' · '}{tech ? 'chi phí đầu vào' : 'giá thành'} <strong>{vnd(item.costVnd)}</strong> · {item.leadTimeDays} ngày
                    {item.costNote ? ` · ${item.costNote}` : ''}
                    <span className="ml-2 text-slate-500">{item.requestedBy}</span>
                    {excelFile && (
                      <span className="ml-2">
                        · {excelFile.name}{' '}
                        <button type="button" className="font-bold text-indigo-700 underline" onClick={() => openExcel(item.id, excelFile, false)}>
                          Mở
                        </button>
                        {' · '}
                        <button type="button" className="font-bold text-indigo-700 underline" onClick={() => openExcel(item.id, excelFile, true)}>
                          Tải
                        </button>
                      </span>
                    )}
                  </span>
                  {lead && allowed(lead) && (
                    <button type="button" onClick={() => pick(lead)} className="font-bold underline">
                      Sửa
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {!mayEnterAny && <p className="text-xs text-slate-500">{t.who}</p>}
    </div>
  );
};

export default ProductionCostPanel;
