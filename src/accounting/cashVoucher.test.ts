import assert from 'node:assert/strict';
import { numberToVietnameseWords } from '../config/company';
import { voucherAmountInWords } from './amountInWords';
import { cataloguePayload } from './bankCatalogue';
import {
  buildExpenseVoucher,
  buildReceiptVoucher,
  cashVoucherFileName,
  cashVoucherForReceipt,
  formatVoucherDate,
  voucherLine,
  type CashVoucher
} from './cashVoucher';
import { buildCashVoucherXlsx } from './cashVoucherExport';
import { buildCashVoucherHtml } from './cashVoucherPrint';
import { sanitizePrintHtml } from '../utils/printUtils';
import { receiptJournalId } from './posting';
import type { BankAccountRecord } from './types';

const words: Array<[number, string]> = [
  [0, 'Không đồng chẵn.'],
  [1, 'Một đồng chẵn.'],
  [5, 'Năm đồng chẵn.'],
  [10, 'Mười đồng chẵn.'],
  [11, 'Mười một đồng chẵn.'],
  [14, 'Mười bốn đồng chẵn.'],
  [15, 'Mười lăm đồng chẵn.'],
  [21, 'Hai mươi mốt đồng chẵn.'],
  [24, 'Hai mươi tư đồng chẵn.'],
  [25, 'Hai mươi lăm đồng chẵn.'],
  [41, 'Bốn mươi mốt đồng chẵn.'],
  [101, 'Một trăm lẻ một đồng chẵn.'],
  [110, 'Một trăm mười đồng chẵn.'],
  [115, 'Một trăm mười lăm đồng chẵn.'],
  [1000, 'Một nghìn đồng chẵn.'],
  [1001, 'Một nghìn không trăm lẻ một đồng chẵn.'],
  [1005, 'Một nghìn không trăm lẻ năm đồng chẵn.'],
  [1015, 'Một nghìn không trăm mười lăm đồng chẵn.'],
  [1100, 'Một nghìn một trăm đồng chẵn.'],
  [1115, 'Một nghìn một trăm mười lăm đồng chẵn.'],
  [1_000_000, 'Một triệu đồng chẵn.'],
  [1_000_005, 'Một triệu không trăm lẻ năm đồng chẵn.'],
  [250_000_000, 'Hai trăm năm mươi triệu đồng chẵn.'],
  [1_000_000_000, 'Một tỷ đồng chẵn.'],
  [1_000_000_000_000, 'Một nghìn tỷ đồng chẵn.'],
  [-1500, 'Âm một nghìn năm trăm đồng chẵn.']
];

for (const [amount, expected] of words) {
  assert.equal(numberToVietnameseWords(amount), expected, String(amount));
  assert.equal(voucherAmountInWords(amount, 'VND'), expected, `vnd ${amount}`);
}

assert.equal(numberToVietnameseWords(10.5), 'Mười phẩy năm đồng.');
assert.equal(numberToVietnameseWords(Number.NaN), 'Không đồng');
assert.equal(numberToVietnameseWords(Number.POSITIVE_INFINITY), 'Không đồng');
assert.equal(voucherAmountInWords(Number.NaN, 'USD'), 'Không đô la Mỹ.');
assert.equal(voucherAmountInWords(0, 'USD'), 'Không đô la Mỹ chẵn.');
assert.equal(voucherAmountInWords(100, 'USD'), 'Một trăm đô la Mỹ chẵn.');
assert.equal(voucherAmountInWords(100.5, 'USD'), 'Một trăm đô la Mỹ và năm mươi xu.');
assert.equal(voucherAmountInWords(100.05, 'USD'), 'Một trăm đô la Mỹ và năm xu.');
assert.equal(voucherAmountInWords(100.1, 'USD'), 'Một trăm đô la Mỹ và mười xu.');
assert.equal(voucherAmountInWords(21.21, 'USD'), 'Hai mươi mốt đô la Mỹ và hai mươi mốt xu.');
assert.equal(voucherAmountInWords(-1.15, 'USD'), 'Âm một đô la Mỹ và mười lăm xu.');

assert.equal(formatVoucherDate('15/12/2026'), 'Ngày 15 tháng 12 năm 2026');
assert.equal(formatVoucherDate('2026-12-15'), 'Ngày 15 tháng 12 năm 2026');
assert.equal(formatVoucherDate('2026-12-15T03:00:00.000Z'), 'Ngày 15 tháng 12 năm 2026');
assert.equal(formatVoucherDate(''), 'Ngày ...... tháng ...... năm ......');
assert.equal(formatVoucherDate('31/02/2026'), '31/02/2026');

