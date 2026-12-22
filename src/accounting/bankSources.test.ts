import assert from 'node:assert/strict';
import { bankAccountLabel, cataloguePayload, parseBankAccounts, validateBankAccounts } from './bankCatalogue';
import { buildBankDetail, buildBankSummary } from './bankLedger';
import { accountNumberInName, bankBookSources, collectBankSources, selectableBanks } from './bankSources';
import { cashVoucherForExpense, cashVoucherForReceipt, voucherLine } from './cashVoucher';
import { addSubAccount, chartCataloguePayload, effectiveChartFor, setAccountActive, type CompanyChartAccount } from './chartCatalogue';
import { buildBalanceSheet, buildCashFlowStatement } from './financialStatements';
import { buildGeneralLedger, buildTrialBalance, computeBalances, netOf } from './generalLedger';
import { defaultAccounts, resolvePosting } from './posting';
import type { BankAccountRecord, BankSource, CompanyEntity, LedgerEntry, VoucherKind } from './types';
import { buildAdvanceCashOut } from '../utils/advances';
import { pickReceiptContract, receiptContractChoices } from '../utils/receiptContracts';

const TRANSFER = 'Chuyển khoản Ngân hàng' as const;
const TCB_NAME = 'Ngân hàng Techcombank, Chi nhánh Đông Đô_19038705262622';
const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };
const audit = { at: '2026-12-01T00:00:00.000Z', by: 'Kế toán trưởng' };

function chartRows(...items: Array<[code: string, name: string, parent: string]>): CompanyChartAccount[] {
  let rows: CompanyChartAccount[] = [];
  for (const [code, name, parent] of items) {
    const added = addSubAccount(rows, { code, name, parent }, audit);
    assert.ok(added.ok, added.ok ? '' : added.error);
    rows = added.rows;
  }
  return rows;
}
const chartDoc = (entity: CompanyEntity, rows: CompanyChartAccount[]) => chartCataloguePayload(entity, rows) as unknown as LedgerEntry;
const bankDoc = (entity: CompanyEntity, rows: BankAccountRecord[]) => cataloguePayload(entity, rows) as unknown as LedgerEntry;
const record = (patch: Partial<BankAccountRecord>): BankAccountRecord => ({
  id: 'ba-1',
  bank: 'MB',
  accountNumber: '0123456789',
  currency: 'VND',
  ledgerAccount: '1121',
  openingBalance: 0,
  openingDate: '2026-01-01',
  entity: 'MIG',
  ...patch
});

function resolve(entries: LedgerEntry[], voucherKind: VoucherKind, bankAccountId: string, moneyCode?: string) {
  const banks = collectBankSources(entries, 'MIG');
  const bank = banks.find((item) => item.id === bankAccountId);
  const accounts = defaultAccounts({ voucherKind, method: TRANSFER, currency: 'VND', bankLedgerAccount: moneyCode || bank?.ledgerAccount });
  return resolvePosting({
    draft: { currency: 'VND', exchangeRate: 1, originalAmount: 0, bankAccountId, manualAccounts: Boolean(moneyCode), ...accounts },
    method: TRANSFER,
    vndAmount: 1_000_000,
    amountLocked: false,
    banks,
    voucherKind,
    accounts: effectiveChartFor(entries, 'MIG')
  });
}

// Số tài khoản trong tên
assert.equal(accountNumberInName(TCB_NAME), '19038705262622');
assert.equal(accountNumberInName('TCB - 1903 8705 2626 22 (VND)'), '19038705262622');
assert.equal(accountNumberInName('MB chi nhánh 5'), '');
assert.equal(accountNumberInName('Tiền gửi năm 2026'), '');

// GY-0025: chỉ khai 11211 ở Hệ thống tài khoản
const onlyChart = [chartDoc('MIG', chartRows(['11211', TCB_NAME, '1121'], ['11221', 'Techcombank USD 19038705262999', '1122'], ['11231', 'Vàng gửi', '1123']))];
const sources = collectBankSources(onlyChart, 'MIG');
assert.deepEqual(sources.map((item) => [item.ledgerAccount, item.currency, item.accountNumber]), [
  ['11211', 'VND', '19038705262622'],
  ['11221', 'USD', '19038705262999']
]);
assert.equal(sources[0].bank, 'Ngân hàng Techcombank, Chi nhánh Đông Đô');
assert.equal(bankAccountLabel(sources[0]), 'MIG · Ngân hàng Techcombank, Chi nhánh Đông Đô · 19038705262622 · VND');
assert.deepEqual(selectableBanks(sources, 'VND').map((item) => item.id), ['coa-MIG-11211']);
assert.equal(collectBankSources(onlyChart, 'MVN').length, 0, 'mã con của pháp nhân khác không lẫn sang');

