/**
 * Hợp đồng sản phẩm tự phát triển, phân phối: danh mục đã duyệt, giá sàn, chặn lập lô, xuất kho giao theo đợt.
 * Chạy thuần (không emulator): tsx functions/src/selfDevProduct.test.ts
 */
import assert from 'node:assert/strict';
import {
  approvedProducts,
  contractGoodsLines,
  deliveredQty,
  priceFloor,
  selfDevDeliveryGate,
  selfDevLotGate,
  unapprovedGoods,
  type Doc,
} from './selfDevProduct';
import { itemDocId } from './stock';
import { planStockWrite } from './stockWrite';
import type { Caller } from './attendanceWrite';

const NOW = '2026-12-17T03:00:00.000Z';
const TODAY = '2026-12-17';

const handover = (extra: Doc = {}): Doc => ({
  id: 'cg-1', code: 'CGSP-1', recordKind: 'CN1_HANDOVER', status: 'APPROVED', entity: 'MIG', productCode: 'GPS-01',
  productName: 'GPS Smart', version: 'FW 2', receivedAt: NOW,
  history: [{ at: '2026-12-01T00:00:00.000Z', to: 'APPROVED' }], ...extra,
});

// ---- Danh mục đã duyệt ----
{
  const list = approvedProducts([
    handover(),
    handover({ id: 'cg-old', productCode: ' gps-01 ', version: 'FW 1', history: [{ at: '2026-11-01T00:00:00.000Z', to: 'APPROVED' }] }),
    handover({ id: 'cg-x', productCode: 'LED-1', status: 'PENDING_APPROVAL' }),
    handover({ id: 'cg-y', productCode: 'LED-2', receivedAt: '' }),
    handover({ id: 'cg-z', productCode: 'LED-3', recordKind: 'ECN' }),
    handover({ id: 'cg-w', productCode: '' }),
    handover({ id: 'cg-mvn', productCode: 'HOME-1', entity: 'MVN' }),
    null,
    'lạ',
  ], ['MIG']);
  assert.deepEqual([...list.keys()], ['GPS-01'], 'chỉ phiếu chuyển giao đã chốt, đã nhận, có mã, đúng pháp nhân');
  assert.equal(list.get('GPS-01')!.handoverId, 'cg-1', 'giữ lần chốt sau cùng');
  assert.equal(approvedProducts([handover({ entity: 'MVN' })], []).size, 1, 'không lọc pháp nhân khi danh sách rỗng');
}

const approved = approvedProducts([handover()], ['MIG']);

// ---- Dòng hàng, cổng lập lô ----
{
  const contract = {
    contractModel: 'SAN_PHAM_TU_PHAT_TRIEN', code: 'HD-9',
    items: [
      { itemCode: 'GPS-01', category: 'Thiết bị phần cứng', description: 'GPS' },
      { itemCode: 'SUB-1', category: 'Thuê bao định kỳ', description: 'Thuê bao' },
    ],
    callOffs: [{ id: 'co-1', poCode: 'PO-1', productCode: 'gps-01' }, { id: 'co-2', poCode: 'PO-2' }],
  };
  assert.equal(contractGoodsLines(contract).length, 2, 'dịch vụ và đợt cũ không mã không tính là dòng hàng');
  assert.equal(selfDevLotGate(contract, approved).ok, true);
  const bad = selfDevLotGate({ ...contract, items: [...contract.items, { itemCode: '', category: 'Thiết bị phần cứng', description: 'Đèn LED' }] }, approved);
  assert.ok(!bad.ok && bad.message.includes('Đèn LED') && bad.message.includes('HD-9'), JSON.stringify(bad));
  const empty = selfDevLotGate({ contractModel: 'SAN_PHAM_TU_PHAT_TRIEN' }, approved);
  assert.ok(!empty.ok && empty.message.includes('chưa có sản phẩm'));
  assert.equal(selfDevLotGate({ ...contract, contractModel: 'SAN_XUAT_ON_DINH', callOffs: [{ productCode: 'X' }] }, new Map()).ok, true, 'loại hình khác không xét');
  assert.equal(unapprovedGoods({ callOffs: [{ productCode: 'X-1', poCode: 'P' }] }, approved).length, 1);
}

