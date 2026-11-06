/**
 * Rules kiểm soát tài liệu. Chạy trong npm run test:rules.
 * Trần get/exists ghi ở comment trong firestore.rules (≤ 7). Khối này không gọi isInternalStaff/hasLinkedProfile.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

const rulesSource = readFileSync('firestore.rules', 'utf8');
assert.match(rulesSource, /Trần của khối này: 7/);
assert.doesNotMatch(rulesSource.slice(rulesSource.indexOf('function docActor')), /function isInternalStaff\(/);
const docBlock = rulesSource.slice(rulesSource.indexOf('function docActor'), rulesSource.indexOf('match /support_counters/'));
assert.doesNotMatch(docBlock, /isInternalStaff\(/);
assert.doesNotMatch(docBlock, /hasLinkedProfile\(/);

function register(id: string, entity: 'MIG' | 'MVN' | 'MSG', extra: Record<string, unknown> = {}) {
  return {
    id,
    entity,
    code: 'KH-04',
    title: 'PCB Fabrication Drawing',
    folderCode: '01.3',
    folderGroup: '01',
    docType: 'Tài liệu kỹ thuật',
    lifecycleClass: 'CONTROLLED',
    purpose: 'Bản vẽ',
    requiredContent: 'Lớp đồng',
    controlNotes: 'Chỉ bản ban hành',
    formatHint: 'PDF',
    cycleHint: 'Khi đổi',
    scope: 'Nhà máy',
    raci: { QA: 'A' },
    inputCodes: [],
    originalOwnerKey: '',
    proposed: false,
    fileReaderDepartments: [],
    linkKeys: [],
    currentRevisionId: '',
    currentRevLabel: '',
    currentStatus: 'NO_REVISION',
    nextReviewAt: '',
    archived: false,
    seedVersion: 1,
    createdAt: '2026-11-04T00:00:00.000Z',
    createdByUid: 'seed',
    updatedAt: '2026-11-04T00:00:00.000Z',
    updatedByUid: 'seed',
    ...extra,
  };
}

function revision(id: string, authorUid: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    docId: 'doc-mig-kh-04',
    code: 'KH-04',
    entity: 'MIG',
    folderGroup: '01',
    label: 'A',
    status: 'DRAFT',
    approvalState: 'NONE',
    targetStatus: '',
    approvalId: '',
    changeSummary: 'Bản nháp đầu.',
    ecnId: '',
    effectiveFrom: '',
    trialScope: '',
    links: { productCodes: [], modelCodes: [], pcbRevs: [], contractIds: [], planIds: [], lotIds: [] },
    linkKeys: [],
    files: [],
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
    history: [{ at: '2026-11-04T00:00:00.000Z', by: 'Người lập', byUid: authorUid, from: '', to: 'DRAFT', comment: 'Tạo' }],
    updatedAt: '2026-11-04T00:00:00.000Z',
    updatedByUid: authorUid,
    ...extra,
  };
}

function settings(entity: 'MIG' | 'MVN' | 'MSG') {
  return {
    id: `doc-control-${entity}`,
    kind: 'DOC_CONTROL',
    entity,
    controllerProfileIds: ['controller-1'],
    authorDepartments: { '01': ['PHONG_KINH_DOANH'] },
    approverProfileIds: { '01': ['approver-1'] },
    approverDeptHeads: {},
    trialApproverMode: 'SAME',
    ownerAliases: {
      PHONG: { label: 'Anh Phong', profileId: '', roleTitle: 'Điều hành sản xuất' },
      GIANG: { label: 'Anh Giang', profileId: '', roleTitle: 'Kế toán trưởng Meritronics Sài Gòn' },
    },
    roles: { QA: 'QA/QC' },
    defaultFileReaders: {},
    revScheme: 'ALPHA',
    reviewIntervalMonths: 12,
    ownerEntityNote: '',
    updatedAt: '2026-11-04T00:00:00.000Z',
    updatedByUid: 'board-1',
  };
}

async function main() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: rulesSource, host: '127.0.0.1', port: 8080 },
  });
  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
      throw new Error(`EXPECTED DENY: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('EXPECTED DENY')) throw error;
    }
  };
  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`EXPECTED ALLOW: ${name}\n${message}`);
    }
  };
  const as = (uid: string, email: string, claims: Record<string, unknown> = {}) =>
    testEnv.authenticatedContext(uid, { email, email_verified: true, ...claims }).firestore();

  try {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const staff = {
        status: 'ACTIVE',
        accountKind: 'STAFF',
        entity: 'MIG',
        role: 'STAFF',
        departmentCode: 'PHONG_KINH_DOANH',
      };
      await setDoc(doc(db, 'erp_users', 'staff-mig'), { id: 'staff-mig', email: 'staff@mig.com.vn', ...staff });
      await setDoc(doc(db, 'erp_users', 'staff-mvn'), {
        id: 'staff-mvn', email: 'mvn@mig.com.vn', ...staff, entity: 'MVN',
      });
      await setDoc(doc(db, 'erp_users', 'other-dept'), {
        id: 'other-dept', email: 'qa@mig.com.vn', ...staff, departmentCode: 'PHONG_QA_QC',
      });
      await setDoc(doc(db, 'erp_users', 'controller-1'), {
        id: 'controller-1', email: 'thu.ky@mig.com.vn', ...staff, departmentCode: 'PHONG_QA_QC',
      });
      await setDoc(doc(db, 'erp_users', 'customer-1'), {
        id: 'customer-1', email: 'khach@mig.com.vn', ...staff, accountKind: 'CUSTOMER', role: 'STAFF',
      });
      await setDoc(doc(db, 'erp_users', 'locked-1'), {
        id: 'locked-1', email: 'locked@mig.com.vn', ...staff, status: 'LOCKED',
      });
      await setDoc(doc(db, 'erp_users', 'usr-doc-author'), {
        id: 'usr-doc-author', email: 'author.linked@mig.com.vn', ...staff,
      });
      await setDoc(doc(db, 'erp_user_by_email', 'author.linked@mig.com.vn'), {
        profileId: 'usr-doc-author', email: 'author.linked@mig.com.vn',
      });
      await setDoc(doc(db, 'erp_users', 'board-1'), {
        id: 'board-1', email: 'board@mig.com.vn', ...staff,
        role: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL',
      });
      await setDoc(doc(db, 'erp_users', 'head-kd'), {
        id: 'head-kd', email: 'head@mig.com.vn', ...staff, role: 'DEPT_HEAD',
      });
      await setDoc(doc(db, 'erp_users', 'approver-auth'), {
        id: 'approver-auth', email: 'approver@mig.com.vn', ...staff, departmentCode: 'KHOI_RD_CONG_NGHE',
      });
      await setDoc(doc(db, 'erp_users', 'stranger-doc'), {
        id: 'stranger-doc', email: 'stranger.doc@mig.com.vn', ...staff, departmentCode: 'PHONG_MUA_HANG_KHO',
      });
      await setDoc(doc(db, 'erp_settings', 'doc-control-MIG'), settings('MIG'));
      await setDoc(doc(db, 'erp_doc_register', 'doc-mig-kh-04'), register('doc-mig-kh-04', 'MIG'));
      await setDoc(doc(db, 'erp_doc_register', 'doc-mvn-kh-04'), register('doc-mvn-kh-04', 'MVN', { code: 'KH-04' }));
      await setDoc(doc(db, 'erp_doc_register', 'doc-mig-kh-05'), register('doc-mig-kh-05', 'MIG', {
        code: 'KH-05', archived: true, title: 'Đã lưu trữ',
      }));
      await setDoc(doc(db, 'erp_doc_revisions', 'doc-mig-kh-04-r-z'), revision('doc-mig-kh-04-r-z', 'staff-mig', {
        label: 'Z', status: 'RELEASED',
      }));
      await setDoc(doc(db, 'erp_approvals', 'apr-doc-visible'), {
        id: 'apr-doc-visible',
        title: 'Ban hành KH-04',
        dept: 'PHONG_KINH_DOANH',
        requester: 'Người lập',
        requesterUid: 'staff-mig',
        createdByUid: 'staff-mig',
        entity: 'MIG',
        status: 'Chờ phê duyệt',
        createdAt: '04/11/2026',
        updatedAt: '2026-11-04T00:00:00.000Z',
        sourceType: 'erp_doc_revisions',
        sourceId: 'doc-mig-kh-04-r-a',
        moduleCode: '21_KIEM_SOAT_TAI_LIEU',
        approverUids: ['approver-auth'],
      });
    });

    const mig = as('staff-mig', 'staff@mig.com.vn');
    const mvn = as('staff-mvn', 'mvn@mig.com.vn');
    const other = as('other-dept', 'qa@mig.com.vn');
    const controller = as('controller-1', 'thu.ky@mig.com.vn');
    const customer = as('customer-1', 'khach@mig.com.vn');
    const locked = as('locked-1', 'locked@mig.com.vn');
    const linked = as('email-author', 'author.linked@mig.com.vn');
    const board = as('board-1', 'board@mig.com.vn', { admin: true, role: 'SUPREME_ADMIN' });
    const head = as('head-kd', 'head@mig.com.vn');
    const approver = as('approver-auth', 'approver@mig.com.vn');
    const stranger = as('stranger-doc', 'stranger.doc@mig.com.vn');

    await expectAllow('cùng pháp nhân đọc sổ', getDoc(doc(mig, 'erp_doc_register', 'doc-mig-kh-04')));
    await expectAllow('cùng pháp nhân liệt kê', getDocs(query(collection(mig, 'erp_doc_register'), where('entity', '==', 'MIG'))));
    await expectDeny('pháp nhân khác không đọc', getDoc(doc(mvn, 'erp_doc_register', 'doc-mig-kh-04')));
    await expectDeny('liệt kê không lọc', getDocs(collection(mig, 'erp_doc_register')));
    await expectDeny('khách không đọc', getDoc(doc(customer, 'erp_doc_register', 'doc-mig-kh-04')));
    await expectDeny('hồ sơ khóa không đọc', getDoc(doc(locked, 'erp_doc_register', 'doc-mig-kh-04')));
    await expectDeny('claim locked không đọc', getDoc(doc(as('staff-mig', 'staff@mig.com.vn', { locked: true }), 'erp_doc_register', 'doc-mig-kh-04')));

    await expectAllow('thư ký sửa tên', updateDoc(doc(controller, 'erp_doc_register', 'doc-mig-kh-04'), {
      title: 'Tên đã sửa',
      updatedAt: '2026-11-04T01:00:00.000Z',
      updatedByUid: 'controller-1',
    }));
    await expectDeny('nhân viên thường không sửa sổ', updateDoc(doc(mig, 'erp_doc_register', 'doc-mig-kh-04'), {
      title: 'Không được',
      updatedAt: '2026-11-04T01:00:00.000Z',
      updatedByUid: 'staff-mig',
    }));
    await expectDeny('không ghi currentStatus', updateDoc(doc(controller, 'erp_doc_register', 'doc-mig-kh-04'), {
      currentStatus: 'RELEASED',
      updatedAt: '2026-11-04T01:00:00.000Z',
      updatedByUid: 'controller-1',
    }));

    const linkedRev = revision('doc-mig-kh-04-r-a', 'email-author', { label: 'A' });
    await expectAllow('email-linked tạo nháp', setDoc(doc(linked, 'erp_doc_revisions', linkedRev.id), linkedRev));
    await expectAllow('email-linked thêm tệp', updateDoc(doc(linked, 'erp_doc_revisions', linkedRev.id), {
      files: [{
        name: 'gerber.zip',
        storagePath: 'mig-docs/MIG/doc-mig-kh-04/doc-mig-kh-04-r-a/email-author/abcdefgh.zip',
        contentType: 'application/zip',
        size: 1200,
        sha256Client: 'ab',
        uploadedAt: '2026-11-04T01:00:00.000Z',
        uploaderUid: 'email-author',
      }],
      updatedAt: '2026-11-04T01:00:00.000Z',
      updatedByUid: 'email-author',
    }));
    await expectDeny('sai phòng không tạo', setDoc(doc(other, 'erp_doc_revisions', 'doc-mig-kh-04-r-b'), revision('doc-mig-kh-04-r-b', 'other-dept', { label: 'B' })));
    await expectDeny('tạo không phải nháp', setDoc(doc(mig, 'erp_doc_revisions', 'doc-mig-kh-04-r-c'), revision('doc-mig-kh-04-r-c', 'staff-mig', { label: 'C', status: 'RELEASED' })));
    await expectDeny('tạo đã có tệp', setDoc(doc(mig, 'erp_doc_revisions', 'doc-mig-kh-04-r-d'), revision('doc-mig-kh-04-r-d', 'staff-mig', {
      label: 'D',
      files: [{ name: 'a.pdf', storagePath: 'x', contentType: 'application/pdf', size: 1, sha256Client: '', uploadedAt: '', uploaderUid: 'staff-mig' }],
    })));
    await expectDeny('trùng mã phiên bản', setDoc(doc(mig, 'erp_doc_revisions', 'doc-mig-kh-04-r-z'), revision('doc-mig-kh-04-r-z', 'staff-mig', { label: 'Z' })));
    await expectDeny('sổ lưu trữ không tạo phiên bản', setDoc(doc(mig, 'erp_doc_revisions', 'doc-mig-kh-05-r-a'), revision('doc-mig-kh-05-r-a', 'staff-mig', {
      docId: 'doc-mig-kh-05', code: 'KH-05', label: 'A',
    })));
    await expectDeny('người khác sửa nháp', updateDoc(doc(other, 'erp_doc_revisions', linkedRev.id), {
      changeSummary: 'Sửa hộ',
      updatedAt: '2026-11-04T02:00:00.000Z',
      updatedByUid: 'other-dept',
    }));
    await expectDeny('client không đổi trạng thái', updateDoc(doc(linked, 'erp_doc_revisions', linkedRev.id), {
      status: 'RELEASED',
      updatedAt: '2026-11-04T02:00:00.000Z',
      updatedByUid: 'email-author',
    }));
    await expectDeny('đường dẫn tệp của người khác', updateDoc(doc(linked, 'erp_doc_revisions', linkedRev.id), {
      files: [
        {
          name: 'gerber.zip',
          storagePath: 'mig-docs/MIG/doc-mig-kh-04/doc-mig-kh-04-r-a/email-author/abcdefgh.zip',
          contentType: 'application/zip',
          size: 1200,
          sha256Client: 'ab',
          uploadedAt: '2026-11-04T01:00:00.000Z',
          uploaderUid: 'email-author',
        },
        {
          name: 'hack.zip',
          storagePath: 'mig-docs/MIG/doc-mig-kh-04/doc-mig-kh-04-r-a/other-dept/zzzzzzzz.zip',
          contentType: 'application/zip',
          size: 10,
          sha256Client: '',
          uploadedAt: '2026-11-04T02:00:00.000Z',
          uploaderUid: 'email-author',
        },
      ],
      updatedAt: '2026-11-04T02:00:00.000Z',
      updatedByUid: 'email-author',
    }));
    const tooMany = Array.from({ length: 21 }, (_, index) => ({
      name: `f${index}.pdf`,
      storagePath: `mig-docs/MIG/doc-mig-kh-04/doc-mig-kh-04-r-a/email-author/file${index}xx.pdf`,
      contentType: 'application/pdf',
      size: 10,
      sha256Client: '',
      uploadedAt: '2026-11-04T02:00:00.000Z',
      uploaderUid: 'email-author',
    }));
    await expectDeny('quá 20 tệp', updateDoc(doc(linked, 'erp_doc_revisions', linkedRev.id), {
      files: tooMany,
      updatedAt: '2026-11-04T02:00:00.000Z',
      updatedByUid: 'email-author',
    }));
    await expectDeny('không xóa khi còn tệp', deleteDoc(doc(linked, 'erp_doc_revisions', linkedRev.id)));

    await expectDeny('client không tạo phiếu duyệt tài liệu', setDoc(doc(mig, 'erp_approvals', 'apr-doc-client'), {
      id: 'apr-doc-client',
      title: 'Ban hành',
      status: 'Chờ phê duyệt',
      sourceType: 'erp_doc_revisions',
      sourceId: 'doc-mig-kh-04-r-a',
      moduleCode: '21_KIEM_SOAT_TAI_LIEU',
      entity: 'MIG',
      requesterUid: 'staff-mig',
      updatedAt: '2026-11-04T00:00:00.000Z',
    }));
    await expectDeny('admin client không chốt phiếu tài liệu', updateDoc(doc(board, 'erp_approvals', 'apr-doc-visible'), {
      status: 'Đã phê duyệt',
      updatedAt: '2026-11-04T03:00:00.000Z',
    }));
    await expectAllow('người trong approverUids đọc phiếu', getDoc(doc(approver, 'erp_approvals', 'apr-doc-visible')));
    await expectAllow('người trong approverUids liệt kê', getDocs(query(
      collection(approver, 'erp_approvals'),
      where('approverUids', 'array-contains', 'approver-auth')
    )));
    await expectDeny('người ngoài không đọc phiếu', getDoc(doc(stranger, 'erp_approvals', 'apr-doc-visible')));

    const boardSettings = settings('MSG');
    await expectAllow('ban giám đốc ghi cài đặt', setDoc(doc(board, 'erp_settings', 'doc-control-MSG'), boardSettings));
    await expectDeny('trưởng phòng không ghi cài đặt', setDoc(doc(head, 'erp_settings', 'doc-control-MVN'), settings('MVN')));
    await expectDeny('sai mã cài đặt', setDoc(doc(board, 'erp_settings', 'doc-control-MVN'), { ...settings('MIG'), id: 'doc-control-MVN' }));

    console.log('docControl.rules.test.ts: passed');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
