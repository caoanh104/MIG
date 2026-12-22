import assert from 'node:assert/strict';
import { chartAccount } from './chartOfAccounts';
import {
  addSubAccount,
  applyChartImport,
  renameAccount,
  chartCataloguePayload,
  chartTree,
  companyRowsFor,
  diffChartImport,
  effectiveChart,
  importWriteCounts,
  MAX_COMPANY_ACCOUNTS,
  normalizeCompanyChart,
  openAccounts,
  parentCodeFor,
  resolveChartCatalogueId,
  validateCompanyChart,
  type CompanyChartAccount
} from './chartCatalogue';
import { CHART_STALE_MESSAGE, chartRevisionStale } from './chartRevision';
import { buildBankDetail, movementForAccount } from './bankLedger';
import { cashVoucherForExpense } from './cashVoucher';
import { isOperatingExpense, resolvePosting } from './posting';
import { operatingCostTotal } from '../utils/financeReceipt';
import { readXlsxMatrix } from '../utils/xlsxExport';
import type { BankAccountRecord } from './types';

const audit = { at: '2026-12-15T00:00:00.000Z', by: 'Kế toán trưởng' };

function row(partial: Partial<CompanyChartAccount> & Pick<CompanyChartAccount, 'code' | 'name' | 'parent' | 'level'>): CompanyChartAccount {
  return {
    nameEn: '',
    nature: 'Dư Nợ',
    active: true,
    createdAt: audit.at,
    createdBy: audit.by,
    updatedAt: audit.at,
    updatedBy: audit.by,
    ...partial
  };
}

const cashShop = row({ code: '11211', name: 'Tiền mặt quỹ cửa hàng', parent: '1121', level: 3, nameEn: 'Shop cash' });
const cashDrawer = row({
  code: '112111',
  name: 'Tiền mặt két',
  parent: '11211',
  level: 4,
  nature: 'Dư Nợ'
});

const merged = effectiveChart([cashShop]);
const shop = merged.find((account) => account.code === '11211');
assert.equal(shop?.origin, 'COMPANY');
assert.equal(shop?.name, 'Tiền mặt quỹ cửa hàng');
assert.equal(shop?.level, 3);
assert.equal(shop?.parent, '1121');
assert.equal(merged.find((account) => account.code === '1121')?.origin, 'TT200');
assert.equal(merged.find((account) => account.code === '1121')?.name, 'Tiền Việt Nam');

const renamed = effectiveChart([
  row({ code: '3431', name: 'Trái phiếu thường', parent: '343', level: 2, nature: 'Dư Có' })
]);
assert.equal(renamed.find((account) => account.code === '3431')?.name, 'Trái phiếu thường');
assert.equal(renamed.find((account) => account.code === '3431')?.baseName, 'Mệnh giá trái phiếu');
assert.equal(renamed.find((account) => account.code === '3431')?.origin, 'TT200');

const hidden = effectiveChart([{ ...cashShop, active: false }]);
assert.equal(hidden.find((account) => account.code === '11211')?.name, 'Tiền mặt quỹ cửa hàng');
assert.equal(openAccounts(hidden).some((account) => account.code === '11211'), false);
assert.equal(openAccounts(hidden).some((account) => account.code === '111'), true);

const baseCodes = new Set(merged.map((account) => account.code));
assert.equal(parentCodeFor('11211', baseCodes), '1121');
assert.equal(parentCodeFor('112111', new Set([...baseCodes, '11211'])), '11211');
assert.equal(parentCodeFor('13101', baseCodes), '131');
assert.equal(parentCodeFor('99999', baseCodes), null);
assert.equal(parentCodeFor('12', baseCodes), null);

const added = addSubAccount([], { code: '11211', name: 'Tiền mặt quỹ cửa hàng', parent: '1121', nature: 'Dư Nợ' }, audit);
assert.equal(added.ok, true);
const child = added.ok
  ? addSubAccount(added.rows, { code: '112111', name: 'Tiền mặt két', parent: '11211' }, audit)
  : added;
assert.equal(child.ok, true);

