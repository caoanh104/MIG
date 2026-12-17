/**
 * writeOrderLots (lô nghiệm thu hàng loạt) trên Auth + Firestore có tên + Functions Emulator:
 * nối dây callable (xác thực, giao dịch, ghi). Ca quyền chi tiết ở orderFulfillment.rules.test.ts.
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

const app = initializeApp({ projectId: PROJECT }, 'order-lots');
const auth = getAuth(app);
const db = getFirestore(app, DB);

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

async function call(token: string | null, writes: unknown[]) {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/writeOrderLots`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ data: { writes } }),
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) as { result?: { saved?: number }; error?: { status?: string } } : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return body;
  }
  throw new Error('writeOrderLots unavailable in Functions Emulator');
}

async function person(uid: string, email: string, departmentCode: string) {
  await db.collection('erp_users').doc(uid).set({
    id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', roleCode: 'STAFF', departmentCode, entity: 'MIG',
  });
  await auth.createUser({ uid, email, emailVerified: true });
  return idToken(uid);
}

const stamp = '2026-12-15T01:00:00.000Z';

function lot(id: string, uid: string, extra: Record<string, unknown> = {}) {
  return {
    id, planId: 'ol-plan-1', entity: 'MIG', contractId: 'ol-ct-1', lotCode: 'LO-1', quantityAccepted: 5, quantityRejected: 0,
    ncrId: '', note: '', linkedShipmentId: '', acceptedFloor: 0, boardQuality: null, updatedAt: stamp, updatedByUid: uid, ...extra,
  };
}

async function main() {
  await db.collection('erp_order_acceptance').doc('ol-plan-1').set({
    id: 'ol-plan-1', planId: 'ol-plan-1', entity: 'MIG', contractId: 'ol-ct-1', massOpen: true,
  });
  // Lập lô cần BOM đã chốt (orderLotsBomGate.ts).
  await db.collection('erp_order_flow').doc('bom-ol-ct-1').set({
    id: 'bom-ol-ct-1', kind: 'BOM', entity: 'MIG', contractId: 'ol-ct-1', status: 'LOCKED', version: 1,
  });
  const qa = await person('ol-qa', 'ol.qa@qa.invalid', 'PHONG_QA_QC');
  const sales = await person('ol-kd', 'ol.kd@qa.invalid', 'PHONG_KINH_DOANH');

  const noAuth = await call(null, [{ id: 'ol-lot-0', data: lot('ol-lot-0', 'ol-qa'), merge: false }]);
  assert.equal(noAuth.error?.status, 'UNAUTHENTICATED');

  const ok = await call(qa, [{ id: 'ol-lot-1', data: lot('ol-lot-1', 'ol-qa'), merge: true, ifMatch: '' }]);
  assert.equal(ok.result?.saved, 1, JSON.stringify(ok));
  assert.equal((await db.collection('erp_order_lots').doc('ol-lot-1').get()).get('lotCode'), 'LO-1');

  const denied = await call(sales, [{ id: 'ol-lot-2', data: lot('ol-lot-2', 'ol-kd'), merge: false }]);
  assert.equal(denied.error?.status, 'PERMISSION_DENIED');
  assert.equal((await db.collection('erp_order_lots').doc('ol-lot-2').get()).exists, false);

  const dup = await call(qa, [{ id: 'ol-lot-1', data: lot('ol-lot-1', 'ol-qa'), merge: true, ifMatch: '' }]);
  assert.equal(dup.error?.status, 'ABORTED');
  const stale = await call(qa, [{ id: 'ol-lot-1', data: { note: 'Sua', updatedAt: stamp, updatedByUid: 'ol-qa' }, merge: true, ifMatch: '2025-01-01T00:00:00.000Z' }]);
  assert.equal(stale.error?.status, 'ABORTED');
  const edit = await call(qa, [{ id: 'ol-lot-1', data: { note: 'Sua', updatedAt: '2026-12-15T02:00:00.000Z', updatedByUid: 'ol-qa' }, merge: true, ifMatch: stamp }]);
  assert.equal(edit.result?.saved, 1, JSON.stringify(edit));
  assert.equal((await db.collection('erp_order_lots').doc('ol-lot-1').get()).get('note'), 'Sua');

  // Hợp đồng prototype / thiết kế chưa chốt: máy chủ từ chối lập lô dù cổng nghiệm thu đã mở.
  await db.collection('erp_contracts').doc('ol-ct-2').set({ id: 'ol-ct-2', entity: 'MIG', code: 'HD-PROTO', contractModel: 'PROTO_HANG_MAU' });
  await db.collection('erp_order_acceptance').doc('ol-plan-2').set({
    id: 'ol-plan-2', planId: 'ol-plan-2', entity: 'MIG', contractId: 'ol-ct-2', massOpen: true,
  });
  const protoLot = await call(qa, [{ id: 'ol-lot-4', data: lot('ol-lot-4', 'ol-qa', { planId: 'ol-plan-2', contractId: 'ol-ct-2' }), merge: false }]);
  assert.equal(protoLot.error?.status, 'FAILED_PRECONDITION', JSON.stringify(protoLot));
  assert.equal((await db.collection('erp_order_lots').doc('ol-lot-4').get()).exists, false);
  await db.collection('erp_contracts').doc('ol-ct-2').set({ contractModel: 'THIET_KE_THEO_DAC_TA', designPhase: 'CHOT_THIET_KE' }, { merge: true });
  const notFrozen = await call(qa, [{ id: 'ol-lot-4', data: lot('ol-lot-4', 'ol-qa', { planId: 'ol-plan-2', contractId: 'ol-ct-2' }), merge: false }]);
  assert.equal(notFrozen.error?.status, 'FAILED_PRECONDITION', JSON.stringify(notFrozen));
  await db.collection('erp_contracts').doc('ol-ct-2').set({ designPhase: 'SAN_XUAT' }, { merge: true });
  // Đã chốt thiết kế nhưng BOM chưa chốt: vẫn chặn (orderLotsBomGate.ts).
  const noBom = await call(qa, [{ id: 'ol-lot-4', data: lot('ol-lot-4', 'ol-qa', { planId: 'ol-plan-2', contractId: 'ol-ct-2' }), merge: false }]);
  assert.equal(noBom.error?.status, 'FAILED_PRECONDITION', JSON.stringify(noBom));
  await db.collection('erp_order_flow').doc('bom-ol-ct-2').set({
    id: 'bom-ol-ct-2', kind: 'BOM', entity: 'MIG', contractId: 'ol-ct-2', status: 'LOCKED', version: 1,
  });
  const frozen = await call(qa, [{ id: 'ol-lot-4', data: lot('ol-lot-4', 'ol-qa', { planId: 'ol-plan-2', contractId: 'ol-ct-2' }), merge: false }]);
  assert.equal(frozen.result?.saved, 1, JSON.stringify(frozen));

  const garbage = await call(qa, [{ id: 'a/b', data: lot('a/b', 'ol-qa'), merge: false }]);
  assert.equal(garbage.error?.status, 'INVALID_ARGUMENT');

  await auth.updateUser('ol-qa', { disabled: true });
  const disabled = await call(qa, [{ id: 'ol-lot-3', data: lot('ol-lot-3', 'ol-qa'), merge: false }]);
  assert.equal(disabled.error?.status, 'PERMISSION_DENIED');

  console.log('orderLots.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
