import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Plus } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { increaseSources, lastFullMonth, otherCharges, reconcileAssets, unlinkedIncreases, type IncreaseSource } from '../../../accounting/assetChecks';
import { assetFileName, buildAssetXlsx } from '../../../accounting/assetExport';
import {
  ASSET_GROUPS,
  buildAdjustJournal,
  buildDisposalJournal,
  buildMonthJournal,
  cardBooked,
  chargeDrift,
  disposalDoc,
  doubleLinked,
  GROUP_LABEL,
  monthCharges,
  type JournalDraft,
  type MonthCharge
} from '../../../accounting/assetJournals';
import { viFromIso } from '../../../accounting/bankCatalogue';
import { downloadXlsx } from '../../../accounting/bankLedgerExport';
import { effectiveChartFor, openAccounts } from '../../../accounting/chartCatalogue';
import {
  ASSET_TYPE_LABELS,
  assetCards,
  creditAccountOf,
  disposalLines,
  groupOf,
  lastChargeMonth,
  monthEnd,
  monthRows,
  monthText,
  positionAt,
  type AssetCard,
  type AssetGroup,
  type AssetMonthRow
} from '../../../accounting/depreciation';
import { buildGeneralLedger, type StoredJournalDoc } from '../../../accounting/generalLedger';
import { regimeOfDay } from '../../../accounting/regime';
import type { CompanyEntity } from '../../../accounting/types';
import { saveAssetCard, saveAssetJournal } from '../../../lib/fixedAssetApi';
import { saveErrorText } from '../../../utils/saveErrorText';
import { AssetCardForm, DisposalForm, MonthPick, UpgradeForm, type FormContext } from './FixedAssetForms';

