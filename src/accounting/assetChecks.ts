/**
 * Đối chiếu thẻ tài sản với sổ cái (như nhóm kiểm tra tài sản cố định và công cụ dụng cụ của các phần mềm kế toán):
 * nguyên giá với TK 211, 213; hao mòn với TK 214; phần chưa phân bổ với TK 242. Chứng từ mua tài sản chưa có thẻ.
 * Chỉ đọc và báo, không ghi sổ.
 */
import { vietnamToday, viFromIso } from './bankCatalogue';
import {
  addMonths,
  assetCards,
  inMonth,
  isAssetCardEntry,
  isPrepaidType,
  monthEnd,
  monthText,
  positionAt,
  type AssetCard
} from './depreciation';
import { chargeDrift, DEPRECIATION_PURPOSE, DISPOSAL_PURPOSE, disposalDoc, monthCharges, PREPAID_PURPOSE, type ChargeDrift, type MonthCharge } from './assetJournals';
import { computeBalances, isGeneralJournal, netOf, parseJournalLines, type GeneralLedger, type LedgerIssue, type StoredJournalDoc } from './generalLedger';
import { entryDateIso } from './bankLedger';
import { asCompanyEntity, isOperatingExpense } from './posting';
import type { CompanyEntity, DateRange } from './types';

const fmt = (n: number) => n.toLocaleString('vi-VN');
const OWN_PURPOSES: readonly string[] = [DEPRECIATION_PURPOSE, PREPAID_PURPOSE, DISPOSAL_PURPOSE];

// ---------------------------------------------------------------------------
// Chứng từ ghi tăng
// ---------------------------------------------------------------------------

export interface IncreaseSource {
  docId: string;
  code: string;
  date: string;
  /** TK Nợ: 211x, 213x, 242. */
  account: string;
  amount: number;
  partner: string;
  note: string;
  contractCode: string;
  approved: boolean;
}

/** Chứng từ ghi Nợ 211, 213, 242 chưa bị từ chối, từ ngày số dư đầu kỳ. Gộp theo chứng từ và TK. */
export function increaseSources(entries: readonly StoredJournalDoc[], entity: CompanyEntity, openingDate = ''): IncreaseSource[] {
  const out = new Map<string, IncreaseSource>();
  const add = (entry: StoredJournalDoc, line: { debitAccount?: string; creditAccount?: string; amount?: number; partner?: string; note?: string; contractCode?: string }) => {
    const account = (line.debitAccount || '').trim();
    const head = account.slice(0, 3);
    if (!['211', '213', '242'].includes(head) || (line.creditAccount || '').startsWith(head)) return;
    const amount = Math.round(Number(line.amount) || 0);
    const date = entryDateIso(entry);
    if (!(amount > 0) || !date || (openingDate && date < openingDate)) return;
    const key = `${entry.id}|${account}`;
    const found = out.get(key);
    if (found) {
      found.amount += amount;
      return;
    }
    const loose = entry as Record<string, unknown>;
    out.set(key, {
      docId: entry.id || '',
      code: entry.code || entry.entryCode || '',
      date,
      account,
      amount,
      partner: line.partner || entry.partnerName || entry.recipient || '',
      note: line.note || entry.note || '',
      contractCode: line.contractCode || (typeof loose.contractCode === 'string' ? loose.contractCode : ''),
      approved: entry.status !== 'PENDING'
    });
  };
  for (const entry of entries) {
    if (entry.status === 'REJECTED' || asCompanyEntity(entry.entity) !== entity) continue;
    if (isGeneralJournal(entry)) {
      if (OWN_PURPOSES.includes(entry.purpose || '')) continue;
      for (const line of parseJournalLines(entry.lines)) add(entry, line);
    } else if (isOperatingExpense(entry)) {
      add(entry, { debitAccount: entry.debitAccount, creditAccount: entry.creditAccount, amount: entry.amount });
    }
  }
  return [...out.values()].sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code, 'vi'));
}

