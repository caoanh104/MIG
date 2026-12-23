/**
 * decideContractPaper (duyệt, từ chối đề nghị thanh toán và nghiệm thu) trên Auth + Firestore có tên + Functions Emulator.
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

const app = initializeApp({ projectId: PROJECT }, 'contract-paper');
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
      id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', roleCode: 'STAFF', entity: 'ALL', ...extra,
    });
  }
  await auth.createUser({ uid, email, emailVerified: true });
  if (claims) await auth.setCustomUserClaims(uid, claims);
  return idToken(uid);
}

const KT = 'PHONG_TAI_CHINH_KE_TOAN';
const YES = 'Đã phê duyệt';
const contractDoc = (id: string) => db.collection('erp_contracts').doc(id);
const slipDoc = (id: string) => db.collection('erp_approvals').doc(id);

async function main() {
  const papers = { paymentRequests: [{ id: 'r1', status: 'PENDING', requestedAmount: 100 }, { id: 'r2', status: 'PENDING' }], acceptances: [{ id: 'a1', status: 'PENDING', approvalStatus: 'PENDING' }] };
  await contractDoc('cp-mvn').set({ id: 'cp-mvn', code: 'HD-CP', entity: 'MVN', approvalStatus: 'APPROVED', status: 'ACTIVE', value: 1000, paidAmount: 50, notes: 'giữ nguyên', ...papers });
  await contractDoc('cp-cu').set({ code: 'HD-CU', totalValue: 500, paymentRequests: [{ id: 'r1' }] });
  const slip = (id: string, sourceType: string, sourceId: string, extra: Record<string, unknown> = {}) =>
    slipDoc(id).set({ id, title: id, entity: 'MVN', sourceType, sourceId, moduleCode: 'KD06', requesterUid: 'cp-kd', status: 'Chờ phê duyệt', ...extra });
  await slip('cp-1', 'payment_request', 'cp-mvn/r1');
  await slip('cp-2', 'payment_request', 'cp-mvn/r2');
  await slip('cp-3', 'acceptance', 'cp-mvn/a1');
  await slip('cp-4', 'payment_request', 'cp-cu/r1', { entity: 'MIG' });
  await slip('cp-hd', 'erp_contracts', 'cp-mvn');
  await slip('cp-minh', 'payment_request', 'cp-mvn/r1', { requesterUid: 'cp-ktt' });

  // Liên kết ký đã gửi khách: của người đúng pháp nhân lập (cp-mvn), và của người không có quyền với hợp đồng (cp-cu)
  await person('cpl-kd', { departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN' });
  const link = (id: string) => db.collection('erp_signing_tokens').doc(`st_0123456789_${id}`);
  for (const id of ['cp-mvn', 'cp-cu']) {
    await link(id).set({ docId: id, docType: 'contract', status: 'ACTIVE', payload: { id, paymentRequests: [] } });
    await db.collection('erp_signing_secrets').doc(id).set({ docId: id, docType: 'contract', status: 'ACTIVE', token: link(id).id, createdByUid: 'cpl-kd' });
  }
  const onLink = async (id: string) => (await link(id).get()).get('payload').paymentRequests.map((r: { status: string }) => r.status).join();

  const ktt = await person('cp-ktt', { departmentCode: KT, role: 'DEPT_HEAD', financeDuty: 'KE_TOAN_TRUONG' });
  const ktt2 = await person('cp-ktt2', { departmentCode: KT, role: 'DEPT_HEAD', financeDuty: 'KE_TOAN_TRUONG' });
  const denied: Array<[string, string | null]> = [
    ['kế toán viên', await person('cp-ktv', { departmentCode: KT, financeDuty: 'KE_TOAN_VIEN' })],
    ['kế toán viên có phòng trong mã đăng nhập', await person('cp-ktv2', { departmentCode: KT, financeDuty: 'KE_TOAN_VIEN' }, { departmentCode: KT, role: 'DEPT_HEAD' })],
    ['kế toán trưởng MIG với hợp đồng MVN', await person('cp-mig', { departmentCode: KT, financeDuty: 'KE_TOAN_TRUONG', entity: 'MIG' })],
    ['đã khóa', await person('cp-khoa', { departmentCode: KT, financeDuty: 'KE_TOAN_TRUONG', status: 'LOCKED' })],
    ['quản trị của ứng dụng khác', await person('cp-la', {}, { admin: true, role: 'SUPREME_ADMIN' })],
  ];
  const decide = (token: string | null, approvalId: string, decision = YES, reason = '') => call('decideContractPaper', token, { approvalId, decision, reason, contractId: 'cp-cu', status: 'PAID' });
  assert.equal((await decide(null, 'cp-1')).error?.status, 'UNAUTHENTICATED');
  for (const [name, token] of denied) assert.equal((await decide(token, 'cp-1')).error?.status, 'PERMISSION_DENIED', name);
  assert.equal((await decide(ktt, 'a/b')).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await decide(ktt, 'cp-khong-co')).error?.status, 'NOT_FOUND');
  assert.equal((await decide(ktt, 'cp-hd')).error?.status, 'FAILED_PRECONDITION', 'không duyệt hợp đồng qua đường này');
  assert.equal((await decide(ktt, 'cp-minh')).error?.status, 'PERMISSION_DENIED', 'không tự duyệt');
  assert.equal((await decide(ktt, 'cp-1', 'Từ chối')).error?.status, 'INVALID_ARGUMENT', 'thiếu lý do');
  const before = (await contractDoc('cp-mvn').get()).data()!;
  assert.deepEqual(before.paymentRequests, papers.paymentRequests, 'bị từ chối thì không ghi gì');
  assert.equal((await slipDoc('cp-1').get()).get('status'), 'Chờ phê duyệt');

  // Hai người duyệt hai giấy khác nhau của cùng hợp đồng cùng lúc: không đè nhau
  const [one, two, three] = await Promise.all([decide(ktt, 'cp-1'), decide(ktt2, 'cp-2', 'Từ chối', 'Sai đợt'), decide(ktt, 'cp-3')]);
  assert.ok(one.result?.ok && two.result?.ok && three.result?.ok, JSON.stringify([one, two, three]));
  const saved = (await contractDoc('cp-mvn').get()).data()!;
  assert.deepEqual(saved.paymentRequests, [{ id: 'r1', status: 'APPROVED', requestedAmount: 100 }, { id: 'r2', status: 'REJECTED' }]);
  assert.deepEqual(saved.acceptances, [{ id: 'a1', status: 'PENDING', approvalStatus: 'APPROVED' }]);
  assert.equal(await onLink('cp-mvn'), 'APPROVED,REJECTED', 'liên kết đã gửi khách theo kịp');
  const { paymentRequests: _p, acceptances: _a, updatedAt: _u, ...rest } = saved;
  const { paymentRequests: _p0, acceptances: _a0, ...rest0 } = before;
  assert.deepEqual(rest, rest0, 'các trường khác giữ nguyên');
  assert.equal((await slipDoc('cp-1').get()).get('approvedByUid'), 'cp-ktt');
  assert.equal((await slipDoc('cp-2').get()).get('rejectReason'), 'Sai đợt');
  assert.equal((await decide(ktt2, 'cp-1')).result?.already, true);
  assert.equal((await decide(ktt2, 'cp-1', 'Từ chối', 'x')).error?.status, 'FAILED_PRECONDITION');

  // Tờ trình đã đóng trước đây mà hợp đồng còn chờ: gọi lại thì hoàn tất
  await contractDoc('cp-mvn').update({ paymentRequests: papers.paymentRequests });
  assert.equal((await decide(ktt2, 'cp-1')).result?.already, true);
  assert.equal((await contractDoc('cp-mvn').get()).get('paymentRequests')[0].status, 'APPROVED');
  assert.equal((await slipDoc('cp-1').get()).get('approvedByUid'), 'cp-ktt', 'giữ người duyệt cũ');

  // Hợp đồng cũ thiếu pháp nhân, trạng thái
  assert.equal((await decide(ktt, 'cp-4')).result?.ok, true);
  assert.equal((await contractDoc('cp-cu').get()).get('paymentRequests')[0].status, 'APPROVED');
  assert.equal(await onLink('cp-cu'), '', 'duyệt vẫn xong, liên kết không rõ nguồn không nhận dữ liệu');

  console.log('contractPaper.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