interface FixedAssetsPanelProps {
  entries: readonly StoredJournalDoc[];
  entity: CompanyEntity;
  todayIso: string;
  mayPrepare: boolean;
  actorName: string;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type View = 'month' | 'cards' | 'check';
type Editing = { mode: 'new'; source?: IncreaseSource } | { mode: 'edit' | 'upgrade' | 'dispose'; id: string };

const money = (n: number) => (n ? n.toLocaleString('vi-VN') : '-');
const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
const STATE_TEXT: Readonly<Record<MonthCharge['state'], string>> = { NONE: 'chưa lập bút toán', PENDING: 'chờ Kế toán trưởng duyệt', POSTED: 'đã vào sổ' };
const small = 'px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold disabled:opacity-50';

/** Đúng bản thẻ đang hiện: lập lại thẻ cùng mã thì là bản khác. */
const versionOf = (card: AssetCard) => `${card.id}|${card.updatedAt}`;

function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'ok' | 'info'; children: React.ReactNode }) {
  const look = tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : tone === 'info' ? 'border-slate-200 bg-slate-50 text-slate-700' : 'border-amber-200 bg-amber-50 text-amber-950';
  const Icon = tone === 'ok' ? CheckCircle2 : AlertTriangle;
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${look}`}>
      {tone !== 'info' && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function MonthTable({ title, state, rows }: { title: string; state?: MonthCharge; rows: readonly AssetMonthRow[] }) {
  const sum = (pick: (row: AssetMonthRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
  return (
    <section className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-xs font-bold text-slate-900">{title}</h4>
        {state && state.amount > 0 && (
          <span className={`text-[11px] font-semibold ${state.state === 'POSTED' ? 'text-emerald-700' : 'text-amber-800'}`}>
            {state.docCode ? `${state.docCode}: ` : ''}
            {STATE_TEXT[state.state]}
          </span>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[760px] text-xs">
          <thead className="bg-slate-100 font-semibold text-slate-700">
            <tr>
              <th className="p-2 text-left">Mã, tên</th>
              <th className="p-2 text-left">Nợ / Có</th>
              <th className="p-2 text-right">Nguyên giá</th>
              <th className="p-2 text-right">Lũy kế đầu tháng</th>
              <th className="p-2 text-right">Trích trong tháng</th>
              <th className="p-2 text-right">Lũy kế cuối tháng</th>
              <th className="p-2 text-right">Còn lại</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-3 text-slate-500">
                  Tháng này chưa có thẻ nào.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.card.id} className="align-top">
                <td className="p-2">
                  <span className="font-mono font-bold">{row.card.assetCode}</span> {row.card.assetName}
                  <div className="text-[11px] text-slate-500">
                    {[row.card.department, row.card.contractCode && `Đơn ${row.card.contractCode}`, row.card.disposalDate && `Ghi giảm ${viFromIso(row.card.disposalDate)}`].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className="whitespace-nowrap p-2 font-mono">
                  {row.card.expenseAccount} / {creditAccountOf(row.card)}
                </td>
                {[row.cost, row.opening, row.charge, row.accumulated, row.remaining].map((value, index) => (
                  <td key={index} className={`p-2 text-right font-mono tabular-nums ${index === 2 ? 'font-bold' : ''}`}>
                    {money(value)}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length > 0 && (
              <tr className="bg-slate-50 font-bold">
                <td className="p-2" colSpan={2}>
                  Tổng cộng
                </td>
                {[sum((r) => r.cost), sum((r) => r.opening), sum((r) => r.charge), sum((r) => r.accumulated), sum((r) => r.remaining)].map((value, index) => (
                  <td key={index} className="p-2 text-right font-mono tabular-nums">
                    {money(value)}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Thẻ tài sản, khấu hao và phân bổ TK 242 theo tháng, đối chiếu với sổ cái. */
export default function FixedAssetsPanel({ entries, entity, todayIso, mayPrepare, actorName, onShowToast }: FixedAssetsPanelProps) {
  const { assets, contracts, deptPermissions } = useERP();
  const current = todayIso.slice(0, 7);
  const [view, setView] = useState<View>('month');
  const [month, setMonth] = useState(() => lastFullMonth(todayIso));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  // Thẻ vừa hủy mà danh sách chưa cập nhật: không để bấm hủy luôn thẻ còn lại của cặp trùng.
  const [dropped, setDropped] = useState<string[]>([]);
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => setEditing(null), [entity]);
  // Nút mở biểu mẫu nằm ở dưới bảng dài: đưa biểu mẫu vào tầm nhìn.
  useEffect(() => {
    if (editing) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [editing]);

  const ledger = useMemo(() => buildGeneralLedger(entries, entity), [entries, entity]);
  const openingDate = ledger.opening?.date || '';
  const cards = useMemo(() => assetCards(entries, entity), [entries, entity]);
  const rows = useMemo(() => monthRows(cards, month), [cards, month]);
  const charges = useMemo(() => monthCharges(entries, entity, month, openingDate), [entries, entity, month, openingDate]);
  const drift = useMemo(() => chargeDrift(entries, entity), [entries, entity]);
  const checks = useMemo(() => reconcileAssets(entries, ledger, month), [entries, ledger, month]);
  const loose = useMemo(() => unlinkedIncreases(increaseSources(entries, entity, openingDate), cards), [entries, entity, openingDate, cards]);
  const charts = useMemo(
    () => ({ TT200: openAccounts(effectiveChartFor(entries, entity, 'TT200')), TT99: openAccounts(effectiveChartFor(entries, entity, 'TT99')) }),
    [entries, entity]
  );
  const others = useMemo(() => otherCharges(ledger, month), [ledger, month]);

  const accountsOf = (at: string) => charts[regimeOfDay(monthEnd(at))];
  /** TK dùng được theo tháng của chính chứng từ. */
  const knownAt = (at: string) => (code: string) => accountsOf(at).some((a) => a.code === code);
  const doubled = doubleLinked(cards.filter((card) => !dropped.includes(versionOf(card))));
  const stateOf = (group: AssetGroup) => charges.find((row) => row.month === month && row.group === group);
  const now = charges.filter((row) => row.month === month && row.amount > 0);
  const missing = charges.filter((row) => row.month < month && row.state === 'NONE' && row.amount > 0);
  const stale = charges.filter((row) => row.stale);
  const early = openingDate ? cards.filter((card) => card.startMonth && monthEnd(card.startMonth) < openingDate) : [];
  const beforeOpening = Boolean(openingDate) && monthEnd(month) < openingDate;
  const undisposed = cards.filter((card) => card.disposalDate && !disposalDoc(entries, card) && disposalLines(card).length > 0);
  const todo = now.filter((row) => row.state === 'NONE' || row.stale);

  const fail = (message: string) => onShowToast(message, 'error');

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      onShowToast(await work(), 'success');
      return true;
    } catch (error) {
      fail(saveErrorText(error, 'Không lưu được. Thử lại sau ít phút.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Lập lần lượt; chứng từ nào không dựng được thì dừng trước khi ghi bất cứ gì. */
  const saveJournals = async (results: ReadonlyArray<ReturnType<typeof buildMonthJournal>>, done: (codes: string) => string, none: string) => {
    const drafts: JournalDraft[] = [];
    for (const result of results) {
      if (!result) continue;
      if (result.ok === false) {
        fail(result.message);
        return;
      }
      drafts.push(result.value);
    }
    if (!drafts.length) {
      onShowToast(none, 'info');
      return;
    }
    await run(async () => {
      for (const draft of drafts) await saveAssetJournal(draft);
      return done(drafts.map((draft) => String(draft.code)).join(', '));
    });
  };

  const createMonth = () =>
    saveJournals(
      todo.map((row) => buildMonthJournal({ entries, cards, entity, month, group: row.group, actorName, knownAccount: knownAt(month) })),
      (codes) => `Đã lập ${codes}. Kế toán trưởng duyệt ở tab Chứng từ tổng hợp thì mới vào sổ.`,
      `Tháng ${monthText(month)} không có gì phải trích.`
    );

  const createAdjust = () =>
    saveJournals(
      ASSET_GROUPS.map((group) => buildAdjustJournal({ entries, entity, month, group, actorName, knownAccount: knownAt(month) })),
      (codes) => `Đã lập ${codes} điều chỉnh phần chênh, chờ Kế toán trưởng duyệt.`,
      'Số đã ghi sổ không còn lệch.'
    );

  const createDisposal = (card: AssetCard) =>
    saveJournals([buildDisposalJournal({ entries, card, actorName, knownAccount: knownAt(card.disposalDate.slice(0, 7)) })], (codes) => `Đã lập ${codes}, chờ Kế toán trưởng duyệt.`, 'Đã phân bổ hết, không cần chứng từ ghi giảm.');

  const saveCard = async (card: AssetCard, seen: string | undefined, text: string) => {
    const saved = await run(async () => saveAssetCard(card, seen).then(() => text));
    if (saved) setEditing(null);
    return saved;
  };

  const dispose = async (card: AssetCard) => {
    const journal = buildDisposalJournal({ entries, card, actorName, knownAccount: knownAt(card.disposalDate.slice(0, 7)) });
    if (journal && journal.ok === false) {
      fail(journal.message);
      return;
    }
    await run(async () => {
      await saveAssetCard(card, card.updatedAt);
      setEditing(null);
      if (!journal) return `Đã ghi giảm ${card.assetCode}. Tài sản đã phân bổ hết nên không cần chứng từ.`;
      try {
        await saveAssetJournal(journal.value);
      } catch (error) {
        throw new Error(`Đã ghi giảm trên thẻ nhưng chưa lập được chứng từ. Bấm Lập chứng từ ghi giảm ở danh sách thẻ. ${saveErrorText(error, '')}`.trim());
      }
      return `Đã ghi giảm ${card.assetCode} và lập chứng từ ${String(journal.value.code)}, chờ Kế toán trưởng duyệt.`;
    });
  };

  const exportXlsx = async () => {
    setBusy(true);
    try {
      downloadXlsx(await buildAssetXlsx({ entity, month, rows, cards, checks }), assetFileName(entity, month));
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Không tạo được file Excel.');
    } finally {
      setBusy(false);
    }
  };

  const ctx: FormContext = { entity, todayIso, openingDate, entries, cards, accountsOf, sources: loose, busy, onError: fail, onCancel: () => setEditing(null) };
  const target = editing && editing.mode !== 'new' ? cards.find((card) => card.id === editing.id) : undefined;
  const freeAssets = assets.filter((asset) => asset.entity === entity && asset.status !== 'LIQUIDATED' && !cards.some((card) => card.assetId === asset.id));
  const needle = query.trim().toLocaleLowerCase('vi');
  const listed = cards.filter((card) => !needle || [card.assetCode, card.assetName, card.department, card.contractCode].join(' ').toLocaleLowerCase('vi').includes(needle));
  const firstMissing = missing[0]?.month;
  const missingMonths = [...new Set(missing.map((row) => row.month))];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center rounded-xl bg-slate-100 p-1" role="tablist">
          {(
            [
              ['month', 'Bảng tính tháng'],
              ['cards', `Danh sách thẻ (${cards.length})`],
              ['check', 'Đối chiếu sổ cái']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${view === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthPick label="Tháng xem" value={month} onChange={setMonth} />
          <button type="button" onClick={exportXlsx} disabled={busy} className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
            <Download className="h-3.5 w-3.5" aria-hidden /> Xuất Excel
          </button>
        </div>
      </div>

      {mayPrepare && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditing({ mode: 'new' })}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> Lập thẻ tài sản
          </button>
          {todo.length > 0 && month <= current && !beforeOpening && (
            <button type="button" onClick={createMonth} disabled={busy} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
              {busy ? 'Đang lưu…' : `Lập bút toán khấu hao tháng ${monthText(month)}`}
            </button>
          )}
          {todo.length === 0 && now.length > 0 && (
            <span className="text-xs text-slate-600">
              Tháng {monthText(month)} {now.every((row) => row.state === 'POSTED') ? 'đã vào sổ.' : 'đã lập bút toán, chờ duyệt.'}
            </span>
          )}
          {todo.length > 0 && month > current && <span className="text-xs text-slate-600">Tháng {monthText(month)} chưa tới, số dưới đây là dự tính.</span>}
        </div>
      )}

      <div ref={formRef} className="scroll-mt-20 empty:hidden">
        {editing?.mode === 'new' && (
          <AssetCardForm
            key={`new-${entity}-${editing.source?.docId || ''}-${editing.source?.account || ''}`}
            ctx={ctx}
            initialSource={editing.source}
            assets={freeAssets}
            departments={deptPermissions.map((d) => d.deptName)}
            contractCodes={contracts.filter((c) => c.entity === entity).map((c) => c.code)}
            onSave={(card) => saveCard(card, undefined, `Đã lập thẻ ${card.assetCode}.`)}
          />
        )}
        {target && editing?.mode === 'edit' && (
          <AssetCardForm
            key={target.id}
            ctx={ctx}
            initial={target}
            assets={[]}
            departments={deptPermissions.map((d) => d.deptName)}
            contractCodes={contracts.filter((c) => c.entity === entity).map((c) => c.code)}
            // Bản thẻ lúc mở biểu mẫu, không phải bản mới nhất trên màn hình: người khác vừa sửa thì phải báo.
            onSave={(card) => saveCard(card, card.updatedAt, `Đã lưu thẻ ${card.assetCode}.`)}
          />
        )}
        {target && editing?.mode === 'upgrade' && (
          <UpgradeForm key={target.id} ctx={ctx} card={target} onSave={(card) => saveCard(card, card.updatedAt, `Đã lưu thay đổi của thẻ ${card.assetCode}.`)} />
        )}
        {target && editing?.mode === 'dispose' && <DisposalForm key={target.id} ctx={ctx} card={target} onSave={dispose} />}
      </div>

      {firstMissing && (
        <Notice>
          <span>
            {missingMonths.length === 1 ? `Tháng ${monthText(firstMissing)} chưa lập bút toán khấu hao` : `Còn ${missingMonths.length} tháng trước chưa lập bút toán khấu hao, từ tháng ${monthText(firstMissing)}`} (
            {vnd(missing.reduce((sum, row) => sum + row.amount, 0))}).
          </span>
          <button
            type="button"
            className={small}
            onClick={() => {
              setMonth(firstMissing);
              setView('month');
            }}
          >
            Mở tháng {monthText(firstMissing)}
          </button>
        </Notice>
      )}
      {stale.map((row) => (
        <Notice key={`${row.group}-${row.month}`}>
          Chứng từ {row.docCode} chờ duyệt không còn khớp với thẻ tài sản nên không duyệt được. Mở tháng {monthText(row.month)} rồi lập lại; nếu số tiền đã đổi thì Kế toán trưởng từ chối chứng từ cũ trước.
        </Notice>
      ))}
      {drift.length > 0 && (
        <Notice>
          <span>
            Số đã ghi sổ khác số tính lại theo thẻ:{' '}
            {drift
              .slice(0, 5)
              .map((row) => `${row.card.assetCode} đã ghi ${vnd(row.booked)}, tính lại ${vnd(row.computed)}`)
              .join('; ')}
            {drift.length > 5 ? `; và ${drift.length - 5} thẻ khác` : ''}. Nhập thẻ sai thì sửa thẻ; thẻ đúng thì lập điều chỉnh.
          </span>
          {mayPrepare && month <= current && !beforeOpening && (
            <button type="button" className={small} disabled={busy} onClick={createAdjust}>
              Lập điều chỉnh vào tháng {monthText(month)}
            </button>
          )}
        </Notice>
      )}
      {others
        .filter((row) => now.some((item) => item.group === row.group))
        .map((row) => (
          <Notice key={row.group}>
            Tháng {monthText(month)} đã có {vnd(row.amount)} {GROUP_LABEL[row.group]} ghi từ chứng từ khác ({row.codes.slice(0, 3).join(', ')}
            {row.codes.length > 3 ? '…' : ''}). Kiểm tra trước khi lập và duyệt, để không trích hai lần.
          </Notice>
        ))}
      {early.length > 0 && (
        <Notice>
          Thẻ {early.slice(0, 3).map((card) => card.assetCode).join(', ')}
          {early.length > 3 ? ` và ${early.length - 3} thẻ khác` : ''} bắt đầu trích trước ngày số dư đầu kỳ {viFromIso(openingDate)}. Sửa thẻ: đưa phần đã trích vào ô Đã trích trước đó và chọn tháng bắt đầu từ{' '}
          {monthText(openingDate.slice(0, 7))}.
        </Notice>
      )}
      {doubled.map((group) => (
        <Notice key={group[0].assetId}>Thẻ {group.map((card) => card.assetCode).join(' và ')} cùng gắn một tài sản nên đang trích hai lần. Giữ một thẻ, hủy thẻ kia ở danh sách thẻ. Phần đã ghi sổ của thẻ bị hủy sẽ hiện ở đây để lập điều chỉnh ghi ngược.</Notice>
      ))}
      {undisposed.map((card) => (
        <Notice key={card.id}>
          <span>{card.assetCode} đã ghi giảm trên thẻ nhưng chưa có chứng từ.</span>
          {mayPrepare && (
            <button type="button" className={small} disabled={busy} onClick={() => createDisposal(card)}>
              Lập chứng từ ghi giảm
            </button>
          )}
        </Notice>
      ))}

      {view === 'month' && (
        <div className="space-y-4">
          {beforeOpening && <Notice tone="info">Tháng này trước ngày số dư đầu kỳ {viFromIso(openingDate)}, số đã trích nằm trong số dư nên không lập bút toán.</Notice>}
          <MonthTable title={`Khấu hao tài sản cố định tháng ${monthText(month)}`} state={stateOf('DEPRECIATION')} rows={rows.filter((row) => groupOf(row.card) === 'DEPRECIATION')} />
          <MonthTable title={`Phân bổ công cụ dụng cụ, chi phí chờ phân bổ tháng ${monthText(month)}`} state={stateOf('PREPAID_ALLOCATION')} rows={rows.filter((row) => groupOf(row.card) === 'PREPAID_ALLOCATION')} />
        </div>
      )}

      {view === 'cards' && (
        <div className="space-y-2">
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm mã, tên, bộ phận, mã đơn" aria-label="Tìm thẻ" className="w-full max-w-sm rounded-lg border border-slate-300 bg-slate-50 p-2 text-xs" />
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[820px] text-xs">
              <thead className="bg-slate-100 font-semibold text-slate-700">
                <tr>
                  <th className="p-2 text-left">Mã, tên</th>
                  <th className="p-2 text-left">Loại</th>
                  <th className="p-2 text-right">Nguyên giá</th>
                  <th className="p-2 text-right">Còn lại cuối {monthText(month)}</th>
                  <th className="p-2 text-left">Thời gian trích</th>
                  <th className="p-2 text-left">Chứng từ mua</th>
                  <th className="p-2 text-left">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {listed.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-3 text-slate-500">
                      {cards.length ? 'Không có thẻ nào khớp.' : 'Chưa có thẻ tài sản nào. Bấm Lập thẻ tài sản để bắt đầu.'}
                    </td>
                  </tr>
                )}
                {listed.map((card) => {
                  const at = positionAt(card, month);
                  const last = lastChargeMonth(card);
                  const doc = card.disposalDate ? disposalDoc(entries, card) : undefined;
                  return (
                    <tr key={card.id} className="align-top">
                      <td className="p-2">
                        <span className="font-mono font-bold">{card.assetCode}</span> {card.assetName}
                        <div className="text-[11px] text-slate-500">{[card.department, card.contractCode && `Đơn ${card.contractCode}`].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="p-2">
                        {ASSET_TYPE_LABELS[card.assetType]}
                        <div className="font-mono text-[11px] text-slate-500">{[card.costAccount, card.wearAccount, card.expenseAccount].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="p-2 text-right font-mono tabular-nums">{money(at.cost)}</td>
                      <td className="p-2 text-right font-mono tabular-nums">{card.disposalDate && card.disposalDate.slice(0, 7) <= month ? '-' : money(at.remaining)}</td>
                      <td className="p-2">
                        {last ? `${monthText(card.startMonth)} đến ${monthText(last)}` : 'Không trích'}
                        {card.disposalDate && (
                          <div className="text-[11px] font-semibold text-red-700">
                            Ghi giảm {viFromIso(card.disposalDate)}
                            {doc ? (doc.status === 'APPROVED' ? ', đã vào sổ' : ', chờ duyệt') : ''}
                          </div>
                        )}
                      </td>
                      <td className="p-2 font-mono">{card.sourceCode || '-'}</td>
                      <td className="p-2">
                        {mayPrepare && (
                          <div className="flex flex-wrap gap-1">
                            {!card.disposalDate && (
                              <>
                                <button type="button" className={small} onClick={() => setEditing({ mode: 'edit', id: card.id })}>
                                  Sửa
                                </button>
                                <button type="button" className={small} onClick={() => setEditing({ mode: 'upgrade', id: card.id })}>
                                  Nâng cấp
                                </button>
                                <button type="button" className={small} onClick={() => setEditing({ mode: 'dispose', id: card.id })}>
                                  Ghi giảm
                                </button>
                                {!dropped.includes(versionOf(card)) && (!cardBooked(entries, card) || doubled.some((group) => group.includes(card))) && (
                                  <button
                                    type="button"
                                    className={`${small} text-red-700`}
                                    disabled={busy}
                                    onClick={() => {
                                      if (window.confirm(`Hủy thẻ ${card.assetCode}? Chỉ hủy thẻ lập nhầm. Tài sản đã bán hoặc hỏng thì bấm Ghi giảm.`)) {
                                        setDropped((keys) => [...keys, versionOf(card)]);
                                        void saveCard({ ...card, voided: true }, card.updatedAt, `Đã hủy thẻ ${card.assetCode}.`).then((saved) => {
                                          if (!saved) setDropped((keys) => keys.filter((key) => key !== versionOf(card)));
                                        });
                                      }
                                    }}
                                  >
                                    Hủy thẻ
                                  </button>
                                )}
                              </>
                            )}
                            {card.disposalDate && !doc && (
                              <button type="button" className={small} disabled={busy} onClick={() => saveCard({ ...card, disposalDate: '', disposalReason: '' }, card.updatedAt, `Đã bỏ ghi giảm ${card.assetCode}.`)}>
                                Bỏ ghi giảm
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === 'check' && (
        <div className="space-y-3">
          {checks.every((row) => !row.diff) && <Notice tone="ok">Thẻ tài sản khớp sổ cái đến hết tháng {monthText(month)}.</Notice>}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="bg-slate-100 font-semibold text-slate-700">
                <tr>
                  <th className="p-2 text-left">Đến hết tháng {monthText(month)}</th>
                  <th className="p-2 text-right">Theo thẻ</th>
                  <th className="p-2 text-right">Theo sổ cái</th>
                  <th className="p-2 text-right">Chênh lệch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {checks.map((row) => (
                  <React.Fragment key={row.key}>
                    <tr className={row.diff ? 'bg-amber-50' : ''}>
                      <td className="p-2 font-semibold">{row.label}</td>
                      <td className="p-2 text-right font-mono tabular-nums">{money(row.cards)}</td>
                      <td className="p-2 text-right font-mono tabular-nums">{money(row.ledger)}</td>
                      <td className={`p-2 text-right font-mono font-bold tabular-nums ${row.diff ? 'text-red-700' : 'text-emerald-700'}`}>{row.diff ? row.diff.toLocaleString('vi-VN') : 'Khớp'}</td>
                    </tr>
                    {row.reasons.length > 0 && (
                      <tr className="bg-amber-50">
                        <td colSpan={4} className="px-2 pb-2 text-amber-950">
                          {row.reasons.join(' ')}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <section className="space-y-1.5">
            <h4 className="text-xs font-bold text-slate-900">Chứng từ mua, ghi tăng chưa có thẻ</h4>
            {loose.length === 0 ? (
              <p className="text-xs text-slate-500">Mọi chứng từ ghi Nợ 211, 213, 242 đã có thẻ.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
                {loose.map((source) => (
                  <li key={`${source.docId}-${source.account}`} className="flex flex-wrap items-center justify-between gap-2 p-2">
                    <span className="min-w-0">
                      <b className="font-mono">{source.code}</b> ngày {viFromIso(source.date)}, Nợ {source.account}: <b>{vnd(source.amount)}</b>
                      {source.partner ? `, ${source.partner}` : ''}
                      {source.approved ? '' : ' (chờ duyệt)'}
                      {source.note && <span className="block text-[11px] text-slate-500">{source.note}</span>}
                    </span>
                    {mayPrepare && (
                      <button
                        type="button"
                        className={small}
                        onClick={() => setEditing({ mode: 'new', source })}
                      >
                        Lập thẻ
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
