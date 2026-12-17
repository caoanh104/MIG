/**
 * Chốt BOM, phiếu bàn giao nội bộ, chuyển giao thiết kế R&D, tiến độ mốc R&D (writeOrderFlow / readOrderFlow)
 * và chặn lập lô khi BOM chưa chốt (writeOrderLots). Chạy thuần: tsx functions/src/orderFlow.test.ts
 */
import assert from 'node:assert/strict';
import { bomLockedGate, type Doc } from './orderFlow';
import { planOrderFlowWrite, readOrderFlowDocs } from './orderFlowWrite';
import { planOrderLotWrites, type LotWrite } from './orderLotsWrite';
import type { Caller } from './attendanceWrite';

const NOW = '2026-12-17T03:00:00.000Z';

function person(uid: string, departmentCode: string, extra: Doc = {}): Doc {
  return { id: uid, email: `${uid}@mig.com.vn`, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra };
}

const people: Record<string, Doc> = {
  cn: person('cn', 'KHOI_RD_CONG_NGHE'),
  cnHead: person('cnHead', 'KHOI_RD_CONG_NGHE', { role: 'DEPT_HEAD' }),
  cn2: person('cn2', 'KHOI_RD_CONG_NGHE'),
  sx: person('sx', 'KHOI_SAN_XUAT_MES'),
  kd: person('kd', 'PHONG_KINH_DOANH'),
  kd2: person('kd2', 'PHONG_KINH_DOANH'),
  qa: person('qa', 'PHONG_QA_QC'),
  board: person('board', 'BAN_TONG_GIAM_DOC'),
  mvnCn: person('mvnCn', 'KHOI_RD_CONG_NGHE', { role: 'DEPT_HEAD', entity: 'MVN' }),
  // Kiêm nhiệm Ban Công nghệ còn hạn.
  extraCn: person('extraCn', 'PHONG_QA_QC', { extraDeptUntil: { KHOI_RD_CONG_NGHE: Date.parse('2027-12-31T00:00:00Z') } }),
  // Trưởng Ban Công nghệ kiêm nhiệm (quyền trưởng phòng ở phòng kiêm nhiệm còn hạn).
  extraHead: person('extraHead', 'PHONG_QA_QC', {
    extraDeptUntil: { KHOI_RD_CONG_NGHE: Date.parse('2027-12-31T00:00:00Z') },
    extraDeptHeadUntil: { KHOI_RD_CONG_NGHE: Date.parse('2027-12-31T00:00:00Z') },
  }),
};

const caller = (uid: string): Caller => ({ uid, email: `${uid}@mig.com.vn`, emailVerified: true, claims: { email_verified: true } });

