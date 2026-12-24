/**
 * writeOrderFlow / readOrderFlow trên Auth + Firestore có tên + Functions Emulator: nối dây callable
 * (xác thực, giao dịch có truy vấn, ghi, đọc lọc pháp nhân). Ca quyền chi tiết ở orderFlow.test.ts.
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

const app = initializeApp({ projectId: PROJECT }, 'order-flow');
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
  await db.collection('erp_contracts').doc('of-ct-1').set({ id: 'of-ct-1', entity: 'MIG', code: 'HD-OF-1' });
  await db.collection('erp_execution_plans').doc('of-plan-1').set({
    id: 'of-plan-1', entity: 'MIG', contractId: 'of-ct-1', status: 'APPROVED', orderType: 'SAN_PHAM_MOI', milestones: [],
  });
  const cn = await person('of-cn', 'KHOI_RD_CONG_NGHE');
  const head = await person('of-head', 'KHOI_RD_CONG_NGHE', { role: 'DEPT_HEAD' });
  const sx = await person('of-sx', 'KHOI_SAN_XUAT_MES');
  const kd = await person('of-kd', 'PHONG_KINH_DOANH');
  const mvn = await person('of-mvn', 'PHONG_KINH_DOANH', { entity: 'MVN' });

  const noAuth = await call('writeOrderFlow', null, { action: 'bomSave', contractId: 'of-ct-1' });
  assert.equal(noAuth.error?.status, 'UNAUTHENTICATED');

  const lines = [{ id: 'l1', itemCode: 'PCB', description: 'Bo', unit: 'Cái', quantity: 10, unitCost: 1000 }];
  const denied = await call('writeOrderFlow', kd, { action: 'bomSave', contractId: 'of-ct-1', lines, orderQuantity: 10 });
  assert.equal(denied.error?.status, 'PERMISSION_DENIED', JSON.stringify(denied));
  const saved = await call('writeOrderFlow', cn, { action: 'bomSave', contractId: 'of-ct-1', lines, orderQuantity: 10 });
  assert.equal(saved.result?.id, 'bom-of-ct-1', JSON.stringify(saved));
  const notHead = await call('writeOrderFlow', cn, { action: 'bomLock', contractId: 'of-ct-1' });
  assert.equal(notHead.error?.status, 'PERMISSION_DENIED');
  const locked = await call('writeOrderFlow', head, { action: 'bomLock', contractId: 'of-ct-1', expectVersion: 1 });
  assert.equal((locked.result?.doc as Record<string, unknown>)?.status, 'LOCKED', JSON.stringify(locked));
  const stored = await db.collection('erp_order_flow').doc('bom-of-ct-1').get();
  assert.equal(stored.get('lockedByUid'), 'of-head');
  const editLocked = await call('writeOrderFlow', cn, { action: 'bomSave', contractId: 'of-ct-1', lines, orderQuantity: 10 });
  assert.equal(editLocked.error?.status, 'FAILED_PRECONDITION');

  // Phiếu bàn giao (hợp đồng chưa có lô: số lượng tay), truy vấn trong giao dịch.
  const sent = await call('writeOrderFlow', sx, {
    action: 'handoverCreate', type: 'SX_KD', contractId: 'of-ct-1', planId: 'of-plan-1', product: 'Bộ đo',
    documents: [{ name: 'HDSD', link: 'https://example.invalid/hdsd' }], quantityPassed: 9, quantityFailed: 1,
  });
  const handoverId = String(sent.result?.id || '');
  assert.ok(handoverId.startsWith('ho-'), JSON.stringify(sent));
  const received = await call('writeOrderFlow', kd, { action: 'handoverReceive', handoverId, decision: 'RECEIVE' });
  assert.equal((received.result?.doc as Record<string, unknown>)?.status, 'RECEIVED', JSON.stringify(received));

  // Đọc: cùng pháp nhân thấy BOM và phiếu; pháp nhân khác bị từ chối; tra theo số hợp đồng chỉ trả BOM.
  const read = await call('readOrderFlow', kd, { contractId: 'of-ct-1' });
  const docs = (read.result?.docs || []) as Array<Record<string, unknown>>;
  assert.ok(docs.some((d) => d.kind === 'BOM') && docs.some((d) => d.kind === 'HANDOVER'), JSON.stringify(read));
  const other = await call('readOrderFlow', mvn, { contractId: 'of-ct-1' });
  assert.equal(other.error?.status, 'PERMISSION_DENIED');
  const byCode = await call('readOrderFlow', kd, { contractCode: 'HD-OF-1' });
  assert.deepEqual(((byCode.result?.docs || []) as Array<Record<string, unknown>>).map((d) => d.kind), ['BOM']);

  await auth.updateUser('of-cn', { disabled: true });
  const disabled = await call('writeOrderFlow', cn, { action: 'bomReopen', contractId: 'of-ct-1', reason: 'Đổi linh kiện' });
  assert.equal(disabled.error?.status, 'PERMISSION_DENIED');

  console.log('orderFlow.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
