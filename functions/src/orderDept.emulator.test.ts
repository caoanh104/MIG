/**
 * writeOrderDept / readOrderDept trên Auth + Firestore có tên + Functions Emulator: nối dây callable
 * (xác thực, giao dịch, ghi, đọc lọc người xem). Ca quyền chi tiết ở orderDept.test.ts.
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

const app = initializeApp({ projectId: PROJECT }, 'order-dept');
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
  await db.collection('erp_contracts').doc('od-ct-1').set({ id: 'od-ct-1', entity: 'MIG', code: 'HD-OD-1', status: 'completed' });
  const kd = await person('od-kd', 'PHONG_KINH_DOANH');
  const vp = await person('od-vp', 'PHONG_HANH_CHINH_NHAN_SU');
  const tc = await person('od-tc', 'PHONG_TAI_CHINH_KE_TOAN');
  const board = await person('od-board', 'BAN_TONG_GIAM_DOC');
  const board2 = await person('od-board2', 'BAN_TONG_GIAM_DOC');
  const qa = await person('od-qa', 'PHONG_QA_QC');

  const noAuth = await call('writeOrderDept', null, { action: 'legalRequest', contractId: 'od-ct-1' });
  assert.equal(noAuth.error?.status, 'UNAUTHENTICATED');

  // Pháp chế: KD đề nghị, Văn phòng ghi ý kiến.
  const req = await call('writeOrderDept', kd, { action: 'legalRequest', contractId: 'od-ct-1', note: 'Rà điều khoản' });
  assert.equal(req.result?.id, 'lgr-od-ct-1', JSON.stringify(req));
  const selfReview = await call('writeOrderDept', kd, { action: 'legalReview', contractId: 'od-ct-1', result: 'OK' });
  assert.equal(selfReview.error?.status, 'PERMISSION_DENIED');
  const reviewed = await call('writeOrderDept', vp, { action: 'legalReview', contractId: 'od-ct-1', result: 'OK' });
  assert.equal((reviewed.result?.doc as Record<string, unknown>)?.status, 'OK', JSON.stringify(reviewed));

  // Lưu trữ.
  const handed = await call('writeOrderDept', kd, {
    action: 'archiveHandover', contractId: 'od-ct-1', items: [{ key: 'HOP_DONG', label: 'Hợp đồng', form: 'GOC', copies: 1 }],
  });
  assert.equal(handed.result?.id, 'arc-od-ct-1', JSON.stringify(handed));
  const archived = await call('writeOrderDept', vp, { action: 'archiveReceive', contractId: 'od-ct-1', decision: 'ACCEPT', location: 'Tủ 1', retentionYears: 10 });
  assert.equal((archived.result?.doc as Record<string, unknown>)?.status, 'ARCHIVED', JSON.stringify(archived));

  // Đầu tư: Ban TGĐ lập và trình, TC-KT cho ý kiến, Ban TGĐ khác duyệt.
  const created = await call('writeOrderDept', board, {
    action: 'investSave', contractId: 'od-ct-1', category: 'MAY_MOC', title: 'Máy SMT', need: 'Quá tải công suất', amount: 100, monthlyBenefit: 10,
  });
  const id = String(created.result?.id || '');
  assert.ok(id.startsWith('inv-'), JSON.stringify(created));
  await call('writeOrderDept', board, { action: 'investSubmit', id });
  await call('writeOrderDept', tc, { action: 'investFinance', id, verdict: 'OK', note: 'Đủ vốn tự có' });
  const self = await call('writeOrderDept', board, { action: 'investDecide', id, decision: 'APPROVE' });
  assert.equal(self.error?.status, 'PERMISSION_DENIED');
  const approved = await call('writeOrderDept', board2, { action: 'investDecide', id, decision: 'APPROVE' });
  assert.equal((approved.result?.doc as Record<string, unknown>)?.status, 'APPROVED', JSON.stringify(approved));
  const stored = await db.collection('erp_order_flow').doc(id).get();
  assert.equal(stored.get('paybackMonths'), 10);

  // Đọc: QA không thấy đề xuất đầu tư; readOrderFlow không trả hồ sơ phòng ban.
  const qaRead = await call('readOrderDept', qa, { contractId: 'od-ct-1' });
  const qaKinds = ((qaRead.result?.docs || []) as Array<Record<string, unknown>>).map((d) => d.kind).sort();
  assert.deepEqual(qaKinds, ['ARCHIVE', 'LEGAL_REVIEW'], JSON.stringify(qaRead));
  const desk = await call('readOrderDept', tc, { scope: 'INVEST' });
  assert.equal(((desk.result?.docs || []) as unknown[]).length, 1, JSON.stringify(desk));
  const flow = await call('readOrderFlow', kd, { contractId: 'od-ct-1' });
  assert.equal(((flow.result?.docs || []) as unknown[]).length, 0, JSON.stringify(flow));

  console.log('orderDept.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
