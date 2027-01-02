import assert from 'node:assert/strict';
import {
  agingXlsxRows,
  agedItemDueText,
  agingDetailXlsxRows,
  agingReport,
  openReceivableLines,
  bucketFor,
  buildReconciliationHtml,
  buildReconciliationStatement,
  contractAging,
  daysBetween,
  newReconciliationRecord,
  receivableReminders,
  reconciliationXlsxRows,
  recordReconciliationResult,
  remindersForViewer,
  salesOwnerFor,
  toIsoDay,
  vietnamTodayIso,
  type ReceivableContract
} from './receivables';

// Ngày
assert.equal(toIsoDay('15/01/2026'), '2026-01-15');
assert.equal(toIsoDay('5/2/2026'), '2026-02-05');
assert.equal(toIsoDay('2026-10-25 09:00'), '2026-10-25');
assert.equal(toIsoDay('2026-10-25T09:00:00Z'), '2026-10-25');
assert.equal(toIsoDay('31/02/2026'), '');
assert.equal(toIsoDay('abc'), '');
assert.equal(daysBetween('2026-01-01', '2026-01-31'), 30);
assert.equal(vietnamTodayIso(new Date('2026-12-16T18:00:00Z')), '2026-12-17');

// Nhóm tuổi
assert.equal(bucketFor(-3), 'CURRENT');
assert.equal(bucketFor(0), 'CURRENT');
assert.equal(bucketFor(1), 'D1_30');
assert.equal(bucketFor(30), 'D1_30');
assert.equal(bucketFor(31), 'D31_60');
assert.equal(bucketFor(61), 'D61_90');
assert.equal(bucketFor(91), 'D90_PLUS');

const base: ReceivableContract = {
  id: 'ct-1',
  code: 'HD-001',
  entity: 'MIG',
  customerId: 'cus-1',
  partnerName: 'Khách A',
  value: 1000,
  paidAmount: 0,
  status: 'active',
  paymentRequests: [
    { id: 'pr-1', code: 'DNTT-1', batchNumber: 1, dueDate: '01/10/2026', requestedAmount: 300, status: 'APPROVED' },
    { id: 'pr-2', code: 'DNTT-2', batchNumber: 2, dueDate: '01/12/2026', requestedAmount: 300, status: 'PENDING' },
    { id: 'pr-3', code: 'DNTT-3', batchNumber: 3, dueDate: '01/02/2027', requestedAmount: 400, status: 'PENDING' }
  ]
};

// Chưa thu đồng nào: đợt 1 quá 77 ngày, đợt 2 quá 16 ngày, đợt 3 chưa đến hạn.
{
  const row = contractAging(base, { asOf: '2026-12-17' });
  assert.equal(row.outstanding, 1000);
  assert.equal(row.buckets.D61_90, 300);
  assert.equal(row.buckets.D1_30, 300);
  assert.equal(row.buckets.CURRENT, 400);
  assert.equal(row.unscheduled, 0);
  assert.equal(row.maxDaysPastDue, 77);
}

// Đã thu 350: đợt 1 hết nợ, đợt 2 còn 250.
{
  const row = contractAging({ ...base, paidAmount: 350 }, { asOf: '2026-12-17' });
  assert.equal(row.outstanding, 650);
  assert.equal(row.buckets.D61_90, 0);
  assert.equal(row.buckets.D1_30, 250);
  assert.equal(row.buckets.CURRENT, 400);
}

// Đợt 2 đã PAID (khách trả đợt 2 trước): tiền thu trừ vào đợt 2, đợt 1 vẫn quá hạn.
{
  const contract = {
    ...base,
    paidAmount: 300,
    paymentRequests: base.paymentRequests!.map((pr) => (pr.id === 'pr-2' ? { ...pr, status: 'PAID' } : pr))
  };
  const row = contractAging(contract, { asOf: '2026-12-17' });
  assert.equal(row.buckets.D61_90, 300);
  assert.equal(row.buckets.D1_30, 0);
  assert.equal(row.buckets.CURRENT, 400);
}

// Giảm trừ công nợ đã duyệt 100 trừ vào đợt sớm nhất.
{
  const row = contractAging(base, { asOf: '2026-12-17', credits: 100 });
  assert.equal(row.outstanding, 900);
  assert.equal(row.buckets.D61_90, 200);
  assert.equal(row.credits, 100);
}

