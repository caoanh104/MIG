import assert from 'node:assert/strict';
import {
  blankInvoice,
  contractInvoiced,
  contractRate,
  DEFAULT_SETTINGS,
  duplicateNumbers,
  escapeXml,
  hasExpiredRate,
  invoiceFileName,
  invoiceFromContract,
  invoicePayload,
  invoiceTotals,
  invoiceXml,
  lateInvoiceNotice,
  nextInvoiceNumber,
  outputVatLedger,
  overInvoicedNotice,
  raisedRateNotice,
  readInvoice,
  readInvoices,
  readSettings,
  revenueLines,
  revenuePosted,
  settingsPayload,
  validateInvoice,
  withCurrentRates,
  withIssueDate,
  withLines,
  type EInvoice,
  type InvoiceLine
} from './eInvoice';
import { providerFor } from './eInvoiceProvider';
import { buildOutputVatXlsx } from './eInvoiceExport';
import { buildGeneralLedger, validateJournalLines } from './generalLedger';
import { isOperatingExpense } from './posting';
import { bookedContractCosts } from '../utils/orderProfit';

const settings = DEFAULT_SETTINGS('MIG', 2026);
assert.equal(settings.series, 'C26TMG');
assert.equal(DEFAULT_SETTINGS('MVN', 2027).series, 'C27TMV');
const seller = { name: 'Công ty Cổ phần Giải pháp MIG', taxId: '0109685908', address: 'Hà Nội' };

const line = (patch: Partial<InvoiceLine>): InvoiceLine => ({
  nature: 1,
  code: '',
  name: 'Bo mạch',
  unit: 'Cái',
  quantity: 1,
  unitPrice: 0,
  discount: 0,
  taxRate: '10%',
  ...patch
});

// --- Tổng tiền theo thuế suất ---
const totals = invoiceTotals([
  line({ quantity: 3, unitPrice: 333_333 }),
  line({ quantity: 1, unitPrice: 1_000_000, discount: 100_000 }),
  line({ quantity: 2, unitPrice: 500_000, taxRate: '8%' }),
  line({ quantity: 1, unitPrice: 200_000, taxRate: 'KCT' }),
  line({ nature: 4, name: 'Ghi chú: giao tại kho', quantity: 0, unit: '' })
]);
assert.deepEqual(totals.byRate, [
  { rate: '10%', net: 1_899_999, tax: 190_000 },
  { rate: '8%', net: 1_000_000, tax: 80_000 },
  { rate: 'KCT', net: 200_000, tax: 0 }
]);
assert.equal(totals.net, 3_099_999);
assert.equal(totals.tax, 270_000);
assert.equal(totals.total, 3_369_999);
assert.equal(totals.discount, 100_000);
assert.match(totals.totalInWords, /^Ba triệu/);

// --- Kiểm tra trường bắt buộc ---
const draft: EInvoice = {
  ...blankInvoice('MIG', settings, seller, '2026-12-17', 1_700_000_000_000),
  buyer: { name: 'Công ty ABC', taxId: '0101234567', address: 'Hà Nội' },
  lines: [line({ quantity: 2, unitPrice: 1_000_000 })]
};
assert.equal(validateInvoice(draft), null);
assert.match(validateInvoice({ ...draft, buyer: { ...draft.buyer, taxId: '12345' } }) || '', /Mã số thuế người mua/);
assert.equal(validateInvoice({ ...draft, buyer: { ...draft.buyer, taxId: '0101234567-001' } }), null);
assert.match(validateInvoice({ ...draft, buyer: { ...draft.buyer, address: '' } }) || '', /địa chỉ người mua/);
assert.match(validateInvoice({ ...draft, series: 'X26TMG' }) || '', /6 ký tự/);
assert.match(validateInvoice({ ...draft, series: 'C25TMG' }) || '', /năm lập/);
assert.match(validateInvoice({ ...draft, lines: [] }) || '', /ít nhất một dòng/);
assert.match(validateInvoice({ ...draft, lines: [line({ unit: '', unitPrice: 5 })] }) || '', /đơn vị tính/);
assert.match(validateInvoice({ ...draft, seller: { ...seller, taxId: '' } }) || '', /người bán/);

