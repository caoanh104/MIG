import assert from 'node:assert/strict';
import {
  decideApproval,
  decideCreate,
  decideDelete,
  decideDraftEdit,
  decideObsolete,
  decideSubmit,
  planActivation,
  type ActorInput,
} from './docControl';

const TODAY = '2026-11-04';

function actor(overrides: Partial<ActorInput> = {}): ActorInput {
  return {
    signedIn: true,
    emailVerified: true,
    lockedClaim: false,
    uid: 'uid-1',
    profileId: 'uid-1',
    profileStatus: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
    adminClaim: false,
    tokenRole: '',
    accountKind: 'STAFF',
    ...overrides,
  };
}

const baseCreate = {
  ...actor(),
  settingsExists: true,
  controllerProfileIds: ['controller-1'],
  authorDepartments: ['PHONG_KINH_DOANH'],
  registerExists: true,
  archived: false,
  recordEntity: 'MIG',
  otherOpen: false,
};

assert.equal(decideCreate(baseCreate).ok, true);
assert.equal(decideCreate({ ...baseCreate, ...actor({ departmentCode: 'PHONG_QA_QC' }) }).ok, false);
assert.equal(decideCreate({ ...baseCreate, otherOpen: true }).ok, false);
assert.equal(decideCreate({ ...baseCreate, archived: true }).ok, false);
assert.equal(decideCreate({ ...baseCreate, registerExists: false }).ok, false);
assert.equal(decideCreate({ ...baseCreate, recordEntity: 'MVN' }).ok, false);
assert.equal(decideCreate({ ...baseCreate, ...actor({ lockedClaim: true }) }).ok, false);
assert.equal(decideCreate({ ...baseCreate, ...actor({ accountKind: 'CUSTOMER', role: 'STAFF' }) }).ok, false);
assert.equal(decideCreate({ ...baseCreate, settingsExists: false }).ok, false);
assert.equal(decideCreate({
  ...baseCreate,
  settingsExists: false,
  ...actor({ departmentCode: 'BAN_TONG_GIAM_DOC', role: 'DEPT_HEAD' }),
}).ok, true);
assert.equal(decideCreate({
  ...baseCreate,
  ...actor({ departmentCode: 'PHONG_QA_QC', profileId: 'controller-1', uid: 'controller-1' }),
}).ok, true);

const draft = {
  ...actor(),
  settingsExists: true,
  controllerProfileIds: ['controller-1'],
  revisionExists: true,
  recordEntity: 'MIG',
  status: 'DRAFT' as const,
  approvalState: 'NONE' as const,
  authorUid: 'uid-1',
};
assert.equal(decideDraftEdit(draft).ok, true);
assert.equal(decideDraftEdit({ ...draft, ...actor({ uid: 'other', profileId: 'other' }) }).ok, false);
assert.equal(decideDraftEdit({ ...draft, approvalState: 'PENDING' }).ok, false);
assert.equal(decideDraftEdit({ ...draft, approvalState: 'REJECTED' }).ok, true);
assert.equal(decideDraftEdit({ ...draft, status: 'RELEASED' }).ok, false);
assert.equal(decideDraftEdit({
  ...draft,
  ...actor({ uid: 'controller-1', profileId: 'controller-1', departmentCode: 'PHONG_QA_QC' }),
}).ok, true);

