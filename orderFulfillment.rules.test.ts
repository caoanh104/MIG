/**
 * Quy tắc nghiệm thu, xuất hàng và lãi lỗ.
 * Chạy trong firebase emulators:exec cùng firestore.rules.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { approveLotQuality, approveSampleQuality } from './src/utils/boardQuality';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import type { Caller } from './functions/src/attendanceWrite';
import { planOrderLotWrites, type LotWrite } from './functions/src/orderLotsWrite';
import {
  confirmSampleCustomer,
  initialAcceptance,
  initialLot,
  initialPnl,
  initialShipment,
  markSampleMade,
  reserveLotForShipment,
  recordSampleQa,
  reopenSample,
  releaseLotReservation,
  saveShipment,
  applyPnlActuals,
  lockOrderPnl,
  type OrderAcceptance,
  type OrderLot
} from './src/utils/orderFulfillment';
import { confirmSampleOnBehalf } from './src/utils/sampleConfirm';

const NOW = '2026-11-04T02:00:00.000Z';

function must<T>(result: { ok: true; value: T } | { ok: false; message: string }, label: string): T {
  if (!result.ok) throw new Error(`${label}: ${result.message}`);
  return result.value;
}

async function main() {
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /erp_order_acceptance/);
  assert.match(rules, /erp_order_pnl/);
  assert.doesNotMatch(rules, /orderActor[\s\S]{0,400}hasLinkedProfile/);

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

  const user = (
    id: string,
    departmentCode: string,
    role: string,
    entity: string,
    extra: Record<string, unknown> = {}
  ) => ({
    id,
    fullName: id,
    email: `${id}@mig.com.vn`,
    departmentCode,
    role,
    roleCode: role,
    entity,
    status: 'ACTIVE',
    ...extra
  });

  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const users = [
      user('sales-1', 'PHONG_KINH_DOANH', 'STAFF', 'MIG'),
      user('head-1', 'PHONG_KINH_DOANH', 'DEPT_HEAD', 'MIG'),
      user('usr-head', 'PHONG_KINH_DOANH', 'DEPT_HEAD', 'MIG', { email: 'head@mig.com.vn' }),
      user('qa-1', 'PHONG_QA_QC', 'STAFF', 'MIG'),
      user('prod-1', 'KHOI_SAN_XUAT_MES', 'STAFF', 'MIG'),
      user('log-1', 'PHONG_MUA_HANG_KHO', 'STAFF', 'MIG'),
      user('fin-1', 'PHONG_TAI_CHINH_KE_TOAN', 'STAFF', 'MIG', { financeDuty: 'KE_TOAN_VIEN' }),
      user('chief-1', 'PHONG_TAI_CHINH_KE_TOAN', 'DEPT_HEAD', 'MIG', { financeDuty: 'KE_TOAN_TRUONG' }),
      user('board-1', 'BAN_TONG_GIAM_DOC', 'DEPT_HEAD', 'ALL'),
      user('locked-1', 'PHONG_QA_QC', 'STAFF', 'MIG', { status: 'LOCKED' }),
      user('locked-profile-admin', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', 'ALL', { status: 'LOCKED' }),
      user('demoted-admin', 'PHONG_KINH_DOANH', 'STAFF', 'MIG'),
      user('mvn-1', 'PHONG_KINH_DOANH', 'STAFF', 'MVN'),
      user('mvn-head', 'KHOI_SAN_XUAT_MES', 'DEPT_HEAD', 'MVN'),
      user('mes-head', 'KHOI_SAN_XUAT_MES', 'DEPT_HEAD', 'MIG'),
      // Kiêm nhiệm QA (extraDeptUntil do máy chủ ghi): còn hạn / đã hết hạn.
      user('sec-qa', 'PHONG_CSKH_BAO_HANH', 'STAFF', 'MIG', { extraDeptUntil: { PHONG_QA_QC: Date.UTC(9999, 11, 31) } }),
      user('sec-qa-old', 'PHONG_CSKH_BAO_HANH', 'STAFF', 'MIG', { extraDeptUntil: { PHONG_QA_QC: Date.now() - 60000 } })
    ];
    for (const item of users) await setDoc(doc(db, 'erp_users', item.id), item);
    await setDoc(doc(db, 'erp_user_by_email', 'head@mig.com.vn'), { profileId: 'usr-head', email: 'head@mig.com.vn' });
    const plan = (
      id: string,
      status: string,
      orderType: string,
      entity: string,
      contractId: string
    ) =>
      setDoc(doc(db, 'erp_execution_plans', id), {
        id,
        code: id,
        entity,
        title: 'Kế hoạch',
        planKind: entity === 'MVN' ? 'SAN_XUAT' : 'THUC_HIEN',
        contractId,
        status,
        orderType,
        amountVnd: 1000,
        routeTo: 'TRUONG_PHONG_KD',
        requesterUid: 'sales-1',
        milestones: [{ id: 'ms-1', title: 'Lắp', owner: 'A', startDate: '2026-11-01', dueDate: '2026-11-20' }],
        updatedAt: NOW
      });
    await plan('plan-new-1', 'APPROVED', 'SAN_PHAM_MOI', 'MIG', 'ct-new-1');
    await plan('plan-old-1', 'APPROVED', 'SAN_PHAM_CU', 'MIG', 'ct-old-1');
    await plan('plan-pend-1', 'PENDING', 'SAN_PHAM_MOI', 'MIG', 'ct-pend-1');
    await plan('plan-mvn-1', 'APPROVED', 'GIA_CONG_MOI', 'MVN', 'ct-mvn-1');
    await plan('plan-opp-1', 'APPROVED', 'SAN_PHAM_MOI', 'MIG', 'ct-opp-1');
    await setDoc(doc(db, 'erp_contracts', 'ct-new-1'), {
      id: 'ct-new-1',
      entity: 'MIG',
      quoteId: 'qt-new',
      convertedFromQuoteId: '',
      opportunityId: '',
      code: 'HD-NEW'
    });
    await setDoc(doc(db, 'erp_contracts', 'ct-other-1'), {
      id: 'ct-other-1',
      entity: 'MIG',
      quoteId: 'qt-other',
      convertedFromQuoteId: '',
      opportunityId: 'lead-other',
      code: 'HD-OTHER'
    });
    await setDoc(doc(db, 'erp_contracts', 'ct-opp-1'), {
      id: 'ct-opp-1',
      entity: 'MIG',
      quoteId: '',
      convertedFromQuoteId: '',
      opportunityId: 'lead-opp',
      code: 'HD-OPP'
    });
    // Lưu đồ VI: lập lô cần BOM đã chốt (functions/src/orderLotsBomGate.ts). Hợp đồng ct-pend-1 cố ý để BOM nháp.
    for (const [contractId, entity, status] of [
      ['ct-new-1', 'MIG', 'LOCKED'],
      ['ct-old-1', 'MIG', 'LOCKED'],
      ['ct-opp-1', 'MIG', 'LOCKED'],
      ['ct-other-1', 'MIG', 'LOCKED'],
      ['ct-mvn-1', 'MVN', 'LOCKED'],
      ['ct-pend-1', 'MIG', 'DRAFT']
    ]) {
      await setDoc(doc(db, 'erp_order_flow', `bom-${contractId}`), {
        id: `bom-${contractId}`, kind: 'BOM', entity, contractId, status, version: 1, lines: [], orderQuantity: 1, total: 0
      });
    }
    await setDoc(doc(db, 'erp_quotes', 'qt-opp-1'), {
      id: 'qt-opp-1',
      entity: 'MIG',
      opportunityId: 'lead-opp',
      code: 'BG-OPP'
    });
    await setDoc(doc(db, 'erp_ncr', 'ncr-mig-1'), {
      id: 'ncr-mig-1',
      code: 'NCR-1',
      title: 'Xước',
      description: 'Xước cạnh',
      status: 'OPEN',
      entity: 'MIG',
      ownerName: '',
      ownerUid: '',
      rootCause: '',
      correctiveAction: '',
      requestedBy: 'QA',
      requestedByUid: 'qa-1',
      planId: 'plan-new-1',
      contractId: 'ct-new-1',
      history: [],
      updatedAt: NOW
    });
    await setDoc(doc(db, 'erp_ncr', 'ncr-mig-other'), {
      id: 'ncr-mig-other',
      code: 'NCR-3',
      title: 'Đơn khác',
      description: 'Không thuộc hợp đồng này',
      status: 'OPEN',
      entity: 'MIG',
      planId: 'plan-other',
      contractId: 'ct-other-1',
      ownerName: '',
      ownerUid: '',
      rootCause: '',
      correctiveAction: '',
      requestedBy: 'QA',
      requestedByUid: 'qa-1',
      history: [],
      updatedAt: NOW
    });
    await setDoc(doc(db, 'erp_ncr', 'ncr-mvn-1'), {
      id: 'ncr-mvn-1',
      code: 'NCR-2',
      title: 'MVN',
      description: 'Khác pháp nhân',
      status: 'OPEN',
      entity: 'MVN',
      ownerName: '',
      ownerUid: '',
      rootCause: '',
      correctiveAction: '',
      requestedBy: 'QA',
      requestedByUid: 'qa-1',
      history: [],
      contractId: 'ct-mvn-1',
      updatedAt: NOW
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-quote-qt-new'), {
      id: 'apr-quote-qt-new',
      title: 'Tờ trình giá',
      dept: 'Kinh doanh',
      requester: 'Sales',
      requesterUid: 'sales-1',
      entity: 'MIG',
      status: 'Đã phê duyệt',
      createdAt: '04/11/2026',
      sourceType: 'erp_quotes',
      sourceId: 'qt-new',
      moduleCode: 'KD05',
      kind: 'PRICE_SHEET',
      amountVnd: 11000000,
      orderType: 'SAN_PHAM_MOI',
      routeTo: 'TRUONG_PHONG_KD',
      sellingTotal: 10000000,
      costTotal: 7000000,
      updatedAt: NOW
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-quote-qt-other'), {
      id: 'apr-quote-qt-other',
      title: 'Tờ trình đơn khác',
      dept: 'Kinh doanh',
      requester: 'Sales',
      requesterUid: 'sales-1',
      entity: 'MIG',
      status: 'Đã phê duyệt',
      createdAt: '04/11/2026',
      sourceType: 'erp_quotes',
      sourceId: 'qt-other',
      moduleCode: 'KD05',
      kind: 'PRICE_SHEET',
      amountVnd: 11000000,
      orderType: 'SAN_PHAM_MOI',
      routeTo: 'TRUONG_PHONG_KD',
      sellingTotal: 10000000,
      costTotal: 7000000,
      updatedAt: NOW
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-quote-qt-opp'), {
      id: 'apr-quote-qt-opp',
      title: 'Tờ trình cùng cơ hội',
      dept: 'Kinh doanh',
      requester: 'Sales',
      requesterUid: 'sales-1',
      entity: 'MIG',
      status: 'Đã phê duyệt',
      createdAt: '04/11/2026',
      sourceType: 'erp_quotes',
      sourceId: 'qt-opp-1',
      moduleCode: 'KD05',
      kind: 'PRICE_SHEET',
      amountVnd: 11000000,
      orderType: 'SAN_PHAM_MOI',
      routeTo: 'TRUONG_PHONG_KD',
      sellingTotal: 10000000,
      costTotal: 7000000,
      updatedAt: NOW
    });
  });

  const as = (uid: string, email = `${uid}@mig.com.vn`) =>
    testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore();
  const sales = as('sales-1');
  const head = as('head-1');
  const emailHead = as('auth-head', 'head@mig.com.vn');
  const qa = as('qa-1');
  const prod = as('prod-1');
  const logistics = as('log-1');
  const finance = as('fin-1');
  const chief = as('chief-1');
  const board = as('board-1');
  const locked = as('locked-1');
  const mvn = as('mvn-1');
  const mesHead = as('mes-head');
  const lockedAdmin = testEnv.authenticatedContext('locked-admin', {
    email: 'locked-admin@mig.com.vn',
    email_verified: true,
    admin: true,
    locked: true
  }).firestore();
  const demotedAdmin = testEnv.authenticatedContext('demoted-admin', {
    email: 'demoted-admin@mig.com.vn',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN'
  }).firestore();
  const lockedProfileAdmin = testEnv.authenticatedContext('locked-profile-admin', {
    email: 'locked-profile-admin@mig.com.vn',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC'
  }).firestore();
  const guest = testEnv.unauthenticatedContext().firestore();

  // Tạo/sửa erp_order_lots đi qua đúng lõi xét quyền của hàm writeOrderLots, rồi ghi bằng quyền máy chủ.
  // Đọc và xoá lô vẫn qua rules.
  const caller = (uid: string, email = `${uid}@mig.com.vn`, claims: Record<string, unknown> = {}): Caller =>
    ({ uid, email, emailVerified: true, claims: { email, email_verified: true, ...claims } });
  const lotBy = {
    qa: caller('qa-1'),
    logistics: caller('log-1'),
    board: caller('board-1'),
    sales: caller('sales-1'),
    locked: caller('locked-1'),
    lockedAdmin: caller('locked-admin', 'locked-admin@mig.com.vn', { admin: true, locked: true }),
    noProfile: caller('ghost-1')
  };
  const lotWrite = (by: Caller, writes: LotWrite[]) =>
    testEnv.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      const read = async (path: string) => {
        const snap = await getDoc(doc(fs, path));
        return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      };
      const planned = await planOrderLotWrites(by, writes, read);
      if (!planned.ok) throw new Error(`${planned.code}: ${planned.message}`);
      for (const w of planned.plan) await setDoc(doc(fs, 'erp_order_lots', w.id), w.data, { merge: w.merge });
    });
  const lotSet = (by: Caller, id: string, data: object) => lotWrite(by, [{ id, data: data as Record<string, unknown>, merge: false }]);
  const expectCode = async (name: string, promise: Promise<unknown>, code: string) => {
    try {
      await promise;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith(`${code}:`)) return;
      throw new Error(`EXPECTED ${code}: ${name}\n${message}`);
    }
    throw new Error(`EXPECTED ${code}: ${name}`);
  };

  const openNew = must(
    initialAcceptance({
      planId: 'plan-new-1',
      entity: 'MIG',
      contractId: 'ct-new-1',
      contractCode: 'HD-NEW',
      orderType: 'SAN_PHAM_MOI',
      planStatus: 'APPROVED',
      uid: 'sales-1',
      now: NOW
    }),
    'open'
  );
  const openOld = must(
    initialAcceptance({
      planId: 'plan-old-1',
      entity: 'MIG',
      contractId: 'ct-old-1',
      contractCode: 'HD-OLD',
      orderType: 'SAN_PHAM_CU',
      planStatus: 'APPROVED',
      uid: 'sales-1',
      now: NOW
    }),
    'old'
  );

  await expectDeny('khách không đọc nghiệm thu', getDoc(doc(guest, 'erp_order_acceptance', 'plan-new-1')));
  await expectDeny('kế hoạch chưa duyệt không mở nghiệm thu', setDoc(doc(sales, 'erp_order_acceptance', 'plan-pend-1'), {
    ...openNew,
    id: 'plan-pend-1',
    planId: 'plan-pend-1',
    contractId: 'ct-pend-1'
  }));
  await expectDeny(
    'sai cờ hàng mẫu',
    setDoc(doc(sales, 'erp_order_acceptance', 'plan-new-1'), { ...openNew, sampleRequired: false, sampleStatus: 'SKIPPED', massOpen: true })
  );
  await expectDeny('MVN không mở hồ sơ MIG', setDoc(doc(mvn, 'erp_order_acceptance', 'plan-new-1'), openNew));
  await expectDeny('tài khoản khóa không mở nghiệm thu', setDoc(doc(locked, 'erp_order_acceptance', 'plan-new-1'), { ...openNew, updatedByUid: 'locked-1' }));
  await expectDeny('admin bị khóa không mở nghiệm thu', setDoc(doc(lockedAdmin, 'erp_order_acceptance', 'plan-new-1'), { ...openNew, updatedByUid: 'locked-admin' }));
  await expectDeny(
    'hồ sơ khóa kèm claim admin không mở nghiệm thu',
    setDoc(doc(lockedProfileAdmin, 'erp_order_acceptance', 'plan-new-1'), { ...openNew, updatedByUid: 'locked-profile-admin' })
  );
  await expectAllow('kinh doanh mở nghiệm thu sản phẩm mới', setDoc(doc(sales, 'erp_order_acceptance', 'plan-new-1'), openNew));
  await expectDeny(
    'hồ sơ khóa kèm claim admin không xóa nghiệm thu',
    deleteDoc(doc(lockedProfileAdmin, 'erp_order_acceptance', 'plan-new-1'))
  );
  await expectDeny(
    'hồ sơ đã hạ quyền không xóa nghiệm thu bằng claim admin cũ',
    deleteDoc(doc(demotedAdmin, 'erp_order_acceptance', 'plan-new-1'))
  );
  await expectAllow('sản phẩm cũ bỏ qua hàng mẫu', setDoc(doc(sales, 'erp_order_acceptance', 'plan-old-1'), openOld));
  await expectDeny('chưa đạt mẫu thì không ghi lô', lotSet(lotBy.qa, 'lot-blocked', {
    id: 'lot-blocked',
    planId: 'plan-new-1',
    entity: 'MIG',
    contractId: 'ct-new-1',
    lotCode: 'LO-0',
    quantityAccepted: 1,
    quantityRejected: 0,
    ncrId: '',
    note: '',
    linkedShipmentId: '',
    acceptedFloor: 0,
    updatedAt: NOW,
    updatedByUid: 'qa-1'
  }));

  const made = must(markSampleMade(openNew, 'Đã ráp mẫu', 'prod-1', NOW), 'made');
  await expectDeny('kinh doanh không được ghi KCS', setDoc(doc(sales, 'erp_order_acceptance', 'plan-new-1'), must(recordSampleQa(made, 'PASS', 'Đạt', 'sales-1', NOW), 'qa-sales')));
  await expectAllow('sản xuất ghi đã làm mẫu', setDoc(doc(prod, 'erp_order_acceptance', 'plan-new-1'), made));
  const passedQa = must(recordSampleQa(made, 'PASS', 'KCS đạt', 'qa-1', NOW), 'qa');
  await expectDeny('nhân viên kinh doanh không chốt ý khách', setDoc(doc(sales, 'erp_order_acceptance', 'plan-new-1'), must(confirmSampleCustomer({ ...passedQa, boardQuality: { by: 'Ban TGĐ', byUid: 'board-1', at: NOW, note: '' } }, 'APPROVED', 'Đồng ý', 'sales-1', NOW), 'cust-sales')));
  await expectDeny('kiêm nhiệm QA đã hết hạn không ghi KCS', setDoc(doc(as('sec-qa-old'), 'erp_order_acceptance', 'plan-new-1'), must(recordSampleQa(made, 'PASS', 'Đạt', 'sec-qa-old', NOW), 'qa-sec-old')));
  await expectAllow('người kiêm nhiệm QA ghi KCS', setDoc(doc(as('sec-qa'), 'erp_order_acceptance', 'plan-new-1'), must(recordSampleQa(made, 'PASS', 'Đạt', 'sec-qa', NOW), 'qa-sec')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_order_acceptance', 'plan-new-1'), made);
  });
  await expectAllow('QA/KCS ghi đạt', setDoc(doc(qa, 'erp_order_acceptance', 'plan-new-1'), passedQa));
  // Lưu đồ V10.03 bước VI: Ban TGĐ duyệt chất lượng mẫu trước khi khách xác nhận.
  assert.equal(confirmSampleCustomer(passedQa, 'APPROVED', 'Đồng ý', 'auth-head', NOW).ok, false);
  await expectDeny('khách chưa xác nhận được khi Ban TGĐ chưa duyệt chất lượng mẫu', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'), {
    ...passedQa, sampleStatus: 'PASSED', customerDecision: 'APPROVED', customerNote: 'Đồng ý', massOpen: true, updatedByUid: 'auth-head'
  }));
  await expectDeny('QA không tự duyệt chất lượng mẫu thay Ban TGĐ', setDoc(doc(qa, 'erp_order_acceptance', 'plan-new-1'),
    must(approveSampleQuality(passedQa, 'QA', 'qa-1', 'Đạt', NOW), 'bq-qa')));
  await expectDeny('Ban TGĐ không ký thay tên người khác', setDoc(doc(board, 'erp_order_acceptance', 'plan-new-1'),
    { ...must(approveSampleQuality(passedQa, 'Ban TGĐ', 'board-1', 'Đạt', NOW), 'bq-x'), boardQuality: { by: 'X', byUid: 'qa-1', at: NOW, note: '' } }));
  const boardSample = must(approveSampleQuality(passedQa, 'Ban TGĐ', 'board-1', 'Chất lượng mẫu đạt', NOW), 'bq');
  await expectAllow('Ban TGĐ duyệt chất lượng mẫu', setDoc(doc(board, 'erp_order_acceptance', 'plan-new-1'), boardSample));
  // Khách tự xác nhận trên cổng (hàm confirmPortalSample). Ghi thay của nhân sự phải ghi rõ "ghi thay" và lý do.
  const bare = must(confirmSampleCustomer(boardSample, 'APPROVED', 'Khách đồng ý sản xuất', 'auth-head', NOW), 'cust');
  await expectDeny('ghi ý khách không kèm "ghi thay khách" bị từ chối', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'), bare));
  const approved = must(
    confirmSampleOnBehalf(boardSample, 'APPROVED', 'Khách đồng ý sản xuất', 'Khách xác nhận qua email', { name: 'TP KD', uid: 'auth-head' }, NOW),
    'cust'
  );
  await expectDeny('ghi thay thiếu lý do', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'),
    { ...approved, customerConfirm: { ...approved.customerConfirm!, reason: '' } }));
  await expectDeny('ghi thay mạo danh khách tự xác nhận', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'),
    { ...approved, customerConfirm: { ...approved.customerConfirm!, mode: 'CUSTOMER' } }));
  await expectDeny('ghi thay đứng tên người khác', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'),
    { ...approved, customerConfirm: { ...approved.customerConfirm!, byUid: 'head-1' } }));
  await expectDeny('quyết định ghi thay lệch với ý khách', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'),
    { ...approved, customerConfirm: { ...approved.customerConfirm!, decision: 'REJECTED' } }));
  await expectDeny('nhân viên kinh doanh không ghi thay khách', setDoc(doc(sales, 'erp_order_acceptance', 'plan-new-1'),
    must(confirmSampleOnBehalf(boardSample, 'APPROVED', 'Đồng ý', 'Qua email', { name: 'NV', uid: 'sales-1' }, NOW), 'cust-sales-2')));
  await expectAllow('trưởng phòng qua email ghi thay khách, có lý do', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'), approved));
  await expectDeny('đã có ý khách thì không ghi lại lần hai', setDoc(doc(emailHead, 'erp_order_acceptance', 'plan-new-1'),
    must(confirmSampleOnBehalf({ ...approved, sampleStatus: 'QA_PASS' }, 'REJECTED', 'Đổi ý', 'Gọi điện', { name: 'TP KD', uid: 'auth-head' }, NOW), 'twice')));
  // Hồ sơ đã có customerConfirm vẫn đính kèm tệp được (khóa trường mới không chặn thao tác cũ).
  await expectAllow('đính kèm tệp sau khi khách đã xác nhận', setDoc(doc(qa, 'erp_order_acceptance', 'plan-new-1'), {
    ...approved, updatedByUid: 'qa-1', updatedAt: NOW,
    attachments: [{ name: 'bb.pdf', storagePath: 'mig-orders/MIG/plan-new-1/qa-1/bb-12345678.pdf', contentType: 'application/pdf', size: 10 }]
  }));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_order_acceptance', 'plan-new-1'), approved);
  });

  const stored = (await getDoc(doc(qa, 'erp_order_acceptance', 'plan-new-1'))).data() as OrderAcceptance;
  assert.equal(stored.massOpen, true);
  assert.equal(stored.sampleStatus, 'PASSED');

  const lotLog = must(initialLot({
    id: 'lot-log-1',
    acceptance: stored,
    lotCode: 'LO-LOG',
    quantityAccepted: 4,
    quantityRejected: 0,
    uid: 'qa-1',
    now: NOW
  }), 'lot-log');
  await expectAllow('QA tạo lô cho kho vận', lotSet(lotBy.qa, 'lot-log-1', lotLog));
  // Phiếu lô qua writeOrderLots: người kiêm nhiệm QA còn hạn ghi được, hết hạn thì không.
  const secLot = (uid: string, id: string) => must(initialLot({
    id, acceptance: stored, lotCode: `LO-${id}`, quantityAccepted: 1, quantityRejected: 0, uid, now: NOW
  }), id);
  await expectDeny('kiêm nhiệm QA đã hết hạn không tạo lô', lotSet(caller('sec-qa-old'), 'lot-sec-old', secLot('sec-qa-old', 'lot-sec-old')));
  await expectAllow('người kiêm nhiệm QA tạo lô', lotSet(caller('sec-qa'), 'lot-sec-1', secLot('sec-qa', 'lot-sec-1')));
  await expectDeny('kho vận không sửa ghi chú lô', lotSet(lotBy.logistics, 'lot-log-1', {
    ...lotLog,
    note: 'sửa kho',
    updatedByUid: 'log-1'
  }));
  // Lưu đồ V10.03 bước VII: Ban TGĐ duyệt chất lượng lô trước khi giữ lô và tạo lô hàng.
  await expectDeny('kho vận chưa giữ được lô khi Ban TGĐ chưa duyệt chất lượng lô', lotSet(lotBy.logistics, 'lot-log-1', {
    ...lotLog, linkedShipmentId: 'ship-log-1', acceptedFloor: lotLog.quantityAccepted, updatedByUid: 'log-1'
  }));
  await expectDeny('QA không tự duyệt chất lượng lô thay Ban TGĐ', lotSet(lotBy.qa, 'lot-log-1',
    must(approveLotQuality(lotLog, 'QA', 'qa-1', '', NOW), 'lq-qa')));
  const lotLogOk = must(approveLotQuality(lotLog, 'Ban TGĐ', 'board-1', '', NOW), 'lq-log');
  await expectAllow('Ban TGĐ duyệt chất lượng lô', lotSet(lotBy.board, 'lot-log-1', lotLogOk));
  const reservedLog = must(reserveLotForShipment(lotLogOk, 'ship-log-1', 'log-1', NOW), 'reserve-log');
  await expectAllow('kho vận giữ lô rồi mới tạo lô hàng', lotSet(lotBy.logistics, 'lot-log-1', reservedLog));
  const shipLog = must(initialShipment({
    id: 'ship-log-1',
    acceptance: stored,
    lot: reservedLog,
    uid: 'log-1',
    now: NOW
  }), 'ship-log');
  await expectAllow('kho vận tạo lô hàng từ lô vừa giữ', setDoc(doc(logistics, 'erp_order_shipments', 'ship-log-1'), shipLog));
  await expectDeny(
    'kho vận không nhả lô khi lô hàng còn nháp',
    lotSet(lotBy.logistics, 'lot-log-1', must(releaseLotReservation(reservedLog, 'log-1', NOW), 'release-early'))
  );
  const cancelledLog = must(saveShipment(shipLog, { status: 'CANCELLED' }, 'log-1', NOW), 'cancel-log');
  await expectAllow('kho vận hủy lô hàng nháp', setDoc(doc(logistics, 'erp_order_shipments', 'ship-log-1'), cancelledLog));
  await expectAllow(
    'kho vận nhả lô khi lô hàng đã hủy',
    lotSet(lotBy.logistics, 'lot-log-1', must(releaseLotReservation(reservedLog, 'log-1', NOW), 'release-log'))
  );

  const lotKd = must(initialLot({
    id: 'lot-kd-1',
    acceptance: stored,
    lotCode: 'LO-KD',
    quantityAccepted: 3,
    quantityRejected: 0,
    uid: 'qa-1',
    now: NOW
  }), 'lot-kd');
  await expectAllow('QA tạo lô cho kinh doanh', lotSet(lotBy.qa, 'lot-kd-1', lotKd));
  const lotKdOk = must(approveLotQuality(lotKd, 'Ban TGĐ', 'board-1', '', NOW), 'lq-kd');
  await expectAllow('Ban TGĐ duyệt chất lượng lô của kinh doanh', lotSet(lotBy.board, 'lot-kd-1', lotKdOk));
  const reservedKd = must(reserveLotForShipment(lotKdOk, 'ship-kd-1', 'sales-1', NOW), 'reserve-kd');
  await expectAllow('kinh doanh giữ lô', lotSet(lotBy.sales, 'lot-kd-1', reservedKd));
  const shipKd = must(initialShipment({
    id: 'ship-kd-1',
    acceptance: stored,
    lot: reservedKd,
    uid: 'sales-1',
    now: NOW
  }), 'ship-kd');
  await expectAllow('kinh doanh tạo lô hàng từ lô vừa giữ', setDoc(doc(sales, 'erp_order_shipments', 'ship-kd-1'), shipKd));

  const badNcr = must(initialLot({
    id: 'lot-bad-ncr',
    acceptance: stored,
    lotCode: 'LO-BAD',
    quantityAccepted: 5,
    quantityRejected: 0,
    ncrId: 'ncr-mvn-1',
    ncrEntity: 'MIG',
    ncrContractId: 'ct-new-1',
    uid: 'qa-1',
    now: NOW
  }), 'bad-ncr-shape');
  await expectDeny('NCR khác pháp nhân', lotSet(lotBy.qa, 'lot-bad-ncr', badNcr));
  await expectDeny('kinh doanh không ghi lô', lotSet(lotBy.sales, 'lot-sales1', {
    ...badNcr,
    id: 'lot-sales1',
    ncrId: '',
    updatedByUid: 'sales-1'
  }));
  const lot = must(initialLot({
    id: 'lot-new-1',
    acceptance: stored,
    lotCode: 'LO-01',
    quantityAccepted: 80,
    quantityRejected: 2,
    ncrId: 'ncr-mig-1',
    ncrEntity: 'MIG',
    ncrContractId: 'ct-new-1',
    note: 'Hai cái xước',
    uid: 'qa-1',
    now: NOW
  }), 'lot');
  await expectDeny('NCR của hợp đồng khác', lotSet(lotBy.qa, 'lot-ncr-x', { ...lot, id: 'lot-ncr-x', ncrId: 'ncr-mig-other' }));
  await expectAllow('QA ghi lô và gắn NCR cùng hợp đồng', lotSet(lotBy.qa, 'lot-new-1', lot));
  // Trình duyệt không còn tạo/sửa lô trực tiếp: rules chỉ còn đọc/xoá.
  await expectDeny('trình duyệt không tạo lô trực tiếp', setDoc(doc(qa, 'erp_order_lots', 'lot-direct'), { ...lot, id: 'lot-direct', ncrId: '' }));
  await expectDeny('trình duyệt không sửa lô trực tiếp', setDoc(doc(qa, 'erp_order_lots', 'lot-new-1'), { ...lot, note: 'sửa thẳng' }));
  await expectDeny('kinh doanh không xoá lô', deleteDoc(doc(sales, 'erp_order_lots', 'lot-new-1')));
  // erp_order_flow (BOM, phiếu bàn giao) không có khối rules: chỉ hàm máy chủ đọc/ghi.
  await expectDeny('trình duyệt không đọc BOM trực tiếp', getDoc(doc(qa, 'erp_order_flow', 'bom-ct-new-1')));
  await expectDeny('trình duyệt không ghi BOM trực tiếp', setDoc(doc(qa, 'erp_order_flow', 'bom-ct-new-1'), { status: 'DRAFT' }));
  await expectDeny('trình duyệt không chốt BOM thay Ban CN', setDoc(doc(board, 'erp_order_flow', 'bom-ct-x'), { status: 'LOCKED' }));
  await expectCode('updatedAt cũ thì báo có người vừa sửa', lotWrite(lotBy.qa, [
    { id: 'lot-new-1', data: { ...lot, note: 'sửa' } as Record<string, unknown>, merge: false, ifMatch: '2025-01-01T00:00:00.000Z' }
  ]), 'aborted');
  await expectCode('tạo trùng lô đã có thì báo trùng', lotWrite(lotBy.qa, [
    { id: 'lot-new-1', data: lot as unknown as Record<string, unknown>, merge: false, ifMatch: '' }
  ]), 'aborted');
  await expectAllow('QA sửa ghi chú lô với updatedAt đúng', lotWrite(lotBy.qa, [
    { id: 'lot-new-1', data: { note: 'Hai cái xước cạnh', updatedAt: NOW, updatedByUid: 'qa-1' }, merge: true, ifMatch: NOW }
  ]));
  await expectAllow('QA trả ghi chú lô', lotWrite(lotBy.qa, [
    { id: 'lot-new-1', data: { note: lot.note, updatedAt: NOW, updatedByUid: 'qa-1' }, merge: true, ifMatch: NOW }
  ]));
  await expectDeny('QA bị khóa không ghi lô', lotSet(lotBy.locked, 'lot-lock-1', { ...lot, id: 'lot-lock-1', ncrId: '', updatedByUid: 'locked-1' }));
  await expectDeny('admin bị khóa không ghi lô', lotSet(lotBy.lockedAdmin, 'lot-lock-2', { ...lot, id: 'lot-lock-2', ncrId: '', updatedByUid: 'locked-admin' }));
  await expectDeny('không có hồ sơ nhân sự không ghi lô', lotSet(lotBy.noProfile, 'lot-ghost', { ...lot, id: 'lot-ghost', ncrId: '', updatedByUid: 'ghost-1' }));

  const oldStored = (await getDoc(doc(qa, 'erp_order_acceptance', 'plan-old-1'))).data() as OrderAcceptance;
  const oldLot = must(initialLot({
    id: 'lot-old-1',
    acceptance: oldStored,
    lotCode: 'LO-CU',
    quantityAccepted: 10,
    quantityRejected: 0,
    uid: 'qa-1',
    now: NOW
  }), 'old-lot');
  await expectAllow('sản phẩm cũ ghi lô không qua mẫu', lotSet(lotBy.qa, 'lot-old-1', oldLot));

  const rejectOnly = must(initialLot({
    id: 'lot-rej-01',
    acceptance: stored,
    lotCode: 'LO-REJ',
    quantityAccepted: 0,
    quantityRejected: 3,
    uid: 'qa-1',
    now: NOW
  }), 'rej');
  await expectAllow('lô toàn hàng không đạt', lotSet(lotBy.qa, 'lot-rej-01', rejectOnly));
  await expectDeny('chưa có số lượng đạt thì không xuất', setDoc(doc(logistics, 'erp_order_shipments', 'ship-block'), {
    id: 'ship-block',
    planId: stored.planId,
    entity: 'MIG',
    contractId: stored.contractId,
    lotId: 'lot-rej-01',
    packingList: '',
    invoiceNumber: '',
    incoterm: '',
    bookingNo: '',
    customsDeclarationNo: '',
    customsStatus: 'NONE',
    status: 'DRAFT',
    shipDate: '',
    deliveredDate: '',
    attachments: [],
    updatedAt: NOW,
    updatedByUid: 'log-1'
  }));

  const lotOk = must(approveLotQuality(lot, 'Ban TGĐ', 'board-1', 'Lô đạt', NOW), 'lq-new');
  await expectAllow('Ban TGĐ duyệt chất lượng lô có NCR', lotSet(lotBy.board, 'lot-new-1', lotOk));
  await expectDeny('QA đổi số lượng mà giữ dấu duyệt cũ', lotSet(lotBy.qa, 'lot-new-1', { ...lotOk, quantityAccepted: 79, updatedByUid: 'qa-1' }));
  const reserved = must(reserveLotForShipment(lotOk, 'ship-new-1', 'qa-1', NOW), 'reserve');
  await expectAllow('QA giữ số lượng trước khi xuất', lotSet(lotBy.qa, 'lot-new-1', reserved));
  await expectDeny('không giảm số lượng sau khi đã giữ cho lô hàng', lotSet(lotBy.qa, 'lot-new-1', {
    ...reserved,
    quantityAccepted: 10
  }));
  const shipment = must(initialShipment({ id: 'ship-new-1', acceptance: stored, lot: reserved, uid: 'log-1', now: NOW }), 'ship');
  await expectDeny('kế toán không sửa lô hàng', setDoc(doc(finance, 'erp_order_shipments', 'ship-new-1'), { ...shipment, updatedByUid: 'fin-1' }));
  await expectAllow('kho vận tạo lô hàng nháp', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), shipment));
  const booked = must(saveShipment(shipment, {
    status: 'BOOKED',
    packingList: 'Thùng 1-4',
    invoiceNumber: 'INV-9',
    incoterm: 'FOB',
    bookingNo: 'BL-7788',
    shipmentKind: 'EXPORT'
  }, 'sales-1', NOW), 'booked');
  await expectAllow('kinh doanh cập nhật booking', setDoc(doc(sales, 'erp_order_shipments', 'ship-new-1'), booked));
  await expectDeny('không nhảy cóc trạng thái xuất', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), {
    ...booked,
    status: 'SHIPPED',
    shipDate: '2026-11-06',
    customsDeclarationNo: 'TK-1',
    customsStatus: 'CLEARED',
    updatedByUid: 'log-1'
  }));
  await expectDeny('lô xuất khẩu khai báo mà thiếu số tờ khai', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), {
    ...booked,
    status: 'DECLARED',
    updatedByUid: 'log-1'
  }));
  await expectDeny('loại lô giao sai giá trị', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), {
    ...booked,
    shipmentKind: 'KHAC',
    updatedByUid: 'log-1'
  }));
  await expectAllow('kế toán đọc lô hàng', getDoc(doc(finance, 'erp_order_shipments', 'ship-new-1')));
  const declared = must(saveShipment(booked, {
    status: 'DECLARED',
    customsDeclarationNo: 'TK-1',
    customsStatus: 'CLEARED'
  }, 'log-1', NOW), 'declared');
  await expectAllow('kho vận khai hải quan', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), declared));
  // Lô trong nước (và lô cũ chưa có trường loại): rules chỉ đòi tờ khai với lô xuất khẩu.
  const domesticBooked = { ...booked, id: 'ship-dom-1', shipmentKind: 'DOMESTIC', lotId: 'lot-new-1' };
  const legacyBooked: Record<string, unknown> = { ...booked, id: 'ship-legacy-1' };
  delete legacyBooked.shipmentKind;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_order_shipments', 'ship-dom-1'), domesticBooked);
    await setDoc(doc(ctx.firestore(), 'erp_order_shipments', 'ship-legacy-1'), legacyBooked);
  });
  await expectAllow('lô trong nước đi thẳng BOOKED sang SHIPPED không cần tờ khai', setDoc(doc(logistics, 'erp_order_shipments', 'ship-dom-1'), {
    ...domesticBooked,
    status: 'SHIPPED',
    shipDate: '2026-11-06',
    updatedByUid: 'log-1'
  }));
  await expectDeny('lô cũ thiếu trường loại vẫn coi là xuất khẩu, không nhảy cóc', setDoc(doc(logistics, 'erp_order_shipments', 'ship-legacy-1'), {
    ...legacyBooked,
    status: 'SHIPPED',
    shipDate: '2026-11-06',
    updatedByUid: 'log-1'
  }));
  await expectDeny('lô cũ thiếu trường loại khai báo vẫn đòi tờ khai', setDoc(doc(logistics, 'erp_order_shipments', 'ship-legacy-1'), {
    ...legacyBooked,
    status: 'DECLARED',
    updatedByUid: 'log-1'
  }));
  // Incoterm + booking/BL/AWB: lô trong nước mặc định không bắt buộc, tích ô thì bắt buộc; xuất khẩu và lô cũ chặt như trước.
  const termsDraft = { ...shipment, packingList: 'Thùng 1-2', invoiceNumber: 'INV-10', updatedByUid: 'log-1' };
  const termsIds = ['ship-tt-dom', 'ship-tt-tick', 'ship-tt-exp', 'ship-tt-old'];
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    for (const id of termsIds) await setDoc(doc(ctx.firestore(), 'erp_order_shipments', id), { ...termsDraft, id });
  });
  const termsSet = (id: string, extra: Record<string, unknown>) =>
    setDoc(doc(logistics, 'erp_order_shipments', id), { ...termsDraft, id, status: 'BOOKED', ...extra });
  await expectDeny('ô tích Incoterm sai kiểu', termsSet('ship-tt-dom', { shipmentKind: 'DOMESTIC', needsIncotermBooking: 'khong' }));
  await expectDeny('lô trong nước không tích vẫn cần packing list', termsSet('ship-tt-dom', {
    shipmentKind: 'DOMESTIC', needsIncotermBooking: false, packingList: ''
  }));
  await expectAllow('lô trong nước không tích: không cần Incoterm/booking', termsSet('ship-tt-dom', {
    shipmentKind: 'DOMESTIC', needsIncotermBooking: false
  }));
  await expectDeny('lô trong nước có tích: thiếu Incoterm/booking bị chặn', termsSet('ship-tt-tick', {
    shipmentKind: 'DOMESTIC', needsIncotermBooking: true
  }));
  await expectDeny('lô trong nước có tích: thiếu booking bị chặn', termsSet('ship-tt-tick', {
    shipmentKind: 'DOMESTIC', needsIncotermBooking: true, incoterm: 'DAP'
  }));
  await expectAllow('lô trong nước có tích: đủ Incoterm/booking', termsSet('ship-tt-tick', {
    shipmentKind: 'DOMESTIC', needsIncotermBooking: true, incoterm: 'DAP', bookingNo: 'VD-1'
  }));
  await expectDeny('lô xuất khẩu bỏ tích vẫn bắt buộc Incoterm/booking', termsSet('ship-tt-exp', {
    shipmentKind: 'EXPORT', needsIncotermBooking: false
  }));
  await expectAllow('lô xuất khẩu đủ Incoterm/booking', termsSet('ship-tt-exp', {
    shipmentKind: 'EXPORT', needsIncotermBooking: false, incoterm: 'FOB', bookingNo: 'BL-1'
  }));
  await expectDeny('lô trong nước cũ thiếu trường ô tích: coi như đã tích', termsSet('ship-tt-old', { shipmentKind: 'DOMESTIC' }));
  await expectAllow('lô trong nước cũ thiếu trường ô tích, đủ Incoterm/booking', termsSet('ship-tt-old', {
    shipmentKind: 'DOMESTIC', incoterm: 'DAP', bookingNo: 'VD-2'
  }));
  const shipped = must(saveShipment(declared, { status: 'SHIPPED', shipDate: '2026-11-06' }, 'log-1', NOW), 'shipped');
  await expectAllow('kho vận ghi đã xuất', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), shipped));
  const delivered = must(saveShipment(shipped, { status: 'DELIVERED', deliveredDate: '2026-11-10' }, 'log-1', NOW), 'delivered');
  await expectAllow('kho vận ghi đã giao', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), delivered));
  await expectDeny('đã giao không sửa hóa đơn', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), {
    ...delivered,
    invoiceNumber: 'INV-KHAC'
  }));
  const filed = must(saveShipment(delivered, {
    status: 'DELIVERED',
    attachments: [{
      name: 'to-khai.pdf',
      storagePath: 'mig-orders/MIG/ship-new-1/log-1/tokhai001',
      contentType: 'application/pdf',
      size: 1200
    }]
  }, 'log-1', NOW), 'filed');
  await expectAllow('đã giao vẫn thêm chứng từ', setDoc(doc(logistics, 'erp_order_shipments', 'ship-new-1'), filed));

  const pnl = must(initialPnl({
    planId: 'plan-new-1',
    entity: 'MIG',
    contractId: 'ct-new-1',
    orderType: 'SAN_PHAM_MOI',
    planStatus: 'APPROVED',
    sheet: {
      id: 'apr-quote-qt-new',
      kind: 'PRICE_SHEET',
      status: 'Đã phê duyệt',
      entity: 'MIG',
      sellingTotal: 10000000,
      costTotal: 7000000
    },
    uid: 'fin-1',
    now: NOW
  }), 'pnl');
  await expectDeny('trưởng phòng không lập lãi lỗ', setDoc(doc(head, 'erp_order_pnl', 'plan-new-1'), { ...pnl, updatedByUid: 'head-1' }));
  await expectDeny('sai doanh thu kế hoạch', setDoc(doc(finance, 'erp_order_pnl', 'plan-new-1'), { ...pnl, plannedRevenue: 1 }));
  await expectDeny('tờ trình của hợp đồng khác', setDoc(doc(finance, 'erp_order_pnl', 'plan-new-1'), {
    ...pnl,
    quoteApprovalId: 'apr-quote-qt-other'
  }));
  await expectAllow('kế toán lập lãi lỗ theo tờ trình', setDoc(doc(finance, 'erp_order_pnl', 'plan-new-1'), pnl));
  const opp = must(initialPnl({
    planId: 'plan-opp-1',
    entity: 'MIG',
    contractId: 'ct-opp-1',
    orderType: 'SAN_PHAM_MOI',
    planStatus: 'APPROVED',
    sheet: {
      id: 'apr-quote-qt-opp',
      kind: 'PRICE_SHEET',
      status: 'Đã phê duyệt',
      entity: 'MIG',
      sellingTotal: 10000000,
      costTotal: 7000000
    },
    uid: 'fin-1',
    now: NOW
  }), 'opp');
  await expectAllow('tờ trình cùng cơ hội với hợp đồng', setDoc(doc(finance, 'erp_order_pnl', 'plan-opp-1'), opp));
  await expectDeny('nhân viên kinh doanh không đọc lãi lỗ', getDoc(doc(sales, 'erp_order_pnl', 'plan-new-1')));
  await expectDeny('QA không đọc lãi lỗ', getDoc(doc(qa, 'erp_order_pnl', 'plan-new-1')));
  await expectDeny('trưởng khối sản xuất không đọc lãi lỗ', getDoc(doc(mesHead, 'erp_order_pnl', 'plan-new-1')));
  await expectAllow('trưởng phòng KD đọc lãi lỗ', getDoc(doc(head, 'erp_order_pnl', 'plan-new-1')));
  await expectAllow('Ban TGĐ đọc lãi lỗ', getDoc(doc(board, 'erp_order_pnl', 'plan-new-1')));
  const edited = must(applyPnlActuals(pnl, {
    actualRevenue: 5500000,
    materials: 4000000,
    labour: 1000000,
    overhead: 500000,
    logistics: 200000,
    customsFees: 100000,
    paymentIds: ['pay-0001'],
    note: 'Theo sổ'
  }, 'fin-1', NOW), 'edit');
  await expectDeny('chưa khóa thì không ghi người khóa', setDoc(doc(finance, 'erp_order_pnl', 'plan-new-1'), {
    ...edited,
    lockedByUid: 'fin-1',
    lockedAt: NOW
  }));
  await expectAllow('kế toán viên ghi chi phí thực tế', setDoc(doc(finance, 'erp_order_pnl', 'plan-new-1'), edited));
  const lockedPnl = must(lockOrderPnl(edited, 'fin-1', NOW), 'lock-shape');
  await expectDeny('kế toán viên không khóa', setDoc(doc(finance, 'erp_order_pnl', 'plan-new-1'), lockedPnl));
  const chiefLock = must(lockOrderPnl(edited, 'chief-1', NOW), 'chief-lock');
  await expectAllow('kế toán trưởng khóa lãi lỗ', setDoc(doc(chief, 'erp_order_pnl', 'plan-new-1'), chiefLock));
  const afterLock = must(applyPnlActuals({ ...edited, locked: false }, {
    actualRevenue: 1,
    materials: 0,
    labour: 0,
    overhead: 0,
    logistics: 0,
    customsFees: 0,
    paymentIds: [],
    note: 'sửa sau khóa'
  }, 'chief-1', NOW), 'after');
  await expectDeny('đã khóa thì không sửa', setDoc(doc(chief, 'erp_order_pnl', 'plan-new-1'), { ...chiefLock, ...afterLock, locked: true, lockedByUid: 'chief-1', lockedAt: NOW }));

  await expectDeny(
    'list nghiệm thu không lọc pháp nhân',
    getDocs(query(collection(sales, 'erp_order_acceptance')))
  );
  await expectAllow(
    'list nghiệm thu cùng pháp nhân',
    getDocs(query(collection(sales, 'erp_order_acceptance'), where('entity', '==', 'MIG')))
  );
  await expectAllow(
    'list nghiệm thu theo đơn',
    getDocs(query(collection(sales, 'erp_order_acceptance'), where('entity', '==', 'MIG'), where('planId', '==', 'plan-new-1')))
  );
  await expectDeny(
    'MVN không list hồ sơ MIG',
    getDocs(query(collection(mvn, 'erp_order_acceptance'), where('entity', '==', 'MIG')))
  );
  await expectDeny(
    'nhân viên KD không list lãi lỗ',
    getDocs(query(collection(sales, 'erp_order_pnl'), where('entity', '==', 'MIG')))
  );
  await expectAllow(
    'kế toán list lãi lỗ cùng pháp nhân',
    getDocs(query(collection(finance, 'erp_order_pnl'), where('entity', '==', 'MIG')))
  );

  const failed = must(recordSampleQa(made, 'FAIL', 'Lệch', 'qa-1', NOW), 'fail');
  const redone = must(reopenSample(failed, 'Làm lại', 'qa-1', NOW), 'redo');
  assert.equal(redone.sampleStatus, 'REDO');
  assert.equal(redone.massOpen, false);

  const lotSnap = await getDoc(doc(qa, 'erp_order_lots', 'lot-new-1'));
  assert.equal((lotSnap.data() as OrderLot).ncrId, 'ncr-mig-1');

  await testEnv.cleanup();
  console.log('orderFulfillment.rules.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
