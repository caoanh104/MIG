/**
 * Kho: danh mục, phiếu nhập/xuất/điều chuyển/kiểm kê, chặn âm kho, khóa sổ tính giá bình quân tháng.
 * Chạy thuần: tsx functions/src/stock.test.ts
 */
import assert from 'node:assert/strict';
import { balanceDocId, itemDocId, type Doc } from './stock';
import { planStockWrite } from './stockWrite';
import type { Caller } from './attendanceWrite';

const NOW = '2026-12-17T03:00:00.000Z';

function person(uid: string, departmentCode: string, extra: Doc = {}): Doc {
  return { id: uid, email: `${uid}@mig.com.vn`, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra };
}

const people: Record<string, Doc> = {
  mh: person('mh', 'PHONG_MUA_HANG_KHO'),
  mhHead: person('mhHead', 'PHONG_MUA_HANG_KHO', { role: 'DEPT_HEAD' }),
  sx: person('sx', 'KHOI_SAN_XUAT_MES'),
  kt: person('kt', 'PHONG_TAI_CHINH_KE_TOAN'),
  ktHead: person('ktHead', 'PHONG_TAI_CHINH_KE_TOAN', { role: 'DEPT_HEAD' }),
  kd: person('kd', 'PHONG_KINH_DOANH'),
  kdMvn: person('kdMvn', 'PHONG_KINH_DOANH', { entity: 'MVN' }),
  mvnMh: person('mvnMh', 'PHONG_MUA_HANG_KHO', { entity: 'MVN' }),
  board: person('board', 'BAN_TONG_GIAM_DOC'),
  off: person('off', 'PHONG_MUA_HANG_KHO', { status: 'DISABLED' }),
};

const caller = (uid: string): Caller => ({ uid, email: `${uid}@mig.com.vn`, emailVerified: true, claims: { email_verified: true } });

const store: Record<string, Doc> = {};
for (const [uid, p] of Object.entries(people)) store[`erp_users/${uid}`] = p;

let seq = 0;
let clock = Date.parse(NOW);

