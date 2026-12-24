/**
 * Ô nhập kế hoạch sản xuất (MVN) theo mốc: số lượng, công suất / ngày, nhân lực, thiết bị; xem trước tải
 * so với công suất; nút dùng mẫu kế hoạch đơn R&D. Gắn vào bộ soạn mốc của SalesProcessPanel.
 */
import React from 'react';
import type { PlanMilestone } from '../../types/erp';
import { planLoadSummary, rdTemplateMilestones, RD_PHASE_LABELS } from '../../utils/productionPlan';

function numberOrUndefined(text: string): number | undefined {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function ProductionMilestoneFields({
  step,
  onChange
}: {
  step: PlanMilestone;
  onChange: (next: PlanMilestone) => void;
}) {
  const field = 'rounded-lg border border-slate-300 p-2';
  return (
    <div className="col-span-2 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-4">
      <input
        aria-label="Số lượng cần làm"
        inputMode="numeric"
        className={field}
        placeholder="Số lượng"
        value={step.plannedQty ?? ''}
        onChange={(e) => onChange({ ...step, plannedQty: numberOrUndefined(e.target.value) })}
      />
      <input
        aria-label="Công suất / ngày"
        inputMode="numeric"
        className={field}
        placeholder="Công suất / ngày"
        value={step.capacityPerDay ?? ''}
        onChange={(e) => onChange({ ...step, capacityPerDay: numberOrUndefined(e.target.value) })}
      />
      <input
        aria-label="Số người"
        inputMode="numeric"
        className={field}
        placeholder="Số người"
        value={step.headcount ?? ''}
        onChange={(e) => onChange({ ...step, headcount: numberOrUndefined(e.target.value) })}
      />
      <input
        aria-label="Thiết bị, chuyền"
        className={field}
        placeholder="Thiết bị, chuyền (cách nhau dấu phẩy)"
        value={step.equipment ?? ''}
        onChange={(e) => onChange({ ...step, equipment: e.target.value.slice(0, 300) })}
      />
    </div>
  );
}

export function PhaseTag({ phase }: { phase?: string }) {
  if (!phase || !RD_PHASE_LABELS[phase]) return null;
  return <span className="col-span-2 text-[10px] font-bold uppercase text-indigo-700">Giai đoạn R&D: {RD_PHASE_LABELS[phase]}</span>;
}

export function PlanLoadPreview({
  milestones,
  availableHeadcount,
  onHeadcount,
  orderQuantity
}: {
  milestones: PlanMilestone[];
  availableHeadcount?: number;
  onHeadcount: (value: number | undefined) => void;
  orderQuantity?: number;
}) {
  const summary = planLoadSummary(milestones, availableHeadcount, orderQuantity);
  return (
    <div className="space-y-1 rounded-lg border border-slate-200 p-2">
      <label className="flex items-center gap-2">
        Nhân lực bố trí được cùng lúc
        <input
          inputMode="numeric"
          value={availableHeadcount ?? ''}
          onChange={(e) => onHeadcount(numberOrUndefined(e.target.value))}
          className="w-20 rounded border border-slate-300 p-1"
        />
      </label>
      {summary.rows
        .filter((row) => row.plannedQty > 0)
        .map((row) => (
          <p key={row.id} className={row.overloaded ? 'font-semibold text-rose-700' : 'text-slate-600'}>
            {row.title || 'Mốc'}: {row.plannedQty.toLocaleString('vi-VN')} sp / công suất {row.capacity.toLocaleString('vi-VN')} sp trong {row.days} ngày
            {row.loadPercent !== null ? ` (tải ${row.loadPercent}%)` : ''}
          </p>
        ))}
      {summary.peakHeadcount > 0 && (
        <p className="text-slate-600">
          Đỉnh nhân lực {summary.peakHeadcount} người ngày {summary.peakDay}.
        </p>
      )}
      {summary.warnings.map((warning) => (
        <p key={warning} className="text-rose-700">
          {warning}
        </p>
      ))}
      <p className="text-[10px] text-slate-400">Ngày làm việc tính từ thứ 2 đến thứ 7. Quá tải chỉ cảnh báo, không chặn trình duyệt.</p>
    </div>
  );
}

export function RdTemplateButton({ owner, onApply }: { owner: string; onApply: (milestones: PlanMilestone[]) => void }) {
  return (
    <button
      type="button"
      className="rounded-lg border border-indigo-300 px-2 py-1 font-bold text-indigo-700"
      onClick={() => {
        const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        onApply(rdTemplateMilestones(owner, today));
      }}
    >
      Dùng mẫu kế hoạch R&D (thiết kế, mẫu, thử nghiệm, hoàn thiện, chuyển giao)
    </button>
  );
}