const receipt = resolve(onlyChart, 'PHIEU_THU', 'coa-MIG-11211');
assert.ok(receipt.ok);
assert.deepEqual([receipt.posting.debitAccount, receipt.posting.creditAccount, receipt.posting.bankAccountId], ['11211', '131', 'coa-MIG-11211']);
const expense = resolve(onlyChart, 'PHIEU_CHI', 'coa-MIG-11211');
assert.ok(expense.ok);
assert.equal(expense.posting.creditAccount, '11211');
assert.equal(resolve(onlyChart, 'PHIEU_CHI', 'coa-MIG-11211', '1121').ok, false, 'dòng mã con phải ghi đúng mã con');
assert.equal(resolve(onlyChart, 'PHIEU_CHI', '').ok, false);

// Cùng số tài khoản ở hai nơi: một dòng, tự điền mã con, phiếu cũ ghi 1121 vẫn hợp lệ
const tcb = record({ id: 'ba-tcb', bank: 'TCB', accountNumber: '19038705262622', openingBalance: 5_000_000, openingDate: '2026-12-01' });
const mb = record({ id: 'ba-mb' });
const both = [chartDoc('MIG', chartRows(['11211', TCB_NAME, '1121'], ['11212', 'Tiền gửi khác', '1121'])), bankDoc('MIG', [tcb, mb])];
const merged = collectBankSources(both, 'MIG');
assert.equal(merged.length, 3);
const mergedTcb = merged.find((item) => item.id === 'ba-tcb')!;
assert.equal(mergedTcb.ledgerAccount, '11211');
assert.equal(resolve(both, 'PHIEU_THU', 'ba-tcb', '1121').ok, true);
assert.equal(resolve(both, 'PHIEU_THU', 'ba-mb').ok, true);
const byHand = resolve(both, 'PHIEU_THU', 'ba-mb', '11212');
assert.ok(byHand.ok, 'chọn tay mã con của đúng 1121');
const wrongBank = resolve(both, 'PHIEU_THU', 'ba-mb', '11211');
assert.equal(wrongBank.ok, false, 'mã con của số tài khoản khác');
assert.equal(resolve(both, 'PHIEU_THU', 'ba-mb', '1122').ok, false);
const viaAlias = resolve(both, 'PHIEU_THU', 'coa-MIG-11211', '11211');
assert.ok(viaAlias.ok);
assert.equal(viaAlias.posting.bankAccountId, 'ba-tcb', 'phiếu ghi trước khi khai Sổ tiền gửi vẫn nhận ra tài khoản');

// Chỉ có danh mục: như cũ
assert.deepEqual(
  collectBankSources([bankDoc('MIG', [mb])], 'MIG').map((item) => [item.id, item.ledgerAccount]),
  [['ba-mb', '1121']]
);

// Mã con đã ngừng hoặc còn cấp dưới thì không cho chọn mới, phiếu cũ vẫn đọc được
const stopped = setAccountActive(chartRows(['11211', TCB_NAME, '1121']), '11211', false, audit);
assert.ok(stopped.ok);
const stoppedEntries = [chartDoc('MIG', stopped.rows)];
assert.equal(selectableBanks(collectBankSources(stoppedEntries, 'MIG'), 'VND').length, 0);
assert.equal(selectableBanks(collectBankSources(stoppedEntries, 'MIG'), 'VND', 'coa-MIG-11211').length, 1);
assert.equal(bankBookSources(stoppedEntries, 'MIG').length, 0);
const nested = [chartDoc('MIG', chartRows(['11211', 'Techcombank', '1121'], ['112111', TCB_NAME, '11211']))];
assert.deepEqual(selectableBanks(collectBankSources(nested, 'MIG'), 'VND').map((item) => item.ledgerAccount), ['112111']);

