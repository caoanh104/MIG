import assert from 'node:assert/strict';
import { normalizeEmail, portalMayView, shapeProgress, validContractId } from './portalProgress';

const contract = { id: 'ct-1', code: 'HD-001', entity: 'MIG', viewerEmails: ['khach@a.vn'] };

assert.equal(normalizeEmail(' Khach@A.vn '), 'khach@a.vn');
assert.equal(validContractId('ct-1'), true);
assert.equal(validContractId('../x'), false);
assert.equal(validContractId(''), false);
assert.equal(validContractId(5), false);

assert.deepEqual(portalMayView(contract, 'khach@a.vn', true), { ok: true });
assert.equal(portalMayView(contract, 'khach@a.vn', false).ok, false);
assert.equal(portalMayView(contract, 'khac@a.vn', true).ok, false);
assert.equal(portalMayView({ ...contract, viewerEmails: undefined }, 'khach@a.vn', true).ok, false);
assert.equal(portalMayView(null, 'khach@a.vn', true).ok, false);
assert.equal(portalMayView({ ...contract, viewerEmails: ['KHACH@a.vn'] }, 'khach@a.vn', true).ok, true);

const progress = shapeProgress({
  contractId: 'ct-1',
  contract,
  plans: [
    {
      id: 'p1', code: 'KH-1', title: 'Kế hoạch sản xuất', planKind: 'SAN_XUAT', status: 'APPROVED', contractId: 'ct-1', entity: 'MIG',
      milestones: [
        { id: 'm2', title: 'Giao lô 1', owner: 'Nguyễn A', startDate: '2026-12-01', dueDate: '2026-12-20' },
        { id: 'm1', title: 'Làm mẫu', owner: 'Nguyễn B', startDate: '2026-11-01', dueDate: '2026-11-15' }
      ]
    },
    { id: 'p2', code: 'KH-2', title: 'Nháp', status: 'DRAFT', contractId: 'ct-1', entity: 'MIG', milestones: [] },
    { id: 'p3', code: 'KH-3', title: 'Khác pháp nhân', status: 'APPROVED', contractId: 'ct-1', entity: 'MVN', milestones: [] }
  ],
  acceptances: [{ id: 'p1', contractId: 'ct-1', entity: 'MIG', sampleRequired: true, sampleStatus: 'PASSED', qaNote: 'nội bộ' }],
  lots: [
    { id: 'lot-1', lotCode: 'L01', contractId: 'ct-1', entity: 'MIG', quantityAccepted: 100, quantityRejected: 3, ncrId: 'ncr-1', note: 'nội bộ', boardQuality: { by: 'x' }, linkedShipmentId: 'sh-1' },
    { id: 'lot-2', lotCode: 'L02', contractId: 'ct-1', entity: 'MIG', quantityAccepted: 50, quantityRejected: 0, boardQuality: null, linkedShipmentId: '' }
  ],
  shipments: [
    { id: 'sh-1', lotId: 'lot-1', contractId: 'ct-1', entity: 'MIG', status: 'SHIPPED', shipmentKind: 'DOMESTIC', shipDate: '2026-12-10', deliveredDate: '', incoterm: '', bookingNo: 'BL1', invoiceNumber: 'HD-VAT', packingList: 'nội bộ', attachments: [{ storagePath: 'x' }] },
    { id: 'sh-2', lotId: 'lot-2', contractId: 'ct-1', entity: 'MIG', status: 'DRAFT' },
    { id: 'sh-3', lotId: 'lot-2', contractId: 'ct-9', entity: 'MIG', status: 'SHIPPED' }
  ]
});

assert.equal(progress.contractCode, 'HD-001');
assert.deepEqual(progress.plans.map((p) => p.code), ['KH-1']);
assert.deepEqual(progress.plans[0].milestones.map((m) => m.title), ['Làm mẫu', 'Giao lô 1']);
assert.equal(JSON.stringify(progress).includes('Nguyễn'), false, 'không trả người phụ trách nội bộ');
assert.deepEqual(progress.sample, { required: true, status: 'PASSED' });
assert.deepEqual(progress.lots, [
  { lotCode: 'L01', quantityAccepted: 100, qualityApproved: true, shipped: true },
  { lotCode: 'L02', quantityAccepted: 50, qualityApproved: false, shipped: false }
]);
assert.equal(progress.shipments.length, 1, 'bỏ lô hàng nháp và lô hàng của hợp đồng khác');
assert.deepEqual(progress.shipments[0], {
  lotCode: 'L01',
  status: 'SHIPPED',
  shipmentKind: 'DOMESTIC',
  shipDate: '2026-12-10',
  deliveredDate: '',
  incoterm: '',
  bookingNo: 'BL1'
});
const text = JSON.stringify(progress);
for (const secret of ['nội bộ', 'quantityRejected', 'ncr', 'invoiceNumber', 'storagePath', 'HD-VAT']) {
  assert.equal(text.includes(secret), false, `không lộ ${secret}`);
}

console.log('portalProgress tests passed');
