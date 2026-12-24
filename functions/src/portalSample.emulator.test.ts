/**
 * confirmPortalSample trên Auth + Firestore có tên + Functions Emulator: khách tự xác nhận hàng mẫu theo viewerEmails.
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

const app = initializeApp({ projectId: PROJECT }, 'portal-sample');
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

type Body = { result?: { ok?: boolean; sampleStatus?: string }; error?: { status?: string; message?: string } };

async function call(token: string | null, data: unknown): Promise<Body> {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/confirmPortalSample`;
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
  throw new Error('confirmPortalSample unavailable in Functions Emulator');
}

async function account(uid: string, email: string, emailVerified = true) {
  await auth.createUser({ uid, email, emailVerified });
  return idToken(uid);
}

const NOW = '2026-12-17T03:00:00.000Z';
const ready = (id: string, contractId: string, extra: Record<string, unknown> = {}) => ({
  id, planId: id, entity: 'MIG', contractId, contractCode: 'HD-PS', orderType: 'SAN_PHAM_MOI', sampleRequired: true,
  sampleStatus: 'QA_PASS', massOpen: false, sampleMadeNote: 'Đã làm', qaResult: 'PASS', qaNote: 'Đạt', customerDecision: '',
  customerNote: '', attachments: [], boardQuality: { by: 'Ban TGĐ', byUid: 'board-1', at: NOW, note: '' },
  // Lượt mẫu trước do nhân sự ghi thay: bản mới phải thay hẳn, không giữ lý do cũ.
  customerConfirm: { mode: 'ON_BEHALF', by: 'TP', byUid: 'head-1', at: NOW, decision: 'REJECTED', note: 'cũ', reason: 'lý do cũ' },
  updatedAt: NOW, updatedByUid: 'qa-1', ...extra,
});

async function main() {
  await db.collection('erp_contracts').doc('ps-ct-1').set({ id: 'ps-ct-1', code: 'HD-PS-1', entity: 'MIG', viewerEmails: ['ps.khach@qa.invalid', 'ps.nv@qa.invalid'] });
  await db.collection('erp_contracts').doc('ps-ct-2').set({ id: 'ps-ct-2', code: 'HD-PS-2', entity: 'MIG', viewerEmails: ['ps.khac@qa.invalid'] });
  await db.collection('erp_order_acceptance').doc('ps-plan-1').set(ready('ps-plan-1', 'ps-ct-1'));
  await db.collection('erp_order_acceptance').doc('ps-plan-2').set(ready('ps-plan-2', 'ps-ct-2'));
  await db.collection('erp_order_acceptance').doc('ps-plan-3').set(ready('ps-plan-3', 'ps-ct-1', { boardQuality: null }));

  const owner = await account('ps-khach', 'ps.khach@qa.invalid');
  const stranger = await account('ps-la', 'ps.la@qa.invalid');
  const staff = await account('ps-nv', 'ps.nv@qa.invalid');
  await db.collection('erp_users').doc('ps-nv').set({ id: 'ps-nv', email: 'ps.nv@qa.invalid', status: 'ACTIVE', departmentCode: 'PHONG_KINH_DOANH' });

  const ask = (sampleId: string, contractId = 'ps-ct-1', decision = 'APPROVED', note = '') => ({ contractId, sampleId, decision, note });

  assert.equal((await call(null, ask('ps-plan-1'))).error?.status, 'UNAUTHENTICATED');
  assert.equal((await call(stranger, ask('ps-plan-1'))).error?.status, 'PERMISSION_DENIED', 'người lạ');
  assert.equal((await call(staff, ask('ps-plan-1'))).error?.status, 'PERMISSION_DENIED', 'nhân sự không xác nhận thay ở cổng');
  assert.equal((await call(owner, ask('ps-plan-2', 'ps-ct-1'))).error?.status, 'NOT_FOUND', 'mẫu của hợp đồng khác');
  assert.equal((await call(owner, ask('ps-plan-2', 'ps-ct-2'))).error?.status, 'PERMISSION_DENIED', 'hợp đồng của khách khác');
  assert.equal((await call(owner, ask('ps-plan-3'))).error?.status, 'FAILED_PRECONDITION', 'Ban TGĐ chưa duyệt chất lượng');
  assert.equal((await call(owner, ask('ps-plan-1', 'ps-ct-1', 'REJECTED', ''))).error?.status, 'INVALID_ARGUMENT', 'không đồng ý thiếu lý do');

  const rejected = await call(owner, ask('ps-plan-1', 'ps-ct-1', 'REJECTED', 'Màu vỏ chưa đúng'));
  assert.equal(rejected.result?.sampleStatus, 'FAILED', JSON.stringify(rejected));
  const stored = (await db.collection('erp_order_acceptance').doc('ps-plan-1').get()).data()!;
  assert.equal(stored.customerDecision, 'REJECTED');
  assert.equal(stored.customerNote, 'Màu vỏ chưa đúng');
  assert.equal(stored.massOpen, false);
  assert.equal(stored.customerConfirm.mode, 'CUSTOMER');
  assert.equal(stored.customerConfirm.email, 'ps.khach@qa.invalid');
  assert.equal(stored.customerConfirm.byUid, 'ps-khach');
  assert.equal('reason' in stored.customerConfirm, false, 'không giữ lý do ghi thay của lượt trước');
  assert.equal(stored.qaNote, 'Đạt', 'không đụng trường khác');

  const again = await call(owner, ask('ps-plan-1'));
  assert.equal(again.error?.status, 'FAILED_PRECONDITION', 'chỉ một lần');

  // Làm lại mẫu (luồng sẵn có) rồi khách đồng ý ở lượt mới.
  await db.collection('erp_order_acceptance').doc('ps-plan-1').set({ ...stored, sampleStatus: 'QA_PASS', customerDecision: '', customerNote: '' });
  const approved = await call(owner, ask('ps-plan-1'));
  assert.equal(approved.result?.sampleStatus, 'PASSED', JSON.stringify(approved));
  const after = (await db.collection('erp_order_acceptance').doc('ps-plan-1').get()).data()!;
  assert.equal(after.massOpen, true);
  assert.equal(after.customerDecision, 'APPROVED');
  assert.ok(String(after.customerNote).length > 0);

  console.log('portalSample.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
