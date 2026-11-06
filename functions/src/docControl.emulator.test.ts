/**
 * Chạy trong emulator, không đụng Firebase production.
 * npm run test:grant
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { hoChiMinhToday } from './docControl';
import { runActivateDueDocRevisions } from './docControlCallables';

const PROJECT = 'demo-mig-rules';
const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

const app = initializeApp({ projectId: PROJECT });
const auth = getAuth(app);
const db = getFirestore(app, DATABASE_ID);
const today = hoChiMinhToday();

async function idToken(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const response = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    }
  );
  const payload = (await response.json()) as { idToken?: string };
  if (!payload.idToken) throw new Error(`Không lấy được token ${uid}`);
  return payload.idToken;
}

async function callFn(name: string, token: string, data: Record<string, unknown>) {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/${name}`;
  let last = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ data }),
      });
      const text = await response.text();
      const body = text ? JSON.parse(text) as { result?: Record<string, unknown>; error?: { message?: string; status?: string } } : {};
      if (response.status === 404 && !body.error && attempt < 7) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      return body;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`Không gọi được ${name}: ${last}`);
}

async function user(uid: string, email: string) {
  try { await auth.deleteUser(uid); } catch { /* chưa có */ }
  await auth.createUser({ uid, email, emailVerified: true });
  await db.collection('erp_users').doc(uid).set({
    id: uid,
    email,
    fullName: uid,
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
    accountKind: 'STAFF',
  });
}

function draft(id: string, label: string, authorUid: string) {
  return {
    id,
    docId: 'doc-mig-kh-04',
    code: 'KH-04',
    entity: 'MIG',
    folderGroup: '01',
    label,
    status: 'DRAFT',
    approvalState: 'NONE',
    targetStatus: '',
    approvalId: '',
    changeSummary: 'Phát hành bản vẽ.',
    ecnId: '',
    effectiveFrom: today,
    trialScope: 'Line 1',
    links: { productCodes: ['MIG-4G-C8i'], modelCodes: ['M1'], pcbRevs: ['A'], contractIds: ['hd-1'], planIds: ['plan-1'], lotIds: ['lot-1'] },
    linkKeys: ['p:MIG-4G-C8i', 'm:MIG-4G-C8i:M1', 'pcb:MIG-4G-C8i:A', 'c:hd-1', 'plan:plan-1', 'lot:lot-1'],
    files: [{
      name: 'gerber.zip',
      storagePath: `mig-docs/MIG/doc-mig-kh-04/${id}/${authorUid}/gerber01.zip`,
      contentType: 'application/zip',
      size: 100,
      sha256Client: 'abc',
      uploadedAt: new Date().toISOString(),
      uploaderUid: authorUid,
    }],
    externalRef: '',
    authorUid,
    authorName: 'Người lập',
    submittedAt: '',
    submittedByUid: '',
    decidedAt: '',
    decidedByUid: '',
    decidedByName: '',
    rejectReason: '',
    releasedAt: '',
    obsoletedAt: '',
    obsoleteReason: '',
    supersededByRevId: '',
    supersedesRevId: '',
    history: [{ at: new Date().toISOString(), by: 'Người lập', byUid: authorUid, from: '', to: 'DRAFT', comment: 'Tạo' }],
    updatedAt: new Date().toISOString(),
    updatedByUid: authorUid,
  };
}

