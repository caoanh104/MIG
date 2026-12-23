/**
 * refreshSigningSnapshot (làm mới liên kết ký gửi khách) trên Auth + Firestore có tên + Functions Emulator.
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

const app = initializeApp({ projectId: PROJECT }, 'signing-snapshot');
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

type Reply = { result?: Record<string, unknown>; error?: { status?: string; message?: string } };

async function call(name: string, token: string | null, data: unknown): Promise<Reply> {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/${name}`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ data }),
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) as Reply : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return body;
  }
  throw new Error(`${name} unavailable in Functions Emulator`);
}

async function person(uid: string, extra: Record<string, unknown>, claims?: Record<string, unknown>) {
  const email = `${uid}@qa.invalid`;
  if (Object.keys(extra).length) {
    await db.collection('erp_users').doc(uid).set({
      id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', roleCode: 'STAFF', entity: 'MVN', ...extra,
    });
  }
  await auth.createUser({ uid, email, emailVerified: true });
  if (claims) await auth.setCustomUserClaims(uid, claims);
  return idToken(uid);
}


const contractRef = db.collection('erp_contracts').doc('ss-hd');
const tokenRef = (id: string) => db.collection('erp_signing_tokens').doc(id);
const secretRef = db.collection('erp_signing_secrets').doc('ss-hd');
const T = (name: string) => `st_ss_${name}_0123456789`;
const requestsOn = async (name: string) =>
  (((await tokenRef(T(name)).get()).get('payload').paymentRequests || []) as Array<{ id: string }>).map((p) => p.id).join(',');

/** Người này có sửa được hợp đồng theo firestore.rules không (ghi qua REST, chịu rules). */
async function rulesAllowEdit(token: string): Promise<boolean> {
  const res = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${PROJECT}/databases/${DB}/documents/erp_contracts/ss-hd?updateMask.fieldPaths=notes`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ fields: { notes: { stringValue: 'n' } } }) }
  );
  return res.ok;
}

async function main() {
  const item = { id: 'i1', description: 'Bộ điều khiển', quantity: 1, unitPrice: 700, amount: 700 };
  const base = {
    id: 'ss-hd', code: 'HD-SS', entity: 'MVN', customerName: 'Khách', partnerName: 'Khách', status: 'active', approvalStatus: 'APPROVED',
    value: 700, totalValue: 700, subtotal: 700, taxAmount: 0, paidAmount: 0, remainingAmount: 700, items: [item], annexes: [], acceptances: [], paymentRequests: [],
  };
  await contractRef.set({ ...base, paymentRequests: [{ id: 'p1', code: 'DNTT-1', requestedAmount: 100, status: 'PENDING' }], callOffs: [{ id: 'o1', floorPriceVnd: 500 }] });
  const token = (name: string, extra: Record<string, unknown> = {}) =>
    tokenRef(T(name)).set({ id: T(name), token: T(name), docId: 'ss-hd', docType: 'contract', status: 'ACTIVE', payload: base, updatedAt: 'cu', ...extra });
  const sign = { signed: true, signerName: 'Khách' };
  await token('cu');
  await token('moi');
  await token('khach-ky', { payload: { ...base, value: 600, partyASignature: sign } });
  await token('da-ky', { status: 'SIGNED' });
  await token('thu-hoi', { status: 'REVOKED' });
  await token('het-han', { status: 'EXPIRED' });
  await token('bao-gia', { docType: 'quote' });
  await token('hd-khac', { docId: 'ss-khac' });
  await token('tu-tao', { payload: { id: 'ss-hd' } });
  const untouched = ['da-ky', 'thu-hoi', 'het-han', 'bao-gia', 'hd-khac', 'tu-tao'];
  const before = await Promise.all(untouched.map(async (n) => (await tokenRef(T(n)).get()).data()));

  const kd = await person('ss-kd', { departmentCode: 'PHONG_KINH_DOANH' });
  const outsider = await person('ss-mig', { departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' });
  const people: Array<[string, string, boolean]> = [
    ['Kinh doanh cùng pháp nhân', kd, true],
    ['phòng khác cùng pháp nhân', await person('ss-hc', { departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), true],
    ['Ban TGĐ mọi công ty', await person('ss-tgd', { departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' }), true],
    ['khác pháp nhân', outsider, false],
    ['mọi công ty nhưng không thuộc Ban TGĐ', await person('ss-all', { departmentCode: 'PHONG_KINH_DOANH', entity: 'ALL' }), false],
    ['khách hàng', await person('ss-khach', { accountKind: 'CUSTOMER' }), false],
    ['đã khóa', await person('ss-khoa', { status: 'LOCKED' }), false],
    ['quản trị của ứng dụng khác', await person('ss-la', {}, { admin: true, role: 'SUPREME_ADMIN' }), false],
  ];
  const refresh = (who: string | null, extra: Record<string, unknown> = {}) => call('refreshSigningSnapshot', who, { contractId: 'ss-hd', ...extra });
  assert.equal((await refresh(null)).error?.status, 'UNAUTHENTICATED');
  for (const [name, who, allowed] of people) {
    assert.equal(await rulesAllowEdit(who), allowed, `rules: ${name}`);
    if (allowed) continue;
    assert.equal((await refresh(who)).error?.status, 'PERMISSION_DENIED', name);
  }
  assert.equal(await requestsOn('cu'), '', 'người bị từ chối không làm đổi liên kết');
  assert.equal((await refresh(kd, { contractId: 'a/b' })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await refresh(kd, { contractId: 'khong-co' })).error?.status, 'NOT_FOUND');

  // Nội dung trình duyệt gửi kèm bị bỏ qua; không trả mã liên kết
  const total = (await db.collection('erp_signing_tokens').get()).size;
  const done = await refresh(kd, { payload: { value: 1 }, tokenId: T('thu-hoi') });
  assert.deepEqual(done.result, { updated: 3, skipped: 1 }, JSON.stringify(done));
  for (const name of ['cu', 'moi', 'khach-ky']) assert.equal(await requestsOn(name), 'p1', name);
  const fresh = (await tokenRef(T('cu')).get()).data() as Record<string, any>;
  assert.equal(fresh.payload.value, 700);
  assert.equal('callOffs' in fresh.payload, false, 'giá sàn không vào liên kết');
  assert.equal(fresh.status, 'ACTIVE');
  const signed = (await tokenRef(T('khach-ky')).get()).get('payload');
  assert.deepEqual([signed.value, signed.partyASignature], [600, sign], 'phần khách đã ký giữ nguyên');
  assert.deepEqual(await Promise.all(untouched.map(async (n) => (await tokenRef(T(n)).get()).data())), before);
  assert.equal((await db.collection('erp_signing_tokens').get()).size, total, 'không tạo liên kết mới');

  // Mã ký hiện hành: tin theo người lập
  await secretRef.set({ id: 'ss-hd', docId: 'ss-hd', docType: 'contract', token: T('tu-tao'), status: 'ACTIVE', createdByUid: 'ss-mig' });
  assert.equal((await refresh(kd)).result?.skipped, 1, 'người khác pháp nhân tự lập');
  await secretRef.update({ createdByUid: 'ss-kd' });
  assert.deepEqual((await refresh(kd)).result, { updated: 4, skipped: 0 });

  for (const [name, who, allowed] of people) if (allowed) assert.equal((await refresh(who)).result?.skipped, 0, name);

  console.log('signingSnapshot.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