async function run(uid: string, data: Doc, now?: string) {
  const at = now || new Date((clock += 1000)).toISOString();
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

async function main() {
  // Danh mục: ai sửa được, tạo trùng, không sửa số tồn.
  fail(await run('kd', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'Điện trở 10K', unit: 'Cái', group: 'NVL', ifMatch: '' }), 'permission-denied');
  fail(await run('off', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'Điện trở 10K', unit: 'Cái', group: 'NVL', ifMatch: '' }), 'permission-denied');
  fail(await run('mvnMh', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'x', unit: 'Cái', group: 'NVL', ifMatch: '' }), 'permission-denied');
  ok(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'r-10k', name: 'Điện trở 10K', unit: 'Cái', group: 'NVL', minQty: 50, ifMatch: '', qty: 999, value: 5 }));
  const item = get(itemDocId('MIG', 'R-10K'));
  assert.equal(item.account, '152');
  assert.equal(item.qty, 0, 'danh mục không nhận số tồn');
  assert.equal(item.key, 'R-10K');
  fail(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'Trùng', unit: 'Cái', group: 'NVL', ifMatch: '' }), 'invalid-argument');
  ok(await run('sx', { action: 'itemSave', entity: 'MIG', code: 'IC-STM32', name: 'IC STM32', unit: 'Cái', group: 'NVL', ifMatch: '' }));
  ok(await run('kdMvn', { action: 'itemSave', entity: 'MVN', code: 'IC-STM32', name: 'IC STM32', unit: 'Cái', group: 'NVL', ifMatch: '' }));
  fail(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'A/B', name: 'x', unit: 'Cái', group: 'NVL' }), 'invalid-argument');

  ok(await run('mh', { action: 'warehouseSave', entity: 'MIG', code: 'kho-hn', name: 'Kho Hà Nội', bins: ['K1', 'K2', 'K1'], ifMatch: '' }));
  assert.deepEqual(get('wh-MIG-KHO-HN').bins, ['K1', 'K2']);
  ok(await run('mh', { action: 'warehouseSave', entity: 'MIG', code: 'KHO-SX', name: 'Kho xưởng', ifMatch: '' }));

  // Nhập 10 @100 rồi 10 @200 (tháng 11), xuất 5 giữa hai lần nhập, xuất 5 sau.
  const nov = (d: string) => `2026-11-${d}`;
  const pn1 = ok(await run('mh', {
    action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('03'), warehouseCode: 'KHO-HN',
    refNo: 'HĐ 0001', partner: 'DigiKey', lines: [{ itemCode: 'R-10K', qty: 10, unitCost: 100 }],
  }));
  const v1 = get(pn1.id);
  assert.equal(v1.code, 'PN-2026-0001');
  assert.equal(v1.counterAccount, '331');
  assert.equal(v1.totalAmount, 1000);
  fail(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('03'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 1 }] }), 'invalid-argument');
  fail(await run('kd', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('03'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 1, unitCost: 1 }] }), 'permission-denied');
  fail(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: '2026-12-25', warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 1, unitCost: 1 }] }), 'invalid-argument');
  fail(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('03'), warehouseCode: 'KHO-XX', lines: [{ itemCode: 'R-10K', qty: 1, unitCost: 1 }] }), 'not-found');
  fail(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('03'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'CHUA-CO', qty: 1, unitCost: 1 }] }), 'not-found');

  const px1 = ok(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', date: nov('05'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 5 }] }));
  assert.equal(get(px1.id).totalAmount, 500);
  assert.equal(get(px1.id).code, 'PX-2026-0001');
  ok(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('10'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 10, unitCost: 200 }] }));
  // Âm kho bị chặn.
  fail(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', date: nov('12'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 16 }] }), 'failed-precondition');
  const px2 = ok(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'BAN_HANG', date: nov('12'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 3 }] }));
  // Bình quân tạm: (500 + 2000) / 15 = 166,67 → 3 cái = 500.
  assert.equal(get(px2.id).totalAmount, 500);
  assert.equal(get(px2.id).counterAccount, '632');

  // Điều chuyển 4 cái sang kho xưởng: tổng vật tư không đổi.
  const before = get(itemDocId('MIG', 'R-10K'));
  const dc = ok(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'DIEU_CHUYEN', date: nov('15'), warehouseCode: 'KHO-HN', toWarehouseCode: 'KHO-SX', lines: [{ itemCode: 'R-10K', qty: 4 }] }));
  const afterDc = get(itemDocId('MIG', 'R-10K'));
  assert.equal(afterDc.qty, before.qty);
  assert.equal(afterDc.value, before.value);
  assert.equal(get(balanceDocId('MIG', 'KHO-SX', 'R-10K')).qty, 4);
  assert.equal(get(balanceDocId('MIG', 'KHO-HN', 'R-10K')).qty, 8);
  assert.equal(get(`mv-${dc.id}-1o`).direction, 'OUT');
  assert.equal(get(`mv-${dc.id}-1i`).amount, get(`mv-${dc.id}-1o`).amount);
  fail(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'DIEU_CHUYEN', date: nov('15'), warehouseCode: 'KHO-HN', toWarehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 1 }] }), 'invalid-argument');

  // Kiểm kê: nhân viên không được; trưởng phòng ghi thiếu 1 cái ở kho xưởng.
  const kk = { action: 'voucherPost', entity: 'MIG', type: 'KIEM_KE', date: nov('30'), warehouseCode: 'KHO-SX', reason: 'Kiểm kê cuối tháng 11', lines: [{ itemCode: 'R-10K', countedQty: 3 }] };
  fail(await run('mh', kk), 'permission-denied');
  const kkOk = ok(await run('mhHead', kk));
  const kkMove = get(`mv-${kkOk.id}-1`);
  assert.equal(kkMove.direction, 'OUT');
  assert.equal(kkMove.counterAccount, '1381');
  assert.equal(get(balanceDocId('MIG', 'KHO-SX', 'R-10K')).qty, 3);
  assert.equal(get(itemDocId('MIG', 'R-10K')).qty, 11);

  // Thẻ kho: tồn sau từng dòng theo thứ tự ghi sổ (kho Hà Nội).
  const hnMoves = Object.values(store).filter((d) => d.kind === 'MOVE' && d.warehouseCode === 'KHO-HN').sort((a, b) => Number(a.seq) - Number(b.seq));
  assert.deepEqual(hnMoves.map((m) => m.qtyAfter), [10, 5, 15, 12, 8]);

  // Phiếu tháng 12 (kỳ sau) trước khi khóa tháng 11.
  const pxDec = ok(await run('sx', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', date: '2026-12-02', warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 2 }] }));

  // Khóa sổ: chỉ Kế toán / Ban TGĐ; tháng hiện tại không khóa; khóa lần lượt.
  fail(await run('mh', { action: 'periodClose', entity: 'MIG', period: '2026-11' }), 'permission-denied');
  fail(await run('kt', { action: 'periodClose', entity: 'MIG', period: '2026-12' }), 'failed-precondition');
  fail(await run('kt', { action: 'periodClose', entity: 'MIG', period: '2026-10' }), 'failed-precondition');
  ok(await run('kt', { action: 'periodClose', entity: 'MIG', period: '2026-11' }));
  const per = get('per-MIG-2026-11');
  const sum = (per.items as Record<string, Doc>)['R-10K'];
  // Bình quân tháng = (0 + 3000) / 20 = 150. Xuất 5 + 3 + thiếu 1 = 9 → 1350. Tồn cuối 11 → 1650.
  assert.equal(sum.avgCost, 150);
  assert.equal(sum.outQty, 9);
  assert.equal(sum.outValue, 1350);
  assert.equal(sum.closeQty, 11);
  assert.equal(sum.closeValue, 1650);
  assert.equal(get(px1.id).totalAmount, 750);
  assert.equal(get(px2.id).totalAmount, 450);
  assert.equal(get(px1.id).costFinal, true);
  assert.equal(get(`mv-${px1.id}-1`).amount, 750);
  assert.equal(get(`mv-${px1.id}-1`).costFinal, true);
  assert.equal(get(`mv-${dc.id}-1i`).amount, 600);
  assert.equal(get(kkOk.id).totalAmount, -150);
  // Giá trị sống = tồn cuối tháng 11 trừ phiếu tháng 12 (giá tạm chưa đổi).
  const decAmount = Number(get(pxDec.id).totalAmount);
  assert.equal(get(itemDocId('MIG', 'R-10K')).value, 1650 - decAmount);
  const hn = get(balanceDocId('MIG', 'KHO-HN', 'R-10K'));
  const sxb = get(balanceDocId('MIG', 'KHO-SX', 'R-10K'));
  assert.equal(Number(hn.value) + Number(sxb.value), 1650 - decAmount);
  assert.equal(sxb.value, 450);

  // Kỳ đã khóa: không ghi phiếu ngày thuộc kỳ.
  fail(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('20'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 1, unitCost: 1 }] }), 'failed-precondition');
  fail(await run('kt', { action: 'periodClose', entity: 'MIG', period: '2026-11' }), 'failed-precondition');
  // Mở lại: chỉ Kế toán trưởng / Ban TGĐ, có lý do.
  fail(await run('kt', { action: 'periodReopen', entity: 'MIG', period: '2026-11', reason: 'Sửa phiếu nhập' }), 'permission-denied');
  fail(await run('ktHead', { action: 'periodReopen', entity: 'MIG', period: '2026-11', reason: 'x' }), 'invalid-argument');
  ok(await run('ktHead', { action: 'periodReopen', entity: 'MIG', period: '2026-11', reason: 'Sửa phiếu nhập thiếu' }));
  assert.equal(get('set-MIG').lastClosedPeriod, '');
  ok(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date: nov('20'), warehouseCode: 'KHO-HN', lines: [{ itemCode: 'R-10K', qty: 10, unitCost: 120 }] }));
  ok(await run('board', { action: 'periodClose', entity: 'MIG', period: '2026-11' }));
  // Khóa lại: (3000 + 1200) / 30 = 140.
  assert.equal(((get('per-MIG-2026-11').items as Record<string, Doc>)['R-10K']).avgCost, 140);
  assert.equal(get(px1.id).totalAmount, 700);

  // Đổi phương pháp tính giá: chỉ Kế toán / Ban TGĐ.
  fail(await run('mh', { action: 'settingsSave', entity: 'MIG', costMethod: 'BQ_TUC_THOI' }), 'permission-denied');
  ok(await run('kt', { action: 'settingsSave', entity: 'MIG', costMethod: 'BQ_TUC_THOI' }));
  assert.equal(get('set-MIG').costMethod, 'BQ_TUC_THOI');
  assert.equal(get('set-MIG').lastClosedPeriod, '2026-11');
  fail(await run('kt', { action: 'settingsSave', entity: 'MIG', costMethod: 'FIFO' }), 'invalid-argument');

  // Vật tư có tồn: không đổi đơn vị, không ngừng dùng.
  const cur = get(itemDocId('MIG', 'R-10K'));
  fail(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'Điện trở', unit: 'Cuộn', group: 'NVL', ifMatch: cur.updatedAt }), 'failed-precondition');
  fail(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'Điện trở', unit: 'Cái', group: 'NVL', ifMatch: 'cu' }), 'aborted');
  fail(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'Điện trở', unit: 'Cái', group: 'NVL', active: false, ifMatch: cur.updatedAt }), 'failed-precondition');
  ok(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'R-10K', name: 'Điện trở 10K 0603', unit: 'Cái', group: 'NVL', minQty: 100, ifMatch: cur.updatedAt }));
  assert.equal(get(itemDocId('MIG', 'R-10K')).qty, cur.qty);
  assert.equal(get(itemDocId('MIG', 'R-10K')).value, cur.value);

  // ---- Phiếu ghi lùi ngày: xét tồn tại ngày chứng từ ----
  ok(await run('mh', { action: 'itemSave', entity: 'MIG', code: 'LUI', name: 'Vật tư lùi ngày', unit: 'Cái', group: 'NVL', ifMatch: '' }));
  const lui = (type: string, date: string, line: Doc, extra: Doc = {}) => run('mhHead', {
    action: 'voucherPost', entity: 'MIG', type, date, warehouseCode: 'KHO-HN',
    purpose: type === 'NHAP' ? 'MUA_HANG' : type === 'XUAT' ? 'SX_CHUNG' : '', reason: 'kiểm tra lùi ngày', lines: [{ itemCode: 'LUI', ...line }], ...extra,
  });
  const luiQty = () => get(balanceDocId('MIG', 'KHO-HN', 'LUI')).qty;
  ok(await lui('NHAP', '2026-12-05', { qty: 100, unitCost: 10 }));
  ok(await lui('NHAP', '2026-12-10', { qty: 50, unitCost: 10 }));
  // Hàng nhập ngày 05 và 10: không xuất được cho ngày 03; ngày 06 xuất tối đa 100.
  fail(await lui('XUAT', '2026-12-03', { qty: 1 }), 'failed-precondition');
  fail(await lui('XUAT', '2026-12-06', { qty: 120 }), 'failed-precondition');
  ok(await lui('XUAT', '2026-12-12', { qty: 120 }));
  // Ngày 12 còn 30, nên lùi về ngày 06 cũng chỉ xuất được 30 (nếu không tồn cuối ngày 12 sẽ âm).
  fail(await lui('XUAT', '2026-12-06', { qty: 31 }), 'failed-precondition');
  ok(await lui('XUAT', '2026-12-06', { qty: 30 }));
  assert.equal(luiQty(), 0);
  // Kiểm kê ngày 08 ghi muộn: sổ cuối ngày 08 là 100 − 30 = 70, không phải 0; đếm 72 thì thừa 2.
  const lateCount = ok(await lui('KIEM_KE', '2026-12-08', { countedQty: 72 }));
  const kkLine = (get(lateCount.id).lines as Doc[])[0];
  assert.deepEqual([kkLine.bookQty, kkLine.diff], [70, 2]);
  assert.equal(luiQty(), 2);
  // Đếm ngày 08 chỉ 60 nhưng sau đó đã xuất hơn số đó: báo, không ghi âm kho.
  fail(await lui('KIEM_KE', '2026-12-08', { countedQty: 60 }), 'failed-precondition');
  ok(await lui('NHAP', '2026-12-16', { qty: 50, unitCost: 10 }));
  // Đếm đúng sổ cuối ngày 15 (2 cái): hàng nhập ngày 16 còn nguyên.
  const same = ok(await lui('KIEM_KE', '2026-12-15', { countedQty: 2 }));
  assert.equal((get(same.id).lines as Doc[])[0].diff, 0);
  assert.equal(luiQty(), 52);
  // Điều chuyển lùi ngày cũng theo tồn ngày đó.
  ok(await run('mh', { action: 'warehouseSave', entity: 'MIG', code: 'KHO-LUI', name: 'Kho phụ', ifMatch: '' }));
  fail(await lui('DIEU_CHUYEN', '2026-12-15', { qty: 10 }, { toWarehouseCode: 'KHO-LUI' }), 'failed-precondition');
  ok(await lui('DIEU_CHUYEN', '2026-12-16', { qty: 10 }, { toWarehouseCode: 'KHO-LUI' }));

  // Người không giữ kho và ngày lùi quá xa: từ chối trước khi đọc thẻ kho.
  fail(await run('kd', { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', date: '2026-12-10', warehouseCode: 'KHO-HN', lines: [{ itemCode: 'LUI', qty: 1 }] }), 'permission-denied');
  fail(await lui('XUAT', '2020-01-01', { qty: 1 }), 'invalid-argument');

  // ---- Mất mạng rồi bấm ghi lại: cùng khóa lần gửi chỉ có một phiếu ----
  const requestKey = '0b8f2f5e-1111-4222-8333-444455556666';
  const first = ok(await lui('NHAP', '2026-12-17', { qty: 5, unitCost: 10 }, { requestKey }));
  const again = ok(await lui('NHAP', '2026-12-17', { qty: 5, unitCost: 10 }, { requestKey }));
  assert.equal(again.id, first.id);
  assert.equal(again.writes.length, 0);
  assert.equal(luiQty(), 47);
  fail(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', date: '2026-12-17', warehouseCode: 'KHO-HN', purpose: 'MUA_HANG', lines: [{ itemCode: 'LUI', qty: 5, unitCost: 10 }], requestKey }), 'invalid-argument');

  console.log('stock.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
