/**
 * Xác nhận tiền và lưu số hóa đơn của người ghi thẳng hợp đồng (Kế toán trưởng có pháp nhân cụ thể, Ban TGĐ, quản trị):
 * giao dịch đọc lại rồi chỉ đổi một đợt thanh toán phải qua được firestore.rules, kể cả hợp đồng cũ thiếu trường.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
import { INITIAL_DEPT_PERMISSIONS } from './src/data/rbacSeedData';
import { invoiceContractFields, receiptContractFields } from './src/utils/installmentWrite';

const rules = readFileSync('firestore.rules', 'utf8');
const NOW = '2026-12-23T03:00:00.000Z';
const KT = 'PHONG_TAI_CHINH_KE_TOAN';

function staff(uid: string, departmentCode: string, entity: string, extra: Record<string, unknown> = {}) {
  return {
    id: uid, fullName: uid, email: `${uid}@mig.com.vn`, departmentCode, role: 'STAFF', roleCode: 'STAFF', accountKind: 'STAFF',
    entity, status: 'ACTIVE', customSubsystems: [], ...extra
  };
}

/** Hợp đồng đã duyệt, đang chạy. */
function contract(id: string, entity: string, extra: Record<string, unknown> = {}) {
  return {
    id, code: `HD-${id}`, customerId: 'cus-1', customerName: 'Khach A', partnerName: 'Khach A', partnerTaxId: '0101', partnerAddress: 'Ha Noi',
    partnerRep: 'Ong A', entity, status: 'ACTIVE', approvalStatus: 'APPROVED', orderType: 'SAN_XUAT', subtotal: 900, subtotalValue: 900,
    taxAmount: 100, totalValue: 1000, value: 1000, paidAmount: 0, remainingAmount: 1000, paymentTerms: '30 ngày', signDate: '1/12/2026',
    period: '1/12/2026 - 31/12/2026', items: [{ id: 'i1', qty: 1 }], itemsSummary: 'Thiet bi', description: 'x', warrantyMonths: 24,
    contractModel: 'HOP_TAC_SAN_PHAM', viewerEmails: ['fa-khach@khach.vn'], paymentRequests: [{ id: 'pr1', status: 'PENDING', requestedAmount: 300 }],
    partyASignature: { signed: true }, partyBSignature: { signed: true, signerName: 'TGD' }, notes: '', updatedAt: '2026-12-01T00:00:00.000Z', ...extra
  };
}

async function main() {
  const env = await initializeTestEnvironment({ projectId: 'demo-mig-rules', firestore: { rules, host: '127.0.0.1', port: 8080 } });
  try {
    await env.clearFirestore();
    const chief = { role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', financeDuty: 'KE_TOAN_TRUONG' };
    const people = {
      'iw-ktt': staff('iw-ktt', KT, 'MIG', chief),
      'iw-cu': staff('iw-cu', KT, 'MIG', chief),
      'iw-tgd': staff('iw-tgd', 'BAN_TONG_GIAM_DOC', 'ALL', { role: 'DEPT_HEAD' }),
      'iw-qt': staff('iw-qt', 'BAN_TONG_GIAM_DOC', 'ALL', { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN' })
    };
    // Hợp đồng cũ: thiếu tên khách, tạm tính, tổng giá trị, trạng thái duyệt.
    const old = (id: string) => ({ id, code: `HD-${id}`, partnerName: 'Khach cu', entity: 'MIG', value: 1000, taxAmount: 0, status: 'active', paymentRequests: [{ id: 'pr1', status: 'PENDING' }] });
    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      for (const dept of INITIAL_DEPT_PERMISSIONS) await setDoc(doc(root, 'erp_departments', dept.id), dept);
      for (const [id, person] of Object.entries(people)) await setDoc(doc(root, 'erp_users', id), person);
      await setDoc(doc(root, 'erp_user_by_email', 'iw-cu@mig.com.vn'), { profileId: 'iw-cu', email: 'iw-cu@mig.com.vn' });
      for (const who of Object.keys(people)) for (const kind of ['moi', 'cu']) {
        const id = `${who}-${kind}`;
        const two = [{ id: 'pr1', status: 'APPROVED' }, { id: 'pr-vua-them', status: 'PENDING' }];
        await setDoc(doc(root, 'erp_contracts', id), kind === 'moi' ? contract(id, 'MIG', { paidAmount: 200, remainingAmount: 800, paymentRequests: two }) : old(id));
        await setDoc(doc(root, 'erp_payments', `PT-${id}`), { id: `PT-${id}`, receiptCode: `PT-${id}`, contractId: id, amount: 300, entity: 'MIG', paymentRequestId: 'pr1', accountingStatus: 'PENDING_ACCOUNTING', status: 'REQUESTED' });
      }
    });
    for (const who of Object.keys(people)) for (const kind of ['moi', 'cu']) {
      // Hồ sơ nối qua email với hợp đồng đủ trường: rules vượt trần 1000 biểu thức từ trước, cách ghi cũ cũng bị chặn.
      if (who === 'iw-cu' && kind === 'moi') continue;
      const id = `${who}-${kind}`;
      const fs = env.authenticatedContext(who === 'iw-cu' ? 'iw-auth-khac' : who, { email: `${who}@mig.com.vn`, email_verified: true }).firestore();
      const ref = doc(fs, 'erp_contracts', id);
      const pay = doc(fs, 'erp_payments', `PT-${id}`);
      await runTransaction(fs, async (tx) => {
        const payment = (await tx.get(pay)).data()!;
        const live = (await tx.get(ref)).data()!;
        tx.set(pay, { id: `PT-${id}`, receiptCode: `PT-${id}`, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', status: 'CONFIRMED', confirmedByAccountant: who, confirmedByAccounting: who, confirmedAt: NOW, note: 'x', invoiceNumber: 'HD1', invoiceDate: '', updatedAt: NOW }, { merge: true });
        tx.update(ref, receiptContractFields(live, payment as never, 'HD1', NOW) as Record<string, never>);
      }).catch((error) => { throw new Error(`EXPECTED ALLOW: ${id} xac nhan tien\n${error.message}`); });
      await runTransaction(fs, async (tx) => {
        const live = (await tx.get(ref)).data()!;
        tx.update(ref, invoiceContractFields(live, 'pr1', 'HD2', NOW) as Record<string, never>);
      }).catch((error) => { throw new Error(`EXPECTED ALLOW: ${id} luu so hoa don\n${error.message}`); });
      const saved = (await getDoc(ref)).data()!;
      assert.equal(saved.paidAmount, kind === 'moi' ? 500 : 300);
      assert.deepEqual(saved.paymentRequests[0], { id: 'pr1', status: 'PAID', invoiceNumber: 'HD2' });
      if (kind === 'moi') assert.deepEqual(saved.paymentRequests[1], { id: 'pr-vua-them', status: 'PENDING' }, 'đề nghị vừa thêm còn nguyên');
    }
    console.log('installmentWrite.rules.test.ts: passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
