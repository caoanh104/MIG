import assert from 'node:assert/strict';
import { CHART_OF_ACCOUNTS, chartAccount, isChartAccount } from './chartOfAccounts';
import { cataloguePayload, changedCatalogueEntities, collectBankAccounts, parseBankAccounts, resolveCatalogueId, validateBankAccounts } from './bankCatalogue';
import { annotateReceiptJournals, buildBankDetail, buildBankSummary, firstNegativeBalance, periodBounds } from './bankLedger';
import { buildDetailXlsx, buildSummaryXlsx } from './bankLedgerExport';
import { canRevisePostedLines, defaultAccounts, isOperatingExpense, moneySnapshot, resolvePosting } from './posting';
import { operatingCostTotal } from '../utils/financeReceipt';
import type { BankAccountRecord, LedgerEntry } from './types';

const codes = CHART_OF_ACCOUNTS.map((account) => account.code);
assert.equal(new Set(codes).size, codes.length, 'mã tài khoản không trùng');
for (const account of CHART_OF_ACCOUNTS) {
  assert.ok(account.level === 1 || account.level === 2);
  assert.ok(account.code.length === 3 || account.code.length === 4);
  if (account.level === 2) {
    assert.equal(account.parent, account.code.slice(0, 3));
    assert.equal(chartAccount(account.parent || '')?.level, 1);
  }
}
assert.equal(chartAccount('1121')?.name, 'Tiền Việt Nam');
assert.equal(chartAccount('1122')?.name, 'Ngoại tệ');
assert.equal(chartAccount('131')?.name, 'Phải thu của khách hàng');
assert.equal(isChartAccount('1111'), true);
assert.equal(isChartAccount('11211'), false);

assert.deepEqual(
  defaultAccounts({ voucherKind: 'PHIEU_THU', method: 'Chuyển khoản Ngân hàng', currency: 'VND' }),
  { debitAccount: '1121', creditAccount: '131' }
);
assert.deepEqual(
  defaultAccounts({ voucherKind: 'PHIEU_THU', method: 'Chuyển khoản Ngân hàng', currency: 'USD' }),
  { debitAccount: '1122', creditAccount: '131' }
);
assert.deepEqual(
  defaultAccounts({
    voucherKind: 'PHIEU_THU',
    method: 'Chuyển khoản Ngân hàng',
    currency: 'USD',
    bankLedgerAccount: '1122'
  }),
  { debitAccount: '1122', creditAccount: '131' }
);
assert.deepEqual(
  defaultAccounts({ voucherKind: 'PHIEU_THU', method: 'Tiền mặt', currency: 'VND' }),
  { debitAccount: '1111', creditAccount: '131' }
);
assert.deepEqual(
  defaultAccounts({ voucherKind: 'PHIEU_CHI', method: 'Chuyển khoản Ngân hàng', currency: 'VND', category: 'Lương & Phúc lợi' }),
  { debitAccount: '334', creditAccount: '1121' }
);
assert.deepEqual(
  defaultAccounts({ voucherKind: 'PHIEU_CHI', method: 'Chuyển khoản Ngân hàng', currency: 'VND', category: 'Mua linh kiện & BOM' }),
  { debitAccount: '331', creditAccount: '1121' }
);
assert.deepEqual(
  defaultAccounts({ voucherKind: 'PHIEU_CHI', method: 'Bù trừ công nợ', currency: 'VND', category: 'Mua linh kiện & BOM' }),
  { debitAccount: '331', creditAccount: '131' }
);
assert.deepEqual(
  defaultAccounts({ voucherKind: 'PHIEU_CHI', method: 'Bù trừ công nợ', currency: 'VND', category: 'Lương & Phúc lợi' }),
  { debitAccount: '334', creditAccount: '331' }
);