const submit = {
  ...actor(),
  settingsExists: true,
  controllerProfileIds: ['controller-1'],
  authorDepartments: ['PHONG_KINH_DOANH'],
  trialApproverMode: 'SAME' as const,
  revisionExists: true,
  recordEntity: 'MIG',
  archived: false,
  status: 'DRAFT' as const,
  approvalState: 'NONE' as const,
  authorUid: 'uid-1',
  changeSummary: 'Sửa lỗ khoan.',
  effectiveFrom: TODAY,
  trialScope: 'Lô thử line 1',
  fileCount: 1,
  externalRef: '',
  otherOpen: false,
  target: 'TRIAL' as const,
  today: TODAY,
};
assert.equal(decideSubmit(submit).ok, true);
assert.equal((decideSubmit(submit) as { directTrial?: boolean }).directTrial, false);
const direct = decideSubmit({ ...submit, trialApproverMode: 'NONE' });
assert.equal(direct.ok && direct.directTrial, true);
assert.equal(decideSubmit({ ...submit, fileCount: 0, externalRef: '' }).ok, false);
assert.equal(decideSubmit({ ...submit, fileCount: 0, externalRef: 'git:tag-1' }).ok, true);
assert.equal(decideSubmit({ ...submit, trialScope: '' }).ok, false);
assert.equal(decideSubmit({ ...submit, changeSummary: '' }).ok, false);
assert.equal(decideSubmit({ ...submit, otherOpen: true }).ok, false);
assert.equal(decideSubmit({ ...submit, ...actor({ uid: 'stranger', profileId: 'stranger' }) }).ok, false);
const release = decideSubmit({ ...submit, target: 'RELEASED', effectiveFrom: TODAY });
assert.equal(release.ok, true);
assert.equal(decideSubmit({ ...submit, target: 'RELEASED', effectiveFrom: '2026-11-03' }).ok, false);
const past = decideSubmit({ ...submit, target: 'RELEASED', effectiveFrom: '2026-11-03' });
assert.equal(past.ok, false);
if (!past.ok) assert.equal(past.message, 'Ngày hiệu lực không được trước hôm nay.');
assert.equal(decideSubmit({ ...submit, target: 'RELEASED', status: 'TRIAL' }).ok, true);
assert.equal(decideSubmit({ ...submit, target: 'TRIAL', status: 'TRIAL' }).ok, false);
assert.equal(decideSubmit({ ...submit, settingsExists: false }).ok, false);
assert.equal(decideSubmit({ ...submit, fileCount: 0 }).ok, false);
if (!decideSubmit({ ...submit, fileCount: 0 }).ok) {
  assert.match(decideSubmit({ ...submit, fileCount: 0 }).ok ? '' : (decideSubmit({ ...submit, fileCount: 0 }) as { message: string }).message, /ít nhất một tệp/);
}

const approval = {
  recordEntity: 'MIG',
  revisionStatus: 'DRAFT' as const,
  ...actor({ uid: 'approver-1', profileId: 'approver-1', role: 'DEPT_HEAD' }),
  approvalExists: true,
  approvalStatus: 'Chờ phê duyệt',
  approverUids: ['approver-1'],
  requesterUid: 'uid-1',
  authorUid: 'uid-1',
  submittedByUid: 'uid-1',
  revisionExists: true,
  approvalState: 'PENDING' as const,
  targetStatus: 'RELEASED' as const,
  decision: 'approve' as const,
  reason: '',
};
assert.equal(decideApproval(approval).ok, true);
const self = decideApproval({ ...approval, ...actor({ uid: 'uid-1', profileId: 'uid-1' }) });
assert.equal(self.ok, false);
if (!self.ok) assert.equal(self.message, 'Bạn không được tự duyệt phiên bản do mình lập.');
assert.equal(decideApproval({ ...approval, decision: 'reject', reason: '' }).ok, false);
assert.equal(decideApproval({ ...approval, decision: 'reject', reason: 'Thiếu lỗ định vị.' }).ok, true);
assert.equal(decideApproval({ ...approval, approverUids: [], role: 'STAFF', departmentCode: 'PHONG_QA_QC' }).ok, false);
assert.equal(decideApproval({
  ...approval,
  approverUids: [],
  ...actor({ departmentCode: 'BAN_TONG_GIAM_DOC', role: 'DEPT_HEAD', uid: 'board-1', profileId: 'board-1' }),
}).ok, true);
assert.equal(decideApproval({ ...approval, approvalState: 'APPROVED' }).ok, false);

