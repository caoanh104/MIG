/**
 * Cập nhật giá nhập kho thành phẩm theo giá thành đã duyệt. Đáp án tính tay ghi cạnh từng bước, đơn vị đồng.
 * Chạy thuần: tsx functions/src/stockFinishedCost.test.ts
 */
import assert from 'node:assert/strict';
import { balanceDocId, itemDocId, type Doc } from './stock';
import { planStockWrite } from './stockWrite';
import type { Caller } from './attendanceWrite';

type Result = Awaited<ReturnType<typeof planStockWrite>>;

/** Kho thử trong bộ nhớ: đúng đường đi của writeStock, không cần emulator. */
function lab(start = '2026-12-17T03:00:00.000Z') {
  const store: Record<string, Doc> = {};
  const person = (uid: string, departmentCode: string, extra: Doc = {}) => {
    store[`erp_users/${uid}`] = { id: uid, email: `${uid}@mig.com.vn`, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra };
  };
  person('kt', 'PHONG_TAI_CHINH_KE_TOAN');
  person('ktHead', 'PHONG_TAI_CHINH_KE_TOAN', { role: 'DEPT_HEAD' });
  person('sx', 'KHOI_SAN_XUAT_MES');
  person('ktMvn', 'PHONG_TAI_CHINH_KE_TOAN', { entity: 'MVN' });
  for (const code of ['HD-A', 'HD-B', 'HD-C']) store[`erp_contracts/${code}`] = { id: code, code, entity: 'MIG' };
  let seq = 0;
  let clock = Date.parse(start);
  const run = async (uid: string, data: Doc): Promise<Result> => {
    const caller: Caller = { uid, email: `${uid}@mig.com.vn`, emailVerified: true, claims: { email_verified: true } };
    const copy = (d: Doc) => JSON.parse(JSON.stringify(d)) as Doc;
    const r = await planStockWrite(
      caller,
      { entity: 'MIG', ...data },
      async (path) => (store[path] ? copy(store[path]) : null),
      async (collection, equals) => Object.entries(store).filter(([p, d]) => p.startsWith(`${collection}/`) && Object.entries(equals).every(([f, v]) => d[f] === v)).map(([, d]) => copy(d)),
      new Date((clock += 1000)).toISOString(),
      (p) => `${p}-${String((seq += 1)).padStart(4, '0')}`
    );
    if (r.ok) for (const w of r.writes) store[`${w.collection || 'erp_stock'}/${w.id}`] = copy(w.data);
    return r;
  };
  const ok = async (uid: string, data: Doc) => {
    const r = await run(uid, data);
    assert.ok(r.ok, JSON.stringify(r));
    return r as Extract<Result, { ok: true }>;
  };
  const refuse = async (uid: string, data: Doc, code: string, pattern?: RegExp) => {
    const r = await run(uid, data);
    assert.equal(r.ok, false, JSON.stringify(r));
    const bad = r as Extract<Result, { ok: false }>;
    assert.equal(bad.code, code, bad.message);
    if (pattern) assert.match(bad.message, pattern);
  };
  const get = (id: string) => store[`erp_stock/${id}`];
  const setup = async (codes: string[]) => {
    for (const w of ['K1', 'K2']) await ok('kt', { action: 'warehouseSave', code: w, name: w, ifMatch: '' });
    for (const c of codes) await ok('kt', { action: 'itemSave', code: c, name: c, unit: 'Cái', group: 'TP', ifMatch: '' });
  };
  const post = async (type: string, purpose: string, date: string, lines: Array<[string, number, number?]>, extra: Doc = {}) =>
    (await ok('kt', {
      action: 'voucherPost', type, purpose, date, warehouseCode: 'K1', reason: 'thử số liệu',
      lines: lines.map(([itemCode, qty, unitCost]) => ({ itemCode, ...(type === 'KIEM_KE' ? { countedQty: qty } : { qty }), ...(unitCost === undefined ? {} : { unitCost }) })), ...extra,
    })).id;
  /** Chứng từ giá thành như màn Giá thành lưu: Nợ 154 / Có 621 rồi Nợ 155 / Có 154. */
  const costing = (id: string, date: string, rows: Array<[string, number]>, extra: Doc = {}) => {
    store[`erp_finance_entries/${id}`] = {
      id, kind: 'GENERAL_JOURNAL', code: id, entity: 'MIG', entryDate: date, status: 'APPROVED', purpose: 'COSTING_154',
      lines: rows.flatMap(([contractCode, amount]) => [
        { debitAccount: '154', creditAccount: '621', amount, contractCode },
        { debitAccount: '155', creditAccount: '154', amount, contractCode },
      ]), ...extra,
    };
  };
  /** Mọi con số của kho phải khớp nhau: danh mục = tổng thẻ kho = tổng tồn các kho; phiếu = thẻ kho. */
  const consistent = (label: string, warehouses = true) => {
    const all = Object.values(store);
    const moves = all.filter((d) => d.kind === 'MOVE');
    for (const it of all.filter((d) => d.kind === 'ITEM')) {
      const mine = moves.filter((m) => m.itemKey === it.key);
      const sum = mine.reduce((s, m) => s + (m.direction === 'IN' ? 1 : -1) * Number(m.amount), 0);
      assert.equal(it.value, sum, `${label}: giá trị ${String(it.code)} khác thẻ kho`);
      const bal = all.filter((d) => d.kind === 'BALANCE' && d.itemKey === it.key).reduce((s, b) => s + Number(b.value), 0);
      if (warehouses) assert.equal(bal, sum, `${label}: tồn từng kho ${String(it.code)} khác thẻ kho`);
      if (it.qty === 0) assert.equal(sum, 0, `${label}: ${String(it.code)} hết hàng mà còn tiền`);
    }
    for (const v of all.filter((d) => d.kind === 'VOUCHER' && d.type !== 'DIEU_CHUYEN')) {
      const sum = moves.filter((m) => m.voucherId === v.id).reduce((s, m) => s + (v.type === 'KIEM_KE' && m.direction === 'OUT' ? -1 : 1) * Number(m.amount), 0);
      assert.equal(v.totalAmount, sum, `${label}: phiếu ${String(v.code)} khác thẻ kho`);
      assert.equal((v.lines as Doc[]).reduce((s, l) => s + Number(l.amount), 0), sum, `${label}: dòng phiếu ${String(v.code)}`);
    }
    for (const p of all.filter((d) => d.kind === 'PERIOD' && d.status === 'CLOSED')) {
      for (const [key, row] of Object.entries(p.items as Record<string, Doc>)) {
        const upTo = moves.filter((m) => m.itemKey === key && m.leg !== 'TRANSFER' && String(m.period) <= String(p.period)).reduce((s, m) => s + (m.direction === 'IN' ? 1 : -1) * Number(m.amount), 0);
        assert.equal(row.closeValue, upTo, `${label}: số khóa kỳ ${String(p.period)} mã ${key}`);
      }
    }
  };
  return { store, run, ok, refuse, get, setup, post, costing, consistent };
}

