/**
 * writeStock trên Auth + Firestore có tên + Functions Emulator: nối dây callable (xác thực, giao dịch có truy vấn,
 * ghi nhiều tài liệu, chặn âm kho khi hai người cùng xuất). Ca quyền chi tiết ở stock.test.ts.
 * Chỉ chạy với firebase emulators:exec --project demo-mig-rules.
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DB = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';

if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== PROJECT) {
  throw new Error('Refusing non-demo GCLOUD_PROJECT');
}

const app = initializeApp({ projectId: PROJECT }, 'stock');
const auth = getAuth(app);
const db = getFirestore(app, DB);

type Body = { result?: Record<string, unknown>; error?: { status?: string; message?: string } };

async function idToken(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const data = await res.json() as { idToken?: string };
  assert.ok(res.ok && data.idToken, JSON.stringify(data));
  return data.idToken;
}

async function call(name: string, token: string | null, data: unknown): Promise<Body> {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/${name}`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ data }),
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) as Body : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return body;
  }
  throw new Error(`${name} unavailable in Functions Emulator`);
}

async function person(uid: string, departmentCode: string, extra: Record<string, unknown> = {}) {
  const email = `${uid}@qa.invalid`;
  await db.collection('erp_users').doc(uid).set({
    id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', roleCode: 'STAFF', departmentCode, entity: 'MIG', ...extra,
  });
  await auth.createUser({ uid, email, emailVerified: true });
  return idToken(uid);
}

async function main() {
  const mh = await person('stk-mh', 'PHONG_MUA_HANG_KHO');
  const sx = await person('stk-sx', 'KHOI_SAN_XUAT_MES');
  const kd = await person('stk-kd', 'PHONG_KINH_DOANH');

  const noAuth = await call('writeStock', null, { action: 'itemSave', entity: 'MIG' });
  assert.equal(noAuth.error?.status, 'UNAUTHENTICATED');
  const denied = await call('writeStock', kd, { action: 'itemSave', entity: 'MIG', code: 'EM-1', name: 'Vật tư', unit: 'Cái', group: 'NVL', ifMatch: '' });
  assert.equal(denied.error?.status, 'PERMISSION_DENIED', JSON.stringify(denied));
  const item = await call('writeStock', mh, { action: 'itemSave', entity: 'MIG', code: 'EM-1', name: 'Vật tư', unit: 'Cái', group: 'NVL', ifMatch: '' });
  assert.equal(item.result?.id, 'it-MIG-EM-1', JSON.stringify(item));
  const wh = await call('writeStock', mh, { action: 'warehouseSave', entity: 'MIG', code: 'EM-KHO', name: 'Kho thử', ifMatch: '' });
  assert.equal(wh.result?.id, 'wh-MIG-EM-KHO', JSON.stringify(wh));

  const date = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const pn = await call('writeStock', mh, {
    action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date, warehouseCode: 'EM-KHO',
    lines: [{ itemCode: 'EM-1', qty: 10, unitCost: 1000 }],
  });
  assert.ok(String(pn.result?.id || '').startsWith('vc-'), JSON.stringify(pn));
  const voucher = await db.collection('erp_stock').doc(String(pn.result?.id)).get();
  assert.equal(voucher.get('totalAmount'), 10000);
  assert.equal(voucher.get('counterAccount'), '331');

  // Hai người cùng xuất 7 trên tồn 10: giao dịch xếp lượt, chỉ một phiếu qua, không âm kho.
  const out = { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'SX_CHUNG', date, warehouseCode: 'EM-KHO', lines: [{ itemCode: 'EM-1', qty: 7 }] };
  const both = await Promise.all([call('writeStock', sx, out), call('writeStock', mh, out)]);
  assert.equal(both.filter((b) => b.result).length, 1, JSON.stringify(both));
  assert.equal(both.filter((b) => b.error?.status === 'FAILED_PRECONDITION').length, 1, JSON.stringify(both));
  const bal = await db.collection('erp_stock').doc('bal-MIG-EM-KHO-EM-1').get();
  assert.equal(bal.get('qty'), 3);
  const it = await db.collection('erp_stock').doc('it-MIG-EM-1').get();
  assert.equal(it.get('qty'), 3);
  assert.equal(it.get('value'), 3000);
  const moves = await db.collection('erp_stock').where('entity', '==', 'MIG').where('kind', '==', 'MOVE').where('itemKey', '==', 'EM-1').get();
  assert.equal(moves.size, 2);

  // Giữ chỗ theo BOM đã chốt và xuất sản xuất theo đơn (đọc hợp đồng, BOM, lô trong giao dịch).
  await db.collection('erp_contracts').doc('stk-ct').set({ id: 'stk-ct', entity: 'MIG', code: 'HD-STK' });
  await db.collection('erp_order_flow').doc('bom-stk-ct').set({
    id: 'bom-stk-ct', kind: 'BOM', entity: 'MIG', contractId: 'stk-ct', status: 'LOCKED', version: 1, orderQuantity: 1,
    lines: [{ id: 'l1', itemCode: 'EM-1', quantity: 2, unit: 'Cái' }],
  });
  const rsv = await call('writeStock', sx, { action: 'reserveFromBom', entity: 'MIG', contractId: 'stk-ct' });
  assert.equal(rsv.result?.id, 'rsv-MIG-stk-ct', JSON.stringify(rsv));
  const blocked = await call('writeStock', mh, { ...out, lines: [{ itemCode: 'EM-1', qty: 2 }] });
  assert.equal(blocked.error?.status, 'FAILED_PRECONDITION', 'phần giữ chỗ không cho phiếu khác lấy');
  const issue = await call('writeStock', sx, { ...out, purpose: 'SX_DON', contractId: 'stk-ct', lines: [{ itemCode: 'EM-1', qty: 2 }] });
  assert.ok(issue.result?.id, JSON.stringify(issue));
  const after = await db.collection('erp_stock').doc('rsv-MIG-stk-ct').get();
  assert.equal((after.get('lines') as Record<string, { issued: number }>)['EM-1'].issued, 2);

  // Đề nghị mua: trình tạo tờ trình apr-stk- trong erp_approvals, Trưởng P. Mua hàng duyệt qua hàm máy chủ.
  const head = await person('stk-mh-head', 'PHONG_MUA_HANG_KHO', { role: 'DEPT_HEAD' });
  const pr = await call('writeStock', sx, { action: 'prSave', entity: 'MIG', lines: [{ itemCode: 'EM-1', qty: 5, estUnitPrice: 1000 }], reason: 'Bổ sung' });
  const prId = String(pr.result?.id || '');
  assert.ok(prId.startsWith('pr-'), JSON.stringify(pr));
  const sub = await call('writeStock', sx, { action: 'prSubmit', entity: 'MIG', id: prId });
  assert.ok(sub.result, JSON.stringify(sub));
  const apr = await db.collection('erp_approvals').doc(`apr-stk-${prId}-1`).get();
  assert.equal(apr.get('status'), 'Chờ phê duyệt');
  const selfOk = await call('writeStock', sx, { action: 'prDecide', entity: 'MIG', id: prId, decision: 'approve' });
  assert.equal(selfOk.error?.status, 'PERMISSION_DENIED');
  const dec = await call('writeStock', head, { action: 'prDecide', entity: 'MIG', id: prId, decision: 'approve', note: 'Đồng ý' });
  assert.ok(dec.result, JSON.stringify(dec));
  assert.equal((await db.collection('erp_approvals').doc(`apr-stk-${prId}-1`).get()).get('status'), 'Đã phê duyệt');

  // Gửi hai lần cùng khóa (bấm lại khi mạng chập chờn), kể cả chạy song song: một phiếu, tồn cộng một lần.
  const keyed = { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date, warehouseCode: 'EM-KHO', lines: [{ itemCode: 'EM-1', qty: 9, unitCost: 1000 }], requestKey: 'emu-gui-lai-0001' };
  const beforeQty = Number((await db.collection('erp_stock').doc('bal-MIG-EM-KHO-EM-1').get()).get('qty'));
  const sent = await Promise.all([call('writeStock', mh, keyed), call('writeStock', mh, keyed)]);
  sent.push(await call('writeStock', mh, keyed));
  assert.deepEqual([...new Set(sent.map((r) => r.result?.id))], ['vc-MIG-emu-gui-lai-0001'], JSON.stringify(sent));
  assert.equal(Number((await db.collection('erp_stock').doc('bal-MIG-EM-KHO-EM-1').get()).get('qty')), beforeQty + 9);
  // Hàng vừa nhập hôm nay không xuất được cho hôm qua (đọc thẻ kho theo kỳ trong giao dịch).
  const yesterday = new Date(Date.now() + 7 * 3600 * 1000 - 86_400_000).toISOString().slice(0, 10);
  const early = await call('writeStock', mh, { ...out, date: yesterday, lines: [{ itemCode: 'EM-1', qty: 1 }] });
  assert.equal(early.error?.status, 'FAILED_PRECONDITION', JSON.stringify(early));

  // Cập nhật giá nhập kho thành phẩm: máy chủ tự đọc chứng từ giá thành đã duyệt trong sổ kế toán (truy vấn trong giao dịch).
  const kt = await person('stk-kt', 'PHONG_TAI_CHINH_KE_TOAN');
  await call('writeStock', mh, { action: 'itemSave', entity: 'MIG', code: 'EM-TP', name: 'Thành phẩm', unit: 'Cái', group: 'TP', ifMatch: '' });
  const made = await call('writeStock', mh, { action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'SX_HOAN_THANH', date, warehouseCode: 'EM-KHO', contractId: 'stk-ct', lines: [{ itemCode: 'EM-TP', qty: 3, unitCost: 1 }] });
  const sold = await call('writeStock', mh, { action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'BAN_HANG', date, warehouseCode: 'EM-KHO', lines: [{ itemCode: 'EM-TP', qty: 1 }] });
  assert.ok(made.result?.id && sold.result?.id, JSON.stringify([made, sold]));
  const applyCost = { action: 'finishedCostApply', entity: 'MIG', period: date.slice(0, 7) };
  const costing = {
    id: 'gj-stk-gt', kind: 'GENERAL_JOURNAL', code: 'GT-STK', entity: 'MIG', entryDate: date, status: 'PENDING', purpose: 'COSTING_154', amount: 200000,
    lines: [{ debitAccount: '154', creditAccount: '621', amount: 100000, contractCode: 'HD-STK' }, { debitAccount: '155', creditAccount: '154', amount: 100000, contractCode: 'HD-STK' }],
  };
  await db.collection('erp_finance_entries').doc('gj-stk-gt').set(costing);
  const notApproved = await call('writeStock', kt, applyCost);
  assert.equal(notApproved.error?.status, 'FAILED_PRECONDITION', JSON.stringify(notApproved));
  await db.collection('erp_finance_entries').doc('gj-stk-gt').update({ status: 'APPROVED' });
  assert.equal((await call('writeStock', mh, applyCost)).error?.status, 'PERMISSION_DENIED');
  // Hai người cùng bấm, rồi bấm lại: 100.000 cho 3 cái, xuất bán 1 cái 33.333, còn 2 cái 66.667. Không cộng dồn.
  const applied = await Promise.all([call('writeStock', kt, applyCost), call('writeStock', kt, applyCost)]);
  applied.push(await call('writeStock', kt, applyCost));
  assert.ok(applied.every((r) => r.result), JSON.stringify(applied));
  assert.match(String(applied[2].result?.info), /không có gì thay đổi/);
  const stockDoc = async (id: string) => (await db.collection('erp_stock').doc(id).get()).data() as Record<string, unknown>;
  assert.equal((await stockDoc(String(made.result.id))).totalAmount, 100000);
  assert.equal((await stockDoc(String(sold.result.id))).totalAmount, 33333);
  assert.equal((await stockDoc('it-MIG-EM-TP')).value, 66667);
  assert.equal((await stockDoc('bal-MIG-EM-KHO-EM-TP')).value, 66667);
  assert.equal(((await stockDoc(`fgc-MIG-${date.slice(0, 7)}`)).history as unknown[]).length, 1);

  console.log('stock.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
