/**
 * Mua hàng: đề nghị mua từ BOM đã chốt / lập tay, trình duyệt (tờ trình apr-stk-), tuyến duyệt theo ngưỡng,
 * PO từ đề nghị đã duyệt + báo giá đầu vào, nhận hàng nhập kho theo PO (thiếu / thừa), đóng PO.
 * Chạy thuần: tsx functions/src/stockPurchase.test.ts
 */
import assert from 'node:assert/strict';
import { itemDocId, type Doc } from './stock';
import { planStockWrite } from './stockWrite';
import type { Caller } from './attendanceWrite';

const NOW = '2026-12-17T03:00:00.000Z';
const TODAY = '2026-12-17';

function person(uid: string, departmentCode: string, extra: Doc = {}): Doc {
  return { id: uid, email: `${uid}@mig.com.vn`, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra };
}

const store: Record<string, Doc> = {
  'erp_users/mh': person('mh', 'PHONG_MUA_HANG_KHO'),
  'erp_users/mhHead': person('mhHead', 'PHONG_MUA_HANG_KHO', { role: 'DEPT_HEAD' }),
  'erp_users/cn': person('cn', 'KHOI_RD_CONG_NGHE'),
  'erp_users/kd': person('kd', 'PHONG_KINH_DOANH'),
  'erp_users/kt': person('kt', 'PHONG_TAI_CHINH_KE_TOAN'),
  'erp_users/hc': person('hc', 'PHONG_HANH_CHINH_NHAN_SU', { role: 'DEPT_HEAD' }),
  'erp_users/board': person('board', 'BAN_TONG_GIAM_DOC'),
  'erp_contracts/ct-1': { id: 'ct-1', entity: 'MIG', code: 'HD-1', opportunityId: 'lead-1' },
  'erp_order_flow/bom-ct-1': {
    id: 'bom-ct-1', kind: 'BOM', entity: 'MIG', contractId: 'ct-1', status: 'LOCKED', version: 2, orderQuantity: 10,
    lines: [
      { id: 'l1', itemCode: 'R', quantity: 50, unitCost: 1000 },
      { id: 'l2', itemCode: 'IC', quantity: 20, unitCost: 5000 },
    ],
  },
  'erp_suppliers/sup-1': { id: 'sup-1', name: 'DigiKey', contact: 'sales@x', items: 'IC', entity: 'MIG' },
  'erp_suppliers/sup-mvn': { id: 'sup-mvn', name: 'NCC MVN', contact: 'x', items: 'x', entity: 'MVN' },
  'erp_leads/lead-1': {
    id: 'lead-1', entity: 'MIG',
    inputQuotes: [
      { id: 'q1', supplierId: 'sup-1', supplierName: 'DigiKey', item: 'IC', quantity: 20, unitPriceVnd: 4800, leadTimeDays: 14 },
      { id: 'q2', supplierId: 'sup-other', supplierName: 'Khác', item: 'IC', quantity: 20, unitPriceVnd: 4000, leadTimeDays: 14 },
    ],
  },
};

const caller = (uid: string): Caller => ({ uid, email: `${uid}@mig.com.vn`, emailVerified: true, claims: { email_verified: true } });
let seq = 0;
let clock = Date.parse(NOW) - 3600 * 1000;

async function run(uid: string, data: Doc) {
  const at = new Date((clock += 1000)).toISOString();
  const read = async (path: string) => (store[path] ? JSON.parse(JSON.stringify(store[path])) as Doc : null);
  const query = async (collection: string, equals: Record<string, string>) =>
    Object.entries(store)
      .filter(([path, d]) => path.startsWith(`${collection}/`) && Object.entries(equals).every(([f, v]) => d[f] === v))
      .map(([, d]) => JSON.parse(JSON.stringify(d)) as Doc);
  const r = await planStockWrite(caller(uid), data, read, query, at, (p) => `${p}-${++seq}`);
  if (r.ok) for (const w of r.writes) store[`${w.collection || 'erp_stock'}/${w.id}`] = w.data;
  return r;
}
const get = (id: string) => store[`erp_stock/${id}`];
const ok = (r: Awaited<ReturnType<typeof run>>) => {
  assert.ok(r.ok, JSON.stringify(r));
  return r as Extract<typeof r, { ok: true }>;
};
const fail = (r: Awaited<ReturnType<typeof run>>, code: string) => {
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal((r as { code: string }).code, code, JSON.stringify(r));
};
const prLine = (id: string, code: string) => (get(id).lines as Doc[]).find((l) => l.itemCode === code) as Doc;

