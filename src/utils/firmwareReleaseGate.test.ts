import assert from 'node:assert/strict';
import {
  evaluateFirmwareScan,
  type EcnApproval,
  type FirmwareGateReason,
  type FirmwareRelease,
  type MesScanAttempt,
  type SopRelease
} from './firmwareReleaseGate';

const scan: MesScanAttempt = {
  entity: 'MIG',
  productCode: 'PCB-100',
  pcbRevision: 'R02',
  bomRevision: 'B03',
  stationId: 'ICT-01',
  serial: 'SN-000001',
  scannedAt: '2026-11-05T12:00:00Z'
};
const release: FirmwareRelease = {
  id: 'FW-RELEASE-01',
  entity: 'MIG',
  productCode: 'PCB-100',
  pcbRevision: 'R02',
  bomRevision: 'B03',
  firmwareVersion: '1.2.3',
  sha256: 'a'.repeat(64),
  ecnId: 'ECN-100',
  sopRevisionId: 'SOP-R02',
  status: 'APPROVED',
  effectiveAt: '2026-11-01T00:00:00Z'
};
const ecn: EcnApproval = {
  id: 'ECN-100',
  entity: 'MIG',
  productCode: 'PCB-100',
  pcbRevision: 'R02',
  bomRevision: 'B03',
  status: 'APPROVED',
  approvedAt: '2026-10-30T10:00:00Z'
};
const sop: SopRelease = {
  id: 'SOP-R02',
  entity: 'MIG',
  productCode: 'PCB-100',
  pcbRevision: 'R02',
  bomRevision: 'B03',
  firmwareReleaseId: 'FW-RELEASE-01',
  status: 'RELEASED',
  effectiveAt: '2026-11-01T00:00:00Z'
};

function judge(input: {
  scan?: MesScanAttempt;
  releases?: FirmwareRelease[];
  ecns?: EcnApproval[];
  sops?: SopRelease[];
} = {}) {
  return evaluateFirmwareScan(
    input.scan ?? scan,
    input.releases ?? [release],
    input.ecns ?? [ecn],
    input.sops ?? [sop]
  );
}
function denied(reason: FirmwareGateReason, input: Parameters<typeof judge>[0]) {
  assert.deepEqual(judge(input), { allowed: false, reason });
}

let executed = 0;
function test(name: string, check: () => void) {
  check();
  executed += 1;
  console.log('PASS GĐ2-' + String(executed).padStart(2, '0') + ' ' + name);
}

