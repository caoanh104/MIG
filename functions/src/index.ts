/**
 * Cấp quyền tải tệp phiếu hỗ trợ.
 * Đọc CSDL Firestore có tên (Storage rules không đọc được CSDL này), rồi ghi
 * claim migUploadTicket + migUploadExp trong 10 phút. Không đụng claim khác.
 *
 * Triển khai chỉ hàm này, codebase mig:
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:grantSupportUpload --project leafy-summer-428518-c1
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type DocumentSnapshot } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import {
  alignClaims,
  desiredAuthDisabled,
  emailFallbackAllowed,
  planForLiveProfile,
  readAccessProfile,
  syncClaims,
  type AccessProfile,
  type AccessSyncPlan,
} from './accessSync';
import {
  decideProductionCostFileGrant,
  mergeProductionCostReadGrant,
  mergeProductionCostUploadGrant,
  PCOST_RECORD_ID,
  productionCostUploaderUids,
} from './productionCostGrant';
import { activeExtraDepartmentCodes } from './extraDepartments';
import {
  decideOrderUploadGrant,
  decideSupportUploadGrant,
  migSupportOperatorApproved,
  mergeOrderReadGrant,
  mergeOrderUploadGrant,
  mergeUploadGrant,
  resolvedStaffStatus,
  UPLOAD_GRANT_SERVICE_ACCOUNT,
  type GrantCode,
  type UploadFileIntent,
} from './uploadGrant';

initializeApp();

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';

function db() {
  return getFirestore(DATABASE_ID);
}

function staffDoc(snap: DocumentSnapshot) {
  if (!snap.exists) return { exists: false };
  const kind = snap.get('accountKind');
  const status = snap.get('status');
  return {
    exists: true,
    accountKind: typeof kind === 'string' ? kind : undefined,
    status: typeof status === 'string' ? status : undefined,
  };
}

async function resolveProfileStatus(uid: string, email: string): Promise<string | null> {
  const uidSnap = await db().collection('erp_users').doc(uid).get();
  const uidDoc = staffDoc(uidSnap);
  if (uidDoc.exists && uidDoc.accountKind !== 'CUSTOMER') {
    return resolvedStaffStatus(uidDoc, null);
  }
  if (!email.includes('@')) return resolvedStaffStatus(uidDoc, null);
  const index = await db().collection('erp_user_by_email').doc(email).get();
  const profileId = index.exists && typeof index.get('profileId') === 'string' ? String(index.get('profileId')) : '';
  if (!profileId || profileId === uid) return resolvedStaffStatus(uidDoc, null);
  const indexed = await db().collection('erp_users').doc(profileId).get();
  return resolvedStaffStatus(uidDoc, staffDoc(indexed));
}

function asFiles(value: unknown): UploadFileIntent[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new HttpsError('invalid-argument', 'Danh sách tệp không hợp lệ.');
  }
  return value.map((item) => {
    const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      leaf: typeof row.leaf === 'string' ? row.leaf : '',
      contentType: typeof row.contentType === 'string' ? row.contentType : '',
      size: typeof row.size === 'number' ? row.size : Number.NaN,
    };
  });
}

export const grantSupportUpload = onCall({
  region: REGION,
  serviceAccount: UPLOAD_GRANT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  }
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const ticketId = String(request.data?.ticketId || '').trim();
  const files = asFiles(request.data?.files);
  const ticketIdOk = /^GY-[0-9]{4,8}$/.test(ticketId);
  const ticketRef = ticketIdOk ? db().collection('support_tickets').doc(ticketId) : null;

  // Reporter/assignee access is UID-bound and may include customers. The
  // PRIVILEGED operator path, however, requires a current verified MIG staff
  // profile; a token minted by another app in the shared Auth project is not
  // a substitute, nor are hard-coded operator email addresses.
  const operatorProfile = await resolveOrderActor(uid, email);
  const ticketSnap = ticketRef ? await ticketRef.get() : null;
  const profileStatus = await resolveProfileStatus(uid, email);
  const fields = (snap: typeof ticketSnap) => ({
    ticketExists: snap?.exists === true,
    reporterUid: snap?.exists ? String(snap.get('reporterUid') || '') : '',
    assigneeUid: snap?.exists ? String(snap.get('assigneeUid') || '') : '',
    ticketStatus: snap?.exists ? String(snap.get('status') || '') : '',
  });
  const input = {
    signedIn: true,
    emailVerified: token.email_verified === true,
    email,
    uid,
    lockedClaim: token.locked === true,
    // Compatibility fields are intentionally NOT used for operator authority.
    adminClaim: token.admin === true,
    supportClaim: token.support === true,
    tokenRole: typeof token.role === 'string' ? token.role : '',
    profileStatus,
    migOperatorApproved: migSupportOperatorApproved(operatorProfile, email),
    ticketId,
    ...fields(ticketSnap),
    files,
    nowMs: Date.now(),
  };
  const first = decideSupportUploadGrant(input);
  if (!first.ok) throw new HttpsError(first.code as GrantCode, first.message);

  // Verify live Auth state and re-read MIG operator/assignment before the
  // claim write. This bounds stale-token/record risk but is not an atomic
  // multi-writer CAS; see the shared-Auth concurrency release blocker.
  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ.');
  }
  const freshProfile = await resolveOrderActor(uid, email);
  const freshStatus = await resolveProfileStatus(uid, email);
  const freshTicket = ticketRef ? await ticketRef.get() : null;
  const fresh = decideSupportUploadGrant({
    ...input,
    ...fields(freshTicket),
    profileStatus: freshStatus,
    migOperatorApproved: migSupportOperatorApproved(freshProfile, email),
    nowMs: Date.now(),
  });
  if (!fresh.ok) throw new HttpsError(fresh.code as GrantCode, fresh.message);

  await getAuth().setCustomUserClaims(
    uid,
    mergeUploadGrant(user.customClaims as Record<string, unknown> | undefined, ticketId, fresh.expiresAt)
  );
  return {
    ticketId,
    expiresAt: fresh.expiresAt,
    storagePrefix: `mig-support/${ticketId}/${uid}/`,
  };
});

async function resolveOrderActor(uid: string, email: string) {
  const read = async (id: string) => {
    const snap = await db().collection('erp_users').doc(id).get();
    if (!snap.exists) return null;
    const field = (name: string) => typeof snap.get(name) === 'string' ? String(snap.get(name)) : '';
    return {
      profileId: id,
      email: field('email').trim().toLowerCase(),
      accountKind: field('accountKind'),
      status: field('status'),
      departmentCode: field('departmentCode'),
      entity: field('entity'),
      role: field('role'),
      extraDeptUntil: snap.get('extraDeptUntil') as unknown,
    };
  };
  const verifiedEmail = email.trim().toLowerCase();
  const eligible = (profile: Awaited<ReturnType<typeof read>>) =>
    !!profile && profile.accountKind !== 'CUSTOMER' &&
    verifiedEmail.includes('@') && profile.email === verifiedEmail;

  // A canonical UID document has precedence. A CUSTOMER, disabled or
  // email-mismatched UID document must never fall through to another profile.
  const uidDoc = await read(uid);
  if (uidDoc) return eligible(uidDoc) ? uidDoc : null;
  if (!verifiedEmail.includes('@')) return null;

  const index = await db().collection('erp_user_by_email').doc(verifiedEmail).get();
  const profileId = index.exists && typeof index.get('profileId') === 'string'
    ? String(index.get('profileId')) : '';
  if (!profileId || profileId === uid) return null;
  const linked = await read(profileId);
  return eligible(linked) ? linked : null;
}

async function readOrderRecord(
  collectionName: string,
  recordId: string
): Promise<{ exists: boolean; entity: string; actorUid: string }> {
  const snap = await db().collection(collectionName).doc(recordId).get();
  if (!snap.exists) return { exists: false, entity: '', actorUid: '' };
  const entity = snap.get('entity');
  const actorUid = snap.get('updatedByUid');
  // Hợp đồng cũ thiếu entity được rules coi là MIG (contract.get('entity', 'MIG')).
  const fallback = collectionName === 'erp_contracts' ? 'MIG' : '';
  return {
    exists: true,
    entity: typeof entity === 'string' && entity ? entity : fallback,
    actorUid: typeof actorUid === 'string' ? actorUid : '',
  };
}

export const grantOrderUpload = onCall({
  region: REGION,
  serviceAccount: UPLOAD_GRANT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  }
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const recordId = String(request.data?.recordId || '').trim();
  const collectionName = String(request.data?.collectionName || '').trim();
  const mode = request.data?.mode === 'read' ? 'read' : 'upload';
  const files = asFiles(request.data?.files);
  const actor = await resolveOrderActor(uid, email);
  const knownCollection = collectionName === 'erp_order_acceptance' ||
    collectionName === 'erp_order_lots' || collectionName === 'erp_order_shipments' ||
    collectionName === 'erp_contracts';
  const record = knownCollection && ORDER_ID_OK(recordId)
    ? await readOrderRecord(collectionName, recordId)
    : { exists: false, entity: '', actorUid: '' };

  // The token is not an authorization source for Board rights: the decision
  // only accepts persisted MIG role/department and a live employee profile.
  const decide = (profile: typeof actor, order: typeof record) => decideOrderUploadGrant({
    signedIn: true,
    emailVerified: token.email_verified === true,
    uid,
    lockedClaim: token.locked === true,
    adminClaim: token.admin === true,
    tokenRole: typeof token.role === 'string' ? token.role : '',
    profileStatus: profile ? resolvedStaffStatus(
      { exists: true, accountKind: profile.accountKind, status: profile.status },
      null
    ) : null,
    departmentCode: profile?.departmentCode || '',
    entity: profile?.entity || '',
    role: profile?.role || '',
    collectionName,
    recordId,
    recordExists: order.exists,
    recordEntity: order.entity,
    recordActorUid: order.actorUid,
    mode,
    files,
    nowMs: Date.now(),
  });
  const first = decide(actor, record);
  if (!first.ok) throw new HttpsError(first.code as GrantCode, first.message);

  // Auth is shared. Revalidate live Auth email/verification, MIG profile
  // identity and record scope before modifying the custom claims.
  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ cho MIG.');
  }
  const freshActor = await resolveOrderActor(uid, email);
  if (!freshActor || !actor || freshActor.profileId !== actor.profileId) {
    throw new HttpsError('permission-denied', 'Không tìm thấy hồ sơ MIG phù hợp với email xác thực.');
  }
  const freshRecord = knownCollection && ORDER_ID_OK(recordId)
    ? await readOrderRecord(collectionName, recordId)
    : { exists: false, entity: '', actorUid: '' };
  const fresh = decide(freshActor, freshRecord);
  if (!fresh.ok) throw new HttpsError(fresh.code as GrantCode, fresh.message);

  // Outstanding design limitation: setCustomUserClaims is a read/replace
  // operation and may race with another claim writer. See Issue #49.
  const previous = user.customClaims as Record<string, unknown> | undefined;
  await getAuth().setCustomUserClaims(
    uid,
    mode === 'read'
      ? mergeOrderReadGrant(previous, freshRecord.entity, recordId, collectionName, fresh.expiresAt)
      : mergeOrderUploadGrant(previous, recordId, freshRecord.entity, collectionName, fresh.expiresAt)
  );
  return {
    mode,
    recordId,
    entity: freshRecord.entity,
    collectionName,
    expiresAt: fresh.expiresAt,
    storagePrefix: mode === 'upload' ? `mig-orders/${freshRecord.entity}/${recordId}/${uid}/` : '',
  };
});

function ORDER_ID_OK(recordId: string): boolean {
  return /^[A-Za-z0-9_-]{4,128}$/.test(recordId);
}

async function readProductionCostRecord(recordId: string): Promise<{
  exists: boolean;
  entity: string;
  recordKind: string;
  costSource: string;
  uploaderUids: string[];
}> {
  const snap = await db().collection('erp_ecn').doc(recordId).get();
  if (!snap.exists) {
    return { exists: false, entity: '', recordKind: '', costSource: '', uploaderUids: [] };
  }
  const entity = typeof snap.get('entity') === 'string' ? String(snap.get('entity')) : '';
  const recordKind = typeof snap.get('recordKind') === 'string' ? String(snap.get('recordKind')) : '';
  const costSource = typeof snap.get('costSource') === 'string' ? String(snap.get('costSource')) : '';
  return {
    exists: true,
    entity,
    recordKind,
    costSource,
    uploaderUids: productionCostUploaderUids(recordId, entity, snap.get('attachments')),
  };
}

/**
 * Cấp quyền tải hoặc mở một tệp Excel của báo giá sản xuất (erp_ecn/pcost-*).
 * Không nới grantOrderUpload. Chạy bằng mig-upload-grant, giữ mọi claim khác.
 *
 * Triển khai chỉ hàm này, codebase mig. Không deploy trong lúc mở PR.
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:grantProductionCostFile --project leafy-summer-428518-c1
 *
 * Sau đó phát hành storage.rules lên đúng bucket mig-enterprise-support (target mig-support),
 * không bao giờ lên bucket mặc định:
 *   firebase deploy --only storage:mig-support --project leafy-summer-428518-c1
 */