const mb: BankAccountRecord = {
  id: 'mb-vnd',
  bank: 'MB',
  accountNumber: '0123456789',
  currency: 'VND',
  ledgerAccount: '1121',
  openingBalance: 0,
  openingDate: '2026-01-01',
  entity: 'MVN'
};

const receipt = buildReceiptVoucher(
  {
    code: 'PT-2026-15',
    date: '15/12/2026',
    entity: 'MVN',
    partnerName: 'Công ty TNHH Ánh Dương',
    note: 'Thu tiền đợt 1',
    amount: 1_500_000,
    method: 'Chuyển khoản Ngân hàng',
    contractCode: 'HD-09',
    collector: 'Nguyễn Văn Kế',
    bankRef: 'FT123456',
    accountingStatus: 'CONFIRMED_BY_ACCOUNTING'
  },
  {
    debitAccount: '1121',
    creditAccount: '131',
    bankAccountId: 'mb-vnd',
    currency: 'VND',
    exchangeRate: 1,
    originalAmount: 1_500_000
  },
  [mb],
  { name: 'Trần Thu Hà', unit: 'Công ty TNHH Ánh Dương', address: '12 Lê Lợi, Hà Nội' }
);

assert.equal(receipt.title, 'PHIẾU THU');
assert.equal(receipt.formCode, '01-TT');
assert.equal(receipt.entity, 'MVN');
assert.equal(receipt.companyName, 'CÔNG TY CỔ PHẦN MERITRONICS VIỆT NAM');
assert.equal(receipt.dateText, 'Ngày 15 tháng 12 năm 2026');
assert.equal(voucherLine(receipt, 'Người nộp tiền'), 'Trần Thu Hà');
assert.equal(voucherLine(receipt, 'Đơn vị'), 'Công ty TNHH Ánh Dương');
assert.equal(voucherLine(receipt, 'Địa chỉ'), '12 Lê Lợi, Hà Nội');
assert.equal(voucherLine(receipt, 'Lý do nộp'), 'Thu tiền đợt 1');
assert.equal(voucherLine(receipt, 'Số tiền'), '1.500.000 VND');
assert.equal(voucherLine(receipt, 'Số tiền bằng chữ'), 'Một triệu năm trăm nghìn đồng chẵn.');
assert.equal(voucherLine(receipt, 'Loại tiền'), 'VND');
assert.equal(voucherLine(receipt, 'Tỷ giá'), '1');
assert.equal(voucherLine(receipt, 'Hình thức thu'), 'Chuyển khoản Ngân hàng');
assert.equal(voucherLine(receipt, 'Tài khoản ngân hàng'), 'MB · 0123456789 · VND · TK 1121');
assert.equal(voucherLine(receipt, 'Hợp đồng liên quan'), 'HD-09');
assert.equal(voucherLine(receipt, 'Tham chiếu ngân hàng'), 'FT123456');
assert.equal(voucherLine(receipt, 'Trạng thái'), 'Đã xác nhận tiền về');
assert.equal(receipt.posting.debitAccount, '1121');
assert.equal(receipt.posting.debitName, 'Tiền Việt Nam');
assert.equal(receipt.posting.creditName, 'Phải thu của khách hàng');
assert.equal(receipt.posting.ready, true);
assert.deepEqual(
  receipt.signatures.map((sign) => sign.title),
  ['Giám đốc', 'Kế toán trưởng', 'Người lập phiếu', 'Người nộp tiền', 'Thủ quỹ']
);
assert.equal(receipt.signatures[2].name, 'Nguyễn Văn Kế');
assert.equal(receipt.signatures[4].name, '');
assert.equal(cashVoucherFileName(receipt), 'Phieu-thu-PT-2026-15.xlsx');
assert.equal(cashVoucherFileName({ kind: 'PHIEU_CHI', voucherNo: 'PC/2026:01' }), 'Phieu-chi-PC-2026-01.xlsx');

const pending = buildReceiptVoucher(
  {
    code: 'PT-2026-16',
    date: '2026-12-16',
    partnerName: 'Khách lẻ',
    amount: 0,
    accountingStatus: 'PENDING_ACCOUNTING',
    status: 'REQUESTED'
  },
  undefined,
  []
);
assert.equal(pending.entity, 'MIG');
assert.equal(voucherLine(pending, 'Trạng thái'), 'Chờ kế toán xác nhận');
assert.equal(pending.postingReady, false);
assert.match(buildCashVoucherHtml(pending), /Chưa định khoản/);
assert.equal(voucherLine(pending, 'Tài khoản ngân hàng'), 'Không áp dụng');
assert.equal(voucherLine(pending, 'Hợp đồng liên quan'), 'Không gắn hợp đồng');
assert.equal(voucherLine(pending, 'Số tiền bằng chữ'), 'Không đồng chẵn.');