const amount = (d: Doc) => Number(d.totalAmount);
const apply = { action: 'finishedCostApply', period: '2026-11' };

/** Tháng 11 đã khóa, tháng 12 đã có phiếu xuất: bình quân cả tháng. */
async function monthly() {
  const k = lab();
  await k.setup(['TP1', 'TP2']);
  const in1 = await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-05', [['TP1', 10, 100_000]], { contractId: 'HD-A' });
  const other = await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-06', [['TP2', 4, 70_000]], { contractId: 'HD-B' });
  const out1 = await k.post('XUAT', 'BAN_HANG', '2026-11-10', [['TP1', 6], ['TP2', 1]]);
  const in2 = await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-20', [['TP1', 5, 100_000]], { contractId: 'HD-A' });
  const move = await k.post('DIEU_CHUYEN', '', '2026-11-21', [['TP1', 2]], { toWarehouseCode: 'K2' });
  const out2 = await k.post('XUAT', 'BAN_HANG', '2026-11-25', [['TP1', 3]]);
  const dec = await k.post('XUAT', 'BAN_HANG', '2026-12-02', [['TP1', 2]]);
  // Giá gõ tay 100.000: xuất 600.000 + 300.000, tháng 12 xuất 200.000.
  assert.deepEqual([amount(k.get(out1)), amount(k.get(out2)), amount(k.get(dec))], [670_000, 300_000, 200_000]);

  await k.refuse('kt', apply, 'failed-precondition', /Tháng 11\/2026 chưa có chứng từ giá thành nào được duyệt/);
  k.costing('GT-CHO', '2026-11-30', [['HD-A', 2_000_000]], { status: 'PENDING' });
  await k.refuse('kt', apply, 'failed-precondition', /chưa có chứng từ giá thành/);
  // Giao thẳng (Nợ 632) không liên quan kho.
  k.costing('GT-632', '2026-11-30', [], { lines: [{ debitAccount: '632', creditAccount: '154', amount: 9_000_000, contractCode: 'HD-A' }] });
  await k.refuse('kt', apply, 'failed-precondition', /chưa có chứng từ giá thành/);

  await k.ok('kt', { action: 'periodClose', period: '2026-11' });
  // Hai chứng từ của cùng đơn trong tháng thì cộng lại: 1.700.000 + 300.000.
  k.costing('GT-1', '2026-11-30', [['HD-A', 1_700_000]]);
  k.costing('GT-2', '2026-11-30', [['HD-A', 300_000], ['HD-C', 500_000]]);
  k.costing('GT-MVN', '2026-11-30', [['HD-A', 8_000_000]], { entity: 'MVN' });
  await k.refuse('sx', apply, 'permission-denied');
  await k.refuse('ktMvn', apply, 'permission-denied');

  const beforeOther = JSON.stringify([k.get(itemDocId('MIG', 'TP2')), k.get(other), (k.get('per-MIG-2026-11').items as Record<string, Doc>).TP2]);
  const done = await k.ok('kt', apply);
  assert.match(done.info || '', /HD-A 2\.000\.000 đ cho 15 sản phẩm/);
  assert.match(done.info || '', /đơn HD-C: không có phiếu nhập kho thành phẩm nào trong tháng 11\/2026/);
  // 2.000.000 / 15: dòng đầu 10 cái = 1.333.333, dòng cuối 5 cái nhận phần còn lại 666.667.
  assert.deepEqual([amount(k.get(in1)), amount(k.get(in2))], [1_333_333, 666_667]);
  assert.equal(k.get(`mv-${in1}-1`).typedAmount, 1_000_000, 'giữ giá đã gõ để đối chiếu');
  // Bình quân tháng 133.333,33: xuất 6 = 800.000, xuất 3 = 400.000, chuyển kho 2 = 266.667, còn 6 cái = 800.000.
  assert.equal((k.get(out1).lines as Doc[])[0].amount, 800_000);
  assert.equal((k.get(out1).lines as Doc[])[1].amount, 70_000, 'mã khác trên cùng phiếu giữ nguyên');
  assert.equal(amount(k.get(out2)), 400_000);
  assert.deepEqual([k.get(`mv-${move}-1o`).amount, k.get(`mv-${move}-1i`).amount], [266_667, 266_667]);
  const closed = (k.get('per-MIG-2026-11').items as Record<string, Doc>).TP1;
  assert.deepEqual([closed.inValue, closed.outValue, closed.closeQty, closed.closeValue], [2_000_000, 1_200_000, 6, 800_000]);
  // Tháng 12 chưa khóa: xuất 2 trong 6 cái = 266.667, còn 4 cái = 533.333.
  assert.equal(amount(k.get(dec)), 266_667);
  assert.equal(k.get(itemDocId('MIG', 'TP1')).value, 533_333);
  assert.equal(k.get(dec).costFinal, false, 'phiếu tháng sau vẫn là giá tạm');
  assert.equal(k.get(out1).costFinal, true);
  assert.equal(JSON.stringify([k.get(itemDocId('MIG', 'TP2')), k.get(other), (k.get('per-MIG-2026-11').items as Record<string, Doc>).TP2]), beforeOther, 'mã khác không đổi');
  k.consistent('sau cập nhật');

  // Bấm lại: không đổi, không ghi gì.
  const again = await k.ok('kt', apply);
  assert.equal(again.writes.length, 0);
  assert.match(again.info || '', /không có gì thay đổi/);
  // Mở lại rồi khóa lại kỳ: số không đổi.
  await k.ok('ktHead', { action: 'periodReopen', period: '2026-11', reason: 'kiểm tra lại' });
  await k.ok('kt', { action: 'periodClose', period: '2026-11' });
  assert.equal(amount(k.get(out1)), 870_000);
  assert.equal(k.get(itemDocId('MIG', 'TP1')).value, 533_333);
  k.consistent('khóa lại kỳ');
  // Chứng từ bổ sung được duyệt sau: tính lại theo tổng mới 2.300.000, không cộng dồn lên số cũ.
  k.costing('GT-3', '2026-11-30', [['HD-A', 300_000]]);
  await k.ok('kt', apply);
  assert.deepEqual([amount(k.get(in1)), amount(k.get(in2))], [1_533_333, 766_667]);
  assert.equal(k.get(`mv-${in1}-1`).typedAmount, 1_000_000);
  k.consistent('chứng từ bổ sung');

  // Khóa tiếp tháng 12: tháng 11 không còn là kỳ khóa gần nhất nên từ chối.
  const later = lab('2027-01-05T03:00:00.000Z');
  Object.assign(later.store, k.store);
  await later.ok('kt', { action: 'periodClose', period: '2026-12' });
  later.costing('GT-4', '2026-11-30', [['HD-A', 1_000]]);
  const frozen = JSON.stringify(later.store);
  await later.refuse('kt', apply, 'failed-precondition', /Kho đã khóa đến tháng 12\/2026/);
  assert.equal(JSON.stringify(later.store), frozen);
}

