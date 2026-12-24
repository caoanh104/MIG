/**
 * Đợt đặt hàng hợp đồng sản phẩm tự phát triển (giao diện). Chạy: tsx src/utils/selfDevCallOff.test.ts
 */
import assert from 'node:assert/strict';
import {
  availableByKey,
  belowFloor,
  buildSelfDevCallOff,
  callOffStock,
  callOffWriteFields,
  deliveryVoucher,
  replenishRequest
} from './selfDevCallOff';
import { CONTRACT_MODEL_PROFILES, contractMassProductionGate } from './contractModel';
import { approvedProducts } from '../../functions/src/selfDevProduct';
import { suggestProjectContractModel } from './projectProfile';

const NOW = '2026-12-17T03:00:00.000Z';

// Loại hình có luồng riêng: đặt theo đợt, không làm mẫu, không chốt thiết kế.
const profile = CONTRACT_MODEL_PROFILES.SAN_PHAM_TU_PHAT_TRIEN;
assert.equal(profile.distribution, true);
assert.equal(profile.callOffs, true);
assert.equal(profile.designGate, false);
assert.equal(profile.endsAfterSample, false);
assert.ok(!profile.hint.includes('Chưa có luồng riêng'));
assert.equal(Object.values(CONTRACT_MODEL_PROFILES).filter((p) => p.distribution).length, 1);
assert.equal(contractMassProductionGate({ contractModel: 'SAN_PHAM_TU_PHAT_TRIEN' }).ok, true, 'giao diện không chặn bước mẫu / thiết kế');
assert.equal(suggestProjectContractModel('', 'SAN_PHAM_CO_SAN'), 'SAN_PHAM_TU_PHAT_TRIEN');

const approved = approvedProducts([
  { id: 'cg-1', code: 'CGSP-1', recordKind: 'CN1_HANDOVER', status: 'APPROVED', entity: 'MIG', productCode: 'GPS-01', productName: 'GPS Smart', version: 'FW 2', receivedAt: NOW }
]);
const floor = { floorVnd: 1_200_000, source: 'Giá đại lý theo kế hoạch KHKD-1 đã duyệt' };
const input = { id: 'co-1', poCode: 'PO-1', productKey: 'gps-01', quantity: 5, unitPriceVnd: 1_200_000, deliveryDate: '2027-01-10', priceReason: '', uid: 'u', now: NOW };

const okCall = buildSelfDevCallOff(input, approved, floor);
assert.ok(okCall.ok, JSON.stringify(okCall));
if (okCall.ok) {
  assert.equal(okCall.value.belowFloor, false);
  assert.equal(okCall.value.callOff.productCode, 'GPS-01');
  assert.equal(okCall.value.callOff.handoverId, 'cg-1');
  assert.equal(okCall.value.callOff.floorPriceVnd, 1_200_000);
  assert.ok(okCall.value.callOff.description.includes('GPS Smart'));
  assert.equal('priceReason' in okCall.value.callOff, false);
}
assert.equal(buildSelfDevCallOff({ ...input, productKey: 'LED-1' }, approved, floor).ok, false, 'sản phẩm ngoài danh mục');
assert.equal(buildSelfDevCallOff({ ...input, productKey: '' }, approved, floor).ok, false);
assert.equal(buildSelfDevCallOff({ ...input, quantity: 0 }, approved, floor).ok, false);
const noReason = buildSelfDevCallOff({ ...input, unitPriceVnd: 1_000_000 }, approved, floor);
assert.ok(!noReason.ok && noReason.message.includes('lý do'));
const withReason = buildSelfDevCallOff({ ...input, unitPriceVnd: 1_000_000, priceReason: '  Đại lý mới  ' }, approved, floor);
assert.ok(withReason.ok && withReason.value.belowFloor && withReason.value.callOff.priceReason === 'Đại lý mới');
assert.equal(buildSelfDevCallOff({ ...input, unitPriceVnd: 1 }, approved, { floorVnd: 0, source: '' }).ok, true, 'chưa có giá duyệt thì không chặn');
assert.equal(belowFloor(1, { floorVnd: 0, source: '' }), false);

// Đợt giá thấp trên hợp đồng đã duyệt: về chờ duyệt lại; hợp đồng chưa duyệt hoặc giá đủ: chỉ ghi đợt.
assert.deepEqual(callOffWriteFields({ approvalStatus: 'APPROVED' }, [], true), { fields: { callOffs: [], approvalStatus: 'PENDING' }, reapproval: true });
assert.deepEqual(callOffWriteFields({ approvalStatus: 'APPROVED' }, [], false), { fields: { callOffs: [] }, reapproval: false });
assert.deepEqual(callOffWriteFields({ approvalStatus: 'PENDING' }, [], true), { fields: { callOffs: [] }, reapproval: false });

// Tồn kho: cảnh báo thiếu, không chặn.
assert.deepEqual(callOffStock({ quantity: 10 }, 3, 4), { delivered: 3, remaining: 7, available: 4, shortage: 3 });
assert.deepEqual(callOffStock({ quantity: 10 }, 12, -2), { delivered: 12, remaining: 0, available: 0, shortage: 0 });
const avail = availableByKey([{ code: 'gps-01', qty: 10, reservedQty: 4 }, { code: 'X', qty: 5, active: false }]);
assert.equal(avail.get('GPS-01'), 6);
assert.equal(avail.has('X'), false);

const pr = replenishRequest('MIG', 'ct-1', { poCode: 'PO-1', productCode: 'GPS-01', deliveryDate: '2027-01-10' }, 3);
assert.equal(pr.action, 'prSave');
assert.deepEqual(pr.lines, [{ itemCode: 'GPS-01', qty: 3 }]);
assert.equal(pr.contractId, 'ct-1');
assert.ok(String(pr.reason).includes('PO-1'));

const dv = deliveryVoucher({ entity: 'MIG', contractId: 'ct-1', callOff: { id: 'co-1', poCode: 'PO-1', productCode: 'GPS-01' }, warehouseCode: 'TP', qty: 2, date: '2026-12-17', partner: 'Đại lý A' });
assert.ok(dv.ok && dv.value.purpose === 'BAN_HANG' && dv.value.callOffId === 'co-1' && dv.value.type === 'XUAT');
assert.equal(deliveryVoucher({ entity: 'MIG', contractId: 'ct-1', callOff: { id: 'co-1', poCode: 'PO-1', productCode: 'GPS-01' }, warehouseCode: '', qty: 2, date: '', partner: '' }).ok, false);
assert.equal(deliveryVoucher({ entity: 'MIG', contractId: 'ct-1', callOff: { id: 'co-1', poCode: 'PO-1', productCode: '' }, warehouseCode: 'TP', qty: 2, date: '', partner: '' }).ok, false);

console.log('selfDevCallOff.test.ts: passed');
