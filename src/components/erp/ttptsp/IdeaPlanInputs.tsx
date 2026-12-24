import React, { useState } from 'react';
import {
  NEW_PRODUCT_LINE_PREFIX,
  PRODUCT_LINE_OPTIONS,
  RESEARCH_CONCLUSIONS,
  formatChannelMargins,
  missingPlanFields,
  planNumber,
  researchConclusionLabel,
  unitMarginPct,
  type IdeaPlanFields
} from '../../../utils/productIdeaPlan';

const BOX = 'rounded-lg border border-slate-300 bg-white p-1.5';
const vnd = (v: unknown) => {
  const n = planNumber(v);
  return n === undefined ? '' : n.toLocaleString('vi-VN');
};

/** Bước làm việc của ý tưởng: ô nào hiện tùy bước (I.6, I.8 từ sàng lọc; II.16 từ nghiên cứu; III từ phương án). */
type WorkStage = 'GHI_NHAN' | 'SANG_LOC' | 'NGHIEN_CUU' | 'PHUONG_AN';

/**
 * Ô nhập hồ sơ giai đoạn I–III, đặt trong form của dòng ý tưởng (đọc bằng readIdeaPlanForm).
 * Không giữ state dữ liệu: form không điều khiển, để nút "Lưu" / "Chuyển bước" đọc đúng chữ đang gõ.
 */
export const IdeaPlanInputs: React.FC<{ idea: IdeaPlanFields; stage: WorkStage }> = ({ idea, stage }) => {
  const current = idea.productLine || '';
  const isNew = current.startsWith(NEW_PRODUCT_LINE_PREFIX.trim());
  const [pick, setPick] = useState(isNew ? '__NEW__' : current);
  if (stage === 'GHI_NHAN') return null;
  const plan = idea.businessPlan || {};
  const atLeast = (s: WorkStage) => ['SANG_LOC', 'NGHIEN_CUU', 'PHUONG_AN'].indexOf(stage) >= ['SANG_LOC', 'NGHIEN_CUU', 'PHUONG_AN'].indexOf(s);
  return (
    <div className="space-y-2 rounded-lg border border-cyan-100 bg-cyan-50/50 p-2">
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
        <label className="space-y-0.5">
          <span className="text-[10px] font-bold text-slate-600">Ngành hàng *</span>
          <select name="productLine" value={pick} onChange={(e) => setPick(e.target.value)} className={`${BOX} w-full`}>
            <option value="">Chọn ngành hàng</option>
            {PRODUCT_LINE_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
            {current && !isNew && !PRODUCT_LINE_OPTIONS.includes(current) && <option value={current}>{current}</option>}
            <option value="__NEW__">Đề xuất mở ngành hàng mới</option>
          </select>
        </label>
        {pick === '__NEW__' && (
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Tên ngành mới *</span>
            <input
              name="productLineNew"
              defaultValue={isNew ? current.slice(NEW_PRODUCT_LINE_PREFIX.length) : ''}
              maxLength={200}
              className={`${BOX} w-full`}
            />
          </label>
        )}
        <label className="space-y-0.5 md:col-span-3">
          <span className="text-[10px] font-bold text-slate-600">Phạm vi nghiên cứu * (cần quyết định gì; quốc gia, kênh, nhóm so sánh, từ khóa, hạn nộp, người duyệt)</span>
          <textarea name="researchBrief" defaultValue={idea.researchBrief || ''} maxLength={3000} rows={2} className={`${BOX} w-full`} />
        </label>
      </div>

      {atLeast('NGHIEN_CUU') && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Kết luận nghiên cứu *</span>
            <select name="researchConclusion" defaultValue={idea.researchConclusion || ''} className={`${BOX} w-full`}>
              <option value="">Chưa kết luận</option>
              {RESEARCH_CONCLUSIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-0.5 md:col-span-2">
            <span className="text-[10px] font-bold text-slate-600">Căn cứ * (nhu cầu, đối thủ, khoảng giá, volume, giả định, câu hỏi còn mở)</span>
            <textarea name="researchBasis" defaultValue={idea.researchBasis || ''} maxLength={3000} rows={2} className={`${BOX} w-full`} />
          </label>
        </div>
      )}

      {atLeast('PHUONG_AN') && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Giá thành mục tiêu (đ) *</span>
            <input name="targetCostVnd" inputMode="numeric" defaultValue={vnd(plan.targetCostVnd)} className={`${BOX} w-full`} />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Giá bán đề xuất (đ) *</span>
            <input name="proposedPriceVnd" inputMode="numeric" defaultValue={vnd(plan.proposedPriceVnd)} className={`${BOX} w-full`} />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Kinh phí nghiên cứu (đ) *</span>
            <input name="researchBudgetVnd" inputMode="numeric" defaultValue={vnd(plan.researchBudgetVnd)} className={`${BOX} w-full`} />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Kênh dự kiến *</span>
            <input name="channels" defaultValue={plan.channels || ''} maxLength={1000} placeholder="Amazon US (đang bán); Đại lý (đánh giá)" className={`${BOX} w-full`} />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Sản lượng/năm: thấp *</span>
            <input name="volumeLow" inputMode="numeric" defaultValue={vnd(plan.volumeLow)} className={`${BOX} w-full`} />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Cơ sở *</span>
            <input name="volumeBase" inputMode="numeric" defaultValue={vnd(plan.volumeBase)} className={`${BOX} w-full`} />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-bold text-slate-600">Cao *</span>
            <input name="volumeHigh" inputMode="numeric" defaultValue={vnd(plan.volumeHigh)} className={`${BOX} w-full`} />
          </label>
          <label className="col-span-2 space-y-0.5 md:col-span-1">
            <span className="text-[10px] font-bold text-slate-600">Lãi góp theo kênh * (mỗi dòng "Kênh: %")</span>
            <textarea name="channelMargins" defaultValue={formatChannelMargins(plan.channelMargins)} rows={2} placeholder={'Amazon US: 22\nĐại lý: 18'} className={`${BOX} w-full`} />
          </label>
        </div>
      )}
    </div>
  );
};