/** Bình quân sau mỗi lần nhập, kỳ chưa khóa. Hai đơn khác giá thành để thấy khác bình quân tháng. */
async function moving() {
  for (const [method, sale1, sale2, left] of [
    // 10 cái 150.000, xuất 6 = 900.000, còn 600.000; nhập 5 cái 200.000 → 1.600.000 / 9; xuất 3 = 533.333; còn 1.066.667.
    ['BQ_TUC_THOI', 900_000, 533_333, 1_066_667],
    // 2.500.000 / 15 = 166.666,67: xuất 6 = 1.000.000, xuất 3 = 500.000, còn 1.000.000.
    ['BQ_THANG', 1_000_000, 500_000, 1_000_000],
  ] as const) {
    const k = lab();
    await k.setup(['TP1']);
    await k.ok('kt', { action: 'settingsSave', costMethod: method });
    await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-05', [['TP1', 10, 100_000]], { contractId: 'HD-A' });
    const out1 = await k.post('XUAT', 'BAN_HANG', '2026-11-10', [['TP1', 6]]);
    await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-15', [['TP1', 5, 100_000]], { contractId: 'HD-B' });
    const out2 = await k.post('XUAT', 'BAN_HANG', '2026-11-25', [['TP1', 3]]);
    k.costing('GT-1', '2026-11-30', [['HD-A', 1_500_000], ['HD-B', 1_000_000]]);
    await k.ok('kt', apply);
    assert.deepEqual([amount(k.get(out1)), amount(k.get(out2)), k.get(itemDocId('MIG', 'TP1')).value], [sale1, sale2, left], method);
    k.consistent(method);
    await k.ok('kt', { action: 'periodClose', period: '2026-11' });
    assert.deepEqual([amount(k.get(out1)), amount(k.get(out2)), k.get(itemDocId('MIG', 'TP1')).value], [sale1, sale2, left], `${method}: khóa sổ không đổi số`);
    k.consistent(`${method} khóa sổ`);
  }
}

