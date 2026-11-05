/**
 * Hàm kiểm soát tài liệu kỹ thuật.
 * grantDocFile chạy bằng mig-upload-grant (chỉ đọc Firestore, ghi claim).
 * Các hàm đổi trạng thái chạy bằng mig-doc-control.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type DocumentSnapshot, type Transaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  addMonthsIso,
  appendHistory,
  decideApproval,
  decideObsolete,
  decideSubmit,
  hoChiMinhToday,
  isBoardActor,
  isGroupApprover,
  planActivation,
  type ActivationRevision,
  type ActorInput,
  type DocCode,
  type DocFail,
  type StatusEvent,
  type TrialApproverMode,
} from './docControl';
import {
  claimsByteLength,
  decideDocFileGrant,
  DOC_CONTROL_SERVICE_ACCOUNT,
  docGrantScope,
  mergeDocReadGrant,
  mergeDocUploadGrant,
} from './docFileGrant';
import { UPLOAD_GRANT_SERVICE_ACCOUNT, type UploadFileIntent } from './uploadGrant';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const MODULE = '21_KIEM_SOAT_TAI_LIEU';

function db() {
  return getFirestore(DATABASE_ID);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function stringList(value: unknown, max = 40): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map((item) => item.trim()).slice(0, max);
}

function stringMap(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string[]> = {};
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) out[key] = stringList(list, 20);
  return out;
}

function asFiles(value: unknown): UploadFileIntent[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new HttpsError('invalid-argument', 'Danh sách tệp không hợp lệ.');
  return value.map((item) => {
    const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      leaf: typeof row.leaf === 'string' ? row.leaf : '',
      contentType: typeof row.contentType === 'string' ? row.contentType : '',
      size: typeof row.size === 'number' ? row.size : Number.NaN,
    };
  });
}

function fail(decision: DocFail): never {
  throw new HttpsError(decision.code as DocCode, decision.message);
}

interface StaffActor extends ActorInput {
  email: string;
  fullName: string;
}

function actorFromDoc(uid: string, email: string, token: Record<string, unknown>, snap: DocumentSnapshot | null): StaffActor {
  const data = snap?.exists ? snap.data() || {} : {};
  const kind = text(data.accountKind);
  // Verify Auth's asserted address against this specific persisted MIG profile;
  // a shared-Auth UID or recently re-bound email must never inherit stale role.
  const profileEmail = text(data.email).toLowerCase();
  const emailBound = Boolean(snap?.exists) && email.length > 0 && profileEmail === email;
  return {
    signedIn: true,
    emailVerified: token.email_verified === true && emailBound,
    lockedClaim: token.locked === true || token.passwordResetRequired === true || data.authPasswordResetRequired === true,
    uid,
    profileId: snap?.exists ? snap.id : '',
    profileStatus: snap?.exists ? text(data.status) || '' : null,
    role: text(data.role),
    departmentCode: text(data.departmentCode),
    entity: text(data.entity),
    adminClaim: token.admin === true,
    tokenRole: typeof token.role === 'string' ? token.role : '',
    accountKind: kind,
    email,
    fullName: text(data.fullName) || email || uid,
  };
}

async function resolveActor(uid: string, email: string, token: Record<string, unknown>, tx?: Transaction): Promise<StaffActor> {
  const read = async (id: string) => { const ref = db().collection('erp_users').doc(id); return tx ? tx.get(ref) : ref.get(); };
  const uidSnap = await read(uid);
  if (uidSnap.exists) return actorFromDoc(uid, email, token, uidSnap);
  if (!email.includes('@')) return actorFromDoc(uid, email, token, uidSnap.exists ? uidSnap : null);
  const indexRef = db().collection('erp_user_by_email').doc(email);
  const index = tx ? await tx.get(indexRef) : await indexRef.get();
  const profileId = index.exists ? text(index.get('profileId')) : '';
  if (!profileId || profileId === uid) return actorFromDoc(uid, email, token, uidSnap.exists ? uidSnap : null);
  const linked = await read(profileId);
  return actorFromDoc(uid, email, token, linked.exists ? linked : (uidSnap.exists ? uidSnap : null));
}

function liveAuthDenied(user: {
  disabled: boolean;
  email?: string;
  emailVerified?: boolean;
  customClaims?: Record<string, unknown>;
}, tokenEmail: string): boolean {
  // getAuth().getUser(uid) is already fetched by every callable; no extra SDK read.
  // Reject valid-looking stale ID tokens after Auth address / verification changes.
  return user.disabled || user.customClaims?.passwordResetRequired === true ||
    user.emailVerified !== true ||
    text(user.email).toLowerCase() !== tokenEmail;
}

function assertFresh(before: StaffActor, after: StaffActor, disabled: boolean) {
  if (!after.profileId || !after.role) throw new HttpsError('permission-denied', 'Cần hồ sơ MIG đang hoạt động.');
  if (disabled || after.lockedClaim) throw new HttpsError('permission-denied', 'Tài khoản đang bị khóa.');
  if (after.accountKind === 'CUSTOMER') throw new HttpsError('permission-denied', 'Tài khoản khách không dùng phân hệ này.');
  const status = after.profileStatus ?? '';
  if ((before.profileId && !after.profileId) || (status !== '' && status !== 'ACTIVE')) {
    throw new HttpsError('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
}

function historyOf(value: unknown): StatusEvent[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item === 'object').slice(-40) as StatusEvent[];
}

function event(actor: StaffActor, from: string, to: string, comment: string, at: string): StatusEvent {
  return { at, by: actor.fullName, byUid: actor.uid, from, to, comment };
}

async function writeAudit(
  tx: Transaction,
  actor: StaffActor,
  action: string,
  targetId: string,
  targetCode: string,
  summary: string,
  entity: string
) {
  const ref = db().collection('erp_audit_logs').doc(`aud-doc-${Date.now()}-${Math.floor(Math.random() * 1000)}`);
  tx.set(ref, {
    id: ref.id,
    timestamp: new Date().toLocaleString('vi-VN'),
    actorEmail: actor.email || 'system@mig.com.vn',
    actorName: actor.fullName,
    actorRole: actor.role || actor.tokenRole || 'STAFF',
    departmentName: actor.departmentCode,
    entity: entity === 'MVN' || entity === 'MSG' ? entity : 'MIG',
    moduleCode: MODULE,
    subsystem: MODULE,
    actionType: action,
    action,
    targetId,
    targetCode,
    summary,
  });
}

interface SettingsView {
  exists: boolean;
  controllerProfileIds: string[];
  authorDepartments: Record<string, string[]>;
  approverProfileIds: Record<string, string[]>;
  approverDeptHeads: Record<string, string[]>;
  trialApproverMode: TrialApproverMode;
  reviewIntervalMonths: number;
  fileReaderDepartmentsFor: (group: string) => string[];
}

function readSettings(snap: DocumentSnapshot | null): SettingsView {
  const data = snap?.exists ? snap.data() || {} : {};
  const mode = text(data.trialApproverMode);
  const months = typeof data.reviewIntervalMonths === 'number' ? data.reviewIntervalMonths : 12;
  const readers = stringMap(data.defaultFileReaders);
  return {
    exists: snap?.exists === true && data.kind === 'DOC_CONTROL',
    controllerProfileIds: stringList(data.controllerProfileIds, 20),
    authorDepartments: stringMap(data.authorDepartments),
    approverProfileIds: stringMap(data.approverProfileIds),
    approverDeptHeads: stringMap(data.approverDeptHeads),
    trialApproverMode: mode === 'DEPT_HEAD_ONLY' || mode === 'NONE' ? mode : 'SAME',
    reviewIntervalMonths: months >= 1 && months <= 36 ? months : 12,
    fileReaderDepartmentsFor: (group: string) => readers[group] || [],
  };
}

async function resolveApproverUids(
  profileIds: string[],
  departments: string[],
  entity: string,
  includeProfiles: boolean
): Promise<string[]> {
  const ids = new Set<string>();
  if (includeProfiles) {
    for (const profileId of profileIds) {
      if (!profileId) continue;
      ids.add(profileId);
      const snap = await db().collection('erp_users').doc(profileId).get();
      const email = snap.exists ? text(snap.get('email')).toLowerCase() : '';
      if (!email.includes('@')) continue;
      try {
        const user = await getAuth().getUserByEmail(email);
        if (user.uid) ids.add(user.uid);
      } catch (error) {
        const code = (error as { code?: string }).code || '';
        if (code !== 'auth/user-not-found') throw error;
      }
    }
  }
  for (const department of departments) {
    const snap = await db().collection('erp_users').where('departmentCode', '==', department).get();
    for (const docSnap of snap.docs) {
      if (text(docSnap.get('role')) !== 'DEPT_HEAD') continue;
      if (text(docSnap.get('status')) !== 'ACTIVE') continue;
      if (text(docSnap.get('accountKind')) === 'CUSTOMER') continue;
      const ent = text(docSnap.get('entity'));
      if (ent !== entity && ent !== 'ALL') continue;
      ids.add(docSnap.id);
      const email = text(docSnap.get('email')).toLowerCase();
      if (!email.includes('@')) continue;
      try {
        const user = await getAuth().getUserByEmail(email);
        if (user.uid) ids.add(user.uid);
      } catch (error) {
        const code = (error as { code?: string }).code || '';
        if (code !== 'auth/user-not-found') throw error;
      }
    }
  }
  return [...ids].slice(0, 40);
}

function revisionFiles(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') as Array<Record<string, unknown>> : [];
}

export const grantDocFile = onCall({
  region: REGION,
  serviceAccount: UPLOAD_GRANT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const revisionId = text(request.data?.revisionId);
  const mode: 'read' | 'upload' = request.data?.mode === 'read' ? 'read' : 'upload';
  const files = asFiles(request.data?.files);
  const actor = await resolveActor(uid, email, token);
  const revSnap = /^doc-(mig|mvn|msg)-/.test(revisionId)
    ? await db().collection('erp_doc_revisions').doc(revisionId).get()
    : null;
  const docId = revSnap?.exists ? text(revSnap.get('docId')) : '';
  const regSnap = docId ? await db().collection('erp_doc_register').doc(docId).get() : null;
  const entity = regSnap?.exists ? text(regSnap.get('entity')) : '';
  const settingsSnap = entity ? await db().collection('erp_settings').doc(`doc-control-${entity}`).get() : null;
  const settings = readSettings(settingsSnap);
  const group = revSnap?.exists ? text(revSnap.get('folderGroup')) : '';
  const decisionInput = {
    signedIn: true,
    emailVerified: actor.emailVerified,
    uid,
    lockedClaim: actor.lockedClaim,
    adminClaim: actor.adminClaim,
    tokenRole: actor.tokenRole,
    profileStatus: actor.profileStatus,
    profileId: actor.profileId,
    departmentCode: actor.departmentCode,
    entity: actor.entity,
    role: actor.role,
    accountKind: actor.accountKind,
    revisionId,
    mode,
    revisionExists: revSnap?.exists === true,
    registerExists: regSnap?.exists === true,
    recordEntity: entity,
    docId,
    folderGroup: group,
    revisionStatus: revSnap?.exists ? text(revSnap.get('status')) : '',
    approvalState: revSnap?.exists ? text(revSnap.get('approvalState')) : '',
    authorUid: revSnap?.exists ? text(revSnap.get('authorUid')) : '',
    existingFileCount: revSnap?.exists ? revisionFiles(revSnap.get('files')).length : 0,
    archived: regSnap?.exists ? regSnap.get('archived') === true : false,
    fileReaderDepartments: regSnap?.exists ? stringList(regSnap.get('fileReaderDepartments'), 10) : [],
    controllerProfileIds: settings.controllerProfileIds,
    approverProfileIds: settings.approverProfileIds[group] || [],
    approverDeptHeads: settings.approverDeptHeads[group] || [],
    settingsExists: settings.exists,
    files,
    nowMs: Date.now(),
  };
  let decision = decideDocFileGrant(decisionInput);
  if (!decision.ok) throw new HttpsError(decision.code, decision.message);
  const user = await getAuth().getUser(uid);
  const fresh = await resolveActor(uid, email, token);
  assertFresh(actor, fresh, liveAuthDenied(user, email));
  const freshRev = await db().collection('erp_doc_revisions').doc(revisionId).get();
  if (!freshRev.exists || text(freshRev.get('status')) !== text(revSnap?.get('status')) || text(freshRev.get('approvalState')) !== text(revSnap?.get('approvalState'))) {
    throw new HttpsError('failed-precondition', 'Phiên bản vừa đổi trạng thái. Hãy thử lại.');
  }
  decision = decideDocFileGrant({ ...decisionInput, ...fresh, nowMs: Date.now() });
  if (!decision.ok) throw new HttpsError(decision.code, decision.message);
  const scope = docGrantScope(entity, docId, revisionId);
  const previous = (user.customClaims || {}) as Record<string, unknown>;
  const nextClaims = mode === 'read'
    ? mergeDocReadGrant(previous, scope, decision.expiresAt)
    : mergeDocUploadGrant(previous, scope, decision.expiresAt);
  if (claimsByteLength(nextClaims) >= 1000) {
    throw new HttpsError('failed-precondition', 'Không cấp thêm được quyền tệp vì token đã đầy. Hãy đăng nhập lại.');
  }
  await getAuth().setCustomUserClaims(uid, nextClaims);
  await db().collection('erp_audit_logs').doc(`aud-doc-grant-${Date.now()}`).set({
    id: `aud-doc-grant-${Date.now()}`,
    timestamp: new Date().toLocaleString('vi-VN'),
    actorEmail: actor.email,
    actorName: actor.fullName,
    actorRole: actor.role || 'STAFF',
    departmentName: actor.departmentCode,
    entity: entity === 'MVN' || entity === 'MSG' ? entity : 'MIG',
    moduleCode: MODULE,
    subsystem: MODULE,
    actionType: 'DOC_FILE_GRANT',
    action: 'DOC_FILE_GRANT',
    targetId: revisionId,
    targetCode: text(revSnap?.get('code')),
    summary: mode === 'read' ? 'Cấp quyền mở tệp 10 phút.' : 'Cấp quyền tải tệp 10 phút.',
  });
  return {
    mode,
    entity,
    docId,
    revisionId,
    expiresAt: decision.expiresAt,
    storagePrefix: `mig-docs/${entity}/${docId}/${revisionId}/${uid}/`,
  };
});

export const submitDocRevision = onCall({
  region: REGION,
  serviceAccount: DOC_CONTROL_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const revisionId = text(request.data?.revisionId);
  const target = request.data?.target === 'TRIAL' ? 'TRIAL' : request.data?.target === 'RELEASED' ? 'RELEASED' : '';
  if (!target) throw new HttpsError('invalid-argument', 'Trạng thái đích không hợp lệ.');
  const actor = await resolveActor(uid, email, token);
  const freshUser = await getAuth().getUser(uid);
  const fresh = await resolveActor(uid, email, token);
  assertFresh(actor, fresh, liveAuthDenied(freshUser, email));
  const today = hoChiMinhToday();
  const effectiveFromInput = text(request.data?.effectiveFrom);

  const result = await db().runTransaction(async (tx) => {
    const fresh = await resolveActor(uid, email, token, tx);
    assertFresh(actor, fresh, liveAuthDenied(freshUser, email));
    const revRef = db().collection('erp_doc_revisions').doc(revisionId);
    const revSnap = await tx.get(revRef);
    if (!revSnap.exists) fail({ ok: false, code: 'not-found', message: 'Không thấy phiên bản.' });
    const docId = text(revSnap.get('docId'));
    const entity = text(revSnap.get('entity'));
    const regRef = db().collection('erp_doc_register').doc(docId);
    const regSnap = await tx.get(regRef);
    const settingsSnap = await tx.get(db().collection('erp_settings').doc(`doc-control-${entity}`));
    const settings = readSettings(settingsSnap);
    const group = text(revSnap.get('folderGroup'));
    const siblings = await tx.get(db().collection('erp_doc_revisions').where('entity', '==', entity).where('docId', '==', docId));
    const siblingRows = siblings.docs.map((item) => ({
      id: item.id,
      status: text(item.get('status')),
      approvalState: text(item.get('approvalState')),
    }));
    const decision = decideSubmit({
      ...fresh,
      settingsExists: settings.exists,
      controllerProfileIds: settings.controllerProfileIds,
      authorDepartments: settings.authorDepartments[group] || [],
      trialApproverMode: settings.trialApproverMode,
      revisionExists: true,
      recordEntity: entity,
      archived: regSnap.exists && regSnap.get('archived') === true,
      status: text(revSnap.get('status')) as 'DRAFT' | 'TRIAL' | 'RELEASED' | 'OBSOLETE',
      approvalState: text(revSnap.get('approvalState')) as 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED',
      authorUid: text(revSnap.get('authorUid')),
      changeSummary: text(revSnap.get('changeSummary')),
      effectiveFrom: target === 'RELEASED' ? (effectiveFromInput || text(revSnap.get('effectiveFrom'))) : text(revSnap.get('effectiveFrom')),
      trialScope: text(revSnap.get('trialScope')),
      fileCount: revisionFiles(revSnap.get('files')).length,
      externalRef: text(revSnap.get('externalRef')),
      otherOpen: siblingRows.some((item) => item.id !== revisionId && (item.status === 'DRAFT' || (item.status === 'TRIAL' && item.approvalState === 'PENDING'))),
      target,
      today,
    });
    if (!decision.ok) fail(decision);
    const now = new Date().toISOString();
    const code = text(revSnap.get('code'));
    const label = text(revSnap.get('label'));
    if (decision.directTrial) {
      tx.update(revRef, {
        status: 'TRIAL',
        approvalState: 'NONE',
        targetStatus: '',
        submittedAt: now,
        submittedByUid: uid,
        updatedAt: now,
        updatedByUid: uid,
        history: appendHistory(historyOf(revSnap.get('history')), event(fresh, 'DRAFT', 'TRIAL', 'Chuyển thử nghiệm, không cần phiếu duyệt.', now)),
      });
      if (!text(regSnap.get('currentRevisionId'))) {
        tx.set(regRef, { currentStatus: 'TRIAL', updatedAt: now, updatedByUid: uid }, { merge: true });
      }
      writeAudit(tx, fresh, 'DOC_SUBMIT', revisionId, code, `Thử nghiệm ${code} Rev ${label} không qua phiếu duyệt.`, entity);
      return { approvalId: '', directTrial: true };
    }
    const previousCount = typeof revSnap.get('submissionCount') === 'number' ? Number(revSnap.get('submissionCount')) : 0;
    const submissionCount = previousCount + 1;
    const approvalId = `apr-doc-${revisionId}-${submissionCount}`;
    const includeProfiles = !(target === 'TRIAL' && settings.trialApproverMode === 'DEPT_HEAD_ONLY');
    const approverUids = await resolveApproverUids(
      settings.approverProfileIds[group] || [],
      settings.approverDeptHeads[group] || [],
      entity,
      includeProfiles
    );
    const title = target === 'TRIAL'
      ? `Thử nghiệm ${code} Rev ${label}`
      : `Ban hành ${code} Rev ${label}`;
    const approvalRef = db().collection('erp_approvals').doc(approvalId);
    tx.set(approvalRef, {
      id: approvalId,
      title: `${title} – ${text(regSnap.get('title'))}`.slice(0, 300),
      dept: fresh.departmentCode || 'KHOI_RD_CONG_NGHE',
      requester: fresh.fullName,
      requesterUid: fresh.profileId || uid,
      createdByUid: uid,
      entity,
      status: 'Chờ phê duyệt',
      createdAt: new Date().toLocaleDateString('vi-VN'),
      updatedAt: now,
      sourceType: 'erp_doc_revisions',
      sourceId: revisionId,
      moduleCode: MODULE,
      kind: 'DOC_REVISION',
      docCode: code,
      revLabel: label,
      targetStatus: target,
      approverUids,
      folderGroup: group,
      history: [event(fresh, '', 'Chờ phê duyệt', title, now)],
    });
    tx.update(revRef, {
      approvalState: 'PENDING',
      targetStatus: target,
      approvalId,
      submissionCount,
      submittedAt: now,
      submittedByUid: uid,
      effectiveFrom: target === 'RELEASED' ? (effectiveFromInput || text(revSnap.get('effectiveFrom'))) : text(revSnap.get('effectiveFrom')),
      updatedAt: now,
      updatedByUid: uid,
      history: appendHistory(historyOf(revSnap.get('history')), event(fresh, text(revSnap.get('status')), 'PENDING', title, now)),
    });
    writeAudit(tx, fresh, 'DOC_SUBMIT', revisionId, code, `${title}.`, entity);
    return { approvalId, directTrial: false };
  });
  return result;
});

function queueRelease(
  tx: Transaction,
  actor: StaffActor,
  revisionId: string,
  effectiveFrom: string,
  label: string,
  entity: string,
  docId: string,
  today: string,
  now: string,
  previousCurrentId: string,
  reviewIntervalMonths: number,
  siblings: Array<{ id: string; status: string; effectiveFrom: string; releasedAt: string; label: string; history: unknown }>,
  supersedesPatch: Record<string, string | number | boolean | object | null>
) {
  const planInput: ActivationRevision[] = siblings.map((item) => ({
    id: item.id,
    status: (item.id === revisionId ? 'RELEASED' : item.status) as ActivationRevision['status'],
    effectiveFrom: item.id === revisionId ? effectiveFrom : item.effectiveFrom,
    releasedAt: item.id === revisionId ? now : item.releasedAt,
  }));
  const plan = planActivation(planInput, today);
  if (!plan.ok) fail(plan);
  for (const obsoleteId of plan.obsoleteIds) {
    const prev = siblings.find((item) => item.id === obsoleteId);
    tx.update(db().collection('erp_doc_revisions').doc(obsoleteId), {
      status: 'OBSOLETE',
      obsoletedAt: now,
      obsoleteReason: 'Có phiên bản ban hành mới đã tới ngày hiệu lực.',
      supersededByRevId: plan.currentId,
      updatedAt: now,
      updatedByUid: actor.uid,
      history: appendHistory(historyOf(prev?.history), event(actor, 'RELEASED', 'OBSOLETE', 'Hết hiệu lực vì phiên bản mới đã tới ngày.', now)),
    });
  }
  if (plan.currentId === revisionId) {
    supersedesPatch.supersedesRevId = previousCurrentId && previousCurrentId !== revisionId ? previousCurrentId : '';
    tx.set(db().collection('erp_doc_register').doc(docId), {
      currentRevisionId: revisionId,
      currentRevLabel: label,
      currentStatus: 'RELEASED',
      nextReviewAt: addMonthsIso(effectiveFrom || today, reviewIntervalMonths),
      archived: false,
      updatedAt: now,
      updatedByUid: actor.uid,
    }, { merge: true });
  }
  return plan;
}

export const decideDocApproval = onCall({
  region: REGION,
  serviceAccount: DOC_CONTROL_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const approvalId = text(request.data?.approvalId);
  const decisionName = request.data?.decision === 'reject' || request.data?.decision === 'Từ chối' ? 'reject' : request.data?.decision === 'approve' || request.data?.decision === 'Đã phê duyệt' ? 'approve' : '';
  if (!decisionName) throw new HttpsError('invalid-argument', 'Quyết định không hợp lệ.');
  const reason = text(request.data?.reason);
  const actor = await resolveActor(uid, email, token);
  const freshUser = await getAuth().getUser(uid);
  const fresh = await resolveActor(uid, email, token);
  assertFresh(actor, fresh, liveAuthDenied(freshUser, email));
  const today = hoChiMinhToday();

  return db().runTransaction(async (tx) => {
    const fresh = await resolveActor(uid, email, token, tx);
    assertFresh(actor, fresh, liveAuthDenied(freshUser, email));
    const approvalRef = db().collection('erp_approvals').doc(approvalId);
    const approvalSnap = await tx.get(approvalRef);
    const revisionId = approvalSnap.exists ? text(approvalSnap.get('sourceId')) : '';
    const revRef = db().collection('erp_doc_revisions').doc(revisionId || '_missing');
    const revSnap = revisionId ? await tx.get(revRef) : null;
    const entity = revSnap?.exists ? text(revSnap.get('entity')) : '';
    const docId = revSnap?.exists ? text(revSnap.get('docId')) : '';
    const regSnap = docId ? await tx.get(db().collection('erp_doc_register').doc(docId)) : null;
    const settingsSnap = entity ? await tx.get(db().collection('erp_settings').doc(`doc-control-${entity}`)) : null;
    const siblingsSnap = entity && docId
      ? await tx.get(db().collection('erp_doc_revisions').where('entity', '==', entity).where('docId', '==', docId))
      : null;
    // Bind every decision to the server-issued ticket stored on this exact revision.
    const expectedId = revSnap?.exists ? text(revSnap.get('approvalId')) : '';
    if (!approvalSnap.exists || !revSnap?.exists ||
        approvalId !== expectedId ||
        approvalSnap.get('id') !== approvalId ||
        approvalSnap.get('sourceType') !== 'erp_doc_revisions' ||
        approvalSnap.get('kind') !== 'DOC_REVISION' ||
        approvalSnap.get('moduleCode') !== MODULE ||
        approvalSnap.get('entity') !== entity ||
        approvalSnap.get('targetStatus') !== revSnap.get('targetStatus') ||
        approvalSnap.get('folderGroup') !== revSnap.get('folderGroup') ||
        !regSnap?.exists || regSnap.get('entity') !== entity || regSnap.get('archived') === true) {
      throw new HttpsError('failed-precondition', 'Phiếu duyệt không khớp phiên bản do máy chủ phát hành.');
    }
    const approvalSettings = readSettings(settingsSnap);
    const group = text(revSnap.get('folderGroup'));
    const decision = decideApproval({
      recordEntity: entity,
      revisionStatus: text(revSnap.get('status')) as 'DRAFT' | 'TRIAL' | 'RELEASED' | 'OBSOLETE',
      ...fresh,
      approvalExists: approvalSnap.exists,
      approvalStatus: approvalSnap.exists ? text(approvalSnap.get('status')) : '',
      approverUids: approvalSnap.exists ? stringList(approvalSnap.get('approverUids'), 40) : [],
      requesterUid: approvalSnap.exists ? text(approvalSnap.get('requesterUid')) : '',
      authorUid: revSnap?.exists ? text(revSnap.get('authorUid')) : '',
      submittedByUid: revSnap?.exists ? text(revSnap.get('submittedByUid')) : '',
      revisionExists: revSnap?.exists === true,
      approvalState: (revSnap?.exists ? text(revSnap.get('approvalState')) : '') as 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED',
      targetStatus: (revSnap?.exists ? text(revSnap.get('targetStatus')) : '') as '' | 'TRIAL' | 'RELEASED',
      decision: decisionName,
      reason,
    });
    if (!decision.ok || !revSnap?.exists) fail(decision.ok ? { ok: false, code: 'not-found', message: 'Không thấy phiên bản.' } : decision);
    if (!isBoardActor(fresh) && (!approvalSettings.exists ||
        !isGroupApprover(fresh, approvalSettings.approverProfileIds[group] || [], approvalSettings.approverDeptHeads[group] || []))) {
      throw new HttpsError('permission-denied', 'Quyền duyệt đã bị thu hồi hoặc không được cấu hình.');
    }
    const now = new Date().toISOString();
    const code = text(revSnap.get('code'));
    const target = text(revSnap.get('targetStatus'));
    if (decisionName === 'reject') {
      tx.update(approvalRef, {
        status: 'Từ chối',
        rejectReason: reason,
        decisionComment: reason,
        approvedBy: fresh.fullName,
        approvedAt: now,
        updatedAt: now,
      });
      tx.update(revRef, {
        approvalState: 'REJECTED',
        targetStatus: '',
        rejectReason: reason,
        decidedAt: now,
        decidedByUid: uid,
        decidedByName: fresh.fullName,
        updatedAt: now,
        updatedByUid: uid,
        history: appendHistory(historyOf(revSnap.get('history')), event(fresh, text(revSnap.get('status')), 'REJECTED', reason, now)),
      });
      writeAudit(tx, fresh, 'DOC_REJECT', revisionId, code, `Trả lại ${code}: ${reason}`, entity);
      return { status: text(revSnap.get('status')), approvalState: 'REJECTED' };
    }
    const nextStatus = target === 'TRIAL' ? 'TRIAL' : 'RELEASED';
    const patch: Record<string, string | number | boolean | object | null> = {
      status: nextStatus,
      approvalState: 'APPROVED',
      targetStatus: '',
      decidedAt: now,
      decidedByUid: uid,
      decidedByName: fresh.fullName,
      rejectReason: '',
      updatedAt: now,
      updatedByUid: uid,
      history: appendHistory(historyOf(revSnap.get('history')), event(fresh, text(revSnap.get('status')), nextStatus, 'Đã phê duyệt.', now)),
    };
    if (nextStatus === 'RELEASED') {
      patch.releasedAt = now;
      const settings = readSettings(settingsSnap);
      const siblings = (siblingsSnap?.docs || []).map((item) => ({
        id: item.id,
        status: text(item.get('status')),
        effectiveFrom: text(item.get('effectiveFrom')),
        releasedAt: text(item.get('releasedAt')),
        label: text(item.get('label')),
        history: item.get('history'),
      }));
      queueRelease(
        tx,
        fresh,
        revisionId,
        text(revSnap.get('effectiveFrom')),
        text(revSnap.get('label')),
        entity,
        docId,
        today,
        now,
        regSnap ? text(regSnap.get('currentRevisionId')) : '',
        settings.reviewIntervalMonths,
        siblings,
        patch
      );
    } else if (regSnap && !text(regSnap.get('currentRevisionId'))) {
      tx.set(db().collection('erp_doc_register').doc(docId), {
        currentStatus: 'TRIAL',
        updatedAt: now,
        updatedByUid: uid,
      }, { merge: true });
    }
    tx.update(revRef, patch);
    tx.update(approvalRef, {
      status: 'Đã phê duyệt',
      decisionComment: reason || 'Đã phê duyệt.',
      approvedBy: fresh.fullName,
      approvedAt: now,
      updatedAt: now,
    });
    writeAudit(tx, fresh, nextStatus === 'RELEASED' ? 'DOC_RELEASE' : 'DOC_APPROVE', revisionId, code, `Duyệt ${code} sang ${nextStatus}.`, entity);
    return { status: nextStatus, approvalState: 'APPROVED' };
  });
});

export const obsoleteDocRevision = onCall({
  region: REGION,
  serviceAccount: DOC_CONTROL_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const revisionId = text(request.data?.revisionId);
  const reason = text(request.data?.reason);
  const actor = await resolveActor(uid, email, token);
  const freshUser = await getAuth().getUser(uid);
  const fresh = await resolveActor(uid, email, token);
  assertFresh(actor, fresh, liveAuthDenied(freshUser, email));

  return db().runTransaction(async (tx) => {
    const fresh = await resolveActor(uid, email, token, tx);
    assertFresh(actor, fresh, liveAuthDenied(freshUser, email));
    const revRef = db().collection('erp_doc_revisions').doc(revisionId);
    const revSnap = await tx.get(revRef);
    const entity = revSnap.exists ? text(revSnap.get('entity')) : '';
    const docId = revSnap.exists ? text(revSnap.get('docId')) : '';
    const group = revSnap.exists ? text(revSnap.get('folderGroup')) : '';
    const settings = readSettings(entity ? await tx.get(db().collection('erp_settings').doc(`doc-control-${entity}`)) : null);
    const decision = decideObsolete({
      ...fresh,
      settingsExists: settings.exists,
      controllerProfileIds: settings.controllerProfileIds,
      approverProfileIds: settings.approverProfileIds[group] || [],
      approverDeptHeads: settings.approverDeptHeads[group] || [],
      revisionExists: revSnap.exists,
      recordEntity: entity,
      status: (revSnap.exists ? text(revSnap.get('status')) : '') as 'DRAFT' | 'TRIAL' | 'RELEASED' | 'OBSOLETE',
      reason,
    });
    if (!decision.ok) fail(decision);
    const now = new Date().toISOString();
    const siblingsSnap = await tx.get(db().collection('erp_doc_revisions').where('entity', '==', entity).where('docId', '==', docId));
    const regRef = db().collection('erp_doc_register').doc(docId);
    const regSnap = await tx.get(regRef);
    const pendingApprovalId = text(revSnap.get('approvalId'));
    const pendingApprovalRef = pendingApprovalId ? db().collection('erp_approvals').doc(pendingApprovalId) : null;
    const pendingApproval = pendingApprovalRef ? await tx.get(pendingApprovalRef) : null;
    if (pendingApproval?.exists && pendingApproval.get('sourceId') === revisionId &&
        pendingApproval.get('kind') === 'DOC_REVISION' && pendingApproval.get('status') === 'Chờ phê duyệt') {
      tx.update(pendingApprovalRef!, {
        status: 'Từ chối', rejectReason: 'Phiên bản đã bị thu hồi.',
        decisionComment: 'Hủy phiếu do phiên bản đã bị thu hồi.', cancelledAt: now, cancelledByUid: uid, updatedAt: now,
      });
    }
    tx.update(revRef, {
      status: 'OBSOLETE',
      approvalState: 'REJECTED',
      targetStatus: '',
      obsoletedAt: now,
      obsoleteReason: reason,
      updatedAt: now,
      updatedByUid: uid,
      history: appendHistory(historyOf(revSnap.get('history')), event(fresh, text(revSnap.get('status')), 'OBSOLETE', reason, now)),
    });
    const remaining = siblingsSnap.docs.filter((item) => item.id !== revisionId);
    const released = remaining.filter((item) => text(item.get('status')) === 'RELEASED');
    const alive = remaining.filter((item) => ['DRAFT', 'TRIAL', 'RELEASED'].includes(text(item.get('status'))));
    const wasCurrent = text(regSnap.get('currentRevisionId')) === revisionId;
    if (wasCurrent) {
      const next = released
        .map((item) => ({
          id: item.id,
          label: text(item.get('label')),
          effectiveFrom: text(item.get('effectiveFrom')),
          releasedAt: text(item.get('releasedAt')),
        }))
        .sort((a, b) => (b.effectiveFrom || '').localeCompare(a.effectiveFrom || ''))[0];
      tx.set(regRef, next ? {
        currentRevisionId: next.id,
        currentRevLabel: next.label,
        currentStatus: 'RELEASED',
        archived: false,
        updatedAt: now,
        updatedByUid: uid,
      } : {
        currentRevisionId: '',
        currentRevLabel: '',
        currentStatus: alive.length ? text(alive[0].get('status')) : 'OBSOLETE',
        archived: alive.length === 0,
        updatedAt: now,
        updatedByUid: uid,
      }, { merge: true });
    } else if (alive.length === 0) {
      tx.set(regRef, { currentStatus: 'OBSOLETE', archived: true, updatedAt: now, updatedByUid: uid }, { merge: true });
    }
    writeAudit(tx, fresh, 'DOC_OBSOLETE', revisionId, text(revSnap.get('code')), `Thu hồi: ${reason}`, entity);
    return { status: 'OBSOLETE' };
  });
});

/** Kích hoạt các bản đã ban hành tới ngày hiệu lực. Gọi lại không đổi bản đã xử lý. */
export async function runActivateDueDocRevisions(today = hoChiMinhToday()): Promise<{ activated: string[] }> {
  const snap = await db().collection('erp_doc_revisions').where('status', '==', 'RELEASED').get();
  const byDoc = new Map<string, DocumentSnapshot[]>();
  for (const item of snap.docs) {
    const from = text(item.get('effectiveFrom'));
    if (!from || from > today) continue;
    const docId = text(item.get('docId'));
    const list = byDoc.get(docId) || [];
    list.push(item);
    byDoc.set(docId, list);
  }
  const activated: string[] = [];
  const system: StaffActor = {
    signedIn: true,
    emailVerified: true,
    lockedClaim: false,
    uid: 'system',
    profileId: 'system',
    profileStatus: 'ACTIVE',
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
    adminClaim: true,
    tokenRole: 'SUPREME_ADMIN',
    accountKind: 'STAFF',
    email: 'system@mig.com.vn',
    fullName: 'Hệ thống MIG',
  };
  for (const [docId, docs] of byDoc) {
    const entity = text(docs[0].get('entity'));
    const changed = await db().runTransaction(async (tx) => {
      const all = await tx.get(db().collection('erp_doc_revisions').where('entity', '==', entity).where('docId', '==', docId));
      const regRef = db().collection('erp_doc_register').doc(docId);
      const regSnap = await tx.get(regRef);
      const settings = readSettings(await tx.get(db().collection('erp_settings').doc(`doc-control-${entity}`)));
      const siblings = all.docs.map((item) => ({
        id: item.id,
        status: text(item.get('status')) as ActivationRevision['status'],
        effectiveFrom: text(item.get('effectiveFrom')),
        releasedAt: text(item.get('releasedAt')),
        label: text(item.get('label')),
      }));
      const plan = planActivation(siblings, today);
      if (!plan.ok || !plan.currentId) return '';
      if (plan.obsoleteIds.length === 0 && text(regSnap.get('currentRevisionId')) === plan.currentId) return '';
      const now = new Date().toISOString();
      for (const obsoleteId of plan.obsoleteIds) {
        tx.update(db().collection('erp_doc_revisions').doc(obsoleteId), {
          status: 'OBSOLETE',
          obsoletedAt: now,
          obsoleteReason: 'Đã tới ngày hiệu lực của phiên bản ban hành mới.',
          supersededByRevId: plan.currentId,
          updatedAt: now,
          updatedByUid: 'system',
          history: appendHistory(historyOf(all.docs.find((item) => item.id === obsoleteId)?.get('history')), {
            at: now,
            by: 'Hệ thống MIG',
            byUid: 'system',
            from: 'RELEASED',
            to: 'OBSOLETE',
            comment: 'Hết hiệu lực vì phiên bản mới đã tới ngày.',
          }),
        });
      }
      const current = siblings.find((item) => item.id === plan.currentId);
      const previousId = text(regSnap.get('currentRevisionId'));
      tx.set(regRef, {
        currentRevisionId: plan.currentId,
        currentRevLabel: current?.label || '',
        currentStatus: 'RELEASED',
        nextReviewAt: addMonthsIso(current?.effectiveFrom || today, settings.reviewIntervalMonths),
        archived: false,
        updatedAt: now,
        updatedByUid: 'system',
      }, { merge: true });
      if (previousId && previousId !== plan.currentId) {
        tx.update(db().collection('erp_doc_revisions').doc(plan.currentId), {
          supersedesRevId: previousId,
          updatedAt: now,
        });
      }
      writeAudit(tx, system, 'DOC_RELEASE', plan.currentId, text(all.docs[0]?.get('code')), 'Kích hoạt phiên bản tới ngày hiệu lực.', entity);
      return plan.currentId;
    });
    if (changed) activated.push(changed);
  }
  logger.info('activateDueDocRevisions', { today, activated: activated.length });
  return { activated };
}

export const activateDueDocRevisions = onSchedule({
  schedule: 'every day 00:10',
  timeZone: 'Asia/Ho_Chi_Minh',
  region: REGION,
  serviceAccount: DOC_CONTROL_SERVICE_ACCOUNT,
}, async () => {
  await runActivateDueDocRevisions();
});