// --- Đánh số theo ký hiệu ---
const list = [
  { id: 'a', entity: 'MIG' as const, series: 'C26TMG', number: 7, state: 'ISSUED' as const },
  { id: 'b', entity: 'MIG' as const, series: 'C26TMG', number: 9, state: 'CANCELLED' as const },
  { id: 'c', entity: 'MVN' as const, series: 'C26TMG', number: 30, state: 'EXPORTED' as const },
  { id: 'd', entity: 'MIG' as const, series: 'C26TMH', number: 50, state: 'EXPORTED' as const }
];
assert.equal(nextInvoiceNumber(list, 'MIG', 'C26TMG'), 8);
assert.equal(nextInvoiceNumber([], 'MIG', 'C26TMG'), 1);
assert.deepEqual(duplicateNumbers([...list, { id: 'e', entity: 'MIG', series: 'C26TMG', number: 7, state: 'EXPORTED' }]), ['C26TMG số 7']);

// --- XML ---
const numbered: EInvoice = {
  ...draft,
  number: 8,
  buyer: { name: 'Công ty <A&B> "Việt"', taxId: '0101234567', address: 'Số 1 & 2', idNumber: '001099000123' },
  lines: [line({ quantity: 2, unitPrice: 1_000_000, code: 'PCB-01' }), line({ nature: 4, name: 'Ghi chú', unit: '', quantity: 0 })]
};
const xml = invoiceXml(numbered, settings);
assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><HDon><DLHDon Id="DLHDon-einv-'));
for (const part of [
  '<PBan>2.1.0</PBan>',
  '<THDon>HÓA ĐƠN GIÁ TRỊ GIA TĂNG</THDon>',
  '<KHMSHDon>1</KHMSHDon>',
  '<KHHDon>C26TMG</KHHDon>',
  '<SHDon>8</SHDon>',
  '<NLap>2026-12-17</NLap>',
  '<DVTTe>VND</DVTTe>',
  '<NBan><Ten>Công ty Cổ phần Giải pháp MIG</Ten><MST>0109685908</MST><DChi>Hà Nội</DChi></NBan>',
  '<Ten>Công ty &lt;A&amp;B&gt; &quot;Việt&quot;</Ten>',
  '<CCCDan>001099000123</CCCDan>',
  '<HHDVu><TChat>1</TChat><STT>1</STT><MHHDVu>PCB-01</MHHDVu><THHDVu>Bo mạch</THHDVu><DVTinh>Cái</DVTinh><SLuong>2</SLuong><DGia>1000000</DGia><ThTien>2000000</ThTien><TSuat>10%</TSuat></HHDVu>',
  '<HHDVu><TChat>4</TChat><STT>2</STT><THHDVu>Ghi chú</THHDVu></HHDVu>',
  '<LTSuat><TSuat>10%</TSuat><ThTien>2000000</ThTien><TThue>200000</TThue></LTSuat>',
  '<TgTCThue>2000000</TgTCThue>',
  '<TgTThue>200000</TgTThue>',
  '<TgTTTBSo>2200000</TgTTTBSo>',
  '<DSCKS><NBan/><NMua/><CCKSKhac/></DSCKS></HDon>'
]) {
  assert.ok(xml.includes(part), `XML thiếu ${part}`);
}
assert.ok(!xml.includes('<MSTTCGP>'), 'chưa có nhà cung cấp thì bỏ MSTTCGP');
assert.equal(escapeXml('a\u0001b<'), 'ab&lt;');
assert.equal(invoiceFileName(numbered), 'HDGTGT-MIG-C26TMG-00000008.xml');

