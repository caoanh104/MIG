import assert from 'node:assert/strict';
import { findSerialOwner, serialInSpec } from './serialOwner';
import { isConfirmedReceipt, isPendingAccountingReceipt } from './financeReceipt';
import { paymentRequestIssues } from './paymentRequestForm';
import { warrantyStepLabel } from './warrantyStep';
import { traceRecordFromAsset, traceRecordFromOwner, traceRecordFromWarranty } from './serialTraceSafe';
import { addMonthsToViDate } from './viDate';
import type { ERPAsset, ERPWarrantyTicket } from '../types/erp';

assert.equal(serialInSpec('DX1-2611-0212', 'DX1-2611-0001 → DX1-2611-0300'), true);
assert.equal(serialInSpec('DX1-2611-0301', 'DX1-2611-0001 → DX1-2611-0300'), false);
assert.equal(serialInSpec('DX1-2611-0212', 'DX1-2611-0212'), true);
assert.equal(serialInSpec('DX1-2611-0212', ''), false);

const saoMoc = {
  id: 'ct-sao',
  code: 'HD-SAO',
  partnerName: 'Sao Mộc',
  customerId: 'cust-sao',
  entity: 'MIG',
  warrantyMonths: 24,
  acceptances: [
    {
      date: '25/09/2024',
      location: 'Hà Nội',
      items: [{ name: 'C8i', serialRange: 'MIG-C8I-2024-0001 → MIG-C8I-2024-3386' }]
    }
  ]
};
const hoangLong = {
  id: 'ct-hl',
  code: 'HD-HL',
  partnerName: 'Hoàng Long',
  customerId: 'cust-hl',
  entity: 'MIG' as const,
  warrantyMonths: 12,
  acceptances: [
    {
      date: '3/11/2026',
      location: 'Kho Hoàng Long',
      items: [{ name: 'Thiết bị DX1', serialRange: 'DX1-2611-0001 → DX1-2611-0300' }]
    }
  ]
};
const customers = [
  { id: 'cust-sao', name: 'Sao Mộc', email: 'sao@example.com' },
  { id: 'cust-hl', name: 'Hoàng Long', email: 'hl@example.com' }
];

const owner = findSerialOwner('DX1-2611-0212', {
  contracts: [saoMoc, hoangLong],
  customers,
  today: new Date(2026, 10, 3)
});
assert.ok(owner);
assert.equal(owner?.customerName, 'Hoàng Long');
assert.equal(owner?.customerId, 'cust-hl');
assert.equal(owner?.contractCode, 'HD-HL');
assert.equal(owner?.handoverDate, '3/11/2026');
assert.equal(owner?.warrantyExpireDate, '3/11/2027');
assert.equal(owner?.warrantyActive, true);
assert.equal(findSerialOwner('KHONG-CO', { contracts: [saoMoc, hoangLong], customers }), null);

assert.equal(addMonthsToViDate('15/03/2026', 24), '15/03/2028');
assert.equal(addMonthsToViDate('31/01/2026', 1), '28/02/2026');

assert.equal(isConfirmedReceipt({}), true);
assert.equal(isConfirmedReceipt({ accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }), true);
assert.equal(isConfirmedReceipt({ status: 'CONFIRMED' }), true);
assert.equal(isConfirmedReceipt({ accountingStatus: 'PENDING_ACCOUNTING', status: 'REQUESTED' }), false);
assert.equal(isConfirmedReceipt({ status: 'OVERDUE' }), false);
assert.equal(isConfirmedReceipt({ accountingStatus: 'REJECTED' }), false);
assert.equal(isConfirmedReceipt({ status: 'CONFIRMED', accountingStatus: 'REJECTED' }), false);
assert.equal(isPendingAccountingReceipt({ accountingStatus: 'PENDING_ACCOUNTING', status: 'REQUESTED' }), true);
assert.equal(isPendingAccountingReceipt({}), false);
assert.equal(isPendingAccountingReceipt({ accountingStatus: 'REJECTED' }), false);

