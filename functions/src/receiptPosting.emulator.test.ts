/**
 * postContractReceipt (xác nhận tiền về, cộng vào hợp đồng) trên Auth + Firestore có tên + Functions Emulator.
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

const app = initializeApp({ projectId: PROJECT }, 'receipt-posting');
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
const seen = (code: string, extra: Record<string, unknown> = {}) => ({ amount: 100, contractId: 'rp-mvn', contractCode: 'HD-RP-MVN', ...extra, code });
const contractDoc = (id: string) => db.collection('erp_contracts').doc(id);
const paymentDoc = (id: string) => db.collection('erp_payments').doc(id);

async function main() {
  await contractDoc('rp-mvn').set({ id: 'rp-mvn', code: 'HD-RP-MVN', entity: 'MVN', approvalStatus: 'APPROVED', status: 'ACTIVE', value: 1000, totalValue: 1000, paidAmount: 0, remainingAmount: 1000, notes: 'giữ nguyên', paymentRequests: [{ id: 'r1', status: 'APPROVED' }] });
  await contractDoc('rp-cu').set({ code: 'HD-RP-CU', totalValue: 500 });
  const pay = (id: string, extra: Record<string, unknown> = {}) => paymentDoc(id).set({ id, code: id, receiptCode: id, contractId: 'rp-mvn', contractCode: 'HD-RP-MVN', amount: 100, entity: 'MVN', accountingStatus: 'PENDING_ACCOUNTING', ...extra });
  await pay('RP-1', { paymentRequestId: 'r1' });
  await pay('RP-2', { contractId: 'khong-co', contractCode: 'KHONG-CO' });
  await paymentDoc('RP-3').set({ id: 'RP-3', code: 'RP-3', contractCode: 'HD-RP-CU', amount: 500, status: 'REQUESTED' });
  for (let i = 0; i < 5; i++) await pay(`RP-S${i}`, { amount: 10 });
  // Liên kết ký đã gửi khách của hợp đồng rp-mvn, do nhân viên Kinh doanh MVN lập
  const LINK = 'rp-lien-ket-0123456789abcdef';
  const linkDoc = db.collection('erp_signing_tokens').doc(LINK);
  await db.collection('erp_users').doc('rp-kd-mvn').set({
    id: 'rp-kd-mvn', email: 'rp-kd-mvn@qa.invalid', fullName: 'KD MVN', status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN',
  });
  await db.collection('erp_signing_secrets').doc('rp-mvn').set({ id: 'rp-mvn', docId: 'rp-mvn', docType: 'contract', token: LINK, status: 'ACTIVE', createdByUid: 'rp-kd-mvn' });
  await linkDoc.set({ id: LINK, token: LINK, docId: 'rp-mvn', docType: 'contract', status: 'ACTIVE', payload: { id: 'rp-mvn', code: 'HD-RP-MVN', paidAmount: 0, paymentRequests: [{ id: 'r1', status: 'APPROVED' }] } });

  const ktt = await person('rp-ktt', { departmentCode: KT, role: 'DEPT_HEAD', financeDuty: 'KE_TOAN_TRUONG' });
  const denied: Array<[string, string | null]> = [
    ['kế toán viên ALL', await person('rp-ktv', { departmentCode: KT, financeDuty: 'KE_TOAN_VIEN' })],
    ['phòng khác ALL', await person('rp-kd', { departmentCode: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD', financeDuty: 'KE_TOAN_TRUONG' })],
    ['kế toán trưởng MIG với phiếu MVN', await person('rp-mig', { departmentCode: KT, financeDuty: 'KE_TOAN_TRUONG', entity: 'MIG' })],
    ['đã khóa', await person('rp-khoa', { departmentCode: KT, financeDuty: 'KE_TOAN_TRUONG', status: 'LOCKED' })],
    ['khách hàng', await person('rp-khach', { departmentCode: KT, financeDuty: 'KE_TOAN_TRUONG', accountKind: 'CUSTOMER' })],
    ['quản trị của ứng dụng khác', await person('rp-la', {}, { admin: true, role: 'SUPREME_ADMIN' })],
  ];
  const body = { action: 'CONFIRM', paymentId: 'RP-1', contractId: 'rp-cu', invoiceNumber: 'HD-7', amount: 999999, paidAmount: 999999, seen: seen('RP-1', { paymentRequestId: 'r1' }) };
  assert.equal((await call('postContractReceipt', null, body)).error?.status, 'UNAUTHENTICATED');
  for (const [name, token] of denied) {
    assert.equal((await call('postContractReceipt', token, body)).error?.status, 'PERMISSION_DENIED', name);
  }
  assert.equal((await call('postContractReceipt', ktt, { ...body, paymentId: 'a/b' })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await call('postContractReceipt', ktt, { ...body, paymentId: 'KHONG-CO' })).error?.status, 'NOT_FOUND');
  assert.equal((await call('postContractReceipt', ktt, { ...body, paymentId: 'RP-2', seen: seen('RP-2', { contractId: 'khong-co', contractCode: 'KHONG-CO' }) })).error?.status, 'NOT_FOUND');
  assert.equal((await call('postContractReceipt', ktt, { ...body, seen: undefined })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await call('postContractReceipt', ktt, { ...body, seen: seen('RP-1') })).error?.status, 'FAILED_PRECONDITION', 'phiếu khác bản đang xem');
  // Người lập sửa phiếu sau khi Kế toán trưởng mở màn hình
  for (const [field, value] of [['contractCode', 'HD-RP-CU'], ['paymentType', 'REFUND'], ['paymentRequestId', 'r2'], ['amount', 90]] as const) {
    const before = (await paymentDoc('RP-1').get()).data()!;
    await paymentDoc('RP-1').update({ [field]: value });
    assert.equal((await call('postContractReceipt', ktt, body)).error?.status, 'FAILED_PRECONDITION', `phiếu bị sửa ${field}`);
    await paymentDoc('RP-1').set(before);
  }
  // Gửi contractId khác không đổi được hợp đồng đã gắn trên phiếu: xem số đã thu ở dưới
  assert.equal((await contractDoc('rp-mvn').get()).get('paidAmount'), 0, 'bị từ chối thì không ghi gì');
  assert.equal((await linkDoc.get()).get('payload').paidAmount, 0, 'bị từ chối thì liên kết giữ nguyên');
  assert.equal((await paymentDoc('RP-1').get()).get('accountingStatus'), 'PENDING_ACCOUNTING');

  // Bấm hai lần cùng lúc: chỉ cộng một lần
  const twice = await Promise.all([call('postContractReceipt', ktt, body), call('postContractReceipt', ktt, body)]);
  assert.deepEqual(twice.map((reply) => reply.result?.already).sort(), [false, true], JSON.stringify(twice));
  const saved = (await contractDoc('rp-mvn').get()).data() as Record<string, any>;
  assert.equal(saved.paidAmount, 100);
  assert.equal(saved.remainingAmount, 900);
  assert.equal(saved.notes, 'giữ nguyên');
  assert.equal(saved.approvalStatus, 'APPROVED');
  assert.deepEqual(saved.paymentRequests, [{ id: 'r1', status: 'PAID', invoiceNumber: 'HD-7' }]);
  const paid = (await paymentDoc('RP-1').get()).data() as Record<string, any>;
  assert.equal(paid.accountingStatus, 'CONFIRMED_BY_ACCOUNTING');
  assert.equal(paid.amount, 100);
  assert.equal(paid.confirmedByUid, 'rp-ktt');
  assert.equal((await db.collection('erp_receipt_postings').doc('RP-1').get()).get('amount'), 100);
  // Khách mở lại liên kết đã gửi thấy số đã thu và đợt thanh toán đã thu, không còn "chờ thanh toán"
  const shown = (await linkDoc.get()).get('payload') as Record<string, any>;
  assert.equal(shown.paidAmount, 100, JSON.stringify(shown));
  assert.equal(shown.remainingAmount, 900);
  assert.equal(shown.paymentRequests[0].status, 'PAID');
  assert.equal('notes' in shown, false, 'liên kết chỉ mang trường khách được xem');

  // Phiếu bị đưa về chờ rồi xác nhận lại: dấu ghi trên máy chủ vẫn chặn
  await paymentDoc('RP-1').update({ accountingStatus: 'PENDING_ACCOUNTING', status: 'REQUESTED', contractCode: 'HD-RP-CU', paymentRequestId: 'r2' });
  const healed = await call('postContractReceipt', ktt, body);
  assert.equal(healed.result?.already, true);
  assert.equal((healed.result?.payment as Record<string, unknown>).accountingStatus, 'CONFIRMED_BY_ACCOUNTING', 'trả về trạng thái thật');
  assert.equal((healed.result?.contract as Record<string, unknown>).paidAmount, 100);
  assert.equal('notes' in (healed.result?.contract as Record<string, unknown>), false, 'chỉ trả trường thu tiền');
  assert.equal((await paymentDoc('RP-1').get()).get('status'), 'CONFIRMED');
  assert.equal((await db.collection('erp_receipt_postings').doc('RP-1').get()).get('paymentRequestId'), 'r1');
  // Lần gọi trước đã ghi tiền mà chưa kịp làm mới liên kết: bấm lại thì liên kết vẫn được làm mới
  await linkDoc.update({ 'payload.paidAmount': 0 });
  assert.equal((await call('postContractReceipt', ktt, body)).result?.already, true);
  assert.equal((await linkDoc.get()).get('payload').paidAmount, 100, 'bấm lại vẫn làm mới liên kết');
  await paymentDoc('RP-1').update({ contractCode: 'HD-RP-MVN', paymentRequestId: 'r1' });
  assert.equal((await contractDoc('rp-mvn').get()).get('paidAmount'), 100);

  // Nhiều phiếu cùng lúc trên một hợp đồng: không mất khoản nào
  const many = await Promise.all([0, 1, 2, 3, 4].map((i) => call('postContractReceipt', ktt, { action: 'CONFIRM', paymentId: `RP-S${i}`, seen: seen(`RP-S${i}`, { amount: 10 }) })));
  assert.ok(many.every((reply) => reply.result?.already === false), JSON.stringify(many));
  assert.equal((await contractDoc('rp-mvn').get()).get('paidAmount'), 150);
  assert.equal((await linkDoc.get()).get('payload').paidAmount, 150, 'liên kết theo kịp khi nhiều phiếu được xác nhận');

  // Hợp đồng cũ thiếu trường, phiếu cũ chỉ ghi số hợp đồng
  const legacyInput = { action: 'CONFIRM', paymentId: 'RP-3', seen: { amount: 500, contractCode: 'HD-RP-CU' } };
  assert.equal((await call('postContractReceipt', ktt, legacyInput)).error?.status, 'FAILED_PRECONDITION', 'thiếu hợp đồng đang xem');
  await contractDoc('rp-cu-mvn').set({ code: 'HD-RP-CU', entity: 'MVN', value: 1 });
  await contractDoc('rp-cu-2').set({ code: 'HD-RP-CU', entity: 'MIG', value: 1 });
  const twin = await call('postContractReceipt', ktt, { ...legacyInput, contractId: 'rp-cu' });
  assert.equal(twin.error?.status, 'FAILED_PRECONDITION');
  assert.match(twin.error?.message || '', /2 hợp đồng cùng số/);
  await contractDoc('rp-cu-2').delete();
  assert.equal((await call('postContractReceipt', ktt, { ...legacyInput, contractId: 'rp-mvn' })).error?.status, 'FAILED_PRECONDITION');
  const legacy = await call('postContractReceipt', ktt, { ...legacyInput, contractId: 'rp-cu' });
  assert.equal(legacy.result?.contractId, 'rp-cu', JSON.stringify(legacy));
  const old = (await contractDoc('rp-cu').get()).data() as Record<string, any>;
  assert.equal(old.paidAmount, 500);
  assert.equal(old.status, 'completed');

  // Hợp đồng cũ lưu số có dấu cách thừa: truy vấn theo số không thấy, vẫn nhận đúng hợp đồng đang xem
  await contractDoc('rp-cach').set({ code: ' HD-RP  CACH ', entity: 'MVN', value: 300 });
  await contractDoc('rp-cach-khac').set({ code: 'HD-RP-KHAC', entity: 'MVN', value: 300 });
  await paymentDoc('RP-4').set({ id: 'RP-4', code: 'RP-4', contractCode: 'HD-RP CACH', amount: 120, entity: 'MVN', status: 'REQUESTED' });
  const spacedInput = { action: 'CONFIRM', paymentId: 'RP-4', seen: { amount: 120, contractCode: 'HD-RP CACH' } };
  const wrong = await call('postContractReceipt', ktt, { ...spacedInput, contractId: 'rp-cach-khac' });
  assert.equal(wrong.error?.status, 'FAILED_PRECONDITION', 'hợp đồng khác số không được nhận');
  assert.match(wrong.error?.message || '', /HD-RP CACH đang xem không phải hợp đồng trên máy chủ/);
  // Hợp đồng thứ hai viết cùng số theo kiểu khác (truy vấn theo số cũng không thấy): trùng số, không đoán
  await contractDoc('rp-cach-2').set({ code: 'HD-RP   CACH', entity: 'MVN', value: 300 });
  const twins = await call('postContractReceipt', ktt, { ...spacedInput, contractId: 'rp-cach' });
  assert.equal(twins.error?.status, 'FAILED_PRECONDITION');
  assert.match(twins.error?.message || '', /2 hợp đồng cùng số/);
  assert.equal((await contractDoc('rp-cach').get()).get('paidAmount'), undefined);
  // Cùng số nhưng của pháp nhân khác thì không cản
  await contractDoc('rp-cach-2').update({ entity: 'MSG' });
  const spaced = await call('postContractReceipt', ktt, { ...spacedInput, contractId: 'rp-cach' });
  assert.equal(spaced.result?.contractId, 'rp-cach', JSON.stringify(spaced));
  assert.equal((await contractDoc('rp-cach').get()).get('paidAmount'), 120);
  assert.equal((await contractDoc('rp-cach-khac').get()).get('paidAmount'), undefined);

  // Số hóa đơn nhập sau: lấy từ phiếu
  await paymentDoc('RP-1').update({ invoiceNumber: 'HD-8' });
  assert.equal((await call('postContractReceipt', ktt, { action: 'INVOICE', paymentId: 'RP-1', invoiceNumber: 'GIA' })).result?.ok, true);
  const after = (await contractDoc('rp-mvn').get()).data() as Record<string, any>;
  assert.equal(after.paymentRequests[0].invoiceNumber, 'HD-8');
  assert.equal(after.paidAmount, 150);

  console.log('receiptPosting.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
