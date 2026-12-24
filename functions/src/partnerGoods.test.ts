/**
 * Xác nhận nhận hàng đối tác cấp (lõi của confirmPartnerGoods). Chạy thuần: tsx functions/src/partnerGoods.test.ts
 */
import assert from 'node:assert/strict';
import { canConfirmPartnerGoods, planPartnerReceipt, receiptOf } from './partnerGoods';
import { contractLotGate } from './orderLotsContractGate';
import type { Who } from './orderFlow';

const NOW = '2026-12-17T03:00:00.000Z';
const ms = Date.parse(NOW);
const who = (uid: string, departmentCode: string, entity = 'MIG', extra: Record<string, unknown> = {}): Who => ({
  uid,
  admin: false,
  actor: { id: uid, fullName: uid, role: 'STAFF', status: 'ACTIVE', accountKind: 'STAFF', departmentCode, entity, ...extra },
});
const kho = who('kho-1', 'PHONG_MUA_HANG_KHO');
const qa = who('qa-1', 'PHONG_QA_QC');
const board = who('tgd-1', 'BAN_TONG_GIAM_DOC', 'MVN');
const sales = who('kd-1', 'PHONG_KINH_DOANH');
const khoMvn = who('kho-mvn', 'PHONG_MUA_HANG_KHO', 'MVN');
const kdMvn = who('kd-mvn', 'PHONG_KINH_DOANH', 'MVN');
const locked = who('kho-2', 'PHONG_MUA_HANG_KHO', 'MIG', { status: 'LOCKED' });
const admin: Who = { uid: 'adm', admin: true, actor: null };

// Quyền
assert.equal(canConfirmPartnerGoods(kho, 'MIG', ms), true);
assert.equal(canConfirmPartnerGoods(qa, 'MIG', ms), true);
assert.equal(canConfirmPartnerGoods(board, 'MIG', ms), true, 'Ban TGĐ mọi pháp nhân');
assert.equal(canConfirmPartnerGoods(admin, 'MSG', ms), true);
assert.equal(canConfirmPartnerGoods(sales, 'MIG', ms), false, 'Kinh doanh MIG không xác nhận');
assert.equal(canConfirmPartnerGoods(khoMvn, 'MIG', ms), false, 'khác pháp nhân');
assert.equal(canConfirmPartnerGoods(kdMvn, 'MVN', ms), true, 'MVN: P. KH-SX-KD giữ kho');
assert.equal(canConfirmPartnerGoods(locked, 'MIG', ms), false, 'tài khoản khóa');
// Kiêm nhiệm Mua hàng còn hạn được, hết hạn thì thôi.
assert.equal(canConfirmPartnerGoods(who('kd-2', 'PHONG_KINH_DOANH', 'MIG', { extraDeptUntil: { PHONG_MUA_HANG_KHO: Date.parse('2027-01-01') } }), 'MIG', ms), true);
assert.equal(canConfirmPartnerGoods(who('kd-3', 'PHONG_KINH_DOANH', 'MIG', { extraDeptUntil: { PHONG_MUA_HANG_KHO: Date.parse('2026-01-01') } }), 'MIG', ms), false);

const contract = () => ({
  id: 'ct-ht',
  code: 'HD-HT',
  entity: 'MIG',
  contractModel: 'HOP_TAC_SAN_PHAM',
  collaboration: {
    sharingMethod: 'MOI_BEN_BAN_PHAN_MINH',
    companySharePercent: 0,
    items: [
      { id: 'p-1', owner: 'DOI_TAC', scope: 'Vỏ nhựa', status: 'CHO_GIAO' },
      { id: 'c-1', owner: 'CONG_TY', scope: 'Mạch', status: 'CHO_GIAO' },
    ],
  },
});
const voucher = { id: 'pn-1', kind: 'VOUCHER', code: 'PN-2026-0001', entity: 'MIG', type: 'NHAP', status: 'POSTED', contractId: '' };