const mb: BankAccountRecord = {
  id: 'mb-vnd',
  bank: 'MB',
  accountNumber: '0123456789',
  currency: 'VND',
  ledgerAccount: '1121',
  openingBalance: 1_000_000,
  openingDate: '2026-01-01',
  entity: 'MVN'
};
const tcbUsd: BankAccountRecord = {
  id: 'tcb-usd',
  bank: 'TCB',
  accountNumber: '99887766',
  currency: 'USD',
  ledgerAccount: '1122',
  openingBalance: 500,
  openingDate: '2026-01-01',
  entity: 'MVN'
};

const resolved = resolvePosting({
  draft: {
    currency: 'VND',
    exchangeRate: 1,
    originalAmount: 0,
    debitAccount: '1121',
    creditAccount: '131',
    bankAccountId: 'mb-vnd',
    manualAccounts: false
  },
  method: 'Chuyển khoản Ngân hàng',
  vndAmount: 200_000,
  amountLocked: false,
  banks: [mb],
  voucherKind: 'PHIEU_THU'
});
assert.equal(resolved.ok, true);

const usd = resolvePosting({
  draft: {
    currency: 'USD',
    exchangeRate: 25000,
    originalAmount: 10.5,
    debitAccount: '1122',
    creditAccount: '131',
    bankAccountId: 'tcb-usd',
    manualAccounts: false
  },
  method: 'Chuyển khoản Ngân hàng',
  vndAmount: 0,
  amountLocked: false,
  banks: [tcbUsd],
  voucherKind: 'PHIEU_THU'
});
assert.equal(usd.ok, true);
if (usd.ok) assert.equal(usd.posting.amountVnd, 262_500);

const lockedUsd = resolvePosting({
  draft: {
    currency: 'USD',
    exchangeRate: 26_000,
    originalAmount: 99,
    debitAccount: '1122',
    creditAccount: '131',
    bankAccountId: 'tcb-usd',
    manualAccounts: true
  },
  method: 'Chuyển khoản Ngân hàng',
  vndAmount: 262_500,
  amountLocked: true,
  lockedMoney: moneySnapshot({ currency: 'USD', originalAmount: 10.5, exchangeRate: 25_000 }, 262_500),
  banks: [tcbUsd],
  voucherKind: 'PHIEU_THU'
});
assert.equal(lockedUsd.ok, true);
if (lockedUsd.ok) {
  assert.equal(lockedUsd.posting.originalAmount, 10.5);
  assert.equal(lockedUsd.posting.exchangeRate, 25_000);
  assert.equal(lockedUsd.posting.amountVnd, 262_500);
  assert.equal(lockedUsd.posting.currency, 'USD');
}

const restoredUsd = resolvePosting({
  draft: {
    currency: 'USD',
    exchangeRate: 25_000,
    originalAmount: 10.5,
    debitAccount: '1122',
    creditAccount: '131',
    bankAccountId: 'tcb-usd',
    manualAccounts: true
  },
  method: 'Chuyển khoản Ngân hàng',
  vndAmount: 262_500,
  amountLocked: true,
  banks: [tcbUsd],
  voucherKind: 'PHIEU_THU'
});
assert.equal(restoredUsd.ok, true);
if (restoredUsd.ok) {
  assert.equal(restoredUsd.posting.currency, 'USD');
  assert.equal(restoredUsd.posting.originalAmount, 10.5);
  assert.equal(restoredUsd.posting.amountVnd, 262_500);
}
const mismatchedUsd = resolvePosting({
  draft: {
    currency: 'USD',
    exchangeRate: 25_000,
    originalAmount: 99,
    debitAccount: '1122',
    creditAccount: '131',
    bankAccountId: 'tcb-usd',
    manualAccounts: true
  },
  method: 'Chuyển khoản Ngân hàng',
  vndAmount: 262_500,
  amountLocked: true,
  banks: [tcbUsd],
  voucherKind: 'PHIEU_THU'
});
assert.equal(mismatchedUsd.ok, false);

