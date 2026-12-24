import assert from 'node:assert/strict';
import {
  acceptMilestone,
  buildCallOff,
  buildMilestone,
  milestoneSummary,
  buildCollabItem,
  buildSharing,
  buildPartnerReceiptInput,
  partnerItemReceived,
  pendingPartnerItems,
  buildContractSetup,
  callOffTotal,
  canEditContractSetup,
  canFreezeDesign,
  contractMassProductionGate,
  contractModelLabel,
  executingEntitiesOf,
  nextDesignPhase,
  suggestContractModel
} from './contractModel';

const user = (role: string, departmentCode: string, entity = 'MIG', status = 'ACTIVE') =>
  ({ role, departmentCode, entity, status }) as never;

// Hợp đồng cũ chưa phân loại vẫn chạy như trước.
assert.equal(contractModelLabel(undefined), 'Chưa chọn loại hình');
assert.equal(contractMassProductionGate({}).ok, true);
assert.deepEqual(executingEntitiesOf({ entity: 'MVN' }), ['MVN']);

assert.equal(suggestContractModel('SAN_PHAM_CU'), 'SAN_XUAT_ON_DINH');
assert.equal(suggestContractModel('GIA_CONG_CU'), 'SAN_XUAT_ON_DINH');
assert.equal(suggestContractModel('DON_PHAT_TRIEN'), 'THIET_KE_THEO_DAC_TA');
assert.equal(suggestContractModel('SAN_PHAM_MOI'), '');

// Đơn vị ký MIG, MVN và MSG cùng thực hiện.
const setup = buildContractSetup({ contractModel: 'THIET_KE_THEO_DAC_TA', executingEntities: ['MSG', 'MVN'], developmentFeeVnd: 1500.4 });
assert.ok(setup.ok);
if (setup.ok) {
  assert.deepEqual(setup.value.executingEntities, ['MVN', 'MSG']);
  assert.equal(setup.value.developmentFeeVnd, 1500);
}
assert.equal(buildContractSetup({ contractModel: 'X', executingEntities: ['MIG'], developmentFeeVnd: 0 }).ok, false);
assert.equal(buildContractSetup({ contractModel: 'PROTO_HANG_MAU', executingEntities: ['ABC'], developmentFeeVnd: 0 }).ok, false);
assert.equal(buildContractSetup({ contractModel: 'THIET_KE_THEO_DAC_TA', executingEntities: ['MIG'], developmentFeeVnd: -1 }).ok, false);
const noFee = buildContractSetup({ contractModel: 'SAN_XUAT_ON_DINH', executingEntities: ['MIG'], developmentFeeVnd: 900 });
assert.ok(noFee.ok && noFee.value.developmentFeeVnd === 0);

// Cổng sản xuất loạt theo loại hình.
assert.equal(contractMassProductionGate({ contractModel: 'SAN_XUAT_ON_DINH' }).ok, true);
assert.equal(contractMassProductionGate({ contractModel: 'PROTO_HANG_MAU' }).ok, false);
assert.equal(contractMassProductionGate({ contractModel: 'THIET_KE_THEO_DAC_TA' }).ok, false);
assert.equal(contractMassProductionGate({ contractModel: 'THIET_KE_THEO_DAC_TA', designPhase: 'CHOT_THIET_KE' }).ok, false);
assert.equal(contractMassProductionGate({ contractModel: 'THIET_KE_THEO_DAC_TA', designPhase: 'SAN_XUAT' }).ok, true);
assert.equal(contractMassProductionGate({ contractModel: 'HOP_TAC_SAN_PHAM' }).ok, true);
assert.equal(nextDesignPhase('PHAT_TRIEN'), 'CHOT_THIET_KE');
assert.equal(nextDesignPhase('CHOT_THIET_KE'), 'SAN_XUAT');
assert.equal(nextDesignPhase('SAN_XUAT'), null);

