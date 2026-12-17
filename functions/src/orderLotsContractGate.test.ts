/**
 * Chặn lập lô sản xuất loạt theo loại hình hợp đồng ở máy chủ (writeOrderLots).
 * Chạy thuần (không emulator): tsx functions/src/orderLotsContractGate.test.ts
 */
import assert from 'node:assert/strict';
import { contractLotGate } from './orderLotsContractGate';
import { planOrderLotWrites, type LotWrite } from './orderLotsWrite';

// ---- Hàm thuần ----
assert.equal(contractLotGate(null).ok, true, 'không tìm thấy hợp đồng thì giữ như cũ');
assert.equal(contractLotGate({}).ok, true, 'chưa chọn loại hình thì không chặn');
assert.equal(contractLotGate({ contractModel: 'SAN_XUAT_ON_DINH' }).ok, true);
assert.equal(contractLotGate({ contractModel: 'HOP_TAC_SAN_PHAM' }).ok, true);
assert.equal(contractLotGate({ contractModel: 'SAN_PHAM_TU_PHAT_TRIEN' }).ok, true);
const proto = contractLotGate({ contractModel: 'PROTO_HANG_MAU', code: 'HD-P' });
assert.equal(proto.ok, false);
assert.ok(!proto.ok && proto.message.includes('HD-P') && proto.message.includes('prototype'));
const research = contractLotGate({ contractModel: 'GIAI_PHAP_DE_TAI' });
assert.equal(research.ok, false);
assert.ok(!research.ok && research.message.includes('không sản xuất loạt'));
for (const phase of [undefined, 'PHAT_TRIEN', 'CHOT_THIET_KE', 'bất kỳ']) {
  const r = contractLotGate({ contractModel: 'THIET_KE_THEO_DAC_TA', designPhase: phase });
  assert.equal(r.ok, false, `thiết kế theo đặc tả ở giai đoạn ${phase} phải bị chặn`);
  assert.ok(!r.ok && r.message.includes('chưa chốt thiết kế'));
}
assert.equal(contractLotGate({ contractModel: 'THIET_KE_THEO_DAC_TA', designPhase: 'SAN_XUAT' }).ok, true);

// Hợp tác làm sản phẩm: hàng đối tác cấp phải được xác nhận đã nhận (Mua hàng) rồi mới lập lô.
const got = { owner: 'DOI_TAC', status: 'DA_NHAN', receivedByUid: 'mua-1', receivedAt: '2026-12-10T01:00:00.000Z' };
const collab = (items: unknown[]) => ({ contractModel: 'HOP_TAC_SAN_PHAM', code: 'HD-HT', collaboration: { items } });
assert.equal(contractLotGate(collab([])).ok, true, 'chưa khai phần việc thì không chặn');
assert.equal(contractLotGate(collab([got, { owner: 'CONG_TY', status: 'CHO_GIAO' }])).ok, true, 'phần công ty làm không cần nhận');
const waiting = contractLotGate(collab([got, { owner: 'DOI_TAC', status: 'CHO_GIAO' }, { owner: 'DOI_TAC', status: 'CHO_GIAO' }]));
assert.equal(waiting.ok, false);
assert.ok(!waiting.ok && waiting.message.includes('HD-HT') && waiting.message.includes('còn 2 phần đối tác'), JSON.stringify(waiting));
assert.equal(contractLotGate(collab([{ owner: 'DOI_TAC', status: 'DA_NHAN' }])).ok, false, 'DA_NHAN thiếu người, giờ nhận vẫn chặn');
assert.equal(contractLotGate(collab([{ ...got, receivedByUid: '' }])).ok, false);
assert.equal(contractLotGate({ contractModel: 'SAN_XUAT_ON_DINH', collaboration: { items: [{ owner: 'DOI_TAC', status: 'CHO_GIAO' }] } }).ok, true,
  'loại hình khác không xét hàng đối tác');
assert.equal(contractLotGate({ contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { items: 'lạ' } }).ok, true, 'dữ liệu sai dạng coi như chưa khai');

// ---- Đi qua planOrderLotWrites (lõi của writeOrderLots) ----
const NOW = '2026-12-17T01:00:00.000Z';
const admin = { uid: 'adm-1', email: 'adm@mig.com.vn', emailVerified: true, claims: { admin: true, email_verified: true } };

