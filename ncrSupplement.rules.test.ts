/**
 * Biên bản NCR cũ vẫn sửa được, và trường bổ sung không bị rules chặn.
 * Chạy trong firebase emulators:exec cùng firestore.rules.test.ts. Không ghi production.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

const NOW = '2026-12-01T02:00:00.000Z';

async function main() {
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /match \/erp_ncr\/\{docId\}/);
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules, host: '127.0.0.1', port: 8080 }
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
  const history = [{ at: NOW, by: 'QA', byUid: 'qa-ncr', from: '', to: 'OPEN', comment: 'Mở biên bản NCR' }];
  const base = {
    code: 'NCR-CU',
    title: 'Hàng lỗi',
    description: 'Biên bản cũ',
    status: 'OPEN',
    entity: 'MIG',
    ownerName: '',
    ownerUid: '',
    rootCause: '',
    correctiveAction: '',
    requestedBy: 'QA',
    requestedByUid: 'qa-ncr',
    history,
    updatedAt: NOW
  };

  try {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'qa-ncr'), {
        id: 'qa-ncr',
        fullName: 'QA',
        email: 'qa-ncr@mig.com.vn',
        departmentCode: 'PHONG_QA_QC',
        role: 'STAFF',
        entity: 'MIG',
        status: 'ACTIVE'
      });
      await setDoc(doc(db, 'erp_users', 'mvn-ncr'), {
        id: 'mvn-ncr',
        fullName: 'MVN',
        email: 'mvn-ncr@mig.com.vn',
        departmentCode: 'PHONG_QA_QC',
        role: 'STAFF',
        entity: 'MVN',
        status: 'ACTIVE'
      });
      await setDoc(doc(db, 'erp_ncr', 'ncr-old'), { id: 'ncr-old', ...base });
      await setDoc(doc(db, 'erp_ncr', 'ncr-closed'), { id: 'ncr-closed', ...base, code: 'NCR-DONG', status: 'CLOSED' });
    });

    const qa = testEnv.authenticatedContext('qa-ncr', { email: 'qa-ncr@mig.com.vn', email_verified: true }).firestore();
    const mvn = testEnv.authenticatedContext('mvn-ncr', { email: 'mvn-ncr@mig.com.vn', email_verified: true }).firestore();

    await expectAllow(
      'old NCR without new fields still updates',
      updateDoc(doc(qa, 'erp_ncr', 'ncr-old'), {
        ...base,
        id: 'ncr-old',
        ownerName: 'Người phụ trách',
        rootCause: 'Nhà cung cấp',
        correctiveAction: 'Đổi lô'
      })
    );
    await expectAllow(
      'new NCR fields are accepted',
      updateDoc(doc(qa, 'erp_ncr', 'ncr-old'), {
        ...base,
        id: 'ncr-old',
        ownerName: 'Người phụ trách',
        rootCause: 'Nhà cung cấp',
        correctiveAction: 'Đổi lô',
        issuedOn: '2026-12-01',
        productCode: 'MIG-4G-C8i',
        productName: 'Thiết bị',
        supplierName: 'Công ty A',
        processDays: 7,
        processDueOn: '2026-12-08',
        buyerUid: 'buyer-1',
        buyerName: 'Nguyễn Mua',
        purchasingHeads: [{ uid: 'head-1', name: 'Phạm Thị Lan' }],
        defectFiles: [{
          id: 'file12345678',
          name: 'loi.png',
          storagePath: 'mig-ncr/MIG/ncr-old/qa-ncr/file12345678',
          contentType: 'image/png',
          size: 1200,
          kind: 'image',
          uploadedAt: NOW
        }]
      })
    );
    await expectAllow(
      'close workflow edge is unchanged',
      updateDoc(doc(qa, 'erp_ncr', 'ncr-old'), {
        ...base,
        id: 'ncr-old',
        status: 'IN_PROGRESS',
        history: [...history, { at: NOW, by: 'QA', byUid: 'qa-ncr', from: 'OPEN', to: 'IN_PROGRESS', comment: 'Bắt đầu xử lý' }]
      })
    );
    await expectDeny('closed NCR stays locked', updateDoc(doc(qa, 'erp_ncr', 'ncr-closed'), { ...base, id: 'ncr-closed', status: 'CLOSED', supplierName: 'Đổi' }));
    await expectDeny('other entity cannot update', updateDoc(doc(mvn, 'erp_ncr', 'ncr-old'), { ...base, id: 'ncr-old', supplierName: 'MVN' }));
    await expectAllow(
      'create still accepts the supplement',
      setDoc(doc(qa, 'erp_ncr', 'ncr-new-gy'), {
        id: 'ncr-new-gy',
        ...base,
        code: 'NCR-MOI',
        title: 'Biên bản mới',
        description: 'Có mã sản phẩm',
        stage: 'IPQC',
        issuedOn: '2026-12-01',
        productCode: 'MIG-4G-C8i',
        supplierName: 'Công ty B',
        requestedByUid: 'qa-ncr',
        history: [{ at: NOW, by: 'QA', byUid: 'qa-ncr', from: '', to: 'OPEN', comment: 'Mở biên bản NCR' }]
      })
    );
    console.log('ncrSupplement.rules.test.ts: passed');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