// --- Lưu / đọc lại; không phải chi phí, không vào sổ cái ---
const payload = invoicePayload({ ...numbered, state: 'EXPORTED' });
assert.equal(payload.kind, 'E_INVOICE');
assert.equal(payload.status, 'PENDING');
assert.equal(payload.amount, 0);
assert.equal(payload.totalAmount, 2_200_000);
assert.equal(isOperatingExpense(payload), false);
assert.equal(bookedContractCosts([{ ...payload, contractCode: 'HD-1', status: 'APPROVED' } as never], 'HD-1').total, 0);
const back = readInvoice(JSON.parse(JSON.stringify(payload)));
assert.deepEqual(back, { ...numbered, state: 'EXPORTED' });
const issuedPayload = invoicePayload({ ...numbered, state: 'ISSUED', number: 15, taxAuthorityCode: '00ABC' });
assert.equal(issuedPayload.status, 'APPROVED');
const ledger = buildGeneralLedger([issuedPayload, settingsPayload('MIG', settings)], 'MIG');
assert.equal(ledger.lines.length, 0);
assert.ok(!ledger.issues.some((i) => i.code === 'NO_POSTING'));

// --- Từ hợp đồng và đề nghị thanh toán ---
const contract = {
  id: 'ct-1',
  code: 'HD-2026-01',
  entity: 'MVN' as const,
  partnerName: 'Công ty XYZ',
  partnerTaxId: '0312345678',
  partnerAddress: 'TP HCM',
  partnerRep: 'Ông B',
  subtotalValue: 100_000_000,
  taxAmount: 8_000_000,
  value: 108_000_000,
  items: [
    { itemCode: 'A', description: 'Thiết bị', unit: 'Bộ', quantity: 10, unitPrice: 10_000_000, taxRate: 8 }
  ],
  paymentRequests: [{ id: 'pr-1', code: 'DNTT-1', batchNumber: 1, milestoneName: 'Tạm ứng 30%', requestedAmount: 32_400_000 }]
};
assert.equal(contractRate(contract), '8%');
const fromItems = invoiceFromContract(contract, blankInvoice('MVN', settings, seller, '2026-12-17'));
assert.equal(fromItems.entity, 'MVN');
assert.equal(invoiceTotals(fromItems.lines).total, 108_000_000);
const fromRequest = invoiceFromContract(contract, blankInvoice('MVN', settings, seller, '2026-12-17'), 'pr-1');
assert.equal(fromRequest.paymentRequestId, 'pr-1');
assert.equal(fromRequest.lines[0].name, 'Thanh toán đợt 1: Tạm ứng 30% theo hợp đồng HD-2026-01');
assert.equal(invoiceTotals(fromRequest.lines).net, 30_000_000);
assert.equal(invoiceTotals(fromRequest.lines).total, 32_400_000);

