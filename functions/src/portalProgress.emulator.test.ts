/**
 * getPortalOrderProgress trên Auth + Firestore có tên + Functions Emulator: khách xem tiến độ đơn theo viewerEmails.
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

const app = initializeApp({ projectId: PROJECT }, 'portal-progress');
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

type Body = { result?: { contractCode?: string; plans?: unknown[]; lots?: unknown[]; shipments?: Array<{ status: string }> }; error?: { status?: string } };

async function call(token: string | null, data: unknown): Promise<Body> {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/getPortalOrderProgress`;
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
  throw new Error('getPortalOrderProgress unavailable in Functions Emulator');
}

async function customer(uid: string, email: string, emailVerified = true) {
  await auth.createUser({ uid, email, emailVerified });
  return idToken(uid);
}

async function main() {
  await db.collection('erp_contracts').doc('pp-ct-1').set({
    id: 'pp-ct-1', code: 'HD-PP-1', entity: 'MIG', viewerEmails: ['pp.khach@qa.invalid'], value: 100,
  });
  await db.collection('erp_execution_plans').doc('pp-plan-1').set({
    id: 'pp-plan-1', code: 'KH-PP-1', title: 'Kế hoạch', planKind: 'SAN_XUAT', status: 'APPROVED', entity: 'MIG', contractId: 'pp-ct-1',
    milestones: [{ id: 'm1', title: 'Giao lô 1', owner: 'Nội bộ', startDate: '2026-12-01', dueDate: '2026-12-20' }],
  });
  await db.collection('erp_order_lots').doc('pp-lot-1').set({
    id: 'pp-lot-1', lotCode: 'L01', entity: 'MIG', contractId: 'pp-ct-1', quantityAccepted: 10, quantityRejected: 2, note: 'nội bộ',
    boardQuality: { by: 'BGĐ' }, linkedShipmentId: 'pp-sh-1',
  });
  await db.collection('erp_order_shipments').doc('pp-sh-1').set({
    id: 'pp-sh-1', lotId: 'pp-lot-1', entity: 'MIG', contractId: 'pp-ct-1', status: 'DELIVERED', shipmentKind: 'DOMESTIC',
    shipDate: '2026-12-10', deliveredDate: '2026-12-12', invoiceNumber: 'HD-VAT-1',
  });

  const owner = await customer('pp-khach', 'pp.khach@qa.invalid');
  const stranger = await customer('pp-la', 'pp.la@qa.invalid');
  const unverified = await customer('pp-chua', 'pp.chua@qa.invalid', false);
  await db.collection('erp_contracts').doc('pp-ct-1').set({ viewerEmails: ['pp.khach@qa.invalid', 'pp.chua@qa.invalid'] }, { merge: true });

  const noAuth = await call(null, { contractId: 'pp-ct-1' });
  assert.equal(noAuth.error?.status, 'UNAUTHENTICATED');

  const ok = await call(owner, { contractId: 'pp-ct-1' });
  assert.equal(ok.result?.contractCode, 'HD-PP-1', JSON.stringify(ok));
  assert.equal(ok.result?.plans?.length, 1);
  assert.equal(ok.result?.lots?.length, 1);
  assert.equal(ok.result?.shipments?.[0]?.status, 'DELIVERED');
  const text = JSON.stringify(ok.result);
  assert.equal(text.includes('nội bộ') || text.includes('Nội bộ') || text.includes('HD-VAT-1'), false);

  const denied = await call(stranger, { contractId: 'pp-ct-1' });
  assert.equal(denied.error?.status, 'PERMISSION_DENIED');

  const notVerified = await call(unverified, { contractId: 'pp-ct-1' });
  assert.equal(notVerified.error?.status, 'FAILED_PRECONDITION');

  const missing = await call(owner, { contractId: 'pp-ct-none' });
  assert.equal(missing.error?.status, 'PERMISSION_DENIED');

  const garbage = await call(owner, { contractId: 'a/b' });
  assert.equal(garbage.error?.status, 'INVALID_ARGUMENT');

  await auth.updateUser('pp-khach', { disabled: true });
  const disabled = await call(owner, { contractId: 'pp-ct-1' });
  assert.equal(disabled.error?.status, 'PERMISSION_DENIED');

  console.log('portalProgress.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
