/**
 * confirmPartnerGoods (nhận hàng đối tác cấp) trên Auth + Firestore có tên + Functions Emulator:
 * xác thực, quyền theo phòng/pháp nhân, giao dịch ghi partnerReceipts, liên kết phiếu nhập kho, rồi writeOrderLots mở lô.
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

const app = initializeApp({ projectId: PROJECT }, 'partner-goods');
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

async function person(uid: string, departmentCode: string, entity = 'MIG') {
  const email = `${uid}@qa.invalid`;
  await db.collection('erp_users').doc(uid).set({
    id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', roleCode: 'STAFF', departmentCode, entity,
  });
  await auth.createUser({ uid, email, emailVerified: true });
  return idToken(uid);
}

const CT = 'pg-ct-1';

async function main() {
  await db.collection('erp_contracts').doc(CT).set({
    id: CT, code: 'HD-PG', entity: 'MIG', contractModel: 'HOP_TAC_SAN_PHAM', approvalStatus: 'APPROVED',
    collaboration: {
      sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 0,
      items: [{ id: 'pg-p1', owner: 'DOI_TAC', scope: 'Vỏ nhựa', status: 'CHO_GIAO', createdAt: '2026-12-01', createdByUid: 'pg-kd' }],
    },
  });
  await db.collection('erp_stock').doc('pg-pn-1').set({
    kind: 'VOUCHER', id: 'pg-pn-1', code: 'PN-PG-0001', entity: 'MIG', type: 'NHAP', status: 'POSTED', contractId: '',
  });
  await db.collection('erp_stock').doc('pg-px-1').set({
    kind: 'VOUCHER', id: 'pg-px-1', code: 'PX-PG-0001', entity: 'MIG', type: 'XUAT', status: 'POSTED', contractId: '',
  });
  // Cổng nghiệm thu đã mở và BOM đã chốt, để chỉ còn xét hàng đối tác khi lập lô.
  await db.collection('erp_order_acceptance').doc('pg-plan').set({ id: 'pg-plan', planId: 'pg-plan', entity: 'MIG', contractId: CT, massOpen: true });
  await db.collection('erp_order_flow').doc(`bom-${CT}`).set({ id: `bom-${CT}`, kind: 'BOM', entity: 'MIG', contractId: CT, status: 'LOCKED', version: 1 });

  const kho = await person('pg-kho', 'PHONG_MUA_HANG_KHO');
  const qa = await person('pg-qa', 'PHONG_QA_QC');
  const kd = await person('pg-kd', 'PHONG_KINH_DOANH');
  const khoMvn = await person('pg-kho-mvn', 'PHONG_MUA_HANG_KHO', 'MVN');

  const stamp = '2026-12-17T01:00:00.000Z';
  const lot = {
    id: 'pg-lot-1', planId: 'pg-plan', entity: 'MIG', contractId: CT, lotCode: 'LO-PG', quantityAccepted: 5, quantityRejected: 0,
    ncrId: '', note: '', linkedShipmentId: '', acceptedFloor: 0, boardQuality: null, updatedAt: stamp, updatedByUid: 'pg-qa',
  };
  const blocked = await call('writeOrderLots', qa, { writes: [{ id: 'pg-lot-1', data: lot, merge: false }] });
  assert.equal(blocked.error?.status, 'FAILED_PRECONDITION', 'chưa nhận hàng đối tác thì chặn lập lô');

  // Từ chối
  const input = { contractId: CT, itemId: 'pg-p1', qty: 12, unit: 'cái', note: 'Đủ, đạt' };
  assert.equal((await call('confirmPartnerGoods', null, input)).error?.status, 'UNAUTHENTICATED');
  assert.equal((await call('confirmPartnerGoods', kd, input)).error?.status, 'PERMISSION_DENIED', 'Kinh doanh không xác nhận');
  assert.equal((await call('confirmPartnerGoods', khoMvn, input)).error?.status, 'PERMISSION_DENIED', 'Kho khác pháp nhân');
  assert.equal((await call('confirmPartnerGoods', kho, { ...input, qty: 0 })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await call('confirmPartnerGoods', kho, { ...input, contractId: 'a/b' })).error?.status, 'INVALID_ARGUMENT');
  assert.equal((await call('confirmPartnerGoods', kho, { ...input, stockVoucherCode: 'PX-PG-0001' })).error?.status, 'FAILED_PRECONDITION', 'phiếu xuất không dùng được');
  assert.equal((await call('confirmPartnerGoods', kho, { ...input, stockVoucherCode: 'PN-KHONG-CO' })).error?.status, 'NOT_FOUND');
  assert.equal((await db.collection('erp_contracts').doc(CT).get()).get('partnerReceipts'), undefined, 'lỗi thì không ghi gì');

  // Cho phép
  const ok = await call('confirmPartnerGoods', kho, { ...input, stockVoucherCode: 'PN-PG-0001' });
  assert.equal(ok.result?.ok, true, JSON.stringify(ok));
  const saved = (await db.collection('erp_contracts').doc(CT).get()).data() as Record<string, any>;
  const receipt = saved.partnerReceipts['pg-p1'];
  assert.equal(receipt.byUid, 'pg-kho');
  assert.equal(receipt.qty, 12);
  assert.equal(receipt.stockVoucherId, 'pg-pn-1');
  assert.ok(typeof receipt.at === 'string' && receipt.at.length > 0);
  assert.equal(saved.collaboration.items[0].status, 'DA_NHAN');
  assert.equal(saved.approvalStatus, 'APPROVED', 'nhận hàng không làm mất trạng thái duyệt');

  assert.equal((await call('confirmPartnerGoods', qa, input)).error?.status, 'FAILED_PRECONDITION', 'không xác nhận hai lần');

  const opened = await call('writeOrderLots', qa, { writes: [{ id: 'pg-lot-1', data: lot, merge: false }] });
  assert.equal(opened.result?.saved, 1, JSON.stringify(opened));

  console.log('partnerGoods.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
