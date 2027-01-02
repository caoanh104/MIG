import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Info, Plus, Trash2 } from 'lucide-react';
import { periodBounds, periodLabel } from '../../../accounting/bankLedger';
import { vietnamToday, viFromIso } from '../../../accounting/bankCatalogue';
import { effectiveChartFor, openAccounts } from '../../../accounting/chartCatalogue';
import { chartLabel } from '../../../accounting/chartOfAccounts';
import {
  buildFinancialReport,
  buildFinancialReportXlsx,
  financialReportFileName,
  type FinancialReport
} from '../../../accounting/financialReportExport';
import { buildClosingLines, CLOSING_PURPOSE, type StatementRow } from '../../../accounting/financialStatements';
import { buildRetainedLines, closingOverrun, pendingPeriodEnd, priorYearUnclosed, RETAINED_PURPOSE, retainedOverrun } from '../../../accounting/periodEnd';
import {
  buildGeneralLedger,
  isCashAccount,
  isGeneralJournal,
  isOpeningBalance,
  openingDocId,
  openingTotals,
  parseJournalLines,
  parseOpeningLines,
  validateJournalLines,
  type LedgerIssue,
  type OpeningLine,
  type StoredJournalDoc,
  type StoredJournalLine
} from '../../../accounting/generalLedger';
import { journalPayload, journalTotal, openingPayload, validateOpening } from '../../../accounting/journalDocs';
import { downloadXlsx } from '../../../accounting/bankLedgerExport';
import { asCompanyEntity, outsideAccountMessage } from '../../../accounting/posting';
import { FORM_CITATIONS, REGIME_NAMES, regimeOfDay, TT133_REMINDER } from '../../../accounting/regime';
import type { ChartAccount, CompanyEntity, PeriodMode } from '../../../accounting/types';
import type { LegalEntityId } from '../../../types/mig';
import CostingPanel from './CostingPanel';
import FixedAssetsPanel from './FixedAssetsPanel';
import InvoicePanel from './InvoicePanel';
import PurchasePanel from './PurchasePanel';
import { assetApprovalBlock } from '../../../accounting/assetJournals';
import { purchaseApprovalBlock, rejectedTogether } from '../../../accounting/journalDecision';
import StockLedgerPanel from './StockLedgerPanel';
import { StockFeedNotice } from './StockFeedNotice';
import { isStockJournal, mergeStockJournals, monthNames, provisionalMonths } from '../../../accounting/stockLedger';
import { useStockLedger, type StockFeed } from '../../../lib/stockLedgerFeed';
import { saveErrorText } from '../../../utils/saveErrorText';
import { CONTEXT_LIST_CAP } from '../../../utils/listCap';
import type { ERPPayment } from '../../../types/erp';

type SaveEntry = (entry: { id: string } & Record<string, unknown>) => Promise<void>;