// --- Thuế 8% theo ngày lập hóa đơn: tới 31/12/2026 giữ 8%, từ 01/01/2027 về 10% ---
const lastDay = invoiceFromContract(contract, blankInvoice('MVN', settings, seller, '2026-12-31'));
assert.equal(lastDay.lines[0].taxRate, '8%');
assert.equal(validateInvoice(lastDay), null);
assert.equal(raisedRateNotice(contract, '2026-12-31'), '');
const settings27 = DEFAULT_SETTINGS('MVN', 2027);
const newYear = invoiceFromContract(contract, blankInvoice('MVN', settings27, seller, '2027-01-01'));
assert.equal(newYear.lines[0].taxRate, '10%');
assert.equal(invoiceTotals(newYear.lines).net, 100_000_000, 'giữ giá chưa thuế của hợp đồng');
assert.equal(invoiceTotals(newYear.lines).total, 110_000_000);
assert.equal(validateInvoice(newYear), null);
const newYearRequest = invoiceFromContract(contract, blankInvoice('MVN', settings27, seller, '2027-01-01'), 'pr-1');
assert.equal(invoiceTotals(newYearRequest.lines).net, 30_000_000);
assert.equal(invoiceTotals(newYearRequest.lines).total, 33_000_000);
assert.match(raisedRateNotice(contract, '2027-01-01'), /phải tính 10%/);
// Nháp 8% đổi ngày lập sang 2027: bị nhắc, đổi được bằng một nút; hóa đơn điều chỉnh, thay thế hóa đơn cũ vẫn giữ 8%.
const moved: EInvoice = { ...lastDay, issueDate: '2027-01-05', series: 'C27TMV' };
assert.equal(hasExpiredRate(moved), true);
assert.match(validateInvoice(moved) || '', /8% chỉ dùng cho hóa đơn lập đến hết ngày 31\/12\/2026/);
assert.equal(validateInvoice(withCurrentRates(moved)), null);
const replacement: EInvoice = { ...moved, originalInvoice: 'C26TMV số 12 ngày 20/12/2026' };
assert.equal(hasExpiredRate(replacement), false);
assert.equal(validateInvoice(replacement), null);
assert.equal(readInvoice(JSON.parse(JSON.stringify(invoicePayload(replacement))))?.originalInvoice, 'C26TMV số 12 ngày 20/12/2026');
// Hàng giao tới hết 31/12/2026, tháng 1/2027 mới lập hóa đơn: vẫn 8% khi kế toán ghi ngày giao; giao từ 01/01/2027 thì không.
const late2026: EInvoice = { ...moved, deliveryDate: '2026-12-31' };
assert.equal(hasExpiredRate(late2026), false);
assert.equal(validateInvoice(late2026), null);
assert.equal(invoiceTotals(late2026.lines).total, 108_000_000);
assert.match(lateInvoiceNotice(late2026), /lập muộn hơn ngày giao, hỏi kế toán trưởng/);
const delivered2027: EInvoice = { ...moved, deliveryDate: '2027-01-01' };
assert.equal(hasExpiredRate(delivered2027), true);
assert.match(validateInvoice(delivered2027) || '', /ghi ngày giao hàng/);
assert.equal(hasExpiredRate({ ...moved, deliveryDate: '' }), true, 'trống thì theo ngày lập');
assert.equal(lateInvoiceNotice({ ...moved, deliveryDate: '' }), '');
assert.equal(lateInvoiceNotice({ ...moved, deliveryDate: moved.issueDate }), '');
assert.equal(newYear.deliveryDate, '', 'hóa đơn tạo từ hợp đồng không tự điền ngày giao');
assert.equal(newYearRequest.deliveryDate, '');
assert.equal(readInvoice(JSON.parse(JSON.stringify(invoicePayload(late2026))))?.deliveryDate, '2026-12-31');
assert.equal(readInvoice({ ...invoicePayload(lastDay), deliveryDate: undefined })?.deliveryDate, '', 'bản lưu cũ thiếu ô này');
// Bản lưu cũ chưa có ô hóa đơn cũ vẫn mở được.
const { originalInvoice: _none, ...legacy } = invoicePayload(lastDay) as Record<string, unknown>;
assert.equal(readInvoice(legacy)?.originalInvoice, '');

// --- Đổi ngày lập qua năm khác: ký hiệu theo năm mới, đánh lại số ---
const january: EInvoice = { ...newYear, number: 5 };
const back31 = withIssueDate(january, '2026-12-31');
assert.equal(back31.series, 'C26TMV');
assert.equal(back31.number, 0);
assert.equal(validateInvoice(back31), null);
assert.equal(withIssueDate({ ...lastDay, series: 'C26TMV', number: 9 }, '2027-01-02').series, 'C27TMV');
const sameYear = withIssueDate(january, '2027-02-01');
assert.deepEqual([sameYear.series, sameYear.number], ['C27TMV', 5], 'cùng năm thì giữ ký hiệu và số');
assert.equal(withIssueDate(january, '').series, 'C27TMV', 'đang xóa ngày thì chưa đổi ký hiệu');

// --- Bút toán doanh thu ---
const rev = revenueLines({ ...fromRequest, number: 3, series: 'C26TMV' });
assert.deepEqual(rev.map((l) => [l.debitAccount, l.creditAccount, l.amount, l.ref]), [
  ['131', '511', 30_000_000, 'HD:C26TMV-3'],
  ['131', '3331', 2_400_000, 'HD:C26TMV-3']
]);
assert.equal(validateJournalLines(rev), null);