test('valid approved firmware + approved ECN + current SOP yields immutable snapshot', () => {
  const result = judge();
  assert.equal(result.allowed, true);
  if (!result.allowed) throw new Error('Expected ALLOW');
  assert.equal(result.snapshot.firmwareReleaseId, 'FW-RELEASE-01');
  assert.equal(result.snapshot.ecnId, 'ECN-100');
  assert.equal(result.snapshot.sopRevisionId, 'SOP-R02');
  assert.equal(result.snapshot.serial, 'SN-000001');
  assert.equal(result.snapshot.stationId, 'ICT-01');
  assert.equal(result.snapshot.firmwareSha256, 'a'.repeat(64));
  assert.equal(Object.isFrozen(result.snapshot), true);
});
test('missing serial is rejected', () => denied('SCAN_INVALID', {
  scan: { ...scan, serial: '' }
}));
test('missing station is rejected', () => denied('SCAN_INVALID', {
  scan: { ...scan, stationId: ' ' }
}));
test('invalid local time without timezone is rejected', () => denied('SCAN_INVALID', {
  scan: { ...scan, scannedAt: '2026-11-05T12:00:00' }
}));
test('impossible calendar date is rejected', () => denied('SCAN_INVALID', {
  scan: { ...scan, scannedAt: '2026-02-30T12:00:00Z' }
}));
test('wrong legal entity cannot use MIG release', () => denied('RELEASE_NOT_FOUND', {
  scan: { ...scan, entity: 'MVN' }
}));
test('wrong product cannot reuse firmware', () => denied('RELEASE_NOT_FOUND', {
  scan: { ...scan, productCode: 'PCB-200' }
}));
test('wrong PCB rev cannot reuse firmware', () => denied('RELEASE_NOT_FOUND', {
  scan: { ...scan, pcbRevision: 'R03' }
}));
test('wrong BOM rev cannot reuse firmware', () => denied('RELEASE_NOT_FOUND', {
  scan: { ...scan, bomRevision: 'B04' }
}));
test('draft release is not valid for scan', () => denied('RELEASE_NOT_EFFECTIVE', {
  releases: [{ ...release, status: 'DRAFT' }]
}));
test('obsolete release is not valid for scan', () => denied('RELEASE_NOT_EFFECTIVE', {
  releases: [{ ...release, status: 'OBSOLETE' }]
}));
test('future release cannot be activated early', () => denied('RELEASE_NOT_EFFECTIVE', {
  releases: [{ ...release, effectiveAt: '2026-11-07T00:00:00Z' }]
}));
test('release expires at obsoleteAt, exclusive', () => denied('RELEASE_NOT_EFFECTIVE', {
  releases: [{ ...release, obsoleteAt: scan.scannedAt }]
}));
test('malformed release effective timestamp is fail closed', () => denied('RELEASE_NOT_EFFECTIVE', {
  releases: [{ ...release, effectiveAt: 'not-a-date' }]
}));
test('two valid releases for same config are ambiguous, not auto-selected', () => denied('AMBIGUOUS_RELEASE', {
  releases: [release, { ...release, id: 'FW-RELEASE-02', firmwareVersion: '1.2.4' }]
}));
test('one obsolete sibling does not block one current release', () => {
  const result = judge({ releases: [{ ...release, id: 'OLD', status: 'OBSOLETE' }, release] });
  assert.equal(result.allowed, true);
});
test('missing firmware SHA256 rejects release', () => denied('RELEASE_METADATA_INVALID', {
  releases: [{ ...release, sha256: '' }]
}));
test('invalid firmware SHA256 rejects release', () => denied('RELEASE_METADATA_INVALID', {
  releases: [{ ...release, sha256: 'a'.repeat(63) + 'x' }]
}));
test('missing ECN denies scan', () => denied('ECN_NOT_APPROVED', { ecns: [] }));
test('pending ECN denies scan', () => denied('ECN_NOT_APPROVED', {
  ecns: [{ ...ecn, status: 'PENDING_APPROVAL' }]
}));
test('rejected ECN denies scan', () => denied('ECN_NOT_APPROVED', {
  ecns: [{ ...ecn, status: 'REJECTED' }]
}));
test('ECN approved only after scan cannot retro-authorize scan', () => denied('ECN_NOT_APPROVED', {
  ecns: [{ ...ecn, approvedAt: '2026-11-06T00:00:00Z' }]
}));
test('wrong-entity ECN cannot authorize release', () => denied('ECN_NOT_APPROVED', {
  ecns: [{ ...ecn, entity: 'MSG' }]
}));
test('wrong PCB revision ECN cannot authorize release', () => denied('ECN_NOT_APPROVED', {
  ecns: [{ ...ecn, pcbRevision: 'R99' }]
}));
test('missing SOP denies scan', () => denied('SOP_NOT_RELEASED', { sops: [] }));
test('draft SOP denies scan', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, status: 'DRAFT' }]
}));
test('trial SOP denies scan', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, status: 'TRIAL' }]
}));
test('obsolete SOP denies scan', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, status: 'OBSOLETE' }]
}));
test('SOP becoming effective tomorrow denies scan', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, effectiveAt: '2026-11-06T00:00:00Z' }]
}));
test('SOP obsolete timestamp at scan time is exclusive', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, obsoleteAt: scan.scannedAt }]
}));
test('SOP linked to another release cannot be substituted', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, firmwareReleaseId: 'FW-OTHER' }]
}));
test('wrong-entity SOP denies scan', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, entity: 'MVN' }]
}));
test('wrong-BOM SOP denies scan', () => denied('SOP_NOT_RELEASED', {
  sops: [{ ...sop, bomRevision: 'B04' }]
}));

console.log('firmwareReleaseGate.test.ts: ' + executed + '/' + executed + ' PASS (pure domain only; NOT Firestore UAT)');
