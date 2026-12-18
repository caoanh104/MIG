/**
 * Kho gắn đơn: giữ chỗ theo BOM đã chốt, tồn khả dụng, xuất sản xuất theo đơn / lô (TK 621), trả lại vật tư.
 * Chạy thuần: tsx functions/src/stockOrders.test.ts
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
  'erp_users/sx': person('sx', 'KHOI_SAN_XUAT_MES'),
  'erp_users/kd': person('kd', 'PHONG_KINH_DOANH'),
  'erp_users/mvnSx': person('mvnSx', 'KHOI_SAN_XUAT_MES', { entity: 'MVN' }),
  'erp_contracts/ct-1': { id: 'ct-1', entity: 'MIG', code: 'HD-1', executingEntities: ['MVN'] },
  'erp_contracts/ct-2': { id: 'ct-2', entity: 'MIG', code: 'HD-2' },
  'erp_contracts/ct-msg': { id: 'ct-msg', entity: 'MSG', code: 'HD-MSG' },
  'erp_order_flow/bom-ct-1': {
    id: 'bom-ct-1', kind: 'BOM', entity: 'MIG', contractId: 'ct-1', status: 'DRAFT', version: 1, orderQuantity: 10,
    lines: [
      { id: 'l1', itemCode: 'r', quantity: 40, unit: 'Cái' },
      { id: 'l2', itemCode: 'R', quantity: 20, unit: 'Cái' },
      { id: 'l3', itemCode: 'IC', quantity: 20, unit: 'Cái' },
      { id: 'l4', itemCode: 'X-NEW', quantity: 5, unit: 'Cái' },
    ],
  },
  'erp_order_lots/lot-a': { id: 'lot-a', entity: 'MIG', contractId: 'ct-1', lotCode: 'LO-A' },
  'erp_order_lots/lot-b': { id: 'lot-b', entity: 'MIG', contractId: 'ct-2', lotCode: 'LO-B' },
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
  if (r.ok) for (const w of r.writes) store[`erp_stock/${w.id}`] = w.data;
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
const line = (id: string, key: string) => ((get(id).lines as Record<string, Doc>)[key]);

async function main() {
  for (const [entity, user] of [['MIG', 'mh'], ['MVN', 'mvnSx']] as const) {
    ok(await run(user, { action: 'warehouseSave', entity, code: 'KHO', name: 'Kho', ifMatch: '' }));
    for (const code of ['R', 'IC']) ok(await run(user, { action: 'itemSave', entity, code, name: code, unit: 'Cái', group: 'NVL', ifMatch: '' }));
  }
  ok(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 100, unitCost: 10 }, { itemCode: 'IC', qty: 10, unitCost: 500 }] }));

  // BOM chưa chốt: không giữ chỗ, không xuất theo đơn.
  fail(await run('mh', { action: 'reserveFromBom', entity: 'MIG', contractId: 'ct-1' }), 'failed-precondition');
  fail(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_DON', contractId: 'ct-1', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 1 }] }), 'failed-precondition');
  store['erp_order_flow/bom-ct-1'].status = 'LOCKED';

  fail(await run('kd', { action: 'reserveFromBom', entity: 'MIG', contractId: 'ct-1' }), 'permission-denied');
  fail(await run('mh', { action: 'reserveFromBom', entity: 'MIG', contractId: 'ct-msg' }), 'invalid-argument');
  const rs = ok(await run('mh', { action: 'reserveFromBom', entity: 'MIG', contractId: 'ct-1' }));
  assert.equal(rs.id, 'rsv-MIG-ct-1');
  // Hai dòng R trong BOM gộp: 60. IC chỉ có 10.
  assert.equal(line(rs.id, 'R').need, 60);
  assert.equal(line(rs.id, 'R').reserved, 60);
  assert.equal(line(rs.id, 'IC').reserved, 10);
  assert.deepEqual(get(rs.id).notInCatalog, ['X-NEW']);
  assert.equal(get(itemDocId('MIG', 'R')).reservedQty, 60);

  // Phiếu xuất khác không lấy vào phần giữ chỗ.
  fail(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 41 }] }), 'failed-precondition');
  ok(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 40 }] }));

  // Xuất theo đơn: bắt buộc hợp đồng; lô phải thuộc hợp đồng; mục đích khác không gắn hợp đồng.
  fail(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_DON', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 1 }] }), 'invalid-argument');
  fail(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_DON', contractId: 'ct-1', lotId: 'lot-b', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 1 }] }), 'invalid-argument');
  fail(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', contractId: 'ct-1', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 1 }] }), 'invalid-argument');
  // Xuất bán gắn hợp đồng được (selfDevDelivery.ts) nhưng không gắn lô sản xuất.
  fail(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'BAN_HANG', contractId: 'ct-1', lotId: 'lot-a', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 1 }] }), 'invalid-argument');
  const px = ok(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_DON', contractId: 'ct-1', lotId: 'lot-a', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 35 }] }));
  const v = get(px.id);
  assert.equal(v.counterAccount, '621');
  assert.equal(v.contractCode, 'HD-1');
  assert.equal(v.lotCode, 'LO-A');
  const mv = get(`mv-${px.id}-1`);
  assert.equal(mv.counterAccount, '621');
  assert.equal(mv.contractId, 'ct-1');
  assert.equal(mv.lotId, 'lot-a');
  assert.equal(mv.amount, 350);
  assert.equal(line(rs.id, 'R').reserved, 25);
  assert.equal(line(rs.id, 'R').issued, 35);
  assert.equal(get(itemDocId('MIG', 'R')).reservedQty, 25);
  assert.equal(get(itemDocId('MIG', 'R')).qty, 25);

  // Trả lại vật tư thừa cho đơn: trừ số đã xuất.
  ok(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'TRA_LAI_SX', contractId: 'ct-1', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'R', qty: 5, unitCost: 10 }] }));
  assert.equal(line(rs.id, 'R').issued, 30);

  // Nhập thêm IC rồi giữ lại theo BOM: giữ thêm phần thiếu; R giữ tới 60 − 30 đã xuất = 30 (có 30 tồn).
  ok(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'IC', qty: 20, unitCost: 500 }] }));
  ok(await run('mh', { action: 'reserveFromBom', entity: 'MIG', contractId: 'ct-1' }));
  assert.equal(line(rs.id, 'IC').reserved, 20);
  assert.equal(line(rs.id, 'R').reserved, 30);
  assert.equal(get(rs.id).shortCount, 1, 'chỉ còn X-NEW thiếu');

  // Nhả giữ chỗ một mã.
  ok(await run('mh', { action: 'reserveRelease', entity: 'MIG', contractId: 'ct-1', itemCode: 'ic', reason: 'Đổi sang hàng khách cấp' }));
  assert.equal(line(rs.id, 'IC').reserved, 0);
  assert.equal(get(itemDocId('MIG', 'IC')).reservedQty, 0);
  fail(await run('mh', { action: 'reserveRelease', entity: 'MIG', contractId: 'ct-2' }), 'not-found');

  // MVN thực hiện hợp đồng MIG: giữ chỗ ở kho MVN được (đơn vị thực hiện); MVN không giữ cho hợp đồng không thực hiện.
  const mvn = ok(await run('mvnSx', { action: 'reserveFromBom', entity: 'MVN', contractId: 'ct-1' }));
  assert.equal(mvn.id, 'rsv-MVN-ct-1');
  fail(await run('mvnSx', { action: 'reserveFromBom', entity: 'MVN', contractId: 'ct-2' }), 'invalid-argument');

  // Nhập thành phẩm theo đơn (TK 154) gắn hợp đồng, lô.
  ok(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'TP-1', name: 'Bộ đo', unit: 'Bộ', group: 'TP', ifMatch: '' }));
  const pn = ok(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'SX_HOAN_THANH', contractId: 'ct-1', lotId: 'lot-a', date: TODAY, warehouseCode: 'KHO', lines: [{ itemCode: 'TP-1', qty: 10, unitCost: 120 }] }));
  assert.equal(get(`mv-${pn.id}-1`).account, '155');
  assert.equal(get(`mv-${pn.id}-1`).counterAccount, '154');
  assert.equal(get(`mv-${pn.id}-1`).contractId, 'ct-1');

  console.log('stockOrders.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