const tcb: BankAccountRecord = {
  id: 'tcb-usd',
  bank: 'TCB',
  accountNumber: '19030001',
  currency: 'USD',
  ledgerAccount: '1122',
  openingBalance: 0,
  openingDate: '2026-01-01',
  entity: 'MIG'
};

const expense = buildExpenseVoucher(
  {
    code: 'PC-2026-8',
    date: '01/03/2026',
    entity: 'MIG',
    recipient: 'Nhà cung cấp Linh kiện',
    category: 'Mua linh kiện & BOM',
    note: '=HYPERLINK("http://evil") <script>alert(1)</script>',
    amount: 2_010_000,
    method: 'Chuyển khoản Ngân hàng',
    contractCode: 'HD-02',
    status: 'APPROVED',
    approvedBy: 'Kế toán trưởng',
    debitAccount: '331',
    creditAccount: '1122',
    bankAccountId: 'tcb-usd',
    currency: 'USD',
    exchangeRate: 20_000,
    originalAmount: 100.5
  },
  [tcb]
);
assert.equal(expense.title, 'PHIẾU CHI');
assert.equal(expense.formCode, '02-TT');
assert.equal(voucherLine(expense, 'Người nhận tiền'), 'Nhà cung cấp Linh kiện');
assert.equal(voucherLine(expense, 'Hạng mục'), 'Mua linh kiện & BOM');
assert.equal(voucherLine(expense, 'Số tiền'), '100,50 USD');
assert.equal(voucherLine(expense, 'Số tiền bằng chữ'), 'Một trăm đô la Mỹ và năm mươi xu.');
assert.equal(voucherLine(expense, 'Quy đổi VND'), '2.010.000 VND');
assert.equal(voucherLine(expense, 'Bằng chữ (VND)'), 'Hai triệu không trăm mười nghìn đồng chẵn.');
assert.equal(voucherLine(expense, 'Tỷ giá'), '20.000');
assert.equal(voucherLine(expense, 'Tài khoản ngân hàng'), 'TCB · 19030001 · USD · TK 1122');
assert.equal(voucherLine(expense, 'Người duyệt'), 'Kế toán trưởng');
assert.equal(voucherLine(expense, 'Trạng thái'), 'Đã duyệt');
assert.equal(expense.posting.amount, 100.5);
assert.equal(expense.posting.creditAccount, '1122');
assert.equal(expense.signatures[3].title, 'Người nhận tiền');

const cashExpense = buildExpenseVoucher(
  {
    code: 'PC-1',
    date: '02/03/2026',
    recipient: 'Anh Minh',
    amount: 50_000,
    method: 'Tiền mặt',
    status: 'REJECTED',
    rejectReason: 'Sai định khoản',
    debitAccount: '9999',
    creditAccount: '1111'
  },
  []
);
assert.equal(voucherLine(cashExpense, 'Tài khoản ngân hàng'), 'Không áp dụng');
assert.equal(voucherLine(cashExpense, 'Trạng thái'), 'Từ chối — Sai định khoản');
assert.equal(cashExpense.posting.debitName, 'Ngoài danh mục Thông tư 200');
assert.equal(cashExpense.posting.creditName, 'Tiền Việt Nam');

const linked = cashVoucherForReceipt(
  {
    code: 'PT-2026-15',
    date: '15/12/2026',
    entity: 'MVN',
    contractId: 'ct-1',
    contractCode: 'HD-09',
    partnerName: 'Công ty TNHH Ánh Dương',
    amount: 1_500_000,
    method: 'Chuyển khoản Ngân hàng',
    note: 'Thu tiền đợt 1',
    accountingStatus: 'CONFIRMED_BY_ACCOUNTING'
  },
  [
    cataloguePayload('MVN', [mb]),
    {
      id: receiptJournalId('PT-2026-15'),
      voucherKind: 'PHIEU_THU',
      code: 'PT-2026-15',
      debitAccount: '1121',
      creditAccount: '131',
      bankAccountId: 'mb-vnd',
      currency: 'VND',
      exchangeRate: 1,
      originalAmount: 1_500_000
    }
  ],
  [{ id: 'ct-1', code: 'HD-09', partnerRep: 'Trần Thu Hà', partnerAddress: '12 Lê Lợi, Hà Nội', partnerName: 'Công ty TNHH Ánh Dương' }]
);
assert.equal(voucherLine(linked, 'Người nộp tiền'), 'Trần Thu Hà');
assert.equal(linked.posting.debitAccount, '1121');
assert.equal(voucherLine(linked, 'Tài khoản ngân hàng'), 'MB · 0123456789 · VND · TK 1121');

