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
// Sản phẩm tự phát triển: chưa có dòng hàng, hoặc dòng hàng chưa duyệt phân phối thì chặn (selfDevProduct.ts).
assert.equal(contractLotGate({ contractModel: 'SAN_PHAM_TU_PHAT_TRIEN' }).ok, false);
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

// Hợp tác làm sản phẩm: hàng đối tác cấp phải có biên nhận máy chủ (partnerReceipts, confirmPartnerGoods) rồi mới lập lô.
// status DA_NHAN trên collaboration.items do trình duyệt ghi được nên không đủ.
const got = { id: 'p-1', owner: 'DOI_TAC', status: 'DA_NHAN', receivedByUid: 'mua-1', receivedAt: '2026-12-10T01:00:00.000Z' };
const receipt = { qty: 10, unit: 'cái', by: 'Mua hàng', byUid: 'mua-1', at: '2026-12-10T01:00:00.000Z' };
const collab = (items: unknown[], partnerReceipts: Record<string, unknown> = { 'p-1': receipt }) =>
  ({ contractModel: 'HOP_TAC_SAN_PHAM', code: 'HD-HT', collaboration: { items }, partnerReceipts });
assert.equal(contractLotGate(collab([])).ok, true, 'chưa khai phần việc thì không chặn');
assert.equal(contractLotGate(collab([got, { id: 'c-1', owner: 'CONG_TY', status: 'CHO_GIAO' }])).ok, true, 'phần công ty làm không cần nhận');
const waiting = contractLotGate(collab([got, { id: 'p-2', owner: 'DOI_TAC', status: 'CHO_GIAO' }, { id: 'p-3', owner: 'DOI_TAC', status: 'CHO_GIAO' }]));
assert.equal(waiting.ok, false);
assert.ok(!waiting.ok && waiting.message.includes('HD-HT') && waiting.message.includes('còn 2 phần đối tác'), JSON.stringify(waiting));
assert.equal(contractLotGate(collab([got], {})).ok, false, 'DA_NHAN do trình duyệt ghi, không có biên nhận máy chủ: vẫn chặn');
assert.equal(contractLotGate(collab([got], { 'p-1': { ...receipt, byUid: '' } })).ok, false, 'biên nhận thiếu người nhận vẫn chặn');
assert.equal(contractLotGate(collab([got], { 'p-1': { ...receipt, at: '' } })).ok, false, 'biên nhận thiếu giờ nhận vẫn chặn');
assert.equal(contractLotGate(collab([{ ...got, status: 'CHO_GIAO' }])).ok, true, 'có biên nhận máy chủ là đủ, không xét bản hiển thị');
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
    { contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { items: [got] }, partnerReceipts: { 'p-1': receipt } },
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
    { contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { items: [{ id: 'p-1', owner: 'DOI_TAC', status: 'CHO_GIAO' }] } },
    { contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { items: [got] } },
  ]) {
    const r = await planOrderLotWrites(admin, create, store(contract));
    assert.equal(r.ok, false, `phải chặn: ${JSON.stringify(contract)}`);
    assert.ok(!r.ok && r.code === 'failed-precondition', JSON.stringify(r));
  }
  // Sản phẩm tự phát triển: dòng hàng phải là sản phẩm đã duyệt phân phối (phiếu chuyển giao CN1 đã chốt).
  const handover = { id: 'cg-1', code: 'CGSP-1', recordKind: 'CN1_HANDOVER', status: 'APPROVED', entity: 'MIG', productCode: 'GPS-01', productName: 'GPS Smart', receivedAt: NOW };
  const selfDev = { contractModel: 'SAN_PHAM_TU_PHAT_TRIEN', callOffs: [{ id: 'co-1', poCode: 'PO-1', productCode: 'gps-01', quantity: 5, unitPriceVnd: 1 }] };
  let listed = 0;
  const lister = (docs: Record<string, unknown>[]) => async () => {
    listed += 1;
    return docs;
  };
  const okSelf = await planOrderLotWrites(admin, create, store(selfDev), lister([handover]));
  assert.equal(okSelf.ok, true, JSON.stringify(okSelf));
  for (const docs of [[], [{ ...handover, status: 'PENDING_APPROVAL' }], [{ ...handover, entity: 'MVN' }], [{ ...handover, receivedAt: '' }]]) {
    const r = await planOrderLotWrites(admin, create, store(selfDev), lister(docs));
    assert.ok(!r.ok && r.code === 'failed-precondition' && r.message.includes('chưa được duyệt phân phối'), JSON.stringify(r));
  }
  const noLister = await planOrderLotWrites(admin, create, store(selfDev));
  assert.ok(!noLister.ok && noLister.code === 'failed-precondition', 'không truyền danh mục thì coi như chưa duyệt');
  const before = listed;
  await planOrderLotWrites(admin, create, store({ contractModel: 'SAN_XUAT_ON_DINH' }), lister([]));
  assert.equal(listed, before, 'loại hình khác không đọc danh mục');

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
