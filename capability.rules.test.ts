/**
 * Hồ sơ năng lực (erp_capability_docs): không ai đọc / ghi trực tiếp từ trình duyệt, kể cả quản trị; phiếu apr-doc-cap-*
 * ở phân hệ 19 không sửa, xóa, tạo giả được. Chạy trong firebase emulators:exec. Không ghi production.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

async function main() {
  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      if (/permission|PERMISSION/.test(String((error as Error).message))) return;
      throw error;
    }
    throw new Error(`EXPECTED DENY: ${name}`);
  };
  const users: Record<string, Record<string, unknown>> = {
    'cap-vp': { departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', role: 'DEPT_HEAD', entity: 'MIG' },
    'cap-kd': { departmentCode: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD', entity: 'MIG' },
    'cap-tgd': { departmentCode: 'BAN_TONG_GIAM_DOC', role: 'DEPT_HEAD', entity: 'MIG' },
    'cap-qt': { departmentCode: 'BAN_TONG_GIAM_DOC', role: 'SUPREME_ADMIN', entity: 'ALL' },
  };
  const slip = {
    id: 'apr-doc-cap-x-1', title: 'Hồ sơ năng lực chờ duyệt: Chứng nhận ISO (MIG)', brief: '', status: 'Chờ phê duyệt', entity: 'MIG',
    requesterUid: 'cap-vp', createdByUid: 'cap-vp', sourceType: 'erp_capability_docs', sourceId: 'cap-x', moduleCode: '18_HO_SO_NANG_LUC',
  };
  try {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      for (const [uid, data] of Object.entries(users)) {
        await setDoc(doc(ctx.firestore(), 'erp_users', uid), { id: uid, fullName: uid, email: `${uid}@mig.com.vn`, status: 'ACTIVE', ...data });
      }
      await setDoc(doc(ctx.firestore(), 'erp_capability_docs', 'cap-x'), { id: 'cap-x', entity: 'MIG', draft: { title: 'nháp' } });
      await setDoc(doc(ctx.firestore(), 'erp_approvals', slip.id), slip);
    });
    for (const uid of Object.keys(users)) {
      const claims = uid === 'cap-qt' ? { admin: true, role: 'SUPREME_ADMIN' } : {};
      const fs = testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true, ...claims }).firestore();
      const ref = doc(fs, 'erp_capability_docs', 'cap-x');
      await expectDeny(`${uid} đọc hồ sơ`, getDoc(ref));
      await expectDeny(`${uid} liệt kê`, getDocs(query(collection(fs, 'erp_capability_docs'), where('entity', '==', 'MIG'))));
      await expectDeny(`${uid} sửa hồ sơ`, updateDoc(ref, { current: { title: 'giả' } }));
      await expectDeny(`${uid} tạo hồ sơ`, setDoc(doc(fs, 'erp_capability_docs', 'cap-moi'), { id: 'cap-moi', entity: 'MIG' }));
      await expectDeny(`${uid} xóa hồ sơ`, deleteDoc(ref));
      const apr = doc(fs, 'erp_approvals', slip.id);
      await getDoc(apr); // người gửi, trưởng phòng cùng pháp nhân và Ban TGĐ đọc được phiếu, nên phiếu không chứa nội dung.
      await expectDeny(`${uid} duyệt phiếu trực tiếp`, updateDoc(apr, { status: 'Đã phê duyệt' }));
      await expectDeny(`${uid} từ chối phiếu trực tiếp`, updateDoc(apr, { status: 'Từ chối', rejectReason: 'x' }));
      await expectDeny(`${uid} tạo phiếu giả`, setDoc(doc(fs, 'erp_approvals', 'apr-doc-cap-x-9'), { ...slip, id: 'apr-doc-cap-x-9' }));
      await expectDeny(`${uid} xóa phiếu`, deleteDoc(apr));
    }
    await expectDeny('khách vãng lai', getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'erp_capability_docs', 'cap-x')));
    console.log('capability.rules.test.ts: passed');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