// Từ chối
const deny = planPartnerReceipt(sales, contract(), { itemId: 'p-1', qty: 10 }, [], NOW);
assert.ok(!deny.ok && deny.code === 'permission-denied');
assert.ok(!planPartnerReceipt(kho, null, { itemId: 'p-1', qty: 10 }, [], NOW).ok);
const notPartner = planPartnerReceipt(kho, contract(), { itemId: 'c-1', qty: 1 }, [], NOW);
assert.ok(!notPartner.ok && notPartner.code === 'failed-precondition');
assert.ok(!planPartnerReceipt(kho, contract(), { itemId: 'zz', qty: 1 }, [], NOW).ok);
for (const qty of [0, -1, 'abc', NaN, 2e9, undefined]) {
  const r = planPartnerReceipt(kho, contract(), { itemId: 'p-1', qty }, [], NOW);
  assert.ok(!r.ok && r.code === 'invalid-argument', `số lượng ${String(qty)}`);
}
const noVoucher = planPartnerReceipt(kho, contract(), { itemId: 'p-1', qty: 5, stockVoucherCode: 'PN-X' }, [], NOW);
assert.ok(!noVoucher.ok && noVoucher.code === 'not-found');
const export1 = planPartnerReceipt(kho, contract(), { itemId: 'p-1', qty: 5, stockVoucherCode: 'PN-2026-0001' }, [{ ...voucher, type: 'XUAT' }], NOW);
assert.ok(!export1.ok && export1.message.includes('không phải phiếu nhập'));
const otherEntity = planPartnerReceipt(kho, contract(), { itemId: 'p-1', qty: 5, stockVoucherCode: 'PN-2026-0001' }, [{ ...voucher, entity: 'MVN' }], NOW);
assert.ok(!otherEntity.ok && otherEntity.code === 'not-found');
const otherContract = planPartnerReceipt(kho, contract(), { itemId: 'p-1', qty: 5, stockVoucherCode: 'PN-2026-0001' }, [{ ...voucher, contractId: 'ct-khac' }], NOW);
assert.ok(!otherContract.ok && otherContract.message.includes('hợp đồng khác'));

// Cho phép, ghi người, giờ, số lượng; cổng lập lô mở khi mọi phần đối tác có biên nhận.
const okR = planPartnerReceipt(kho, contract(), { itemId: 'p-1', qty: 10.12345, unit: 'cái', note: 'Đủ', stockVoucherCode: 'PN-2026-0001' }, [voucher], NOW);
assert.ok(okR.ok, JSON.stringify(okR));
if (!okR.ok) throw new Error('unreachable');
const after = { ...contract(), ...okR.fields };
const r = receiptOf(after, 'p-1');
assert.ok(r);
assert.equal(r?.byUid, 'kho-1');
assert.equal(r?.at, NOW);
assert.equal(r?.qty, 10.123);
assert.equal(r?.unit, 'cái');
assert.equal(r?.stockVoucherId, 'pn-1');
assert.equal(r?.stockVoucherCode, 'PN-2026-0001');
const items = (after.collaboration as { items: Array<Record<string, unknown>> }).items;
assert.equal(items[0].status, 'DA_NHAN');
assert.equal(items[0].receivedQty, 10.123);
assert.equal(items[1].status, 'CHO_GIAO', 'phần công ty giữ nguyên');
assert.equal(contractLotGate(contract()).ok, false, 'chưa nhận thì chặn lập lô');
assert.equal(contractLotGate(after).ok, true, 'đã có biên nhận máy chủ thì lập lô được');

// Không xác nhận hai lần, không dùng một phiếu nhập cho hai phần.
const twice = planPartnerReceipt(qa, after, { itemId: 'p-1', qty: 1 }, [], NOW);
assert.ok(!twice.ok && twice.message.includes('đã được xác nhận'));
const two = {
  ...after,
  collaboration: { ...(after.collaboration as Record<string, unknown>), items: [...items, { id: 'p-2', owner: 'DOI_TAC', scope: 'Dây', status: 'CHO_GIAO' }] },
};
const reuse = planPartnerReceipt(qa, two, { itemId: 'p-2', qty: 1, stockVoucherCode: 'PN-2026-0001' }, [voucher], NOW);
assert.ok(!reuse.ok && reuse.message.includes('đã dùng'));
const second = planPartnerReceipt(admin, two, { itemId: 'p-2', qty: 3 }, [], NOW);
assert.ok(second.ok, 'không bắt buộc phiếu nhập kho');
if (second.ok) {
  const both = second.fields.partnerReceipts as Record<string, unknown>;
  assert.deepEqual(Object.keys(both).sort(), ['p-1', 'p-2'], 'giữ biên nhận cũ');
}

console.log('partnerGoods.test.ts: passed');