// --- Đề nghị thanh toán đã gồm thuế: tổng hóa đơn khớp đúng từng đồng ---
const ten = { ...contract, subtotalValue: 100_000_000, taxAmount: 10_000_000, value: 110_000_000, items: [] };
for (let gross = 1_000_000; gross < 1_002_000; gross += 1) {
  const draft = invoiceFromContract(
    { ...ten, paymentRequests: [{ id: 'pr-x', requestedAmount: gross }] },
    blankInvoice('MVN', settings27, seller, '2027-01-02'),
    'pr-x'
  );
  assert.equal(invoiceTotals(draft.lines, draft.taxRounding).total, gross, `đề nghị ${gross}`);
}
const odd = {
  ...invoiceFromContract({ ...ten, paymentRequests: [{ id: 'pr-x', requestedAmount: 1_000_070 }] }, blankInvoice('MVN', settings27, seller, '2027-01-02'), 'pr-x'),
  number: 8
};
assert.deepEqual(revenueLines(odd).map((l) => l.amount), [909_155, 90_915], 'bút toán, XML, sổ thuế cùng một số');
assert.ok(invoiceXml(odd, settings27).includes('<TgTTTBSo>1000070</TgTTTBSo>'));
assert.equal(readInvoice(JSON.parse(JSON.stringify(invoicePayload(odd))))?.taxRounding, -1);
assert.equal(invoicePayload(odd).totalAmount, 1_000_070);
assert.equal(withLines(odd, odd.lines).taxRounding, 0);
assert.equal(withLines(odd, odd.lines, 1_000_070).taxRounding, -1, 'sửa dòng mà số không đổi thì vẫn khớp đề nghị');
assert.equal(withLines(odd, [line({ unitPrice: 500_000 })], 1_000_070).taxRounding, 0, 'số khác hẳn thì không bù');
// Hợp đồng 8%, hàng giao trong 2026, lập hóa đơn 2027: chọn lại 8% thì tổng vẫn khớp từng đồng với đề nghị.
for (let gross = 1_000_000; gross < 1_000_500; gross += 1) {
  const raised = invoiceFromContract({ ...contract, paymentRequests: [{ id: 'pr-x', requestedAmount: gross }] }, blankInvoice('MVN', settings27, seller, '2027-01-02'), 'pr-x');
  const restored = withLines({ ...raised, deliveryDate: '2026-12-20' }, raised.lines.map((l) => ({ ...l, taxRate: '8%' as const })), gross);
  assert.equal(invoiceTotals(restored.lines, restored.taxRounding).total, gross, `chọn lại 8% cho ${gross}`);
}

// --- Chiết khấu dòng không được lớn hơn tiền hàng ---
assert.match(validateInvoice({ ...newYear, lines: [line({ unitPrice: 100, discount: 500 }), line({ unitPrice: 10_000 })] }) || '', /Dòng 1: chiết khấu/);
assert.equal(validateInvoice({ ...newYear, lines: [line({ unitPrice: 100, discount: 100 }), line({ unitPrice: 10_000 })] }), null);

// --- Bút toán doanh thu bị từ chối thì lập lại được ---
const posted = { ...odd, revenueJournalId: 'gj-1' };
assert.equal(revenuePosted({ ...odd, revenueJournalId: '' }, [], new Set()), false);
assert.equal(revenuePosted(posted, [{ id: 'gj-1', status: 'PENDING' }], new Set()), true);
assert.equal(revenuePosted(posted, [{ id: 'gj-1', status: 'REJECTED' }], new Set()), false);
assert.equal(revenuePosted(posted, [], new Set()), true, 'chưa tải được chứng từ thì không cho ghi lần hai');
assert.equal(revenuePosted(posted, [{ id: 'gj-1', status: 'REJECTED' }], new Set(['HD:C27TMV-8'])), true);

// --- Hóa đơn đã lập của hợp đồng ---
const first = { ...fromRequest, id: 'einv-a' };
assert.deepEqual(contractInvoiced([first, { ...fromItems, id: 'einv-b', state: 'CANCELLED' }], { ...fromItems, id: 'einv-c' }), { total: 32_400_000, net: 30_000_000, sameRequest: false });
assert.equal(contractInvoiced([first], { ...fromRequest, id: 'einv-d' }).sameRequest, true);
assert.deepEqual(contractInvoiced([first], first), { total: 0, net: 0, sameRequest: false }, 'không tính chính nó');

