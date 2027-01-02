import React, { useEffect, useMemo, useState } from 'react';
import { auth, commitErpWrites, fetchErpDocumentById } from '../../lib/firebase';
import { useERP } from '../../context/ERPContext';
import { Modal } from '../common/Modal';
import type { ERPApprovalRequest, ERPContract, ERPLead, OrderType, PlanMilestone, PriceCostLine } from '../../types/erp';
import type { LegalEntityId } from '../../types/mig';
import { vietnamDate, vietnamYear } from '../../utils/vietnamYear';
import { nextSeriesCode } from '../../utils/seriesCode';
import { canDecideSalesProcess, canEditSalesThreshold } from '../../utils/dutyRoles';
import { shouldAdvanceLeadStage } from '../../utils/pipeline';
import {
  ORDER_TYPE_LABELS,
  PLAN_STATUS_LABELS,
  ROUTE_LABELS,
  buildExecutionPlan,
  buildSalesApproval,
  canFileFeasibility,
  contractReadyForPlan,
  displayedFeasibilityApproval,
  feasibilityRoute,
  feasibilityRouteLabel,
  feasibilityStatusLabel,
  formatDueVi,
  isApprovalOverdue,
  isSalesProcessKind,
  orderTypeLabel,
  orderTypesForEntity,
  planTitleForEntity,
  priceSheetTotals,
  resubmitSalesApproval,
  resolveSalesSettings,
  routeForAmount,
  salesSettingsDocId
} from '../../utils/salesProcess';
import { useProductionCosts } from '../../hooks/useProductionCosts';
import { feasibilityApprovalIdOf, gateApprovalFromRead, readFeasibilityApproval, watchFeasibilityApproval } from '../../utils/feasibilityTicket';
import { productionCostFor, productionCostGate } from '../../utils/productionCost';
import { rdContractModelIssue } from '../../utils/rdOrder';
import { buildPriceConfirm, buildPriceRejection, canConfirmPrice, canRejectPrice, priceConfirmIssue, priceRejectIssue } from '../../utils/priceConfirm';
import { applyPriceRevision, priceRevisionMessage, quoteIssueLabel, quoteIssueStep, sellingTotals } from '../../utils/quoteIssue';
import { leadQuoteBlock, leadQuoteId } from '../../utils/leadQuoteGuard';
import { withLeadStage } from '../../utils/leadStageChange';
import { defaultQuoteType, QUOTE_TYPE_LABELS, QUOTE_TYPES, type QuoteType } from '../../utils/quoteType';
import { headReviewBlocksApproval, headReviewReturned, isRdOrderType, rdTechGateIssue } from '../../utils/rdHeadReview';
import { HeadReviewBlock } from './HeadReviewBlock';
import { PhaseTag, PlanLoadPreview, ProductionMilestoneFields, RdTemplateButton } from './ProductionPlanFields';
import { contractOrderQuantity, planLoadSummary, productionPlanIssue } from '../../utils/productionPlan';
import type { ProjectProfile, SupplierInputQuote } from '../../types/erp';
import { emptyProjectProfile, normalizeProjectProfile, profileEstimatedValue, projectProfileBrief, projectProfileIssues } from '../../utils/projectProfile';
import { feasibilityIdForQuote, quoteOpportunityGate } from '../../utils/quoteOpportunity';
import { costSourceLabel } from '../../utils/supplierQuotes';
import { ProjectProfileFields, ProjectProfileSummary } from './ProjectProfilePanel';
import { InputQuotesSummary, SupplierCostSelect, useLeadInputQuotes } from './SupplierQuotesPanel';
import { PlanFactsBlock, PlanKickoffFields, agreementUnchanged, kickoffDraftFrom } from './PlanKickoffFields';
import { buildCustomerAgreement, costEstimateLine, normalizeLeadtimes, planContractIssue, planCostEstimate, planSubmitIssue } from '../../utils/contractGates';
import { selectApprovedPriceSheet } from '../../utils/orderFulfillment';

function legalEntityOf(value: string | undefined): 'MIG' | 'MVN' | 'MSG' {
  if (value === 'MVN' || value === 'MSG') return value;
  return 'MIG';
}

function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

export function OrderTypeSelect({
  entity,
  value,
  onChange,
  className
}: {
  entity: string | undefined;
  value: string | undefined;
  onChange: (next: OrderType) => void;
  className?: string;
}) {
  const options = orderTypesForEntity(entity);
  return (
    <select
      value={options.includes(value as OrderType) ? value : ''}
      onChange={(event) => onChange(event.target.value as OrderType)}
      className={className || 'px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold'}
    >
      <option value="">Chưa phân loại</option>
      {options.map((item) => (
        <option key={item} value={item}>
          {ORDER_TYPE_LABELS[item]}
        </option>
      ))}
    </select>
  );
}

export function OrderTypeBadge({ value }: { value: string | undefined }) {
  return (
    <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
      {orderTypeLabel(value)}
    </span>
  );
}

export function OverdueBadge({ item }: { item: { status?: string; dueAt?: string } }) {
  if (!isApprovalOverdue(item)) return null;
  return (
    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">Quá hạn</span>
  );
}

