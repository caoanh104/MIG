import assert from 'node:assert/strict';
import {
  buildLinkKeys,
  docButtons,
  emptyDocSettings,
  nextRevisionLabel,
  type DocRegisterRecord,
} from './docControl';
import type { ERPUserAccount } from '../types/erp';

assert.equal(nextRevisionLabel([], 'ALPHA'), 'A');
assert.equal(nextRevisionLabel(['A'], 'ALPHA'), 'B');
assert.equal(nextRevisionLabel(['A', 'B', 'Y'], 'ALPHA'), 'Z');
assert.equal(nextRevisionLabel(['Z'], 'ALPHA'), 'AA');
assert.equal(nextRevisionLabel(['AA', 'Z'], 'ALPHA'), 'AB');
assert.equal(nextRevisionLabel([], 'NUMERIC'), '1.0');
assert.equal(nextRevisionLabel(['1.0'], 'NUMERIC'), '1.1');
assert.equal(nextRevisionLabel(['1.0', '1.9'], 'NUMERIC'), '1.10');

const keys = buildLinkKeys({
  productCodes: ['MIG-4G-C8i', 'bad code'],
  modelCodes: ['M1'],
  pcbRevs: ['A3'],
  contractIds: ['hd-01'],
  planIds: ['plan_1'],
  lotIds: ['lot-9'],
});
assert.deepEqual(keys, ['p:MIG-4G-C8i', 'm:MIG-4G-C8i:M1', 'pcb:MIG-4G-C8i:A3', 'c:hd-01', 'plan:plan_1', 'lot:lot-9']);
assert.deepEqual(buildLinkKeys({
  productCodes: ['có dấu'],
  modelCodes: [],
  pcbRevs: [],
  contractIds: [],
  planIds: [],
  lotIds: [],
}), []);

function user(overrides: Partial<ERPUserAccount> = {}): ERPUserAccount {
  return {
    id: 'staff-1',
    email: 'staff@mig.com.vn',
    fullName: 'Nhân viên',
    title: 'CV',
    departmentCode: 'PHONG_KINH_DOANH',
    departmentName: 'Kinh doanh',
    role: 'STAFF',
    entity: 'MIG',
    status: 'ACTIVE',
    updatedAt: '2026-11-04T00:00:00.000Z',
    ...overrides,
  };
}

const register = {
  entity: 'MIG',
  folderGroup: '01',
  archived: false,
  currentRevisionId: '',
} as Pick<DocRegisterRecord, 'entity' | 'folderGroup' | 'archived' | 'currentRevisionId'>;

const settings = emptyDocSettings('MIG');
settings.authorDepartments = { '01': ['PHONG_KINH_DOANH'] };
settings.controllerProfileIds = ['controller-1'];
settings.approverProfileIds = { '01': ['approver-1'] };

const authorButtons = docButtons({
  user: user(),
  settings,
  register,
  revision: null,
  otherOpen: false,
});
assert.equal(authorButtons.canCreate, true);
assert.equal(docButtons({ user: user(), settings, register, revision: null, otherOpen: true }).canCreate, false);
assert.equal(docButtons({
  user: user({ departmentCode: 'PHONG_QA_QC' }),
  settings,
  register,
  revision: null,
  otherOpen: false,
}).canCreate, false);

const draftButtons = docButtons({
  user: user(),
  settings,
  register,
  revision: { id: 'r', status: 'DRAFT', approvalState: 'NONE', authorUid: 'staff-1', files: [] },
  otherOpen: false,
});
assert.equal(draftButtons.canEdit, true);
assert.equal(draftButtons.canSubmitTrial, true);
assert.equal(draftButtons.canSubmitRelease, true);
assert.equal(docButtons({
  user: user({ id: 'other' }),
  settings,
  register,
  revision: { id: 'r', status: 'DRAFT', approvalState: 'NONE', authorUid: 'staff-1', files: [] },
  otherOpen: false,
}).canEdit, false);

const pending = docButtons({
  user: user({ id: 'approver-1', role: 'DEPT_HEAD' }),
  settings,
  register,
  revision: { id: 'r', status: 'DRAFT', approvalState: 'PENDING', authorUid: 'staff-1', files: [] },
  otherOpen: false,
  approverUids: ['approver-1'],
  requesterUid: 'staff-1',
});
assert.equal(pending.canApprove, true);
assert.equal(docButtons({
  user: user(),
  settings,
  register,
  revision: { id: 'r', status: 'DRAFT', approvalState: 'PENDING', authorUid: 'staff-1', files: [] },
  otherOpen: false,
  approverUids: ['staff-1'],
  requesterUid: 'staff-1',
}).canApprove, false);

const missing = docButtons({ user: user(), settings: null, register, revision: null, otherOpen: false });
assert.equal(missing.canCreate, false);
assert.match(missing.reason || '', /Chưa cấu hình/);

console.log('docControl.test.ts: passed');