// Sổ, bản in, báo cáo: đầu kỳ 1121 + 11211, thu 30, chi 20, chuyển nội bộ 11211 -> 11212 là 7
const M = 1_000_000;
const voucher = (patch: Partial<LedgerEntry>): LedgerEntry => ({
  entity: 'MIG',
  status: 'APPROVED',
  currency: 'VND',
  method: TRANSFER,
  entryDate: '2026-12-10',
  date: '10/12/2026',
  bankAccountId: 'coa-MIG-11211',
  ...patch
});
const book: LedgerEntry[] = [
  chartDoc('MIG', chartRows(['11211', TCB_NAME, '1121'], ['11212', 'MB Bank 0123456789', '1121'])),
  {
    id: 'opening-balance-MIG',
    kind: 'OPENING_BALANCE',
    entity: 'MIG',
    status: 'APPROVED',
    entryDate: '2026-12-01',
    lines: [
      { account: '1121', debit: 100 * M, credit: 0 },
      { account: '11211', debit: 5 * M, credit: 0 },
      { account: '4111', debit: 0, credit: 105 * M }
    ]
  } as LedgerEntry,
  voucher({ id: 'ptj-PT-1', code: 'PT-1', voucherKind: 'PHIEU_THU', receiptConfirmed: true, amount: 30 * M, originalAmount: 30 * M, debitAccount: '11211', creditAccount: '131', partnerName: 'Khách A' }),
  voucher({ id: 'exp-1', code: 'PC-1', voucherKind: 'PHIEU_CHI', amount: 60 * M, originalAmount: 60 * M, debitAccount: '331', creditAccount: '11211', recipient: 'NCC X' }),
  voucher({ id: 'exp-2', code: 'PC-2', voucherKind: 'PHIEU_CHI', amount: 7 * M, originalAmount: 7 * M, debitAccount: '11212', creditAccount: '11211', recipient: 'Chuyển nội bộ' }),
  voucher({ id: 'exp-3', code: 'PC-3', voucherKind: 'PHIEU_CHI', status: 'PENDING', amount: 9 * M, originalAmount: 9 * M, debitAccount: '331', creditAccount: '11211' })
];
const books = bankBookSources(book, 'MIG');
const tcbBook = buildBankDetail(books.find((item) => item.ledgerAccount === '11211')!, book, DECEMBER);
assert.deepEqual([tcbBook.opening, tcbBook.periodDebit, tcbBook.periodCredit, tcbBook.closing], [5 * M, 30 * M, 67 * M, -32 * M]);
const mbBook = buildBankDetail(books.find((item) => item.ledgerAccount === '11212')!, book, DECEMBER);
assert.deepEqual([mbBook.periodDebit, mbBook.periodCredit], [7 * M, 0], 'bên nhận của phiếu chuyển nội bộ');

const ledger = buildGeneralLedger(book, 'MIG');
const balances = computeBalances(ledger, DECEMBER);
const cash = netOf(balances, ['112']);
assert.equal(cash, 75 * M, '105 + 30 - 60');
const summary = buildBankSummary(books, book, DECEMBER, 'MIG').byCurrency[0];
assert.equal(summary.closing, cash - 100 * M, 'sổ tiền gửi khớp sổ cái, trừ phần đầu kỳ còn để ở 1121');
const trial = buildTrialBalance(balances);
assert.equal(trial.rows.find((row) => row.code === '112')?.closingDebit, cash);
assert.ok(trial.balanced.closing && trial.balanced.turnover);
const sheet = buildBalanceSheet(ledger, DECEMBER);
assert.equal(sheet.rows.find((row) => row.code === '111')?.current, cash, 'mã 111 không bỏ phần âm của 11211');
assert.equal(sheet.difference.current, 0);
assert.equal(buildCashFlowStatement(ledger, DECEMBER).rows.find((row) => row.code === '70')?.current, cash);