assert.equal(addSubAccount([], { code: '1121A', name: 'Sai', parent: '1121' }, audit).ok, false);
assert.equal(addSubAccount([], { code: '1121111', name: 'Dài', parent: '1121' }, audit).ok, false);
assert.equal(addSubAccount([], { code: '99999', name: 'Mồ côi', parent: '9999' }, audit).ok, false);
assert.equal(addSubAccount([], { code: '11211', name: 'Sai cha', parent: '112' }, audit).ok, false);
assert.equal(addSubAccount([], { code: '1111', name: 'Cấp 2', parent: '111' }, audit).ok, false);
const duplicate = addSubAccount(added.ok ? added.rows : [], { code: '11211', name: 'Trùng', parent: '1121' }, audit);
assert.equal(duplicate.ok, false);

const dirty = normalizeCompanyChart([
  cashShop,
  { ...cashDrawer, parent: '112' },
  { code: 'ABC', name: 'Chữ' },
  cashShop
]);
assert.equal(dirty.rows.length, 2);
assert.equal(dirty.rows.find((item) => item.code === '112111')?.parent, '11211');
assert.ok(dirty.dropped >= 2);

const deepFirst = addSubAccount([], { code: '112111', name: 'Tiền mặt két', parent: '1121' }, audit);
assert.equal(deepFirst.ok, true);
const bridged = deepFirst.ok
  ? addSubAccount(deepFirst.rows, { code: '11211', name: 'Tiền mặt quỹ', parent: '1121' }, audit)
  : deepFirst;
assert.equal(bridged.ok, true);
if (bridged.ok) {
  assert.equal(bridged.rows.find((item) => item.code === '11211')?.parent, '1121');
  assert.equal(bridged.rows.find((item) => item.code === '112111')?.parent, '11211');
  assert.equal(validateCompanyChart(bridged.rows), null);
  assert.equal(addSubAccount(bridged.rows, { code: '112112', name: 'Nhánh khác', parent: '112' }, audit).ok, false);
}

const stoppedBase = row({
  code: '3431',
  name: 'Mệnh giá trái phiếu',
  parent: '343',
  level: 2,
  nature: '',
  nameEn: '',
  active: false
});
const stillStopped = renameAccount([stoppedBase], { code: '3431', name: 'Mệnh giá trái phiếu' }, audit);
assert.equal(stillStopped.ok, true);
if (stillStopped.ok) {
  assert.equal(stillStopped.rows.find((item) => item.code === '3431')?.active, false);
}

const matrix = [
  ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
  ['111', 'Tiền mặt', 'Dư Nợ', 'Cash'],
  ['11211', 'Tiền mặt quỹ cửa hàng', 'Dư Nợ', 'Shop cash'],
  ['112111', 'Tiền mặt két', 'Dư Nợ', 'Drawer'],
  ['3431', 'Trái phiếu thường', 'Dư Có', 'Straight bond'],
  ['3432', 'Trái phiếu chuyển đổi', 'Dư Có', 'Convertible bond'],
  ['55555', 'Không có cha', 'Dư Nợ', ''],
  ['11A1', 'Mã sai', 'Dư Nợ', ''],
  ['Số dòng = 326']
];
const diff = diffChartImport(matrix, []);
const byCode = (code: string) => diff.rows.find((item) => item.code === code);
assert.equal(diff.ignored, 1);
assert.equal(diff.headerFound, true);
assert.equal(byCode('111')?.status, 'present');
assert.equal(byCode('11211')?.status, 'new');
assert.equal(byCode('11211')?.parent, '1121');
assert.equal(byCode('112111')?.status, 'new');
assert.equal(byCode('112111')?.parent, '11211');
assert.equal(byCode('3431')?.status, 'rename');
assert.equal(byCode('3431')?.baseName, 'Mệnh giá trái phiếu');
assert.match(byCode('3431')?.notable || '', /Trái phiếu thường/);
assert.match(byCode('3431')?.notable || '', /Mệnh giá trái phiếu/);
assert.equal(byCode('3432')?.status, 'rename');
assert.match(byCode('3432')?.notable || '', /Trái phiếu chuyển đổi/);
assert.match(byCode('3432')?.notable || '', /Chiết khấu trái phiếu/);
assert.equal(byCode('55555')?.status, 'invalid');
assert.match(byCode('55555')?.reason || '', /cha/);
assert.equal(byCode('11A1')?.status, 'invalid');
assert.equal(diff.rows.some((item) => item.name.includes('Số dòng')), false);

