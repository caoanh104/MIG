import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { auth, saveErpDocument } from '../../lib/firebase';
import { useProductionCosts } from '../../hooks/useProductionCosts';
import type { ERPLead } from '../../types/erp';
import { orderTypeLabel } from '../../utils/salesProcess';
import {
  canEnterProductionCost,
  leadsAwaitingCost,
  PRODUCTION_COST_KIND,
  productionCostDocId,
  productionCostFor,
  productionCostIssue,
  type ProductionCost
} from '../../utils/productionCost';

interface ProductionCostPanelProps {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const vnd = (value: number) => `${Math.round(value).toLocaleString('vi-VN')} đ`;
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const legalOf = (entity: string | undefined): 'MIG' | 'MVN' | 'MSG' => (entity === 'MVN' || entity === 'MSG' ? entity : 'MIG');

/**
 * Quản lý sản xuất nhập giá thành sản xuất cho từng cơ hội, rồi Kinh doanh mới lập báo giá.
 * Hiện ở phân hệ 10 (Kế hoạch sản xuất).
 */
const ProductionCostPanel: React.FC<ProductionCostPanelProps> = ({ onShowToast }) => {
  const { leads, currentUser } = useERP();
  const records = useProductionCosts(currentUser);
  // Bản vừa lưu, dùng cho tới khi danh sách đồng bộ lại.
  const [saved, setSaved] = useState<Record<string, ProductionCost>>({});
  const [leadId, setLeadId] = useState('');
  const [cost, setCost] = useState('');
  const [days, setDays] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const all = useMemo(() => {
    const byLead = new Map(records.map((item) => [item.leadId, item]));
    Object.values(saved).forEach((item) => byLead.set(item.leadId, item));
    return Array.from(byLead.values()).sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)));
  }, [records, saved]);
  const waiting = leadsAwaitingCost(leads, all);
  const selected: ERPLead | undefined = leads.find((lead) => lead.id === leadId);
  const allowed = (lead: ERPLead | undefined) => canEnterProductionCost(currentUser, lead?.entity);
  const mayEnterAny = canEnterProductionCost(currentUser, currentUser?.entity === 'ALL' ? 'MIG' : currentUser?.entity);

  const pick = (lead: ERPLead) => {
    const existing = productionCostFor(lead.id, all);
    setLeadId(lead.id);
    setCost(existing ? String(existing.costVnd) : '');
    setDays(existing ? String(existing.leadTimeDays) : '');
    setNote(existing?.costNote || '');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !currentUser) {
      onShowToast('Chọn cơ hội cần nhập giá thành.', 'error');
      return;
    }
    if (!allowed(selected)) {
      onShowToast('Chỉ Quản lý sản xuất của đơn vị hoặc Ban Tổng Giám đốc nhập giá thành.', 'error');
      return;
    }
    const input = { costVnd: Number(cost), leadTimeDays: Number(days), costNote: note };
    const issue = productionCostIssue(input);
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    const now = new Date().toISOString();
    const actor = currentUser.fullName || 'Nhân sự MIG';
    const uid = auth.currentUser?.uid || currentUser.id;
    const existing = productionCostFor(selected.id, all);
    const record: ProductionCost = {
      id: existing?.id || productionCostDocId(selected.id),
      code: existing?.code || `GT-${selected.code}`.slice(0, 64),
      recordKind: PRODUCTION_COST_KIND,
      title: `Giá thành sản xuất: ${selected.title}`.slice(0, 300),
      productCode: existing?.productCode || '',
      description: (selected.productInterest || selected.title).slice(0, 4000),
      status: 'DRAFT',
      entity: legalOf(selected.entity),
      requestedBy: existing?.requestedBy || actor,
      requestedByUid: existing?.requestedByUid || uid,
      history: existing?.history || [{ at: now, by: actor, byUid: uid, from: '', to: 'DRAFT', comment: 'Nhập giá thành sản xuất' }],
      leadId: selected.id,
      leadCode: selected.code,
      customerName: selected.customerName,
      costVnd: Math.round(input.costVnd),
      leadTimeDays: input.leadTimeDays,
      costNote: note.trim(),
      sentAt: now,
      updatedAt: now
    };
    setBusy(true);
    try {
      await saveErpDocument('erp_ecn', record);
      setSaved((prev) => ({ ...prev, [record.leadId]: record }));
      onShowToast(`Đã gửi giá thành sản xuất của ${selected.code} cho Kinh doanh.`, 'success');
      setLeadId('');
      setCost('');
      setDays('');
      setNote('');
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được giá thành.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Calculator className="h-4 w-4 text-indigo-600" /> Giá thành sản xuất cho báo giá
        </h3>
        <p className="text-xs text-slate-500">
          Quản lý sản xuất nhập giá thành và thời gian sản xuất cho từng cơ hội. Có giá thành rồi Kinh doanh mới lập
          báo giá được.
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-700">Cơ hội chờ giá thành ({waiting.length})</div>
        {waiting.length === 0 ? (
          <p className="text-xs text-slate-500">Không có cơ hội nào đang chờ giá thành.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {waiting.map((lead) => (
              <li key={lead.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2">
                <span>
                  <strong>{lead.code}</strong> · {lead.customerName} · {lead.productInterest || lead.title}
                  <span className="ml-2 text-slate-500">
                    {orderTypeLabel(lead.orderType)} · dự kiến {vnd(lead.estimatedValue || 0)}
                  </span>
                </span>
                {allowed(lead) && (
                  <button type="button" onClick={() => pick(lead)} className="rounded-lg bg-indigo-600 px-3 py-1 font-bold text-white hover:bg-indigo-700">
                    Nhập giá thành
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
          <input aria-label="Giá thành sản xuất (đồng)" placeholder="Giá thành sản xuất (đồng)" type="number" min={1} value={cost} onChange={(event) => setCost(event.target.value)} className={inputClass} />
          <input aria-label="Thời gian sản xuất (ngày)" placeholder="Thời gian sản xuất (ngày)" type="number" min={1} value={days} onChange={(event) => setDays(event.target.value)} className={inputClass} />
          <input aria-label="Ghi chú giá thành" placeholder="Cách tính, điều kiện, rủi ro" value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} />
          <button disabled={busy} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
            Gửi Kinh doanh
          </button>
        </form>
      )}

      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-700">Đã gửi Kinh doanh ({all.length})</div>
        {all.length === 0 ? (
          <p className="text-xs text-slate-500">Chưa có giá thành nào.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {all.map((item) => {
              const lead = leads.find((entry) => entry.id === item.leadId);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <span>
                    <strong>{item.leadCode}</strong> · {item.customerName} · giá thành <strong>{vnd(item.costVnd)}</strong> · {item.leadTimeDays} ngày
                    {item.costNote ? ` · ${item.costNote}` : ''}
                    <span className="ml-2 text-slate-500">{item.requestedBy}</span>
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
      {!mayEnterAny && <p className="text-xs text-slate-500">Chỉ Quản lý sản xuất hoặc Ban Tổng Giám đốc nhập giá thành. Phòng khác chỉ xem.</p>}
    </div>
  );
};

export default ProductionCostPanel;