const cashWithStaleBank = resolvePosting({
  draft: {
    currency: 'VND',
    exchangeRate: 1,
    originalAmount: 100_000,
    debitAccount: '1111',
    creditAccount: '131',
    bankAccountId: 'mb-vnd',
    manualAccounts: true
  },
  method: 'Tiền mặt',
  vndAmount: 100_000,
  amountLocked: false,
  banks: [mb],
  voucherKind: 'PHIEU_THU'
});
assert.equal(cashWithStaleBank.ok, true);
if (cashWithStaleBank.ok) assert.equal(cashWithStaleBank.posting.bankAccountId, '');

function entry(partial: LedgerEntry): LedgerEntry {
  if (
    partial.voucherKind === 'PHIEU_THU' &&
    partial.receiptConfirmed === undefined &&
    partial.status !== 'PENDING' &&
    partial.status !== 'REJECTED' &&
    partial.status !== 'APPROVED'
  ) {
    return { ...partial, receiptConfirmed: true };
  }
  return partial;
}

const entries: LedgerEntry[] = [
  entry({
    id: 'old',
    code: 'PT-OLD',
    voucherKind: 'PHIEU_THU',
    entryDate: '2025-12-15',
    amount: 9_000_000,
    originalAmount: 9_000_000,
    currency: 'VND',
    debitAccount: '1121',
    creditAccount: '131',
    bankAccountId: 'mb-vnd',
    entity: 'MVN',
    note: 'Trước ngày đầu kỳ'
  }),
  entry({
    id: 'jan',
    code: 'PT-JAN',
    voucherKind: 'PHIEU_THU',
    entryDate: '2026-01-20',
    amount: 200_000,
    originalAmount: 200_000,
    currency: 'VND',
    debitAccount: '1121',
    creditAccount: '131',
    bankAccountId: 'mb-vnd',
    entity: 'MVN',
    note: 'Thu khách hàng'
  }),
  entry({
    id: 'feb-out',
    code: 'PC-FEB',
    voucherKind: 'PHIEU_CHI',
    date: '05/02/2026',
    amount: 50_000,
    originalAmount: 50_000,
    currency: 'VND',
    debitAccount: '331',
    creditAccount: '1121',
    bankAccountId: 'mb-vnd',
    entity: 'MVN',
    note: 'Trả nhà cung cấp'
  }),
  entry({
    id: 'mar',
    code: 'PT-MAR',
    voucherKind: 'PHIEU_THU',
    entryDate: '2026-03-02',
    amount: 10_000,
    currency: 'VND',
    debitAccount: '1121',
    creditAccount: '131',
    bankAccountId: 'mb-vnd',
    entity: 'MVN',
    note: 'Sau kỳ'
  }),
  entry({
    id: 'cash',
    code: 'PT-CASH',
    voucherKind: 'PHIEU_THU',
    entryDate: '2026-02-10',
    amount: 70_000,
    currency: 'VND',
    debitAccount: '1111',
    creditAccount: '131',
    bankAccountId: '',
    entity: 'MVN',
    note: 'Tiền mặt'
  }),
  entry({
    id: 'wrong-entity',
    code: 'PT-MIG',
    voucherKind: 'PHIEU_THU',
    entryDate: '2026-02-11',
    amount: 80_000,
    currency: 'VND',
    debitAccount: '1121',
    creditAccount: '131',
    bankAccountId: 'mb-vnd',
    entity: 'MIG',
    note: 'Sai pháp nhân'
  }),
  entry({
    id: 'usd-in',
    code: 'PT-USD',
    voucherKind: 'PHIEU_THU',
    entryDate: '2026-02-08',
    amount: 250_000,
    originalAmount: 10,
    currency: 'USD',
    exchangeRate: 25000,
    debitAccount: '1122',
    creditAccount: '131',
    bankAccountId: 'tcb-usd',
    entity: 'MVN',
    note: 'Thu USD'
  }),
  entry({
    id: 'usd-out',
    code: 'PC-USD',
    voucherKind: 'PHIEU_CHI',
    entryDate: '2026-02-18',
    amount: 125_000,
    originalAmount: 5.25,
    currency: 'USD',
    debitAccount: '331',
    creditAccount: '1122',
    bankAccountId: 'tcb-usd',
    entity: 'MVN',
    note: 'Chi USD'
  }),
  cataloguePayload('MVN', [mb, tcbUsd])
];