const paper = cashVoucherForExpense({ ...(book[3] as object), code: 'PC-1', date: '10/12/2026', amount: 60 * M }, book);
assert.equal(paper.posting.creditAccount, '11211');
assert.equal(paper.posting.creditName, TCB_NAME);
assert.equal(voucherLine(paper, 'Tài khoản ngân hàng'), 'Ngân hàng Techcombank, Chi nhánh Đông Đô · 19038705262622 · VND · TK 11211');
const receiptPaper = cashVoucherForReceipt({ code: 'PT-1', date: '10/12/2026', entity: 'MIG', amount: 30 * M, method: TRANSFER }, book);
assert.equal(receiptPaper.posting.debitAccount, '11211');
assert.match(voucherLine(receiptPaper, 'Tài khoản ngân hàng'), /19038705262622 · VND · TK 11211$/);
const oldPaper = cashVoucherForExpense(
  { code: 'PC-0', entity: 'MIG', amount: 1, method: TRANSFER, debitAccount: '331', creditAccount: '1121', bankAccountId: 'ba-tcb' },
  both
);
assert.match(voucherLine(oldPaper, 'Tài khoản ngân hàng'), /TK 1121$/, 'phiếu cũ in đúng TK đã ghi');

// Chọn tay mã con chưa có số: chỉ lên sổ của ngân hàng đã chọn, không lên hai sổ
const handEntry = voucher({ id: 'exp-h', code: 'PC-H', voucherKind: 'PHIEU_CHI', amount: M, originalAmount: M, debitAccount: '331', creditAccount: '11212', bankAccountId: 'ba-mb' });
const handBooks = buildBankSummary(bankBookSources([...both, handEntry], 'MIG'), [...both, handEntry], DECEMBER, 'MIG').byCurrency[0];
assert.equal(handBooks.credit, M);

// Chuyển nội bộ, bên nhận ghi ở mã gốc 1121
const transfer = (patch: Partial<LedgerEntry>) =>
  voucher({ id: 'exp-t', code: 'PC-T', voucherKind: 'PHIEU_CHI', amount: 4 * M, originalAmount: 4 * M, debitAccount: '1121', creditAccount: '11211', bankAccountId: 'ba-tcb', ...patch });
const closingOf = (docs: LedgerEntry[], id: string) => {
  const banks = collectBankSources(docs, 'MIG');
  const book = buildBankDetail(banks.find((item) => item.id === id)!, docs, DECEMBER, banks);
  return [book.periodDebit, book.periodCredit];
};
const unassignedOf = (docs: LedgerEntry[]) =>
  buildBankSummary(bankBookSources(docs, 'MIG'), docs, DECEMBER, 'MIG', collectBankSources(docs, 'MIG')).unassigned.map((line) => [line.voucherNo, line.side, line.code, line.amount]);
const tcbChart = chartDoc('MIG', chartRows(['11211', TCB_NAME, '1121']));
const oneRoot = [tcbChart, bankDoc('MIG', [tcb, mb]), transfer({})];
assert.deepEqual(closingOf(oneRoot, 'ba-tcb'), [0, 4 * M]);
assert.deepEqual(closingOf(oneRoot, 'ba-mb'), [4 * M, 0], 'chỉ MB ghi mã gốc thì MB nhận');
assert.deepEqual(unassignedOf(oneRoot), []);

const twoRoots = [tcbChart, bankDoc('MIG', [tcb, mb, record({ id: 'ba-acb', bank: 'ACB', accountNumber: '777888' })]), transfer({})];
assert.deepEqual(closingOf(twoRoots, 'ba-tcb'), [0, 4 * M]);
assert.deepEqual(closingOf(twoRoots, 'ba-mb'), [0, 0], 'hai tài khoản cùng ghi mã gốc thì không đoán');
assert.deepEqual(closingOf(twoRoots, 'ba-acb'), [0, 0]);
assert.deepEqual(unassignedOf(twoRoots), [['PC-T', 'Nợ', '1121', 4 * M]]);
assert.deepEqual(unassignedOf([...twoRoots.slice(0, 2), transfer({ status: 'PENDING' })]), [], 'chưa duyệt thì chưa vào sổ cái');
assert.deepEqual(unassignedOf([...twoRoots.slice(0, 2), transfer({ entryDate: '2026-11-30', date: '' })]).length, 1, 'kỳ trước vẫn báo');
assert.deepEqual(unassignedOf([...twoRoots.slice(0, 2), transfer({ entryDate: '2027-01-02', date: '' })]), []);

// Mã con đã ngừng, không có sổ riêng, vẫn được tính khi xét chủ của 1121: còn hai tài khoản thì không đoán
const idle = setAccountActive(chartRows(['11211', TCB_NAME, '1121'], ['11212', 'MB cũ 0123456789', '1121']), '11212', false, audit);
assert.ok(idle.ok);
const hidden = [chartDoc('MIG', idle.rows), bankDoc('MIG', [tcb]), transfer({ bankAccountId: 'ba-la' })];
assert.equal(bankBookSources(hidden, 'MIG').length, 1);
assert.deepEqual(closingOf(hidden, 'ba-tcb'), [0, 0]);
assert.deepEqual(unassignedOf(hidden).length, 2);