export const grantProductionCostFile = onCall({
  region: REGION,
  serviceAccount: UPLOAD_GRANT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  }
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const recordId = String(request.data?.recordId || '').trim();
  const mode = request.data?.mode === 'read' ? 'read' : 'upload';
  const files = asFiles(request.data?.files);
  const actor = await resolveOrderActor(uid, email);
  const record = PCOST_RECORD_ID.test(recordId)
    ? await readProductionCostRecord(recordId)
    : { exists: false, entity: '', recordKind: '', costSource: '', uploaderUids: [] as string[] };

  const decide = (profile: typeof actor, quote: typeof record) => decideProductionCostFileGrant({
    signedIn: true,
    emailVerified: token.email_verified === true,
    uid,
    lockedClaim: token.locked === true,
    adminClaim: token.admin === true,
    tokenRole: typeof token.role === 'string' ? token.role : '',
    profileStatus: profile ? resolvedStaffStatus(
      { exists: true, accountKind: profile.accountKind, status: profile.status },
      null
    ) : null,
    departmentCode: profile?.departmentCode || '',
    entity: profile?.entity || '',
    role: profile?.role || '',
    extraDepartmentCodes: activeExtraDepartmentCodes(profile?.extraDeptUntil, Date.now()),
    recordId,
    recordExists: quote.exists,
    recordEntity: quote.entity,
    recordKind: quote.recordKind,
    costSource: quote.costSource,
    uploaderUids: quote.uploaderUids,
    mode,
    files,
    nowMs: Date.now(),
  });
  const first = decide(actor, record);
  if (!first.ok) throw new HttpsError(first.code as GrantCode, first.message);

  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ cho MIG.');
  }
  const freshActor = await resolveOrderActor(uid, email);
  if (!freshActor || !actor || freshActor.profileId !== actor.profileId) {
    throw new HttpsError('permission-denied', 'Không tìm thấy hồ sơ MIG phù hợp với email xác thực.');
  }
  const freshRecord = PCOST_RECORD_ID.test(recordId)
    ? await readProductionCostRecord(recordId)
    : { exists: false, entity: '', recordKind: '', costSource: '', uploaderUids: [] as string[] };
  const fresh = decide(freshActor, freshRecord);
  if (!fresh.ok) throw new HttpsError(fresh.code as GrantCode, fresh.message);

  const previous = user.customClaims as Record<string, unknown> | undefined;
  const readScope = fresh.readScope === 'own' ? 'own' : fresh.readScope === 'record' ? 'record' : '';
  if (mode === 'read' && readScope === '') {
    throw new HttpsError('permission-denied', 'Bạn không được xem tệp báo giá sản xuất này.');
  }
  await getAuth().setCustomUserClaims(
    uid,
    mode === 'read'
      ? mergeProductionCostReadGrant(previous, recordId, freshRecord.entity, fresh.expiresAt, readScope === 'own' ? 'own' : 'record')
      : mergeProductionCostUploadGrant(previous, recordId, freshRecord.entity, fresh.expiresAt)
  );
  return {
    mode,
    recordId,
    entity: freshRecord.entity,
    expiresAt: fresh.expiresAt,
    readScope: mode === 'read' ? readScope : '',
    storagePrefix: mode === 'upload' ? `mig-pcost/${freshRecord.entity}/${recordId}/${uid}/` : '',
  };
});

