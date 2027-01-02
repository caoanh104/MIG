import React, { useEffect, useMemo, useState } from 'react';
import {
  BANK_OPTIONS,
  bankAccountLabel,
  catalogueDocuments,
  changedCatalogueEntities,
  collectBankAccounts,
  newBankAccountId,
  validateBankAccounts,
  vietnamToday
} from '../../../accounting/bankCatalogue';
import { bankBookSources, collectBankSources } from '../../../accounting/bankSources';
import {
  buildDetailXlsx,
  buildSummaryXlsx,
  detailFileName,
  downloadXlsx,
  summaryFileName
} from '../../../accounting/bankLedgerExport';
import {
  balanceSide,
  buildBankDetail,
  buildBankSummary,
  firstNegativeBalance,
  formatBalance,
  formatMoney,
  periodBounds,
  periodLabel
} from '../../../accounting/bankLedger';
import { ledgerAccountForCurrency } from '../../../accounting/posting';
import type { UnassignedBankLine, BankAccountRecord, BankName, BankSource, CompanyEntity, LedgerCurrency, LedgerEntry, PeriodMode } from '../../../accounting/types';
import type { LegalEntityId } from '../../../types/mig';
import { saveErrorText } from '../../../utils/saveErrorText';

interface BankBooksPanelProps {
  selectedEntity: LegalEntityId;
  entries: readonly LedgerEntry[];
  /** Chưa có snapshot thì danh sách còn là dữ liệu mẫu, không được ghi danh mục. */
  ledgerReady: boolean;
  /** Đọc sổ lỗi. Không mở danh mục. */
  ledgerFailed?: boolean;
  mayPrepare: boolean;
  /** Mở thẳng mục Danh mục tài khoản, với pháp nhân của phiếu đang lập. */
  openCatalogueFor?: CompanyEntity | null;
  onSaveCatalogue: (entity: CompanyEntity, accounts: BankAccountRecord[]) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const COMPANIES: CompanyEntity[] = ['MIG', 'MVN', 'MSG'];

function scopeEntity(selected: LegalEntityId): CompanyEntity | 'ALL' {
  if (selected === 'MIG' || selected === 'MVN' || selected === 'MSG') return selected;
  return 'ALL';
}

export const BankBooksPanel: React.FC<BankBooksPanelProps> = ({
  selectedEntity,
  entries,
  ledgerReady,
  ledgerFailed = false,
  mayPrepare,
  openCatalogueFor = null,
  onSaveCatalogue,
  onShowToast
}) => {
  const today = vietnamToday();
  const [screen, setScreen] = useState<'detail' | 'summary' | 'catalogue'>(openCatalogueFor ? 'catalogue' : 'detail');
  const [mode, setMode] = useState<PeriodMode>('month');
  const [year, setYear] = useState(() => Number(today.iso.slice(0, 4)));
  const [month, setMonth] = useState(() => Number(today.iso.slice(5, 7)));
  const [quarter, setQuarter] = useState(() => Math.floor((Number(today.iso.slice(5, 7)) - 1) / 3) + 1);
  const [customFrom, setCustomFrom] = useState(today.iso.slice(0, 8) + '01');
  const [customTo, setCustomTo] = useState(today.iso);
  const [accountId, setAccountId] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  const scope = scopeEntity(selectedEntity);
  const accounts = useMemo(() => bankBookSources(entries, scope), [entries, scope]);
  const allBanks = useMemo(() => collectBankSources(entries, scope), [entries, scope]);
  const range = periodBounds({ mode, year, month, quarter, customFrom, customTo });
  const label = range ? periodLabel(mode, range, month, quarter) : '';

  useEffect(() => {
    if (!accounts.some((account) => account.id === accountId)) {
      setAccountId(accounts[0]?.id || '');
    }
  }, [accounts, accountId]);

  const selectedAccount = accounts.find((account) => account.id === accountId) || null;
  const detail = selectedAccount && range ? buildBankDetail(selectedAccount, entries, range, allBanks) : null;
  const summary = range ? buildBankSummary(accounts, entries, range, scope, allBanks) : null;

  const exportDetail = async () => {
    if (!detail) return;
    setExporting(true);
    try {
      const bytes = await buildDetailXlsx(detail, label);
      downloadXlsx(bytes, detailFileName(detail));
      onShowToast('Đã tải sổ chi tiết tiền gửi (.xlsx).', 'success');
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không xuất được sổ chi tiết.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const exportSummary = async () => {
    if (!summary) return;
    setExporting(true);
    try {
      const bytes = await buildSummaryXlsx(summary, label, scope === 'ALL' ? 'Toàn tập đoàn' : scope);
      downloadXlsx(bytes, summaryFileName(summary, scope));
      onShowToast('Đã tải bảng tổng hợp tiền gửi (.xlsx).', 'success');
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không xuất được bảng tổng hợp.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex bg-slate-100 p-1 rounded-xl">
          {(
            [
              ['detail', 'Sổ chi tiết'],
              ['summary', 'Bảng tổng hợp'],
              ['catalogue', 'Danh mục tài khoản']
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => setScreen(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${screen === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {text}
            </button>
          ))}
        </div>
        {screen !== 'catalogue' && (
          <PeriodFilter
            mode={mode}
            year={year}
            month={month}
            quarter={quarter}
            customFrom={customFrom}
            customTo={customTo}
            onMode={setMode}
            onYear={setYear}
            onMonth={setMonth}
            onQuarter={setQuarter}
            onFrom={setCustomFrom}
            onTo={setCustomTo}
          />
        )}
        {screen === 'detail' && detail && (
          <button
            type="button"
            disabled={exporting}
            onClick={exportDetail}
            className="ml-auto px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-60"
          >
            Xuất Excel
          </button>
        )}
        {screen === 'summary' && summary && accounts.length > 0 && (
          <button
            type="button"
            disabled={exporting}
            onClick={exportSummary}
            className="ml-auto px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-60"
          >
            Xuất Excel
          </button>
        )}
      </div>
      {!range && screen !== 'catalogue' && (
        <p className="text-xs text-red-700">Kỳ báo cáo không hợp lệ. Chọn tháng, quý, năm hoặc khoảng ngày.</p>
      )}
      {screen !== 'catalogue' && summary && <UnassignedNotice lines={summary.unassigned} />}
      {screen === 'detail' && (
        <DetailScreen accounts={accounts} accountId={accountId} onAccount={setAccountId} detail={detail} label={label} />
      )}
      {screen === 'summary' && <SummaryScreen summary={summary} label={label} scope={scope} />}
      {screen === 'catalogue' && ledgerFailed && (
        <EmptyBooks text="Không tải được sổ kế toán. Danh mục không mở để tránh ghi đè số liệu đang có. Tải lại trang rồi thử lại." />
      )}
      {screen === 'catalogue' && !ledgerReady && !ledgerFailed && (
        <EmptyBooks text="Đang tải sổ kế toán. Danh mục chưa lưu được cho đến khi sổ tải xong, để không ghi đè danh mục đang có." />
      )}
      {screen === 'catalogue' && ledgerReady && !ledgerFailed && (
        <CatalogueEditor
          selectedEntity={selectedEntity}
          entries={entries}
          mayPrepare={mayPrepare}
          startEntity={openCatalogueFor}
          saving={saving}
          onShowToast={onShowToast}
          onSave={async (entity, rows) => {
            setSaving(true);
            try {
              await onSaveCatalogue(entity, rows);
            } finally {
              setSaving(false);
            }
          }}
        />
      )}
    </div>
  );
};

function PeriodFilter(props: {
  mode: PeriodMode;
  year: number;
  month: number;
  quarter: number;
  customFrom: string;
  customTo: string;
  onMode: (mode: PeriodMode) => void;
  onYear: (year: number) => void;
  onMonth: (month: number) => void;
  onQuarter: (quarter: number) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2 text-xs">
      <label className="block">
        <span className="font-semibold text-slate-600">Kỳ</span>
        <select
          value={props.mode}
          onChange={(event) => props.onMode(event.target.value as PeriodMode)}
          className="mt-1 block p-2 border border-slate-300 rounded-lg bg-white"
        >
          <option value="month">Tháng</option>
          <option value="quarter">Quý</option>
          <option value="year">Năm</option>
          <option value="custom">Tùy chọn</option>
        </select>
      </label>
      {props.mode !== 'custom' && (
        <label className="block">
          <span className="font-semibold text-slate-600">Năm</span>
          <input
            type="number"
            min={1990}
            max={2200}
            value={props.year}
            onChange={(event) => props.onYear(Number(event.target.value))}
            className="mt-1 block w-24 p-2 border border-slate-300 rounded-lg bg-white"
          />
        </label>
      )}
      {props.mode === 'month' && (
        <label className="block">
          <span className="font-semibold text-slate-600">Tháng</span>
          <select
            value={props.month}
            onChange={(event) => props.onMonth(Number(event.target.value))}
            className="mt-1 block p-2 border border-slate-300 rounded-lg bg-white"
          >
            {Array.from({ length: 12 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                Tháng {index + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      {props.mode === 'quarter' && (
        <label className="block">
          <span className="font-semibold text-slate-600">Quý</span>
          <select
            value={props.quarter}
            onChange={(event) => props.onQuarter(Number(event.target.value))}
            className="mt-1 block p-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value={1}>Quý 1</option>
            <option value={2}>Quý 2</option>
            <option value={3}>Quý 3</option>
            <option value={4}>Quý 4</option>
          </select>
        </label>
      )}
      {props.mode === 'custom' && (
        <>
          <label className="block">
            <span className="font-semibold text-slate-600">Từ ngày</span>
            <input
              type="date"
              value={props.customFrom}
              onChange={(event) => props.onFrom(event.target.value)}
              className="mt-1 block p-2 border border-slate-300 rounded-lg bg-white"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-slate-600">Đến ngày</span>
            <input
              type="date"
              value={props.customTo}
              onChange={(event) => props.onTo(event.target.value)}
              className="mt-1 block p-2 border border-slate-300 rounded-lg bg-white"
            />
          </label>
        </>
      )}
    </div>
  );
}

function DetailScreen(props: {
  accounts: BankSource[];
  accountId: string;
  onAccount: (id: string) => void;
  detail: ReturnType<typeof buildBankDetail> | null;
  label: string;
}) {
  if (props.accounts.length === 0) {
    return (
      <EmptyBooks text="Chưa có tài khoản ngân hàng cho pháp nhân đang xem. Khai trong Danh mục tài khoản, hoặc thêm tài khoản con của 1121, 1122 ở Hệ thống tài khoản." />
    );
  }
  const detail = props.detail;
  const negative = detail ? firstNegativeBalance(detail) : null;
  return (
    <div className="space-y-3">
      <label className="block text-xs font-semibold text-slate-700">
        Tài khoản tiền gửi
        <select
          value={props.accountId}
          onChange={(event) => props.onAccount(event.target.value)}
          className="mt-1 block w-full max-w-xl p-2.5 border border-slate-300 rounded-lg bg-white"
        >
          {props.accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {bankAccountLabel(account)}
            </option>
          ))}
        </select>
      </label>
      {detail && (
        <>
          <div className="text-xs text-slate-600">
            {props.label} · TK {detail.account.ledgerAccount} ·{' '}
            {detail.account.openingDate
              ? `Số dư đầu ngày ${detail.account.openingDate.split('-').reverse().join('/')} ${
                  detail.account.origin === 'CHART' ? 'theo Số dư đầu kỳ ở Báo cáo tài chính' : 'theo danh mục'
                }: ${formatBalance(detail.account.openingBalance, detail.account.currency)}`
              : 'Chưa khai số dư đầu kỳ. Muốn có số dư đầu kỳ, thêm số tài khoản này ở Danh mục tài khoản.'}
          </div>
          {negative && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
              Số dư tiền gửi bị âm {formatMoney(Math.abs(negative.balance), detail.account.currency)} từ ngày {negative.dateLabel}
              {negative.voucherNo ? `, sau chứng từ ${negative.voucherNo}` : ' (đầu kỳ)'}. Kiểm tra phiếu thu chưa xác nhận, phiếu chi ghi nhầm
              tài khoản hoặc số dư đầu kỳ.
            </p>
          )}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Ngày</th>
                  <th className="p-2.5">Số chứng từ</th>
                  <th className="p-2.5">Diễn giải</th>
                  <th className="p-2.5">TK đối ứng</th>
                  <th className="p-2.5 text-right">Nợ</th>
                  <th className="p-2.5 text-right">Có</th>
                  <th className="p-2.5 text-right">Số dư</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-50 font-semibold">
                  <td className="p-2.5" colSpan={6}>
                    Số dư đầu kỳ
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatBalance(detail.opening, detail.account.currency)}</td>
                </tr>
                {detail.lines.length === 0 && (
                  <tr>
                    <td className="p-4 text-slate-500" colSpan={7}>
                      Không có phát sinh trong kỳ.
                    </td>
                  </tr>
                )}
                {detail.lines.map((line) => (
                  <tr key={`${line.date}-${line.voucherNo}-${line.debit}-${line.credit}`}>
                    <td className="p-2.5 whitespace-nowrap">{line.dateLabel}</td>
                    <td className="p-2.5 font-mono font-bold">{line.voucherNo}</td>
                    <td className="p-2.5">{line.description}</td>
                    <td className="p-2.5">{line.contraAccount}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{line.debit ? formatMoney(line.debit, detail.account.currency) : ''}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{line.credit ? formatMoney(line.credit, detail.account.currency) : ''}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatBalance(line.balance, detail.account.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-bold">
                <tr>
                  <td className="p-2.5" colSpan={4}>
                    Cộng phát sinh
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(detail.periodDebit, detail.account.currency)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(detail.periodCredit, detail.account.currency)}</td>
                  <td className="p-2.5" />
                </tr>
                <tr>
                  <td className="p-2.5" colSpan={6}>
                    Số dư cuối kỳ {balanceSide(detail.closing) ? `(Dư ${balanceSide(detail.closing)})` : ''}
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatBalance(detail.closing, detail.account.currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function SummaryScreen(props: {
  summary: ReturnType<typeof buildBankSummary> | null;
  label: string;
  scope: CompanyEntity | 'ALL';
}) {
  if (!props.summary || props.summary.byCurrency.length === 0) {
    return (
      <EmptyBooks text="Chưa có tài khoản ngân hàng để tổng hợp. Danh mục để trống cho đến khi kế toán khai báo số tài khoản thật." />
    );
  }
  return (
    <div className="space-y-4">
      <div className="text-xs text-slate-600">
        {props.label}
        {props.scope === 'ALL' ? ' · Toàn bộ pháp nhân' : ` · ${props.scope}`}
      </div>
      {props.summary.byCurrency.map((group) => (
        <div key={group.currency} className="space-y-2">
          <h4 className="text-xs font-bold uppercase text-slate-700">Loại tiền {group.currency}</h4>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-[10px] uppercase font-bold text-slate-700">
                <tr>
                  <th className="p-2.5">Pháp nhân</th>
                  <th className="p-2.5">Ngân hàng</th>
                  <th className="p-2.5">Số tài khoản</th>
                  <th className="p-2.5">TK sổ cái</th>
                  <th className="p-2.5 text-right">Số dư đầu kỳ</th>
                  <th className="p-2.5 text-right">Nợ</th>
                  <th className="p-2.5 text-right">Có</th>
                  <th className="p-2.5 text-right">Số dư cuối kỳ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {group.rows.map((row) => (
                  <tr key={row.account.id}>
                    <td className="p-2.5 font-bold">{row.account.entity}</td>
                    <td className="p-2.5">{row.account.bank}</td>
                    <td className="p-2.5 font-mono">{row.account.accountNumber}</td>
                    <td className="p-2.5 font-mono">{row.account.ledgerAccount}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(row.opening, group.currency)}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(row.debit, group.currency)}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(row.credit, group.currency)}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatBalance(row.closing, group.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-bold">
                <tr>
                  <td className="p-2.5" colSpan={4}>
                    Cộng {group.currency}
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(group.opening, group.currency)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(group.debit, group.currency)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatMoney(group.credit, group.currency)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatBalance(group.closing, group.currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function UnassignedNotice({ lines }: { lines: readonly UnassignedBankLine[] }) {
  if (lines.length === 0) return null;
  const shown = lines.slice(0, 10);
  return (
    <div role="alert" className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
      <p className="font-bold">
        Có {lines.length} khoản tiền gửi chưa xác định được tài khoản ngân hàng nên chưa lên sổ nào. Số dư ở đây đang lệch với sổ cái.
      </p>
      <ul className="space-y-0.5">
        {shown.map((line, index) => (
          <li key={`${line.voucherNo}-${line.side}-${index}`}>
            {line.dateLabel} · {line.entity} · {line.voucherNo} · {line.side} {line.code} · {formatMoney(line.amount, 'VND')}
          </li>
        ))}
      </ul>
      {lines.length > shown.length && <p>Còn {lines.length - shown.length} khoản khác, xem đủ trong tệp Excel của Bảng tổng hợp.</p>}
      <p>
        Mở Định khoản của phiếu, chọn đúng tài khoản ngân hàng. Với phiếu chuyển tiền giữa hai ngân hàng, ghi bên còn lại bằng tài
        khoản con riêng của ngân hàng đó.
      </p>
    </div>
  );
}

function EmptyBooks({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">{text}</div>;
}

function CatalogueEditor(props: {
  selectedEntity: LegalEntityId;
  entries: readonly LedgerEntry[];
  mayPrepare: boolean;
  startEntity?: CompanyEntity | null;
  saving: boolean;
  onShowToast: BankBooksPanelProps['onShowToast'];
  onSave: (entity: CompanyEntity, accounts: BankAccountRecord[]) => Promise<void>;
}) {
  const scope = scopeEntity(props.selectedEntity);
  const sourceKey = JSON.stringify(collectBankAccounts(props.entries, scope));
  const [rows, setRows] = useState<BankAccountRecord[]>(() => collectBankAccounts(props.entries, scope));
  const [dirty, setDirty] = useState(false);
  const [bank, setBank] = useState<BankName>('MB');
  const [accountNumber, setAccountNumber] = useState('');
  const [currency, setCurrency] = useState<LedgerCurrency>('VND');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingDate, setOpeningDate] = useState(() => vietnamToday().iso);
  const [entity, setEntity] = useState<CompanyEntity>(scope === 'ALL' ? props.startEntity || 'MVN' : scope);

  useEffect(() => {
    if (dirty) return;
    setRows(collectBankAccounts(props.entries, scope));
  }, [sourceKey, dirty, props.entries, scope]);

  useEffect(() => {
    if (scope !== 'ALL') setEntity(scope);
  }, [scope]);

  const addRow = () => {
    const balance = Number(openingBalance);
    const draft: BankAccountRecord = {
      id: newBankAccountId(),
      bank,
      accountNumber: accountNumber.trim(),
      currency,
      ledgerAccount: ledgerAccountForCurrency(currency),
      openingBalance: balance,
      openingDate,
      entity
    };
    const issue = validateBankAccounts([...rows.filter((row) => row.entity === entity), draft].filter((row) => row.entity === draft.entity));
    const all = [...rows, draft];
    const entityIssue = validateBankAccounts(all.filter((row) => row.entity === entity));
    if (issue || entityIssue) {
      props.onShowToast(entityIssue || issue || 'Dòng tài khoản chưa hợp lệ.', 'error');
      return;
    }
    setRows(all);
    setDirty(true);
    setAccountNumber('');
  };

  const save = async () => {
    const stored = collectBankAccounts(props.entries, scope);
    const entities = changedCatalogueEntities(rows, stored, scope);
    if (entities.length === 0) {
      props.onShowToast('Chưa có thay đổi để lưu.', 'info');
      return;
    }
    try {
      for (const company of entities) {
        const companyRows = rows.filter((row) => row.entity === company);
        const issue = validateBankAccounts(companyRows);
        if (issue) {
          props.onShowToast(issue, 'error');
          return;
        }
        await props.onSave(company, companyRows);
      }
      setDirty(false);
      props.onShowToast('Đã lưu danh mục tài khoản ngân hàng.', 'success');
    } catch (error) {
      props.onShowToast(saveErrorText(error, 'Không lưu được danh mục.'), 'error');
    }
  };

  const duplicateCompanies = (['MIG', 'MVN', 'MSG'] as const).filter(
    (company) => (scope === 'ALL' || scope === company) && catalogueDocuments(props.entries, company).length > 1
  );

  return (
    <div className="space-y-4">
      {duplicateCompanies.length > 0 && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-lg p-3">
          {duplicateCompanies.join(', ')} đang có hơn một danh mục ngân hàng. Sổ đang dùng bản lưu mới nhất.
          Tài khoản đã xóa ở bản đó không được lấy lại từ bản cũ. Bấm Lưu để ghi đè lên bản mới nhất.
        </p>
      )}
      <p className="text-xs text-slate-600">
        Danh mục lưu trong <span className="font-mono">erp_finance_entries</span>, một chứng từ cho mỗi pháp nhân.
        VND gắn TK 1121, USD gắn TK 1122. Không có số liệu mẫu: thêm đúng số tài khoản đang dùng.
        Tài khoản con của 1121, 1122 ở Hệ thống tài khoản tự có trong sổ này; khai cùng số ở đây khi cần số dư đầu kỳ riêng.
      </p>
      {!props.mayPrepare && (
        <p className="text-xs text-amber-800">Chỉ nhân sự Tài chính - Kế toán được sửa danh mục. Bạn vẫn xem được sổ.</p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs items-end">
        <label className="block">
          <span className="font-semibold text-slate-700">Ngân hàng</span>
          <select
            disabled={!props.mayPrepare}
            value={bank}
            onChange={(event) => setBank(event.target.value as BankName)}
            className="mt-1 w-full p-2 border border-slate-300 rounded-lg bg-white"
          >
            {BANK_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block lg:col-span-2">
          <span className="font-semibold text-slate-700">Số tài khoản</span>
          <input
            disabled={!props.mayPrepare}
            value={accountNumber}
            onChange={(event) => setAccountNumber(event.target.value)}
            className="mt-1 w-full p-2 border border-slate-300 rounded-lg bg-white font-mono"
          />
        </label>
        <label className="block">
          <span className="font-semibold text-slate-700">Tiền tệ</span>
          <select
            disabled={!props.mayPrepare}
            value={currency}
            onChange={(event) => setCurrency(event.target.value === 'USD' ? 'USD' : 'VND')}
            className="mt-1 w-full p-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="VND">VND · TK 1121</option>
            <option value="USD">USD · TK 1122</option>
          </select>
        </label>
        <label className="block">
          <span className="font-semibold text-slate-700">Số dư đầu kỳ</span>
          <input
            disabled={!props.mayPrepare}
            type="number"
            value={openingBalance}
            onChange={(event) => setOpeningBalance(event.target.value)}
            className="mt-1 w-full p-2 border border-slate-300 rounded-lg bg-white font-mono"
          />
        </label>
        <label className="block">
          <span className="font-semibold text-slate-700">Ngày đầu kỳ</span>
          <input
            disabled={!props.mayPrepare}
            type="date"
            value={openingDate}
            onChange={(event) => setOpeningDate(event.target.value)}
            className="mt-1 w-full p-2 border border-slate-300 rounded-lg bg-white"
          />
        </label>
        {scope === 'ALL' && (
          <label className="block">
            <span className="font-semibold text-slate-700">Pháp nhân</span>
            <select
              disabled={!props.mayPrepare}
              value={entity}
              onChange={(event) => setEntity(event.target.value as CompanyEntity)}
              className="mt-1 w-full p-2 border border-slate-300 rounded-lg bg-white"
            >
              {COMPANIES.map((company) => (
                <option key={company} value={company}>
                  {company}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          disabled={!props.mayPrepare}
          onClick={addRow}
          className="px-3 py-2 rounded-lg bg-blue-700 text-white font-bold disabled:opacity-50"
        >
          Thêm dòng
        </button>
      </div>
      {rows.length === 0 ? (
        <EmptyBooks text="Danh mục đang trống. Thêm tài khoản MB và TCB, mỗi ngân hàng một dòng VND và một dòng USD, kèm số dư và ngày đầu kỳ." />
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-[10px] uppercase font-bold text-slate-700">
              <tr>
                <th className="p-2.5 text-left">Pháp nhân</th>
                <th className="p-2.5 text-left">Ngân hàng</th>
                <th className="p-2.5 text-left">Số tài khoản</th>
                <th className="p-2.5 text-left">Tiền tệ</th>
                <th className="p-2.5 text-left">TK sổ cái</th>
                <th className="p-2.5 text-right">Số dư đầu kỳ</th>
                <th className="p-2.5 text-left">Ngày</th>
                <th className="p-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="p-2.5 font-bold">{row.entity}</td>
                  <td className="p-2.5">{row.bank}</td>
                  <td className="p-2">
                    <input
                      disabled={!props.mayPrepare}
                      value={row.accountNumber}
                      onChange={(event) => {
                        setDirty(true);
                        setRows((current) => current.map((item) => (item.id === row.id ? { ...item, accountNumber: event.target.value } : item)));
                      }}
                      className="w-full p-1.5 border border-slate-200 rounded font-mono"
                    />
                  </td>
                  <td className="p-2.5">{row.currency}</td>
                  <td className="p-2.5 font-mono">{row.ledgerAccount}</td>
                  <td className="p-2">
                    <input
                      disabled={!props.mayPrepare}
                      type="number"
                      value={row.openingBalance}
                      onChange={(event) => {
                        setDirty(true);
                        setRows((current) =>
                          current.map((item) => (item.id === row.id ? { ...item, openingBalance: Number(event.target.value) } : item))
                        );
                      }}
                      className="w-full p-1.5 border border-slate-200 rounded text-right font-mono"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      disabled={!props.mayPrepare}
                      type="date"
                      value={row.openingDate}
                      onChange={(event) => {
                        setDirty(true);
                        setRows((current) => current.map((item) => (item.id === row.id ? { ...item, openingDate: event.target.value } : item)));
                      }}
                      className="p-1.5 border border-slate-200 rounded"
                    />
                  </td>
                  <td className="p-2 text-right">
                    <button
                      type="button"
                      disabled={!props.mayPrepare}
                      onClick={() => {
                        setDirty(true);
                        setRows((current) => current.filter((item) => item.id !== row.id));
                      }}
                      className="text-red-700 font-semibold disabled:opacity-40"
                    >
                      Xóa
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={!props.mayPrepare || props.saving}
          onClick={save}
          className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
        >
          {props.saving ? 'Đang lưu...' : 'Lưu danh mục'}
        </button>
      </div>
    </div>
  );
}