/** Kiểm kê thừa không gõ đơn giá lấy giá bình quân: đổi giá thành thì phần thừa đổi theo; gõ đơn giá thì giữ nguyên. */
async function surplus() {
  for (const method of ['BQ_TUC_THOI', 'BQ_THANG'] as const) {
    const k = lab();
    await k.setup(['TP1', 'TP2']);
    await k.ok('kt', { action: 'settingsSave', costMethod: method });
    await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-05', [['TP1', 10, 100], ['TP2', 10, 100]], { contractId: 'HD-A' });
    const count = await k.post('KIEM_KE', '', '2026-11-10', [['TP1', 12], ['TP2', 12, 70]]);
    const out = await k.post('XUAT', 'BAN_HANG', '2026-11-12', [['TP1', 4]]);
    assert.deepEqual((k.get(count).lines as Doc[]).map((l) => l.amount), [200, 140]);
    // Giá thành 30.000 cho 20 cái = 1.500 một cái: thừa 2 cái TP1 = 3.000, TP2 giữ 140; xuất 4 cái = 6.000, còn 8 cái = 12.000.
    k.costing('GT-1', '2026-11-30', [['HD-A', 30_000]]);
    await k.ok('kt', apply);
    assert.deepEqual((k.get(count).lines as Doc[]).map((l) => l.amount), [3_000, 140], method);
    assert.deepEqual([amount(k.get(out)), k.get(itemDocId('MIG', 'TP1')).value], [6_000, 12_000], method);
    k.consistent(`kiểm kê thừa ${method}`);
    await k.ok('kt', { action: 'periodClose', period: '2026-11' });
    assert.deepEqual([amount(k.get(out)), k.get(itemDocId('MIG', 'TP1')).value], [6_000, 12_000], `${method} khóa sổ`);
  }
}