export function SalesThresholdBar({ entity }: { entity: LegalEntityId }) {
  const { salesSettings, currentUser, upsertSalesSettings } = useERP();
  const target = legalEntityOf(entity === 'ALL' ? currentUser?.entity : entity);
  const resolved = resolveSalesSettings(salesSettings, target);
  const [amount, setAmount] = useState(String(resolved.amountThresholdVnd));
  const [sla, setSla] = useState(String(resolved.slaWorkingDays));
  React.useEffect(() => {
    setAmount(String(resolved.amountThresholdVnd));
    setSla(String(resolved.slaWorkingDays));
  }, [resolved.amountThresholdVnd, resolved.slaWorkingDays]);
  const editable = canEditSalesThreshold(currentUser);
  const saved = salesSettings.find((item) => item.entity === target);

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
      <div>
        <div className="font-bold text-slate-800">Ngưỡng duyệt {target}</div>
        <p className="text-[11px] text-slate-500">
          {resolved.amountThresholdVnd <= 0
            ? 'Ngưỡng 0 đ: mọi phiếu duyệt nhận làm đơn, giá bán và kế hoạch đều lên Ban Tổng Giám đốc.'
            : target === 'MVN'
              ? `Duyệt nhận làm đơn: dưới ${money(resolved.amountThresholdVnd)} trình Trưởng phòng KH-SX-KD, từ ngưỡng trở lên Ban Tổng Giám đốc. Tờ trình giá và kế hoạch: dưới ngưỡng trình Trưởng phòng KD, từ ngưỡng trở lên Ban Tổng Giám đốc.`
              : `Duyệt nhận làm đơn: ${target} không có Trưởng phòng KD nên trình Ban Tổng Giám đốc. Tờ trình giá và kế hoạch: dưới ${money(resolved.amountThresholdVnd)} trình Trưởng phòng KD, từ ngưỡng trở lên Ban Tổng Giám đốc.`}
          {' '}Hạn xử lý {resolved.slaWorkingDays} ngày làm việc.
          {saved ? '' : ' Đang dùng mức mặc định.'}
        </p>
      </div>
      {editable && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const amountThresholdVnd = Math.max(0, Math.round(Number(amount) || 0));
            const slaWorkingDays = Math.min(30, Math.max(1, Math.round(Number(sla) || 2)));
            await upsertSalesSettings({
              id: salesSettingsDocId(target),
              entity: target,
              kind: 'SALES_APPROVAL',
              amountThresholdVnd,
              slaWorkingDays,
              updatedBy: currentUser?.fullName,
              updatedAt: new Date().toISOString()
            });
          }}
        >
          <label className="block text-[11px] font-semibold text-slate-600">
            Ngưỡng (đ)
            <input
              type="number"
              min={0}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="mt-1 block w-36 rounded-lg border border-slate-300 p-1.5 font-mono"
            />
          </label>
          <label className="block text-[11px] font-semibold text-slate-600">
            SLA (ngày làm việc)
            <input
              type="number"
              min={1}
              max={30}
              value={sla}
              onChange={(event) => setSla(event.target.value)}
              className="mt-1 block w-24 rounded-lg border border-slate-300 p-1.5 font-mono"
            />
          </label>
          <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white">
            Lưu ngưỡng
          </button>
        </form>
      )}
    </div>
  );
}

function PriceLinesEditor({
  lines,
  onChange,
  inputQuotes = []
}: {
  lines: PriceCostLine[];
  onChange: (next: PriceCostLine[]) => void;
  /** Báo giá đầu vào của cơ hội (bước II): chọn NCC cho từng dòng giá vốn. */
  inputQuotes?: SupplierInputQuote[];
}) {
  const totals = priceSheetTotals(lines);
  return (
    <div className="space-y-2">
      {lines.map((line) => (
        <div key={line.id} className="grid grid-cols-12 gap-2">
          <SupplierCostSelect
            line={line}
            quotes={inputQuotes}
            onChange={(next) => onChange(lines.map((item) => (item.id === line.id ? next : item)))}
          />
          <input
            className="col-span-4 rounded-lg border border-slate-300 bg-slate-50 p-2"
            value={line.description}
            placeholder="Hạng mục"
            onChange={(event) =>
              onChange(lines.map((item) => (item.id === line.id ? { ...item, description: event.target.value } : item)))
            }
          />
          <input
            type="number"
            className="col-span-2 rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono"
            value={line.quantity}
            onChange={(event) =>
              onChange(lines.map((item) => (item.id === line.id ? { ...item, quantity: Number(event.target.value) } : item)))
            }
          />
          <input
            type="number"
            className="col-span-3 rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono"
            value={line.costUnit}
            placeholder="Giá vốn"
            onChange={(event) =>
              onChange(lines.map((item) => (item.id === line.id ? { ...item, costUnit: Number(event.target.value) } : item)))
            }
          />
          <input
            type="number"
            className="col-span-3 rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono"
            value={line.sellUnit}
            placeholder="Giá bán"
            onChange={(event) =>
              onChange(lines.map((item) => (item.id === line.id ? { ...item, sellUnit: Number(event.target.value) } : item)))
            }
          />
        </div>
      ))}
      <div className="text-[11px] text-slate-600">
        Giá vốn {money(totals.costTotal)} • Giá bán {money(totals.sellingTotal)} • Biên {totals.marginPercent}%
      </div>
    </div>
  );
}

/** Lưu đồ V10.03 bước II: Kế toán xác nhận giá bán trước khi Ban TGĐ duyệt tờ trình giá. */
function PriceConfirmBlock({ item }: { item: ERPApprovalRequest }) {
  const { currentUser, upsertApproval } = useERP();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const waiting = quoteIssueLabel(quoteIssueStep({ id: item.sourceId || item.id, entity: item.entity, status: 'PENDING_APPROVAL', totalAmount: item.amountVnd }, item));
  if (item.financeConfirm && item.status !== 'Chờ phê duyệt') {
    return (
      <p className="rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">
        Kế toán đã xác nhận giá bán: {item.financeConfirm.by} · {formatDueVi(item.financeConfirm.at)}
        {item.financeConfirm.note ? ` · ${item.financeConfirm.note}` : ''}
      </p>
    );
  }
  if (item.status !== 'Chờ phê duyệt') return null;
  const allowed = canConfirmPrice(currentUser, item, auth.currentUser?.uid);
  const canReject = canRejectPrice(currentUser, item, auth.currentUser?.uid);
  return (
    <div className="space-y-1 rounded bg-amber-50 px-2 py-1">
      <p className="font-semibold text-amber-800">
        {waiting || 'Chờ TCKT xác nhận giá'}. TCKT xác nhận giá thành, biên lợi nhuận và điều khoản thanh toán trước khi duyệt giá.
      </p>
      {allowed && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const issue = priceConfirmIssue(note);
            if (issue) {
              setError(issue);
              return;
            }
            const uid = auth.currentUser?.uid;
            if (!uid || !currentUser) return;
            setBusy(true);
            setError('');
            try {
              await upsertApproval({
                ...item,
                financeConfirm: buildPriceConfirm(currentUser.fullName || 'Kế toán', uid, note),
                updatedAt: new Date().toISOString()
              });
              setNote('');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Không lưu được xác nhận.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            aria-label="Ý kiến của Kế toán về giá bán"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ý kiến (biên lợi nhuận, điều khoản thanh toán...)"
            className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white p-1.5"
          />
          <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">
            Xác nhận giá bán
          </button>
          {error && <span className="text-rose-700">{error}</span>}
        </form>
      )}
      {canReject && (
        <RejectPriceForm
          item={item}
          onSave={async (text) => {
            await upsertApproval(buildPriceRejection(item, text));
          }}
        />
      )}
    </div>
  );
}