function htmlOf(voucher: CashVoucher): string {
  return buildCashVoucherHtml(voucher);
}

const receiptHtml = htmlOf(receipt);
assert.match(receiptHtml, /PHIẾU THU/);
assert.match(receiptHtml, /CÔNG TY CỔ PHẦN MERITRONICS VIỆT NAM/);
assert.match(receiptHtml, /Mẫu số: 01-TT/);
assert.match(receiptHtml, /PT-2026-15/);
assert.match(receiptHtml, /Một triệu năm trăm nghìn đồng chẵn\./);
assert.match(receiptHtml, /Giám đốc/);
assert.match(receiptHtml, /Kế toán trưởng/);
assert.match(receiptHtml, /Người lập phiếu/);
assert.match(receiptHtml, /Người nộp tiền/);
assert.match(receiptHtml, /Thủ quỹ/);
assert.match(receiptHtml, /1121 — Tiền Việt Nam/);
assert.match(receiptHtml, /131 — Phải thu của khách hàng/);

const expenseHtml = htmlOf(expense);
assert.match(expenseHtml, /PHIẾU CHI/);
assert.match(expenseHtml, /Mẫu số: 02-TT/);
assert.equal(expenseHtml.includes('<script>'), false);
assert.match(expenseHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.match(expenseHtml, /=HYPERLINK\(&quot;http:\/\/evil&quot;\)/);
assert.match(expenseHtml, /Người nhận tiền/);

const noted = buildReceiptVoucher(
  {
    code: 'PT-ON',
    date: '15/12/2026',
    partnerName: 'Khách online = 2',
    note: 'Thu online = 2, only = 1',
    amount: 10,
    method: 'Tiền mặt'
  },
  undefined,
  []
);
const printed = sanitizePrintHtml(buildCashVoucherHtml(noted));
assert.match(printed, /Thu online = 2, only = 1/);
assert.match(printed, /Khách online = 2/);
assert.equal(sanitizePrintHtml('<div onclick="alert(1)">online = 2</div>').includes('onclick'), false);
assert.match(sanitizePrintHtml('<img/onerror=alert(1)>online = 2'), /online = 2/);
assert.equal(sanitizePrintHtml('<img/onerror=alert(1)>x').includes('onerror'), false);
assert.equal(sanitizePrintHtml('<script>alert(1)</script><p>online = 2</p>').includes('<script>'), false);
const broken = sanitizePrintHtml('<img alt=">" onerror=alert(1)>');
assert.equal(broken.includes('onerror'), false);
assert.equal(sanitizePrintHtml('<img alt=">"onerror=alert(1)>').includes('onerror'), false);
const titled = sanitizePrintHtml('<div title="online = 2" onclick="alert(1)">only = 1</div>');
assert.equal(titled.includes('onclick'), false);
assert.match(titled, /online = 2/);
assert.match(titled, /only = 1/);
assert.equal(sanitizePrintHtml('<script type="a>b">alert(1)</script>x').includes('alert(1)'), false);
const incomplete = sanitizePrintHtml('<img src=x onerror=alert(1)');
assert.equal(/<img/i.test(incomplete), false);
assert.match(incomplete, /&lt;img/);
const nested = sanitizePrintHtml('<iframe srcdoc="<img onerror=alert(1)>"></iframe>');
assert.equal(nested.includes('onerror'), false);
assert.equal(sanitizePrintHtml('<script>alert(1)').includes('<script'), false);
assert.equal(sanitizePrintHtml('online = 2<script>alert(1)'), 'online = 2');

const detailBytes = await buildCashVoucherXlsx(receipt);
const expenseBytes = await buildCashVoucherXlsx(expense);
assert.equal(detailBytes[0], 0x50);
assert.equal(detailBytes[1], 0x4b);

const excelModule = (await import('exceljs')) as {
  Workbook?: new () => import('exceljs').Workbook;
  default?: { Workbook: new () => import('exceljs').Workbook };
};
const Workbook = excelModule.Workbook || excelModule.default?.Workbook;
if (!Workbook) throw new Error('exceljs Workbook missing');

function cellText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object' && value && 'richText' in value) {
    return (value as { richText: Array<{ text?: string }> }).richText.map((part) => part.text || '').join('');
  }
  if (typeof value === 'object' && value && 'formula' in value) {
    return `=${(value as { formula: string }).formula}`;
  }
  return String(value);
}