const obsolete = {
  ...actor({ uid: 'controller-1', profileId: 'controller-1' }),
  settingsExists: true,
  controllerProfileIds: ['controller-1'],
  approverProfileIds: ['approver-1'],
  approverDeptHeads: ['PHONG_QA_QC'],
  revisionExists: true,
  recordEntity: 'MIG',
  status: 'RELEASED' as const,
  reason: 'Thu hồi do đổi khách.',
};
assert.equal(decideObsolete(obsolete).ok, true);
assert.equal(decideObsolete({ ...obsolete, ...actor(), controllerProfileIds: [] }).ok, false);
assert.equal(decideObsolete({ ...obsolete, status: 'DRAFT' }).ok, false);
assert.equal(decideObsolete({ ...obsolete, reason: '' }).ok, false);
assert.equal(decideObsolete({ ...obsolete, status: 'TRIAL' }).ok, true);
assert.equal(decideObsolete({
  ...obsolete,
  controllerProfileIds: [],
  ...actor({ uid: 'approver-1', profileId: 'approver-1', role: 'DEPT_HEAD', departmentCode: 'PHONG_QA_QC' }),
}).ok, true);

const remove = {
  ...actor(),
  settingsExists: true,
  controllerProfileIds: ['controller-1'],
  revisionExists: true,
  status: 'DRAFT' as const,
  approvalState: 'NONE' as const,
  authorUid: 'uid-1',
  fileCount: 0,
};
assert.equal(decideDelete(remove).ok, true);
assert.equal(decideDelete({ ...remove, fileCount: 1 }).ok, false);
assert.equal(decideDelete({ ...remove, approvalState: 'PENDING' }).ok, false);
assert.equal(decideDelete({ ...remove, ...actor({ uid: 'other', profileId: 'other' }) }).ok, false);
assert.equal(decideDelete({
  ...remove,
  fileCount: 3,
  status: 'RELEASED',
  ...actor({ departmentCode: 'BAN_TONG_GIAM_DOC', role: 'SUPREME_ADMIN' }),
}).ok, true);

const future = planActivation([
  { id: 'a', status: 'RELEASED', effectiveFrom: '2026-11-10', releasedAt: '2026-11-04T00:00:00.000Z' },
  { id: 'b', status: 'RELEASED', effectiveFrom: '2026-10-01', releasedAt: '2026-10-01T00:00:00.000Z' },
], TODAY);
assert.equal(future.ok, true);
if (future.ok) {
  assert.equal(future.currentId, 'b');
  assert.deepEqual(future.obsoleteIds, []);
}
const nowPlan = planActivation([
  { id: 'a', status: 'RELEASED', effectiveFrom: TODAY, releasedAt: '2026-11-04T02:00:00.000Z' },
  { id: 'b', status: 'RELEASED', effectiveFrom: '2026-10-01', releasedAt: '2026-10-01T00:00:00.000Z' },
], TODAY);
assert.equal(nowPlan.ok && nowPlan.currentId, 'a');
assert.deepEqual(nowPlan.ok && nowPlan.obsoleteIds, ['b']);
const again = planActivation([
  { id: 'a', status: 'RELEASED', effectiveFrom: TODAY, releasedAt: '2026-11-04T02:00:00.000Z' },
  { id: 'b', status: 'OBSOLETE', effectiveFrom: '2026-10-01', releasedAt: '2026-10-01T00:00:00.000Z' },
], TODAY);
assert.equal(again.ok && again.currentId, 'a');
assert.deepEqual(again.ok && again.obsoleteIds, []);
assert.equal(planActivation([], TODAY).ok && planActivation([], TODAY).ok, true);

console.log('docControl.test.ts: passed');

assert.equal(decideApproval({ ...approval, revisionStatus: 'OBSOLETE' }).ok, false);
assert.equal(decideApproval({ ...approval, recordEntity: 'MVN' }).ok, false);
assert.equal(decideApproval({ ...approval, approverUids: [], adminClaim: true, tokenRole: 'SUPREME_ADMIN' }).ok, false);