assert.equal(
  paymentRequestIssues({ contractId: '', amount: 0, milestone: '', dueDate: '' }),
  'Chọn hợp đồng trước khi tạo đề nghị thu tiền.'
);
assert.equal(
  paymentRequestIssues({ contractId: 'ct-1', amount: 0, milestone: 'Đợt 1', dueDate: '1/12/2026' }),
  'Nhập số tiền đề nghị thu lớn hơn 0.'
);
assert.equal(
  paymentRequestIssues({ contractId: 'ct-1', amount: 1000, milestone: 'Đợt 1', dueDate: 'tháng 12' }),
  'Nhập hạn thanh toán theo dạng DD/MM/YYYY.'
);
assert.equal(
  paymentRequestIssues({ contractId: 'ct-1', amount: 1000, milestone: 'Đợt 1', dueDate: '1/12/2026' }),
  null
);

assert.equal(warrantyStepLabel('CLASSIFIED'), '2. Phân loại');
assert.equal(warrantyStepLabel('PROCESSING'), '4. Xử lý KT');

const baseTicket = {
  id: 'wt-1',
  code: 'BH-1',
  customerId: 'cust-hl',
  customerName: 'Hoàng Long',
  contractCode: 'HD-HL',
  serialNumber: 'DX1-2611-0212',
  warrantyExpireDate: '3/11/2027',
  issueDescription: 'Mất nguồn',
  priority: 'HIGH',
  assignedEngineer: 'Kỹ thuật',
  receivedDate: '3/11/2026',
  entity: 'MIG',
  updatedAt: '2026-11-03T00:00:00Z'
} as ERPWarrantyTicket;

const withoutHandover = traceRecordFromWarranty(baseTicket);
assert.ok(withoutHandover);
assert.equal(JSON.stringify(withoutHandover).includes('15/03/2026'), false);
assert.equal(JSON.stringify(withoutHandover).includes('01/03/2026'), false);
assert.equal(withoutHandover?.deliveryDate, 'Chưa có ngày bàn giao');
assert.notEqual(withoutHandover?.productionDate, '3/11/2026');
assert.notEqual(withoutHandover?.deliveryDate, '3/11/2026');

const withHandover = traceRecordFromWarranty({
  ...baseTicket,
  handoverDate: '3/11/2026',
  receivedDate: '4/11/2026'
});
assert.equal(withHandover?.deliveryDate, '3/11/2026');
assert.equal(withHandover?.warrantyExpireDate, '3/11/2027');
assert.equal(JSON.stringify(withHandover).includes('15/03/2026'), false);
assert.equal(JSON.stringify(withHandover).includes('01/03/2026'), false);

console.log('tutorialBugs.test.ts: all assertions passed');

// Tra serial: phiếu bảo hành và thẻ tài sản thật không được điền lệnh sản xuất, firmware, lô linh kiện bịa.
{
  const asset = traceRecordFromAsset({ id: 'a1', serialNumber: 'TS-1', assetCode: 'MIG-AST-1', name: 'Máy hiện sóng', entity: 'MIG', purchaseDate: '01/02/2020', warrantyUntil: '01/02/2022' } as unknown as ERPAsset);
  for (const record of [withoutHandover, asset]) {
    assert.equal(record?.manufacturingOrder, 'Chưa có dữ liệu');
    assert.equal(record?.gitCommit, 'Chưa có dữ liệu');
    assert.deepEqual(record?.lotComponents, []);
    assert.doesNotMatch(JSON.stringify(record), /PASS|LOT-|MO-20|v4\.\d/);
  }
  assert.equal(asset?.warrantyStatus, 'EXPIRED', 'hạn 2022 không được hiện là đang hiệu lực');
  assert.equal(traceRecordFromAsset({ id: 'a2', serialNumber: 'TS-2' } as unknown as ERPAsset)?.warrantyStatus, 'UNKNOWN');
}
{
  const owner = findSerialOwner('DX1-2611-0212', { contracts: [{ id: 'c', code: 'HD-1', partnerName: 'Khách A', entity: 'MIG', acceptances: [{ date: '01/01/2027', items: [{ name: 'Định vị', serialRange: 'DX1-2611-0001 → DX1-2611-0300' }] }] }] as never, today: new Date('2027-01-02T00:00:00Z') });
  assert.ok(owner);
  const record = traceRecordFromOwner(owner);
  assert.equal(record.contractCode, 'HD-1');
  assert.equal(record.warrantyStatus, 'ACTIVE');
  assert.equal(record.warrantyExpireDate, '01/01/2028 (đã tạm tính 12 tháng)');
}
assert.equal(serialInSpec('SN-10', 'SN-9 → SN-12'), true);
assert.equal(serialInSpec('SN-13', 'SN-9 → SN-12'), false);
assert.equal(serialInSpec('SN-010', 'SN-9 → SN-12'), false);