assert.equal(isOperatingExpense(entries[1]), false);
assert.equal(isOperatingExpense({ id: 'exp-1', voucherKind: 'PHIEU_CHI' }), true);
assert.equal(canRevisePostedLines(true, false), false);
assert.equal(canRevisePostedLines(true, true), true);
assert.equal(canRevisePostedLines(false, false), true);
assert.equal(isOperatingExpense(cataloguePayload('MVN', [])), false);

const february = periodBounds({ mode: 'month', year: 2026, month: 2, quarter: 1, customFrom: '', customTo: '' });
assert.deepEqual(february, { from: '2026-02-01', to: '2026-02-28' });
assert.deepEqual(periodBounds({ mode: 'month', year: 2024, month: 2, quarter: 1, customFrom: '', customTo: '' }), {
  from: '2024-02-01',
  to: '2024-02-29'
});
assert.deepEqual(periodBounds({ mode: 'quarter', year: 2026, month: 1, quarter: 2, customFrom: '', customTo: '' }), {
  from: '2026-04-01',
  to: '2026-06-30'
});
assert.deepEqual(periodBounds({ mode: 'year', year: 2026, month: 1, quarter: 1, customFrom: '', customTo: '' }), {
  from: '2026-01-01',
  to: '2026-12-31'
});
assert.deepEqual(
  periodBounds({ mode: 'custom', year: 2026, month: 1, quarter: 1, customFrom: '2026-02-20', customTo: '2026-02-01' }),
  { from: '2026-02-01', to: '2026-02-20' }
);
assert.equal(periodBounds({ mode: 'custom', year: 2026, month: 1, quarter: 1, customFrom: '', customTo: '2026-02-01' }), null);

const detail = buildBankDetail(mb, entries, february!);
assert.equal(detail.opening, 1_200_000);
assert.equal(detail.lines.length, 1);
assert.equal(detail.lines[0].voucherNo, 'PC-FEB');
assert.equal(detail.lines[0].contraAccount.startsWith('331'), true);
assert.equal(detail.lines[0].debit, 0);
assert.equal(detail.lines[0].credit, 50_000);
assert.equal(detail.lines[0].balance, 1_150_000);
assert.equal(detail.periodDebit, 0);
assert.equal(detail.periodCredit, 50_000);
assert.equal(detail.closing, 1_150_000);

const january = buildBankDetail(mb, entries, { from: '2026-01-01', to: '2026-01-31' });
assert.equal(january.opening, 1_000_000);
assert.equal(january.periodDebit, 200_000);
assert.equal(january.closing, 1_200_000);
assert.equal(january.lines[0].balance, 1_200_000);

const overdrawn = buildBankDetail(
  { ...mb, openingBalance: 100 },
  [
    entry({
      id: 'out',
      code: 'PC-1',
      voucherKind: 'PHIEU_CHI',
      entryDate: '2026-02-02',
      amount: 150,
      currency: 'VND',
      debitAccount: '331',
      creditAccount: '1121',
      bankAccountId: 'mb-vnd',
      entity: 'MVN'
    })
  ],
  february!
);
assert.equal(overdrawn.closing, -50);

const usdDetail = buildBankDetail(tcbUsd, entries, february!);
assert.equal(usdDetail.opening, 500);
assert.equal(usdDetail.periodDebit, 10);
assert.equal(usdDetail.periodCredit, 5.25);
assert.equal(usdDetail.closing, 504.75);
assert.equal(usdDetail.lines[0].balance, 510);
assert.equal(usdDetail.lines[1].balance, 504.75);

