/**
 * Luồng sản phẩm tự phát triển (utils/productDevChain.ts) lưu trong erp_ecn theo recordKind.
 * Test này chứng minh rules devChainOk chặn đúng thứ tự: dự án chỉ mở từ ý tưởng đã Go; mốc sau chỉ lập
 * khi mốc trước đã Go; họp sẵn sàng sau mốc hàng loạt; phiếu chuyển giao sau họp sẵn sàng Go.
 * Và các bước còn lại đi theo rules sẵn có của erp_ecn. Chạy trong firebase emulators:exec. Không ghi production.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import {
  DEV_GATES,
  addWeekly,
  confirmItem,
  handoverFromProject,
  newDevProject,
  newProjectGate,
  newReadiness,
  withStatus,
  type DevProject
} from './src/utils/productDevChain';
import type { ProductIdea } from './src/utils/productIdeas';

const NOW = '2026-12-18T03:00:00.000Z';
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
    'tt-staff': { departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Trung tâm nghiên cứu phát triển sản phẩm', role: 'STAFF', entity: 'MIG' },
    'tech-staff': { departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', role: 'STAFF', entity: 'MIG' },
    'tech-head': { departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', role: 'DEPT_HEAD', entity: 'MIG' },
    'bgd-1': { departmentCode: 'BAN_TONG_GIAM_DOC', departmentName: 'Tổng Giám đốc', role: 'STAFF', entity: 'MIG' },
    'mvn-tech': { departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', role: 'STAFF', entity: 'MVN' }
  };

  const idea = (id: string, status: string, entity = 'MIG'): ProductIdea =>
    ({
      id,
      code: `YT-${id}`,
      recordKind: 'PRODUCT_IDEA',
      title: 'Định vị C9',
      productCode: '',
      description: 'Theo dõi xe',
      status,
      entity,
      buyerGroup: 'Chủ xe',
      targetMarket: 'VN',
      source: 'Khảo sát',
      reason: 'Nhu cầu',
      requestedBy: 'kd',
      requestedByUid: 'kd',
      receivedAt: '2026-11-01',
      stage: 'PHUONG_AN',
      screeningNote: 'ok',
      history: [{ at: NOW, by: 'kd', byUid: 'kd', from: '', to: status, comment: '' }],
      stageLog: [],
      updatedAt: NOW
    }) as ProductIdea;

  try {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      for (const [uid, data] of Object.entries(users)) {
        await setDoc(doc(fs, 'erp_users', uid), { id: uid, fullName: uid, email: `${uid}@mig.com.vn`, status: 'ACTIVE', ...data });
      }
      await setDoc(doc(fs, 'erp_ecn', 'idea-go'), clean(idea('idea-go', 'APPROVED')));
      await setDoc(doc(fs, 'erp_ecn', 'idea-draft'), clean(idea('idea-draft', 'DRAFT')));
      await setDoc(doc(fs, 'erp_ecn', 'idea-mvn'), clean(idea('idea-mvn', 'APPROVED', 'MVN')));
      await setDoc(doc(fs, 'erp_ecn', 'gate-x'), { ...clean(idea('gate-x', 'APPROVED')), recordKind: 'GATE_REVIEW' });
    });
    const db = (uid: string, claims: Record<string, unknown> = {}) =>
      testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true, ...claims }).firestore();
    const tt = db('tt-staff');
    const tech = db('tech-staff');
    const techHead = db('tech-head');
    const bgd = db('bgd-1', { departmentCode: 'BAN_TONG_GIAM_DOC' });
    const mvn = db('mvn-tech');
    const as = (uid: string) => ({ by: uid, byUid: uid, at: NOW });
    const put = (fs: ReturnType<typeof db>, record: { id: string }) => setDoc(doc(fs, 'erp_ecn', record.id), clean(record));
    const input = { productCode: 'MIG-C9', leadName: 'tt-staff', startDate: '2026-12-21', endDate: '2027-06-30', budgetPlannedVnd: 1 };

    // ---------- 1. Dự án chỉ mở từ ý tưởng đã Go ----------
    await expectDeny('project from idea not yet Go', put(tt, newDevProject(idea('idea-draft', 'DRAFT'), input, as('tt-staff'))));
    await expectDeny('project whose ideaId points at an approved non-idea record', put(tt, newDevProject({ ...idea('gate-x', 'APPROVED') }, input, as('tt-staff'))));
    const project = newDevProject(idea('idea-go', 'APPROVED'), input, as('tt-staff'));
    await expectDeny('project id not matching its idea', put(tt, { ...project, id: 'pdp-idea-other' }));
    await expectDeny('project of another entity than the idea', put(mvn, newDevProject(idea('idea-go', 'APPROVED', 'MVN'), input, as('mvn-tech'))));
    await expectAllow('TT PTSP opens project from Go idea', put(tt, project));

    // Cập nhật tuần: cùng trạng thái, lịch sử giữ nguyên (rules sẵn có).
    const weekly: DevProject = addWeekly(project, { week: '2026-W51', done: 'Chốt spec', blockers: '', next: '' }, as('tt-staff'));
    await expectAllow('team member saves weekly update', put(tech, weekly));

    // ---------- 2. Mốc: thiết kế cần dự án; mốc sau cần mốc trước Go ----------
    const gate = (m: (typeof DEV_GATES)[number], uid = 'tt-staff') =>
      newProjectGate(project, m, { description: 'Bằng chứng', proposal: 'GO', conditions: '', needsBoard: false }, as(uid));
    await expectDeny('sample gate before design gate is Go', put(tt, gate('MAU')));
    await expectDeny('gate whose milestone does not match its id', put(tt, { ...gate('THIET_KE'), milestone: 'MAU' }));
    await expectDeny('gate id with unknown milestone', put(tt, { ...gate('THIET_KE'), id: 'pdg-idea-go-RELEASE_DV', milestone: 'RELEASE_DV' }));
    await expectDeny('pdg id used for another record kind', put(tt, { ...gate('THIET_KE'), recordKind: 'PRODUCT_IDEA' }));
    await expectDeny('design gate for an idea without project', put(tt, { ...gate('THIET_KE'), id: 'pdg-idea-draft-THIET_KE', ideaId: 'idea-draft' }));
    const design = gate('THIET_KE');
    await expectAllow('design gate once project exists', put(tt, design));
    await expectDeny('sample gate while design gate is still draft', put(tt, { ...gate('MAU'), id: 'pdg-idea-go-MAU' }));
    const designPending = withStatus(design, 'PENDING_APPROVAL', as('tt-staff'), 'Trình');
    await expectAllow('submit design gate', put(tt, designPending));
    await expectDeny('staff cannot approve gate', put(tech, withStatus(designPending, 'APPROVED', as('tech-staff'))));
    await expectAllow('tech head approves design gate', put(techHead, withStatus(designPending, 'APPROVED', as('tech-head'), 'Go')));
    await expectAllow('sample gate after design is Go', put(tt, gate('MAU')));
    await expectDeny('trial gate while sample gate is only draft', put(tech, gate('TRIAL', 'tech-staff')));
    await expectDeny('readiness before mass-production gate is Go', put(tt, newReadiness(project, as('tt-staff'), '2027-05-01')));

    // Thường gặp: biên bản lập ngoài dự án (mã gate-*) không bị chặn bởi chuỗi.
    await expectAllow('ordinary gate review outside the chain', put(tech, { ...gate('MAU', 'tech-staff'), id: 'gate-free', ideaId: '' }));

    // Tua nhanh: các mốc còn lại đã Go.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      for (const m of ['MAU', 'TRIAL', 'HANG_LOAT'] as const) {
        await setDoc(doc(ctx.firestore(), 'erp_ecn', `pdg-idea-go-${m}`), clean({ ...gate(m), status: 'APPROVED' }));
      }
    });

    // ---------- 3. Họp sẵn sàng sau mốc hàng loạt ----------
    const ready = newReadiness(project, as('tt-staff'), '2027-05-01');
    await expectDeny('handover before readiness is Go', put(tech, handoverFromProject(project, ready, null, { version: 'FW1', handoverDate: '2027-05-15' }, as('tech-staff'))));
    await expectAllow('readiness after mass-production Go', put(tt, ready));
    let filled = ready;
    for (const item of ready.items) filled = confirmItem(filled, item.key, { state: 'DAT', confirmedBy: 'Trưởng đơn vị', note: '', ownerName: '', dueDate: '' }, as('tt-staff'));
    await expectAllow('confirm checklist items on draft', put(tech, filled));
    const readyPending = withStatus(filled, 'PENDING_APPROVAL', as('tt-staff'), 'Trình');
    await expectAllow('submit readiness', put(tt, readyPending));
    await expectDeny('staff cannot decide readiness', put(tech, withStatus(readyPending, 'APPROVED', as('tech-staff'))));
    await expectDeny('No-go without reason', put(bgd, withStatus(readyPending, 'REJECTED', as('bgd-1'), '', { rejectReason: '' })));
    await expectDeny('handover while readiness is still pending', put(tech, handoverFromProject(project, ready, null, { version: 'FW1', handoverDate: '2027-05-15' }, as('tech-staff'))));
    const readyGo = withStatus(readyPending, 'APPROVED', as('bgd-1'), 'Go', { decision: 'GO' as const });
    await expectAllow('board decides Go', put(bgd, readyGo));
    await expectDeny('readiness locked after Go', put(tt, { ...readyGo, needsBoard: false }));

    // ---------- 4. Phiếu chuyển giao điền sẵn từ dự án ----------
    const handover = handoverFromProject(project, readyGo, { id: 'pdg-idea-go-HANG_LOAT', code: 'GR' }, { version: 'FW1', handoverDate: '2027-05-15', teamId: '' }, as('tech-staff'));
    await expectDeny('handover with someone else as requester', put(tech, { ...handover, requestedByUid: 'tt-staff' }));
    await expectAllow('handover after readiness Go', put(tech, handover));

    // ---------- 5. Đóng dự án: Trưởng Ban CN / Ban TGĐ duyệt, sau đó khóa ----------
    const closing = withStatus(weekly, 'PENDING_APPROVAL', as('tt-staff'), 'Hoàn thành', { closeKind: 'HOAN_THANH' as const, closeNote: 'Xong' });
    await expectAllow('submit project close', put(tt, closing));
    await expectDeny('staff cannot approve close', put(tech, withStatus(closing, 'APPROVED', as('tech-staff'))));
    const closed = withStatus(closing, 'APPROVED', as('tech-head'), 'Đồng ý');
    await expectAllow('tech head approves close', put(techHead, closed));
    await expectDeny('closed project is locked', put(tt, { ...closed, budgetPlannedVnd: 999 }));

    console.log('productDevChain.rules.test.ts: OK');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