async function main() {
  ok(await run('mh', { action: 'warehouseSave', entity: 'MIG', code: 'KHO', name: 'Kho', ifMatch: '' }));
  for (const code of ['R', 'IC']) ok(await run('mh', { action: 'itemSave', entity: 'MIG', code, name: code, unit: 'Cái', group: 'NVL', ifMatch: '' }));
  ok(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'TON_DAU', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 10, unitCost: 900 }] }));

  // Đề nghị từ BOM: R 50 − tồn trống 10 = 40; IC 20. Phòng khác (HCNS) không lập.
  fail(await run('hc', { action: 'prFromBom', entity: 'MIG', contractId: 'ct-1' }), 'permission-denied');
  const pr = ok(await run('cn', { action: 'prFromBom', entity: 'MIG', contractId: 'ct-1' }));
  const p1 = get(pr.id);
  assert.equal(p1.code, 'DN-2026-0001');
  assert.equal(p1.status, 'NHAP');
  assert.equal(p1.source, 'BOM');
  assert.equal(prLine(pr.id, 'R').qty, 40);
  assert.equal(prLine(pr.id, 'R').freeQty, 10);
  assert.equal(prLine(pr.id, 'IC').qty, 20);
  assert.equal(prLine(pr.id, 'IC').estUnitPrice, 5000);
  // Đề nghị đang mở đã lo đủ: lập lại không ra gì.
  fail(await run('cn', { action: 'prFromBom', entity: 'MIG', contractId: 'ct-1' }), 'failed-precondition');

  // Sửa nháp: người lập hoặc Mua hàng.
  const edit = { action: 'prSave', entity: 'MIG', id: pr.id, lines: [{ itemCode: 'R', qty: 45, estUnitPrice: 1000 }, { itemCode: 'IC', qty: 20, estUnitPrice: 5000 }], neededBy: '2027-01-10' };
  fail(await run('kd', edit), 'permission-denied');
  ok(await run('cn', edit));
  assert.equal(get(pr.id).total, 145000);
  fail(await run('cn', { ...edit, lines: [{ itemCode: 'CHUA-CO', qty: 1 }] }), 'invalid-argument');

  // Trình: dưới ngưỡng → Trưởng P. Mua hàng. Tờ trình apr-stk- trong erp_approvals.
  ok(await run('cn', { action: 'prSubmit', entity: 'MIG', id: pr.id }));
  assert.equal(get(pr.id).status, 'CHO_DUYET');
  assert.equal(get(pr.id).routeTo, 'TRUONG_PHONG_MH');
  const apr = store[`erp_approvals/apr-stk-${pr.id}-1`];
  assert.equal(apr.status, 'Chờ phê duyệt');
  assert.equal(apr.sourceType, 'erp_stock');
  assert.equal(apr.amount, 145000);
  fail(await run('cn', edit), 'failed-precondition');
  fail(await run('mh', { action: 'prDecide', entity: 'MIG', id: pr.id, decision: 'approve' }), 'permission-denied');
  fail(await run('hc', { action: 'prDecide', entity: 'MIG', id: pr.id, decision: 'approve' }), 'permission-denied');
  fail(await run('mhHead', { action: 'prDecide', entity: 'MIG', id: pr.id, decision: 'reject', note: '' }), 'invalid-argument');
  ok(await run('mhHead', { action: 'prDecide', entity: 'MIG', id: pr.id, decision: 'approve', note: 'Đồng ý' }));
  assert.equal(get(pr.id).status, 'DA_DUYET');
  assert.equal(store[`erp_approvals/apr-stk-${pr.id}-1`].status, 'Đã phê duyệt');
  assert.equal(store[`erp_approvals/apr-stk-${pr.id}-1`].decidedByUid, 'mhHead');

  // Đề nghị lập tay giá trị lớn → Ban TGĐ; Trưởng P. Mua hàng không duyệt; tự lập không tự duyệt.
  const big = ok(await run('mhHead', { action: 'prSave', entity: 'MIG', lines: [{ itemCode: 'R', qty: 100000, estUnitPrice: 1000 }], reason: 'Dự trữ' }));
  assert.equal(get(big.id).source, 'TAY');
  ok(await run('mhHead', { action: 'prSubmit', entity: 'MIG', id: big.id }));
  assert.equal(get(big.id).routeTo, 'BAN_TONG_GIAM_DOC');
  fail(await run('mhHead', { action: 'prDecide', entity: 'MIG', id: big.id, decision: 'approve' }), 'permission-denied');
  ok(await run('board', { action: 'prDecide', entity: 'MIG', id: big.id, decision: 'reject', note: 'Chưa cần dự trữ' }));
  assert.equal(get(big.id).status, 'TU_CHOI');
  assert.equal(store[`erp_approvals/apr-stk-${big.id}-1`].status, 'Từ chối');
  ok(await run('mhHead', { action: 'prSave', entity: 'MIG', id: big.id, lines: [{ itemCode: 'R', qty: 10, estUnitPrice: 1000 }] }));
  ok(await run('mhHead', { action: 'prSubmit', entity: 'MIG', id: big.id }));
  assert.equal(get(big.id).approvalId, `apr-stk-${big.id}-2`);
  ok(await run('mh', { action: 'prCancel', entity: 'MIG', id: big.id, reason: 'Gộp vào đề nghị khác' }));
  assert.equal(get(big.id).status, 'HUY');
  assert.equal(store[`erp_approvals/apr-stk-${big.id}-2`].status, 'Từ chối');

  // Ngưỡng: chỉ Ban TGĐ đổi.
  fail(await run('kt', { action: 'purchaseSettingsSave', entity: 'MIG', prThresholdVnd: 1e9 }), 'permission-denied');
  ok(await run('board', { action: 'purchaseSettingsSave', entity: 'MIG', prThresholdVnd: 100000000 }));
  assert.equal(get('set-MIG').prThresholdVnd, 100000000);

  // PO: chỉ Mua hàng / Ban TGĐ; dòng từ đề nghị đã duyệt, không vượt số duyệt; giá theo báo giá đầu vào.
  const poIn = {
    action: 'poCreate', entity: 'MIG', supplierId: 'sup-1', warehouseCode: 'KHO', expectedDate: '2027-01-05', vatRate: 10,
    lines: [{ prId: pr.id, itemCode: 'R', qty: 45, unitPrice: 950 }, { prId: pr.id, itemCode: 'IC', qty: 20, leadId: 'lead-1', quoteId: 'q1' }],
  };
  fail(await run('kd', poIn), 'permission-denied');
  fail(await run('mh', { ...poIn, supplierId: 'sup-none' }), 'not-found');
  fail(await run('mh', { ...poIn, supplierId: 'sup-mvn' }), 'invalid-argument');
  fail(await run('mh', { ...poIn, lines: [{ prId: pr.id, itemCode: 'R', qty: 46, unitPrice: 950 }] }), 'failed-precondition');
  fail(await run('mh', { ...poIn, lines: [{ prId: pr.id, itemCode: 'IC', qty: 1, leadId: 'lead-1', quoteId: 'q2' }] }), 'invalid-argument');
  fail(await run('mh', { ...poIn, lines: [{ prId: big.id, itemCode: 'R', qty: 1, unitPrice: 1 }] }), 'failed-precondition');
  const po = ok(await run('mh', poIn));
  const p = get(po.id);
  assert.equal(p.code, 'PO-2026-0001');
  assert.equal(p.supplierName, 'DigiKey');
  const icLine = (p.lines as Doc[]).find((l) => l.itemCode === 'IC') as Doc;
  assert.equal(icLine.unitPrice, 4800);
  assert.equal(icLine.quotePrice, 4800);
  assert.equal(p.subtotal, 45 * 950 + 20 * 4800);
  assert.equal(p.vatAmount, Math.round((45 * 950 + 20 * 4800) * 0.1));
  assert.equal(get(pr.id).status, 'DA_DAT_HANG');
  fail(await run('mh', poIn), 'failed-precondition');
  ok(await run('mh', { action: 'poUpdate', entity: 'MIG', id: po.id, op: 'send' }));
  assert.equal(get(po.id).status, 'DA_GUI');

  // Nhận hàng: R thiếu (40/45), IC thừa (22/20) phải có lý do.
  const recv = { action: 'poReceive', entity: 'MIG', id: po.id, date: TODAY, refNo: 'HĐ 123', lines: [{ itemCode: 'R', qty: 40 }, { itemCode: 'IC', qty: 22 }] };
  fail(await run('mh', recv), 'invalid-argument');
  fail(await run('kd', { ...recv, reason: 'NCC giao bù hàng lỗi' }), 'permission-denied');
  const rc = ok(await run('mh', { ...recv, reason: 'NCC giao bù hàng lỗi' }));
  const vch = get(rc.id);
  assert.equal(vch.poCode, 'PO-2026-0001');
  assert.equal(vch.counterAccount, '331');
  assert.equal(vch.contractCode, 'HD-1');
  const rLine = (vch.lines as Doc[]).find((l) => l.itemCode === 'R') as Doc;
  assert.equal(rLine.docQty, 45);
  assert.equal(rLine.diff, -5);
  assert.equal(rLine.unitCost, 950);
  assert.equal(((vch.lines as Doc[]).find((l) => l.itemCode === 'IC') as Doc).diff, 2);
  assert.equal(get(`mv-${rc.id}-1`).poId, po.id);
  assert.equal(get(itemDocId('MIG', 'R')).qty, 50);
  assert.equal(get(po.id).status, 'NHAN_MOT_PHAN');
  assert.deepEqual(get(po.id).receiptIds, [rc.id]);

  // PO đã nhận: không hủy; đóng phần thiếu → trả 5 R về đề nghị để đặt nơi khác.
  fail(await run('mh', { action: 'poUpdate', entity: 'MIG', id: po.id, op: 'cancel', reason: 'Thôi' }), 'failed-precondition');
  ok(await run('mh', { action: 'poUpdate', entity: 'MIG', id: po.id, op: 'close', reason: 'NCC hết hàng' }));
  assert.equal(get(po.id).status, 'DONG');
  assert.equal(prLine(pr.id, 'R').orderedQty, 40);
  assert.equal(get(pr.id).status, 'DA_DUYET');
  fail(await run('mh', { ...recv, reason: 'x lý do dài' }), 'failed-precondition');

  // Một mã gom từ hai đề nghị mua trên cùng PO: nhận gộp, chia đủ cho cả hai dòng, giá nhập bình quân theo số nhận.
  const twoPrs: string[] = [];
  for (const qty of [100, 20]) {
    const r = ok(await run('kd', { action: 'prSave', entity: 'MIG', reason: 'Mua thêm', lines: [{ itemCode: 'R', qty, estUnitPrice: 900 }] }));
    ok(await run('kd', { action: 'prSubmit', entity: 'MIG', id: r.id }));
    ok(await run('mhHead', { action: 'prDecide', entity: 'MIG', id: r.id, decision: 'approve', note: 'Đồng ý' }));
    twoPrs.push(r.id);
  }
  const po2 = ok(await run('mh', { ...poIn, lines: [{ prId: twoPrs[0], itemCode: 'R', qty: 100, unitPrice: 900 }, { prId: twoPrs[1], itemCode: 'R', qty: 20, unitPrice: 960 }] }));
  const recv2 = (qty: number) => run('mh', { action: 'poReceive', entity: 'MIG', id: po2.id, date: TODAY, lines: [{ itemCode: 'R', qty }] });
  ok(await recv2(60));
  assert.deepEqual((get(po2.id).lines as Doc[]).map((l) => l.receivedQty), [60, 0]);
  fail(await recv2(61), 'invalid-argument');
  const full2 = ok(await recv2(60));
  assert.deepEqual((get(po2.id).lines as Doc[]).map((l) => l.receivedQty), [100, 20]);
  assert.equal(get(po2.id).status, 'DA_NHAN_DU');
  const line2 = (get(full2.id).lines as Doc[])[0];
  assert.equal(line2.docQty, 60);
  assert.equal(line2.amount, 40 * 900 + 20 * 960);

  console.log('stockPurchase.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