function authErrorCode(error: unknown): string {
  return (error as { code?: string }).code || '';
}

async function findAuthUser(profileId: string, email: string, unlocking: boolean) {
  const auth = getAuth();
  try {
    return await auth.getUser(profileId);
  } catch (error) {
    if (authErrorCode(error) !== 'auth/user-not-found') throw error;
  }
  if (!email.includes('@')) return null;
  const index = await db().collection('erp_user_by_email').doc(email).get();
  const indexProfileId = index.exists && typeof index.get('profileId') === 'string' ? String(index.get('profileId')) : '';
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (error) {
    if (authErrorCode(error) === 'auth/user-not-found') return null;
    throw error;
  }
  const uidDoc = await db().collection('erp_users').doc(user.uid).get();
  const authUidStatus = uidDoc.exists && typeof uidDoc.get('status') === 'string' ? String(uidDoc.get('status')) : '';
  if (!emailFallbackAllowed({
    profileId,
    indexProfileId,
    authUidHasProfile: uidDoc.exists,
    authUidStatus,
    unlocking,
  })) {
    return null;
  }
  return user;
}

function claimsMatch(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (left[key] !== right[key]) return false;
  }
  return true;
}

async function applyAccessPlan(
  uid: string,
  existingClaims: Record<string, unknown> | undefined,
  disabled: boolean,
  plan: AccessSyncPlan,
  profile: AccessProfile | null
) {
  const auth = getAuth();
  const existing = existingClaims || {};
  let next = existing;
  let changed = false;
  if (plan.action === 'lock' || plan.action === 'demote' || plan.action === 'unlock') {
    next = syncClaims(existing, plan);
    changed = !claimsMatch(existing, next);
  } else if (plan.action === 'sync' && profile) {
    const aligned = alignClaims(existing, profile);
    next = aligned.claims;
    changed = aligned.changed;
  }
  const targetDisabled = desiredAuthDisabled(plan, disabled);
  if (!changed && disabled === targetDisabled) return;
  if (changed) await auth.setCustomUserClaims(uid, next);
  // Avoid re-enabling Auth for unrelated profile writes or demotions.
  if (disabled !== targetDisabled) await auth.updateUser(uid, { disabled: targetDisabled });
  await auth.revokeRefreshTokens(uid);
}