/** Số tiền trên chứng từ mua mà chưa thẻ nào nhận, kể cả lần nâng cấp. */
export function unlinkedIncreases(sources: readonly IncreaseSource[], cards: readonly AssetCard[]): IncreaseSource[] {
  const taken = new Map<string, number>();
  const take = (ref: string, head: string, amount: number) => {
    if (ref && amount > 0) taken.set(`${ref}|${head}`, (taken.get(`${ref}|${head}`) || 0) + amount);
  };
  for (const card of cards) {
    const head = card.costAccount.slice(0, 3);
    take(card.sourceRef, head, card.originalCost);
    let cost = card.originalCost;
    for (const change of card.changes) {
      take(change.sourceRef, head, change.originalCost - cost);
      cost = change.originalCost;
    }
  }
  const out: IncreaseSource[] = [];
  for (const source of sources) {
    const key = `${source.docId}|${source.account.slice(0, 3)}`;
    const used = Math.min(taken.get(key) || 0, source.amount);
    taken.set(key, (taken.get(key) || 0) - used);
    if (source.amount > used) out.push({ ...source, amount: source.amount - used });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Đối chiếu
// ---------------------------------------------------------------------------

export interface AssetCheckRow {
  key: '211' | '213' | '214' | '242';
  label: string;
  cards: number;
  ledger: number;
  /** Thẻ trừ sổ cái. */
  diff: number;
  reasons: string[];
}

const monthList = (rows: readonly MonthCharge[]) => {
  const months = [...new Set(rows.map((row) => monthText(row.month)))];
  return months.length > 4 ? `${months.slice(0, 3).join(', ')} và ${months.length - 3} tháng khác` : months.join(', ');
};
const total = (rows: readonly MonthCharge[]) => rows.reduce((sum, row) => sum + row.amount, 0);
const driftTotal = (rows: readonly ChargeDrift[]) => rows.reduce((sum, row) => sum + row.diff, 0);
const codeList = (codes: readonly string[]) => `${codes.slice(0, 3).join(', ')}${codes.length > 3 ? ` và ${codes.length - 3} thẻ khác` : ''}`;

export function reconcileAssets(entries: readonly StoredJournalDoc[], ledger: GeneralLedger, month: string): AssetCheckRow[] {
  const { entity } = ledger;
  const end = monthEnd(month);
  const opening = ledger.opening?.date || '';
  const cards = assetCards(entries, entity);
  const balances = computeBalances(ledger, { from: `${month}-01`, to: end });
  const held = cards.filter((card) => inMonth(card, month) && !(card.disposalDate && card.disposalDate <= end)).map((card) => ({ card, at: positionAt(card, month) }));
  const costOf = (prefix: string) => held.filter(({ card }) => card.costAccount.startsWith(prefix)).reduce((sum, { at }) => sum + at.cost, 0);
  const prepaid = held.filter(({ card }) => isPrepaidType(card.assetType));
  const fixed = held.filter(({ card }) => !isPrepaidType(card.assetType));
  const charges = monthCharges(entries, entity, month, opening);
  const unlinked = unlinkedIncreases(increaseSources(entries, entity, opening).filter((s) => s.approved && s.date <= end), cards);
  const drifts = chargeDrift(entries, entity);
  const waitingDisposal = cards.filter((card) => card.disposalDate && card.disposalDate <= end && disposalDoc(entries, card)?.status !== 'APPROVED');

  const reasonsFor = (key: AssetCheckRow['key'], diff: number): string[] => {
    const out: string[] = [];
    let known = 0;
    if (!ledger.opening) out.push('Chưa có số dư đầu kỳ đã duyệt.');
    const mine = (card: AssetCard) => (key === '242' ? isPrepaidType(card.assetType) : key === '214' ? !isPrepaidType(card.assetType) : card.costAccount.startsWith(key));
    if (key === '214' || key === '242') {
      const group = key === '214' ? DEPRECIATION_PURPOSE : PREPAID_PURPOSE;
      const open = charges.filter((row) => row.group === group && row.state !== 'POSTED' && row.amount > 0);
      if (open.length) out.push(`Tháng ${monthList(open)} chưa vào sổ: ${fmt(total(open))} đ.`);
      known += (key === '214' ? 1 : -1) * total(open);
      const drift = drifts.filter((row) => row.group === group);
      if (drift.length) out.push(`Số đã ghi sổ khác số tính lại theo thẻ ${codeList(drift.map((row) => row.card.assetCode))}: ${fmt(driftTotal(drift))} đ.`);
      known += (key === '214' ? 1 : -1) * driftTotal(drift);
    }
    if (key !== '214') {
      const docs = unlinked.filter((source) => source.account.startsWith(key));
      known -= docs.reduce((sum, source) => sum + source.amount, 0);
      if (docs.length) {
        out.push(
          `Chứng từ ghi Nợ ${key} chưa có thẻ: ${docs.slice(0, 3).map((s) => `${s.code} ${fmt(s.amount)} đ`).join(', ')}${docs.length > 3 ? ` và ${docs.length - 3} chứng từ khác` : ''}.`
        );
      }
      const loose = held.filter(({ card }) => mine(card) && !card.sourceRef && opening && card.increaseDate >= opening);
      if (loose.length) out.push(`Thẻ ghi tăng sau ngày ${viFromIso(opening)} nhưng chưa gắn chứng từ mua: ${codeList(loose.map(({ card }) => card.assetCode))}.`);
    }
    const gone = waitingDisposal.filter(mine);
    if (gone.length) out.push(`Đã ghi giảm trên thẻ nhưng chứng từ chưa vào sổ: ${codeList(gone.map((card) => card.assetCode))}.`);
    for (const card of gone) {
      const at = positionAt(card, card.disposalDate.slice(0, 7));
      known -= key === '214' ? at.accumulated : key === '242' ? at.remaining : at.cost;
    }
    if (diff !== known) out.push(`Còn chênh ${fmt(diff - known)} đ: xem tài sản trong số dư đầu kỳ đã lập đủ thẻ chưa, và chứng từ ghi tay vào tài khoản này.`);
    return out;
  };
  // 2142 (thuê tài chính) và 2147 (bất động sản đầu tư) không theo dõi trên thẻ này.
  const otherWear = -netOf(balances, ['2142', '2147']);
  const rows: Array<Omit<AssetCheckRow, 'diff' | 'reasons'>> = [
    { key: '211', label: 'Nguyên giá tài sản cố định hữu hình (TK 211)', cards: costOf('211'), ledger: netOf(balances, ['211']) },
    { key: '213', label: 'Nguyên giá tài sản cố định vô hình (TK 213)', cards: costOf('213'), ledger: netOf(balances, ['213']) },
    { key: '214', label: 'Hao mòn lũy kế (TK 2141, 2143)', cards: fixed.reduce((sum, { at }) => sum + at.accumulated, 0), ledger: -netOf(balances, ['214']) - otherWear || 0 },
    { key: '242', label: 'Còn chờ phân bổ (TK 242)', cards: prepaid.reduce((sum, { at }) => sum + at.remaining, 0), ledger: netOf(balances, ['242']) }
  ];
  return rows.map((row) => {
    const diff = row.cards - row.ledger;
    return { ...row, diff, reasons: diff ? reasonsFor(row.key, diff) : [] };
  });
}

/** Chứng từ khác cũng ghi Có 214, 242 trong tháng: dễ trích hai lần. */
export function otherCharges(ledger: GeneralLedger, month: string): Array<{ group: MonthCharge['group']; amount: number; codes: string[] }> {
  const sums = { [DEPRECIATION_PURPOSE]: { amount: 0, codes: new Set<string>() }, [PREPAID_PURPOSE]: { amount: 0, codes: new Set<string>() } };
  for (const line of ledger.lines) {
    if (line.date.slice(0, 7) !== month || OWN_PURPOSES.includes(line.purpose) || line.purpose === 'STOCK') continue;
    if (!/^(154|6|811)/.test(line.debitAccount)) continue;
    const group = /^214([13]|$)/.test(line.creditAccount) ? DEPRECIATION_PURPOSE : line.creditAccount.startsWith('242') ? PREPAID_PURPOSE : '';
    if (!group) continue;
    sums[group].amount += line.amount;
    sums[group].codes.add(line.voucherNo || line.docId);
  }
  return ([DEPRECIATION_PURPOSE, PREPAID_PURPOSE] as const).filter((group) => sums[group].amount).map((group) => ({ group, amount: sums[group].amount, codes: [...sums[group].codes] }));
}

/**
 * Cảnh báo ghép vào phần kiểm tra của báo cáo: tháng đã hết mà chưa trích, số đã ghi lệch thẻ, thẻ lệch sổ cái.
 * Xét mọi tháng đến cuối kỳ vì bảng cân đối là số lũy kế.
 */
export function depreciationIssues(
  entries: readonly StoredJournalDoc[],
  ledger: GeneralLedger,
  period: DateRange,
  today = vietnamToday().iso
): LedgerIssue[] {
  if (!entries.some((entry) => isAssetCardEntry(entry) && asCompanyEntity(entry.entity) === ledger.entity)) {
    const balances = computeBalances(ledger, period);
    const held = ['211', '213', '242'].filter((code) => netOf(balances, [code]) > 0);
    if (!held.length) return [];
    return [
      {
        level: 'info',
        code: 'NO_ASSET_CARDS',
        message: `TK ${held.join(', ')} có số dư nhưng chưa có thẻ tài sản nào, nên phần mềm chưa tính được khấu hao, phân bổ hằng tháng. Lập thẻ ở tab Tài sản, khấu hao.`
      }
    ];
  }
  const issues: LedgerIssue[] = [];
  const opening = ledger.opening?.date || '';
  const inFull = monthEnd(period.to.slice(0, 7)) <= period.to ? period.to.slice(0, 7) : addMonths(period.to.slice(0, 7), -1);
  const done = lastFullMonth(today);
  const through = inFull < done ? inFull : done;
  // Kỳ báo cáo kết thúc trước ngày số dư đầu kỳ: sổ chưa có số để đối chiếu.
  if (opening && monthEnd(through) < opening) return [];
  const charges = monthCharges(entries, ledger.entity, through, opening);
  for (const [state, text] of [
    ['NONE', 'chưa lập bút toán'],
    ['PENDING', 'đã lập nhưng chờ Kế toán trưởng duyệt']
  ] as const) {
    const open = charges.filter((row) => row.state === state && row.amount > 0);
    if (!open.length) continue;
    const others = state === 'NONE' ? [...new Set(open.map((row) => row.month))].flatMap((month) => otherCharges(ledger, month)) : [];
    const manual = others.reduce((sum, row) => sum + row.amount, 0);
    issues.push({
      level: 'warning',
      code: state === 'NONE' ? 'DEPRECIATION_MISSING' : 'DEPRECIATION_PENDING',
      message:
        `Khấu hao, phân bổ tháng ${monthList(open)} ${text} (${fmt(total(open))} đ), chi phí trên báo cáo đang thiếu.` +
        (state === 'NONE' ? ' Vào tab Tài sản, khấu hao để lập.' : '') +
        (manual ? ` Các tháng này đã có ${fmt(manual)} đ ghi Có 214, 242 từ chứng từ khác, kiểm tra để tránh trích hai lần.` : ''),
      count: open.length,
      amount: total(open)
    });
  }
  const drift = chargeDrift(entries, ledger.entity);
  if (drift.length) {
    issues.push({
      level: 'warning',
      code: 'DEPRECIATION_DRIFT',
      message: `Khấu hao, phân bổ đã ghi sổ của thẻ ${codeList(drift.map((row) => row.card.assetCode))} khác số tính lại (chênh ${fmt(driftTotal(drift))} đ). Vào tab Tài sản, khấu hao để sửa thẻ hoặc lập bút toán điều chỉnh.`,
      count: drift.length,
      amount: driftTotal(drift)
    });
  }
  const off = reconcileAssets(entries, ledger, through).filter((row) => row.diff);
  // Lệch chỉ vì tháng chưa vào sổ và phần lệch thẻ thì các câu trên đã báo.
  const explained = (row: AssetCheckRow) => {
    if (row.key !== '214' && row.key !== '242') return false;
    const group = row.key === '214' ? DEPRECIATION_PURPOSE : PREPAID_PURPOSE;
    const open = total(charges.filter((c) => c.group === group && c.state !== 'POSTED')) + driftTotal(drift.filter((d) => d.group === group));
    return row.diff === (row.key === '214' ? open : -open);
  };
  for (const row of off.filter((item) => !explained(item))) {
    issues.push({
      level: 'warning',
      code: 'ASSET_LEDGER_DIFF',
      message: `${row.label} đến hết tháng ${monthText(through)}: thẻ tài sản ${fmt(row.cards)} đ, sổ cái ${fmt(row.ledger)} đ, chênh ${fmt(row.diff)} đ. ${row.reasons.join(' ')}`.trim(),
      amount: row.diff
    });
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Giá trị còn lại cho màn quản lý tài sản
// ---------------------------------------------------------------------------

/** Tháng gần nhất đã kết thúc tính đến `today`. */
export function lastFullMonth(today: string): string {
  return monthEnd(today.slice(0, 7)) <= today ? today.slice(0, 7) : addMonths(today.slice(0, 7), -1);
}

/** Id thẻ tài sản (erp_assets) và giá trị còn lại theo thẻ kế toán. Tài sản chưa có thẻ thì không có trong danh sách. */
export function bookValues(entries: readonly { id?: string; kind?: string; entity?: string }[], month: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const entity of ['MIG', 'MVN', 'MSG'] as const) {
    for (const card of assetCards(entries, entity)) {
      if (!card.assetId) continue;
      const gone = Boolean(card.disposalDate && card.disposalDate.slice(0, 7) <= month);
      out.set(card.assetId, (out.get(card.assetId) || 0) + (gone ? 0 : positionAt(card, month).remaining));
    }
  }
  return out;
}