const kept = applyChartImport([], diff, new Set(), audit);
assert.equal(kept.some((item) => item.code === '3431'), false);
assert.equal(kept.some((item) => item.code === '11211'), true);
assert.equal(effectiveChart(kept).find((account) => account.code === '3431')?.name, 'Mệnh giá trái phiếu');

const applied = applyChartImport([], diff, new Set(['3431', '3432']), audit);
assert.equal(effectiveChart(applied).find((account) => account.code === '3431')?.name, 'Trái phiếu thường');
assert.equal(effectiveChart(applied).find((account) => account.code === '3432')?.name, 'Trái phiếu chuyển đổi');
assert.equal(chartAccount('3431')?.name, 'Mệnh giá trái phiếu');

const again = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
    ['11211', 'Tiền mặt quỹ cửa hàng', 'Dư Nợ', 'Shop cash']
  ],
  kept
);
assert.equal(again.rows.find((item) => item.code === '11211')?.status, 'present');

const parked = [{ ...cashShop, active: false, nameEn: 'Shop cash', nature: 'Dư Nợ' }];
const stalePreview = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
    ['11211', 'Tên mới đè', 'Dư Có', '']
  ],
  []
);
assert.equal(stalePreview.rows.find((item) => item.code === '11211')?.status, 'new');
const keptParked = applyChartImport(parked, stalePreview, new Set(), audit);
assert.equal(keptParked.find((item) => item.code === '11211')?.name, 'Tiền mặt quỹ cửa hàng');
assert.equal(keptParked.find((item) => item.code === '11211')?.active, false);
assert.equal(keptParked.find((item) => item.code === '11211')?.nameEn, 'Shop cash');
assert.deepEqual(importWriteCounts(parked, stalePreview, new Set()), { added: 0, renamed: 0 });

const packed = Array.from({ length: MAX_COMPANY_ACCOUNTS }, (_, index) =>
  row({ code: `9${String(index).padStart(5, '0')}`, name: 'Đầy', parent: '999', level: 3 })
);
const overLimit = addSubAccount(packed, { code: '11211', name: 'Thêm', parent: '1121' }, audit);
assert.equal(overLimit.ok, false);
if (!overLimit.ok) assert.match(overLimit.error, new RegExp(String(MAX_COMPANY_ACCOUNTS)));

const named = row({ code: '11211', name: 'Cũ', parent: '1121', level: 3, nameEn: 'Old en', nature: 'Dư Nợ' });
const renameDiff = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
    ['11211', 'Tên mới', '', '']
  ],
  [named]
);
const renamedKeep = applyChartImport([named], renameDiff, new Set(['11211']), audit);
assert.equal(renamedKeep.find((item) => item.code === '11211')?.name, 'Tên mới');
assert.equal(renamedKeep.find((item) => item.code === '11211')?.nameEn, 'Old en');
assert.equal(renamedKeep.find((item) => item.code === '11211')?.nature, 'Dư Nợ');

assert.equal(isOperatingExpense(chartCataloguePayload('MVN', kept)), false);
assert.equal(isOperatingExpense({ id: 'chart-catalogue-MIG' }), false);
assert.equal(isOperatingExpense({ id: 'exp-1', voucherKind: 'PHIEU_CHI' }), true);
assert.equal(
  operatingCostTotal(
    [
      { id: 'exp-1', voucherKind: 'PHIEU_CHI', status: 'APPROVED', amount: 80_000, contractCode: 'HD-1' },
      { ...chartCataloguePayload('MVN', kept), status: 'APPROVED', amount: 9_000_000, contractCode: 'HD-1' }
    ],
    'HD-1'
  ),
  80_000
);

const companyChart = effectiveChart(kept);
const posted = resolvePosting({
  draft: {
    currency: 'VND',
    exchangeRate: 1,
    originalAmount: 0,
    debitAccount: '11211',
    creditAccount: '112111',
    bankAccountId: '',
    manualAccounts: true
  },
  method: 'Tiền mặt',
  vndAmount: 50_000,
  amountLocked: false,
  banks: [],
  voucherKind: 'PHIEU_CHI',
  accounts: companyChart
});
assert.equal(posted.ok, true);