// ---- Giá sàn ----
{
  const plan = (extra: Doc = {}): Doc => ({
    recordKind: 'CN1_BIZ_PLAN', status: 'APPROVED', code: 'KHKD-1', entity: 'MIG', handoverId: 'cg-1',
    retailPriceVnd: 1_500_000, dealerPriceVnd: 1_200_000, history: [{ at: '2026-12-02T00:00:00.000Z', to: 'APPROVED' }], ...extra,
  });
  const policy = { productCode: 'gps-01', entity: 'MIG', listPrice: 1_400_000, code: 'BG-1' };
  const p = approved.get('GPS-01');
  assert.deepEqual(priceFloor(p, [plan()], [policy], ['MIG']).floorVnd, 1_200_000, 'kế hoạch đã duyệt: giá đại lý');
  assert.equal(priceFloor(p, [plan({ dealerPriceVnd: 0 })], [], ['MIG']).floorVnd, 1_500_000, 'không có giá đại lý: giá bán lẻ');
  assert.equal(
    priceFloor(p, [plan(), plan({ code: 'KHKD-2', dealerPriceVnd: 1_100_000, history: [{ at: '2026-12-09T00:00:00.000Z', to: 'APPROVED' }] })], [], ['MIG']).floorVnd,
    1_100_000,
    'nhiều kế hoạch: lấy bản duyệt sau cùng'
  );
  for (const other of [plan({ status: 'PENDING_APPROVAL' }), plan({ handoverId: 'cg-khac' }), plan({ entity: 'MVN' })]) {
    const f = priceFloor(p, [other], [policy], ['MIG']);
    assert.equal(f.floorVnd, 1_400_000, 'không có kế hoạch hợp lệ: giá niêm yết KD04');
    assert.ok(f.source.includes('KD04'));
  }
  assert.equal(priceFloor(p, [], [{ ...policy, approvalStatus: 'EXPIRED' }], ['MIG']).floorVnd, 0);
  assert.equal(priceFloor(null, [plan()], [policy]).floorVnd, 0);
}

// ---- Cổng giao đợt (hàm thuần) ----
{
  const contract = {
    code: 'HD-9', contractModel: 'SAN_PHAM_TU_PHAT_TRIEN', approvalStatus: 'APPROVED',
    callOffs: [
      { id: 'co-1', poCode: 'PO-1', productCode: 'GPS-01', quantity: 10, unitPriceVnd: 1_200_000 },
      { id: 'co-2', poCode: 'PO-2', productCode: 'GPS-01', quantity: 10, unitPriceVnd: 900_000 },
      { id: 'co-3', poCode: 'PO-3', productCode: 'GPS-01', quantity: 10, unitPriceVnd: 900_000, priceReason: 'Đại lý mới' },
      { id: 'co-4', poCode: 'PO-4', quantity: 1, unitPriceVnd: 1 },
    ],
  };
  const floor = { floorVnd: 1_200_000, source: 'x' };
  const gate = (callOffId: string, qty: number, delivered = 0, extra: Doc = {}, code = 'GPS-01') =>
    selfDevDeliveryGate({ contract: { ...contract, ...extra }, callOffId, lines: [{ itemCode: code, qty }], approved, delivered, floor });
  assert.equal(gate('co-1', 10).ok, true);
  assert.equal(gate('co-1', 4, 6).ok, true);
  const over = gate('co-1', 5, 6);
  assert.ok(!over.ok && over.message.includes('còn 4'), JSON.stringify(over));
  assert.equal(gate('co-1', 1, 0, {}, 'LED-1').ok, false, 'sai sản phẩm');
  assert.equal(gate('co-x', 1).ok, false, 'không có đợt');
  assert.equal(gate('co-4', 1).ok, false, 'đợt cũ chưa có mã sản phẩm');
  const noReason = gate('co-2', 1);
  assert.ok(!noReason.ok && noReason.message.includes('lý do'));
  assert.equal(gate('co-3', 1).ok, true, 'giá thấp có lý do, hợp đồng đã duyệt lại');
  const pending = gate('co-3', 1, 0, { approvalStatus: 'PENDING' });
  assert.ok(!pending.ok && pending.message.includes('duyệt lại'));
  assert.equal(
    selfDevDeliveryGate({ contract, callOffId: 'co-1', lines: [{ itemCode: 'GPS-01', qty: 1 }], approved: new Map(), delivered: 0, floor }).ok,
    false,
    'sản phẩm bị rút khỏi danh mục'
  );
  const vouchers = [
    { kind: 'VOUCHER', type: 'XUAT', purpose: 'BAN_HANG', status: 'POSTED', contractId: 'ct', callOffId: 'co-1', lines: [{ itemCode: 'gps-01', qty: 2 }, { itemCode: 'X', qty: 9 }] },
    { kind: 'VOUCHER', type: 'XUAT', purpose: 'BAN_HANG', status: 'POSTED', contractId: 'ct', callOffId: 'co-2', lines: [{ itemCode: 'GPS-01', qty: 5 }] },
    { kind: 'VOUCHER', type: 'XUAT', purpose: 'SX_DON', status: 'POSTED', contractId: 'ct', callOffId: 'co-1', lines: [{ itemCode: 'GPS-01', qty: 5 }] },
    { kind: 'VOUCHER', type: 'XUAT', purpose: 'BAN_HANG', status: 'POSTED', contractId: 'ct', callOffId: 'co-1', lines: [{ itemCode: 'GPS-01', qty: 1.5 }] },
  ];
  assert.equal(deliveredQty(vouchers, 'ct', 'co-1', 'GPS-01'), 3.5);
}