function makeStore() {
  const docs: Record<string, Doc> = {
    'erp_contracts/ct-1': { id: 'ct-1', entity: 'MIG', code: 'HD-1', orderType: 'SAN_PHAM_MOI' },
    'erp_contracts/ct-rd': { id: 'ct-rd', entity: 'MIG', code: 'HD-RD', orderType: 'NGHIEN_CUU_PHAT_TRIEN' },
    'erp_execution_plans/plan-1': { id: 'plan-1', entity: 'MIG', contractId: 'ct-1', contractCode: 'HD-1', status: 'APPROVED', orderType: 'SAN_PHAM_MOI', milestones: [] },
    'erp_execution_plans/plan-draft': { id: 'plan-draft', entity: 'MIG', contractId: 'ct-1', status: 'PENDING', milestones: [] },
    'erp_execution_plans/plan-rd': {
      id: 'plan-rd', entity: 'MIG', contractId: 'ct-rd', contractCode: 'HD-RD', status: 'APPROVED', orderType: 'NGHIEN_CUU_PHAT_TRIEN',
      requesterUid: 'kd',
      milestones: [
        { id: 'm1', title: 'Thiết kế', phase: 'THIET_KE' },
        { id: 'm2', title: 'Làm mẫu', phase: 'MAU' },
        { id: 'm3', title: 'Thử nghiệm', phase: 'THU_NGHIEM' },
        { id: 'm4', title: 'Hoàn thiện', phase: 'HOAN_THIEN' },
        { id: 'm5', title: 'Chuyển giao', phase: 'CHUYEN_GIAO' },
      ],
    },
    'erp_ecn/ecn-ok': { id: 'ecn-ok', entity: 'MIG', status: 'APPROVED' },
    'erp_ecn/ecn-draft': { id: 'ecn-draft', entity: 'MIG', status: 'DRAFT' },
    'erp_ecn/ecn-mvn': { id: 'ecn-mvn', entity: 'MVN', status: 'APPROVED' },
    'erp_ecn/idea-1': { id: 'idea-1', entity: 'MIG', status: 'APPROVED', recordKind: 'PRODUCT_IDEA' },
    'erp_order_lots/lot-a': { id: 'lot-a', entity: 'MIG', contractId: 'ct-1', planId: 'plan-1', lotCode: 'LO-A', quantityAccepted: 90, quantityRejected: 10, boardQuality: { by: 'b' } },
    'erp_order_lots/lot-b': { id: 'lot-b', entity: 'MIG', contractId: 'ct-1', planId: 'plan-1', lotCode: 'LO-B', quantityAccepted: 50, quantityRejected: 0, boardQuality: null },
    'erp_order_lots/lot-c': { id: 'lot-c', entity: 'MIG', contractId: 'ct-1', planId: 'plan-1', lotCode: 'LO-C', quantityAccepted: 40, quantityRejected: 5, boardQuality: { by: 'b' } },
  };
  for (const [uid, p] of Object.entries(people)) docs[`erp_users/${uid}`] = p;
  const read = async (path: string) => (docs[path] ? { ...docs[path] } : null);
  const query = async (collection: string, field: string, value: string) =>
    Object.entries(docs)
      .filter(([path, d]) => path.startsWith(`${collection}/`) && path.split('/').length === 2 && d[field] === value)
      .map(([, d]) => ({ ...d }));
  let seq = 0;
  const write = async (uid: string, input: Doc) => {
    const r = await planOrderFlowWrite(caller(uid), input, read, query, NOW, () => `ho-t${++seq}`);
    if (r.ok) docs[`erp_order_flow/${r.id}`] = r.data;
    return r;
  };
  return { docs, read, query, write };
}

const lines = [
  { id: 'l1', itemCode: 'PCB-01', description: 'Bo mạch', unit: 'Cái', quantity: 100, unitCost: 50000 },
  { id: 'l2', itemCode: 'IC-02', description: 'Chip', unit: 'Cái', quantity: 200, unitCost: 10000 },
];

function expectFail(r: { ok: boolean; code?: string; message?: string }, code: string, label: string, text?: string) {
  assert.equal(r.ok, false, `${label}: phải bị từ chối`);
  assert.equal(r.code, code, `${label}: ${JSON.stringify(r)}`);
  if (text) assert.ok(String(r.message).includes(text), `${label}: ${r.message}`);
}

