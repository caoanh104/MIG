/**
 * GY-0025: cả phòng Tài chính - Kế toán có hồ sơ pháp nhân ALL ("Mọi công ty").
 * Kiểm họ làm được việc thu, chi, xác nhận, duyệt, sổ cái, tạm ứng; và không vì thế mà sửa được nội dung hợp đồng, báo giá.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { cataloguePayload } from './src/accounting/bankCatalogue';
import { addSubAccount, chartCataloguePayload } from './src/accounting/chartCatalogue';
import { advanceStates, buildAdvanceCashOut, buildAdvanceRequest, buildSettlement, buildSettlementEntries, type AdvanceApproval } from './src/utils/advances';
import { buildApprovalRequest } from './src/utils/approvals';
import { contractCollectionWrite } from './src/utils/contractCollection';

const rules = readFileSync('firestore.rules', 'utf8');
const NOW = '2026-12-22T03:00:00.000Z';
const KT = 'PHONG_TAI_CHINH_KE_TOAN';

function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function staff(uid: string, departmentCode: string, entity: string, extra: Record<string, unknown> = {}) {
  return {
    id: uid, fullName: uid, email: `${uid}@mig.com.vn`, departmentCode, role: 'STAFF', roleCode: 'STAFF', accountKind: 'STAFF',
    entity, status: 'ACTIVE', customSubsystems: [], ...extra
  };
}

/** Hợp đồng thật có nhiều trường, đã duyệt và đang chạy: ca nặng nhất của rules. */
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
  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      if ((error as { code?: string }).code === 'permission-denied') return;
      throw error;
    }
    throw new Error(`EXPECTED DENY: ${name}`);
  };
  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      throw new Error(`EXPECTED ALLOW: ${name}\n${error instanceof Error ? error.message : String(error)}`);
    }
  };

  try {
    await env.clearFirestore();
    const db = (uid: string, email = `${uid}@mig.com.vn`) => env.authenticatedContext(uid, { email, email_verified: true }).firestore();
    type Db = ReturnType<typeof db>;
    const ktt = db('fa-ktt');
    const legacy = db('fa-auth-khac', 'fa-cu@mig.com.vn');
    const head = db('fa-tp');
    const kt = db('fa-kt');

    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      await setDoc(doc(root, 'erp_departments', 'dept-perm-tckt'), { id: 'dept-perm-tckt', code: KT, name: 'Ke toan', allowedSubsystems: ['01_DIEU_HANH', '15_TAI_CHINH', 'KD06', 'KD08'] });
      const chief = { role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', financeDuty: 'KE_TOAN_TRUONG' };
      await setDoc(doc(root, 'erp_users', 'fa-ktt'), staff('fa-ktt', KT, 'ALL', chief));
      // Hồ sơ cũ nối qua email, uid đăng nhập khác id hồ sơ: đường tốn phép tính nhất.
      await setDoc(doc(root, 'erp_users', 'fa-cu'), staff('fa-cu', KT, 'ALL', chief));
      await setDoc(doc(root, 'erp_user_by_email', 'fa-cu@mig.com.vn'), { profileId: 'fa-cu', email: 'fa-cu@mig.com.vn' });
      await setDoc(doc(root, 'erp_users', 'fa-tp'), staff('fa-tp', KT, 'ALL', { role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', financeDuty: 'KE_TOAN_VIEN' }));
      await setDoc(doc(root, 'erp_users', 'fa-kt'), staff('fa-kt', KT, 'ALL', { financeDuty: 'KE_TOAN_VIEN' }));
      await setDoc(doc(root, 'erp_users', 'fa-khoa'), staff('fa-khoa', KT, 'ALL', { ...chief, status: 'LOCKED' }));
      await setDoc(doc(root, 'erp_users', 'fa-kd'), staff('fa-kd', 'PHONG_KINH_DOANH', 'ALL', { role: 'DEPT_HEAD', financeDuty: 'KE_TOAN_TRUONG' }));
      await setDoc(doc(root, 'erp_users', 'fa-mvn'), staff('fa-mvn', KT, 'MVN', chief));
      for (const entity of ['MIG', 'MVN', 'MSG']) await setDoc(doc(root, 'erp_contracts', `fa-${entity}`), contract(`fa-${entity}`, entity));
      for (const id of ['fa-cu', 'fa-xn', 'fa-pr', 'fa-ko']) await setDoc(doc(root, 'erp_contracts', id), contract(id, 'MIG'));
      await setDoc(doc(root, 'erp_quotes', 'fa-q'), { id: 'fa-q', code: 'BG-1', customerName: 'Khach A', entity: 'MIG', status: 'DRAFT', subtotal: 1, taxAmount: 0, totalAmount: 1 });
      await setDoc(doc(root, 'erp_approvals', 'fa-apr'), plain(buildApprovalRequest({ id: 'fa-apr', title: 'Phieu chi', dept: 'Ke toan', requester: 'fa-kt', requesterUid: 'fa-kt', entity: 'MIG', sourceType: 'erp_finance_entries', sourceId: 'exp-fa-1', moduleCode: '15_TAI_CHINH' })));
    });

    const payment = (code: string, entity: string, contractId: string, extra: Record<string, unknown> = {}) => ({
      id: code, code, receiptCode: code, date: '22/12/2026', contractId, contractCode: `HD-${contractId}`, partnerName: 'Khach A', amount: 400,
      method: 'Chuyển khoản Ngân hàng', note: 'Thu tien', collector: 'KTT', entity, updatedAt: NOW, ...extra
    });
    const attested = { accountingStatus: 'CONFIRMED_BY_ACCOUNTING', confirmedByAccountant: 'KTT', confirmedAt: '22/12/2026' };
    const pending = { accountingStatus: 'PENDING_ACCOUNTING' };
    /** Đúng những gì ERPContext ghi: phiếu thu và phần thu tiền của hợp đồng trong một lần. */
    const collect = async (fs: Db, contractId: string, next: Record<string, unknown>, pay?: Record<string, unknown>) => {
      const ref = doc(fs, 'erp_contracts', contractId);
      const stored = (await getDoc(ref)).data()!;
      const batch = writeBatch(fs);
      if (pay) batch.set(doc(fs, 'erp_payments', String(pay.id)), pay, { merge: true });
      batch.set(ref, plain(contractCollectionWrite({ ...stored, ...next, updatedAt: NOW } as never, contractId, stored)), { merge: true });
      await batch.commit();
    };

    // 1. Lập phiếu thu đã xác nhận, ở cả ba pháp nhân
    for (const entity of ['MIG', 'MVN', 'MSG']) {
      await expectAllow(`KTT ALL lap phieu thu ${entity}`, collect(ktt, `fa-${entity}`, { paidAmount: 400 }, payment(`PT-fa-${entity}`, entity, `fa-${entity}`, attested)));
    }
    assert.equal((await getDoc(doc(ktt, 'erp_contracts', 'fa-MIG'))).data()?.remainingAmount, 600);
    await expectAllow('KTT ALL ho so cu noi email', collect(legacy, 'fa-cu', { paidAmount: 1000, status: 'completed' }, payment('PT-fa-cu', 'MIG', 'fa-cu', attested)));

    await expectAllow('KTT dung phap nhan van thu tien duoc', collect(db('fa-mvn'), 'fa-MVN', { paidAmount: 500 }, payment('PT-fa-mvn2', 'MVN', 'fa-MVN', attested)));

    // 2. Kế toán viên, trưởng phòng chưa gắn chức danh: lập phiếu chờ, không tự xác nhận
    for (const [name, fs] of [['ke toan vien', kt], ['truong phong', head]] as const) {
      const code = `PT-fa-${name.replace(/ /g, '')}`;
      await expectAllow(`${name} ALL lap phieu thu cho`, setDoc(doc(fs, 'erp_payments', code), payment(code, 'MIG', 'fa-xn', pending)));
      await expectDeny(`${name} ALL khong tu xac nhan`, updateDoc(doc(fs, 'erp_payments', code), attested));
      await expectDeny(`${name} ALL khong cong tien vao hop dong`, collect(fs, 'fa-xn', { paidAmount: 400 }));
      await expectDeny(`${name} ALL khong doi trang thai hop dong`, collect(fs, 'fa-xn', { status: 'completed' }));
    }

    // 3. Kế toán trưởng xác nhận phiếu chờ, nhập hóa đơn, từ chối
    await expectAllow('KTT ALL xac nhan phieu cho', collect(ktt, 'fa-xn', { paidAmount: 400, paymentRequests: [{ id: 'pr1', status: 'PAID', requestedAmount: 300, invoiceNumber: 'HD1' }] },
      { ...payment('PT-fa-ketoanvien', 'MIG', 'fa-xn'), ...attested, status: 'CONFIRMED', confirmedByAccounting: 'KTT', invoiceNumber: 'HD1', invoiceDate: '22/12/2026' }));
    await expectAllow('KTT ALL sua so hoa don', updateDoc(doc(ktt, 'erp_payments', 'PT-fa-ketoanvien'), { invoiceNumber: 'HD2', updatedAt: NOW }));
    await expectAllow('KTT ALL ghi hoa don vao dot thanh toan', collect(ktt, 'fa-xn', { paymentRequests: [{ id: 'pr1', status: 'PAID', requestedAmount: 300, invoiceNumber: 'HD2' }] }));
    await expectAllow('KTT ALL tu choi phieu cho', updateDoc(doc(ktt, 'erp_payments', 'PT-fa-truongphong'), { accountingStatus: 'REJECTED', status: 'REJECTED', rejectReason: 'Chua thay tien', updatedAt: NOW }));
    await expectAllow('KTT ALL duyet de nghi thanh toan', collect(ktt, 'fa-pr', { paymentRequests: [{ id: 'pr1', status: 'APPROVED', requestedAmount: 300 }] }));

    // 4. Không mở thêm gì khác trên hợp đồng, báo giá
    const target = (fs: Db) => doc(fs, 'erp_contracts', 'fa-ko');
    for (const [name, patch] of Object.entries({
      'gia tri': { value: 1, totalValue: 1 },
      'gia tri kem thu tien': { paidAmount: 400, remainingAmount: 1, totalValue: 401 },
      'khach hang': { customerName: 'Khac' },
      'dieu khoan': { paymentTerms: '90 ngày' },
      'ghi chu': { notes: 'x' },
      'trang thai duyet': { approvalStatus: 'PENDING' },
      'trang thai tuy y': { status: 'CANCELLED' },
      'phap nhan': { entity: 'MVN' },
      'con dau': { partyBSignature: { signed: false } },
      'email khach': { viewerEmails: ['la@khach.vn'] },
      'so am': { paidAmount: -1 },
      'so chu': { paidAmount: '400' }
    })) {
      await expectDeny(`KTT ALL khong sua hop dong: ${name}`, updateDoc(target(ktt), { ...patch, updatedAt: NOW }));
    }
    await expectDeny('KTT ALL khong lap hop dong', setDoc(doc(ktt, 'erp_contracts', 'fa-moi'), contract('fa-moi', 'MIG', { status: 'pending', approvalStatus: 'PENDING', partyBSignature: null })));
    await expectDeny('KTT ALL khong xoa hop dong', deleteDoc(target(ktt)));
    await expectDeny('KTT ALL khong sua bao gia', updateDoc(doc(ktt, 'erp_quotes', 'fa-q'), { status: 'APPROVED', updatedAt: NOW }));
    await expectDeny('KTT ALL khong cham bao gia du chi doi updatedAt', updateDoc(doc(ktt, 'erp_quotes', 'fa-q'), { updatedAt: NOW }));
    const money = { paidAmount: 400, remainingAmount: 600, updatedAt: NOW };
    await expectDeny('Phong khac ALL khong ghi thu tien', updateDoc(target(db('fa-kd')), money));
    await expectDeny('Ke toan bi khoa khong ghi thu tien', updateDoc(target(db('fa-khoa')), money));
    await expectDeny('KTT MVN khong ghi hop dong MIG', updateDoc(target(db('fa-mvn')), money));
    await expectDeny('Khach hang khong ghi thu tien', updateDoc(target(db('fa-khach', 'fa-khach@khach.vn')), money));
    await expectDeny('Nguoi la khong ghi thu tien', updateDoc(target(env.unauthenticatedContext().firestore() as unknown as Db), money));

    // 5. Phiếu chi, định khoản phiếu thu, sổ cái, danh mục
    const entry = (id: string, extra: Record<string, unknown> = {}) => ({
      id, code: id, entryCode: id, date: '22/12/2026', entryDate: '2026-12-22', amount: 100, status: 'PENDING', entity: 'MIG', voucherKind: 'PHIEU_CHI',
      method: 'Chuyển khoản Ngân hàng', debitAccount: '331', creditAccount: '11211', bankAccountId: 'coa-MIG-11211', currency: 'VND', exchangeRate: 1, originalAmount: 100, updatedAt: NOW, ...extra
    });
    const fin = (fs: Db, id: string) => doc(fs, 'erp_finance_entries', id);
    for (const [index, fs] of [kt, head, ktt].entries()) {
      const id = `exp-fa-${index + 1}`;
      await expectAllow(`Ke toan ALL ${index} lap phieu chi`, setDoc(fin(fs, id), entry(id)));
      await expectAllow(`Ke toan ALL ${index} trinh duyet`, setDoc(doc(fs, 'erp_approvals', `apr-${id}`), plain(buildApprovalRequest({ id: `apr-${id}`, title: 'x', dept: 'KT', requester: 'x', requesterUid: ['fa-kt', 'fa-tp', 'fa-ktt'][index], entity: 'MIG', sourceType: 'erp_finance_entries', sourceId: id, moduleCode: '15_TAI_CHINH' }))));
      await expectAllow(`Ke toan ALL ${index} dinh khoan lai`, updateDoc(fin(fs, id), { creditAccount: '1121', updatedAt: NOW }));
      await expectAllow(`Ke toan ALL ${index} ghi dong phieu thu`, setDoc(fin(fs, `ptj-fa-${index}`), entry(`ptj-fa-${index}`, { voucherKind: 'PHIEU_THU', debitAccount: '11211', creditAccount: '131' })));
      await expectAllow(`Ke toan ALL ${index} luu danh muc ngan hang`, setDoc(fin(fs, 'bank-catalogue-MVN'), cataloguePayload('MVN', [])));
      await expectAllow(`Ke toan ALL ${index} doc so`, getDocs(collection(fs, 'erp_finance_entries')));
      await expectAllow(`Ke toan ALL ${index} doc phieu thu`, getDocs(collection(fs, 'erp_payments')));
    }
    const decision = (by: string) => ({ status: 'Đã phê duyệt', approvedBy: by, approvedByUid: by, decidedByUid: by, approvedAt: '22/12/2026', approverEntity: 'ALL', approverDept: KT, updatedAt: NOW });
    await expectDeny('Ke toan vien ALL khong duyet phieu chi', updateDoc(doc(kt, 'erp_approvals', 'apr-exp-fa-2'), decision('fa-kt')));
    await expectDeny('Truong phong ALL chua la KTT khong duyet phieu chi', updateDoc(doc(head, 'erp_approvals', 'apr-exp-fa-1'), decision('fa-tp')));
    await expectAllow('KTT ALL duyet to trinh phieu chi', updateDoc(doc(ktt, 'erp_approvals', 'apr-exp-fa-1'), decision('fa-ktt')));
    await expectAllow('KTT ALL duyet phieu chi', updateDoc(fin(ktt, 'exp-fa-1'), { status: 'APPROVED', approvedBy: 'fa-ktt', updatedAt: NOW }));
    await expectDeny('Ke toan vien ALL khong duyet phieu chi tren so', updateDoc(fin(kt, 'exp-fa-2'), { status: 'APPROVED' }));
    const chart = addSubAccount([], { code: '11211', name: 'Techcombank 19038705262622', parent: '1121' }, { at: NOW, by: 'KTT' });
    assert.ok(chart.ok);
    for (const entity of ['MIG', 'MVN', 'MSG'] as const) {
      await expectAllow(`KTT ALL luu he thong tai khoan ${entity}`, setDoc(fin(ktt, `chart-catalogue-${entity}`), chartCataloguePayload(entity, chart.rows)));
    }
    await expectDeny('Ke toan vien ALL khong sua he thong tai khoan', setDoc(fin(kt, 'chart-catalogue-MIG'), chartCataloguePayload('MIG', [])));
    for (const [id, kind] of [['gj-fa', 'GENERAL_JOURNAL'], ['opening-balance-MIG', 'OPENING_BALANCE']]) {
      await expectAllow(`Ke toan vien ALL lap ${kind}`, setDoc(fin(kt, id), entry(id, { kind, lines: [] })));
      await expectAllow(`KTT ALL duyet ${kind}`, updateDoc(fin(ktt, id), { status: 'APPROVED', updatedAt: NOW }));
    }
    await expectAllow('KTT ALL ghi hoa hong tu dong', setDoc(doc(ktt, 'erp_commissions', 'com-fa'), { id: 'com-fa', code: 'HH-1', commissionAmount: 1, beneficiaryUid: 'fa-ktt', status: 'PENDING_APPROVAL', entity: 'MIG' }));

    // 6. Tạm ứng
    const request = buildAdvanceRequest({ amount: 2_000_000, purpose: 'Di lap dat', settleBy: '2026-12-31', entity: 'MIG', contract: { id: 'fa-MIG', code: 'HD-fa-MIG', entity: 'MIG', partnerName: 'Khach A' } as never, planId: '', requester: 'fa-kt', requesterUid: 'fa-kt', dept: 'KT', today: '2026-12-22' });
    assert.ok(request.ok);
    const adv = (fs: Db) => doc(fs, 'erp_approvals', request.value.id);
    await expectAllow('Ke toan vien ALL de nghi tam ung', setDoc(adv(kt), plain(request.value)));
    await expectAllow('KTT ALL duyet tam ung', updateDoc(adv(ktt), decision('fa-ktt')));
    const approved: AdvanceApproval = { ...request.value, status: 'Đã phê duyệt' };
    const payout = buildAdvanceCashOut({ state: advanceStates([approved], [], '2026-12-22')[0], role: 'PAYOUT', method: 'Tiền mặt', bankAccountId: '', banks: [], today: '2026-12-22', todayVi: '22/12/2026' });
    assert.ok(payout.ok);
    await expectAllow('Ke toan vien ALL lap phieu chi tam ung', setDoc(fin(kt, payout.value.id), plain({ ...payout.value, entryCode: payout.value.code })));
    const paid = { ...payout.value, status: 'APPROVED' as const };
    const settlement = buildSettlement({
      request: approved,
      lines: [{ docNo: 'HD01', docDate: '2026-12-22', content: 'Ve xe', category: 'Vận hành & Triển khai', amount: 1_500_000 }],
      requester: 'fa-kt', requesterUid: 'fa-kt', dept: 'KT'
    });
    assert.ok(settlement.ok, settlement.ok ? '' : settlement.message);
    await expectAllow('Ke toan vien ALL trinh quyet toan', setDoc(doc(kt, 'erp_approvals', settlement.value.id), plain(settlement.value)));
    await expectAllow('KTT ALL duyet quyet toan', updateDoc(doc(ktt, 'erp_approvals', settlement.value.id), decision('fa-ktt')));
    const settled = buildSettlementEntries({ state: advanceStates([approved, { ...settlement.value, status: 'Đã phê duyệt' }], [paid], '2026-12-22')[0], today: '2026-12-22', todayVi: '22/12/2026', approver: 'fa-ktt', refundNow: true });
    assert.ok(settled.ok);
    for (const item of settled.value) {
      await expectDeny(`Ke toan vien ALL khong ghi ${item.advanceRole}`, setDoc(fin(kt, item.id), plain(item)));
      await expectAllow(`KTT ALL ghi ${item.advanceRole}`, setDoc(fin(ktt, item.id), plain(item)));
    }

    console.log('financeAllEntity.rules.test.ts: passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
