/**
 * Kiểm chéo báo cáo bằng 100 sổ ngẫu nhiên, hạt giống cố định. Đáp án cộng thẳng từ chứng từ, không dùng hàm nào của
 * generalLedger.ts hay financialStatements.ts. Nửa số sổ ở năm 2025 (Thông tư 200), nửa ở năm 2026 (Thông tư 99).
 * Chạy: npx tsx src/accounting/randomLedger.test.ts
 */
import assert from 'node:assert/strict';
import { buildFinancialReport } from './financialReportExport';
import type { StoredJournalDoc } from './generalLedger';
import { journalPayload, openingPayload } from './journalDocs';

const BOOKS = 100;
let seed = 20270102;
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}
const int = (from: number, to: number) => from + Math.floor(random() * (to - from + 1));
const pick = <T>(list: readonly T[]): T => list[int(0, list.length - 1)];
const money = () => pick([1, 7, 13, 999, 1000, 55_000]) * int(1, 99_999);

const PARTNERS = ['Khách An', 'Khách Bình', 'NCC Cường', 'NCC Dũng', 'Cty Én'];
const DEBIT = ['1111', '1121', '131', '331', '1331', '1381', '1388', '141', '152', '155', '1561', '2112', '242', '1281', '2412', '3341', '3388'];
const CREDIT = ['131', '331', '2141', '2293', '2294', '3331', '3334', '3341', '335', '3382', '3383', '3387', '3388', '3411', '3521', '3531', '4112', '4118', '414', '418', '4211', '332'];
const RESULT = ['5111', '5112', '5211', '515', '632', '635', '6411', '6421', '711', '811', '82111', '8212', '621', '622', '6271'];
const ALL = [...new Set([...DEBIT, ...CREDIT, '4111', '4212', '419', ...RESULT])];
const BY_PARTNER = new Set(['131', '331', '1388', '141', '3388']);
const PRODUCTION = ['621', '622', '6271'];
/** Các TK có số dư hai bên theo từng TK cấp 2. */
const BY_LEVEL_2 = ['333', '334', '138', '338'];

interface Entry { debit: string; credit: string; amount: number; partner: string; date: string; status: string; entity: string }
interface Opening { account: string; partner: string; debit: number; credit: number }

function book(year: number): { opening: Opening[]; entries: Entry[]; period: { from: string; to: string } } {
  const opening: Opening[] = [];
  let net = 0;
  for (const account of DEBIT) {
    if (random() >= 0.6) continue;
    const debit = money();
    net += debit;
    opening.push({ account, partner: BY_PARTNER.has(account) ? pick(PARTNERS) : '', debit, credit: 0 });
  }
  for (const account of CREDIT) {
    if (random() >= 0.4) continue;
    const credit = Math.floor(money() / 3) + 1;
    net -= credit;
    opening.push({ account, partner: BY_PARTNER.has(account) ? pick(PARTNERS) : '', debit: 0, credit });
  }
  if (net > 0) opening.push({ account: '4111', partner: '', debit: 0, credit: net });
  if (net < 0) opening.push({ account: '1121', partner: '', debit: -net, credit: 0 });
  const entries: Entry[] = [];
  for (let n = int(5, 60); n > 0; n -= 1) {
    const [debit, credit] = [pick(ALL), pick(ALL)];
    if (debit === credit) continue;
    const day = `${year}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`;
    const partner = BY_PARTNER.has(debit) || BY_PARTNER.has(credit) ? pick(PARTNERS) : '';
    entries.push({ debit, credit, amount: money(), partner, date: day, status: random() < 0.8 ? 'APPROVED' : pick(['PENDING', 'REJECTED']), entity: random() < 0.9 ? 'MIG' : 'MVN' });
  }
  const [from, to] = pick([['01-01', '12-31'], ['01-01', '03-31'], ['04-01', '06-30'], ['07-01', '07-31']]);
  return { opening, entries, period: { from: `${year}-${from}`, to: `${year}-${to}` } };
}

function documents(input: ReturnType<typeof book>, year: number): StoredJournalDoc[] {
  const docs = [{ ...openingPayload({ entity: 'MIG', date: `${year}-01-01`, lines: input.opening, preparedBy: 'x' }), status: 'APPROVED' } as StoredJournalDoc];
  input.entries.forEach((e, n) => {
    if (e.debit.startsWith('11') || e.credit.startsWith('11')) {
      docs.push({ id: `exp-${n}`, code: `PC-${n}`, voucherKind: 'PHIEU_CHI', status: e.status, entity: e.entity, entryDate: e.date, amount: e.amount, debitAccount: e.debit, creditAccount: e.credit, recipient: e.partner });
      return;
    }
    const payload = journalPayload({ entity: e.entity as 'MIG', date: e.date, note: 'x', lines: [{ debitAccount: e.debit, creditAccount: e.credit, amount: e.amount, partner: e.partner }], preparedBy: 'x', now: 1000 + n });
    docs.push({ ...payload, status: e.status } as StoredJournalDoc);
  });
  return docs;
}