// Pháp nhân khác không làm rối, chuyển sang tài khoản USD thì báo vì phiếu không có số USD
const mvnMb = record({ id: 'ba-mvn', entity: 'MVN' });
assert.deepEqual(unassignedOf([...oneRoot, bankDoc('MVN', [mvnMb])]), []);
const usd = record({ id: 'ba-usd', accountNumber: '555666', currency: 'USD', ledgerAccount: '1122' });
assert.deepEqual(unassignedOf([bankDoc('MIG', [mb, usd]), transfer({ debitAccount: '1122', creditAccount: '1121', bankAccountId: 'ba-mb' })]), [
  ['PC-T', 'Nợ', '1122', 4 * M]
]);
// Phiếu cũ không gắn ngân hàng: không gán bừa, chỉ báo
assert.deepEqual(unassignedOf([bankDoc('MIG', [mb]), transfer({ debitAccount: '331', creditAccount: '1121', bankAccountId: '' })]), [['PC-T', 'Có', '1121', 4 * M]]);

// Cả hai bên cùng một tài khoản: chuyển 1121 sang 11211 của chính nó không làm đổi số dư
for (const [debitAccount, creditAccount] of [['11211', '1121'], ['1121', '11211']]) {
  const own = [tcbChart, bankDoc('MIG', [tcb]), transfer({ debitAccount, creditAccount })];
  assert.deepEqual(closingOf(own, 'ba-tcb'), [0, 0]);
  assert.deepEqual(unassignedOf(own), []);
}
assert.deepEqual(closingOf([tcbChart, bankDoc('MIG', [tcb, mb]), transfer({ debitAccount: '11211', creditAccount: '1121' })], 'ba-tcb'), [0, 0]);

// Tạm ứng chi bằng mã con
const advance = buildAdvanceCashOut({
  state: { stage: 'CHO_CHI', payoutPending: 0, approvedAmount: M, advanceId: 'TU-1', request: { entity: 'MIG', requester: 'A' } } as never,
  role: 'PAYOUT',
  method: TRANSFER,
  bankAccountId: 'coa-MIG-11211',
  banks: sources,
  accounts: effectiveChartFor(onlyChart, 'MIG'),
  today: '2026-12-10',
  todayVi: '10/12/2026'
});
assert.ok(advance.ok);
assert.equal(advance.value.creditAccount, '11211');

// Thêm ngân hàng khác vào danh mục
const more = parseBankAccounts([record({ id: 'v', bank: 'VCB' }), record({ id: 'b', bank: 'BIDV', accountNumber: '999999' }), { ...record({ id: 'x' }), bank: 'LẠ' }], 'MIG');
assert.deepEqual(more.map((item) => item.bank), ['VCB', 'BIDV']);
assert.equal(validateBankAccounts(more), null);

// Danh sách hợp đồng của phiếu thu
const contracts = [{ id: 'a', entity: 'MVN' }, { id: 'b', entity: 'MIG' }, { id: 'c', entity: 'MIG' }];
assert.deepEqual(receiptContractChoices(contracts, 'ALL').length, 3);
assert.deepEqual(receiptContractChoices(contracts, 'MIG').map((item) => item.id), ['b', 'c']);
assert.equal(pickReceiptContract(receiptContractChoices(contracts, 'MIG'), '')?.id, 'b');
assert.equal(pickReceiptContract(receiptContractChoices(contracts, 'MIG', 'a'), 'a')?.id, 'a', 'bản nháp cũ giữ đúng hợp đồng');
assert.equal(pickReceiptContract(receiptContractChoices(contracts, 'MSG'), 'a'), undefined);
assert.deepEqual(receiptContractChoices([{ id: 'cu' }, ...contracts], 'MIG').map((item) => item.id), ['cu', 'b', 'c'], 'hợp đồng cũ thiếu pháp nhân là của MIG');
assert.equal(receiptContractChoices([{ id: 'cu' }], 'MVN').length, 0);

const _typed: BankSource = tcb;
void _typed;
console.log('bankSources.test.ts ok');
