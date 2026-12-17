/**
 * Chi nhánh 1 (lưu đồ VIII.2) lưu trong erp_ecn bằng recordKind riêng, KHÔNG thêm rules.
 * Test này chứng minh rules hiện có cho đúng các bước mà màn hình dùng, và chặn các bước sai.
 * Chạy trong firebase emulators:exec cùng firestore.rules.test.ts. Không ghi production.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import {
  BRANCH1_KINDS,
  BRANCH1_MODULE,
  FEEDBACK_KIND,
  HANDOVER_KIND,
  PARTNER_KIND,
  PLAN_KIND,
  applyPartnerState,
  forwardFeedback,
  newBase,
  receiveHandover,
  updateRoadmap,
  withEdits,
  withStatus,
  type BizPlan,
  type ChannelPartner,
  type CustomerFeedback,
  type ProductHandover
} from './src/utils/branch1';
import { buildApprovalRequest } from './src/utils/approvals';

const NOW = '2026-12-17T03:00:00.000Z';
const clean = <T>(value: T): T => JSON.parse(JSON.stringify(value));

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
  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      throw new Error(`EXPECTED ALLOW: ${name}\n${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const users: Record<string, Record<string, unknown>> = {
    'cn1-staff': { departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Chi nhánh 1', role: 'STAFF', entity: 'MIG' },
    'tech-staff': { departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', role: 'STAFF', entity: 'MIG' },
    'tech-head': { departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', role: 'DEPT_HEAD', entity: 'MIG' },
    'bgd-1': { departmentCode: 'BAN_TONG_GIAM_DOC', departmentName: 'Tổng Giám đốc', role: 'STAFF', entity: 'MIG' },
    'mvn-staff': { departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh', role: 'STAFF', entity: 'MVN' }
  };

  try {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      for (const [uid, data] of Object.entries(users)) {
        await setDoc(doc(ctx.firestore(), 'erp_users', uid), { id: uid, fullName: uid, email: `${uid}@mig.com.vn`, status: 'ACTIVE', ...data });
      }
    });
    const db = (uid: string, claims: Record<string, unknown> = {}) =>
      testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true, ...claims }).firestore();
    const cn1 = db('cn1-staff');
    const tech = db('tech-staff');
    const techHead = db('tech-head');
    // Ban TGĐ có claim departmentCode như tài khoản cấp bằng provision-login. Lưu ý (có từ trước, không do
    // PR này): Ban TGĐ chỉ có hồ sơ mà không có claim thì duyệt erp_ecn chạm trần 1000 biểu thức của rules.
    const bgd = db('bgd-1', { departmentCode: 'BAN_TONG_GIAM_DOC' });
    const mvn = db('mvn-staff');
    const as = (uid: string) => ({ by: uid, byUid: uid, at: NOW });
    const put = (fs: ReturnType<typeof db>, record: { id: string }) => setDoc(doc(fs, 'erp_ecn', record.id), clean(record));

    // ---------- 2. Kế hoạch kinh doanh: CN1 lập, trình; chỉ người duyệt ECN chốt; đã duyệt thì khóa ----------
    const plan: BizPlan = {
      ...newBase(PLAN_KIND, { title: 'KH C8i 2027', description: 'Thuyết minh', entity: 'MIG' }, as('cn1-staff'), 'Lập'),
      recordKind: PLAN_KIND,
      productName: 'Định vị C8i',
      period: 'Năm 2027',
      teamId: 'cn1-gps-smart',
      models: ['B2C', 'B2B'],
      channels: 'Đại lý',
      targetQty: 100,
      targetRevenueVnd: 150_000_000,
      retailPriceVnd: 1_500_000,
      dealerPriceVnd: 1_200_000,
      promoBudgetVnd: 10_000_000,
      partnerPlan: ''
    };
    await expectDeny('create with someone else as requester', put(cn1, { ...plan, requestedByUid: 'tech-staff' }));
    await expectDeny('create already pending', put(cn1, { ...plan, status: 'PENDING_APPROVAL' }));
    await expectDeny('other entity cannot create MIG plan', put(mvn, { ...newBase(PLAN_KIND, { title: 'x', description: 'x', entity: 'MIG' }, as('mvn-staff'), 'x'), recordKind: PLAN_KIND }));
    await expectAllow('CN1 creates plan draft', put(cn1, plan));
    await expectAllow('CN1 edits draft (same status, same history)', put(cn1, withEdits(plan, { channels: 'Đại lý, Shopee' }, NOW)));
    await expectDeny('edit that moves plan to another entity', put(cn1, { ...plan, entity: 'MVN' }));
    await expectDeny('status change without a history line', put(cn1, { ...plan, status: 'PENDING_APPROVAL' }));
    const pending = withStatus(withEdits(plan, { channels: 'Đại lý, Shopee' }, NOW), 'PENDING_APPROVAL', as('cn1-staff'), 'Trình');
    await expectAllow('CN1 submits plan', put(cn1, pending));
    await expectAllow(
      'CN1 creates approval inbox item for plan',
      setDoc(
        doc(cn1, 'erp_approvals', `apr-ecn-${plan.id}-2`),
        clean(buildApprovalRequest({ id: `apr-ecn-${plan.id}-2`, title: 'Duyệt kế hoạch', dept: 'Chi nhánh 1', requester: 'cn1-staff', requesterUid: 'cn1-staff', entity: 'MIG', sourceType: 'erp_ecn', sourceId: plan.id, moduleCode: BRANCH1_MODULE }))
      )
    );
    await expectDeny('CN1 cannot approve own plan', put(cn1, withStatus(pending, 'APPROVED', as('cn1-staff'))));
    await expectDeny('tech staff cannot approve', put(tech, withStatus(pending, 'APPROVED', as('tech-staff'))));
    await expectDeny('board reject without reason', put(bgd, withStatus(pending, 'REJECTED', as('bgd-1'), '')));
    const approved = withStatus(pending, 'APPROVED', as('bgd-1'), 'Duyệt');
    await expectAllow('board approves plan', put(bgd, approved));
    await expectDeny('approved plan is locked', put(cn1, withEdits(approved, { promoBudgetVnd: 999_000_000 }, NOW)));
    await expectDeny('approved plan cannot reopen', put(cn1, withStatus(approved, 'DRAFT', as('cn1-staff'))));

    // ---------- 1. Chuyển giao: Ban CN lập + giao; CN1 ghi đã nhận; Trưởng Ban CN chốt ----------
    const handover: ProductHandover = {
      ...newBase(HANDOVER_KIND, { title: 'Chuyển giao C8i', description: 'GPS', entity: 'MIG' }, as('tech-staff'), 'Lập'),
      recordKind: HANDOVER_KIND,
      productName: 'Định vị C8i',
      version: 'FW 1.4',
      documents: 'Catalogue',
      handoverDate: '2026-12-17',
      deliveredBy: 'tech-staff',
      teamId: 'cn1-gps-smart'
    };
    await expectAllow('tech creates handover', put(tech, handover));
    const delivered = withStatus(handover, 'PENDING_APPROVAL', as('tech-staff'), 'Giao');
    await expectAllow('tech delivers', put(tech, delivered));
    const received = receiveHandover(delivered, as('cn1-staff'), 'Đủ');
    await expectAllow('CN1 records receipt on delivered handover', put(cn1, received));
    await expectDeny('CN1 cannot close handover', put(cn1, withStatus(received, 'APPROVED', as('cn1-staff'))));
    await expectAllow('tech head closes handover', put(techHead, withStatus(received, 'APPROVED', as('tech-head'), 'Chốt')));

    // Trả lại rồi mở lại để bổ sung.
    const h2 = { ...handover, id: `${handover.id}-2`, code: `${handover.code}-2` };
    await expectAllow('tech creates second handover', put(tech, h2));
    const h2d = withStatus(h2, 'PENDING_APPROVAL', as('tech-staff'));
    await expectAllow('tech delivers second', put(tech, h2d));
    const h2r = withStatus(h2d, 'REJECTED', as('tech-head'), 'Thiếu HDSD', { rejectReason: 'Thiếu HDSD' });
    await expectAllow('tech head returns with reason', put(techHead, h2r));
    await expectAllow('tech reopens returned handover', put(tech, withStatus(h2r, 'DRAFT', as('tech-staff'), 'Bổ sung', { receivedAt: '', receivedBy: '' })));

    // ---------- 3. Đối tác: hồ sơ làm việc, luôn ở Nháp ----------
    const partner: ChannelPartner = {
      ...newBase(PARTNER_KIND, { title: 'ĐL Hà Nam', description: 'ĐL', entity: 'MIG' }, as('cn1-staff'), 'Thêm'),
      recordKind: PARTNER_KIND,
      partnerName: 'ĐL Hà Nam',
      partnerType: 'DAI_LY',
      region: 'Hà Nam',
      contactName: '',
      phone: '',
      email: '',
      taxCode: '',
      discountPercent: 18.5,
      discountPolicy: '',
      targetRevenueVnd: 0,
      contractRef: 'HĐĐL-01',
      partnerState: 'TIEM_NANG',
      stateLog: []
    };
    await expectAllow('CN1 adds partner', put(cn1, partner));
    const p2 = applyPartnerState(applyPartnerState(partner, 'DAM_PHAN', as('cn1-staff'), ''), 'HOP_TAC', as('cn1-staff'), '');
    await expectAllow('CN1 changes partner state', put(cn1, p2));
    await expectDeny('MVN staff cannot edit MIG partner', put(mvn, withEdits(p2, { region: 'x' }, NOW)));
    await expectDeny('MVN staff cannot read MIG partner', getDoc(doc(mvn, 'erp_ecn', partner.id)));

    // ---------- 4. Phản hồi: CN1 chuyển; Ban CN cập nhật lộ trình khi đang chờ; Trưởng Ban CN chốt ----------
    const fb: CustomerFeedback = {
      ...newBase(FEEDBACK_KIND, { title: 'PH', description: 'Mất tín hiệu', entity: 'MIG' }, as('cn1-staff'), 'Ghi nhận'),
      recordKind: FEEDBACK_KIND,
      customerName: 'Taxi',
      productName: 'Định vị C8i',
      category: 'LOI_KY_THUAT',
      severity: 'CAO',
      source: 'CSKH',
      roadmapLog: []
    };
    await expectAllow('CN1 records feedback', put(cn1, fb));
    const fwd = forwardFeedback(fb, as('cn1-staff'));
    await expectAllow('CN1 forwards to tech', put(cn1, fwd));
    const planned = updateRoadmap(fwd, 'DUA_VAO_LO_TRINH', as('tech-staff'), { targetRelease: 'FW 1.5', techOwner: 'tech-staff', techNote: 'GNSS' });
    await expectAllow('tech staff updates roadmap on pending feedback', put(tech, planned));
    await expectDeny('tech staff cannot close feedback', put(tech, withStatus(planned, 'APPROVED', as('tech-staff'), 'FW 1.5')));
    await expectDeny('tech head decline without reason', put(techHead, withStatus(planned, 'REJECTED', as('tech-head'), '')));
    const declined = withStatus(planned, 'REJECTED', as('tech-head'), 'Ngoài phạm vi', { rejectReason: 'Ngoài phạm vi' });
    await expectAllow('tech head declines with reason', put(techHead, declined));
    const reopened = withStatus(declined, 'DRAFT', as('cn1-staff'), 'Bổ sung', { roadmapState: 'CHO_XEM_XET' });
    await expectAllow('CN1 reopens declined feedback', put(cn1, reopened));
    const fwd2 = forwardFeedback(reopened, as('cn1-staff'));
    await expectAllow('CN1 forwards again', put(cn1, fwd2));
    const planned2 = updateRoadmap(fwd2, 'DANG_PHAT_TRIEN', as('tech-staff'), { targetRelease: 'FW 1.6', techOwner: '', techNote: '' });
    await expectAllow('tech updates roadmap again', put(tech, planned2));
    await expectAllow('tech head marks released', put(techHead, withStatus(planned2, 'APPROVED', as('tech-head'), 'FW 1.6', { releasedVersion: 'FW 1.6' })));

    // ---------- Màn hình tải danh sách đúng truy vấn ----------
    const listQuery = (fs: ReturnType<typeof db>, entity: string) =>
      getDocs(query(collection(fs, 'erp_ecn'), where('entity', '==', entity), where('recordKind', 'in', [...BRANCH1_KINDS]), limit(1000)));
    await expectAllow('CN1 lists branch records of own entity', listQuery(cn1, 'MIG'));
    await expectAllow('tech lists branch records of own entity', listQuery(tech, 'MIG'));
    await expectDeny('MVN staff cannot list MIG records', listQuery(mvn, 'MIG'));
    const snap = await listQuery(cn1, 'MIG');
    assert.equal(snap.size, 5, 'plan + 2 handovers + partner + feedback');

    console.log('branch1.rules.test.ts: OK');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