async function main() {
const author = 'doc-author';
const approver = 'doc-approver';
await user(author, 'doc-author@mig.com.vn');
await user(approver, 'doc-approver@mig.com.vn');
await db.collection('erp_settings').doc('doc-control-MIG').set({
  id: 'doc-control-MIG',
  kind: 'DOC_CONTROL',
  entity: 'MIG',
  controllerProfileIds: [],
  authorDepartments: { '01': ['PHONG_KINH_DOANH'] },
  approverProfileIds: { '01': [approver] },
  approverDeptHeads: {},
  trialApproverMode: 'SAME',
  ownerAliases: {
    PHONG: { label: 'Anh Phong', profileId: '', roleTitle: 'Điều hành sản xuất' },
    GIANG: { label: 'Anh Giang', profileId: '', roleTitle: 'Kế toán trưởng Meritronics Sài Gòn' },
  },
  roles: {},
  defaultFileReaders: {},
  revScheme: 'ALPHA',
  reviewIntervalMonths: 12,
  ownerEntityNote: 'MIG',
  updatedAt: new Date().toISOString(),
  updatedByUid: 'seed',
});
await db.collection('erp_doc_register').doc('doc-mig-kh-04').set({
  id: 'doc-mig-kh-04',
  entity: 'MIG',
  code: 'KH-04',
  title: 'PCB Fabrication Drawing',
  folderCode: '01.3',
  folderGroup: '01',
  currentRevisionId: '',
  currentRevLabel: '',
  currentStatus: 'NO_REVISION',
  nextReviewAt: '',
  archived: false,
  linkKeys: [],
  updatedAt: new Date().toISOString(),
  updatedByUid: 'seed',
});

const revA = 'doc-mig-kh-04-r-a';
await db.collection('erp_doc_revisions').doc(revA).set(draft(revA, 'A', author));
const authorToken = await idToken(author);
const grant = await callFn('grantDocFile', authorToken, {
  revisionId: revA,
  mode: 'upload',
  files: [{ leaf: 'gerber01.zip', contentType: 'application/zip', size: 100 }],
});
assert.equal(grant.error, undefined, JSON.stringify(grant.error));
assert.equal(grant.result?.revisionId, revA);
const authorUser = await auth.getUser(author);
assert.equal(authorUser.customClaims?.migDocUp, `MIG/doc-mig-kh-04/${revA}`);
assert.equal(typeof authorUser.customClaims?.migDocUpExp, 'number');

const submitted = await callFn('submitDocRevision', authorToken, { revisionId: revA, target: 'RELEASED', effectiveFrom: today });
assert.equal(submitted.error, undefined, JSON.stringify(submitted.error));
const approvalId = String(submitted.result?.approvalId || '');
assert.match(approvalId, /^apr-doc-/);
const self = await callFn('decideDocApproval', authorToken, { approvalId, decision: 'approve' });
assert.ok(self.error, 'tự duyệt phải bị từ chối');
assert.match(String(self.error?.message || ''), /tự duyệt/);

const approverToken = await idToken(approver);
const approved = await callFn('decideDocApproval', approverToken, { approvalId, decision: 'approve' });
assert.equal(approved.error, undefined, JSON.stringify(approved.error));
const revAAfter = await db.collection('erp_doc_revisions').doc(revA).get();
assert.equal(revAAfter.get('status'), 'RELEASED');
const registerAfter = await db.collection('erp_doc_register').doc('doc-mig-kh-04').get();
assert.equal(registerAfter.get('currentRevisionId'), revA);
assert.equal(registerAfter.get('currentStatus'), 'RELEASED');
const keys = revAAfter.get('linkKeys') as string[];
assert.ok(keys.includes('c:hd-1'));
assert.ok(keys.includes('p:MIG-4G-C8i'));

const revB = 'doc-mig-kh-04-r-b';
await db.collection('erp_doc_revisions').doc(revB).set(draft(revB, 'B', author));
await db.collection('erp_doc_revisions').doc(revB).update({ effectiveFrom: '2099-01-01' });
const submitB = await callFn('submitDocRevision', authorToken, { revisionId: revB, target: 'RELEASED', effectiveFrom: '2099-01-01' });
assert.equal(submitB.error, undefined, JSON.stringify(submitB.error));
const approvedB = await callFn('decideDocApproval', approverToken, { approvalId: submitB.result?.approvalId, decision: 'approve' });
assert.equal(approvedB.error, undefined, JSON.stringify(approvedB.error));
const pendingRegister = await db.collection('erp_doc_register').doc('doc-mig-kh-04').get();
assert.equal(pendingRegister.get('currentRevisionId'), revA, 'ngày hiệu lực tương lai chưa thay bản hiện hành');
assert.equal((await db.collection('erp_doc_revisions').doc(revB).get()).get('status'), 'RELEASED');
await db.collection('erp_doc_revisions').doc(revB).update({ effectiveFrom: today });
const activated = await runActivateDueDocRevisions(today);
assert.ok(activated.activated.includes(revB));
const afterSchedule = await db.collection('erp_doc_register').doc('doc-mig-kh-04').get();
assert.equal(afterSchedule.get('currentRevisionId'), revB);
assert.equal((await db.collection('erp_doc_revisions').doc(revA).get()).get('status'), 'OBSOLETE');
const again = await runActivateDueDocRevisions(today);
assert.equal(again.activated.includes(revB), false);

const revC = 'doc-mig-kh-04-r-c';
await db.collection('erp_doc_revisions').doc(revC).set(draft(revC, 'C', author));
const submitC = await callFn('submitDocRevision', authorToken, { revisionId: revC, target: 'RELEASED', effectiveFrom: today });
assert.equal(submitC.error, undefined, JSON.stringify(submitC.error));
const rejected = await callFn('decideDocApproval', approverToken, {
  approvalId: submitC.result?.approvalId,
  decision: 'reject',
  reason: 'Thiếu lớp solder mask.',
});
assert.equal(rejected.error, undefined, JSON.stringify(rejected.error));
const revCAfter = await db.collection('erp_doc_revisions').doc(revC).get();
assert.equal(revCAfter.get('status'), 'DRAFT');
assert.equal(revCAfter.get('approvalState'), 'REJECTED');
assert.equal(revCAfter.get('rejectReason'), 'Thiếu lớp solder mask.');

console.log('docControl.emulator.test.ts: passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
