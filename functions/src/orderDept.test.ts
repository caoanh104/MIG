/**
 * Việc của P. Văn phòng và P. Đầu tư trong lưu đồ đơn hàng (writeOrderDept / readOrderDept).
 * Chạy thuần: tsx functions/src/orderDept.test.ts
 */
import assert from 'node:assert/strict';
import type { Doc } from './orderFlow';
import { paybackMonths, addYears, isDeptStepDoc } from './orderDept';
import { planOrderDeptWrite, readOrderDeptDocs } from './orderDeptWrite';
import { readOrderFlowDocs } from './orderFlowWrite';
import type { Caller } from './attendanceWrite';

const NOW = '2026-12-17T03:00:00.000Z';

function person(uid: string, departmentCode: string, extra: Doc = {}): Doc {
  return { id: uid, email: `${uid}@mig.com.vn`, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra };
}

const people: Record<string, Doc> = {
  kd: person('kd', 'PHONG_KINH_DOANH'),
  kd2: person('kd2', 'PHONG_KINH_DOANH'),
  sx: person('sx', 'KHOI_SAN_XUAT_MES'),
  vp: person('vp', 'PHONG_HANH_CHINH_NHAN_SU'),
  vp2: person('vp2', 'PHONG_HANH_CHINH_NHAN_SU'),
  tc: person('tc', 'PHONG_TAI_CHINH_KE_TOAN'),
  qa: person('qa', 'PHONG_QA_QC'),
  board: person('board', 'BAN_TONG_GIAM_DOC'),
  board2: person('board2', 'BAN_TONG_GIAM_DOC'),
  // Đơn vị "Đầu tư" ghi ở departmentName (chưa có nhóm quyền riêng).
  dt: person('dt', 'PHONG_HANH_CHINH_NHAN_SU', { departmentName: 'P. Đầu tư' }),
  mvnVp: person('mvnVp', 'PHONG_HANH_CHINH_NHAN_SU', { entity: 'MVN' }),
  mvnKd: person('mvnKd', 'PHONG_KINH_DOANH', { entity: 'MVN' }),
  // Kiêm nhiệm Văn phòng còn hạn.
  extraVp: person('extraVp', 'PHONG_QA_QC', { extraDeptUntil: { PHONG_HANH_CHINH_NHAN_SU: Date.parse('2027-12-31T00:00:00Z') } }),
  customer: person('customer', 'PHONG_KINH_DOANH', { accountKind: 'CUSTOMER' }),
};

const caller = (uid: string): Caller => ({ uid, email: `${uid}@mig.com.vn`, emailVerified: true, claims: { email_verified: true } });

function makeStore() {
  const docs: Record<string, Doc> = {
    'erp_contracts/ct-1': { id: 'ct-1', entity: 'MIG', code: 'HD-1', status: 'active' },
    'erp_contracts/ct-done': { id: 'ct-done', entity: 'MIG', code: 'HD-2', status: 'liquidated' },
    'erp_execution_plans/plan-1': { id: 'plan-1', entity: 'MIG', contractId: 'ct-1', status: 'APPROVED' },
    'erp_execution_plans/plan-x': { id: 'plan-x', entity: 'MIG', contractId: 'ct-other', status: 'APPROVED' },
    'erp_order_flow/bom-ct-1': { id: 'bom-ct-1', kind: 'BOM', entity: 'MIG', contractId: 'ct-1', contractCode: 'HD-1', status: 'DRAFT', version: 1 },
  };
  for (const [uid, p] of Object.entries(people)) docs[`erp_users/${uid}`] = p;
  const read = async (path: string) => (docs[path] ? { ...docs[path] } : null);
  const query = async (collection: string, field: string, value: string) =>
    Object.entries(docs)
      .filter(([path, d]) => path.startsWith(`${collection}/`) && d[field] === value)
      .map(([path, d]) => ({ id: path.split('/')[1], ...d }));
  let n = 0;
  const write = async (uid: string, data: Doc) => {
    const r = await planOrderDeptWrite(caller(uid), data, read, NOW, () => `inv-t${++n}`);
    if (r.ok) docs[`erp_order_flow/${r.id}`] = r.data;
    return r;
  };
  return { docs, read, query, write };
}

