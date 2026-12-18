/**
 * Hợp đồng sản phẩm tự phát triển trên Auth + Firestore có tên + Functions Emulator: nối dây truy vấn danh mục đã duyệt
 * (erp_ecn) trong giao dịch của writeOrderLots và writeStock. Ca chi tiết ở selfDevProduct.test.ts.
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

const app = initializeApp({ projectId: PROJECT }, 'self-dev');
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

async function call(name: string, token: string, data: unknown): Promise<Body> {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/${name}`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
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

async function person(uid: string, departmentCode: string) {
  const email = `${uid}@qa.invalid`;
  await db.collection('erp_users').doc(uid).set({
    id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', roleCode: 'STAFF', departmentCode, entity: 'MIG',
  });
  await auth.createUser({ uid, email, emailVerified: true });
  return idToken(uid);
}

const stamp = '2026-12-17T01:00:00.000Z';
const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

async function main() {
  const mh = await person('sd-mh', 'PHONG_MUA_HANG_KHO');
  const qa = await person('sd-qa', 'PHONG_QA_QC');

  await db.collection('erp_contracts').doc('sd-ct-1').set({
    id: 'sd-ct-1', entity: 'MIG', code: 'HD-SD', contractModel: 'SAN_PHAM_TU_PHAT_TRIEN', approvalStatus: 'APPROVED',
    callOffs: [{ id: 'sd-co-1', poCode: 'PO-SD', productCode: 'SD-GPS', quantity: 2, unitPriceVnd: 1000 }],
  });
  await db.collection('erp_order_acceptance').doc('sd-plan-1').set({ id: 'sd-plan-1', planId: 'sd-plan-1', entity: 'MIG', contractId: 'sd-ct-1', massOpen: true });
  await db.collection('erp_order_flow').doc('bom-sd-ct-1').set({ id: 'bom-sd-ct-1', kind: 'BOM', entity: 'MIG', contractId: 'sd-ct-1', status: 'LOCKED', version: 1 });
  const lot = (id: string) => ({
    id, planId: 'sd-plan-1', entity: 'MIG', contractId: 'sd-ct-1', lotCode: 'LO-SD', quantityAccepted: 1, quantityRejected: 0,
    ncrId: '', note: '', linkedShipmentId: '', acceptedFloor: 0, boardQuality: null, updatedAt: stamp, updatedByUid: 'sd-qa',
  });

  // Chưa có phiếu chuyển giao đã chốt: không lập lô, không xuất kho giao.
  const lotBlocked = await call('writeOrderLots', qa, { writes: [{ id: 'sd-lot-1', data: lot('sd-lot-1'), merge: false }] });
  assert.equal(lotBlocked.error?.status, 'FAILED_PRECONDITION', JSON.stringify(lotBlocked));

  assert.ok((await call('writeStock', mh, { action: 'warehouseSave', entity: 'MIG', code: 'SD-TP', name: 'Kho TP', ifMatch: '' })).result);
  assert.ok((await call('writeStock', mh, { action: 'itemSave', entity: 'MIG', code: 'SD-GPS', name: 'GPS', unit: 'Cái', group: 'TP', ifMatch: '' })).result);
  const opening = await call('writeStock', mh, {
    action: 'voucherPost', entity: 'MIG', type: 'NHAP', purpose: 'TON_DAU', date: today, warehouseCode: 'SD-TP', lines: [{ itemCode: 'SD-GPS', qty: 5, unitCost: 100 }],
  });
  assert.ok(opening.result, JSON.stringify(opening));
  const sale = (qty: number) => call('writeStock', mh, {
    action: 'voucherPost', entity: 'MIG', type: 'XUAT', purpose: 'BAN_HANG', date: today, warehouseCode: 'SD-TP',
    contractId: 'sd-ct-1', callOffId: 'sd-co-1', lines: [{ itemCode: 'SD-GPS', qty }],
  });
  const saleBlocked = await sale(1);
  assert.equal(saleBlocked.error?.status, 'FAILED_PRECONDITION', JSON.stringify(saleBlocked));

  await db.collection('erp_ecn').doc('sd-cg-1').set({
    id: 'sd-cg-1', code: 'CGSP-SD', recordKind: 'CN1_HANDOVER', status: 'APPROVED', entity: 'MIG', productCode: 'SD-GPS',
    productName: 'GPS Smart', version: 'FW 1', receivedAt: stamp, history: [{ at: stamp, to: 'APPROVED' }],
  });
  const lotOk = await call('writeOrderLots', qa, { writes: [{ id: 'sd-lot-1', data: lot('sd-lot-1'), merge: false }] });
  assert.equal(lotOk.result?.saved, 1, JSON.stringify(lotOk));

  const first = await sale(2);
  assert.ok(first.result?.id, JSON.stringify(first));
  const voucher = (await db.collection('erp_stock').doc(String(first.result!.id)).get()).data() || {};
  assert.equal(voucher.callOffId, 'sd-co-1');
  assert.equal(voucher.contractId, 'sd-ct-1');
  // Đã giao đủ 2: truy vấn phiếu cũ trong giao dịch chặn giao thêm.
  const over = await sale(1);
  assert.equal(over.error?.status, 'FAILED_PRECONDITION', JSON.stringify(over));

  console.log('selfDev.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