/** Số dư từng TK, từng đối tượng cộng thẳng từ chứng từ đã duyệt của MIG có ngày trong `take`. Dương là dư Nợ. */
function balances(input: ReturnType<typeof book>, take: (date: string) => boolean): Map<string, number> {
  const out = new Map<string, number>();
  const add = (account: string, partner: string, value: number) => {
    const key = `${account}|${BY_PARTNER.has(account) ? partner : ''}`;
    out.set(key, (out.get(key) || 0) + value);
  };
  for (const line of input.opening) add(line.account, line.partner, line.debit - line.credit);
  for (const e of input.entries) {
    if (e.status !== 'APPROVED' || e.entity !== 'MIG' || !take(e.date)) continue;
    add(e.debit, e.partner, e.amount);
    add(e.credit, e.partner, -e.amount);
  }
  return out;
}

const under = (key: string, prefixes: string[]) => prefixes.some((p) => key.startsWith(p));
const mixed = { rows: 0, reversed: 0 };

for (let n = 0; n < BOOKS; n += 1) {
  const year = n % 2 ? 2025 : 2026;
  const input = book(year);
  const { from, to } = input.period;
  const report = buildFinancialReport(documents(input, year), 'MIG', input.period, 'x');
  const at = (code: string) => report.balanceSheet.rows.find((r) => r.code === code)?.current;
  const diffs: string[] = [];
  const same = (label: string, got: number | undefined, want: number) => {
    if (got !== want && !(got === 0 && want === 0)) diffs.push(`${label}: báo cáo ${got}, đúng ${want}`);
  };

  // --- B01: [mã Thông tư 99, mã Thông tư 200, số đúng] ---
  const end = balances(input, (date) => date <= to);
  const debit = (...p: string[]) => [...end].reduce((s, [k, v]) => s + (under(k, p) && v > 0 ? v : 0), 0);
  const credit = (...p: string[]) => [...end].reduce((s, [k, v]) => s + (under(k, p) && v < 0 ? -v : 0), 0);
  const net = (...p: string[]) => [...end].reduce((s, [k, v]) => s - (under(k, p) ? v : 0), 0);
  const unclosed = [...end].reduce((s, [k, v]) => s - (/^[5-8]/.test(k) && !under(k, PRODUCTION) ? v : 0), 0);
  const b01: Array<[string, string, number]> = [
    ['111', '111', -net('111', '112')], ['123', '123', debit('128')], ['131', '131', debit('131')], ['132', '132', debit('331')],
    ['135', '136', debit('1388', '334', '338', '141')], ['136', '137', -credit('2293')], ['137', '139', debit('1381')],
    ['141', '141', debit('152', '155', '1561') - net(...PRODUCTION)], ['142', '149', -credit('2294')], ['162', '152', debit('133')], ['163', '153', debit('333')],
    ['222', '222', debit('211')], ['223', '223', -credit('2141')], ['252', '242', debit('241')], ['271', '261', debit('242')],
    ['311', '311', credit('331')], ['312', '312', credit('131')], ['314', '313', credit('333')], ['315', '314', credit('334')], ['316', '315', credit('335')],
    ['319', '318', credit('3387')], ['320', '319', credit('338', '138', '141') - credit('3387')], ['321', '320', credit('341')], ['322', '321', credit('352')], ['323', '322', credit('353')],
    ['411', '411', net('4111')], ['412', '412', net('4112')], ['414', '414', net('4118')], ['415', '415', -debit('419')], ['418', '418', net('414')], ['419', '420', net('418')],
    ['420a', '421a', net('4211')], ['420b', '421b', net('4212') + unclosed]
  ];
  if (year === 2026) b01.push(['313', '', credit('332')]);
  for (const [now, old, want] of b01) same(`B01 ${year === 2026 ? now : old}`, at(year === 2026 ? now : old), want);
  // Hai bên B01 lệch đúng bằng phần số dư đã nêu tên trong cảnh báo.
  const named = [...report.balanceSheet.reversed, ...report.balanceSheet.unmapped].reduce((s, item) => s + item.balance, 0);
  same('B01 tài sản - nguồn vốn', at(year === 2026 ? '280' : '270')! - at('440')!, -named);
  if (named) mixed.reversed += 1;

  // --- B02 ---
  const inPeriod = input.entries.filter((e) => e.status === 'APPROVED' && e.entity === 'MIG' && e.date >= from && e.date <= to);
  const gain = (...p: string[]) => inPeriod.reduce((s, e) => s + (under(e.credit, p) ? e.amount : 0) - (under(e.debit, p) ? e.amount : 0), 0);
  const r: Record<string, number> = { '10': gain('511', '521'), '11': -gain('632'), '25': -gain('641'), '26': -gain('642'), '31': gain('711'), '32': -gain('811'), '51': -gain('82111'), '52': -gain('8212') };
  const [income, cost] = year === 2026 ? ['22', '23'] : ['21', '22'];
  r[income] = gain('515');
  r[cost] = -gain('635');
  r['20'] = r['10'] - r['11'];
  r['30'] = r['20'] + r[income] - r[cost] - r['25'] - r['26'];
  r['40'] = r['31'] - r['32'];
  r['50'] = r['30'] + r['40'];
  r['60'] = r['50'] - r['51'] - r['52'];
  for (const [code, want] of Object.entries(r)) same(`B02 ${code}`, report.income.find((row) => row.code === code)?.current, want);

  // --- B03: tiền đầu kỳ, cuối kỳ ---
  const begin = balances(input, (date) => date < from);
  const cashOf = (map: Map<string, number>) => [...map].reduce((s, [k, v]) => s + (k.startsWith('11') ? v : 0), 0);
  same('B03 60', report.cashFlow.find((row) => row.code === '60')?.current, cashOf(begin));
  same('B03 70', report.cashFlow.find((row) => row.code === '70')?.current, cashOf(end));

  // --- Bảng cân đối số phát sinh: từng TK cấp 1, hai bên tách theo TK cấp 2 và đối tượng ---
  const sides = (map: Map<string, number>, head: string): [number, number] => {
    const parts = new Map<string, number>();
    for (const [key, value] of map) {
      if (!key.startsWith(head)) continue;
      const [account, partner] = key.split('|');
      const part = `${BY_LEVEL_2.includes(head) ? account.slice(0, 4) : head}|${partner}`;
      parts.set(part, (parts.get(part) || 0) + value);
    }
    const values = [...parts.values()];
    return [values.reduce((s, v) => s + Math.max(0, v), 0), values.reduce((s, v) => s + Math.max(0, -v), 0)];
  };
  for (const head of new Set(ALL.map((code) => code.slice(0, 3)))) {
    const row = report.trial.rows.find((item) => item.code === head);
    const want = [
      ...sides(begin, head),
      inPeriod.reduce((s, e) => s + (e.debit.startsWith(head) ? e.amount : 0), 0),
      inPeriod.reduce((s, e) => s + (e.credit.startsWith(head) ? e.amount : 0), 0),
      ...sides(end, head)
    ];
    const got = row ? [row.openingDebit, row.openingCredit, row.debit, row.credit, row.closingDebit, row.closingCredit] : [0, 0, 0, 0, 0, 0];
    want.forEach((value, i) => same(`Cân đối phát sinh TK ${head} cột ${i + 1}`, got[i], value));
    if (head === '338' && [...end].some(([k, v]) => k.startsWith('3388') && v) && [...end].some(([k, v]) => /^338[237]/.test(k) && v)) mixed.rows += 1;
  }
  const t = report.trial.totals;
  same('Cân đối phát sinh tổng đầu kỳ', t.openingDebit, t.openingCredit);
  same('Cân đối phát sinh tổng phát sinh', t.debit, t.credit);
  same('Cân đối phát sinh tổng cuối kỳ', t.closingDebit, t.closingCredit);
  assert.deepEqual(diffs, [], `sổ ${n} năm ${year}`);
  assert.ok(!report.issues.some((i) => i.code === 'TB_BALANCE' || i.code === 'TB_TURNOVER' || i.code === 'B03_DIFF'));
}
// Bộ ngẫu nhiên phải thật sự chạm các ca từng sai.
assert.ok(mixed.rows >= 20, `chỉ ${mixed.rows} sổ có cả 3388 và 3382/3383/3387`);
assert.ok(mixed.reversed >= 20 && mixed.reversed < BOOKS, `${mixed.reversed} sổ có TK dư ngược`);
console.log(`randomLedger.test: ok (${BOOKS} sổ, ${mixed.rows} sổ lẫn 3388 với 3382/3383/3387, ${mixed.reversed} sổ có TK dư ngược)`);
