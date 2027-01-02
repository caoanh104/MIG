/** Chạy: tsx functions/src/vatRate.test.ts — thuế GTGT 8% theo ngày lập, hai phía ranh giới 31/12/2026 và 01/01/2027. */
import assert from 'node:assert/strict';
import { reducedVatAllowed, vatPercentChoices, vatPercentOn, vietnamIsoDay } from './vatRate';
import { createPo } from './stockPurchase';

assert.equal(reducedVatAllowed('2026-12-31'), true);
assert.equal(reducedVatAllowed('2027-01-01'), false);
assert.equal(reducedVatAllowed(''), false);
assert.equal(reducedVatAllowed('31/12/2026'), false);

assert.equal(vatPercentOn(8, '2026-12-31'), 8);
assert.equal(vatPercentOn(8, '2027-01-01'), 10);
for (const percent of [0, 5, 10]) assert.equal(vatPercentOn(percent, '2027-01-01'), percent);
assert.deepEqual(vatPercentChoices('2026-12-31'), [0, 5, 8, 10]);
assert.deepEqual(vatPercentChoices('2027-01-01'), [0, 5, 10]);

// Ranh giới theo giờ Việt Nam, không theo giờ máy chủ.
assert.equal(vietnamIsoDay('2026-12-31T16:59:59.000Z'), '2026-12-31');
assert.equal(vietnamIsoDay('2026-12-31T17:00:00.000Z'), '2027-01-01');
assert.equal(vietnamIsoDay('sai'), '');

// Đơn mua hàng: máy chủ nhận 8% tới hết 31/12/2026, từ 01/01/2027 thì báo chọn 10%.
const order = (vatRate: number, now: string) =>
  createPo(
    { uid: 'mh', admin: false, actor: { id: 'mh', fullName: 'mh', status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MIG' } },
    { entity: 'MIG', supplierId: 'sup-1', warehouseCode: 'KHO', expectedDate: '', vatRate, lines: [{ prId: 'pr-1', itemCode: 'R', qty: 10, unitPrice: 1_000_000 }] },
    {
      supplier: { id: 'sup-1', name: 'NCC', entity: 'MIG' },
      warehouse: { code: 'KHO', entity: 'MIG', active: true },
      counter: null,
      leads: {},
      prs: { 'pr-1': { id: 'pr-1', code: 'DNM-1', entity: 'MIG', status: 'DA_DUYET', lines: [{ itemKey: 'R', itemCode: 'R', name: 'R', unit: 'Cái', qty: 10, orderedQty: 0 }] } }
    },
    now,
    'po-1'
  );
const last = order(8, '2026-12-31T16:00:00.000Z');
assert.ok(last.ok, JSON.stringify(last));
if (last.ok) assert.equal(last.writes[0].data.total, 10_800_000);
const late = order(8, '2026-12-31T17:00:00.000Z');
assert.equal(late.ok, false);
if (!late.ok) assert.match(late.message, /31\/12\/2026.*chọn 10%/);
const standard = order(10, '2027-01-02T03:00:00.000Z');
assert.ok(standard.ok, JSON.stringify(standard));
if (standard.ok) assert.equal(standard.writes[0].data.total, 11_000_000);

console.log('vatRate.test: ok');