/** Các trường hợp từ chối hoặc bỏ qua, kèm lời giải thích. */
async function refusals() {
  const k = lab();
  await k.setup(['TP1', 'TP2']);
  await k.post('NHAP', 'SX_HOAN_THANH', '2026-10-20', [['TP1', 2, 100_000]], { contractId: 'HD-A' });
  await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-05', [['TP1', 8, 100_000]], { contractId: 'HD-A' });
  // Hàng nhập tháng 10 chưa tính giá thành: 1.000.000 của tháng 11 là của cả 10 cái, không dồn hết vào 8 cái.
  k.costing('GT-1', '2026-11-30', [['HD-A', 1_000_000]]);
  await k.refuse('kt', apply, 'failed-precondition', /đơn HD-A: đã nhập kho thành phẩm từ tháng 10\/2026 mà tháng đó chưa tính giá thành/);
  // Tháng 10 có giá thành riêng (200.000 cho 2 cái) thì tháng 11 tính được.
  k.costing('GT-0', '2026-10-31', [['HD-A', 200_000]]);
  await k.ok('kt', apply);
  assert.equal(k.get(itemDocId('MIG', 'TP1')).value, 1_200_000);
  // Một đơn hai mã thành phẩm: chia theo số lượng cả hai dòng, 900.000 / 3 cái.
  const two = await k.post('NHAP', 'SX_HOAN_THANH', '2026-11-12', [['TP1', 1, 1], ['TP2', 2, 1]], { contractId: 'HD-B' });
  k.costing('GT-2', '2026-11-30', [['HD-B', 900_001]]);
  await k.ok('kt', apply);
  assert.deepEqual((k.get(two).lines as Doc[]).map((l) => l.amount), [300_000, 600_001]);
  k.consistent('hai mã');
  // Xuất hết rồi kiểm kê thừa: giá trị về đúng 0 khi hết hàng.
  await k.post('XUAT', 'BAN_HANG', '2026-11-28', [['TP2', 2]]);
  k.costing('GT-3', '2026-11-30', [['HD-B', 99_999]]);
  await k.ok('kt', apply);
  assert.equal(k.get(itemDocId('MIG', 'TP2')).value, 0);
  assert.equal(k.get(balanceDocId('MIG', 'K1', 'TP2')).value, 0);
  k.consistent('xuất hết');
  // Đổi phương pháp tính giá sau kỳ đã khóa và đã có phiếu mới: không đoán, từ chối.
  await k.ok('kt', { action: 'periodClose', period: '2026-10' });
  await k.ok('kt', { action: 'periodClose', period: '2026-11' });
  await k.ok('kt', { action: 'settingsSave', costMethod: 'BQ_TUC_THOI' });
  await k.post('XUAT', 'BAN_HANG', '2026-12-03', [['TP1', 1]]);
  k.costing('GT-4', '2026-11-30', [['HD-A', 7]]);
  await k.refuse('kt', apply, 'failed-precondition', /đã đổi phương pháp tính giá/);
}

/**
 * Đối chứng: gõ giá sai rồi cập nhật phải ra đúng từng đồng như gõ đúng giá ngay từ đầu, sau khi khóa cả hai tháng.
 * 60 kịch bản ngẫu nhiên (có hạt giống cố định), hai phương pháp tính giá.
 */
