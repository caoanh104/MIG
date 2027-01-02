/**
 * Lưu đồ V10.03 VIII.1 / IX (đơn MIG), IX.1 / X (đơn R&D): hồ sơ sau giao hàng, đối chiếu công nợ, giảm trừ công nợ,
 * tạm ứng / quyết toán. Không thêm dòng rules nào: kiểm rằng rules HIỆN CÓ cho đúng người làm và chặn đúng người
 * (erp_ecn theo recordKind, erp_approvals nguồn erp_finance_entries, erp_finance_entries).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { buildCreditApproval, moveIssue, newAfterSaleIssue } from './src/utils/afterSale';
import { agingReport, buildReconciliationStatement, newReconciliationRecord, recordReconciliationResult } from './src/utils/receivables';
import {
  advanceStates,
  buildAdvanceCashOut,
  buildAdvanceRequest,
  buildSettlement,
  buildSettlementEntries,
  type AdvanceApproval
} from './src/utils/advances';

const rules = readFileSync('firestore.rules', 'utf8');

function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function staff(uid: string, departmentCode: string, entity: string, extra: Record<string, unknown> = {}) {
  return {
    id: uid,
    fullName: uid,
    email: `${uid}@mig.com.vn`,
    departmentCode,
    role: 'STAFF',
    roleCode: 'STAFF',
    accountKind: 'STAFF',
    entity,
    status: 'ACTIVE',
    customSubsystems: [],
    ...extra
  };
}

async function main() {
  const env = await initializeTestEnvironment({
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

  try {
    await env.clearFirestore();
    const db = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();
    const kd = db('ff-kd');
    const kdMvn = db('ff-kd-mvn');
    const kdHead = db('ff-kd-head');
    const kt = db('ff-kt');
    const ktt = db('ff-ktt');

    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      await setDoc(doc(root, 'erp_departments', 'dept-perm-tckt'), {
        id: 'dept-perm-tckt', code: 'PHONG_TAI_CHINH_KE_TOAN', name: 'Ke toan', allowedSubsystems: ['01_DIEU_HANH', '15_TAI_CHINH', 'KD08']
      });
      await setDoc(doc(root, 'erp_departments', 'dept-perm-kd'), {
        id: 'dept-perm-kd', code: 'PHONG_KINH_DOANH', name: 'Kinh doanh', allowedSubsystems: ['01_DIEU_HANH', 'KD08']
      });
      await setDoc(doc(root, 'erp_users', 'ff-kd'), staff('ff-kd', 'PHONG_KINH_DOANH', 'MIG'));
      await setDoc(doc(root, 'erp_users', 'ff-kd-mvn'), staff('ff-kd-mvn', 'PHONG_KINH_DOANH', 'MVN'));
      await setDoc(doc(root, 'erp_users', 'ff-kd-head'), staff('ff-kd-head', 'PHONG_KINH_DOANH', 'MIG', { role: 'DEPT_HEAD' }));
      await setDoc(doc(root, 'erp_users', 'ff-kt'), staff('ff-kt', 'PHONG_TAI_CHINH_KE_TOAN', 'MIG', { financeDuty: 'KE_TOAN_VIEN' }));
      await setDoc(doc(root, 'erp_users', 'ff-ktt'), staff('ff-ktt', 'PHONG_TAI_CHINH_KE_TOAN', 'MIG', { financeDuty: 'KE_TOAN_TRUONG' }));
    });

    const contract = { id: 'ff-ct-1', code: 'HD-FF-1', entity: 'MIG', partnerName: 'Khach FF' };

    // 1. Hồ sơ giao thiếu / hàng lỗi (erp_ecn, recordKind AFTERSALE_ISSUE)
    const issue = newAfterSaleIssue({
      draft: {
        issueType: 'DEFECT', lotId: 'ff-lot-1', shipmentId: '', quantity: 3, cause: 'Ba bo loi nguon khi lap dat',
        resolution: 'CREDIT_NOTE', creditAmount: 500000, warrantyTicketId: '', ncrId: ''
      },
      contract,
      planId: 'ff-plan-1',
      lot: { id: 'ff-lot-1', lotCode: 'L1', contractId: 'ff-ct-1' },
      maxCredit: 10_000_000,
      by: 'ff-kd',
      byUid: 'ff-kd',
      now: '2026-12-17T03:00:00.000Z'
    });
    assert.ok(issue.ok);
    if (!issue.ok) throw new Error('unreachable');
    const issueRef = (fs: ReturnType<typeof db>) => doc(fs, 'erp_ecn', issue.value.id);
    await expectDeny('KD MVN khong ghi ho so MIG', setDoc(issueRef(kdMvn), plain({ ...issue.value, requestedByUid: 'ff-kd-mvn', history: [{ ...issue.value.history[0], byUid: 'ff-kd-mvn' }] })));
    await expectAllow('KD MIG ghi nhan phat sinh sau giao hang', setDoc(issueRef(kd), plain(issue.value)));
    const moving = moveIssue(issue.value, 'IN_PROGRESS', { note: '', by: 'ff-kd', byUid: 'ff-kd' });
    assert.ok(moving.ok);
    if (!moving.ok) throw new Error('unreachable');
    await expectAllow('KD chuyen buoc xu ly (giu status DRAFT, history)', setDoc(issueRef(kd), plain(moving.value)));
    await expectDeny('KD khong tu duyet ho so ECN', updateDoc(issueRef(kd), { status: 'APPROVED' }));
    await expectDeny('KD MVN khong sua ho so MIG', updateDoc(issueRef(kdMvn), { issueState: 'CLOSED' }));

    // 2. Tờ trình giảm trừ công nợ: chỉ Kế toán trưởng / Ban TGĐ duyệt, số tiền và hợp đồng khóa sau khi duyệt
    const credit = buildCreditApproval({ issue: moving.value, requester: 'ff-kd', requesterUid: 'ff-kd', dept: 'Kinh doanh' });
    assert.ok(credit.ok);
    if (!credit.ok) throw new Error('unreachable');
    const creditRef = (fs: ReturnType<typeof db>) => doc(fs, 'erp_approvals', credit.value.id);
    await expectAllow('KD trinh giam tru cong no', setDoc(creditRef(kd), plain(credit.value)));
    const decision = (by: string) => ({
      status: 'Đã phê duyệt',
      approvedBy: by,
      approvedByUid: by,
      decidedByUid: by,
      approvedAt: '17/12/2026',
      updatedAt: '2026-12-17T05:00:00.000Z'
    });
    await expectDeny('KD khong tu duyet giam tru', updateDoc(creditRef(kd), decision('ff-kd')));
    await expectDeny('Truong phong KD khong duyet giam tru', updateDoc(creditRef(kdHead), decision('ff-kd-head')));
    await expectDeny('Ke toan vien khong duyet giam tru', updateDoc(creditRef(kt), decision('ff-kt')));
    await expectAllow('Ke toan truong duyet giam tru', updateDoc(creditRef(ktt), decision('ff-ktt')));
    await expectDeny('Khong doi so giam tru sau khi duyet', updateDoc(creditRef(kd), { amount: 9_000_000 }));
    await expectDeny('Khong doi hop dong sau khi duyet', updateDoc(creditRef(kd), { sourceId: 'arc:ff-ct-2:x' }));
    const creditSaved = (await getDoc(creditRef(ktt))).data();
    assert.equal(creditSaved?.amount, 500000);

    // 3. Biên bản đối chiếu công nợ (erp_ecn, recordKind AR_RECONCILIATION): KD và Kế toán ghi nhận
    const report = agingReport({
      asOf: '2026-12-17',
      contracts: [{ id: 'ff-ct-1', code: 'HD-FF-1', entity: 'MIG', partnerName: 'Khach FF', customerId: 'ff-cus', value: 5_000_000, paidAmount: 1_000_000, status: 'active' }],
      credits: [{ contractId: 'ff-ct-1', amount: 500000 }]
    });
    const statement = buildReconciliationStatement({ asOf: '2026-12-17', entity: 'MIG', customer: report.customers[0], contracts: [] });
    const rec = newReconciliationRecord({ statement, customerKey: 'ff-cus', contractIds: ['ff-ct-1'], entity: 'MIG', by: 'ff-kt', byUid: 'ff-kt' });
    assert.ok(rec.ok);
    if (!rec.ok) throw new Error('unreachable');
    assert.equal(rec.value.outstanding, 3_500_000);
    await expectAllow('Ke toan ghi nhan gui bien ban doi chieu', setDoc(doc(kt, 'erp_ecn', rec.value.id), plain(rec.value)));
    const confirmed = recordReconciliationResult(rec.value, { result: 'AGREED', customerSigner: 'KT Khach FF', note: '', by: 'ff-kd', byUid: 'ff-kd' });
    assert.ok(confirmed.ok);
    if (!confirmed.ok) throw new Error('unreachable');
    await expectAllow('KD ghi xac nhan cua khach', setDoc(doc(kd, 'erp_ecn', rec.value.id), plain(confirmed.value)));
    await expectDeny('KD MVN khong doc bien ban MIG', getDoc(doc(kdMvn, 'erp_ecn', rec.value.id)));

    // 4. Tạm ứng và quyết toán
    const request = buildAdvanceRequest({
      amount: 2_000_000, purpose: 'Tam ung di lap dat cong trinh', settleBy: '2026-12-31', entity: 'MIG', contract,
      planId: 'ff-plan-1', requester: 'ff-kd', requesterUid: 'ff-kd', dept: 'Kinh doanh', today: '2026-12-17'
    });
    assert.ok(request.ok);
    if (!request.ok) throw new Error('unreachable');
    const reqRef = (fs: ReturnType<typeof db>) => doc(fs, 'erp_approvals', request.value.id);
    await expectAllow('KD de nghi tam ung', setDoc(reqRef(kd), plain(request.value)));
    await expectDeny('KD khong tu duyet tam ung', updateDoc(reqRef(kd), decision('ff-kd')));
    await expectDeny('Ke toan vien khong duyet tam ung', updateDoc(reqRef(kt), decision('ff-kt')));
    await expectAllow('Ke toan truong duyet tam ung', updateDoc(reqRef(ktt), decision('ff-ktt')));
    await expectDeny('Khong doi so tam ung sau khi duyet', updateDoc(reqRef(kd), { amount: 50_000_000 }));

    const approved: AdvanceApproval = { ...request.value, status: 'Đã phê duyệt' };
    const payout = buildAdvanceCashOut({
      state: advanceStates([approved], [], '2026-12-17')[0], role: 'PAYOUT', method: 'Tiền mặt', bankAccountId: '', banks: [],
      today: '2026-12-17', todayVi: '17/12/2026'
    });
    assert.ok(payout.ok);
    if (!payout.ok) throw new Error('unreachable');
    await expectDeny('KD khong lap phieu chi tam ung', setDoc(doc(kd, 'erp_finance_entries', payout.value.id), plain(payout.value)));
    await expectAllow('Ke toan vien lap phieu chi tam ung cho duyet (No 141)', setDoc(doc(kt, 'erp_finance_entries', payout.value.id), plain(payout.value)));
    await expectDeny('Ke toan vien khong tu doi phieu chi sang da duyet', updateDoc(doc(kt, 'erp_finance_entries', payout.value.id), { status: 'APPROVED' }));
    await expectAllow('Ke toan truong duyet phieu chi tam ung', updateDoc(doc(ktt, 'erp_finance_entries', payout.value.id), { status: 'APPROVED', approvedBy: 'ff-ktt' }));

    const settlement = buildSettlement({
      request: approved,
      lines: [{ docNo: 'HD01', docDate: '2026-12-16', content: 'Ve xe', category: 'Vận hành & Triển khai', amount: 1_500_000 }],
      requester: 'ff-kd', requesterUid: 'ff-kd', dept: 'Kinh doanh'
    });
    assert.ok(settlement.ok);
    if (!settlement.ok) throw new Error('unreachable');
    const qtRef = (fs: ReturnType<typeof db>) => doc(fs, 'erp_approvals', settlement.value.id);
    await expectAllow('KD trinh quyet toan', setDoc(qtRef(kd), plain(settlement.value)));
    await expectAllow('Ke toan truong duyet quyet toan', updateDoc(qtRef(ktt), decision('ff-ktt')));

    const state = advanceStates(
      [approved, { ...settlement.value, status: 'Đã phê duyệt' }],
      [{ ...payout.value, status: 'APPROVED' }],
      '2026-12-17'
    )[0];
    assert.equal(state.stage, 'CHO_GHI_SO');
    const entries = buildSettlementEntries({ state, today: '2026-12-17', todayVi: '17/12/2026', approver: 'ff-ktt', refundNow: true });
    assert.ok(entries.ok);
    if (!entries.ok) throw new Error('unreachable');
    assert.equal(entries.value.length, 2);
    for (const entry of entries.value) {
      await expectDeny(`Ke toan vien khong ghi ${entry.advanceRole} da duyet`, setDoc(doc(kt, 'erp_finance_entries', entry.id), plain(entry)));
      await expectAllow(`Ke toan truong ghi ${entry.advanceRole} (Co 141)`, setDoc(doc(ktt, 'erp_finance_entries', entry.id), plain(entry)));
    }

    // 5. Hóa đơn đầu vào đã vào sổ: kế toán viên chỉ gắn thêm phiếu nhập; số dư đầu kỳ nhập sai thì sửa được tổng
    const ledger = (fs: ReturnType<typeof db>, id: string) => doc(fs, 'erp_finance_entries', id);
    const invoice = { kind: 'GOODS', series: 'C26TAA', number: '12', taxId: '0101234567', net: 10_000_000, tax: 1_000_000, total: 11_000_000, cancelled: false, receipts: [] };
    const posted = {
      id: 'gj-hdv-thu', kind: 'GENERAL_JOURNAL', purpose: 'INPUT_INVOICE', code: 'HDV-12', entryCode: 'HDV-12', entity: 'MIG', entryDate: '2026-12-16',
      sourceRef: '', amount: 1_000_000, status: 'PENDING', lines: [{ debitAccount: '1331', creditAccount: '331', amount: 1_000_000 }], inputInvoice: invoice
    };
    await expectAllow('Ke toan vien nhap hoa don dau vao', setDoc(ledger(kt, posted.id), posted));
    await expectAllow('Chua duyet thi ke toan vien sua duoc', updateDoc(ledger(kt, posted.id), { inputInvoice: { ...invoice, number: '13' } }));
    await expectAllow('Ke toan truong duyet hoa don', updateDoc(ledger(ktt, posted.id), { status: 'APPROVED', approvedBy: 'ff-ktt' }));
    const now = { ...invoice, number: '13' };
    await expectAllow('Da duyet: gan them phieu nhap', updateDoc(ledger(kt, posted.id), { inputInvoice: { ...now, receipts: [{ id: 'v1', code: 'PN-1', amount: 10_000_000 }] }, updatedAt: '2026-12-17T05:00:00.000Z' }));
    for (const patch of [{ cancelled: true }, { number: '14' }, { taxId: '0109999999' }, { tax: 0 }]) {
      await expectDeny(`Da duyet: khong sua ${Object.keys(patch)[0]}`, updateDoc(ledger(kt, posted.id), { inputInvoice: { ...now, ...patch } }));
    }
    await expectDeny('Da duyet: khong doi ngay', updateDoc(ledger(kt, posted.id), { entryDate: '2026-11-30' }));
    await expectDeny('Da duyet: khong doi loai', updateDoc(ledger(kt, posted.id), { purpose: 'MANUAL' }));
    await expectAllow('Ke toan truong huy ghi so', updateDoc(ledger(ktt, posted.id), { status: 'REJECTED', rejectReason: 'Nhap nham hoa don' }));

    const opening = (amount: number, status = 'PENDING') => ({ id: 'opening-balance-MIG', kind: 'OPENING_BALANCE', code: 'SDDK-MIG', entryCode: 'SDDK-MIG', entity: 'MIG', entryDate: '2026-12-31', amount, status, lines: [{ account: '1111', debit: amount, credit: 0 }] });
    await expectAllow('Ke toan vien nhap so du dau ky', setDoc(ledger(kt, 'opening-balance-MIG'), opening(100)));
    await expectAllow('Chua duyet: ke toan vien sua tong', setDoc(ledger(kt, 'opening-balance-MIG'), opening(120)));
    await expectAllow('Ke toan truong duyet so du', updateDoc(ledger(ktt, 'opening-balance-MIG'), { status: 'APPROVED' }));
    await expectDeny('Da duyet: ke toan vien khong sua tong', setDoc(ledger(kt, 'opening-balance-MIG'), opening(130)));
    await expectDeny('Da duyet: ke toan vien khong sua dong', updateDoc(ledger(kt, 'opening-balance-MIG'), { lines: [] }));
    await expectDeny('Da duyet: sua tong ma van de da duyet', setDoc(ledger(ktt, 'opening-balance-MIG'), opening(150, 'APPROVED')));
    await expectAllow('Da duyet: ke toan truong sua tong, quay ve cho duyet', setDoc(ledger(ktt, 'opening-balance-MIG'), opening(150)));
    await expectDeny('Chung tu khac van khoa so tien', updateDoc(ledger(ktt, posted.id), { amount: 5 }));
    await expectDeny('Khong doi chung tu khac thanh so du dau ky de sua tien', updateDoc(ledger(ktt, posted.id), { amount: 5, kind: 'OPENING_BALANCE', status: 'PENDING' }));

    // 6. Thẻ tài sản nằm chung sổ nhưng không phải chứng từ
    const card = { id: 'fa-MIG-MAY01-x', kind: 'FIXED_ASSET', code: 'MAY01', entryCode: 'MAY01', entity: 'MIG', amount: 0, status: 'PENDING', originalCost: 36_000_000, months: 36 };
    await expectAllow('Ke toan vien lap the tai san', setDoc(ledger(kt, card.id), card));
    await expectAllow('Ke toan vien sua the tai san', updateDoc(ledger(kt, card.id), { months: 48 }));
    await expectDeny('The tai san khong mang so tien', setDoc(ledger(kt, 'fa-MIG-MAY02-x'), { ...card, id: 'fa-MIG-MAY02-x', amount: 5_000_000 }));
    await expectDeny('Phieu chi khong dung ma the tai san', setDoc(ledger(kt, 'fa-MIG-PC-x'), { ...card, id: 'fa-MIG-PC-x', kind: '', voucherKind: 'PHIEU_CHI' }));
    await expectDeny('The tai san phai dung ma the', setDoc(ledger(kt, 'exp-the'), { ...card, id: 'exp-the' }));
    const voucher = { id: 'exp-thu-1', code: 'PC-1', entryCode: 'PC-1', entity: 'MIG', amount: 700_000, status: 'PENDING', voucherKind: 'PHIEU_CHI' };
    await expectAllow('Ke toan vien lap phieu chi', setDoc(ledger(kt, voucher.id), voucher));
    await expectAllow('Ke toan truong duyet phieu chi', updateDoc(ledger(ktt, voucher.id), { status: 'APPROVED' }));
    await expectAllow('Da duyet, chua dinh khoan: ke toan vien dinh khoan duoc', updateDoc(ledger(kt, voucher.id), { debitAccount: '6428', creditAccount: '1111', entryDate: '2026-12-17' }));
    for (const patch of [{ voucherKind: 'FIXED_ASSET' }, { kind: 'FIXED_ASSET' }, { kind: 'E_INVOICE' }, { kind: 'INPUT_INVOICE' }, { voucherKind: 'PHIEU_THU' }]) {
      await expectDeny(`Phieu chi da duyet khong doi loai thanh ${Object.values(patch)[0]}`, updateDoc(ledger(kt, voucher.id), patch));
    }

    await env.withSecurityRulesDisabled(async (setup) => {
      await setDoc(doc(setup.firestore(), 'erp_finance_entries', 'exp-cu'), { id: 'exp-cu', code: 'PC-0', entryCode: 'PC-0', entity: 'MIG', amount: 300_000, status: 'PAID' });
    });
    await expectDeny('Phieu da chi khong doi loai', updateDoc(ledger(kt, 'exp-cu'), { kind: 'E_INVOICE' }));
    await expectDeny('Phieu da chi khong thanh danh muc', updateDoc(ledger(kt, 'exp-cu'), { voucherKind: 'BANK_CATALOGUE' }));
    await expectAllow('Phieu cu chua ghi loai: dinh khoan duoc', updateDoc(ledger(kt, 'exp-cu'), { voucherKind: 'PHIEU_CHI', debitAccount: '6428', creditAccount: '1111' }));

    console.log('financeFlow.rules.test.ts: passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