/** Tóm tắt hồ sơ I–III khi ý tưởng đã trình hoặc đã có quyết định. */
export const IdeaPlanSummary: React.FC<{ idea: IdeaPlanFields }> = ({ idea }) => {
  const plan = idea.businessPlan || {};
  const margin = unitMarginPct(plan);
  const hasAny = idea.productLine || idea.researchBrief || idea.researchConclusion || planNumber(plan.proposedPriceVnd) !== undefined;
  if (!hasAny) return null;
  return (
    <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
      {idea.productLine && <p>Ngành hàng: {idea.productLine}</p>}
      {idea.researchBrief && <p>Phạm vi nghiên cứu: {idea.researchBrief}</p>}
      {idea.researchConclusion && (
        <p>
          Kết luận nghiên cứu: {researchConclusionLabel(idea.researchConclusion)}
          {idea.researchBasis ? ` — ${idea.researchBasis}` : ''}
        </p>
      )}
      {planNumber(plan.proposedPriceVnd) !== undefined && (
        <p>
          Giá thành mục tiêu {vnd(plan.targetCostVnd) || '—'} đ · Giá bán {vnd(plan.proposedPriceVnd)} đ
          {margin !== null ? ` (lãi gộp ${margin}%)` : ''} · Sản lượng {vnd(plan.volumeLow) || '—'} / {vnd(plan.volumeBase) || '—'} /{' '}
          {vnd(plan.volumeHigh) || '—'} · Kinh phí NC {vnd(plan.researchBudgetVnd) || '—'} đ
        </p>
      )}
      {(plan.channelMargins || []).length > 0 && (
        <p>Lãi góp theo kênh: {(plan.channelMargins || []).map((m) => `${m.channel} ${m.marginPct}%`).join('; ')}</p>
      )}
      {plan.channels && <p>Kênh dự kiến: {plan.channels}</p>}
    </div>
  );
};

/** Dòng nhắc trường còn thiếu trước khi trình. */
export const IdeaPlanMissing: React.FC<{ idea: IdeaPlanFields }> = ({ idea }) => {
  const missing = missingPlanFields(idea);
  if (missing.length === 0) return null;
  return <p className="text-[11px] font-semibold text-amber-700">Hồ sơ trình còn thiếu: {missing.join(', ')}</p>;
};
