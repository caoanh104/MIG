import assert from 'node:assert/strict';
import {
  evaluateEquipmentUse,
  type EquipmentAsset,
  type EquipmentBlockReason,
  type EquipmentUseAttempt
} from './equipmentCalibrationGate';

const attempt: EquipmentUseAttempt = {
  assetId: 'JIG-01',
  entity: 'MIG',
  productCode: 'PCB-100',
  pcbRevision: 'R02',
  stationId: 'ICT-01',
  usedAt: '2026-11-05T12:00:00Z'
};

const asset: EquipmentAsset = {
  id: 'JIG-01',
  entity: 'MIG',
  code: 'JIG-001',
  kind: 'JIG',
  state: 'AVAILABLE',
  ownerKind: 'INTERNAL',
  productCode: 'PCB-100',
  pcbRevision: 'R02',
  allowedStationIds: ['ICT-01', 'FCT-02'],
  certificate: {
    id: 'CAL-2026-001',
    status: 'PASSED',
    sha256: 'A'.repeat(64),
    calibratedAt: '2026-11-01T00:00:00Z',
    expiresAt: '2026-12-01T00:00:00Z'
  }
};

function judge(input: {
  attempt?: EquipmentUseAttempt;
  asset?: EquipmentAsset | null;
} = {}) {
  return evaluateEquipmentUse(input.attempt ?? attempt, input.asset === undefined ? asset : input.asset);
}
function denied(reason: EquipmentBlockReason, input: Parameters<typeof judge>[0]) {
  assert.deepEqual(judge(input), { allowed: false, reason });
}
let count = 0;
function test(name: string, fn: () => void) {
  fn();
  count++;
  console.log('PASS GĐ3-' + String(count).padStart(2, '0') + ' ' + name);
}

test('valid jig with current calibration and station is accepted', () => {
  const result = judge();
  assert.equal(result.allowed, true);
  if (!result.allowed) throw Error('Expected allowed');
  assert.equal(result.snapshot.assetId, 'JIG-01');
  assert.equal(result.snapshot.calibrationCertificateId, 'CAL-2026-001');
  assert.equal(result.snapshot.calibrationSha256, 'a'.repeat(64));
  assert.equal(result.snapshot.stationId, 'ICT-01');
  assert.equal(Object.isFrozen(result.snapshot), true);
});