// Đề nghị bị từ chối không vào lịch thu. Phần chưa lập đề nghị là "chưa có hạn", cộng vào Trong hạn.
{
  const contract = {
    ...base,
    paymentRequests: [{ id: 'pr-x', dueDate: '01/11/2026', requestedAmount: 500, status: 'REJECTED' }]
  };
  const row = contractAging(contract, { asOf: '2026-12-17' });
  assert.equal(row.items.length, 0);
  assert.equal(row.unscheduled, 1000);
  assert.equal(row.buckets.CURRENT, 1000);
}

// Đề nghị thu KD08 (erp_payments có hạn, chưa xác nhận) vào lịch; đã gắn đề nghị trên HĐ thì không tính trùng.
{
  const contract = { ...base, paymentRequests: [] };
  const row = contractAging(contract, {
    asOf: '2026-12-17',
    payments: [
      { id: 'pay-1', code: 'DNTT-201', contractId: 'ct-1', dueDate: '2026-11-01', amount: 200, status: 'REQUESTED', accountingStatus: 'PENDING_ACCOUNTING' },
      { id: 'pay-2', contractId: 'ct-1', dueDate: '2026-11-01', amount: 200, status: 'REJECTED' },
      { id: 'pay-3', contractId: 'ct-2', dueDate: '2026-11-01', amount: 200, status: 'REQUESTED' }
    ]
  });
  assert.equal(row.items.length, 1);
  assert.equal(row.buckets.D31_60, 200);
  assert.equal(row.unscheduled, 800);
}
{
  const row = contractAging(base, {
    asOf: '2026-12-17',
    payments: [{ id: 'pay-pr', contractId: 'ct-1', paymentRequestId: 'pr-1', dueDate: '01/10/2026', amount: 300, status: 'REQUESTED' }]
  });
  assert.equal(row.items.length, 3);
}

// Lịch thu lớn hơn số còn nợ: bớt từ đợt muộn nhất.
{
  const row = contractAging({ ...base, value: 700 }, { asOf: '2026-12-17' });
  assert.equal(row.outstanding, 700);
  assert.equal(row.buckets.CURRENT, 100);
  assert.equal(row.buckets.D61_90 + row.buckets.D1_30 + row.buckets.CURRENT, 700);
}

// Báo cáo: bỏ hợp đồng chưa ký / bị từ chối / đã thu đủ; gom theo khách.
const contracts: ReceivableContract[] = [
  base,
  { ...base, id: 'ct-2', code: 'HD-002', paymentRequests: [], value: 500, paidAmount: 500 },
  { ...base, id: 'ct-3', code: 'HD-003', status: 'pending' },
  { ...base, id: 'ct-4', code: 'HD-004', approvalStatus: 'REJECTED' },
  { ...base, id: 'ct-5', code: 'HD-005', customerId: 'cus-2', partnerName: 'Khách B', paymentRequests: [], value: 200 }
];
const report = agingReport({
  asOf: '2026-12-17',
  contracts,
  credits: [{ contractId: 'ct-1', amount: 100 }],
  customers: [
    { id: 'cus-1', name: 'Khách A', assignedTo: 'Nguyễn Văn KD' },
    { id: 'cus-2', name: 'Khách B', assignedTo: '' }
  ],
  handovers: [{ contractId: 'ct-5', salesOwner: 'Trần Thị KD2' }]
});
assert.deepEqual(report.contracts.map((r) => r.contractCode), ['HD-001', 'HD-005']);
assert.equal(report.customers.length, 2);
assert.equal(report.totals.outstanding, 900 + 200);
assert.equal(report.totals.overdue, 200 + 300);
assert.equal(report.contracts[0].salesOwner, 'Nguyễn Văn KD');
assert.equal(report.contracts[1].salesOwner, 'Trần Thị KD2');
assert.equal(
  salesOwnerFor({ id: 'x', code: 'X', partnerName: 'Khách A' }, [{ id: 'cus-1', name: 'Khách A', assignedTo: 'A' }], []),
  'A'
);

// Nhắc nợ
const reminders = receivableReminders(
  agingReport({ asOf: '2026-11-26', contracts: [base], customers: [{ id: 'cus-1', name: 'Khách A', assignedTo: 'Nguyễn Văn KD' }] }),
  7
);
assert.deepEqual(
  reminders.map((r) => [r.level, r.dueDate]),
  [
    ['OVERDUE', '2026-10-01'],
    ['DUE_SOON', '2026-12-01']
  ]
);
const today = receivableReminders(agingReport({ asOf: '2026-12-01', contracts: [{ ...base, paidAmount: 300 }] }));
assert.equal(today[0].level, 'DUE_TODAY');

