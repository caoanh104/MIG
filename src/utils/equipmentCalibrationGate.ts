/**
 * MIG GĐ3: pure, fail-closed check for using Golden Board / jig / customer tool
 * at a production station. NO Firebase reads/writes or role authorization.
 *
 * Only trusted server code may load equipment/certificates and commit a usage
 * event; never use this helper as the sole authorization boundary on a client.
 */
export type Entity = 'MIG' | 'MVN' | 'MSG';
export type EquipmentKind = 'GOLDEN_BOARD' | 'JIG' | 'CUSTOMER_TOOL' | 'MEASURING_DEVICE';

export interface CalibrationCertificate {
  id: string;
  status: 'PENDING' | 'PASSED' | 'FAILED';
  sha256: string;
  calibratedAt: string;
  expiresAt: string; // Exclusive validity cutoff.
}

export interface EquipmentAsset {
  id: string;
  entity: Entity;
  code: string;
  kind: EquipmentKind;
  state: 'AVAILABLE' | 'QUARANTINED' | 'IN_REPAIR' | 'RETIRED';
  ownerKind: 'INTERNAL' | 'CUSTOMER';
  /** Required when ownerKind=CUSTOMER, but never treated as authorization. */
  customerOwnerId?: string;
  productCode: string;
  pcbRevision: string;
  allowedStationIds: string[];
  certificate: CalibrationCertificate | null;
}

export interface EquipmentUseAttempt {
  assetId: string;
  entity: Entity;
  productCode: string;
  pcbRevision: string;
  stationId: string;
  usedAt: string; // Server-controlled UTC ISO timestamp in production.
}

export type EquipmentBlockReason =
  | 'INVALID_ATTEMPT'
  | 'ASSET_NOT_FOUND'
  | 'ENTITY_MISMATCH'
  | 'ASSET_UNAVAILABLE'
  | 'OWNER_MISSING'
  | 'CONFIG_MISMATCH'
  | 'STATION_NOT_ALLOWED'
  | 'CERTIFICATE_MISSING'
  | 'CERTIFICATE_INVALID'
  | 'CALIBRATION_NOT_YET_EFFECTIVE'
  | 'CALIBRATION_EXPIRED';

export interface EquipmentUseSnapshot {
  readonly assetId: string;
  readonly assetCode: string;
  readonly assetKind: EquipmentKind;
  readonly entity: Entity;
  readonly productCode: string;
  readonly pcbRevision: string;
  readonly stationId: string;
  readonly usedAt: string;
  readonly calibrationCertificateId: string;
  readonly calibrationSha256: string;
  readonly calibratedAt: string;
  readonly calibrationExpiresAt: string;
}
export type EquipmentUseDecision =
  | { allowed: false; reason: EquipmentBlockReason }
  | { allowed: true; snapshot: Readonly<EquipmentUseSnapshot> };

const UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const SHA256 = /^[0-9a-fA-F]{64}$/;
const ENTITIES: readonly string[] = ['MIG', 'MVN', 'MSG'];

function dateValue(iso: string | undefined): number | null {
  if (typeof iso !== 'string' || !UTC_ISO.test(iso)) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  if (new Date(parsed).toISOString().slice(0, 19) !== iso.slice(0, 19)) return null;
  return parsed;
}

function validCode(value: string | undefined): boolean {
  return typeof value === 'string' && value.length >= 1 &&
    value.length <= 128 && value.trim() === value;
}

/** Evaluate one equipment record loaded from trusted storage. */
export function evaluateEquipmentUse(
  attempt: EquipmentUseAttempt,
  asset: EquipmentAsset | null
): EquipmentUseDecision {
  const at = dateValue(attempt.usedAt);
  if (
    at === null ||
    !ENTITIES.includes(attempt.entity) ||
    !validCode(attempt.assetId) ||
    !validCode(attempt.productCode) ||
    !validCode(attempt.pcbRevision) ||
    !validCode(attempt.stationId)
  ) {
    return { allowed: false, reason: 'INVALID_ATTEMPT' };
  }
  if (!asset || asset.id !== attempt.assetId) {
    return { allowed: false, reason: 'ASSET_NOT_FOUND' };
  }
  if (asset.entity !== attempt.entity) {
    return { allowed: false, reason: 'ENTITY_MISMATCH' };
  }
  if (asset.state !== 'AVAILABLE') {
    return { allowed: false, reason: 'ASSET_UNAVAILABLE' };
  }
  if (asset.ownerKind === 'CUSTOMER' && !validCode(asset.customerOwnerId)) {
    return { allowed: false, reason: 'OWNER_MISSING' };
  }
  if (
    !validCode(asset.code) ||
    asset.productCode !== attempt.productCode ||
    asset.pcbRevision !== attempt.pcbRevision
  ) {
    return { allowed: false, reason: 'CONFIG_MISMATCH' };
  }
  if (!Array.isArray(asset.allowedStationIds) ||
      !asset.allowedStationIds.includes(attempt.stationId)) {
    return { allowed: false, reason: 'STATION_NOT_ALLOWED' };
  }

  const cert = asset.certificate;
  if (!cert) {
    return { allowed: false, reason: 'CERTIFICATE_MISSING' };
  }
  const calibratedAt = dateValue(cert.calibratedAt);
  const expiresAt = dateValue(cert.expiresAt);
  if (
    !validCode(cert.id) ||
    cert.status !== 'PASSED' ||
    !SHA256.test(cert.sha256) ||
    calibratedAt === null ||
    expiresAt === null ||
    expiresAt <= calibratedAt
  ) {
    return { allowed: false, reason: 'CERTIFICATE_INVALID' };
  }
  if (at < calibratedAt) {
    return { allowed: false, reason: 'CALIBRATION_NOT_YET_EFFECTIVE' };
  }
  if (at >= expiresAt) {
    return { allowed: false, reason: 'CALIBRATION_EXPIRED' };
  }

  return {
    allowed: true,
    snapshot: Object.freeze({
      assetId: asset.id,
      assetCode: asset.code,
      assetKind: asset.kind,
      entity: asset.entity,
      productCode: attempt.productCode,
      pcbRevision: attempt.pcbRevision,
      stationId: attempt.stationId,
      usedAt: attempt.usedAt,
      calibrationCertificateId: cert.id,
      calibrationSha256: cert.sha256.toLowerCase(),
      calibratedAt: cert.calibratedAt,
      calibrationExpiresAt: cert.expiresAt
    })
  };
}