assert.equal(overInvoicedNotice(newYear, [], contract), '', 'hợp đồng 8% lập hóa đơn 10%: không báo vượt vì thuế suất đổi');
const tooMany: EInvoice = { ...newYear, lines: [line({ quantity: 11, unitPrice: 10_000_000 })] };
assert.match(overInvoicedNotice(tooMany, [], contract), /vượt giá trị hợp đồng/, 'hóa đơn đầu tiên cũng được nhắc');
assert.match(overInvoicedNotice(newYear, [first], contract), /đã lập hóa đơn 30\.000\.000 đ.*130\.000\.000 đ/);
assert.match(overInvoicedNotice({ ...fromRequest, id: 'einv-d' }, [first], contract), /đã có hóa đơn khác/);
assert.match(overInvoicedNotice(newYear, [], { code: 'HD', value: 50_000_000 }), /vượt/);
assert.equal(overInvoicedNotice(newYear, [], undefined), '');
const swap: EInvoice = { ...fromRequest, id: 'einv-e', originalInvoice: 'C26TMV số 3' };
assert.equal(overInvoicedNotice(swap, [first], contract), '', 'hóa đơn thay thế không bị báo trùng đợt');
assert.equal(contractInvoiced([first, swap], newYear).net, 30_000_000, 'hóa đơn thay thế không cộng thêm');
const mixed = { ...contract, subtotalValue: 200_000_000, taxAmount: 18_000_000, items: [{ taxRate: 8 }, { taxRate: 10 }] };
assert.equal(raisedRateNotice(mixed, '2027-01-02', 'pr-1'), '');
assert.match(raisedRateNotice(mixed, '2027-01-02'), /phải tính 10%/);
const noSubtotal = { ...contract, subtotalValue: undefined, taxAmount: undefined };
assert.equal(overInvoicedNotice(newYear, [], noSubtotal), '', 'hợp đồng cũ thiếu giá chưa thuế: không báo vượt vì thuế suất đổi');
assert.match(overInvoicedNotice(tooMany, [], noSubtotal), /vượt giá trị hợp đồng/);

// --- Sổ thuế GTGT đầu ra ---
const invoices = readInvoices([
  invoicePayload({ ...fromRequest, id: 'einv-1', number: 3, series: 'C26TMV', state: 'ISSUED' }),
  invoicePayload({ ...fromItems, id: 'einv-2', number: 4, series: 'C26TMV', state: 'EXPORTED' }),
  invoicePayload({ ...fromItems, id: 'einv-3', number: 0, series: 'C26TMV', state: 'CANCELLED' }),
  invoicePayload({ ...fromItems, id: 'einv-4', number: 1, series: 'C26TMV', state: 'ISSUED', issueDate: '2026-11-30' })
]);
const vat = outputVatLedger(invoices, 'MVN', { from: '2026-12-01', to: '2026-12-31' });
assert.equal(vat.rows.length, 1);
assert.deepEqual(vat.byRate, [{ rate: '8%', net: 30_000_000, tax: 2_400_000 }]);
assert.equal(vat.notIssued.length, 1);
assert.equal(outputVatLedger(invoices, 'MIG', { from: '2026-12-01', to: '2026-12-31' }).rows.length, 0);
const bytes = await buildOutputVatXlsx(vat, 'MVN', 'Tháng 12/2026');
assert.ok(bytes.byteLength > 1000);

// --- Cấu hình ký hiệu: năm trong ký hiệu tự theo năm lập ---
const cfg = settingsPayload('MIG', { ...settings, series: 'K25TAB', providerId: 'misa' });
assert.equal(readSettings([cfg], 'MIG', 2026).series, 'K26TAB');
assert.equal(readSettings([], 'MSG', 2026).series, 'C26TMS');
assert.equal(isOperatingExpense(cfg), false);

// --- Chưa kết nối nhà cung cấp ---
assert.equal(providerFor({ providerId: '' }), null);
assert.equal(providerFor({ providerId: 'misa' }), null);

console.log('eInvoice.test: ok');