const unknown = resolvePosting({
  draft: {
    currency: 'VND',
    exchangeRate: 1,
    originalAmount: 0,
    debitAccount: '11219',
    creditAccount: '1111',
    bankAccountId: '',
    manualAccounts: true
  },
  method: 'Tiền mặt',
  vndAmount: 50_000,
  amountLocked: false,
  banks: [],
  voucherKind: 'PHIEU_CHI',
  accounts: companyChart
});
assert.equal(unknown.ok, false);

const inactiveChart = effectiveChart(kept.map((item) => (item.code === '11211' ? { ...item, active: false } : item)));
const stopped = resolvePosting({
  draft: {
    currency: 'VND',
    exchangeRate: 1,
    originalAmount: 0,
    debitAccount: '11211',
    creditAccount: '1111',
    bankAccountId: '',
    manualAccounts: true
  },
  method: 'Tiền mặt',
  vndAmount: 10_000,
  amountLocked: false,
  banks: [],
  voucherKind: 'PHIEU_CHI',
  accounts: inactiveChart
});
assert.equal(stopped.ok, false);
if (!stopped.ok) assert.match(stopped.error, /ngừng theo dõi/);

const plainUnknown = resolvePosting({
  draft: {
    currency: 'VND',
    exchangeRate: 1,
    originalAmount: 0,
    debitAccount: '11211',
    creditAccount: '1111',
    bankAccountId: '',
    manualAccounts: true
  },
  method: 'Tiền mặt',
  vndAmount: 10_000,
  amountLocked: false,
  banks: [],
  voucherKind: 'PHIEU_CHI'
});
assert.equal(plainUnknown.ok, false);

const bank: BankAccountRecord = {
  id: 'mb-vnd',
  bank: 'MB',
  accountNumber: '123456789',
  currency: 'VND',
  ledgerAccount: '1121',
  openingBalance: 0,
  openingDate: '2026-01-01',
  entity: 'MVN'
};
const catalogue = chartCataloguePayload('MVN', kept);
assert.equal(
  movementForAccount(
    {
      ...catalogue,
      status: 'APPROVED',
      amount: 50_000,
      currency: 'VND',
      debitAccount: '642',
      creditAccount: '1121',
      bankAccountId: 'mb-vnd',
      entryDate: '2026-02-02'
    },
    bank
  ),
  null
);
const detail = buildBankDetail(
  bank,
  [
    catalogue,
    {
      id: 'pc-shop',
      code: 'PC-SHOP',
      voucherKind: 'PHIEU_CHI',
      status: 'APPROVED',
      entryDate: '2026-02-02',
      amount: 50_000,
      currency: 'VND',
      debitAccount: '11211',
      creditAccount: '1121',
      bankAccountId: 'mb-vnd',
      entity: 'MVN'
    }
  ],
  { from: '2026-02-01', to: '2026-02-28' }
);
assert.equal(detail.lines.length, 1);
assert.match(detail.lines[0].contraAccount, /11211 — Tiền mặt quỹ cửa hàng/);

const voucher = cashVoucherForExpense(
  {
    code: 'PC-SHOP',
    date: '02/02/2026',
    entity: 'MVN',
    recipient: 'Quỹ cửa hàng',
    amount: 50_000,
    method: 'Tiền mặt',
    status: 'APPROVED',
    debitAccount: '11211',
    creditAccount: '99999'
  },
  [catalogue]
);
assert.equal(voucher.posting.debitName, 'Tiền mặt quỹ cửa hàng');
assert.equal(voucher.posting.creditName, 'Ngoài danh mục Thông tư 200');

assert.equal(resolveChartCatalogueId('MIG'), 'chart-catalogue-MIG');
const canonical = { ...chartCataloguePayload('MIG', [cashShop]), updatedAt: '2020-01-01T00:00:00.000Z' };
const newerOtherId = {
  ...chartCataloguePayload('MIG', [cashDrawer], 'chart-catalogue-MIG-new'),
  updatedAt: '2099-01-01T00:00:00.000Z'
};
const readRows = companyRowsFor([newerOtherId, canonical], 'MIG');
assert.equal(readRows.some((item) => item.code === '11211'), true);
assert.equal(readRows.some((item) => item.code === '112111'), false);

