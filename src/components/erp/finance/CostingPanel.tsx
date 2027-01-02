import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import { periodBounds, periodLabel } from '../../../accounting/bankLedger';
import { downloadXlsx } from '../../../accounting/bankLedgerExport';
import { buildGeneralLedger, MAX_JOURNAL_LINES, type StoredJournalDoc } from '../../../accounting/generalLedger';
import { journalPayload } from '../../../accounting/journalDocs';
import { adaptStockIssues, issueJournalLines, MATERIAL_ISSUE_PURPOSE, unpostedIssues, type MaterialIssue } from '../../../accounting/materialIssues';
import { pendingCosting, repricedIssues, repricedLines } from '../../../accounting/costingGuards';
import { useStockDocs } from '../../../lib/stockApi';
import {
  BASIS_LABELS,
  contractsWithCost,
  COSTING_PURPOSE,
  costingRecord,
  DEFAULT_COSTING_CONFIG,
  runCosting,
  WIP_METHOD_LABELS,
  type AllocationBasis,
  type OrderCostInput,
  type WipMethod
} from '../../../accounting/productCosting';
import { buildCostingXlsx } from '../../../accounting/productCostingExport';
import type { CompanyEntity, PeriodMode } from '../../../accounting/types';
import { saveErrorText } from '../../../utils/saveErrorText';

interface CostingPanelProps {
  entries: readonly StoredJournalDoc[];
  entity: CompanyEntity;
  todayIso: string;
  mayPrepare: boolean;
  actorName: string;
  onSave: (entry: { id: string } & Record<string, unknown>) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  /** Thay nguồn dòng thẻ kho (dùng khi thử). Mặc định đọc erp_stock kind MOVE của pháp nhân. */
  materialIssues?: readonly MaterialIssue[];
}

const cls = 'p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs';
const vnd = (n: number) => (n ? n.toLocaleString('vi-VN') : '-');