function columnValues(sheet: import('exceljs').Worksheet, column: number): string[] {
  const values: string[] = [];
  sheet.eachRow((row) => {
    values.push(cellText(row.getCell(column).value));
  });
  return values;
}

const receiptBook = new Workbook();
await receiptBook.xlsx.load(detailBytes);
const receiptSheet = receiptBook.getWorksheet('Phiếu thu');
assert.ok(receiptSheet);
assert.equal(receiptSheet.pageSetup.paperSize, 9);
assert.equal(receiptSheet.pageSetup.orientation, 'portrait');
const receiptColumn = columnValues(receiptSheet, 1);
assert.ok(receiptColumn.some((value) => value.includes('CÔNG TY CỔ PHẦN MERITRONICS VIỆT NAM')));
const receiptLabels = ['Người nộp tiền', 'Đơn vị', 'Địa chỉ', 'Lý do nộp', 'Số tiền', 'Số tiền bằng chữ', 'Loại tiền', 'Tỷ giá', 'Hình thức thu', 'Tài khoản ngân hàng', 'Hợp đồng liên quan', 'Trạng thái'];
let cursor = -1;
for (const label of receiptLabels) {
  const found = receiptColumn.indexOf(label);
  assert.ok(found > cursor, label);
  cursor = found;
}
let confirmed = false;
receiptSheet.eachRow((row) => {
  if (cellText(row.getCell(1).value) === 'Trạng thái') {
    assert.equal(cellText(row.getCell(2).value), 'Đã xác nhận tiền về');
    confirmed = true;
  }
  if (cellText(row.getCell(1).value) === 'Số tiền bằng chữ') {
    assert.equal(cellText(row.getCell(2).value), 'Một triệu năm trăm nghìn đồng chẵn.');
  }
});
assert.equal(confirmed, true);
let postingAmount: unknown;
let postingFmt = '';
receiptSheet.eachRow((row, rowNumber) => {
  if (cellText(row.getCell(1).value) === 'TK Nợ' && cellText(row.getCell(3).value) === 'TK Có') {
    const data = receiptSheet.getRow(rowNumber + 1);
    assert.equal(cellText(data.getCell(1).value), '1121');
    assert.equal(cellText(data.getCell(2).value), 'Tiền Việt Nam');
    assert.equal(cellText(data.getCell(3).value), '131');
    postingAmount = data.getCell(5).value;
    postingFmt = data.getCell(5).numFmt;
    assert.equal(cellText(data.getCell(6).value), 'VND');
    assert.equal(data.getCell(7).value, 1);
  }
});
assert.equal(postingAmount, 1_500_000);
assert.equal(postingFmt, '#,##0');
let signed = false;
receiptSheet.eachRow((row) => {
  if (cellText(row.getCell(1).value) !== 'Giám đốc') return;
  assert.equal(cellText(row.getCell(3).value), 'Kế toán trưởng');
  assert.equal(cellText(row.getCell(5).value), 'Người lập phiếu');
  assert.equal(cellText(row.getCell(7).value), 'Người nộp tiền');
  assert.equal(cellText(row.getCell(9).value), 'Thủ quỹ');
  signed = true;
});
assert.equal(signed, true);

const expenseBook = new Workbook();
await expenseBook.xlsx.load(expenseBytes);
const expenseSheet = expenseBook.getWorksheet('Phiếu chi');
assert.ok(expenseSheet);
let formulaCell: import('exceljs').Cell | undefined;
let usdAmount: unknown;
let usdFmt = '';
expenseSheet.eachRow((row, rowNumber) => {
  if (cellText(row.getCell(1).value) === 'Diễn giải') {
    formulaCell = row.getCell(2);
  }
  if (cellText(row.getCell(1).value) === 'TK Nợ' && cellText(row.getCell(3).value) === 'TK Có') {
    const data = expenseSheet.getRow(rowNumber + 1);
    usdAmount = data.getCell(5).value;
    usdFmt = data.getCell(5).numFmt;
    assert.equal(cellText(data.getCell(3).value), '1122');
    assert.equal(data.getCell(7).value, 20_000);
  }
});
assert.ok(formulaCell);
assert.equal(formulaCell.formula, undefined);
assert.match(cellText(formulaCell.value), /=HYPERLINK/);
assert.match(cellText(formulaCell.value), /<script>alert\(1\)<\/script>/);
assert.equal(usdAmount, 100.5);
assert.equal(usdFmt, '#,##0.00');
assert.equal(expenseSheet.pageSetup.paperSize, 9);

console.log('cashVoucher.test.ts ok');