const midOpen = buildBankDetail(
  { ...mb, openingDate: '2026-02-10', openingBalance: 40 },
  entries,
  february!
);
assert.equal(midOpen.opening, 0);
assert.equal(midOpen.lines.length, 1);
assert.equal(midOpen.lines[0].description, 'Số dư đầu kỳ tài khoản');
assert.equal(midOpen.lines[0].debit, 40);
assert.equal(midOpen.periodDebit, 0);
assert.equal(midOpen.closing, 40);

const beforeOpen = buildBankDetail(
  { ...mb, openingDate: '2026-03-01', openingBalance: 1_000_000 },
  entries,
  february!
);
assert.equal(beforeOpen.opening, 0);
assert.equal(beforeOpen.closing, 0);
assert.equal(beforeOpen.lines.length, 0);

const pendingBook = buildBankDetail(
  mb,
  [
    ...entries,
    entry({
      id: 'pending',
      code: 'PT-WAIT',
      voucherKind: 'PHIEU_THU',
      status: 'PENDING',
      entryDate: '2026-02-12',
      amount: 999_000,
      currency: 'VND',
      debitAccount: '1121',
      creditAccount: '131',
      bankAccountId: 'mb-vnd',
      entity: 'MVN'
    }),
    entry({
      id: 'rejected',
      code: 'PC-NO',
      voucherKind: 'PHIEU_CHI',
      status: 'REJECTED',
      entryDate: '2026-02-13',
      amount: 50_000,
      currency: 'VND',
      debitAccount: '331',
      creditAccount: '1121',
      bankAccountId: 'mb-vnd',
      entity: 'MVN'
    })
  ],
  february!
);
assert.equal(pendingBook.closing, detail.closing);
assert.equal(pendingBook.lines.some((line) => line.voucherNo === 'PT-WAIT' || line.voucherNo === 'PC-NO'), false);

const confirmedPending = entry({
  id: 'ptj-PT-OK',
  code: 'PT-OK',
  voucherKind: 'PHIEU_THU',
  status: 'PENDING',
  entryDate: '2026-02-12',
  amount: 10_000,
  originalAmount: 10_000,
  currency: 'VND',
  debitAccount: '1121',
  creditAccount: '131',
  bankAccountId: 'mb-vnd',
  entity: 'MVN',
  note: 'Đã xác nhận tiền'
});
const postedFromPayment = buildBankDetail(
  mb,
  annotateReceiptJournals([confirmedPending], [{ code: 'PT-OK', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }]),
  february!
);
assert.equal(postedFromPayment.lines.length, 1);
assert.equal(postedFromPayment.periodDebit, 10_000);
const conflictingStatus = buildBankDetail(
  mb,
  annotateReceiptJournals([confirmedPending], [{ code: 'PT-OK', accountingStatus: 'PENDING_ACCOUNTING', status: 'CONFIRMED' }]),
  february!
);
assert.equal(conflictingStatus.lines.length, 0);
const duplicateReceipt = buildBankDetail(
  mb,
  annotateReceiptJournals(
    [
      confirmedPending,
      {
        ...confirmedPending,
        id: 'ptj-copy',
        originalAmount: 9_000_000,
        amount: 9_000_000,
        note: 'Dòng trùng mã'
      }
    ],
    [{ code: 'PT-OK', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }]
  ),
  february!
);
assert.equal(duplicateReceipt.lines.length, 1);
assert.equal(duplicateReceipt.periodDebit, 10_000);
const orphanApproved = buildBankDetail(
  mb,
  [
    entry({
      id: 'ptj-orphan',
      code: 'PT-ORPHAN',
      voucherKind: 'PHIEU_THU',
      status: 'APPROVED',
      entryDate: '2026-02-12',
      amount: 10_000,
      currency: 'VND',
      debitAccount: '1121',
      creditAccount: '131',
      bankAccountId: 'mb-vnd',
      entity: 'MVN'
    })
  ],
  february!
);
assert.equal(orphanApproved.lines.length, 0);
assert.equal(
  operatingCostTotal(
    [
      {
        id: 'ptj-PT-1',
        voucherKind: 'PHIEU_THU',
        status: 'APPROVED',
        amount: 5_000_000,
        contractCode: 'HD-1'
      },
      {
        id: 'exp-1',
        voucherKind: 'PHIEU_CHI',
        status: 'APPROVED',
        amount: 80_000,
        contractCode: 'HD-1'
      },
      {
        id: 'bank-catalogue-MVN',
        kind: 'BANK_CATALOGUE',
        status: 'PENDING',
        amount: 0,
        contractCode: 'HD-1'
      }
    ],
    'HD-1'
  ),
  80_000
);