export default function CostingPanel({ entries, entity, todayIso, mayPrepare, actorName, onSave, onShowToast, materialIssues }: CostingPanelProps) {
  // Dòng thẻ kho của phân hệ Kho (functions/src/stock.ts). Không có quyền đọc kho thì báo, không chặn tính giá thành.
  const stock = useStockDocs(entity, 'MOVE', {}, !materialIssues);
  const issuesSource = useMemo(() => materialIssues || adaptStockIssues(stock.docs), [materialIssues, stock.docs]);
  const [mode, setMode] = useState<PeriodMode>('month');
  const [year, setYear] = useState(Number(todayIso.slice(0, 4)));
  const [month, setMonth] = useState(Number(todayIso.slice(5, 7)));
  const [quarter, setQuarter] = useState(Math.floor((Number(todayIso.slice(5, 7)) - 1) / 3) + 1);
  const [basis, setBasis] = useState<AllocationBasis>(DEFAULT_COSTING_CONFIG.basis);
  const [wipMethod, setWipMethod] = useState<WipMethod>(DEFAULT_COSTING_CONFIG.wipMethod);
  const [inputs, setInputs] = useState<Record<string, OrderCostInput>>({});
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const range = periodBounds({ mode, year, month, quarter, customFrom: '', customTo: '' });
  const label = range ? periodLabel(mode, range, month, quarter) : '';
  const ledger = useMemo(() => buildGeneralLedger(entries, entity), [entries, entity]);
  const config = useMemo(() => ({ ...DEFAULT_COSTING_CONFIG, basis, wipMethod }), [basis, wipMethod]);
  const codes = useMemo(() => {
    const found = range ? contractsWithCost(ledger, range.to, config) : [];
    for (const code of Object.keys(inputs)) if (!found.includes(code)) found.push(code);
    return found;
  }, [ledger, range?.to, config, inputs]);
  const orders: OrderCostInput[] = codes.map(
    (code) => inputs[code] || { contractCode: code, status: 'WIP', finishedAccount: '632' }
  );
  const result = useMemo(
    () => (range ? runCosting({ ledger, entries, period: range, orders, config }) : null),
    [ledger, entries, range?.from, range?.to, JSON.stringify(orders), config]
  );
  const unposted = useMemo(() => unpostedIssues(issuesSource, entries, entity, range?.to), [issuesSource, entries, entity, range?.to]);
  const pendingIssues = unposted.filter((i) => i.costFinal);
  const waitingIssues = unposted.filter((i) => !i.costFinal);
  const repriced = useMemo(() => repricedIssues(issuesSource, entries, entity, range?.to), [issuesSource, entries, entity, range?.to]);
  const waitingCosting = useMemo(() => pendingCosting(entries, entity), [entries, entity]);

  const patch = (code: string, next: Partial<OrderCostInput>) =>
    setInputs((prev) => ({ ...prev, [code]: { ...(prev[code] || { contractCode: code, status: 'WIP', finishedAccount: '632' }), ...next } }));

  const saveJournal = async (lines: ReturnType<typeof issueJournalLines>, note: string, purpose: string, more: Record<string, unknown> = {}) => {
    if (!range || !lines.length) return;
    if (lines.length > MAX_JOURNAL_LINES) {
      onShowToast(`Một chứng từ tối đa ${MAX_JOURNAL_LINES} dòng. Tính giá thành theo nhóm đơn nhỏ hơn.`, 'error');
      return;
    }
    setBusy(true);
    try {
      await onSave({ ...journalPayload({ entity, date: range.to, note, lines, purpose, preparedBy: actorName }), ...more });
      onShowToast('Đã lập chứng từ, chờ Kế toán trưởng duyệt rồi mới vào sổ.', 'success');
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không lưu được chứng từ.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportXlsx = async () => {
    if (!result) return;
    try {
      downloadXlsx(await buildCostingXlsx(result, entity, label, config), `Gia-thanh-${entity}-${range?.from}_${range?.to}.xlsx`);
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không tạo được file Excel.', 'error');
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <p className="text-[11px] text-slate-500">
        Tập hợp chi phí theo mã đơn: 621 NVL trực tiếp, 622 nhân công, 627 sản xuất chung. Chi phí không gắn đơn được phân bổ theo tiêu thức chọn
        dưới đây. Kết chuyển Nợ 154 / Có 621, 622, 627 rồi Nợ 155 (nhập kho) hoặc 632 (giao thẳng) / Có 154.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select value={mode} onChange={(e) => setMode(e.target.value as PeriodMode)} className={cls} aria-label="Loại kỳ">
          <option value="month">Tháng</option>
          <option value="quarter">Quý</option>
          <option value="year">Năm</option>
        </select>
        {mode === 'month' && (
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={cls} aria-label="Tháng">
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                Tháng {i + 1}
              </option>
            ))}
          </select>
        )}
        {mode === 'quarter' && (
          <select value={quarter} onChange={(e) => setQuarter(Number(e.target.value))} className={cls} aria-label="Quý">
            {[1, 2, 3, 4].map((q) => (
              <option key={q} value={q}>
                Quý {q}
              </option>
            ))}
          </select>
        )}
        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${cls} w-24`} aria-label="Năm" />
        <label className="flex items-center gap-1 font-semibold">
          Phân bổ theo
          <select value={basis} onChange={(e) => setBasis(e.target.value as AllocationBasis)} className={cls}>
            {(Object.keys(BASIS_LABELS) as AllocationBasis[]).map((k) => (
              <option key={k} value={k}>
                {BASIS_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 font-semibold">
          Dở dang
          <select value={wipMethod} onChange={(e) => setWipMethod(e.target.value as WipMethod)} className={cls}>
            {(Object.keys(WIP_METHOD_LABELS) as WipMethod[]).map((k) => (
              <option key={k} value={k}>
                {WIP_METHOD_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={exportXlsx} disabled={!result} className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold flex items-center gap-1.5">
          <Download className="w-3.5 h-3.5" aria-hidden /> Xuất Excel
        </button>
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
        {stock.capped && !materialIssues && (
          <p role="alert" className="mb-1 font-semibold text-amber-900">
            Thẻ kho đã chạm mức 1.000 dòng mà phần mềm tải một lần: có thể còn dòng xuất kho chưa hiện ở đây và chưa được ghi sổ. Báo quản trị trước khi kết chuyển giá thành.
          </p>
        )}
        {stock.failed ? (
          <>Không đọc được thẻ kho (cần quyền xem Kho). Vẫn tính được giá thành từ chứng từ đã ghi Nợ 621.</>
        ) : stock.loading && !materialIssues ? (
          <>Đang đọc thẻ kho…</>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {pendingIssues.length === 0
                ? 'Thẻ kho: không còn dòng xuất cho sản xuất (621, 627) chưa ghi sổ đến cuối kỳ.'
                : `Thẻ kho: ${pendingIssues.length} dòng xuất / trả lại cho sản xuất chưa ghi sổ (${vnd(pendingIssues.reduce((s, i) => s + (i.outbound ? i.amount : -i.amount), 0))} đ).`}
              {waitingIssues.length > 0 && ` ${waitingIssues.length} dòng chờ khóa sổ kho kỳ này để chốt giá xuất (Kế toán hoặc Ban TGĐ bấm Khóa sổ ở phân hệ 09, tab Khóa sổ).`}
            </span>
            {mayPrepare && pendingIssues.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => saveJournal(issueJournalLines(pendingIssues.slice(0, MAX_JOURNAL_LINES)), `Ghi sổ xuất kho cho sản xuất ${label}`, MATERIAL_ISSUE_PURPOSE)}
                className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold"
              >
                {pendingIssues.length > MAX_JOURNAL_LINES ? `Ghi sổ ${MAX_JOURNAL_LINES} dòng đầu` : 'Lập chứng từ ghi sổ xuất kho'}
              </button>
            )}
          </div>
        )}
      </div>

      {repriced.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
          <span>
            {repriced.length} dòng kho đã ghi sổ nhưng giá xuất đã đổi sau khi kho khóa lại kỳ. Sổ kế toán lệch thẻ kho{' '}
            {repriced.reduce((s, r) => s + (r.issue.outbound ? r.diff : -r.diff), 0).toLocaleString('vi-VN')} đ.
          </span>
          {mayPrepare && (
            <button
              type="button"
              disabled={busy}
              onClick={() => saveJournal(repricedLines(repriced.slice(0, MAX_JOURNAL_LINES)), `Điều chỉnh giá xuất kho theo kỳ khóa lại ${label}`, MATERIAL_ISSUE_PURPOSE)}
              className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold"
            >
              Lập chứng từ điều chỉnh
            </button>
          )}
        </div>
      )}
      {waitingCosting.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
          Chứng từ giá thành {waitingCosting.map((e) => e.code || e.id).join(', ')} đang chờ duyệt. Duyệt hoặc từ chối xong mới lập tiếp, để không kết chuyển hai lần.
        </div>
      )}

      {result?.issues.map((issue, i) => (
        <div key={i} className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${issue.level === 'error' ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> {issue.message}
        </div>
      ))}

      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full">
          <thead className="bg-slate-100 text-slate-700 font-semibold">
            <tr>
              <th className="p-2 text-left">Mã đơn</th>
              <th className="p-2 text-left">Tình trạng</th>
              <th className="p-2 text-right">SL xong</th>
              <th className="p-2 text-right">SL dở / % xong</th>
              {basis === 'LABOUR_HOURS' && <th className="p-2 text-right">Giờ công</th>}
              <th className="p-2 text-right">Dở dang đầu</th>
              <th className="p-2 text-right">621</th>
              <th className="p-2 text-right">622</th>
              <th className="p-2 text-right">627</th>
              <th className="p-2 text-right">Dở dang cuối</th>
              <th className="p-2 text-right">Giá thành</th>
              <th className="p-2 text-right">Giá đơn vị</th>
              <th className="p-2 text-left">Vào TK</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {result && result.orders.length === 0 && (
              <tr>
                <td colSpan={13} className="p-3 text-center text-slate-500">
                  Chưa có chi phí sản xuất nào gắn mã đơn đến cuối kỳ này.
                </td>
              </tr>
            )}
            {result?.orders.map((o) => {
              const input = orders.find((x) => x.contractCode === o.contractCode)!;
              const sum = (c: { material: number; labour: number; overhead: number }) => c.material + c.labour + c.overhead;
              return (
                <tr key={o.contractCode}>
                  <td className="p-2 font-mono font-bold">{o.contractCode}</td>
                  <td className="p-1">
                    <select aria-label={`Tình trạng ${o.contractCode}`} value={input.status} onChange={(e) => patch(o.contractCode, { status: e.target.value as OrderCostInput['status'] })} className={cls}>
                      <option value="WIP">Đang làm</option>
                      <option value="PARTIAL">Xong một phần</option>
                      <option value="DONE">Đã xong</option>
                    </select>
                  </td>
                  <td className="p-1 text-right">
                    <input type="number" min={0} aria-label={`Số lượng xong ${o.contractCode}`} value={input.completedQty || ''} onChange={(e) => patch(o.contractCode, { completedQty: Number(e.target.value) })} className={`${cls} w-20 text-right`} />
                  </td>
                  <td className="p-1 text-right whitespace-nowrap">
                    {input.status === 'PARTIAL' && (
                      <>
                        <input type="number" min={0} aria-label={`Số lượng dở ${o.contractCode}`} value={input.wipQty || ''} onChange={(e) => patch(o.contractCode, { wipQty: Number(e.target.value) })} className={`${cls} w-16 text-right`} />{' '}
                        <input type="number" min={0} max={100} aria-label={`Phần trăm xong ${o.contractCode}`} value={input.wipPercent || ''} onChange={(e) => patch(o.contractCode, { wipPercent: Number(e.target.value) })} className={`${cls} w-14 text-right`} />
                      </>
                    )}
                  </td>
                  {basis === 'LABOUR_HOURS' && (
                    <td className="p-1 text-right">
                      <input type="number" min={0} aria-label={`Giờ công ${o.contractCode}`} value={input.labourHours || ''} onChange={(e) => patch(o.contractCode, { labourHours: Number(e.target.value) })} className={`${cls} w-20 text-right`} />
                    </td>
                  )}
                  <td className="p-2 text-right font-mono">{vnd(sum(o.openingWip))}</td>
                  <td className="p-2 text-right font-mono">{vnd(o.direct.material)}</td>
                  <td className="p-2 text-right font-mono">{vnd(o.direct.labour + o.allocated.labour)}</td>
                  <td className="p-2 text-right font-mono">{vnd(o.direct.overhead + o.allocated.overhead)}</td>
                  <td className="p-2 text-right font-mono">{vnd(sum(o.wipEnd))}</td>
                  <td className="p-2 text-right font-mono font-bold">{vnd(o.finishedTotal)}</td>
                  <td className="p-2 text-right font-mono">{o.unitCost ? vnd(o.unitCost) : '-'}</td>
                  <td className="p-1">
                    <select aria-label={`Tài khoản nhận ${o.contractCode}`} value={input.finishedAccount} onChange={(e) => patch(o.contractCode, { finishedAccount: e.target.value as OrderCostInput['finishedAccount'] })} className={cls}>
                      <option value="632">632 Giá vốn</option>
                      <option value="155">155 Thành phẩm</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Thêm mã đơn chưa có chi phí" aria-label="Thêm mã đơn" className={cls} />
        <button
          type="button"
          onClick={() => {
            const code = extra.trim();
            if (code) patch(code, {});
            setExtra('');
          }}
          disabled={!extra.trim()}
          title={extra.trim() ? undefined : 'Nhập mã đơn trước'}
          className="px-3 py-2 rounded-xl border border-slate-300 font-bold disabled:opacity-50"
        >
          Thêm đơn
        </button>
        {mayPrepare && result && (
          <button
            type="button"
            disabled={busy || waitingCosting.length > 0 || !result.lines.length || result.issues.some((i) => i.level === 'error')}
            onClick={() =>
              saveJournal(result.lines, `Kết chuyển chi phí, tính giá thành ${label}`, COSTING_PURPOSE, {
                costing: costingRecord(result.orders),
                costingConfig: { basis, wipMethod }
              })
            }
            className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-50"
          >
            Lập bút toán kết chuyển giá thành
          </button>
        )}
      </div>
    </div>
  );
}