test('customer-supplied tool with ownership recorded is accepted', () => {
  const result = judge({ asset: { ...asset, kind: 'CUSTOMER_TOOL', ownerKind: 'CUSTOMER', customerOwnerId: 'CUST-001' } });
  assert.equal(result.allowed, true);
});
test('Golden Board with certified calibration is accepted', () => {
  assert.equal(judge({ asset: { ...asset, kind: 'GOLDEN_BOARD' } }).allowed, true);
});
test('measuring device with certified calibration is accepted', () => {
  assert.equal(judge({ asset: { ...asset, kind: 'MEASURING_DEVICE' } }).allowed, true);
});
test('unknown asset is denied', () => denied('ASSET_NOT_FOUND', { asset: null }));
test('asset ID mismatch is denied', () => denied('ASSET_NOT_FOUND', {
  attempt: { ...attempt, assetId: 'JIG-OTHER' }
}));
test('local timezone without Z is denied', () => denied('INVALID_ATTEMPT', {
  attempt: { ...attempt, usedAt: '2026-11-05T12:00:00' }
}));
test('impossible calendar day is denied', () => denied('INVALID_ATTEMPT', {
  attempt: { ...attempt, usedAt: '2026-02-30T12:00:00Z' }
}));
test('whitespace station code is denied', () => denied('INVALID_ATTEMPT', {
  attempt: { ...attempt, stationId: ' ICT-01' }
}));
test('other-entity actor cannot use MIG equipment', () => denied('ENTITY_MISMATCH', {
  attempt: { ...attempt, entity: 'MVN' }
}));
test('quarantined asset cannot be used', () => denied('ASSET_UNAVAILABLE', {
  asset: { ...asset, state: 'QUARANTINED' }
}));
test('equipment in repair cannot be used', () => denied('ASSET_UNAVAILABLE', {
  asset: { ...asset, state: 'IN_REPAIR' }
}));
test('retired equipment cannot be used', () => denied('ASSET_UNAVAILABLE', {
  asset: { ...asset, state: 'RETIRED' }
}));
test('customer equipment without owner record cannot be used', () => denied('OWNER_MISSING', {
  asset: { ...asset, kind: 'CUSTOMER_TOOL', ownerKind: 'CUSTOMER', customerOwnerId: '' }
}));
test('wrong product cannot use fixture', () => denied('CONFIG_MISMATCH', {
  attempt: { ...attempt, productCode: 'PCB-200' }
}));
test('wrong PCB revision cannot use fixture', () => denied('CONFIG_MISMATCH', {
  attempt: { ...attempt, pcbRevision: 'R03' }
}));
test('blank equipment code is denied', () => denied('CONFIG_MISMATCH', {
  asset: { ...asset, code: '' }
}));
test('wrong station cannot use this jig', () => denied('STATION_NOT_ALLOWED', {
  attempt: { ...attempt, stationId: 'OQC-03' }
}));
test('equipment with no allowed stations is denied', () => denied('STATION_NOT_ALLOWED', {
  asset: { ...asset, allowedStationIds: [] }
}));
test('missing certificate is denied', () => denied('CERTIFICATE_MISSING', {
  asset: { ...asset, certificate: null }
}));
test('pending calibration is denied', () => denied('CERTIFICATE_INVALID', {
  asset: { ...asset, certificate: { ...asset.certificate!, status: 'PENDING' } }
}));
test('failed calibration is denied', () => denied('CERTIFICATE_INVALID', {
  asset: { ...asset, certificate: { ...asset.certificate!, status: 'FAILED' } }
}));
test('blank certificate ID is denied', () => denied('CERTIFICATE_INVALID', {
  asset: { ...asset, certificate: { ...asset.certificate!, id: '' } }
}));
test('missing hash is denied', () => denied('CERTIFICATE_INVALID', {
  asset: { ...asset, certificate: { ...asset.certificate!, sha256: '' } }
}));
test('invalid SHA256 character is denied', () => denied('CERTIFICATE_INVALID', {
  asset: { ...asset, certificate: { ...asset.certificate!, sha256: 'a'.repeat(63) + 'x' } }
}));
test('invalid calibration datetime is denied', () => denied('CERTIFICATE_INVALID', {
  asset: { ...asset, certificate: { ...asset.certificate!, calibratedAt: '2026-02-30T00:00:00Z' } }
}));
test('expiry before calibration start is denied', () => denied('CERTIFICATE_INVALID', {
  asset: { ...asset, certificate: { ...asset.certificate!, expiresAt: '2026-10-01T00:00:00Z' } }
}));
test('calibration not yet effective is denied', () => denied('CALIBRATION_NOT_YET_EFFECTIVE', {
  asset: { ...asset, certificate: { ...asset.certificate!, calibratedAt: '2026-11-06T00:00:00Z' } }
}));
test('expiry at exact scan timestamp blocks immediately', () => denied('CALIBRATION_EXPIRED', {
  asset: { ...asset, certificate: { ...asset.certificate!, expiresAt: attempt.usedAt } }
}));
test('previously expired equipment is denied', () => denied('CALIBRATION_EXPIRED', {
  asset: { ...asset, certificate: { ...asset.certificate!, expiresAt: '2026-11-03T00:00:00Z' } }
}));
test('usage exactly at calibration start is allowed', () => {
  assert.equal(judge({ attempt: { ...attempt, usedAt: asset.certificate!.calibratedAt } }).allowed, true);
});
test('one millisecond before expiry is allowed', () => {
  assert.equal(judge({ attempt: { ...attempt, usedAt: '2026-11-30T23:59:59.999Z' } }).allowed, true);
});

console.log('equipmentCalibrationGate.test.ts: ' + count + '/' + count + ' PASS (pure domain only; NOT server/UAT)');