// ---- Qua writeStock (voucherPost xuất bán gắn hợp đồng / đợt) ----
function person(uid: string, departmentCode: string, extra: Doc = {}): Doc {
  return { id: uid, email: `${uid}@mig.com.vn`, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra };
}
const store: Record<string, Doc> = {
  'erp_users/mh': person('mh', 'PHONG_MUA_HANG_KHO'),
  'erp_users/kd': person('kd', 'PHONG_KINH_DOANH'),
  'erp_ecn/cg-1': handover(),
  'erp_ecn/kh-1': {
    id: 'kh-1', code: 'KHKD-1', recordKind: 'CN1_BIZ_PLAN', status: 'APPROVED', entity: 'MIG', handoverId: 'cg-1',
    retailPriceVnd: 1_500_000, dealerPriceVnd: 1_200_000,
  },
  'erp_contracts/ct-sd': {
    id: 'ct-sd', code: 'HD-SD', entity: 'MIG', contractModel: 'SAN_PHAM_TU_PHAT_TRIEN', approvalStatus: 'APPROVED', partnerName: 'Đại lý A',
    callOffs: [
      { id: 'co-1', poCode: 'PO-1', productCode: 'GPS-01', quantity: 3, unitPriceVnd: 1_200_000 },
      { id: 'co-2', poCode: 'PO-2', productCode: 'GPS-01', quantity: 3, unitPriceVnd: 1_000_000, floorPriceVnd: 0 },
    ],
  },
  'erp_contracts/ct-other': { id: 'ct-other', code: 'HD-O', entity: 'MIG', contractModel: 'SAN_XUAT_ON_DINH', callOffs: [{ id: 'co-9', poCode: 'PO-9' }] },
};
const caller = (uid: string): Caller => ({ uid, email: `${uid}@mig.com.vn`, emailVerified: true, claims: { email_verified: true } });
let seq = 0;
let clock = Date.parse(NOW) - 3600 * 1000;
const queried: string[] = [];
async function run(uid: string, data: Doc) {
  const at = new Date((clock += 1000)).toISOString();
  const read = async (path: string) => (store[path] ? (JSON.parse(JSON.stringify(store[path])) as Doc) : null);
  const query = async (collection: string, equals: Record<string, string>) => {
    queried.push(collection);
    return Object.entries(store)
      .filter(([path, d]) => path.startsWith(`${collection}/`) && Object.entries(equals).every(([f, v]) => d[f] === v))
      .map(([, d]) => JSON.parse(JSON.stringify(d)) as Doc);
  };
  const r = await planStockWrite(caller(uid), data, read, query, at, (p) => `${p}-${++seq}`);
  if (r.ok) for (const w of r.writes) store[`${w.collection || 'erp_stock'}/${w.id}`] = w.data;
  return r;
}
const sale = (contractId: string, callOffId: string, qty: number, itemCode = 'GPS-01', uid = 'mh') =>
  run(uid, { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'BAN_HANG', contractId, callOffId, date: TODAY, warehouseCode: 'TP', lines: [{ itemCode, qty }] });