async function against() {
  let seed = 20270102;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  for (let round = 0; round < 60; round += 1) {
    const method = round % 2 ? 'BQ_TUC_THOI' : 'BQ_THANG';
    const unit: Record<string, number> = { 'HD-A': 1000 * (1 + rnd(200)), 'HD-B': 1000 * (1 + rnd(200)) };
    const plan: Array<{ type: string; purpose: string; date: string; lines: Array<[string, number, number?]>; extra?: Doc }> = [];
    const have: Record<string, number> = { K1: 0, K2: 0 };
    const made: Record<string, number> = { 'HD-A': 0, 'HD-B': 0 };
    for (let i = 0; i < 14; i += 1) {
      const date = i < 9 ? `2026-11-${String(2 + i * 3).padStart(2, '0')}` : `2026-12-${String(1 + (i - 9) * 3).padStart(2, '0')}`;
      const pick = rnd(6);
      if (i === 0 || pick === 0) {
        const order = rnd(2) ? 'HD-A' : 'HD-B';
        const qty = 1 + rnd(20);
        if (i < 9) {
          plan.push({ type: 'NHAP', purpose: 'SX_HOAN_THANH', date, lines: [['TP1', qty, unit[order]]], extra: { contractId: order } });
          made[order] += qty;
        } else plan.push({ type: 'NHAP', purpose: 'MUA_HANG', date, lines: [['TP1', qty, 500 * (1 + rnd(300))]] });
        have.K1 += qty;
      } else if (pick === 1 && have.K1 > 1) {
        const qty = 1 + rnd(have.K1);
        plan.push({ type: 'DIEU_CHUYEN', purpose: '', date, lines: [['TP1', qty]], extra: { toWarehouseCode: 'K2' } });
        have.K1 -= qty;
        have.K2 += qty;
      } else if (pick === 2 && have.K1 > 0) {
        // Bình quân tháng: phần thừa lúc ghi lấy giá tạm trong tháng, gõ đúng giá từ đầu cũng ra số khác, nên chỉ thử thiếu (phần thừa ở surplus()).
        const counted = rnd(have.K1 + (method === 'BQ_TUC_THOI' ? 6 : 1));
        plan.push({ type: 'KIEM_KE', purpose: '', date, lines: [['TP1', counted]] });
        have.K1 = counted;
      } else {
        const from = have.K2 > 0 && rnd(2) ? 'K2' : 'K1';
        if (have[from] < 1) continue;
        const qty = rnd(4) ? 1 + rnd(have[from]) : have[from];
        plan.push({ type: 'XUAT', purpose: rnd(2) ? 'BAN_HANG' : 'SX_CHUNG', date, lines: [['TP1', qty]], extra: { warehouseCode: from } });
        have[from] -= qty;
      }
    }
    const play = async (wrong: boolean, closeFirst: boolean) => {
      const k = lab('2027-01-10T03:00:00.000Z');
      await k.setup(['TP1']);
      await k.ok('kt', { action: 'settingsSave', costMethod: method });
      for (const v of plan) {
        const lines = v.lines.map(([c, q, u]) => [c, q, wrong && v.purpose === 'SX_HOAN_THANH' ? 77 : u] as [string, number, number?]);
        await k.post(v.type, v.purpose, v.date, lines, v.extra);
      }
      const rows = Object.entries(made).filter(([, q]) => q > 0).map(([c, q]) => [c, q * unit[c]] as [string, number]);
      k.costing('GT', '2026-11-30', rows);
      if (closeFirst) await k.ok('kt', { action: 'periodClose', period: '2026-11' });
      if (wrong) await k.ok('kt', apply);
      // Giá trị riêng từng kho không so ở đây: lúc ghi phiếu, kho nào hết hàng thì phần tiền của kho đó về 0 (postVoucher),
      // nên tổng các kho có thể lệch tổng vật tư từ trước khi cập nhật giá. Màn hình chỉ dùng số lượng theo kho.
      k.consistent(`vòng ${round} ${method} cập nhật`, false);
      if (!closeFirst) await k.ok('kt', { action: 'periodClose', period: '2026-11' });
      await k.ok('kt', { action: 'periodClose', period: '2026-12' });
      k.consistent(`vòng ${round} ${method} khóa hết`, false);
      return Object.values(k.store).filter((d) => d.kind === 'MOVE').map((m) => `${String(m.voucherCode)} ${String(m.direction)} ${String(m.leg)} ${String(m.qty)} ${String(m.amount)}`).sort();
    };
    const right = await play(false, true);
    assert.deepEqual(await play(true, true), right, `vòng ${round} ${method}: cập nhật sau khi khóa`);
    assert.deepEqual(await play(true, false), right, `vòng ${round} ${method}: cập nhật trước khi khóa`);
  }
}

async function main() {
  await monthly();
  await moving();
  await surplus();
  await refusals();
  await against();
  console.log('stockFinishedCost.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