// Quyền hiển thị.
assert.equal(canEditContractSetup(user('STAFF', 'PHONG_KINH_DOANH'), 'MIG'), true);
assert.equal(canEditContractSetup(user('STAFF', 'PHONG_KINH_DOANH', 'MVN'), 'MIG'), false);
assert.equal(canEditContractSetup(user('STAFF', 'PHONG_KINH_DOANH', 'MIG', 'LOCKED'), 'MIG'), false);
assert.equal(canEditContractSetup(user('STAFF', 'PHONG_QA_QC'), 'MIG'), false);
assert.equal(canEditContractSetup(user('STAFF', 'BAN_TONG_GIAM_DOC', 'MVN'), 'MIG'), true);
assert.equal(canFreezeDesign(user('DEPT_HEAD', 'KHOI_RD_CONG_NGHE'), 'MIG'), true);
assert.equal(canFreezeDesign(user('DEPT_HEAD', 'KHOI_RD_CONG_NGHE', 'MVN'), 'MIG'), false);
assert.equal(canFreezeDesign(user('STAFF', 'KHOI_RD_CONG_NGHE'), 'MIG'), false);
assert.equal(canFreezeDesign(user('STAFF', 'PHONG_KINH_DOANH'), 'MIG'), false);

// Đợt đặt hàng trong hợp đồng khung.
const base = { id: 'co-1', poCode: ' PO-01 ', description: 'Board A', quantity: 10, unitPriceVnd: 2000, deliveryDate: '2026-12-01', uid: 'u1', now: '2026-11-06T00:00:00.000Z' };
const call = buildCallOff(base);
assert.ok(call.ok && call.value.poCode === 'PO-01');
assert.equal(buildCallOff({ ...base, poCode: ' ' }).ok, false);
assert.equal(buildCallOff({ ...base, quantity: 0 }).ok, false);
assert.equal(buildCallOff({ ...base, quantity: 1.5 }).ok, false);
assert.equal(buildCallOff({ ...base, unitPriceVnd: -1 }).ok, false);
assert.equal(buildCallOff({ ...base, deliveryDate: '' }).ok, false);
assert.equal(callOffTotal([{ quantity: 10, unitPriceVnd: 2000 }, { quantity: 1, unitPriceVnd: 500 }]), 20500);
assert.equal(callOffTotal(undefined), 0);