const summary = buildBankSummary([mb, tcbUsd], entries, february!, 'MVN');
assert.equal(summary.byCurrency.length, 2);
assert.equal(summary.byCurrency[0].currency, 'VND');
assert.equal(summary.byCurrency[0].closing, 1_150_000);
assert.equal(summary.byCurrency[1].currency, 'USD');
assert.equal(summary.byCurrency[1].closing, 504.75);
assert.equal(buildBankSummary([mb, tcbUsd], entries, february!, 'MIG').byCurrency.length, 0);

const parsed = parseBankAccounts(cataloguePayload('MVN', [mb, tcbUsd]).bankAccounts, 'MVN');
assert.equal(parsed.length, 2);
assert.equal(validateBankAccounts(parsed), null);
assert.equal(collectBankAccounts(entries, 'MVN').length, 2);
assert.equal(resolveCatalogueId(entries, 'MVN'), 'bank-catalogue-MVN');
const mintedCatalogue = resolveCatalogueId([], 'MIG');
assert.notEqual(mintedCatalogue, 'bank-catalogue-MIG');
assert.match(mintedCatalogue, /^bank-catalogue-MIG-/);
assert.equal(resolveCatalogueId([], 'MIG', { seesEveryEntity: true }), 'bank-catalogue-MIG');
const migAccount = { ...mb, id: 'mig-vnd', entity: 'MIG' as const, accountNumber: '11110000' };
assert.deepEqual(changedCatalogueEntities([mb, migAccount], [mb, migAccount], 'ALL'), []);
assert.deepEqual(changedCatalogueEntities([{ ...mb, openingBalance: 2 }, migAccount], [mb, migAccount], 'ALL'), ['MVN']);
assert.deepEqual(changedCatalogueEntities([migAccount], [mb, migAccount], 'ALL'), ['MVN']);
assert.equal(
  resolveCatalogueId([{ id: 'bank-catalogue-MIG', entity: 'MVN', kind: 'BANK_CATALOGUE' }], 'MIG').startsWith('bank-catalogue-MIG-'),
  true
);
assert.equal(collectBankAccounts(entries, 'MIG').length, 0);
const olderCatalogue = {
  ...cataloguePayload('MVN', [{ ...mb, openingBalance: 1 }, { ...tcbUsd, id: 'gone', accountNumber: '11112222' }]),
  id: 'bank-catalogue-MVN-old',
  updatedAt: '2026-01-01T00:00:00.000Z'
};
const newerCatalogue = {
  ...cataloguePayload('MVN', [{ ...mb, openingBalance: 77 }]),
  id: 'bank-catalogue-MVN',
  updatedAt: '2026-06-01T00:00:00.000Z'
};
const mergedAccounts = collectBankAccounts([olderCatalogue, newerCatalogue], 'MVN');
assert.equal(mergedAccounts.length, 1);
assert.equal(mergedAccounts[0].openingBalance, 77);
assert.equal(mergedAccounts.some((account) => account.id === 'gone'), false);
assert.equal(resolveCatalogueId([olderCatalogue, newerCatalogue], 'MVN'), 'bank-catalogue-MVN');
assert.match(validateBankAccounts([parsed[0], { ...parsed[0], id: 'other' }]) || '', /trùng/);