const appliedRename = row({
  code: '3431',
  name: 'Trái phiếu thường',
  parent: '343',
  level: 2,
  nature: 'Dư Có',
  nameEn: 'Straight bond'
});
const reimport = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
    ['3431', 'Trái phiếu thường', 'Dư Có', 'Straight bond']
  ],
  [appliedRename]
);
assert.equal(reimport.rows.find((item) => item.code === '3431')?.status, 'present');

assert.equal(chartRevisionStale('2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'), false);
assert.equal(chartRevisionStale('', ''), false);
assert.equal(chartRevisionStale('2026-01-02T00:00:00.000Z', '2026-01-01T00:00:00.000Z'), true);
assert.equal(CHART_STALE_MESSAGE, 'Danh mục vừa được người khác sửa, vui lòng tải lại.');

const excelModule = (await import('exceljs')) as {
  Workbook?: new () => import('exceljs').Workbook;
  default?: { Workbook: new () => import('exceljs').Workbook };
};
const Workbook = excelModule.Workbook || excelModule.default?.Workbook;
if (!Workbook) throw new Error('exceljs Workbook missing');
const book = new Workbook();
const sheet = book.addWorksheet('He thong tai khoan');
sheet.addRow(['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh']);
sheet.addRow([13101, 'Phải thu nội bộ A', 'Dư Nợ', 'Internal A']);
sheet.addRow(['Số dòng = 326']);
const helper = book.addWorksheet('Huong dan');
helper.addRow(['99999', 'Sheet phụ không được đọc']);
const bytes = await book.xlsx.writeBuffer();
const fromFile = await readXlsxMatrix(bytes as ArrayBuffer);
const fileDiff = diffChartImport(fromFile, []);
assert.equal(fileDiff.ignored, 1);
assert.equal(fileDiff.rows.some((item) => item.code === '99999'), false);
assert.equal(fileDiff.rows.find((item) => item.code === '13101')?.status, 'new');
assert.equal(fileDiff.rows.find((item) => item.code === '13101')?.parent, '131');
assert.equal(fileDiff.rows.find((item) => item.code === '13101')?.name, 'Phải thu nội bộ A');

const mvnRejected = [
  ['002', 'Tài khoản ngoài bảng'],
  ['461', 'Nguồn kinh phí sự nghiệp'],
  ['4611', 'Nguồn kinh phí sự nghiệp năm trước'],
  ['4612', 'Nguồn kinh phí sự nghiệp năm nay'],
  ['466', 'Nguồn kinh phí đã hình thành TSCĐ'],
  ['6111', 'Mua nguyên liệu, vật liệu'],
  ['6112', 'Mua hàng hóa'],
  ['1521', 'Nguyên liệu chính'],
  ['1522', 'Vật liệu phụ'],
  ['1523', 'Nhiên liệu'],
  ['1531', 'Công cụ, dụng cụ'],
  ['1532', 'Bao bì luân chuyển'],
  ['1533', 'Đồ dùng cho thuê'],
  ['1534', 'Thiết bị, phụ tùng thay thế'],
  ['1551', 'Thành phẩm nhập kho'],
  ['1557', 'Thành phẩm bất động sản'],
  ['1561', 'Giá mua hàng hóa'],
  ['1562', 'Chi phí thu mua hàng hóa'],
  ['1567', 'Hàng hóa bất động sản'],
  ['2421', 'Chi phí trả trước ngắn hạn'],
  ['2422', 'Chi phí trả trước dài hạn'],
  ['3341', 'Phải trả công nhân viên'],
  ['3348', 'Phải trả người lao động khác'],
  ['3523', 'Dự phòng phải trả nội bộ'],
  ['3561', 'Quỹ phát triển khoa học công nghệ'],
  ['3562', 'Quỹ phát triển khoa học đã hình thành TSCĐ']
] as const;