// Hợp tác làm sản phẩm.
assert.equal(buildSharing({ sharingMethod: 'X', companySharePercent: 0 }).ok, false);
const own = buildSharing({ sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 40 });
assert.ok(own.ok && own.value.companySharePercent === 0);
assert.equal(buildSharing({ sharingMethod: 'CHIA_LOI_NHUAN', companySharePercent: 0 }).ok, false);
assert.equal(buildSharing({ sharingMethod: 'CHIA_LOI_NHUAN', companySharePercent: 100 }).ok, false);
assert.equal(buildSharing({ sharingMethod: 'CHIA_LOI_NHUAN', companySharePercent: 60 }).ok, true);
assert.equal(buildCollabItem({ id: 'a', owner: 'X', scope: 'Vỏ nhựa', uid: 'u', now: 't' }).ok, false);
assert.equal(buildCollabItem({ id: 'a', owner: 'DOI_TAC', scope: ' ', uid: 'u', now: 't' }).ok, false);
const plastic = buildCollabItem({ id: 'a', owner: 'DOI_TAC', scope: 'Vỏ nhựa', uid: 'u', now: 't' });
const board = buildCollabItem({ id: 'b', owner: 'CONG_TY', scope: 'Mạch điện tử', uid: 'u', now: 't' });
assert.ok(plastic.ok && board.ok);
if (plastic.ok && board.ok) {
  const items = [plastic.value, board.value];
  const collaboration = { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH' as const, companySharePercent: 0, items };
  assert.equal(pendingPartnerItems(items, undefined), 1);
  assert.equal(contractMassProductionGate({ contractModel: 'HOP_TAC_SAN_PHAM', collaboration }).ok, false);
  // DA_NHAN do trình duyệt ghi lên phần việc không đủ: phải có biên nhận máy chủ (partnerReceipts).
  const forged = items.map((item) => (item.id === 'a' ? { ...item, status: 'DA_NHAN' as const, receivedByUid: 'u2', receivedAt: 'n' } : item));
  assert.equal(pendingPartnerItems(forged, undefined), 1);
  assert.equal(contractMassProductionGate({ contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { ...collaboration, items: forged } }).ok, false);
  const receipt = { itemId: 'a', scope: 'Vỏ nhựa', qty: 10, unit: 'cái', note: '', by: 'Kho', byUid: 'u2', at: 'n', stockVoucherId: '', stockVoucherCode: '' };
  assert.equal(partnerItemReceived({ id: 'a' }, { a: receipt }), true);
  assert.equal(partnerItemReceived({ id: 'a' }, { a: { ...receipt, byUid: '' } }), false);
  assert.equal(pendingPartnerItems(items, { a: receipt }), 0);
  assert.equal(
    contractMassProductionGate({ contractModel: 'HOP_TAC_SAN_PHAM', collaboration, partnerReceipts: { a: receipt } }).ok,
    true
  );
  assert.equal(buildPartnerReceiptInput({ qty: 0, unit: '', note: '', stockVoucherCode: '' }).ok, false);
assert.equal(buildPartnerReceiptInput({ qty: Number.NaN, unit: '', note: '', stockVoucherCode: '' }).ok, false);
assert.equal(buildPartnerReceiptInput({ qty: 5, unit: 'x'.repeat(21), note: '', stockVoucherCode: '' }).ok, false);
const partnerInput = buildPartnerReceiptInput({ qty: 5, unit: ' cái ', note: ' đủ ', stockVoucherCode: ' PN-1 ' });
assert.ok(partnerInput.ok && partnerInput.value.unit === 'cái' && partnerInput.value.stockVoucherCode === 'PN-1');
}
assert.equal(contractMassProductionGate({ contractModel: 'HOP_TAC_SAN_PHAM' }).ok, true);

// Giải pháp, đề tài khoa học.
assert.equal(contractMassProductionGate({ contractModel: 'GIAI_PHAP_DE_TAI' }).ok, false);
const ms = { id: 'm1', title: 'Mốc 1', deliverable: 'Báo cáo', budgetVnd: 1000.4, dueDate: '2026-12-31', uid: 'u', now: 't' };
assert.equal(buildMilestone({ ...ms, title: ' ' }).ok, false);
assert.equal(buildMilestone({ ...ms, deliverable: '' }).ok, false);
assert.equal(buildMilestone({ ...ms, budgetVnd: -1 }).ok, false);
assert.equal(buildMilestone({ ...ms, dueDate: '' }).ok, false);
const m1 = buildMilestone(ms);
const m2 = buildMilestone({ ...ms, id: 'm2', budgetVnd: 500 });
assert.ok(m1.ok && m2.ok);
if (m1.ok && m2.ok) {
  assert.equal(m1.value.budgetVnd, 1000);
  const list = [m1.value, m2.value];
  assert.deepEqual(milestoneSummary(list), { total: 2, accepted: 0, budgetVnd: 1500, acceptedBudgetVnd: 0 });
  assert.equal(acceptMilestone(list, 'z', 'b', 'n').ok, false);
  const done = acceptMilestone(list, 'm1', 'b', 'n');
  assert.ok(done.ok);
  if (done.ok) {
    assert.equal(done.value[0].acceptedByUid, 'b');
    assert.deepEqual(milestoneSummary(done.value), { total: 2, accepted: 1, budgetVnd: 1500, acceptedBudgetVnd: 1000 });
    assert.equal(acceptMilestone(done.value, 'm1', 'b', 'n').ok, false);
  }
}
assert.deepEqual(milestoneSummary(undefined), { total: 0, accepted: 0, budgetVnd: 0, acceptedBudgetVnd: 0 });

console.log('contractModel.test.ts: all assertions passed');