// Ai thấy nhắc nợ
assert.equal(remindersForViewer(reminders, { departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', role: 'STAFF' }, false).length, 2);
assert.equal(remindersForViewer(reminders, { departmentCode: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD' }, true).length, 2);
assert.equal(remindersForViewer(reminders, { departmentCode: 'PHONG_KINH_DOANH', role: 'STAFF', fullName: 'nguyễn văn kd' }, true).length, 2);
assert.equal(remindersForViewer(reminders, { departmentCode: 'PHONG_KINH_DOANH', role: 'STAFF', fullName: 'Người khác' }, true).length, 0);
assert.equal(remindersForViewer(reminders, { departmentCode: 'PHONG_QA_QC', role: 'STAFF', fullName: 'Nguyễn Văn KD' }, false).length, 0);
assert.equal(remindersForViewer(reminders, { departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', status: 'LOCKED' }, false).length, 0);

// Biên bản đối chiếu: chỉ phiếu thu đã xác nhận, tới ngày xem; chuỗi được escape.
const statement = buildReconciliationStatement({
  asOf: '2026-12-17',
  entity: 'MIG',
  customer: report.customers.find((c) => c.customerKey === 'cus-1')!,
  contracts,
  payments: [
    { id: 'p1', code: 'PT-1', date: '01/10/2026', contractId: 'ct-1', amount: 100, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', invoiceNumber: '00012' },
    { id: 'p2', code: 'PT-2', date: '02/10/2026', contractId: 'ct-1', amount: 100, accountingStatus: 'PENDING_ACCOUNTING' },
    { id: 'p3', code: 'PT-3', date: '01/01/2027', contractId: 'ct-1', amount: 100, accountingStatus: 'CONFIRMED_BY_ACCOUNTING' },
    { id: 'p4', code: 'PT-4', date: '01/10/2026', contractId: 'ct-5', amount: 100, accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }
  ]
});
assert.deepEqual(statement.receipts.map((r) => r.code), ['PT-1']);
assert.equal(statement.totals.outstanding, 900);
assert.equal(statement.totals.credits, 100);
const html = buildReconciliationHtml(
  { ...statement, customerName: '<script>x</script>' },
  { name: 'MIG', address: 'HN', taxId: '01' }
);
assert.ok(!html.includes('<script>x'));
assert.ok(html.includes('BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ'));
assert.ok(reconciliationXlsxRows(statement, 'MIG').length > 8);

// Ghi nhận xác nhận của khách
const created = newReconciliationRecord({
  statement,
  customerKey: 'cus-1',
  contractIds: ['ct-1'],
  entity: 'MIG',
  by: 'Kế toán',
  byUid: 'uid-1',
  now: '2026-12-17T03:00:00.000Z'
});
assert.ok(created.ok);
if (created.ok) {
  assert.equal(created.value.status, 'DRAFT');
  assert.equal(created.value.history.length, 1);
  assert.equal(created.value.history[0].to, 'DRAFT');
  assert.equal(created.value.history[0].byUid, 'uid-1');
  assert.equal(created.value.requestedByUid, 'uid-1');
  const noSigner = recordReconciliationResult(created.value, { result: 'AGREED', customerSigner: ' ', note: '', by: 'A', byUid: 'u' });
  assert.equal(noSigner.ok, false);
  const disputedNoReason = recordReconciliationResult(created.value, {
    result: 'DISPUTED',
    customerSigner: 'KT khách',
    customerAmount: 800,
    note: '',
    by: 'A',
    byUid: 'u'
  });
  assert.equal(disputedNoReason.ok, false);
  const disputed = recordReconciliationResult(created.value, {
    result: 'DISPUTED',
    customerSigner: 'KT khách',
    customerAmount: 800,
    note: 'Khách chưa nhận hóa đơn đợt 2',
    by: 'A',
    byUid: 'u'
  });
  assert.ok(disputed.ok);
  if (disputed.ok) {
    assert.equal(disputed.value.difference, 100);
    assert.equal(disputed.value.history.length, 1);
    const again = recordReconciliationResult(disputed.value, { result: 'AGREED', customerSigner: 'x', note: '', by: 'A', byUid: 'u' });
    assert.equal(again.ok, false);
  }
}

// Từng khoản chưa thu hiện rõ: đề nghị thanh toán chưa có phiếu thu, hạn, số còn lại; cộng lại đúng "Còn phải thu".
{
  const partly = { ...base, id: 'ct-2', code: 'HD-002', value: 900, paidAmount: 100, paymentRequests: [base.paymentRequests![0]] };
  const report = agingReport({ asOf: '2026-12-17', contracts: [base, partly] });
  const lines = openReceivableLines(report.contracts);
  assert.equal(lines.reduce((sum, l) => sum + l.remaining, 0), report.totals.outstanding);
  const first = lines.find((l) => l.contractCode === 'HD-001' && l.label.includes('DNTT-1'))!;
  assert.equal(first.remaining, 300);
  assert.equal(first.dueText, 'quá hạn 77 ngày');
  assert.equal(first.overdue, true);
  assert.equal(lines.find((l) => l.label.includes('DNTT-3'))!.dueText, 'còn 46 ngày');
  // HD-002: đợt 1 còn 200 sau khi trừ 100 đã thu, 600 còn lại chưa lập đề nghị.
  const second = lines.filter((l) => l.contractCode === 'HD-002');
  assert.deepEqual(second.map((l) => [l.label.includes('DNTT-1') ? 'DNTT-1' : l.label, l.remaining, l.dueText]), [
    ['DNTT-1', 200, 'quá hạn 77 ngày'],
    ['Chưa lập đề nghị thanh toán', 600, 'chưa có hạn']
  ]);
  assert.equal(agedItemDueText({ dueDate: '2026-12-17', daysPastDue: 0 }), 'đến hạn hôm nay');
  assert.equal(agedItemDueText({ dueDate: '', daysPastDue: 0 }), 'chưa ghi hạn');

  const sheet = agingDetailXlsxRows(report);
  assert.equal(sheet[1].length, 8);
  assert.ok(sheet.slice(2).every((r) => r.length === 8), 'mọi dòng đủ 8 cột như tiêu đề');
  assert.equal(sheet.length, 2 + lines.length + 1);
  assert.equal(sheet[sheet.length - 1][5], report.totals.outstanding);
  assert.equal(sheet.slice(2, -1).reduce((sum, r) => sum + Number(r[5]), 0), report.totals.outstanding);
}

// --- Một khách mua của hai pháp nhân: hai sổ công nợ, biên bản đối chiếu không trộn ---
{
  const mvn = { ...base, id: 'ct-mvn', code: 'HD-MVN', entity: 'MVN', paymentRequests: [], value: 700, paidAmount: 0 };
  const two = agingReport({ asOf: '2026-11-26', contracts: [base, mvn] });
  const mine = two.customers.filter((c) => c.customerKey === 'cus-1');
  assert.deepEqual(mine.map((c) => [c.entity, c.outstanding]).sort(), [['MIG', base.value - base.paidAmount], ['MVN', 700]]);
  const migOnly = buildReconciliationStatement({ asOf: '2026-11-26', entity: 'MIG', customer: mine.find((c) => c.entity === 'MIG')!, contracts: [base, mvn] });
  assert.deepEqual(migOnly.lines.map((l) => l.contractCode), ['HD-001']);
  assert.equal(migOnly.totals.outstanding, base.value - base.paidAmount);
  assert.equal(two.totals.outstanding, base.value - base.paidAmount + 700);
}

// --- Khách trả thừa, trả hàng sau khi đã thu đủ: không bù vào hợp đồng khác, không mất dấu ---
{
  const over = { ...base, id: 'ct-over', code: 'HD-OVER', paymentRequests: [], value: 100, paidAmount: 130 };
  const returned = { ...base, id: 'ct-ret', code: 'HD-RET', paymentRequests: [], value: 100, paidAmount: 100 };
  const frame = { ...base, id: 'ct-frame', code: 'HD-KHUNG', paymentRequests: [], value: 0, paidAmount: 50 };
  const owes = { ...base, id: 'ct-owe', code: 'HD-OWE', paymentRequests: [], value: 100, paidAmount: 0 };
  const rep = agingReport({ asOf: '2026-11-26', contracts: [over, returned, frame, owes], credits: [{ contractId: 'ct-ret', amount: 20 }] });
  assert.equal(rep.totals.outstanding, 100);
  assert.deepEqual(rep.overpaid.map((r) => [r.contractCode, r.amount]), [['HD-OVER', 30], ['HD-RET', 20]]);
  assert.ok(agingXlsxRows(rep).some((row) => row[1] === 'HD-OVER' && row[3] === 30), 'Excel có phần trả thừa');
  assert.ok(!agingXlsxRows(agingReport({ asOf: '2026-11-26', contracts: [owes] })).some((row) => String(row[0]).startsWith('Khách đã trả thừa')));
}

console.log('receivables tests passed');