const detailBytes = await buildDetailXlsx(detail, 'Tháng 2/2026');
assert.equal(detailBytes[0], 0x50);
assert.equal(detailBytes[1], 0x4b);
const summaryBytes = await buildSummaryXlsx(summary, 'Tháng 2/2026', 'MVN');
assert.equal(summaryBytes[0], 0x50);
const excelModule = (await import('exceljs')) as {
  Workbook?: new () => import('exceljs').Workbook;
  default?: { Workbook: new () => import('exceljs').Workbook };
};
const Workbook = excelModule.Workbook || excelModule.default?.Workbook;
if (!Workbook) throw new Error('exceljs Workbook missing');
const detailBook = new Workbook();
await detailBook.xlsx.load(detailBytes);
const detailSheet = detailBook.getWorksheet('Sổ chi tiết');
assert.ok(detailSheet);
const labels: string[] = [];
let closingValue: unknown;
detailSheet.eachRow((row) => {
  const label = String(row.getCell(1).value || '');
  labels.push(label);
  if (label === 'Số dư cuối kỳ') closingValue = row.getCell(7).value;
});
assert.ok(labels.includes('Số dư đầu kỳ'));
assert.ok(labels.includes('Cộng phát sinh'));
assert.equal(closingValue, 1_150_000);

const summaryBook = new Workbook();
await summaryBook.xlsx.load(summaryBytes);
const summarySheet = summaryBook.getWorksheet('Tổng hợp');
assert.ok(summarySheet);
const currencyTitles: string[] = [];
summarySheet.eachRow((row) => {
  const label = String(row.getCell(1).value || '');
  if (label.startsWith('Loại tiền')) currencyTitles.push(label);
});
assert.deepEqual(currencyTitles, ['Loại tiền VND', 'Loại tiền USD']);

// Cùng ngày: tiền vào đứng trước tiền ra, không tạo số dư âm giả; chi quá số dư thì báo đúng chứng từ.
{
  const account: BankAccountRecord = {
    id: 'ba-order', bank: 'VCB', accountNumber: '9990001', currency: 'VND', ledgerAccount: '1121', openingBalance: 100, openingDate: '2027-01-01', entity: 'MIG'
  };
  const entry = (code: string, amount: number, entryDate: string, thu: boolean): LedgerEntry => ({
    id: code, code, entity: 'MIG', voucherKind: thu ? 'PHIEU_THU' : 'PHIEU_CHI', status: 'APPROVED', receiptConfirmed: thu ? true : undefined,
    currency: 'VND', amount, originalAmount: amount, entryDate, bankAccountId: 'ba-order', debitAccount: thu ? '1121' : '331', creditAccount: thu ? '131' : '1121'
  });
  const month = { from: '2027-01-01', to: '2027-01-31' };
  const sameDay = buildBankDetail(account, [entry('PC-1', 300, '2027-01-05', false), entry('PT-1', 500, '2027-01-05', true)], month);
  assert.deepEqual(sameDay.lines.map((l) => [l.voucherNo, l.balance]), [['PT-1', 600], ['PC-1', 300]]);
  assert.equal(firstNegativeBalance(sameDay), null);
  const over = buildBankDetail(account, [entry('PC-1', 300, '2027-01-05', false), entry('PT-1', 500, '2027-01-06', true)], month);
  assert.deepEqual(firstNegativeBalance(over), { dateLabel: '05/01/2027', voucherNo: 'PC-1', balance: -200 });
  const carried = buildBankDetail({ ...account, openingBalance: -50 }, [], { from: '2027-02-01', to: '2027-02-28' });
  assert.deepEqual(firstNegativeBalance(carried), { dateLabel: '01/02/2027', voucherNo: '', balance: -50 });
}

console.log('bankLedger.test.ts ok');