interface FinancialReportsPanelProps {
  selectedEntity: LegalEntityId;
  /** Đã qua annotateReceiptJournals. */
  entries: readonly StoredJournalDoc[];
  /** Phiếu thu, để báo phiếu đã xác nhận tiền mà chưa vào sổ. */
  payments: readonly ERPPayment[];
  ledgerReady: boolean;
  ledgerFailed?: boolean;
  /** Kế toán viên, Kế toán trưởng, Ban TGĐ: lập chứng từ tổng hợp. */
  mayPrepare: boolean;
  /** Kế toán trưởng, Ban TGĐ: duyệt chứng từ tổng hợp và số dư đầu kỳ. */
  mayApprove: boolean;
  actorName: string;
  onSave: SaveEntry;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const COMPANIES: CompanyEntity[] = ['MIG', 'MVN', 'MSG'];
const vnd = (n: number) => (n ? (n < 0 ? `(${Math.abs(n).toLocaleString('vi-VN')})` : n.toLocaleString('vi-VN')) : '-');
const inputCls = 'p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs';

function IssueList({ issues }: { issues: LedgerIssue[] }) {
  if (!issues.length) {
    return (
      <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
        <CheckCircle2 className="w-4 h-4" aria-hidden /> Số liệu khớp, không có cảnh báo.
      </div>
    );
  }
  return (
    <ul className="space-y-1.5">
      {issues.map((issue, index) => (
        <li
          key={`${issue.code}-${index}`}
          className={`flex items-start gap-2 text-xs rounded-lg px-3 py-2 border ${
            issue.level === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : issue.level === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          {issue.level === 'info' ? <Info className="w-4 h-4 shrink-0" aria-hidden /> : <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />}
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  );
}

function StatementTable({ rows, currentLabel, compareLabel }: { rows: StatementRow[]; currentLabel: string; compareLabel: string }) {
  return (
    <div className="overflow-x-auto border border-slate-200 rounded-xl">
      <table className="w-full text-xs">
        <thead className="bg-slate-100 text-slate-700 font-semibold">
          <tr>
            <th className="p-2 text-left">Chỉ tiêu</th>
            <th className="p-2 text-center w-16">Mã số</th>
            <th className="p-2 text-right w-40">{currentLabel}</th>
            <th className="p-2 text-right w-40">{compareLabel}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, index) => (
            <tr key={`${row.code}-${index}`} className={row.bold ? 'font-bold bg-slate-50/60' : ''}>
              <td className="p-2">{row.label}</td>
              <td className="p-2 text-center font-mono">{row.code}</td>
              <td className="p-2 text-right font-mono tabular-nums">{row.code ? vnd(row.current) : ''}</td>
              <td className="p-2 text-right font-mono tabular-nums">{row.code ? vnd(row.compare) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STATEMENT_TITLES = { b02: 'BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH', b03: 'BÁO CÁO LƯU CHUYỂN TIỀN TỆ' } as const;

/** Tên, số hiệu mẫu và căn cứ của báo cáo, giống dòng đầu trong file Excel. */
function StatementHeading({ report, tab }: { report: FinancialReport; tab: 'b01' | 'b02' | 'b03' }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <h4 className="text-sm font-bold text-slate-900">{tab === 'b01' ? report.b01Title : STATEMENT_TITLES[tab]}</h4>
      <div className="text-right text-[11px] text-slate-600">
        <div className="font-bold">Mẫu số {tab.toUpperCase()} - DN</div>
        <div className="italic">{FORM_CITATIONS[report.regime]}</div>
      </div>
    </div>
  );
}

export default function FinancialReportsPanel(source: FinancialReportsPanelProps) {
  const { selectedEntity, ledgerReady, ledgerFailed } = source;
  const today = vietnamToday();
  const locked = selectedEntity === 'MIG' || selectedEntity === 'MVN' || selectedEntity === 'MSG';
  const [pick, setPick] = useState<CompanyEntity>('MIG');
  const entity: CompanyEntity = locked ? (selectedEntity as CompanyEntity) : pick;
  const [screen, setScreen] = useState<'reports' | 'journals' | 'opening' | 'costing' | 'invoices' | 'stock' | 'purchase' | 'assets'>('reports');
  // Phiếu kho tự lên sổ: ghép một lần ở đây, mọi màn bên dưới dùng chung.
  const stock = useStockLedger(entity);
  const entries = useMemo(() => mergeStockJournals(source.entries, stock.journals), [source.entries, stock.journals]);
  const props = { ...source, entries };

  if (ledgerFailed) {
    return <div className="p-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">Không đọc được sổ kế toán. Tải lại trang rồi thử lại.</div>;
  }
  if (!ledgerReady) {
    return <div className="p-4 text-xs text-slate-500">Đang tải sổ kế toán…</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl" role="tablist">
          {(
            [
              ['reports', 'Báo cáo tài chính'],
              ['journals', 'Chứng từ tổng hợp'],
              ['opening', 'Số dư đầu kỳ'],
              ['costing', 'Giá thành (TK 154)'],
              ['invoices', 'Hóa đơn GTGT'],
              ['purchase', 'Mua hàng, phải trả'],
              ['stock', 'Kho lên sổ'],
              ['assets', 'Tài sản, khấu hao']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={screen === id}
              onClick={() => setScreen(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${screen === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
          Pháp nhân
          <select
            value={entity}
            disabled={locked}
            onChange={(event) => setPick(event.target.value as CompanyEntity)}
            className={inputCls}
          >
            {COMPANIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {!locked && <span className="text-[11px] text-slate-500">Báo cáo lập riêng từng pháp nhân, không cộng gộp.</span>}
      </div>
      <StockFeedNotice feed={stock} />
      {screen === 'reports' && <ReportsView {...props} stock={stock} entity={entity} todayIso={today.iso} />}
      {screen === 'journals' && <JournalsView {...props} stock={stock} entity={entity} todayIso={today.iso} />}
      {screen === 'opening' && <OpeningView {...props} stock={stock} entity={entity} todayIso={today.iso} />}
      {screen === 'stock' && <StockLedgerPanel entries={entries} feed={stock} entity={entity} todayIso={today.iso} onShowToast={props.onShowToast} />}
      {screen === 'invoices' && (
        <InvoicePanel
          entries={entries}
          entity={entity}
          todayIso={today.iso}
          mayPrepare={props.mayPrepare}
          mayApprove={props.mayApprove}
          actorName={props.actorName}
          onSave={props.onSave}
          onShowToast={props.onShowToast}
        />
      )}
      {screen === 'purchase' && (
        <PurchasePanel
          key={entity}
          entries={entries}
          entity={entity}
          todayIso={today.iso}
          mayPrepare={props.mayPrepare}
          mayApprove={props.mayApprove}
          actorName={props.actorName}
          onSave={props.onSave}
          onShowToast={props.onShowToast}
        />
      )}
      {screen === 'assets' && (
        <FixedAssetsPanel
          key={entity}
          entries={entries}
          entity={entity}
          todayIso={today.iso}
          mayPrepare={props.mayPrepare}
          actorName={props.actorName}
          onShowToast={props.onShowToast}
        />
      )}
      {screen === 'costing' && (
        <CostingPanel
          entries={entries}
          stock={stock}
          entity={entity}
          todayIso={today.iso}
          mayPrepare={props.mayPrepare}
          actorName={props.actorName}
          onSave={props.onSave}
          onShowToast={props.onShowToast}
        />
      )}
    </div>
  );
}

type ViewProps = FinancialReportsPanelProps & { entity: CompanyEntity; todayIso: string; stock: StockFeed };

function usePeriod(todayIso: string) {
  const [mode, setMode] = useState<PeriodMode>('quarter');
  const [year, setYear] = useState(Number(todayIso.slice(0, 4)));
  const [month, setMonth] = useState(Number(todayIso.slice(5, 7)));
  const [quarter, setQuarter] = useState(Math.floor((Number(todayIso.slice(5, 7)) - 1) / 3) + 1);
  const range = periodBounds({ mode, year, month, quarter, customFrom: '', customTo: '' });
  const label = range ? periodLabel(mode, range, month, quarter) : '';
  const controls = (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <select value={mode} onChange={(e) => setMode(e.target.value as PeriodMode)} className={inputCls} aria-label="Loại kỳ">
        <option value="month">Tháng</option>
        <option value="quarter">Quý</option>
        <option value="year">Năm</option>
      </select>
      {mode === 'month' && (
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={inputCls} aria-label="Tháng">
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              Tháng {i + 1}
            </option>
          ))}
        </select>
      )}
      {mode === 'quarter' && (
        <select value={quarter} onChange={(e) => setQuarter(Number(e.target.value))} className={inputCls} aria-label="Quý">
          {[1, 2, 3, 4].map((q) => (
            <option key={q} value={q}>
              Quý {q}
            </option>
          ))}
        </select>
      )}
      <input
        type="number"
        value={year}
        min={2000}
        max={2100}
        onChange={(e) => setYear(Number(e.target.value))}
        className={`${inputCls} w-24`}
        aria-label="Năm"
      />
    </div>
  );
  return { range, label, controls };
}

function ReportsView({ entries, payments, stock, entity, todayIso, onShowToast }: ViewProps) {
  const { range, label, controls } = usePeriod(todayIso);
  const [tab, setTab] = useState<'b01' | 'b02' | 'b03' | 'tb'>('b01');
  const [exporting, setExporting] = useState(false);
  const report = useMemo(
    () => (range ? buildFinancialReport(entries, entity, range, label, undefined, { payments, cap: CONTEXT_LIST_CAP, stock }) : null),
    [entries, payments, stock.status, stock.truncated, stock.settings, stock.lines, entity, range?.from, range?.to, label]
  );

  const exportXlsx = async () => {
    if (!report) return;
    setExporting(true);
    try {
      const bytes = await buildFinancialReportXlsx(report);
      downloadXlsx(bytes, financialReportFileName(report));
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không tạo được file Excel.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {controls}
        <button
          type="button"
          onClick={exportXlsx}
          disabled={!report || exporting}
          className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" aria-hidden /> {exporting ? 'Đang xuất…' : 'Xuất Excel'}
        </button>
      </div>
      {!report ? (
        <div className="text-xs text-red-700">Kỳ báo cáo không hợp lệ.</div>
      ) : (
        <>
          <p className="text-[11px] text-slate-500">
            Số liệu lấy từ chứng từ đã duyệt trên hệ thống (phiếu thu đã xác nhận tiền, phiếu chi, chứng từ tổng hợp, số dư đầu kỳ) và phiếu kho. Mẫu biểu theo{' '}
            {REGIME_NAMES[report.regime]}. {TT133_REMINDER}
          </p>
          <IssueList issues={report.issues} />
          <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl w-fit" role="tablist">
            {(
              [
                ['b01', report.regime === 'TT99' ? 'B01-DN Tình hình tài chính' : 'B01-DN Cân đối kế toán'],
                ['b02', 'B02-DN Kết quả kinh doanh'],
                ['b03', 'B03-DN Lưu chuyển tiền tệ'],
                ['tb', 'Cân đối số phát sinh']
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
              >
                {text}
              </button>
            ))}
          </div>
          {tab !== 'tb' && <StatementHeading report={report} tab={tab} />}
          {tab === 'b01' && <StatementTable rows={report.balanceSheet.rows} currentLabel="Số cuối kỳ" compareLabel="Số đầu năm" />}
          {tab === 'b02' && <StatementTable rows={report.income} currentLabel={label} compareLabel={report.compareLabel} />}
          {tab === 'b03' && (
            <>
              <p className="text-[11px] text-slate-500">Phương pháp trực tiếp: phân loại theo tài khoản đối ứng với tiền mặt, tiền gửi.</p>
              <StatementTable rows={report.cashFlow} currentLabel={label} compareLabel={report.compareLabel} />
            </>
          )}
          {tab !== 'tb' && report.notes[tab].map((note) => (
            <p key={note} className="text-[11px] text-slate-600">
              {note}
            </p>
          ))}
          {tab === 'tb' && (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2 text-left">TK</th>
                    <th className="p-2 text-left">Tên tài khoản</th>
                    <th className="p-2 text-right">Dư Nợ đầu kỳ</th>
                    <th className="p-2 text-right">Dư Có đầu kỳ</th>
                    <th className="p-2 text-right">Phát sinh Nợ</th>
                    <th className="p-2 text-right">Phát sinh Có</th>
                    <th className="p-2 text-right">Dư Nợ cuối kỳ</th>
                    <th className="p-2 text-right">Dư Có cuối kỳ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {report.trial.rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-3 text-center text-slate-500 font-sans">
                        Kỳ này chưa có số dư hay phát sinh nào.
                      </td>
                    </tr>
                  )}
                  {report.trial.rows.map((row) => (
                    <tr key={row.code} className={row.level === 1 ? 'font-bold' : 'text-slate-600'}>
                      <td className="p-2">{row.code}</td>
                      <td className="p-2 font-sans">{row.name}</td>
                      <td className="p-2 text-right">{vnd(row.openingDebit)}</td>
                      <td className="p-2 text-right">{vnd(row.openingCredit)}</td>
                      <td className="p-2 text-right">{vnd(row.debit)}</td>
                      <td className="p-2 text-right">{vnd(row.credit)}</td>
                      <td className="p-2 text-right">{vnd(row.closingDebit)}</td>
                      <td className="p-2 text-right">{vnd(row.closingCredit)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold bg-slate-50">
                    <td className="p-2" />
                    <td className="p-2 font-sans">Tổng cộng</td>
                    <td className="p-2 text-right">{vnd(report.trial.totals.openingDebit)}</td>
                    <td className="p-2 text-right">{vnd(report.trial.totals.openingCredit)}</td>
                    <td className="p-2 text-right">{vnd(report.trial.totals.debit)}</td>
                    <td className="p-2 text-right">{vnd(report.trial.totals.credit)}</td>
                    <td className="p-2 text-right">{vnd(report.trial.totals.closingDebit)}</td>
                    <td className="p-2 text-right">{vnd(report.trial.totals.closingCredit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Mã đầu tiên không thuộc chế độ kế toán của ngày chứng từ và pháp nhân chưa tự mở. */
function outsideCode(chart: readonly ChartAccount[], codes: readonly string[]): string {
  return codes.find((code) => code && chart.some((a) => a.code === code && a.outside && a.active === false)) || '';
}

const EMPTY_LINE: StoredJournalLine = { debitAccount: '', creditAccount: '', amount: 0, partner: '', note: '' };

/** Số chứng từ hiện mỗi lần trong danh sách. */
const LIST_STEP = 200;
const waitingApproval = (doc: StoredJournalDoc) => doc.status !== 'APPROVED' && doc.status !== 'REJECTED';

function JournalsView({ entries, stock, entity, todayIso, mayPrepare, mayApprove, actorName, onSave, onShowToast }: ViewProps) {
  const [draft, setDraft] = useState<{ date: string; note: string; lines: StoredJournalLine[]; purpose: string } | null>(null);
  // Tài khoản theo ngày chứng từ đang lập: trước 2026 theo Thông tư 200, từ 2026 theo Thông tư 99.
  const regime = regimeOfDay(draft?.date || todayIso);
  const fullChart = useMemo(() => effectiveChartFor(entries, entity, regime), [entries, entity, regime]);
  const chart = useMemo(() => openAccounts(fullChart), [fullChart]);
  const known = useMemo(() => new Set(chart.map((a) => a.code)), [chart]);
  // Tiền mặt, tiền gửi chỉ ghi bằng phiếu thu, phiếu chi: không cho chọn rồi mới báo lỗi lúc lưu.
  const choices = useMemo(() => chart.filter((a) => !isCashAccount(a.code)), [chart]);
  const [origin, setOrigin] = useState<'MANUAL' | 'STOCK' | 'ALL'>('ALL');
  const [limit, setLimit] = useState(LIST_STEP);
  const docs = useMemo(
    () =>
      entries
        .filter((e) => isGeneralJournal(e) && asCompanyEntity(e.entity) === entity && (origin === 'ALL' || isStockJournal(e) === (origin === 'STOCK')))
        // Chờ duyệt lên đầu: nhiều phiếu kho cũng không che mất việc cần làm.
        .sort((a, b) => Number(waitingApproval(b)) - Number(waitingApproval(a)) || String(b.entryDate || '').localeCompare(String(a.entryDate || ''))),
    [entries, entity, origin]
  );
  /** Kết chuyển khi chưa có phần kho thì thiếu giá vốn: chờ đọc xong. */
  const stockWaiting = () => {
    if (stock.status !== 'loading' && stock.status !== 'failed') return false;
    onShowToast(stock.status === 'loading' ? 'Đang đọc phiếu kho, chờ vài giây rồi bấm lại.' : 'Chưa đọc được phiếu kho nên thiếu giá vốn. Bấm Đọc lại kho rồi thử lại.', 'error');
    return true;
  };
  const stockHint = stock.status === 'denied' ? ` Tài khoản của bạn không xem được kho của ${entity} nên sổ đang thiếu phần kho; nhờ người xem được kho làm bước này.` : '';
  const { range, label, controls } = usePeriod(todayIso);
  const [busy, setBusy] = useState(false);

  const waitingPeriodEnd = (purpose: string) => {
    const waiting = pendingPeriodEnd(entries, entity, purpose);
    if (waiting) onShowToast(`Chứng từ ${waiting.code || ''} cùng loại đang chờ duyệt. Duyệt hoặc từ chối chứng từ đó trước, tránh kết chuyển hai lần.`, 'error');
    return Boolean(waiting);
  };

  const startRetained = () => {
    if (!range || stockWaiting() || waitingPeriodEnd(RETAINED_PURPOSE) || waitingPeriodEnd(CLOSING_PURPOSE)) return;
    const ledger = buildGeneralLedger(entries, entity);
    if (priorYearUnclosed(ledger, range)) {
      onShowToast('Năm trước chưa kết chuyển doanh thu, chi phí. Lập bút toán kết chuyển cuối kỳ của năm trước, duyệt xong rồi làm bước này.', 'error');
      return;
    }
    const retained = buildRetainedLines(ledger, range);
    if (!retained.lines.length) {
      onShowToast('TK 4212 không còn lợi nhuận năm trước, không cần kết chuyển.', 'info');
      return;
    }
    setDraft({ date: retained.date, note: `Kết chuyển lợi nhuận năm trước sang TK 4211 đầu năm ${retained.date.slice(0, 4)}`, lines: retained.lines, purpose: RETAINED_PURPOSE });
  };

  const startClosing = () => {
    if (!range || stockWaiting() || waitingPeriodEnd(CLOSING_PURPOSE)) return;
    const ledger = buildGeneralLedger(entries, entity);
    if (priorYearUnclosed(ledger, range)) {
      onShowToast(`Năm trước chưa kết chuyển. Chọn kỳ Năm ${Number(range.from.slice(0, 4)) - 1} để lập và duyệt trước, nếu không lãi lỗ hai năm bị gộp.`, 'error');
      return;
    }
    const closing = buildClosingLines(ledger, range);
    if (!closing.lines.length) {
      onShowToast('Các tài khoản doanh thu, chi phí đã kết chuyển hết, không cần bút toán mới.', 'info');
      return;
    }
    if (closingOverrun(ledger, { entryDate: range.to, lines: closing.lines })) {
      onShowToast('Doanh thu, chi phí của kỳ này đã nằm trong bút toán kết chuyển của kỳ sau, không lập thêm.', 'error');
      return;
    }
    if (closing.skippedProduction.length) {
      onShowToast(`TK ${closing.skippedProduction.map((x) => x.code).join(', ')} còn số dư, cần kết chuyển vào 154 trước.`, 'info');
    }
    const open = provisionalMonths(stock.lines, stock.settings, range.to);
    if (open.length || stockHint) {
      onShowToast(open.length ? `Kho tháng ${monthNames(open)} chưa khóa sổ, giá vốn đang là giá tạm. Nên khóa sổ kho trước khi lưu bút toán này.` : stockHint.trim(), 'info');
    }
    setDraft({ date: range.to, note: `Kết chuyển xác định kết quả kinh doanh ${label}`, lines: closing.lines, purpose: CLOSING_PURPOSE });
  };

  const save = async () => {
    if (!draft) return;
    const outside = outsideCode(fullChart, draft.lines.flatMap((line) => [line.debitAccount || '', line.creditAccount || '']));
    const error = outside ? outsideAccountMessage(outside) : validateJournalLines(draft.lines, (code) => known.has(code));
    if (error) {
      onShowToast(error, 'error');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
      onShowToast('Chọn ngày chứng từ.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onSave(journalPayload({ entity, date: draft.date, note: draft.note, lines: draft.lines, purpose: draft.purpose, preparedBy: actorName }));
      onShowToast('Đã lập chứng từ, chờ Kế toán trưởng duyệt.', 'success');
      setDraft(null);
    } catch (err) {
      onShowToast(saveErrorText(err, 'Không lưu được chứng từ.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (doc: StoredJournalDoc, status: 'APPROVED' | 'REJECTED') => {
    if (isStockJournal(doc)) return;
    if (status === 'APPROVED' && (doc.purpose === CLOSING_PURPOSE || doc.purpose === RETAINED_PURPOSE) && stockWaiting()) return;
    if (status === 'APPROVED' && doc.purpose === CLOSING_PURPOSE) {
      const code = closingOverrun(buildGeneralLedger(entries, entity), doc);
      if (code) {
        onShowToast(`Không duyệt được: TK ${code} đã kết chuyển hoặc số dư đã đổi từ lúc lập bút toán này. Từ chối rồi lập lại.${stockHint}`, 'error');
        return;
      }
    }
    if (status === 'APPROVED' && doc.purpose === RETAINED_PURPOSE && retainedOverrun(buildGeneralLedger(entries, entity), doc)) {
      onShowToast('Không duyệt được: lợi nhuận năm trước ở TK 4212 đã chuyển hoặc đã đổi từ lúc lập bút toán này. Từ chối rồi lập lại.', 'error');
      return;
    }
    const blocked = status === 'APPROVED' ? purchaseApprovalBlock(entries, doc, () => buildGeneralLedger(entries, entity)) || assetApprovalBlock(entries, doc) : '';
    if (blocked) {
      onShowToast(blocked, 'error');
      return;
    }
    setBusy(true);
    try {
      const rejectReason = 'Kế toán trưởng không duyệt chứng từ tổng hợp.';
      if (status === 'REJECTED') {
        for (const linked of rejectedTogether(entries, doc)) {
          await onSave({ ...(linked as Record<string, unknown>), id: linked.id || '', status, approvedBy: '', rejectReason });
        }
      }
      const next: { id: string } & Record<string, unknown> = { ...(doc as Record<string, unknown>), id: doc.id || '', status, approvedBy: status === 'APPROVED' ? actorName : '' };
      if (status === 'REJECTED') next.rejectReason = rejectReason;
      await onSave(next);
      onShowToast(status === 'APPROVED' ? 'Đã duyệt, chứng từ đã vào sổ.' : 'Đã từ chối chứng từ.', 'success');
    } catch (err) {
      onShowToast(saveErrorText(err, 'Không lưu được.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const setLine = (index: number, patch: Partial<StoredJournalLine>) =>
    setDraft((d) => (d ? { ...d, lines: d.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) } : d));

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-500">
        Bút toán không đi qua tiền: ghi nhận doanh thu, khấu hao, phân bổ, kết chuyển. Tiền mặt và tiền gửi vẫn ghi bằng phiếu thu, phiếu chi. Phiếu nhập,
        xuất kho tự lên sổ, không cần lập lại ở đây.
      </p>
      <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
        Hiện
        <select
          value={origin}
          onChange={(e) => {
            setOrigin(e.target.value as typeof origin);
            setLimit(LIST_STEP);
          }}
          className={inputCls}
        >
          <option value="ALL">Tất cả chứng từ</option>
          <option value="MANUAL">Chứng từ kế toán lập</option>
          <option value="STOCK">Tự động từ kho</option>
        </select>
      </label>
      {mayPrepare && !draft && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDraft({ date: todayIso, note: '', lines: [{ ...EMPTY_LINE }], purpose: 'MANUAL' })}
            className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden /> Lập chứng từ tổng hợp
          </button>
          <span className="text-xs text-slate-400">hoặc</span>
          {controls}
          <button type="button" onClick={startClosing} disabled={!range} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">
            Lập bút toán kết chuyển cuối kỳ
          </button>
          <button type="button" onClick={startRetained} disabled={!range} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">
            Kết chuyển lợi nhuận năm trước
          </button>
        </div>
      )}
      {draft && (
        <div className="border border-slate-200 rounded-xl p-3 space-y-2 bg-white">
          <div className="flex flex-wrap gap-2 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-slate-700">
              Ngày chứng từ
              <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className={inputCls} />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-slate-700 flex-1 min-w-[220px]">
              Diễn giải
              <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className={inputCls} maxLength={2000} />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-600">
                <tr>
                  <th className="p-1 text-left">TK Nợ</th>
                  <th className="p-1 text-left">TK Có</th>
                  <th className="p-1 text-right">Số tiền (đ)</th>
                  <th className="p-1 text-left">Đối tượng</th>
                  <th className="p-1 text-left">Mã hợp đồng</th>
                  <th className="p-1 text-left">Ghi chú</th>
                  <th className="p-1" />
                </tr>
              </thead>
              <tbody>
                {draft.lines.map((line, index) => (
                  <tr key={index}>
                    {(['debitAccount', 'creditAccount'] as const).map((field) => (
                      <td key={field} className="p-1">
                        <select
                          aria-label={field === 'debitAccount' ? `TK Nợ dòng ${index + 1}` : `TK Có dòng ${index + 1}`}
                          value={line[field] || ''}
                          onChange={(e) => setLine(index, { [field]: e.target.value })}
                          className={`${inputCls} font-mono w-36`}
                        >
                          <option value="">Chọn</option>
                          {line[field] && !known.has(line[field] || '') && <option value={line[field]}>{line[field]} không dùng cho ngày này</option>}
                          {choices.map((a) => (
                            <option key={a.code} value={a.code}>
                              {a.code} {a.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    ))}
                    <td className="p-1">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Số tiền dòng ${index + 1}`}
                        value={line.amount || ''}
                        onChange={(e) => setLine(index, { amount: Number(e.target.value) })}
                        className={`${inputCls} w-32 text-right`}
                      />
                    </td>
                    <td className="p-1">
                      <input aria-label={`Đối tượng dòng ${index + 1}`} value={line.partner || ''} onChange={(e) => setLine(index, { partner: e.target.value })} className={`${inputCls} w-36`} />
                    </td>
                    <td className="p-1">
                      <input aria-label={`Mã hợp đồng dòng ${index + 1}`} value={line.contractCode || ''} onChange={(e) => setLine(index, { contractCode: e.target.value })} className={`${inputCls} w-28`} />
                    </td>
                    <td className="p-1">
                      <input aria-label={`Ghi chú dòng ${index + 1}`} value={line.note || ''} onChange={(e) => setLine(index, { note: e.target.value })} className={`${inputCls} w-40`} />
                    </td>
                    <td className="p-1">
                      <button
                        type="button"
                        aria-label={`Xóa dòng ${index + 1}`}
                        onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, i) => i !== index) })}
                        className="p-1.5 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button type="button" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { ...EMPTY_LINE }] })} className="font-bold text-blue-700">
              + Thêm dòng
            </button>
            <span className="font-mono">Tổng: {journalTotal(draft.lines).toLocaleString('vi-VN')} đ</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDraft(null)} className="px-3 py-2 rounded-xl border border-slate-300">
                Hủy
              </button>
              <button type="button" onClick={save} disabled={busy} className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50">
                Lưu chứng từ
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 text-slate-700 font-semibold">
            <tr>
              <th className="p-2 text-left">Số / ngày</th>
              <th className="p-2 text-left">Diễn giải</th>
              <th className="p-2 text-left">Định khoản</th>
              <th className="p-2 text-right">Số tiền</th>
              <th className="p-2 text-left">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {docs.length === 0 && (
              <tr>
                <td colSpan={5} className="p-3 text-center text-slate-500">
                  Chưa có chứng từ tổng hợp.
                </td>
              </tr>
            )}
            {docs.slice(0, limit).map((doc) => {
              const lines = parseJournalLines(doc.lines);
              return (
                <tr key={doc.id} className="align-top">
                  <td className="p-2 font-mono">
                    {doc.code}
                    <div className="text-slate-500">{doc.entryDate ? viFromIso(doc.entryDate) : ''}</div>
                  </td>
                  <td className="p-2">{doc.note}</td>
                  <td className="p-2 font-mono text-[11px] text-slate-600">
                    {lines.slice(0, 6).map((l, i) => (
                      <div key={i}>
                        Nợ {l.debitAccount} / Có {l.creditAccount}: {Number(l.amount).toLocaleString('vi-VN')}
                      </div>
                    ))}
                    {lines.length > 6 && <div>… và {lines.length - 6} dòng</div>}
                  </td>
                  <td className="p-2 text-right font-mono">{Number(doc.amount || 0).toLocaleString('vi-VN')}</td>
                  <td className="p-2">
                    {isStockJournal(doc) ? (
                      <span className="text-sky-800 font-semibold">Tự động từ kho</span>
                    ) : doc.status === 'APPROVED' ? (
                      <span className="text-emerald-700 font-bold">Đã vào sổ</span>
                    ) : doc.status === 'REJECTED' ? (
                      <span className="text-red-700">Đã từ chối</span>
                    ) : mayApprove ? (
                      <div className="flex gap-1">
                        <button type="button" disabled={busy} onClick={() => decide(doc, 'APPROVED')} className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold">
                          Duyệt
                        </button>
                        <button type="button" disabled={busy} onClick={() => decide(doc, 'REJECTED')} className="px-2 py-1 rounded-lg border border-slate-300">
                          Từ chối
                        </button>
                      </div>
                    ) : (
                      <span className="text-amber-700">Chờ duyệt</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {docs.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + LIST_STEP)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold">
          Hiện thêm (còn {(docs.length - limit).toLocaleString('vi-VN')} chứng từ)
        </button>
      )}
    </div>
  );
}

function OpeningView({ entries, entity, todayIso, mayPrepare, mayApprove, actorName, onSave, onShowToast }: ViewProps) {
  const stored = entries.find((e) => isOpeningBalance(e) && e.id === openingDocId(entity));
  const [editing, setEditing] = useState<{ date: string; lines: OpeningLine[] } | null>(null);
  const regime = regimeOfDay(editing?.date || stored?.entryDate || todayIso);
  const fullChart = useMemo(() => effectiveChartFor(entries, entity, regime), [entries, entity, regime]);
  const chart = useMemo(() => openAccounts(fullChart), [fullChart]);
  const known = useMemo(() => new Set(chart.map((a) => a.code)), [chart]);
  const [busy, setBusy] = useState(false);
  const approved = stored?.status === 'APPROVED';
  const storedLines = stored ? parseOpeningLines(stored.lines) : [];
  const totals = openingTotals(editing ? editing.lines : storedLines);
  const canEdit = mayPrepare && (!approved || mayApprove);

  const save = async () => {
    if (!editing) return;
    const outside = outsideCode(fullChart, editing.lines.map((line) => line.account));
    const error = outside ? outsideAccountMessage(outside) : validateOpening(editing.lines, (code) => known.has(code));
    if (error) {
      onShowToast(error, 'error');
      return;
    }
    const nextTotal = openingTotals(editing.lines).debit;
    if (stored && !mayApprove && nextTotal !== Number(stored.amount || 0)) {
      onShowToast('Đổi tổng số dư đã lưu cần Kế toán trưởng thực hiện.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onSave(openingPayload({ entity, date: editing.date, lines: editing.lines, preparedBy: actorName }));
      onShowToast('Đã lưu số dư đầu kỳ, chờ Kế toán trưởng duyệt.', 'success');
      setEditing(null);
    } catch (err) {
      onShowToast(saveErrorText(err, 'Không lưu được.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!stored?.id) return;
    setBusy(true);
    try {
      await onSave({ ...(stored as Record<string, unknown>), id: stored.id, status: 'APPROVED', approvedBy: actorName });
      onShowToast('Đã duyệt số dư đầu kỳ.', 'success');
    } catch (err) {
      onShowToast(saveErrorText(err, 'Không lưu được.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const lines = editing ? editing.lines : storedLines;
  const setLine = (index: number, patch: Partial<OpeningLine>) =>
    setEditing((d) => (d ? { ...d, lines: d.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) } : d));

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-500">
        Số dư từng tài khoản tại ngày bắt đầu dùng hệ thống. Công nợ 131, 331, 141, 138, 338 ghi theo từng đối tượng. Tổng dư Nợ phải bằng tổng dư Có.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span>
          Trạng thái:{' '}
          <b>{!stored ? 'Chưa nhập' : approved ? `Đã duyệt (${stored.approvedBy || ''})` : stored.status === 'REJECTED' ? 'Đã từ chối' : 'Chờ duyệt'}</b>
          {stored?.entryDate ? ` · tại ngày ${viFromIso(stored.entryDate)}` : ''}
        </span>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                date: stored?.entryDate || `${todayIso.slice(0, 4)}-01-01`,
                lines: storedLines.length ? storedLines : [{ account: '', partner: '', debit: 0, credit: 0 }]
              })
            }
            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold"
          >
            {stored ? 'Sửa số dư' : 'Nhập số dư đầu kỳ'}
          </button>
        )}
        {mayApprove && stored && !approved && !editing && (
          <button type="button" onClick={approve} disabled={busy} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold">
            Duyệt số dư
          </button>
        )}
      </div>
      {editing && (
        <label className="text-xs font-semibold text-slate-700 flex items-center gap-2">
          Ngày đầu kỳ
          <input type="date" value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} className={inputCls} />
        </label>
      )}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 text-slate-700 font-semibold">
            <tr>
              <th className="p-2 text-left">Tài khoản</th>
              <th className="p-2 text-left">Đối tượng</th>
              <th className="p-2 text-right">Dư Nợ</th>
              <th className="p-2 text-right">Dư Có</th>
              {editing && <th className="p-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.length === 0 && (
              <tr>
                <td colSpan={4} className="p-3 text-center text-slate-500">
                  Chưa có số dư.
                </td>
              </tr>
            )}
            {lines.map((line, index) =>
              editing ? (
                <tr key={index}>
                  <td className="p-1">
                    <select aria-label={`Tài khoản dòng ${index + 1}`} value={line.account} onChange={(e) => setLine(index, { account: e.target.value })} className={`${inputCls} font-mono w-48`}>
                      <option value="">Chọn</option>
                      {line.account && !known.has(line.account) && <option value={line.account}>{line.account} không dùng cho ngày này</option>}
                      {chart.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} {a.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-1">
                    <input aria-label={`Đối tượng dòng ${index + 1}`} value={line.partner} onChange={(e) => setLine(index, { partner: e.target.value })} className={`${inputCls} w-40`} />
                  </td>
                  <td className="p-1 text-right">
                    <input type="number" min={0} aria-label={`Dư Nợ dòng ${index + 1}`} value={line.debit || ''} onChange={(e) => setLine(index, { debit: Number(e.target.value) })} className={`${inputCls} w-36 text-right`} />
                  </td>
                  <td className="p-1 text-right">
                    <input type="number" min={0} aria-label={`Dư Có dòng ${index + 1}`} value={line.credit || ''} onChange={(e) => setLine(index, { credit: Number(e.target.value) })} className={`${inputCls} w-36 text-right`} />
                  </td>
                  <td className="p-1">
                    <button type="button" aria-label={`Xóa dòng ${index + 1}`} onClick={() => setEditing({ ...editing, lines: editing.lines.filter((_, i) => i !== index) })} className="p-1.5 text-slate-500 hover:text-red-600">
                      <Trash2 className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={index}>
                  <td className="p-2 font-mono">{chartLabel(line.account, fullChart)}</td>
                  <td className="p-2">{line.partner}</td>
                  <td className="p-2 text-right font-mono">{vnd(line.debit)}</td>
                  <td className="p-2 text-right font-mono">{vnd(line.credit)}</td>
                </tr>
              )
            )}
            <tr className={`font-bold ${totals.balanced ? 'bg-slate-50' : 'bg-red-50 text-red-800'}`}>
              <td className="p-2" colSpan={2}>
                Tổng {totals.balanced ? '' : '(chưa cân)'}
              </td>
              <td className="p-2 text-right font-mono">{vnd(totals.debit)}</td>
              <td className="p-2 text-right font-mono">{vnd(totals.credit)}</td>
              {editing && <td />}
            </tr>
          </tbody>
        </table>
      </div>
      {editing && (
        <div className="flex flex-wrap justify-between gap-2 text-xs">
          <button type="button" onClick={() => setEditing({ ...editing, lines: [...editing.lines, { account: '', partner: '', debit: 0, credit: 0 }] })} className="font-bold text-blue-700">
            + Thêm dòng
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(null)} className="px-3 py-2 rounded-xl border border-slate-300">
              Hủy
            </button>
            <button type="button" onClick={save} disabled={busy} className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50">
              Lưu số dư
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