function store(contract: Record<string, unknown> | null, existingLot = false) {
  const docs: Record<string, Record<string, unknown>> = {
    'erp_order_acceptance/plan-1': { id: 'plan-1', planId: 'plan-1', entity: 'MIG', contractId: 'ct-1', massOpen: true },
    // BOM đã chốt (orderLotsBomGate.ts), để ca này chỉ xét loại hình hợp đồng.
    'erp_order_flow/bom-ct-1': { id: 'bom-ct-1', kind: 'BOM', entity: 'MIG', contractId: 'ct-1', status: 'LOCKED', version: 1 },
  };
  if (contract) docs['erp_contracts/ct-1'] = { id: 'ct-1', entity: 'MIG', code: 'HD-1', ...contract };
  if (existingLot) docs['erp_order_lots/lot-1'] = lot('lot-1');
  return async (path: string) => docs[path] ?? null;
}

function lot(id: string, extra: Record<string, unknown> = {}) {
  return {
    id, planId: 'plan-1', entity: 'MIG', contractId: 'ct-1', lotCode: 'LO-1', quantityAccepted: 5, quantityRejected: 0,
    ncrId: '', note: '', linkedShipmentId: '', acceptedFloor: 0, updatedAt: NOW, updatedByUid: 'adm-1', ...extra,
  };
}

const create: LotWrite[] = [{ id: 'lot-1', data: lot('lot-1'), merge: false }];

async function main() {
  // Hợp đồng không có loại hình / sản xuất ổn định / đã chốt thiết kế / hàng đối tác đã về đủ: lập lô được.
  for (const contract of [
    null, {}, { contractModel: 'SAN_XUAT_ON_DINH' }, { contractModel: 'THIET_KE_THEO_DAC_TA', designPhase: 'SAN_XUAT' },
    { contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { items: [got] } },
  ]) {
    const r = await planOrderLotWrites(admin, create, store(contract));
    assert.equal(r.ok, true, `phải cho lập lô: ${JSON.stringify(contract)} ${JSON.stringify(r)}`);
  }
  // Prototype, đề tài, thiết kế chưa chốt: từ chối, kể cả admin.
  for (const contract of [
    { contractModel: 'PROTO_HANG_MAU' },
    { contractModel: 'GIAI_PHAP_DE_TAI' },
    { contractModel: 'THIET_KE_THEO_DAC_TA' },
    { contractModel: 'THIET_KE_THEO_DAC_TA', designPhase: 'CHOT_THIET_KE' },
    { contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { items: [{ owner: 'DOI_TAC', status: 'CHO_GIAO' }] } },
  ]) {
    const r = await planOrderLotWrites(admin, create, store(contract));
    assert.equal(r.ok, false, `phải chặn: ${JSON.stringify(contract)}`);
    assert.ok(!r.ok && r.code === 'failed-precondition', JSON.stringify(r));
  }
  // Người không có quyền vẫn nhận lỗi quyền như cũ (không lộ thông tin hợp đồng).
  const stranger = { uid: 'x-1', email: 'x@mig.com.vn', emailVerified: true, claims: {} };
  const denied = await planOrderLotWrites(stranger, create, store({ contractModel: 'PROTO_HANG_MAU' }));
  assert.ok(!denied.ok && denied.code === 'permission-denied', JSON.stringify(denied));
  // Sửa lô đã có (ví dụ ghi chú) không bị chặn lại: chỉ chặn khi lập lô mới.
  const edit = await planOrderLotWrites(
    admin,
    [{ id: 'lot-1', data: { note: 'Sửa', updatedAt: '2026-12-17T02:00:00.000Z', updatedByUid: 'adm-1' }, merge: true }],
    store({ contractModel: 'PROTO_HANG_MAU' }, true)
  );
  assert.equal(edit.ok, true, JSON.stringify(edit));
  // Lô cũ của hợp đồng hợp tác còn hàng đối tác chưa về: sửa được, không bị chặn lại.
  const editCollab = await planOrderLotWrites(
    admin,
    [{ id: 'lot-1', data: { note: 'Sửa', updatedAt: '2026-12-17T02:00:00.000Z', updatedByUid: 'adm-1' }, merge: true }],
    store({ contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { items: [{ owner: 'DOI_TAC', status: 'CHO_GIAO' }] } }, true)
  );
  assert.equal(editCollab.ok, true, JSON.stringify(editCollab));
  console.log('orderLotsContractGate.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