async function ok(p: Promise<{ ok: boolean; message?: string }>, label: string) {
  const r = await p;
  assert.equal(r.ok, true, `${label}: ${'message' in r ? r.message : ''}`);
  return r as { ok: true; id: string; data: Doc };
}
async function no(p: Promise<{ ok: boolean; code?: string; message?: string }>, code: string, label: string) {
  const r = await p;
  assert.equal(r.ok, false, `${label} phải bị chặn`);
  assert.equal(r.code, code, `${label}: ${r.message}`);
  return r;
}

// ---- Thuần ----
assert.equal(paybackMonths(1_200_000_000, 100_000_000), 12);
assert.equal(paybackMonths(1_000, 0), null);
assert.equal(paybackMonths(0, 10), null);
assert.equal(addYears('2026-12-17T03:00:00.000Z', 10), '2036-12-17');
assert.equal(isDeptStepDoc({ kind: 'INVEST' }), true);
assert.equal(isDeptStepDoc({ kind: 'BOM' }), false);

async function main() {
// ---- Pháp chế rà soát hợp đồng ----
{
  const s = makeStore();
  await no(s.write('vp', { action: 'legalRequest', contractId: 'ct-1' }), 'permission-denied', 'Văn phòng tự đề nghị');
  await no(s.write('mvnKd', { action: 'legalRequest', contractId: 'ct-1' }), 'permission-denied', 'KD khác pháp nhân');
  await ok(s.write('kd', { action: 'legalRequest', contractId: 'ct-1', note: 'Rà điều khoản phạt' }), 'KD đề nghị rà soát');
  await no(s.write('kd2', { action: 'legalRequest', contractId: 'ct-1' }), 'failed-precondition', 'Đề nghị lặp khi đang chờ');
  await no(s.write('kd', { action: 'legalReview', contractId: 'ct-1', result: 'OK' }), 'permission-denied', 'KD tự ghi ý kiến');
  await no(s.write('mvnVp', { action: 'legalReview', contractId: 'ct-1', result: 'OK' }), 'permission-denied', 'Văn phòng MVN');
  await no(s.write('vp', { action: 'legalReview', contractId: 'ct-1', result: 'FIX', note: 'x' }), 'invalid-argument', 'Cần sửa thiếu nội dung');
  const fix = await ok(s.write('vp', { action: 'legalReview', contractId: 'ct-1', result: 'FIX', note: 'Sửa điều 7 về phạt chậm giao' }), 'Văn phòng ghi cần sửa');
  assert.equal(fix.data.status, 'FIX');
  await no(s.write('vp', { action: 'legalReview', contractId: 'ct-1', result: 'OK' }), 'failed-precondition', 'Rà lại khi chưa gửi lại');
  const again = await ok(s.write('kd', { action: 'legalRequest', contractId: 'ct-1', note: 'Đã sửa điều 7' }), 'KD gửi lại');
  assert.equal(again.data.round, 2);
  const done = await ok(s.write('extraVp', { action: 'legalReview', contractId: 'ct-1', result: 'OK' }), 'Văn phòng kiêm nhiệm ghi đạt');
  assert.equal(done.data.status, 'OK');
  assert.equal(done.data.reviewedByUid, 'extraVp');
  await no(s.write('kd', { action: 'legalReview', contractId: 'ct-1', result: 'OK', ifMatch: 'cũ' }), 'aborted', 'ifMatch cũ');
}

// ---- Lưu trữ hồ sơ đơn ----
{
  const s = makeStore();
  const items = [{ key: 'HOP_DONG', label: 'Hợp đồng đã ký', form: 'GOC', copies: 2 }, { label: 'Hóa đơn', form: 'SAO' }];
  await no(s.write('kd', { action: 'archiveHandover', contractId: 'ct-1', items }), 'failed-precondition', 'Đơn chưa xong');
  await no(s.write('vp', { action: 'archiveHandover', contractId: 'ct-done', items }), 'permission-denied', 'Văn phòng tự bàn giao');
  await no(s.write('kd', { action: 'archiveHandover', contractId: 'ct-done', items: [] }), 'invalid-argument', 'Danh mục rỗng');
  await no(s.write('kd', { action: 'archiveHandover', contractId: 'ct-done', items: [{ label: 'A', form: 'X' }] }), 'invalid-argument', 'Hình thức sai');
  const h = await ok(s.write('kd', { action: 'archiveHandover', contractId: 'ct-done', items, note: 'Bộ hồ sơ đủ' }), 'KD bàn giao');
  assert.equal(h.data.status, 'HANDED');
  assert.equal((h.data.items as Doc[])[1].copies, 1);
  await no(s.write('kd', { action: 'archiveHandover', contractId: 'ct-done', items }), 'failed-precondition', 'Bàn giao lặp');
  await no(s.write('kd', { action: 'archiveReceive', contractId: 'ct-done', decision: 'ACCEPT', location: 'Tủ 2' }), 'permission-denied', 'KD tự nhận');
  await no(s.write('vp', { action: 'archiveReceive', contractId: 'ct-done', decision: 'ACCEPT', location: '' }), 'invalid-argument', 'Thiếu nơi lưu');
  await no(s.write('vp', { action: 'archiveReceive', contractId: 'ct-done', decision: 'ACCEPT', location: 'Tủ 2', retentionYears: 99 }), 'invalid-argument', 'Hạn lưu quá dài');
  const back = await ok(s.write('vp', { action: 'archiveReceive', contractId: 'ct-done', decision: 'RETURN', reason: 'Thiếu biên bản thanh lý' }), 'Văn phòng trả lại');
  assert.equal(back.data.status, 'RETURNED');
  await ok(s.write('kd2', { action: 'archiveHandover', contractId: 'ct-done', items, note: 'Bổ sung thanh lý' }), 'KD bàn giao lại');
  const saved = await ok(s.write('vp2', { action: 'archiveReceive', contractId: 'ct-done', decision: 'ACCEPT', location: 'Tủ 2 - Kệ B - Hộp 15', retentionYears: 5 }), 'Văn phòng lưu');
  assert.equal(saved.data.status, 'ARCHIVED');
  assert.equal(saved.data.retainUntil, '2031-12-17');
  await no(s.write('kd', { action: 'archiveHandover', contractId: 'ct-done', items }), 'failed-precondition', 'Đã lưu');
}

// ---- Đề xuất đầu tư ----
{
  const s = makeStore();
  const base = {
    action: 'investSave', contractId: 'ct-1', planId: 'plan-1', source: 'CONG_SUAT', category: 'MAY_MOC',
    title: 'Thêm máy gắp đặt SMT', need: 'Mốc 2 quá tải 140% công suất', amount: 1_200_000_000, monthlyBenefit: 100_000_000,
  };
  await no(s.write('qa', base), 'permission-denied', 'QA không báo nhu cầu');
  await no(s.write('mvnKd', base), 'permission-denied', 'Khác pháp nhân');
  await no(s.write('sx', { ...base, planId: 'plan-x' }), 'invalid-argument', 'Kế hoạch của hợp đồng khác');
  const created = await ok(s.write('sx', base), 'Sản xuất báo nhu cầu');
  const id = created.id;
  assert.equal(created.data.status, 'DRAFT');
  assert.equal(created.data.paybackMonths, 12);
  await no(s.write('sx', { action: 'investSubmit', id }), 'permission-denied', 'Sản xuất trình');
  // P. Đầu tư (theo tên đơn vị) chỉnh phương án và trình.
  await ok(s.write('dt', { ...base, id, amount: 900_000_000, benefitNote: 'Giảm thuê ngoài' }), 'Đầu tư sửa phương án');
  await no(s.write('kd', { ...base, id }), 'permission-denied', 'Người khác sửa');
  await ok(s.write('dt', { action: 'investSubmit', id }), 'Đầu tư trình');
  await no(s.write('dt', { ...base, id }), 'failed-precondition', 'Sửa khi đã trình');
  await no(s.write('board', { action: 'investDecide', id, decision: 'APPROVE' }), 'failed-precondition', 'Chưa có ý kiến TC-KT');
  await no(s.write('kd', { action: 'investFinance', id, verdict: 'OK', note: 'Đủ vốn quý 1' }), 'permission-denied', 'KD cho ý kiến vốn');
  await ok(s.write('tc', { action: 'investFinance', id, verdict: 'OK', note: 'Đủ vốn, giải ngân 2 đợt' }), 'TC-KT cho ý kiến');
  await no(s.write('dt', { action: 'investDecide', id, decision: 'APPROVE' }), 'permission-denied', 'Không phải Ban TGĐ');
  await no(s.write('board', { action: 'investDecide', id, decision: 'REJECT', note: '' }), 'invalid-argument', 'Từ chối thiếu lý do');
  await no(s.write('board', { action: 'investProgress', id, status: 'IMPLEMENTING', note: 'Đặt máy' }), 'failed-precondition', 'Triển khai khi chưa duyệt');
  const ap = await ok(s.write('board', { action: 'investDecide', id, decision: 'APPROVE', note: 'Đồng ý' }), 'Ban TGĐ duyệt');
  assert.equal(ap.data.status, 'APPROVED');
  await no(s.write('sx', { action: 'investProgress', id, status: 'IMPLEMENTING', note: 'Đặt máy' }), 'permission-denied', 'Sản xuất ghi triển khai');
  await ok(s.write('dt', { action: 'investProgress', id, status: 'IMPLEMENTING', note: 'Đã ký hợp đồng mua máy', spent: 300_000_000 }), 'Đầu tư ghi tiến độ');
  const fin = await ok(s.write('dt', { action: 'investProgress', id, status: 'DONE', note: 'Máy chạy thử đạt', spent: 600_000_000 }), 'Đưa vào sử dụng');
  assert.equal(fin.data.spent, 900_000_000);
  assert.equal((fin.data.progress as Doc[]).length, 2);
  await no(s.write('dt', { action: 'investProgress', id, status: 'IMPLEMENTING', note: 'Thêm' }), 'failed-precondition', 'Đã xong');

  // Ban TGĐ lập và trình thì người khác trong Ban TGĐ duyệt.
  const own = await ok(s.write('board', { ...base, title: 'Mở rộng chuyền 2' }), 'Ban TGĐ lập');
  await ok(s.write('board', { action: 'investSubmit', id: own.id }), 'Ban TGĐ trình');
  await ok(s.write('tc', { action: 'investFinance', id: own.id, verdict: 'CONCERN', note: 'Cần vay ngắn hạn' }), 'TC-KT lưu ý');
  await no(s.write('board', { action: 'investDecide', id: own.id, decision: 'APPROVE' }), 'permission-denied', 'Tự duyệt');
  const rej = await ok(s.write('board2', { action: 'investDecide', id: own.id, decision: 'REJECT', note: 'Chưa cân đối được vốn' }), 'Ban TGĐ khác từ chối');
  assert.equal(rej.data.status, 'REJECTED');
  await ok(s.write('board', { ...base, id: own.id, amount: 500_000_000 }), 'Sửa sau khi bị trả');
  const re = await ok(s.write('board', { action: 'investSubmit', id: own.id }), 'Trình lại');
  assert.equal(re.data.finance, null, 'Trình lại phải xin lại ý kiến TC-KT');

  // ---- Đọc ----
  const ids = async (uid: string, input: Doc) => {
    const r = await readOrderDeptDocs(caller(uid), input, s.read, s.query, NOW);
    return r.ok ? r.docs.map((d) => String(d.id)).sort() : null;
  };
  assert.deepEqual(await ids('qa', { contractId: 'ct-1' }), [], 'QA không thấy đề xuất đầu tư');
  assert.equal((await ids('sx', { contractId: 'ct-1' }))?.length, 2, 'Sản xuất thấy đề xuất của đơn');
  assert.deepEqual(await ids('mvnKd', { contractId: 'ct-1' }), [], 'Khác pháp nhân');
  assert.equal(await ids('kd', { scope: 'INVEST' }), null, 'KD không xem danh sách đầu tư');
  assert.equal((await ids('tc', { scope: 'INVEST' }))?.length, 2);
  assert.equal(await ids('kd', { scope: 'OFFICE' }), null);
  assert.equal(await ids('customer', { contractId: 'ct-1' }), null, 'Khách không đọc');
  // readOrderFlow không trả hồ sơ của P. Văn phòng / P. Đầu tư.
  const flow = await readOrderFlowDocs(caller('qa'), { contractId: 'ct-1' }, s.read, s.query);
  assert.deepEqual(flow.docs.map((d) => d.kind), ['BOM']);
}

}

main().then(() => console.log('orderDept.test.ts: ok')).catch((error) => {
  console.error(error);
  process.exit(1);
});