const storedChildren = [
  row({ code: '15211', name: 'NVL chính A', parent: '152', level: 3 }),
  row({ code: '15219', name: 'NVL chính khác', parent: '152', level: 3 }),
  row({ code: '15611', name: 'Hàng hóa A', parent: '156', level: 3 }),
  row({ code: '15612', name: 'Hàng hóa B', parent: '156', level: 3 }),
  row({ code: '33411', name: 'Lương phải trả', parent: '334', level: 3 })
];
assert.equal(normalizeCompanyChart(storedChildren).dropped, 0);
assert.equal(normalizeCompanyChart(storedChildren).rows.find((item) => item.code === '15211')?.parent, '152');

const mvnMatrix = [
  ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
  ...mvnRejected.map(([code, name]) => [code, name, 'Dư Nợ', ''])
];
const mvnDiff = diffChartImport(mvnMatrix, storedChildren);
for (const [code] of mvnRejected) {
  const found = mvnDiff.rows.find((item) => item.code === code);
  assert.equal(found?.status, 'new', code);
  assert.equal(found?.name, mvnRejected.find((item) => item[0] === code)?.[1]);
}
assert.equal(mvnDiff.rows.find((item) => item.code === '002')?.level, 1);
assert.equal(mvnDiff.rows.find((item) => item.code === '002')?.parent, '');
assert.equal(mvnDiff.rows.find((item) => item.code === '461')?.level, 1);
assert.equal(mvnDiff.rows.find((item) => item.code === '4611')?.status, 'new');
assert.equal(mvnDiff.rows.find((item) => item.code === '4611')?.parent, '461');
assert.equal(mvnDiff.rows.find((item) => item.code === '1521')?.parent, '152');
assert.equal(mvnDiff.rows.find((item) => item.code === '6111')?.parent, '611');
assert.equal(mvnDiff.rows.some((item) => item.status === 'invalid'), false);
const shortNumeric = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản'],
    ['2', 'Không phải mã 002'],
    ['21', 'Không phải mã 0021']
  ],
  []
);
assert.equal(shortNumeric.rows.find((item) => item.line === 2)?.code, '2');
assert.equal(shortNumeric.rows.find((item) => item.line === 2)?.status, 'invalid');
assert.equal(shortNumeric.rows.find((item) => item.line === 3)?.code, '21');
assert.equal(shortNumeric.rows.find((item) => item.line === 3)?.status, 'invalid');
const summaryAfterShort = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản'],
    ['12', 'Số dòng = 2']
  ],
  []
);
assert.equal(summaryAfterShort.ignored, 1);
assert.equal(summaryAfterShort.rows.length, 0);

const mvnImported = applyChartImport(storedChildren, mvnDiff, new Set(), audit);
assert.equal(mvnImported.find((item) => item.code === '002')?.code, '002');
assert.equal(mvnImported.find((item) => item.code === '002')?.level, 1);
assert.equal(mvnImported.find((item) => item.code === '4611')?.parent, '461');
assert.equal(mvnImported.find((item) => item.code === '15211')?.parent, '1521');
assert.equal(mvnImported.find((item) => item.code === '15219')?.parent, '1521');
assert.equal(mvnImported.find((item) => item.code === '15611')?.parent, '1561');
assert.equal(mvnImported.find((item) => item.code === '15612')?.parent, '1561');
assert.equal(mvnImported.find((item) => item.code === '33411')?.parent, '3341');
assert.equal(validateCompanyChart(mvnImported), null);

const mvnEffective = effectiveChart(mvnImported);
assert.equal(mvnEffective.find((account) => account.code === '002')?.origin, 'COMPANY');
assert.equal(mvnEffective.find((account) => account.code === '002')?.level, 1);
assert.equal(mvnEffective.find((account) => account.code === '1521')?.level, 2);
assert.equal(mvnEffective.find((account) => account.code === '15211')?.parent, '1521');
assert.equal(mvnEffective.find((account) => account.code === '15611')?.parent, '1561');
assert.equal(mvnEffective.find((account) => account.code === '33411')?.parent, '3341');
const mvnTree = chartTree(mvnEffective);
const node152 = mvnTree.find((node) => node.account.code === '152');
assert.equal(node152?.children.some((child) => child.account.code === '1521'), true);
assert.equal(node152?.children.some((child) => child.account.code === '15211'), false);
assert.equal(
  node152?.children.find((child) => child.account.code === '1521')?.children.some((child) => child.account.code === '15211'),
  true
);
const node002 = mvnTree.find((node) => node.account.code === '002');
assert.equal(node002?.account.name, 'Tài khoản ngoài bảng');

