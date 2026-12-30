import assert from 'node:assert/strict';
import { GRANT_TTL_MS } from './uploadGrant';
import {
  decideProductionRfqFileGrant,
  mergeProductionRfqReadGrant,
  mergeProductionRfqUploadGrant,
  productionRfqExistingCount,
  RFQ_FILE_TTL_MS,
  RFQ_MAX_BYTES,
  type ProductionRfqFileGrantInput,
} from './productionRfqGrant';

const NOW = 1_700_000_000_000;
const PNG = { leaf: 'bangve001.png', contentType: 'image/png', size: 2048 };

function input(overrides: Partial<ProductionRfqFileGrantInput> = {}): ProductionRfqFileGrantInput {
  return {
    signedIn: true,
    emailVerified: true,
    uid: 'kd-1',
    lockedClaim: false,
    adminClaim: false,
    tokenRole: 'STAFF',
    profileStatus: 'ACTIVE',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
    role: 'STAFF',
    leadId: 'lead-081',
    recordExists: true,
    recordEntity: 'MIG',
    existingCount: 0,
    mode: 'upload',
    files: [PNG],
    nowMs: NOW,
    ...overrides,
  };
}

const allow = (overrides: Partial<ProductionRfqFileGrantInput> = {}) => {
  const decision = decideProductionRfqFileGrant(input(overrides));
  assert.equal(decision.ok, true, JSON.stringify(decision));
  if (decision.ok) assert.equal(decision.expiresAt, NOW + RFQ_FILE_TTL_MS);
};

const deny = (overrides: Partial<ProductionRfqFileGrantInput>, code: string, messageIncludes?: string) => {
  const decision = decideProductionRfqFileGrant(input(overrides));
  assert.equal(decision.ok, false, JSON.stringify(decision));
  if (!decision.ok) {
    assert.equal(decision.code, code);
    if (messageIncludes) assert.match(decision.message, new RegExp(messageIncludes));
  }
};

allow();
allow({ files: [{ leaf: 'mohinh001.step', contentType: 'model/step', size: 100 }] });
allow({ files: [{ leaf: 'bangve001.dwg', contentType: 'application/acad', size: 100 }] });
allow({ role: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' });
allow({ extraDepartmentCodes: ['PHONG_KINH_DOANH'], departmentCode: 'PHONG_QA_QC' });
deny({ signedIn: false }, 'unauthenticated');
deny({ leadId: 'lead 1' }, 'invalid-argument', 'Mã cơ hội');
deny({ recordExists: false }, 'not-found');
deny({ emailVerified: false }, 'permission-denied', 'xác minh');
deny({ lockedClaim: true }, 'permission-denied', 'khóa');
deny({ departmentCode: 'KHOI_SAN_XUAT_MES' }, 'permission-denied', 'Kinh doanh');
deny({ departmentCode: 'PHONG_QA_QC' }, 'permission-denied', 'Kinh doanh');
deny({ entity: 'MVN', recordEntity: 'MIG' }, 'permission-denied', 'pháp nhân');
deny({ files: [] }, 'invalid-argument', 'Cần chọn');
deny({ files: [{ leaf: 'note.docx', contentType: 'application/pdf', size: 10 }] }, 'invalid-argument');
deny({ files: [{ ...PNG, size: RFQ_MAX_BYTES + 1 }] }, 'invalid-argument', '50 MB');
deny({ existingCount: 10 }, 'invalid-argument', '10 tệp');
deny({ existingCount: 9, files: [PNG, { ...PNG, leaf: 'bangve002.png' }] }, 'invalid-argument', '10 tệp');

allow({ mode: 'read', files: [], departmentCode: 'KHOI_SAN_XUAT_MES' });
allow({ mode: 'read', files: [] });
deny({ mode: 'read', files: [], departmentCode: 'PHONG_QA_QC' }, 'permission-denied', 'xem');
deny({ mode: 'read', files: [], entity: 'MVN', departmentCode: 'KHOI_SAN_XUAT_MES' }, 'permission-denied');
deny({ mode: 'read', files: [], entity: 'ALL', departmentCode: 'PHONG_QA_QC' }, 'permission-denied', 'xem');
allow({ mode: 'read', files: [], entity: 'ALL', departmentCode: 'KHOI_SAN_XUAT_MES' });
allow({ mode: 'read', files: [], entity: 'ALL', departmentCode: 'PHONG_KINH_DOANH' });

const path = 'mig-rfq/MIG/lead-081/kd-1/bangve001.png';
assert.equal(productionRfqExistingCount('lead-081', 'MIG', [{ storagePath: path }]), 1);
assert.equal(productionRfqExistingCount('lead-081', 'MVN', [{ storagePath: path }]), 0);
assert.equal(productionRfqExistingCount('lead-other', 'MIG', [{ storagePath: path }]), 0);
assert.equal(productionRfqExistingCount('lead-081', 'MIG', [{ storagePath: 'mig-pcost/MIG/pcost-x/kd-1/a.xlsx' }]), 0);

const merged = mergeProductionRfqUploadGrant({ admin: true, migPcostUp: 'pcost-1' }, 'lead-081', 'MIG', NOW + GRANT_TTL_MS);
assert.equal(merged.admin, true);
assert.equal(merged.migPcostUp, 'pcost-1');
assert.equal(merged.migRfqUp, 'lead-081');
assert.equal(merged.migRfqUpEnt, 'MIG');
const readMerged = mergeProductionRfqReadGrant(merged, 'lead-081', 'MIG', NOW + GRANT_TTL_MS);
assert.equal(readMerged.migRfqUp, 'lead-081');
assert.equal(readMerged.migRfqRd, 'lead-081');

console.log('productionRfqGrant.test.ts: ok');
