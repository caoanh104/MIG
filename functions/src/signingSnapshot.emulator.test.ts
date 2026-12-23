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
  const sign = { signed: true, signerName: 'Khách', signedAt: 'x', signatureDataUrl: 'anh' };
  const secretFor = (name: string, uid: string, extra: Record<string, unknown> = {}) =>
    secretRef.set({ id: 'ss-hd', docId: 'ss-hd', docType: 'contract', token: T(name), status: 'ACTIVE', createdByUid: uid, ...extra });
  await token('hien-hanh');
  await token('thay-roi');
  await token('da-ky', { status: 'SIGNED' });
  await token('thu-hoi', { status: 'REVOKED' });
  await token('het-han', { status: 'EXPIRED' });
  await token('bao-gia', { docType: 'quote' });
  await token('hd-khac', { docId: 'ss-khac' });
  await token('tu-tao');
  const untouched = ['thay-roi', 'da-ky', 'thu-hoi', 'het-han', 'bao-gia', 'hd-khac', 'tu-tao'];
  const others = () => Promise.all(untouched.map(async (n) => (await tokenRef(T(n)).get()).data()));
  const before = await others();
  await secretFor('hien-hanh', 'ss-kd');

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
  assert.equal(await requestsOn('hien-hanh'), '', 'người bị từ chối không làm đổi liên kết');
  assert.equal((await refresh(kd, { contractId: 'a/b' })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await refresh(kd, { contractId: 'khong-co' })).error?.status, 'NOT_FOUND');

  // Nội dung trình duyệt gửi kèm bị bỏ qua; không trả mã liên kết
  const total = (await db.collection('erp_signing_tokens').get()).size;
  const done = await refresh(kd, { payload: { value: 1 }, tokenId: T('thu-hoi') });
  assert.deepEqual(done.result, { updated: 1, skipped: 0 }, JSON.stringify(done));
  assert.equal(await requestsOn('hien-hanh'), 'p1');
  const fresh = (await tokenRef(T('hien-hanh')).get()).data() as Record<string, any>;
  assert.deepEqual([fresh.payload.value, fresh.status, 'callOffs' in fresh.payload], [700, 'ACTIVE', false]);
  for (const [name, who, allowed] of people) if (allowed) assert.equal((await refresh(who)).result?.updated, 1, name);

  // Mã ký trỏ tới liên kết không còn hiệu lực, không phải của hợp đồng này, hoặc do người không có quyền lập
  for (const name of ['da-ky', 'thu-hoi', 'het-han', 'bao-gia', 'hd-khac']) {
    await secretFor(name, 'ss-kd');
    assert.deepEqual((await refresh(kd)).result, { updated: 0, skipped: 1 }, name);
  }
  for (const uid of ['ss-mig', 'ss-khoa', 'ss-khach', 'khong-ro']) {
    await secretFor('tu-tao', uid);
    assert.deepEqual((await refresh(kd)).result, { updated: 0, skipped: 1 }, `người lập ${uid}`);
  }
  await secretFor('hien-hanh', 'ss-kd', { status: 'REVOKED' });
  assert.deepEqual((await refresh(kd)).result, { updated: 0, skipped: 0 });
  assert.deepEqual(await others(), before);
  assert.equal((await db.collection('erp_signing_tokens').get()).size, total, 'không tạo liên kết mới');

  // Khách đã ký hợp đồng và biên bản qua liên kết: nội dung lúc ký giữ nguyên, đề nghị mới vẫn vào
  await secretFor('hien-hanh', 'ss-kd');
  await tokenRef(T('hien-hanh')).update({ 'payload.acceptances': [{ id: 'ss-a1', acceptedValue: 50, status: 'PENDING' }] });
  await db.collection('erp_party_a_proofs').doc('ss-hd').set({ docId: 'ss-hd', token: T('hien-hanh'), partyASignature: sign });
  await db.collection('erp_acceptances').doc('ss-a1').set({ id: 'ss-a1', contractId: 'ss-hd', partyASignature: sign });
  await contractRef.update({ value: 999, partyASignature: sign, acceptances: [{ id: 'ss-a1', acceptedValue: 60, status: 'PENDING' }],
    paymentRequests: [{ id: 'p1', requestedAmount: 100 }, { id: 'p2', requestedAmount: 5 }] });
  assert.equal((await refresh(kd)).result?.updated, 1);
  const kept = (await tokenRef(T('hien-hanh')).get()).get('payload');
  assert.deepEqual([kept.value, kept.partyASignature, kept.acceptances[0].acceptedValue, kept.acceptances[0].partyASignature], [700, sign, 50, sign]);
  assert.equal(await requestsOn('hien-hanh'), 'p1,p2');

  // Khách ký A, B, thanh lý, hợp đồng liền nhau, không ai làm mới ở giữa. Ghi như trang ký: bằng chứng rồi hợp đồng, chịu rules.
  const signedRef = db.collection('erp_contracts').doc('ss-ky');
  await signedRef.set({ ...base, id: 'ss-ky', paymentRequests: [{ id: 'p1', requestedAmount: 100 }, { id: 'p2', requestedAmount: 5 }], liquidation: { id: 'l1' } });
  await token('dang-ky', { docId: 'ss-ky' });
  await db.collection('erp_signing_secrets').doc('ss-ky').set({ docId: 'ss-ky', docType: 'contract', token: T('dang-ky'), status: 'ACTIVE', createdByUid: 'ss-kd' });
  const value = (v: unknown): unknown => (typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
    : { mapValue: { fields: Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, value(x)])) } });
  const guest = async (path: string, fields: Record<string, unknown>) => (await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${PROJECT}/databases/${DB}/documents/${path}?${Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, value(v)])) }) }
  )).status;
  const signAs = async (name: string, signedFor?: { type: string; id: string }, key = T('dang-ky')) => {
    const partyASignature = { signed: true, signerName: name, signedAt: name, signatureDataUrl: `anh-${name}`, ...(signedFor ? { signedFor } : {}) };
    const first = await guest('erp_party_a_proofs/ss-ky', { token: key, docId: 'ss-ky', partyASignature, status: 'active', updatedAt: name });
    return first === 200 ? guest('erp_contracts/ss-ky', { partyASignature, updatedAt: name }) : first;
  };
  const settled = async (count: number) => {
    let seen = '';
    for (let i = 0; i < 60; i++) {
      const c = (await signedRef.get()).data() as Record<string, any>;
      const p = (await tokenRef(T('dang-ky')).get()).get('payload') as Record<string, any>;
      const onLink = [...p.paymentRequests, p.liquidation, p].filter((d) => d?.partyASignature?.signed).length;
      if (Object.keys(c.customerSignatures || {}).length === count && onLink === count) return { c, p };
      seen = JSON.stringify([c.customerSignatures, p.paymentRequests, p.liquidation, p.partyASignature]);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`Chưa đủ ${count} chữ ký: ${seen}`);
  };
  assert.equal(await signAs('A', { type: 'paymentRequest', id: 'p1' }), 200);
  assert.equal(await signAs('B', { type: 'paymentRequest', id: 'p2' }), 200);
  assert.equal(await signAs('TL', { type: 'liquidation', id: 'l1' }), 200);
  const three = await settled(3);
  assert.equal(three.p.partyASignature, undefined, 'hợp đồng chưa ký thì liên kết không hiện đã ký');
  assert.equal(await signAs('HD'), 200);
  assert.equal(await signAs('A', { type: 'paymentRequest', id: 'p1' }), 200, 'ký lại A ngay sau khi ký hợp đồng');
  const four = await settled(4);
  assert.deepEqual(
    Object.fromEntries(Object.entries(four.c.customerSignatures).map(([k, v]) => [k, (v as { signerName: string }).signerName])),
    { p1: 'A', p2: 'B', l1: 'TL', _contract: 'HD' });
  assert.deepEqual([...four.p.paymentRequests, four.p.liquidation, four.p].map((d) => d.partyASignature.signerName), ['A', 'B', 'TL', 'HD']);
  assert.equal(four.p.paymentRequests[0].requestedAmount, 100);
  assert.equal(await signAs('GIẢ', undefined, T('thay-roi')), 403, 'liên kết đã thay không ghi được');
  assert.equal(await guest('erp_contracts/ss-ky', { customerSignatures: { _contract: sign } }), 403, 'khách không tự ghi được ô máy chủ cất');
  await db.collection('erp_party_a_proofs').doc('ss-ky').set({ token: T('thay-roi'), docId: 'ss-ky', partyASignature: sign });
  await new Promise((resolve) => setTimeout(resolve, 3000));
  assert.equal((await signedRef.get()).get('customerSignatures')._contract.signerName, 'HD', 'bằng chứng sai mã không được nhận');

  console.log('signingSnapshot.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