/**
 * Khóa / hạ quyền trên erp_users có hiệu lực với Auth: gỡ claim, thu hồi refresh token,
 * và tắt user khi status LOCKED hoặc DELETED. Mở khóa thì bật lại và xóa claim locked, không cấp admin.
 *
 * IAM cho mig-upload-grant@leafy-summer-428518-c1.iam.gserviceaccount.com:
 * roles/firebaseauth.admin (Firebase Authentication Admin).
 */
export const syncErpUserAccess = onDocumentWritten({
  document: 'erp_users/{userId}',
  database: DATABASE_ID,
  region: REGION,
  serviceAccount: UPLOAD_GRANT_SERVICE_ACCOUNT,
}, async (event) => {
  const profileId = String(event.params.userId || '');
  if (!profileId) return;
  const current = await db().collection('erp_users').doc(profileId).get();
  const beforeSnap = event.data?.before;
  const beforeProfile = beforeSnap?.exists ? readAccessProfile(beforeSnap.data() as Record<string, unknown>) : null;
  const beforeEmail = beforeProfile?.email || '';
  const profile = current.exists ? readAccessProfile(current.data() as Record<string, unknown>) : null;
  const plan = planForLiveProfile(beforeProfile, profile);
  const email = profile?.email || beforeEmail;
  const user = await findAuthUser(profileId, email, plan.action === 'sync' || plan.action === 'unlock');
  if (!user) {
    logger.info('syncErpUserAccess: không thấy Auth user', { profileId, email, action: plan.action });
    return;
  }
  await applyAccessPlan(
    user.uid,
    user.customClaims as Record<string, unknown> | undefined,
    user.disabled,
    plan,
    profile
  );
  logger.info('syncErpUserAccess', { uid: user.uid, profileId, action: plan.action });
});

