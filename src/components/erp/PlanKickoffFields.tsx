/**
 * Lưu đồ V10.03 bước V: phần thêm vào kế hoạch thực hiện / sản xuất — khách đã đồng ý tiến độ, leadtime
 * Mua hàng / Công nghệ / nhà cung cấp, tổng dự toán chi phí. Logic ở src/utils/contractGates.ts.
 */
import { useERP } from '../../context/ERPContext';
import type { ExecutionPlan } from '../../types/erp';
import {
  contractApprovalLabel,
  contractBoardApproved,
  costEstimateLine,
  longestLeadtime,
  viDate
} from '../../utils/contractGates';

export interface KickoffDraft {
  agreedOn: string;
  note: string;
  evidence: string;
  purchaseDays: string;
  techDays: string;
  supplierDays: string;
  leadNote: string;
}

export function kickoffDraftFrom(plan: ExecutionPlan | undefined): KickoffDraft {
  const agreement = plan?.customerAgreement;
  const lead = plan?.leadtimes;
  const days = (value: number | undefined) => (value ? String(value) : '');
  return {
    agreedOn: agreement?.agreedOn || '',
    note: agreement?.note || '',
    evidence: agreement?.evidence || '',
    purchaseDays: days(lead?.purchaseDays),
    techDays: days(lead?.techDays),
    supplierDays: days(lead?.supplierDays),
    leadNote: lead?.note || ''
  };
}

/** Bản ghi đồng ý cũ còn dùng được khi người dùng không sửa ô nào của phần này. */
export function agreementUnchanged(plan: ExecutionPlan | undefined, draft: KickoffDraft): boolean {
  const agreement = plan?.customerAgreement;
  return Boolean(
    agreement &&
      agreement.agreedOn === draft.agreedOn &&
      agreement.note === draft.note.trim() &&
      agreement.evidence === draft.evidence.trim()
  );
}

const input = 'w-full rounded-lg border border-slate-300 p-2';

export function PlanKickoffFields({
  draft,
  onChange,
  costLine,
  recordedBy
}: {
  draft: KickoffDraft;
  onChange: (next: KickoffDraft) => void;
  costLine: string;
  recordedBy?: string;
}) {
  const set = (patch: Partial<KickoffDraft>) => onChange({ ...draft, ...patch });
  return (
    <div className="space-y-3">
      <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
        <legend className="px-1 font-bold text-slate-800">Leadtime thu thập (ngày)</legend>
        <div className="grid grid-cols-3 gap-2">
          <label className="text-slate-500">
            Mua hàng
            <input inputMode="numeric" value={draft.purchaseDays} onChange={(e) => set({ purchaseDays: e.target.value })} className={input} aria-label="Leadtime Mua hàng (ngày)" />
          </label>
          <label className="text-slate-500">
            Công nghệ
            <input inputMode="numeric" value={draft.techDays} onChange={(e) => set({ techDays: e.target.value })} className={input} aria-label="Leadtime Công nghệ (ngày)" />
          </label>
          <label className="text-slate-500">
            Nhà cung cấp
            <input inputMode="numeric" value={draft.supplierDays} onChange={(e) => set({ supplierDays: e.target.value })} className={input} aria-label="Leadtime nhà cung cấp (ngày)" />
          </label>
        </div>
        <input value={draft.leadNote} onChange={(e) => set({ leadNote: e.target.value })} placeholder="Nguồn leadtime (ai báo, ngày báo, NCC nào)" className={input} />
      </fieldset>
      <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
        <legend className="px-1 font-bold text-slate-800">Khách đã đồng ý tiến độ</legend>
        <label className="block text-slate-500">
          Ngày khách đồng ý
          <input type="date" value={draft.agreedOn} onChange={(e) => set({ agreedOn: e.target.value })} className={input} />
        </label>
        <input value={draft.note} onChange={(e) => set({ note: e.target.value })} placeholder="Ghi chú: khách xác nhận qua đâu, ai xác nhận" className={input} />
        <input value={draft.evidence} onChange={(e) => set({ evidence: e.target.value })} placeholder="Bằng chứng: số email, biên bản, đường link tài liệu" className={input} />
        {recordedBy && <p className="text-slate-500">Đã ghi bởi {recordedBy}.</p>}
      </fieldset>
      <p className="rounded-lg bg-slate-50 p-2 font-semibold text-slate-700">{costLine}</p>
    </div>
  );
}

/** Thông tin kế hoạch hiện kèm tờ trình kế hoạch cho người duyệt. */
export function PlanFactsBlock({ planId }: { planId?: string }) {
  const { executionPlans, contracts } = useERP();
  const plan = executionPlans.find((item) => item.id === planId);
  if (!plan) return null;
  const contract = contracts.find((item) => item.id === plan.contractId);
  const agreement = plan.customerAgreement;
  const lead = plan.leadtimes;
  return (
    <div className="space-y-0.5 rounded-lg bg-slate-50 p-2 text-slate-700">
      {contract && (
        <p className={contractBoardApproved(contract) ? 'font-semibold text-emerald-800' : 'font-bold text-rose-700'}>
          {contract.code}: {contractApprovalLabel(contract)}
          {!contractBoardApproved(contract) && ' — chưa duyệt được kế hoạch.'}
        </p>
      )}
      <p>{costEstimateLine(plan.costEstimate)}</p>
      <p>
        {agreement
          ? `Khách đồng ý tiến độ ngày ${viDate(agreement.agreedOn)} (ghi bởi ${agreement.by})${agreement.note ? `: ${agreement.note}` : ''}${agreement.evidence ? ` · Bằng chứng: ${agreement.evidence}` : ''}`
          : 'Chưa ghi nhận khách đồng ý tiến độ.'}
      </p>
      {lead && (
        <p>
          Leadtime: Mua hàng {lead.purchaseDays} ngày · Công nghệ {lead.techDays} ngày · NCC {lead.supplierDays} ngày
          {longestLeadtime(lead) ? ` (dài nhất ${longestLeadtime(lead)} ngày)` : ''}
          {lead.note ? ` · ${lead.note}` : ''}
        </p>
      )}
    </div>
  );
}
