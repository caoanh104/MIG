/**
 * MIG GĐ2: pure, fail-closed eligibility check for MES firmware/SOP scan.
 *
 * This module does not query Firebase or grant permissions. The eventual Cloud
 * Function MUST load these records from the named MIG database, authenticate
 * the caller and persist the snapshot in one idempotent transaction.
 * NEVER use this utility alone as a client-side security boundary.
 */
export type MigEntity = 'MIG' | 'MVN' | 'MSG';

export interface MesScanAttempt {
  entity: MigEntity;
  productCode: string;
  pcbRevision: string;
  bomRevision: string;
  stationId: string;
  serial: string;
  scannedAt: string; // Explicit UTC ISO 8601, not client-local time.
}

export interface FirmwareRelease {
  id: string;
  entity: MigEntity;
  productCode: string;
  pcbRevision: string;
  bomRevision: string;
  firmwareVersion: string;
  sha256: string;
  ecnId: string;
  sopRevisionId: string;
  status: 'DRAFT' | 'APPROVED' | 'OBSOLETE';
  effectiveAt: string;
  obsoleteAt?: string;
}

export interface EcnApproval {
  id: string;
  entity: MigEntity;
  productCode: string;
  pcbRevision: string;
  bomRevision: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  approvedAt: string;
}

export interface SopRelease {
  id: string;
  entity: MigEntity;
  productCode: string;
  pcbRevision: string;
  bomRevision: string;
  firmwareReleaseId: string;
  status: 'DRAFT' | 'TRIAL' | 'RELEASED' | 'OBSOLETE';
  effectiveAt: string;
  obsoleteAt?: string;
}

export type FirmwareGateReason =
  | 'SCAN_INVALID'
  | 'RELEASE_NOT_FOUND'
  | 'RELEASE_NOT_EFFECTIVE'
  | 'AMBIGUOUS_RELEASE'
  | 'RELEASE_METADATA_INVALID'
  | 'ECN_NOT_APPROVED'
  | 'SOP_NOT_RELEASED';

export interface FirmwareScanSnapshot {
  readonly serial: string;
  readonly stationId: string;
  readonly scannedAt: string;
  readonly entity: MigEntity;
  readonly productCode: string;
  readonly pcbRevision: string;
  readonly bomRevision: string;
  readonly firmwareReleaseId: string;
  readonly firmwareVersion: string;
  readonly firmwareSha256: string;
  readonly ecnId: string;
  readonly sopRevisionId: string;
}

export type FirmwareGateDecision =
  | { allowed: false; reason: FirmwareGateReason }
  | { allowed: true; snapshot: Readonly<FirmwareScanSnapshot> };

const UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const SHA256 = /^[0-9a-fA-F]{64}$/;
const ENTITIES: readonly string[] = ['MIG', 'MVN', 'MSG'];

function timestamp(iso: string | undefined): number | null {
  if (typeof iso !== 'string' || !UTC_ISO.test(iso)) return null;
  const value = Date.parse(iso);
  if (!Number.isFinite(value)) return null;
  // Date.parse can normalize impossible calendar days; reject that normalization.
  if (new Date(value).toISOString().slice(0, 19) !== iso.slice(0, 19)) return null;
  return value;
}

function nonblank(value: string | undefined): boolean {
  return typeof value === 'string' && value.length > 0 &&
    value.length <= 128 && value === value.trim();
}

function isEffective(
  status: string,
  requiredStatus: string,
  effectiveAt: string,
  obsoleteAt: string | undefined,
  at: number
): boolean {
  const start = timestamp(effectiveAt);
  const end = obsoleteAt == null ? null : timestamp(obsoleteAt);
  return status === requiredStatus &&
    start !== null &&
    start <= at &&
    (obsoleteAt == null || (end !== null && at < end));
}

function sameConfiguration(
  record: Pick<FirmwareRelease, 'entity' | 'productCode' | 'pcbRevision' | 'bomRevision'>,
  scan: MesScanAttempt
): boolean {
  return record.entity === scan.entity &&
    record.productCode === scan.productCode &&
    record.pcbRevision === scan.pcbRevision &&
    record.bomRevision === scan.bomRevision;
}

/**
 * Determine one valid release for one station scan, or fail closed.
 *
 * Caller must use a server-controlled timestamp; a client-supplied scannedAt
 * is suitable for replayable unit tests only, NOT authorization in production.
 */
export function evaluateFirmwareScan(
  scan: MesScanAttempt,
  releases: readonly FirmwareRelease[],
  ecns: readonly EcnApproval[],
  sops: readonly SopRelease[]
): FirmwareGateDecision {
  const at = timestamp(scan.scannedAt);
  if (
    at === null ||
    !ENTITIES.includes(scan.entity) ||
    !nonblank(scan.productCode) ||
    !nonblank(scan.pcbRevision) ||
    !nonblank(scan.bomRevision) ||
    !nonblank(scan.stationId) ||
    !nonblank(scan.serial)
  ) {
    return { allowed: false, reason: 'SCAN_INVALID' };
  }

  // Never fall back to another entity, product, PCB revision or BOM revision.
  const candidates = releases.filter((release) => sameConfiguration(release, scan));
  if (candidates.length === 0) {
    return { allowed: false, reason: 'RELEASE_NOT_FOUND' };
  }

  const effective = candidates.filter((release) =>
    isEffective(release.status, 'APPROVED', release.effectiveAt, release.obsoleteAt, at)
  );
  if (effective.length === 0) {
    return { allowed: false, reason: 'RELEASE_NOT_EFFECTIVE' };
  }
  if (effective.length !== 1) {
    // Two simultaneous approved releases: do not silently choose "latest".
    return { allowed: false, reason: 'AMBIGUOUS_RELEASE' };
  }

  const release = effective[0];
  if (
    !nonblank(release.id) ||
    !nonblank(release.firmwareVersion) ||
    !nonblank(release.ecnId) ||
    !nonblank(release.sopRevisionId) ||
    !SHA256.test(release.sha256)
  ) {
    return { allowed: false, reason: 'RELEASE_METADATA_INVALID' };
  }

  const ecn = ecns.find((item) => item.id === release.ecnId);
  if (
    !ecn ||
    !sameConfiguration(ecn, scan) ||
    ecn.status !== 'APPROVED' ||
    timestamp(ecn.approvedAt) === null ||
    (timestamp(ecn.approvedAt) as number) > at
  ) {
    return { allowed: false, reason: 'ECN_NOT_APPROVED' };
  }

  const sop = sops.find((item) => item.id === release.sopRevisionId);
  if (
    !sop ||
    !sameConfiguration(sop, scan) ||
    sop.firmwareReleaseId !== release.id ||
    !isEffective(sop.status, 'RELEASED', sop.effectiveAt, sop.obsoleteAt, at)
  ) {
    return { allowed: false, reason: 'SOP_NOT_RELEASED' };
  }

  return {
    allowed: true,
    snapshot: Object.freeze({
      serial: scan.serial,
      stationId: scan.stationId,
      scannedAt: scan.scannedAt,
      entity: scan.entity,
      productCode: scan.productCode,
      pcbRevision: scan.pcbRevision,
      bomRevision: scan.bomRevision,
      firmwareReleaseId: release.id,
      firmwareVersion: release.firmwareVersion,
      firmwareSha256: release.sha256.toLowerCase(),
      ecnId: ecn.id,
      sopRevisionId: sop.id
    })
  };
}