async function main() {
  const s = makeStore();

  // ---- BOM ----
  expectFail(await s.write('kd', { action: 'bomSave', contractId: 'ct-1', lines, orderQuantity: 100 }), 'permission-denied', 'KD không soạn BOM');
  expectFail(await s.write('mvnCn', { action: 'bomSave', contractId: 'ct-1', lines, orderQuantity: 100 }), 'permission-denied', 'Ban CN pháp nhân khác');
  expectFail(await s.write('cn', { action: 'bomSave', contractId: 'ct-x', lines, orderQuantity: 100 }), 'not-found', 'hợp đồng không có');
  expectFail(await s.write('cn', { action: 'bomSave', contractId: 'ct-1', lines: [], orderQuantity: 100 }), 'invalid-argument', 'BOM rỗng');
  expectFail(
    await s.write('cn', { action: 'bomSave', contractId: 'ct-1', lines: [{ itemCode: 'A', quantity: 0 }], orderQuantity: 100 }),
    'invalid-argument',
    'số lượng 0'
  );
  const saved = await s.write('extraCn', { action: 'bomSave', contractId: 'ct-1', lines, orderQuantity: 100 });
  assert.ok(saved.ok, `người kiêm nhiệm Ban CN soạn được: ${JSON.stringify(saved)}`);
  assert.equal(saved.ok && saved.id, 'bom-ct-1');
  assert.equal(saved.ok && saved.data.status, 'DRAFT');
  assert.equal(saved.ok && saved.data.version, 1);
  assert.equal(saved.ok && saved.data.total, 100 * 50000 + 200 * 10000);
  assert.equal(saved.ok && saved.data.contractCode, 'HD-1');

  // Chưa chốt BOM: chặn lập lô sản xuất mới ở writeOrderLots.
  assert.equal(bomLockedGate(null).ok, false);
  const lotDocs: Doc = { 'erp_order_acceptance/plan-1': { id: 'plan-1', planId: 'plan-1', entity: 'MIG', contractId: 'ct-1', massOpen: true } };
  const lotRead = async (path: string) => (lotDocs[path] as Doc | undefined) ?? (await s.read(path));
  const lotCreate: LotWrite[] = [{
    id: 'lot-new',
    data: {
      id: 'lot-new', planId: 'plan-1', entity: 'MIG', contractId: 'ct-1', lotCode: 'LO-N', quantityAccepted: 5, quantityRejected: 0,
      ncrId: '', note: '', linkedShipmentId: '', acceptedFloor: 0, updatedAt: NOW, updatedByUid: 'qa',
    },
    merge: false,
  }];
  const blocked = await planOrderLotWrites(caller('qa'), lotCreate, lotRead);
  assert.ok(!blocked.ok && blocked.code === 'failed-precondition' && blocked.message.includes('chưa chốt'), JSON.stringify(blocked));

  // Chốt: chỉ Trưởng Ban CN / Ban TGĐ.
  expectFail(await s.write('cn', { action: 'bomLock', contractId: 'ct-1' }), 'permission-denied', 'nhân viên Ban CN không chốt');
  expectFail(await s.write('cnHead', { action: 'bomLock', contractId: 'ct-1', expectVersion: 2 }), 'aborted', 'sai phiên bản');
  const locked = await s.write('cnHead', { action: 'bomLock', contractId: 'ct-1', expectVersion: 1 });
  assert.ok(locked.ok, JSON.stringify(locked));
  assert.equal(locked.ok && locked.data.status, 'LOCKED');
  assert.equal(locked.ok && locked.data.lockedByUid, 'cnHead');
  assert.equal(locked.ok && locked.data.lockedAt, NOW);

  const allowed = await planOrderLotWrites(caller('qa'), lotCreate, lotRead);
  assert.ok(allowed.ok, `BOM đã chốt thì lập lô được: ${JSON.stringify(allowed)}`);

  // Đã chốt: khóa sửa.
  expectFail(await s.write('cn', { action: 'bomSave', contractId: 'ct-1', lines, orderQuantity: 100 }), 'failed-precondition', 'BOM đã chốt', 'mở phiên bản mới');
  // Mở phiên bản mới: phải có lý do; ECN nếu có phải đã duyệt, cùng pháp nhân, đúng loại ECN.
  expectFail(await s.write('cn', { action: 'bomReopen', contractId: 'ct-1', reason: 'Đổi chip theo ECN' }), 'permission-denied', 'nhân viên không mở');
  expectFail(await s.write('cnHead', { action: 'bomReopen', contractId: 'ct-1', reason: 'ab' }), 'invalid-argument', 'lý do ngắn');
  expectFail(await s.write('cnHead', { action: 'bomReopen', contractId: 'ct-1', reason: 'Đổi chip', ecnId: 'ecn-draft' }), 'failed-precondition', 'ECN nháp');
  expectFail(await s.write('cnHead', { action: 'bomReopen', contractId: 'ct-1', reason: 'Đổi chip', ecnId: 'ecn-mvn' }), 'invalid-argument', 'ECN pháp nhân khác');
  expectFail(await s.write('cnHead', { action: 'bomReopen', contractId: 'ct-1', reason: 'Đổi chip', ecnId: 'idea-1' }), 'invalid-argument', 'không phải ECN');
  expectFail(await s.write('cnHead', { action: 'bomReopen', contractId: 'ct-1', reason: 'Đổi chip', ecnId: 'ecn-none' }), 'not-found', 'ECN không có');
  const reopened = await s.write('board', { action: 'bomReopen', contractId: 'ct-1', reason: 'Đổi chip IC-02 sang IC-03', ecnId: 'ecn-ok' });
  assert.ok(reopened.ok, JSON.stringify(reopened));
  assert.equal(reopened.ok && reopened.data.version, 2);
  assert.equal(reopened.ok && reopened.data.status, 'DRAFT');
  assert.equal(reopened.ok && reopened.data.ecnId, 'ecn-ok');
  const versions = reopened.ok ? (reopened.data.versions as Doc[]) : [];
  assert.equal(versions.length, 1);
  assert.equal(versions[0].version, 1);
  assert.equal(versions[0].lockedByUid, 'cnHead');
  // Đang mở phiên bản mới: lập lô mới lại bị chặn.
  const blockedAgain = await planOrderLotWrites(caller('qa'), [{ ...lotCreate[0], id: 'lot-new2', data: { ...lotCreate[0].data, id: 'lot-new2' } }], lotRead);
  assert.ok(!blockedAgain.ok && blockedAgain.message.includes('phiên bản 2'), JSON.stringify(blockedAgain));
  const edited = await s.write('cn', { action: 'bomSave', contractId: 'ct-1', lines: [lines[0]], orderQuantity: 100, expectVersion: 2 });
  assert.ok(edited.ok && edited.data.total === 5_000_000, JSON.stringify(edited));
  assert.ok((await s.write('extraHead', { action: 'bomLock', contractId: 'ct-1' })).ok, 'trưởng phòng kiêm nhiệm chốt được');

  // ---- Phiếu bàn giao SX/CN → KD ----
  const base = { action: 'handoverCreate', type: 'SX_KD', contractId: 'ct-1', planId: 'plan-1', product: 'Bộ điều khiển', documents: [{ name: 'HDSD', link: 'https://drive/x' }] };
  expectFail(await s.write('kd', { ...base, lotIds: ['lot-a'] }), 'permission-denied', 'KD không tự lập phiếu giao cho mình');
  expectFail(await s.write('sx', { ...base, planId: 'plan-draft', lotIds: ['lot-a'] }), 'failed-precondition', 'kế hoạch chưa duyệt');
  expectFail(await s.write('sx', { ...base, lotIds: [] }), 'invalid-argument', 'phải chọn lô');
  expectFail(await s.write('sx', { ...base, lotIds: ['lot-b'] }), 'failed-precondition', 'lô chưa duyệt chất lượng', 'LO-B');
  expectFail(await s.write('sx', { ...base, documents: [], lotIds: ['lot-a'] }), 'invalid-argument', 'thiếu tài liệu');
  expectFail(await s.write('sx', { ...base, documents: [{ name: 'X', link: 'javascript:alert(1)' }], lotIds: ['lot-a'] }), 'invalid-argument', 'link lạ');
  const ho = await s.write('sx', { ...base, lotIds: ['lot-a', 'lot-c'], quantityPassed: 999 });
  assert.ok(ho.ok, JSON.stringify(ho));
  const hoId = ho.ok ? ho.id : '';
  assert.equal(ho.ok && ho.data.quantityPassed, 130, 'số đạt lấy từ lô, không lấy số nhập tay');
  assert.equal(ho.ok && ho.data.quantityFailed, 15);
  assert.equal(ho.ok && ho.data.status, 'SENT');
  expectFail(await s.write('cn', { ...base, lotIds: ['lot-a'] }), 'failed-precondition', 'lô đã ở phiếu khác');

  // KD xác nhận nhận; người giao không tự nhận.
  expectFail(await s.write('sx', { action: 'handoverReceive', handoverId: hoId, decision: 'RECEIVE' }), 'permission-denied', 'người giao không tự nhận');
  expectFail(await s.write('qa', { action: 'handoverReceive', handoverId: hoId, decision: 'RECEIVE' }), 'permission-denied', 'QA không nhận thay KD');
  expectFail(await s.write('kd', { action: 'handoverAccept', handoverId: hoId, side: 'SALES' }), 'failed-precondition', 'nghiệm thu trước khi nhận');
  const received = await s.write('kd', { action: 'handoverReceive', handoverId: hoId, decision: 'RECEIVE' });
  assert.ok(received.ok && received.data.status === 'RECEIVED' && received.data.receivedByUid === 'kd', JSON.stringify(received));
  expectFail(await s.write('kd2', { action: 'handoverReceive', handoverId: hoId, decision: 'RECEIVE' }), 'failed-precondition', 'nhận hai lần');

  // Nghiệm thu nội bộ: KD và Ban CN, hai người khác nhau.
  expectFail(await s.write('sx', { action: 'handoverAccept', handoverId: hoId, side: 'TECH' }), 'permission-denied', 'SX không nghiệm thu phần CN');
  const salesOk = await s.write('kd', { action: 'handoverAccept', handoverId: hoId, side: 'SALES', note: 'Đủ hàng' });
  assert.ok(salesOk.ok && salesOk.data.status === 'RECEIVED', JSON.stringify(salesOk));
  expectFail(await s.write('kd2', { action: 'handoverAccept', handoverId: hoId, side: 'SALES' }), 'failed-precondition', 'KD ký lần hai');
  expectFail(await s.write('kd', { action: 'handoverAccept', handoverId: hoId, side: 'TECH' }), 'permission-denied', 'KD không ký phần CN');
  const both = await s.write('cn2', { action: 'handoverAccept', handoverId: hoId, side: 'TECH' });
  assert.ok(both.ok && both.data.status === 'ACCEPTED', JSON.stringify(both));

  // Ban TGĐ ký một bên thì bên kia phải là người khác.
  const ho2 = await s.write('cn', { ...base, lotIds: [], quantityPassed: 1, quantityFailed: 0 });
  expectFail(ho2, 'invalid-argument', 'hợp đồng có lô thì phải chọn lô');

  // Trả lại phải có lý do; lô của phiếu bị trả lại được bàn giao lại.
  const s2 = makeStore();
  const r1 = await s2.write('sx', { ...base, lotIds: ['lot-a'] });
  assert.ok(r1.ok);
  expectFail(await s2.write('kd', { action: 'handoverReceive', handoverId: r1.ok ? r1.id : '', decision: 'RETURN', reason: '' }), 'invalid-argument', 'trả lại không lý do');
  const ret = await s2.write('kd', { action: 'handoverReceive', handoverId: r1.ok ? r1.id : '', decision: 'RETURN', reason: 'Thiếu hướng dẫn lắp đặt' });
  assert.ok(ret.ok && ret.data.status === 'RETURNED');
  assert.ok((await s2.write('sx', { ...base, lotIds: ['lot-a'] })).ok, 'lô của phiếu trả lại được bàn giao lại');
  const boardHo = await s2.write('sx', { ...base, lotIds: ['lot-c'] });
  const boardId = boardHo.ok ? boardHo.id : '';
  assert.ok((await s2.write('board', { action: 'handoverReceive', handoverId: boardId, decision: 'RECEIVE' })).ok);
  assert.ok((await s2.write('board', { action: 'handoverAccept', handoverId: boardId, side: 'SALES' })).ok);
  expectFail(await s2.write('board', { action: 'handoverAccept', handoverId: boardId, side: 'TECH' }), 'failed-precondition', 'một người ký cả hai bên', 'hai người khác nhau');

  // Hợp đồng không có lô: nhập số lượng tay.
  s2.docs['erp_contracts/ct-2'] = { id: 'ct-2', entity: 'MIG', code: 'HD-2' };
  s2.docs['erp_execution_plans/plan-2'] = { id: 'plan-2', entity: 'MIG', contractId: 'ct-2', status: 'APPROVED', milestones: [] };
  expectFail(await s2.write('cn', { ...base, contractId: 'ct-2', planId: 'plan-2', quantityPassed: 0, quantityFailed: 0 }), 'invalid-argument', 'số lượng 0');
  const manual = await s2.write('cn', { ...base, contractId: 'ct-2', planId: 'plan-2', quantityPassed: 8, quantityFailed: 2 });
  assert.ok(manual.ok && manual.data.quantityPassed === 8 && manual.data.quantityFailed === 2, JSON.stringify(manual));
  expectFail(await s2.write('cn', { ...base, contractId: 'ct-2', planId: 'plan-1', quantityPassed: 1, quantityFailed: 0 }), 'not-found', 'kế hoạch của hợp đồng khác');

  // ---- R&D: chuyển giao thiết kế và tiến độ mốc ----
  const rdBase = { action: 'handoverCreate', type: 'RD_TRANSFER', contractId: 'ct-rd', planId: 'plan-rd', product: 'Mạch đo v1', documents: [{ name: 'Gerber', link: 'https://drive/g' }], toDept: 'KHOI_SAN_XUAT_MES' };
  expectFail(await s.write('sx', { ...rdBase, designVersion: 'Rev A' }), 'permission-denied', 'SX không lập phiếu chuyển giao R&D');
  expectFail(await s.write('cn', { ...rdBase, designVersion: '' }), 'invalid-argument', 'thiếu phiên bản thiết kế');
  expectFail(await s.write('cn', { ...rdBase, designVersion: 'Rev A', toDept: 'PHONG_KINH_DOANH' }), 'invalid-argument', 'đơn vị nhận sai');

  const step = (uid: string, milestoneId: string, status: string, note = '') =>
    s.write(uid, { action: 'rdStep', planId: 'plan-rd', milestoneId, status, note });
  expectFail(await step('sx', 'm1', 'DANG_LAM'), 'permission-denied', 'SX không cập nhật mốc R&D');
  expectFail(await s.write('cn', { action: 'rdStep', planId: 'plan-1', milestoneId: 'm1', status: 'XONG' }), 'invalid-argument', 'không phải đơn R&D');
  expectFail(await step('cn', 'm9', 'XONG'), 'not-found', 'mốc không có');
  expectFail(await step('cn', 'm1', 'VUONG'), 'invalid-argument', 'vướng không ghi chú');
  expectFail(await step('cn', 'm2', 'XONG'), 'failed-precondition', 'chưa xong thiết kế mà xong mẫu');
  for (const id of ['m1', 'm2', 'm3', 'm4']) assert.ok((await step('cn', id, 'XONG')).ok, `xong ${id}`);
  const progress = await step('kd', 'm5', 'DANG_LAM');
  assert.ok(progress.ok && progress.id === 'rdp-plan-rd', JSON.stringify(progress));
  expectFail(await step('cn', 'm5', 'XONG'), 'failed-precondition', 'chuyển giao chưa có phiếu', 'phiếu chuyển giao');
  const rdHo = await s.write('cn', { ...rdBase, designVersion: 'Rev B' });
  assert.ok(rdHo.ok && rdHo.data.designVersion === 'Rev B' && rdHo.data.toDept === 'KHOI_SAN_XUAT_MES', JSON.stringify(rdHo));
  expectFail(await step('cn', 'm5', 'XONG'), 'failed-precondition', 'phiếu chưa được nhận');
  expectFail(await s.write('kd', { action: 'handoverReceive', handoverId: rdHo.ok ? rdHo.id : '', decision: 'RECEIVE' }), 'permission-denied', 'KD không nhận phiếu R&D gửi SX');
  assert.ok((await s.write('sx', { action: 'handoverReceive', handoverId: rdHo.ok ? rdHo.id : '', decision: 'RECEIVE' })).ok);
  expectFail(await s.write('sx', { action: 'handoverAccept', handoverId: rdHo.ok ? rdHo.id : '', side: 'TECH' }), 'invalid-argument', 'phiếu R&D không nghiệm thu nội bộ');
  const done = await step('cn', 'm5', 'XONG');
  assert.ok(done.ok, JSON.stringify(done));
  const steps = done.ok ? (done.data.steps as Record<string, Doc>) : {};
  assert.equal(Object.keys(steps).length, 5);
  assert.equal(steps.m5.status, 'XONG');

  // ---- Đọc ----
  const readAll = await readOrderFlowDocs(caller('qa'), { contractId: 'ct-1' }, s.read, s.query);
  assert.ok(readAll.ok && readAll.docs.some((d) => d.kind === 'BOM') && readAll.docs.some((d) => d.kind === 'HANDOVER'));
  const byCode = await readOrderFlowDocs(caller('qa'), { contractCode: 'HD-1' }, s.read, s.query);
  assert.ok(byCode.ok && byCode.docs.length === 1 && byCode.docs[0].kind === 'BOM');
  const otherEntity = await readOrderFlowDocs(caller('mvnCn'), { contractId: 'ct-1' }, s.read, s.query);
  assert.equal(otherEntity.ok, false, 'pháp nhân khác không đọc được');
  const stranger = await readOrderFlowDocs(caller('ghost'), { contractId: 'ct-1' }, s.read, s.query);
  assert.equal(stranger.ok, false, 'không có hồ sơ thì không đọc');
  expectFail(await planOrderFlowWrite(caller('cn'), { action: 'drop' }, s.read, s.query, NOW, () => 'ho-x'), 'invalid-argument', 'thao tác lạ');

  console.log('orderFlow.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