export { manageStaffAccount, clearPasswordReset } from './staffAccountCallables';
/**
 * Nhắn tin (Gói C): chạy bằng mig-chat@leafy-summer-428518-c1.iam.gserviceaccount.com.
 * syncDeptChatRooms: trigger erp_users → memberUids phòng dept_*, tạo phòng company.
 * grantChatFile: URL ký sẵn v4 10 phút cho chat/{roomId}/{messageId}/{tên} trên mig-enterprise-support.
 *
 * IAM (chủ project cấp một lần):
 *   roles/datastore.user, roles/firebaseauth.viewer, roles/eventarc.eventReceiver (project);
 *   roles/storage.objectAdmin trên bucket mig-enterprise-support;
 *   roles/iam.serviceAccountTokenCreator của chính mig-chat trên mig-chat (ký URL qua signBlob).
 *
 * Triển khai từng hàm, codebase mig:
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:syncDeptChatRooms --project leafy-summer-428518-c1
 *   firebase deploy --only functions:mig:grantChatFile --project leafy-summer-428518-c1
 */
export { syncDeptChatRooms, grantChatFile } from './chatCallables';
// Nhóm chat phòng ban có cả người kiêm nhiệm: trigger erp_employees (mục kiêm nhiệm đã xác nhận).
// Cùng tài khoản dịch vụ mig-chat, không cần IAM mới. Deploy cùng syncDeptChatRooms:
//   firebase deploy --only functions:mig:syncDeptChatRooms,functions:mig:syncDeptChatRoomsOnEmployee --project leafy-summer-428518-c1
export { syncDeptChatRoomsOnEmployee } from './chatDeptSync';
export {
  activateDueDocRevisions,
  decideDocApproval,
  grantDocFile,
  obsoleteDocRevision,
  submitDocRevision,
} from './docControlCallables';
export { askMigAssistant } from './assistant/callable';
// Gọi thoại / gọi video qua LiveKit Cloud (nhắn tin, Gói E). Cần 3 secret LIVEKIT_*.
// Triển khai chỉ hai hàm này:
//   firebase deploy --only functions:mig:getCallToken,functions:mig:endCall --project leafy-summer-428518-c1
export { getCallToken, endCall } from './chatCallCallables';
// Văn thư & Lưu trữ, đợt 1: thư viện tài liệu chung. Dùng tài khoản dịch vụ mig-chat (không cần cấp IAM mới).
//   firebase deploy --only functions:mig:grantLibraryFile --project leafy-summer-428518-c1
export { grantLibraryFile } from './libraryCallables';
// Chấm công (Mục 24): ghi qua máy chủ vì rules vượt giới hạn 256.000 byte sau biên dịch.
//   firebase deploy --only functions:mig:writeAttendance --project leafy-summer-428518-c1
export { writeAttendance } from './attendanceCallables';
// Họp, phòng, xe, công tác (Mục 27): ghi qua máy chủ, cùng lý do.
//   firebase deploy --only functions:mig:writeOfficeAdmin --project leafy-summer-428518-c1
export { writeOfficeAdmin } from './officeAdminCallables';
// Ảnh và PDF hàng lỗi trên biên bản NCR. Path mig-ncr/{entity}/{ncrId}/{uid}/{fileId}
// trên bucket mig-enterprise-support. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:grantNcrFile --project leafy-summer-428518-c1
export { grantNcrFile } from './ncrFileCallables';
// Tệp hồ sơ nhân viên (CCCD, bằng cấp, hợp đồng, ảnh). Không triển khai trong PR này:
//   firebase deploy --only functions:mig:grantHrFile --project leafy-summer-428518-c1
export { grantHrFile } from './hrFileCallables';