const reread = companyRowsFor(
  [{ id: 'chart-catalogue-MVN', entity: 'MVN', kind: 'CHART_CATALOGUE', chartAccounts: [...storedChildren, ...mvnImported.filter((item) => mvnRejected.some(([code]) => code === item.code))] }],
  'MVN'
);
assert.equal(reread.find((item) => item.code === '15211')?.parent, '1521');
assert.equal(reread.find((item) => item.code === '002')?.code, '002');

const addedL1 = addSubAccount([], { code: '461', name: 'Nguồn kinh phí sự nghiệp', parent: '' }, audit);
assert.equal(addedL1.ok, true);
const addedL2 = addedL1.ok
  ? addSubAccount(addedL1.rows, { code: '4611', name: 'Nguồn kinh phí năm trước', parent: '461' }, audit)
  : addedL1;
assert.equal(addedL2.ok, true);
assert.equal(addSubAccount([], { code: '4611', name: 'Thiếu cấp 1', parent: '' }, audit).ok, false);
assert.equal(addSubAccount([], { code: '152', name: 'Trùng Thông tư 200', parent: '' }, audit).ok, false);
assert.equal(addSubAccount([], { code: '002', name: 'Ngoài bảng', parent: '' }, audit).ok, true);
const added1521 = addSubAccount(storedChildren, { code: '1521', name: 'Nguyên liệu chính', parent: '152' }, audit);
assert.equal(added1521.ok, true);
if (added1521.ok) {
  assert.equal(added1521.rows.find((item) => item.code === '15211')?.parent, '1521');
}

const missingParent = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
    ['4611', 'Nguồn kinh phí năm trước', 'Dư Có', '']
  ],
  []
);
assert.equal(missingParent.rows.find((item) => item.code === '4611')?.status, 'invalid');
assert.match(missingParent.rows.find((item) => item.code === '4611')?.reason || '', /cấp 1/);

const leadingZeroFile = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản'],
    ['002', 'Tài khoản ngoài bảng']
  ],
  []
);
assert.equal(leadingZeroFile.rows[0]?.code, '002');
assert.equal(leadingZeroFile.rows[0]?.status, 'new');

const oldDoc = normalizeCompanyChart(storedChildren);
assert.equal(oldDoc.dropped, 0);
assert.equal(oldDoc.rows.length, storedChildren.length);

const fullChart = [
  row({ code: '999', name: 'Nhóm tạm', parent: '', level: 1 }),
  ...Array.from({ length: MAX_COMPANY_ACCOUNTS - 1 }, (_, index) =>
    row({ code: `999${String(index).padStart(3, '0')}`, name: 'Đầy', parent: '999', level: 4 })
  )
];
assert.equal(fullChart.length, MAX_COMPANY_ACCOUNTS);
assert.equal(validateCompanyChart(fullChart), null);
const overflowDiff = diffChartImport(
  [
    ['Số tài khoản', 'Tên tài khoản', 'Tính chất', 'Tên tiếng Anh'],
    ['11211', 'Tiền mặt quỹ cửa hàng', 'Dư Nợ', '']
  ],
  fullChart
);
const overflowImport = applyChartImport(fullChart, overflowDiff, new Set(), audit);
assert.equal(overflowImport.length, MAX_COMPANY_ACCOUNTS + 1);
assert.match(validateCompanyChart(overflowImport) || '', new RegExp(String(MAX_COMPANY_ACCOUNTS)));
assert.equal(overflowImport.some((item) => item.code === '11211'), true);
assert.equal(overflowImport.some((item) => item.code === '999000'), true);
assert.equal(normalizeCompanyChart(overflowImport).rows.length, MAX_COMPANY_ACCOUNTS);

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