const expectFail = (r: Awaited<ReturnType<typeof run>>, code: string, text = '') => {
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal((r as { code: string }).code, code, JSON.stringify(r));
  assert.ok((r as { message: string }).message.includes(text), JSON.stringify(r));
};

async function main() {
  const okr = (r: Awaited<ReturnType<typeof run>>) => {
    assert.ok(r.ok, JSON.stringify(r));
    return r as Extract<typeof r, { ok: true }>;
  };
  okr(await run('mh', { action: 'warehouseSave', entity: 'MIG', code: 'TP', name: 'Kho thành phẩm', ifMatch: '' }));
  for (const code of ['GPS-01', 'LED-1']) okr(await run('mh', { action: 'itemSave', entity: 'MIG', code, name: code, unit: 'Cái', group: 'TP', ifMatch: '' }));
  okr(await run('mh', { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'TON_DAU', date: TODAY, warehouseCode: 'TP', lines: [{ itemCode: 'GPS-01', qty: 10, unitCost: 500_000 }, { itemCode: 'LED-1', qty: 10, unitCost: 1 }] }));

  // Kinh doanh không ghi phiếu kho (như cũ).
  expectFail(await sale('ct-sd', 'co-1', 1, 'GPS-01', 'kd'), 'permission-denied');
  expectFail(await sale('ct-sd', 'co-1', 99, 'LED-1', 'kd'), 'permission-denied');
  // Hợp đồng phân phối: bắt buộc chọn đợt, đúng sản phẩm của đợt.
  expectFail(await sale('ct-sd', '', 1), 'invalid-argument', 'Chọn đợt');
  expectFail(await sale('ct-sd', 'co-1', 1, 'LED-1'), 'failed-precondition', 'chỉ giao sản phẩm');
  const first = okr(await sale('ct-sd', 'co-1', 2));
  const v = store[`erp_stock/${first.id}`];
  assert.equal(v.contractId, 'ct-sd');
  assert.equal(v.callOffId, 'co-1');
  assert.equal(v.callOffPoCode, 'PO-1');
  assert.equal(v.counterAccount, '632');
  assert.equal(store[`erp_stock/${itemDocId('MIG', 'GPS-01')}`].qty, 8);
  // Không giao quá số lượng đợt (đã giao 2 / 3).
  expectFail(await sale('ct-sd', 'co-1', 2), 'failed-precondition', 'còn 1');
  okr(await sale('ct-sd', 'co-1', 1));
  // Đợt giá 1.000.000 < giá đại lý 1.200.000 đã duyệt, không có lý do: chặn (máy chủ tự tính giá sàn, không tin floorPriceVnd).
  expectFail(await sale('ct-sd', 'co-2', 1), 'failed-precondition', 'lý do');
  (store['erp_contracts/ct-sd'].callOffs as Doc[])[1].priceReason = 'Đại lý mới, giá mở thị trường';
  store['erp_contracts/ct-sd'].approvalStatus = 'PENDING';
  expectFail(await sale('ct-sd', 'co-2', 1), 'failed-precondition', 'duyệt lại');
  store['erp_contracts/ct-sd'].approvalStatus = 'APPROVED';
  okr(await sale('ct-sd', 'co-2', 1));
  // Sản phẩm bị rút khỏi danh mục (phiếu chuyển giao không còn hiệu lực): chặn.
  store['erp_ecn/cg-1'] = handover({ status: 'REJECTED' });
  expectFail(await sale('ct-sd', 'co-2', 1), 'failed-precondition', 'chưa được duyệt phân phối');
  store['erp_ecn/cg-1'] = handover();

  // Loại hình khác: gắn hợp đồng được, không đọc danh mục; đợt phải có thật nếu chọn.
  queried.length = 0;
  okr(await sale('ct-other', '', 1, 'LED-1'));
  assert.ok(!queried.includes('erp_ecn'), 'loại hình khác không xét danh mục');
  expectFail(await sale('ct-other', 'co-x', 1, 'LED-1'), 'invalid-argument', 'đợt');
  expectFail(await sale('ct-khong-co', '', 1, 'LED-1'), 'not-found');
  console.log('selfDevProduct.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