function RejectPriceForm({
  item,
  onSave
}: {
  item: ERPApprovalRequest;
  onSave: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const issue = priceRejectIssue(reason);
        if (issue) {
          setError(issue);
          return;
        }
        setBusy(true);
        setError('');
        try {
          await onSave(reason);
          setReason('');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Không trả lại được.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        aria-label={`Lý do trả lại tờ trình ${item.id}`}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="Lý do trả lại cho Kinh doanh"
        className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white p-1.5"
      />
      <button disabled={busy} className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">
        Trả lại
      </button>
      {error && <span className="text-rose-700">{error}</span>}
    </form>
  );
}

export function ApprovalSalesBody({ item }: { item: ERPApprovalRequest }) {
  const { currentUser, upsertApproval, upsertQuote, upsertExecutionPlan, quotes, executionPlans, salesSettings, contracts } = useERP();
  const [open, setOpen] = useState(false);
  const [brief, setBrief] = useState(item.brief || '');
  const [amount, setAmount] = useState(item.amountVnd || 0);
  const [lines, setLines] = useState<PriceCostLine[]>(item.priceLines || []);
  const [milestones, setMilestones] = useState<PlanMilestone[]>(item.milestones || []);
  const [formError, setFormError] = useState('');
  const mine = Boolean(item.requesterUid && item.requesterUid === currentUser?.id);
  const settings = resolveSalesSettings(salesSettings, item.entity);
  const sourcing = useLeadInputQuotes({ quoteId: item.kind === 'PRICE_SHEET' ? item.sourceId : undefined });

  if (!isSalesProcessKind(item.kind)) return null;
  const totals = item.priceLines ? priceSheetTotals(item.priceLines) : null;

  return (
    <div className="mt-2 space-y-1 text-[11px] text-slate-600">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-bold text-indigo-800">
          {item.kind === 'FEASIBILITY'
            ? 'Duyệt nhận làm đơn'
            : item.kind === 'PRICE_SHEET'
              ? 'Tờ trình giá'
              : planTitleForEntity(item.entity)}
        </span>
        {item.routeTo && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold">
            {item.kind === 'FEASIBILITY' ? feasibilityRouteLabel(item.routeTo, item.entity) : ROUTE_LABELS[item.routeTo]}
          </span>
        )}
        <OverdueBadge item={item} />
        {item.dueAt && <span>Hạn: {formatDueVi(item.dueAt)}</span>}
        {item.orderType && <span>• {orderTypeLabel(item.orderType)}</span>}
      </div>
      {item.kind === 'FEASIBILITY' && <FeasibilityTechReference sourceId={item.sourceId} />}
      {item.kind === 'FEASIBILITY' && item.projectProfile && <ProjectProfileSummary profile={item.projectProfile} />}
      {item.brief && (item.kind === 'FEASIBILITY' && item.projectProfile ? (
        <details>
          <summary className="cursor-pointer text-slate-500">Toàn văn nội dung trình</summary>
          <p className="whitespace-pre-line text-slate-700">{item.brief}</p>
        </details>
      ) : (
        <p className="whitespace-pre-line text-slate-700">{item.brief}</p>
      ))}
      {item.kind === 'FEASIBILITY' && <HeadReviewBlock item={item} />}
      {totals && (
        <p className="font-semibold text-slate-800">
          Giá vốn {money(totals.costTotal)} • Biên {totals.marginPercent}% • Giá bán {money(totals.sellingTotal)}
        </p>
      )}
      {item.priceLines && item.priceLines.length > 0 && (
        <ul className="space-y-0.5">
          {item.priceLines.map((line) => (
            <li key={line.id}>
              {line.description}: SL {line.quantity} • vốn {money(line.costUnit)} ({costSourceLabel(line, sourcing.lead ? sourcing.rows : undefined)}) • bán {money(line.sellUnit)}
            </li>
          ))}
        </ul>
      )}
      {item.milestones && item.milestones.length > 0 && (
        <ul className="space-y-0.5">
          {item.milestones.map((step) => (
            <li key={step.id}>
              {step.title} — {step.owner} ({step.startDate} → {step.dueDate})
              {step.plannedQty ? ` · ${step.plannedQty.toLocaleString('vi-VN')} sp, ${step.capacityPerDay || 0} sp/ngày, ${step.headcount || 0} người${step.equipment ? `, ${step.equipment}` : ''}` : ''}
            </li>
          ))}
        </ul>
      )}
      {item.kind === 'EXECUTION_PLAN' && item.entity === 'MVN' &&
        planLoadSummary(item.milestones || []).warnings.map((warning) => (
          <p key={warning} className="font-semibold text-rose-700">
            {warning}
          </p>
        ))}
      {item.kind === 'PRICE_SHEET' && (
        <InputQuotesSummary
          quoteId={item.sourceId}
          lines={item.priceLines}
          onToast={(message, type) => {
            if (type === 'error') window.alert(message);
          }}
        />
      )}
      {item.kind === 'PRICE_SHEET' && <PriceConfirmBlock item={item} />}
      {item.kind === 'EXECUTION_PLAN' && <PlanFactsBlock planId={item.sourceId} />}
      {item.decisionComment && <p>Ý kiến: {item.decisionComment}</p>}
      {item.status === 'Từ chối' && mine && (
        <div>
          <button type="button" className="font-bold text-indigo-700" onClick={() => setOpen((value) => !value)}>
            Sửa và trình lại
          </button>
          {open && (
            <form
              className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-white p-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (item.kind === 'EXECUTION_PLAN') {
                  const planRow = executionPlans.find((row) => row.id === item.sourceId);
                  const contractIssue = planContractIssue(contracts.find((row) => row.id === planRow?.contractId));
                  if (contractIssue) {
                    setFormError(contractIssue);
                    return;
                  }
                }
                if (item.kind === 'EXECUTION_PLAN' && !milestones.some((step) => step.title.trim() && step.owner.trim() && step.dueDate)) {
                  setFormError('Cần ít nhất một mốc có tên, người phụ trách và ngày xong.');
                  return;
                }
                const productionIssue = item.kind === 'EXECUTION_PLAN' ? productionPlanIssue(item.entity, milestones) : '';
                if (productionIssue) {
                  setFormError(productionIssue);
                  return;
                }
                setFormError('');
                const quote = item.kind === 'PRICE_SHEET' && item.sourceId ? quotes.find((row) => row.id === item.sourceId) : undefined;
                const blocked = quote ? priceRevisionMessage(quote) : '';
                if (blocked) {
                  setFormError(blocked);
                  return;
                }
                const revised = quote && item.kind === 'PRICE_SHEET' ? applyPriceRevision(quote, lines) : undefined;
                const next = resubmitSalesApproval(
                  item,
                  {
                    amountVnd: revised ? revised.totalAmount : amount,
                    orderType: item.orderType,
                    brief,
                    priceLines: item.kind === 'PRICE_SHEET' ? lines : item.priceLines,
                    quoteItems: item.kind === 'PRICE_SHEET' ? (revised?.items ?? item.quoteItems) : item.quoteItems,
                    milestones: item.kind === 'EXECUTION_PLAN' ? milestones : item.milestones,
                    title: item.title
                  },
                  settings
                );
                if (revised) await upsertQuote(revised);
                await upsertApproval(next);
                if (item.kind === 'EXECUTION_PLAN' && item.sourceId) {
                  const plan = executionPlans.find((row) => row.id === item.sourceId);
                  if (plan) {
                    await upsertExecutionPlan({
                      ...plan,
                      status: 'PENDING',
                      milestones,
                      routeTo: next.routeTo,
                      amountVnd: next.amountVnd,
                      updatedAt: new Date().toISOString()
                    });
                  }
                }
                setOpen(false);
              }}
            >
              <textarea
                value={brief}
                onChange={(event) => setBrief(event.target.value)}
                rows={2}
                className="w-full rounded-lg border border-slate-300 p-2"
                placeholder="Nội dung đã chỉnh"
              />
              <input
                type="number"
                value={item.kind === 'PRICE_SHEET' ? sellingTotals(lines, 10).totalAmount : amount}
                readOnly={item.kind === 'PRICE_SHEET'}
                onChange={(event) => setAmount(Number(event.target.value))}
                className="w-40 rounded-lg border border-slate-300 p-2 font-mono"
                aria-label={item.kind === 'PRICE_SHEET' ? 'Giá bán gồm VAT theo các dòng' : 'Số tiền trình duyệt'}
              />
              {item.kind === 'PRICE_SHEET' && <PriceLinesEditor lines={lines} onChange={setLines} inputQuotes={sourcing.rows} />}
              {item.kind === 'EXECUTION_PLAN' && (
                <MilestoneEditor milestones={milestones} onChange={setMilestones} production={item.entity === 'MVN'} />
              )}
              {formError && <p className="text-rose-700">{formError}</p>}
              <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white">
                Trình lại
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function MilestoneEditor({
  milestones,
  onChange,
  production = false
}: {
  milestones: PlanMilestone[];
  onChange: (next: PlanMilestone[]) => void;
  /** Kế hoạch sản xuất MVN: thêm số lượng, công suất, nhân lực, thiết bị cho từng mốc. */
  production?: boolean;
}) {
  return (
    <div className="space-y-2">
      {milestones.map((step) => (
        <div key={step.id} className="grid grid-cols-2 gap-2">
          <PhaseTag phase={step.phase} />
          <input
            className="rounded-lg border border-slate-300 p-2"
            value={step.title}
            placeholder="Hạng mục"
            onChange={(event) =>
              onChange(milestones.map((item) => (item.id === step.id ? { ...item, title: event.target.value } : item)))
            }
          />
          <input
            className="rounded-lg border border-slate-300 p-2"
            value={step.owner}
            placeholder="Phụ trách"
            onChange={(event) =>
              onChange(milestones.map((item) => (item.id === step.id ? { ...item, owner: event.target.value } : item)))
            }
          />
          <input
            type="date"
            className="rounded-lg border border-slate-300 p-2"
            value={step.startDate}
            onChange={(event) =>
              onChange(milestones.map((item) => (item.id === step.id ? { ...item, startDate: event.target.value } : item)))
            }
          />
          <input
            type="date"
            className="rounded-lg border border-slate-300 p-2"
            value={step.dueDate}
            onChange={(event) =>
              onChange(milestones.map((item) => (item.id === step.id ? { ...item, dueDate: event.target.value } : item)))
            }
          />
          {production && (
            <ProductionMilestoneFields
              step={step}
              onChange={(next) => onChange(milestones.map((item) => (item.id === step.id ? next : item)))}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        className="font-bold text-indigo-700"
        onClick={() =>
          onChange([
            ...milestones,
            { id: `ms-${Date.now()}`, title: '', owner: '', startDate: '', dueDate: '' }
          ])
        }
      >
        + Thêm mốc
      </button>
    </div>
  );
}

function FeasibilityTechReference({ sourceId }: { sourceId?: string }) {
  const { currentUser } = useERP();
  const tech = productionCostFor(sourceId || '', useProductionCosts(currentUser), 'CONG_NGHE');
  if (!sourceId || !tech) return null;
  return (
    <p className="text-slate-600">
      Tham chiếu phân hệ 06 (không bắt buộc): {tech.feasible === false ? 'Không khả thi' : 'Khả thi'}
      {typeof tech.costVnd === 'number' && tech.costVnd > 0 ? ` · chi phí đầu vào ${money(tech.costVnd)}` : ''}
      {tech.costNote ? ` · ${tech.costNote}` : ''}
    </p>
  );
}

export function FeasibilityActions({
  lead,
  onToast
}: {
  lead: ERPLead;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser, salesSettings, decideApproval } = useERP();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [brief, setBrief] = useState('');
  const [profile, setProfile] = useState<ProjectProfile>(() => emptyProjectProfile(lead));
  const [amount, setAmount] = useState(lead.estimatedValue || 0);
  const [orderType, setOrderType] = useState<OrderType | ''>(lead.orderType || '');
  const [pendingSubmit, setPendingSubmit] = useState<{ leadId: string; approval: ERPApprovalRequest } | null>(null);
  const pendingSubmitRef = React.useRef(pendingSubmit);
  pendingSubmitRef.current = pendingSubmit;
  const settings = resolveSalesSettings(salesSettings, lead.entity);
  const techAssessment = productionCostFor(lead.id, useProductionCosts(currentUser), 'CONG_NGHE');
  const approvalId = feasibilityApprovalIdOf(lead);
  const pending = pendingSubmit?.leadId === lead.id ? pendingSubmit.approval : null;
  const [live, setLive] = useState<{ leadId: string; approval: ERPApprovalRequest | null } | undefined>(undefined);
  const submitted = lead.feasibilityStatus === 'PENDING' || lead.feasibilityStatus === 'REJECTED' || Boolean(lead.feasibilityApprovalId);
  const watching = submitted || Boolean(pending);
  const sawLiveDoc = React.useRef(false);
  useEffect(() => {
    if (!watching) return;
    return watchFeasibilityApproval(approvalId, (read) => {
      const gateApproval = gateApprovalFromRead(read);
      if (gateApproval && typeof gateApproval === 'object') {
        sawLiveDoc.current = true;
        setLive({ leadId: lead.id, approval: gateApproval as ERPApprovalRequest });
        setPendingSubmit((current) => (current?.leadId === lead.id ? null : current));
        return;
      }
      if (gateApproval === null) {
        if (pendingSubmitRef.current?.leadId === lead.id && !sawLiveDoc.current) return;
        sawLiveDoc.current = false;
        setLive({ leadId: lead.id, approval: null });
        setPendingSubmit((current) => (current?.leadId === lead.id ? null : current));
        return;
      }
      setLive({
        leadId: lead.id,
        approval: { id: approvalId, status: 'Chờ phê duyệt' } as ERPApprovalRequest
      });
    });
  }, [approvalId, lead.id, watching]);
  const liveApproval = live?.leadId === lead.id ? live.approval : undefined;
  const ticket = displayedFeasibilityApproval({
    live: live?.leadId === lead.id ? liveApproval : undefined,
    pendingSubmit: pending
  });
  const approval = ticket && ticket.id ? ticket : undefined;
  const route = feasibilityRoute(lead.entity, amount || 0, settings.amountThresholdVnd);
  const canDecide = approval ? canDecideSalesProcess(currentUser, approval) && approval.status === 'Chờ phê duyệt' : false;
  // Đơn R&D: Ban TGĐ chỉ duyệt sau khi Trưởng phòng KD đồng ý; trả lại thì vẫn được.
  const approveBlocked = approval ? headReviewBlocksApproval(approval) : false;
  const canFile = canFileFeasibility(lead.feasibilityStatus, ticket);

  const submit = async () => {
    if (!orderType) {
      onToast('Chọn phân loại đơn trước khi trình duyệt nhận làm đơn.', 'error');
      return;
    }
    if (!(amount > 0)) {
      onToast('Giá trị đơn phải lớn hơn 0 trước khi trình duyệt nhận làm đơn.', 'error');
      return;
    }
    const techIssue = rdTechGateIssue(orderType, techAssessment);
    if (techIssue) {
      onToast(techIssue, 'error');
      return;
    }
    // Lưu đồ bước I: hồ sơ dự án có cấu trúc thay cho một ô chữ.
    const profileIssues = projectProfileIssues(profile);
    if (profileIssues.length) {
      onToast(`Hồ sơ dự án: ${profileIssues[0]}`, 'error');
      return;
    }
    if (!currentUser) return;
    const savedProfile = normalizeProjectProfile(profile, orderType, currentUser.fullName || 'Kinh doanh');
    const fullBrief = projectProfileBrief(savedProfile, orderType, brief);
    const nextLead: ERPLead = {
      ...lead,
      projectProfile: savedProfile,
      orderType,
      estimatedValue: amount,
      feasibilityStatus: 'PENDING',
      feasibilityApprovalId: `apr-feas-${lead.id}`,
      updatedAt: new Date().toISOString()
    };
    const base = {
      id: `apr-feas-${lead.id}`,
      title: `Duyệt nhận làm đơn ${lead.code} — ${lead.customerName}`,
      dept: currentUser.departmentName || 'Phòng Kinh doanh',
      requester: currentUser.fullName,
      requesterUid: currentUser.id,
      createdByUid: auth.currentUser?.uid || currentUser.id,
      entity: legalEntityOf(lead.entity),
      sourceType: 'erp_leads',
      sourceId: lead.id,
      moduleCode: 'KD03',
      kind: 'FEASIBILITY' as const,
      amountVnd: amount,
      orderType,
      thresholdVnd: settings.amountThresholdVnd,
      slaWorkingDays: settings.slaWorkingDays,
      brief: fullBrief
    };
    const request = {
      ...(approval && (approval.status === 'Từ chối' || headReviewReturned(approval))
        ? resubmitSalesApproval(approval, { amountVnd: amount, orderType, brief: fullBrief, title: base.title }, settings)
        : buildSalesApproval(base)),
      projectProfile: savedProfile
    };
    setBusy(true);
    try {
      await commitErpWrites([
        { collectionName: 'erp_approvals', data: request },
        {
          collectionName: 'erp_leads',
          data: {
            ...nextLead,
            companyName: nextLead.customerName || nextLead.title || 'Khách hàng B2B'
          } as { id: string }
        }
      ]);
      sawLiveDoc.current = false;
      setLive(undefined);
      setPendingSubmit({ leadId: lead.id, approval: request });
      setOpen(false);
      onToast(`Đã trình duyệt nhận làm đơn ${lead.code}. Tuyến: ${feasibilityRouteLabel(request.routeTo || route, lead.entity)}.`, 'success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-1 space-y-1">
      <div className="text-[10px] font-bold text-slate-500">{feasibilityStatusLabel(lead.feasibilityStatus, ticket)}</div>
      {canFile && (
        <button
          type="button"
          onClick={() => {
            setProfile(emptyProjectProfile(lead));
            setOpen(true);
          }}
          className="text-[11px] font-bold text-indigo-700"
        >
          Duyệt nhận làm đơn
        </button>
      )}
      {approval && approval.kind === 'FEASIBILITY' && <HeadReviewBlock item={approval} />}
      {canDecide && approval && (
        <DecisionButtons
          approveBlocked={approveBlocked}
          onApprove={async (comment) => {
            await decideApproval(approval.id, 'Đã phê duyệt', comment);
            onToast('Đã duyệt nhận làm đơn.', 'success');
          }}
          onReject={async (comment) => {
            await decideApproval(approval.id, 'Từ chối', comment);
            onToast('Đã trả lại để sửa.', 'info');
          }}
        />
      )}
      {open && (
        <Modal open onClose={() => setOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            className="max-h-[90vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-2xl bg-white p-5 text-xs"
            onSubmit={(event) => {
              event.preventDefault();
              submit().catch((error) => {
                console.error(error);
                onToast('Không trình được, vui lòng thử lại hoặc liên hệ quản trị', 'error');
              });
            }}
          >
            <h4 className="text-sm font-bold text-slate-900">Duyệt nhận làm đơn {lead.code}</h4>
            <OrderTypeSelect entity={lead.entity} value={orderType} onChange={setOrderType} className="w-full rounded-lg border border-slate-300 p-2" />
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-600">Giá trị đơn dự kiến (đ)</span>
              <input
                type="number"
                value={amount}
                onChange={(event) => setAmount(Number(event.target.value))}
                className="mt-0.5 w-full rounded-lg border border-slate-300 p-2 font-mono"
              />
            </label>
            {!(amount > 0) && profileEstimatedValue(profile) > 0 && (
              <button type="button" className="text-[11px] font-bold text-indigo-700" onClick={() => setAmount(profileEstimatedValue(profile))}>
                Lấy theo giá mục tiêu: {profileEstimatedValue(profile).toLocaleString('vi-VN')} đ
              </button>
            )}
            <ProjectProfileFields value={profile} orderType={orderType || undefined} onChange={setProfile} />
            <textarea
              rows={2}
              value={brief}
              onChange={(event) => setBrief(event.target.value)}
              placeholder="Ghi chú thêm cho người duyệt: tính khả thi, rủi ro (không bắt buộc)"
              className="w-full rounded-lg border border-slate-300 p-2"
            />
            <FeasibilityTechReference sourceId={lead.id} />
            {isRdOrderType(orderType || undefined) && (
              <p className={techAssessment ? 'text-slate-600' : 'font-semibold text-rose-700'}>
                {techAssessment
                  ? 'Đơn R&D: sau khi trình, Trưởng phòng KD đánh giá khả thi và rủi ro rồi phiếu mới lên Ban TGĐ duyệt.'
                  : rdTechGateIssue(orderType || undefined, techAssessment)}
              </p>
            )}
            <p className="text-slate-500">Trình tới {feasibilityRouteLabel(route, lead.entity)}. Hạn {settings.slaWorkingDays} ngày làm việc.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-slate-100 px-3 py-1.5 font-semibold">
                Đóng
              </button>
              <button type="submit" disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">
                Trình duyệt
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function DecisionButtons({
  onApprove,
  onReject,
  approveBlocked = false
}: {
  onApprove: (comment: string) => Promise<void>;
  onReject: (comment: string) => Promise<void>;
  approveBlocked?: boolean;
}) {
  const [comment, setComment] = useState('');
  return (
    <div className="space-y-1">
      <input
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        placeholder="Ý kiến duyệt"
        className="w-full rounded border border-slate-300 p-1"
      />
      <div className="flex gap-1">
        <button
          type="button"
          disabled={approveBlocked}
          title={approveBlocked ? 'Chờ Trưởng phòng KD đồng ý (đơn R&D)' : undefined}
          className="rounded bg-emerald-600 px-2 py-1 font-bold text-white disabled:opacity-50"
          onClick={() => comment.trim() && onApprove(comment.trim())}
        >
          Duyệt
        </button>
        <button
          type="button"
          className="rounded bg-rose-600 px-2 py-1 font-bold text-white"
          onClick={() => comment.trim() && onReject(comment.trim())}
        >
          Trả lại
        </button>
      </div>
    </div>
  );
}

export function OpportunityQuoteButton({
  lead,
  onDone,
  onToast
}: {
  lead: ERPLead;
  onDone: () => void;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { customers, quotes, approvals, currentUser, salesSettings, upsertQuote, upsertLead, upsertApproval } = useERP();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<PriceCostLine[]>([]);
  const [quoteType, setQuoteType] = useState<QuoteType>(() => defaultQuoteType(lead.orderType));
  const settings = resolveSalesSettings(salesSettings, lead.entity);
  const costGate = productionCostGate(lead, useProductionCosts(currentUser));

  /** Báo giá đã lập từ nút này cho cơ hội: xem danh sách đang mở, chưa thấy thì hỏi máy chủ. */
  const storedQuote = async () =>
    quotes.find((item) => item.id === leadQuoteId(lead.id)) ??
    (await fetchErpDocumentById<{ code?: string }>('erp_quotes', leadQuoteId(lead.id)));

  const start = async () => {
    const taken = leadQuoteBlock(lead, await storedQuote());
    if (taken) {
      onToast(taken, 'info');
      onDone();
      return;
    }
    // Lưu đồ bước III: chỉ lập báo giá trên cơ hội Ban TGĐ đã duyệt nhận làm đơn (rules kiểm lại khi tạo).
    const listed = approvals.find((item) => item.id === feasibilityIdForQuote(lead));
    const resolved: { status?: string } | null | undefined =
      listed ?? gateApprovalFromRead(await readFeasibilityApproval(feasibilityIdForQuote(lead)));
    const gate = quoteOpportunityGate(lead, resolved);
    if (!gate.ok) {
      onToast(`${gate.message} (${lead.code})`, 'error');
      return;
    }
    if (!costGate.ok) {
      onToast(`${costGate.message} (${lead.code})`, 'error');
      return;
    }
    const subtotal = Math.round((lead.estimatedValue || 0) / 1.1);
    setLines([
      {
        id: `pl-${lead.id}`,
        description: lead.productInterest || lead.title,
        quantity: 1,
        costUnit: costGate.costVnd,
        sellUnit: subtotal
      }
    ]);
    setQuoteType(defaultQuoteType(lead.orderType));
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={start}
        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-[11px]"
      >
        Lập báo giá
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            className="w-full max-w-xl space-y-3 overflow-hidden rounded-2xl bg-white p-5 text-xs"
            onSubmit={async (event) => {
              event.preventDefault();
              try {
                if (!currentUser) return;
                const entity = legalEntityOf(lead.entity);
                const totals = sellingTotals(lines, 10);
                const cust = customers.find((item) => item.id === lead.customerId);
                // Người khác (hoặc thẻ khác) vừa lập trong lúc form đang mở: không ghi đè.
                const taken = leadQuoteBlock(lead, await storedQuote());
                if (taken) {
                  setOpen(false);
                  onToast(taken, 'info');
                  return;
                }
                const quoteId = leadQuoteId(lead.id);
                const quote = {
                  id: quoteId,
                  code: nextSeriesCode(quotes.map((item) => item.code), `BG-${vietnamYear()}-`, { suffix: `/${entity}`, floor: 101 }),
                  date: vietnamDate(),
                  validUntil: vietnamDate(30),
                  customerId: lead.customerId,
                  customerName: lead.customerName,
                  customerTaxId: cust?.taxId || '',
                  customerAddress: cust?.address || '',
                  customerRep: cust?.representative || lead.contactPerson,
                  customerPosition: cust?.position || 'Giám đốc',
                  customerPhone: cust?.phone || lead.phone,
                  subject: lead.title,
                  quoteType,
                  items: lines.map((line) => ({
                    id: line.id,
                    itemCode: 'HANG-MUC',
                    description: line.description,
                    category: 'Thiết bị phần cứng' as const,
                    unit: 'Bộ',
                    quantity: line.quantity,
                    unitPrice: line.sellUnit,
                    amount: line.quantity * line.sellUnit,
                    warrantyMonths: 24
                  })),
                  subtotal: totals.subtotal,
                  vatRate: 10,
                  vatAmount: totals.vatAmount,
                  totalAmount: totals.totalAmount,
                  deliveryTerms: 'Theo thỏa thuận trên hợp đồng.',
                  paymentTerms: 'Theo thỏa thuận trên hợp đồng.',
                  warrantyTerms: 'Theo chính sách bảo hành sản phẩm.',
                  status: 'PENDING_APPROVAL' as const,
                  entity,
                  opportunityId: lead.id,
                  orderType: lead.orderType,
                  costLines: lines,
                  costTotal: totals.costTotal,
                  marginPercent: totals.marginPercent,
                  updatedAt: new Date().toISOString()
                };
                await upsertQuote(quote);
                await upsertApproval(
                  buildSalesApproval({
                    id: `apr-quote-${quote.id}`,
                    title: `Tờ trình giá ${quote.code} — ${quote.customerName}`,
                    dept: currentUser.departmentName || 'Phòng Kinh doanh',
                    requester: currentUser.fullName,
                    requesterUid: currentUser.id,
                    createdByUid: auth.currentUser?.uid || currentUser.id,
                    entity,
                    sourceType: 'erp_quotes',
                    sourceId: quote.id,
                    moduleCode: 'KD05',
                    kind: 'PRICE_SHEET',
                    amountVnd: quote.totalAmount,
                    orderType: lead.orderType,
                    thresholdVnd: settings.amountThresholdVnd,
                    slaWorkingDays: settings.slaWorkingDays,
                    priceLines: lines,
                    quoteItems: quote.items
                  })
                );
                if (shouldAdvanceLeadStage(lead.stage, 'QUOTING')) {
                  await upsertLead(withLeadStage(lead, 'QUOTING', currentUser.fullName || 'Kinh doanh', 'Tự động chuyển bước khi lập báo giá'));
                }
                setOpen(false);
                onToast(`Đã lập tờ trình giá ${quote.code}.`, 'success');
                onDone();
              } catch (error) {
                onToast(error instanceof Error ? error.message : 'Không lập được báo giá.', 'error');
              }
            }}
          >
            <h4 className="text-sm font-bold">Tờ trình giá — {lead.code}</h4>
            <p className="text-slate-500">Một tờ trình gồm giá vốn, biên lợi nhuận và giá bán.</p>
            <label className="block font-semibold text-slate-700">
              Loại báo giá
              <select
                value={quoteType}
                onChange={(e) => setQuoteType(e.target.value as QuoteType)}
                className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal"
              >
                {QUOTE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {QUOTE_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-12 gap-2 text-[10px] font-bold uppercase text-slate-400">
              <span className="col-span-4">Hạng mục</span>
              <span className="col-span-2">SL</span>
              <span className="col-span-3">Giá vốn</span>
              <span className="col-span-3">Giá bán</span>
            </div>
            <PriceLinesEditor lines={lines} onChange={setLines} inputQuotes={lead.inputQuotes || []} />
            {(lead.inputQuotes || []).length === 0 ? (
              <p className="text-amber-800">
                Chưa có báo giá đầu vào của nhà cung cấp. Nên nhập ở nút "Hồ sơ dự án" để giá vốn lấy theo báo giá NCC (vẫn gõ tay được).
              </p>
            ) : (
              <p className="text-slate-500">Chọn nhà cung cấp ở từng dòng để giá vốn lấy theo báo giá đầu vào.</p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-slate-100 px-3 py-1.5">
                Đóng
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white">
                Trình duyệt giá
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function ContractPlanControl({
  contract,
  onToast
}: {
  contract: ERPContract;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser, executionPlans, approvals, salesSettings, leads, quotes, upsertExecutionPlan, upsertApproval } = useERP();
  const [open, setOpen] = useState(false);
  const plan = executionPlans.find((item) => item.contractId === contract.id);
  const [kickoff, setKickoff] = useState(() => kickoffDraftFrom(plan));
  const costEstimate = useMemo(
    () => planCostEstimate(selectApprovedPriceSheet(approvals, contract, quotes)),
    [approvals, contract, quotes]
  );
  const [title, setTitle] = useState(plan?.title || planTitleForEntity(contract.entity));
  const [milestones, setMilestones] = useState<PlanMilestone[]>(
    plan?.milestones?.length
      ? plan.milestones
      : [{ id: 'ms-1', title: '', owner: currentUser?.fullName || '', startDate: '', dueDate: '' }]
  );
  const [availableHeadcount, setAvailableHeadcount] = useState<number | undefined>(plan?.availableHeadcount);
  const ready = contractReadyForPlan(contract);
  const lead = leads.find((item) => item.id === contract.opportunityId);
  const production = contract.entity === 'MVN';
  const rdOrder = isRdOrderType(contract.orderType || lead?.orderType);
  const settings = resolveSalesSettings(salesSettings, contract.entity);
  const label = PLAN_STATUS_LABELS[plan?.status || ''] || 'Chưa có kế hoạch';

  const preview = useMemo(
    () => routeForAmount(contract.value || 0, contract.orderType || lead?.orderType, settings.amountThresholdVnd),
    [contract.value, contract.orderType, lead?.orderType, settings.amountThresholdVnd]
  );

  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-bold text-amber-200">
        {planTitleForEntity(contract.entity)}: {label}
      </div>
      {!ready && !plan && <div className="text-[10px] text-rose-300">Chờ Ban TGĐ duyệt hợp đồng rồi mới trình kế hoạch.</div>}
      <button
        type="button"
        onClick={() => {
          setKickoff(kickoffDraftFrom(plan));
          setOpen(true);
        }}
        className="w-full rounded-lg border border-amber-300/40 px-2 py-1.5 text-[11px] font-bold text-amber-100"
      >
        {plan ? 'Xem / trình lại kế hoạch' : 'Lập kế hoạch'}
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            className="max-h-[85vh] w-full max-w-lg space-y-3 overflow-auto rounded-2xl bg-white p-5 text-xs text-slate-800"
            onSubmit={async (event) => {
              event.preventDefault();
              try {
                const keepAgreement = agreementUnchanged(plan, kickoff);
                const agreementGate = keepAgreement
                  ? null
                  : kickoff.agreedOn || kickoff.note.trim() || kickoff.evidence.trim()
                    ? buildCustomerAgreement(
                        { agreedOn: kickoff.agreedOn, note: kickoff.note, evidence: kickoff.evidence },
                        { uid: auth.currentUser?.uid || '', name: currentUser?.fullName || '' }
                      )
                    : null;
                if (agreementGate && !agreementGate.ok) {
                  onToast(agreementGate.message, 'error');
                  return;
                }
                const customerAgreement = keepAgreement ? plan?.customerAgreement || null : agreementGate?.ok ? agreementGate.value : null;
                const submitIssue = planSubmitIssue({ contract, agreement: customerAgreement });
                if (!ready || submitIssue) {
                  onToast(submitIssue || 'Hợp đồng chưa được Ban Tổng Giám đốc duyệt.', 'error');
                  return;
                }
                const leadGate = normalizeLeadtimes({
                  purchaseDays: kickoff.purchaseDays,
                  techDays: kickoff.techDays,
                  supplierDays: kickoff.supplierDays,
                  note: kickoff.leadNote
                });
                if (!leadGate.ok) {
                  onToast(leadGate.message, 'error');
                  return;
                }
                const modelIssue = rdContractModelIssue(contract, lead?.orderType);
                if (modelIssue) {
                  onToast(modelIssue, 'error');
                  return;
                }
                const uid = auth.currentUser?.uid;
                if (!currentUser || !uid) {
                  onToast('Cần đăng nhập lại trước khi trình kế hoạch.', 'error');
                  return;
                }
                const filled = milestones.filter((step) => step.title.trim() && step.owner.trim() && step.dueDate);
                if (filled.length === 0) {
                  onToast('Cần ít nhất một mốc có tên, người phụ trách và ngày xong.', 'error');
                  return;
                }
                const productionIssue = productionPlanIssue(contract.entity, filled);
                if (productionIssue) {
                  onToast(productionIssue, 'error');
                  return;
                }
                const entity = legalEntityOf(contract.entity);
                const planId = plan?.id || `plan-${contract.id}`;
                const basePlan = buildExecutionPlan({
                  id: planId,
                  code: (plan?.code || `KH-${contract.code}`).slice(0, 64),
                  entity,
                  title: title.trim() || planTitleForEntity(entity),
                  contractId: contract.id,
                  contractCode: contract.code,
                  opportunityId: contract.opportunityId,
                  milestones: filled,
                  status: 'PENDING',
                  amountVnd: contract.value || 0,
                  orderType: contract.orderType || lead?.orderType,
                  thresholdVnd: settings.amountThresholdVnd,
                  requesterUid: plan?.requesterUid || uid,
                  createdByUid: plan?.createdByUid || uid,
                  approvalId: `apr-plan-${planId}`
                });
                const nextPlan = { ...basePlan, customerAgreement, costEstimate, leadtimes: leadGate.value };
                const approvalBase = {
                  id: `apr-plan-${planId}`,
                  title: `${planTitleForEntity(entity)} ${contract.code}`,
                  dept: currentUser.departmentName || 'Phòng Kinh doanh',
                  requester: currentUser.fullName,
                  requesterUid: currentUser.id,
                  createdByUid: uid,
                  entity,
                  sourceType: 'erp_execution_plans',
                  sourceId: planId,
                  moduleCode: 'KD07',
                  kind: 'EXECUTION_PLAN' as const,
                  amountVnd: contract.value || 0,
                  orderType: nextPlan.orderType,
                  thresholdVnd: settings.amountThresholdVnd,
                  slaWorkingDays: settings.slaWorkingDays,
                  milestones: filled,
                  brief: title
                };
                const previous = approvals.find((item) => item.id === approvalBase.id);
                const request =
                  previous?.status === 'Từ chối'
                    ? resubmitSalesApproval(
                        previous,
                        {
                          amountVnd: contract.value || 0,
                          orderType: nextPlan.orderType,
                          milestones: filled,
                          brief: title,
                          title: approvalBase.title
                        },
                        settings
                      )
                    : buildSalesApproval(approvalBase);
                if (previous?.status === 'Đã phê duyệt') {
                  onToast('Kế hoạch đã được duyệt.', 'info');
                  return;
                }
                await upsertExecutionPlan(
                  production && availableHeadcount ? { ...nextPlan, availableHeadcount } : nextPlan
                );
                await upsertApproval(request);
                setOpen(false);
                onToast(`Đã trình ${planTitleForEntity(entity)} tới ${ROUTE_LABELS[preview]}.`, 'success');
              } catch (error) {
                onToast(error instanceof Error ? error.message : 'Không trình được kế hoạch.', 'error');
              }
            }}
          >
            <h4 className="text-sm font-bold text-slate-900">{planTitleForEntity(contract.entity)}</h4>
            {!ready && <p className="font-bold text-rose-700">{planContractIssue(contract)}</p>}
            <input value={title} onChange={(event) => setTitle(event.target.value)} className="w-full rounded-lg border border-slate-300 p-2" />
            {rdOrder && (
              <RdTemplateButton
                owner={currentUser?.fullName || ''}
                onApply={(next) => {
                  const typed = milestones.some((step) => step.title.trim());
                  if (!typed || window.confirm('Thay các mốc đang soạn bằng mẫu kế hoạch R&D?')) setMilestones(next);
                }}
              />
            )}
            <MilestoneEditor milestones={milestones} onChange={setMilestones} production={production} />
            {production && (
              <PlanLoadPreview
                milestones={milestones}
                availableHeadcount={availableHeadcount}
                onHeadcount={setAvailableHeadcount}
                orderQuantity={contractOrderQuantity(contract.items)}
              />
            )}
            <PlanKickoffFields
              draft={kickoff}
              onChange={setKickoff}
              costLine={costEstimateLine(costEstimate)}
              recordedBy={plan?.customerAgreement?.by}
            />
            <p className="text-slate-500">Tuyến dự kiến: {ROUTE_LABELS[preview]}.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-slate-100 px-3 py-1.5">
                Đóng
              </button>
              <button type="submit" disabled={!ready} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
                Trình duyệt
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function PlanStatusStrip({
  entity,
  heading
}: {
  entity: LegalEntityId;
  heading: string;
}) {
  const { executionPlans } = useERP();
  const rows = executionPlans.filter((item) => entity === 'ALL' || item.entity === entity);
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
      <div className="font-bold text-slate-800">{heading}</div>
      {rows.length === 0 && <p className="mt-1 text-slate-500">Chưa có kế hoạch nào được trình.</p>}
      <ul className="mt-2 space-y-1">
        {rows.slice(0, 8).map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {item.contractCode || item.code} — {item.title}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 font-bold text-slate-700">
              {PLAN_STATUS_LABELS[item.status] || item.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
