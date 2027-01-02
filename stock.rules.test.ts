/**
 * Kho & mua hàng (erp_stock): rules chỉ cho đọc theo phòng, đúng pháp nhân; mọi ghi đi qua hàm writeStock.
 * Chạy trong firebase emulators:exec cùng firestore.rules.test.ts. Không ghi production.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, documentId, getDoc, getDocs, limit, orderBy, query, setDoc, startAfter, updateDoc, where } from 'firebase/firestore';

async function main() {
  const rules = readFileSync('firestore.rules', 'utf8');
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules, host: '127.0.0.1', port: 8080 }
  });
  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch {
      return;
    }
    throw new Error(`EXPECTED DENY: ${name}`);
  };
  const expectAllow = async <T>(name: string, promise: Promise<T>): Promise<T> => {
    try {
      return await promise;
    } catch (error) {
      throw new Error(`EXPECTED ALLOW: ${name}\n${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const users: Record<string, Record<string, unknown>> = {
    'st-mh': { departmentCode: 'PHONG_MUA_HANG_KHO', role: 'STAFF', entity: 'MIG' },
    'st-kt': { departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', role: 'STAFF', entity: 'MIG' },
    'st-sx-mvn': { departmentCode: 'KHOI_SAN_XUAT_MES', role: 'STAFF', entity: 'MVN' },
    'st-hc': { departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', role: 'DEPT_HEAD', entity: 'MIG' },
    'st-extra': { departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', role: 'STAFF', entity: 'MIG', extraDeptUntil: { PHONG_MUA_HANG_KHO: Date.parse('2030-01-01T00:00:00Z') } },
    'st-bgd': { departmentCode: 'BAN_TONG_GIAM_DOC', role: 'STAFF', entity: 'MIG' },
    'st-off': { departmentCode: 'PHONG_MUA_HANG_KHO', role: 'STAFF', entity: 'MIG', status: 'DISABLED' },
    'st-cus': { departmentCode: 'PHONG_MUA_HANG_KHO', role: 'STAFF', entity: 'MIG', accountKind: 'CUSTOMER' }
  };

  try {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      for (const [uid, data] of Object.entries(users)) {
        await setDoc(doc(ctx.firestore(), 'erp_users', uid), { id: uid, fullName: uid, email: `${uid}@mig.com.vn`, status: 'ACTIVE', ...data });
      }
      await setDoc(doc(ctx.firestore(), 'erp_stock', 'it-MIG-R'), { kind: 'ITEM', id: 'it-MIG-R', entity: 'MIG', code: 'R', qty: 10, value: 100 });
      await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-stk-pr-1-1'), {
        id: 'apr-stk-pr-1-1', title: 'Đề nghị mua DN-2026-0001', status: 'Chờ phê duyệt', entity: 'MIG', requesterUid: 'st-mh',
        createdByUid: 'st-mh', sourceType: 'erp_stock', sourceId: 'pr-1', moduleCode: '08_MUA_HANG_GIA_CONG', kind: 'PURCHASE_REQUEST', routeTo: 'TRUONG_PHONG_MH'
      });
      await setDoc(doc(ctx.firestore(), 'erp_stock', 'it-MVN-R'), { kind: 'ITEM', id: 'it-MVN-R', entity: 'MVN', code: 'R', qty: 5, value: 50 });
    });
    const db = (uid: string) => testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();
    const itemsOf = (fs: ReturnType<typeof db>, entity: string) =>
      getDocs(query(collection(fs, 'erp_stock'), where('entity', '==', entity), where('kind', '==', 'ITEM')));

    // Đọc theo phòng, đúng pháp nhân.
    const mh = db('st-mh');
    await expectAllow('MH get MIG', getDoc(doc(mh, 'erp_stock', 'it-MIG-R')));
    const listed = await expectAllow('MH list MIG', itemsOf(mh, 'MIG'));
    assert.equal(listed.size, 1);
    await expectDeny('MH get MVN', getDoc(doc(mh, 'erp_stock', 'it-MVN-R')));
    await expectDeny('MH list MVN', itemsOf(mh, 'MVN'));
    await expectDeny('MH list không lọc pháp nhân', getDocs(query(collection(mh, 'erp_stock'), where('kind', '==', 'ITEM'))));
    await expectAllow('KT get', getDoc(doc(db('st-kt'), 'erp_stock', 'it-MIG-R')));
    await expectAllow('SX MVN list MVN', itemsOf(db('st-sx-mvn'), 'MVN'));
    await expectAllow('Kiêm nhiệm Mua hàng', itemsOf(db('st-extra'), 'MIG'));
    await expectAllow('Ban TGĐ list không lọc', getDocs(query(collection(db('st-bgd'), 'erp_stock'), where('kind', '==', 'ITEM'))));
    await expectDeny('Phòng khác (HCNS)', getDoc(doc(db('st-hc'), 'erp_stock', 'it-MIG-R')));
    await expectDeny('Tài khoản khóa', getDoc(doc(db('st-off'), 'erp_stock', 'it-MIG-R')));
    await expectDeny('Tài khoản khách', getDoc(doc(db('st-cus'), 'erp_stock', 'it-MIG-R')));
    await expectDeny('Chưa đăng nhập', getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'erp_stock', 'it-MIG-R')));

    // Báo cáo kế toán đọc phiếu kho theo trang (src/lib/stockLedgerFeed.ts): kế toán đúng pháp nhân đọc được, người khác thì không.
    const voucherPage = (fs: ReturnType<typeof db>, entity: string, after: string) =>
      getDocs(query(collection(fs, 'erp_stock'), where('entity', '==', entity), where('kind', '==', 'ITEM'), orderBy(documentId()), startAfter(after), limit(1000)));
    assert.equal((await expectAllow('KT đọc trang đầu', voucherPage(db('st-kt'), 'MIG', 'a'))).size, 1);
    assert.equal((await expectAllow('KT đọc trang sau', voucherPage(db('st-kt'), 'MIG', 'it-MIG-R'))).size, 0);
    await expectDeny('KT MIG đọc kho MVN theo trang', voucherPage(db('st-kt'), 'MVN', 'a'));
    await expectDeny('Phòng khác đọc theo trang', voucherPage(db('st-hc'), 'MIG', 'a'));

    // Không ai ghi trực tiếp, kể cả Ban TGĐ: số tồn chỉ đổi qua phiếu (hàm máy chủ).
    for (const uid of ['st-mh', 'st-kt', 'st-bgd']) {
      const fs = db(uid);
      await expectDeny(`${uid} sửa tay số tồn`, updateDoc(doc(fs, 'erp_stock', 'it-MIG-R'), { qty: 999 }));
      await expectDeny(`${uid} tạo phiếu`, setDoc(doc(fs, 'erp_stock', 'vc-x'), { kind: 'VOUCHER', entity: 'MIG' }));
      await expectDeny(`${uid} xóa`, deleteDoc(doc(fs, 'erp_stock', 'it-MIG-R')));
    }
    // Tờ trình đề nghị mua apr-stk- do máy chủ sở hữu: đọc được ở hàng chờ duyệt, không ai sửa / tạo trực tiếp.
    const head = db('st-hc');
    await expectAllow('Trưởng phòng đọc tờ trình', getDoc(doc(head, 'erp_approvals', 'apr-stk-pr-1-1')));
    await expectDeny('Trưởng phòng khác tự duyệt tờ trình đề nghị mua', updateDoc(doc(head, 'erp_approvals', 'apr-stk-pr-1-1'), {
      status: 'Đã phê duyệt', decisionComment: 'ok', approvedBy: 'st-hc', decidedByUid: 'st-hc', updatedAt: '2026-12-17T00:00:00.000Z'
    }));
    await expectDeny('Ban TGĐ cũng không duyệt trực tiếp (phải qua hàm máy chủ)', updateDoc(doc(db('st-bgd'), 'erp_approvals', 'apr-stk-pr-1-1'), {
      status: 'Đã phê duyệt', decisionComment: 'ok', updatedAt: '2026-12-17T00:00:00.000Z'
    }));
    await expectDeny('Nhân viên tự tạo tờ trình apr-stk-', setDoc(doc(mh, 'erp_approvals', 'apr-stk-pr-9-1'), {
      id: 'apr-stk-pr-9-1', title: 'Giả', status: 'Chờ phê duyệt', entity: 'MIG', requesterUid: 'st-mh', sourceType: 'erp_stock', sourceId: 'pr-9'
    }));
    console.log('stock.rules.test.ts: passed');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