// Mục 26 Công văn & Con dấu: ghi qua máy chủ (rules chỉ còn quyền đọc/xoá).
//   firebase deploy --only functions:mig:writeOfficeRegister --project leafy-summer-428518-c1
export { writeOfficeRegister } from './officeRegisterCallables';

// Mục 25 Tuyển dụng, quyết định, đào tạo, KPI: ghi qua máy chủ (rules chỉ còn quyền đọc/xoá).
//   firebase deploy --only functions:mig:writeHrOffice --project leafy-summer-428518-c1
export { writeHrOffice } from './hrOfficeCallables';

// Lô nghiệm thu hàng loạt (erp_order_lots): tạo/sửa qua máy chủ vì rules sát giới hạn 256.000 byte sau biên dịch
// (rules chỉ còn quyền đọc/xoá). Không triển khai trong PR này:
//   firebase deploy --only functions:mig:writeOrderLots --project leafy-summer-428518-c1
export { writeOrderLots } from './orderLotsCallables';

// Chốt BOM, phiếu bàn giao nội bộ, chuyển giao thiết kế R&D, tiến độ mốc R&D (collection erp_order_flow):
//   firebase deploy --only functions:mig:writeOrderFlow,functions:mig:readOrderFlow --project leafy-summer-428518-c1
export { writeOrderFlow, readOrderFlow } from './orderFlowCallables';
// Mục 17 Tài sản văn phòng: tạo/sửa erp_asset_office qua máy chủ (rules chỉ còn quyền đọc/xoá).
//   firebase deploy --only functions:mig:writeAssetOffice --project leafy-summer-428518-c1
export { writeAssetOffice } from './assetOfficeCallables';
// Cổng khách hàng: tiến độ đơn (mốc kế hoạch, nghiệm thu mẫu, lô, lô hàng), chỉ đọc, theo viewerEmails của hợp đồng.
// Không triển khai trong PR này:
//   firebase deploy --only functions:mig:getPortalOrderProgress --project leafy-summer-428518-c1
export { getPortalOrderProgress } from './portalProgressCallables';
// Cổng khách hàng: khách tự xác nhận hàng mẫu (đồng ý / không đồng ý + lý do), một lần mỗi lượt mẫu, theo viewerEmails.
// Cùng tài khoản dịch vụ mig-chat, không cần IAM mới. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:confirmPortalSample,functions:mig:getPortalOrderProgress,functions:mig:writeOrderLots --project leafy-summer-428518-c1
export { confirmPortalSample } from './portalSampleCallables';
// Lưu đồ bước II: tệp báo giá nhà cung cấp gắn với cơ hội (squote/{entity}/{leadId}/...).
// Dùng tài khoản dịch vụ mig-chat như grantLibraryFile (không cần IAM mới):
//   firebase deploy --only functions:mig:grantSupplierQuoteFile --project leafy-summer-428518-c1
export { grantSupplierQuoteFile } from './supplierQuoteCallables';
// Kho (phân hệ 09) và mua hàng (08): danh mục vật tư, kho, phiếu nhập/xuất/điều chuyển/kiểm kê, thẻ kho, khóa sổ
// (collection erp_stock; rules chỉ cho đọc theo phòng). Không triển khai trong PR này:
//   firebase deploy --only functions:mig:writeStock --project leafy-summer-428518-c1
export { writeStock } from './stockCallables';
// Lưu đồ đơn hàng MIG, làn P. Văn phòng (pháp chế rà soát hợp đồng, lưu trữ hồ sơ đơn) và P. Đầu tư
// (đề xuất đầu tư gắn với đơn): collection erp_order_flow, không thêm rules. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:writeOrderDept,functions:mig:readOrderDept --project leafy-summer-428518-c1
export { writeOrderDept, readOrderDept } from './orderDeptCallables';
// Hợp đồng hợp tác làm sản phẩm: xác nhận đã nhận hàng đối tác cấp (người, giờ, số lượng, phiếu nhập kho nếu có).
// Rules chặn trình duyệt ghi partnerReceipts; cổng lập lô (writeOrderLots) chỉ tin trường này. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:confirmPartnerGoods,functions:mig:writeOrderLots --project leafy-summer-428518-c1
export { confirmPartnerGoods } from './partnerGoodsCallables';
// Phiếu thu: xác nhận tiền về và cộng vào hợp đồng cho kế toán có hồ sơ "Mọi công ty" (rules không cho họ ghi hợp đồng).
// Cùng tài khoản dịch vụ mig-chat, không cần IAM mới. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:postContractReceipt --project leafy-summer-428518-c1
export { postContractReceipt } from './receiptPostingCallables';
// Đề nghị thanh toán, biên bản nghiệm thu (KD06): duyệt / từ chối cho kế toán trưởng có hồ sơ "Mọi công ty".
// Cùng tài khoản dịch vụ mig-chat, không cần IAM hay rules mới. Phát hành TRƯỚC web. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:decideContractPaper,functions:mig:postContractReceipt --project leafy-summer-428518-c1
export { decideContractPaper } from './contractPaperCallables';
// Mục 18 Hồ sơ năng lực & Chứng nhận: Văn phòng trình, Ban TGĐ duyệt (collection erp_capability_docs, không thêm rules).
// Dùng tài khoản dịch vụ mig-chat, không cần IAM mới. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:writeCapability,functions:mig:readCapability,functions:mig:grantLibraryFile --project leafy-summer-428518-c1
export { writeCapability, readCapability } from './capabilityCallables';
// Giao việc (phân hệ 23, GY-0024): giao, phân lại, cập nhật tiến độ, xác nhận / trả lại; ghi erp_projects có assigned = true.
// Phát hành hàm này TRƯỚC rules và web. Không triển khai trong PR này:
//   firebase deploy --only functions:mig:writeWorkAssign --project leafy-summer-428518-c1
//   functions:mig:grantAssignFile (tệp đính kèm của việc) deploy cùng lượt, TRƯỚC web. Không cần IAM hay rules mới.
export { grantAssignFile, writeWorkAssign } from './workAssignCallables';
// Liên kết ký gửi khách: chép nội dung hợp đồng mới nhất (đề nghị thanh toán, nghiệm thu...) vào liên kết hiện hành.
// Không thêm rules, không cần index hay IAM mới. Phát hành trước web, cùng decideContractPaper (cũng làm mới liên kết sau khi duyệt).
// Không triển khai trong PR này:
//   firebase deploy --only functions:mig:refreshSigningSnapshot,functions:mig:keepCustomerSignature,functions:mig:decideContractPaper --project leafy-summer-428518-c1
// keepCustomerSignature: khách ký xong thì cất chữ ký theo từng chứng từ (trigger erp_party_a_proofs, cùng kiểu syncDeptChatRooms).
export { keepCustomerSignature, refreshSigningSnapshot } from './signingSnapshotCallables';
// GY-0012: tài liệu yêu cầu báo giá Kinh doanh gửi sản xuất. Path mig-rfq/{entity}/{leadId}/{uid}/{fileId}.
// Không triển khai trong PR này:
//   firebase deploy --only functions:mig:grantProductionRfqFile --project leafy-summer-428518-c1
export { grantProductionRfqFile } from './productionRfqCallables';
