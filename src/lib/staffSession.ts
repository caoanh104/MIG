/**
 * Hồ sơ nhân sự sau khi Firebase Auth đã đăng nhập.
 *
 * Forced rotation is completed server-side; the callable changes the credential
 * before clearing protected profile/claim flags. Normal self-service remains Firebase Auth.
 */
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { clearPasswordResetFlag } from './staffAccounts';
import {
  classifyStaffDocument,
  type StaffProfileResolution
} from './staffProfile';

export {
  BLOCKED_STAFF_MESSAGE,
  UNREADABLE_STAFF_MESSAGE,
  passwordChangeIssue,
  staffAccountFromProfile,
  classifyStaffDocument
} from './staffProfile';
export type { StaffProfileResolution } from './staffProfile';

function isPermissionDenied(error: unknown): boolean {
  const code = (error as { code?: string }).code || '';
  const message = error instanceof Error ? error.message : String(error);
  return code.includes('permission-denied') || message.toLowerCase().includes('permission');
}

async function readDoc(
  collectionName: string,
  id: string
): Promise<{ status: 'missing' } | { status: 'denied' } | { status: 'found'; data: Record<string, unknown> }> {
  try {
    const snap = await getDoc(doc(db, collectionName, id));
    if (!snap.exists()) return { status: 'missing' };
    return { status: 'found', data: snap.data() as Record<string, unknown> };
  } catch (error) {
    if (isPermissionDenied(error)) return { status: 'denied' };
    throw error;
  }
}

/**
 * erp_users/{uid} trước, rồi erp_user_by_email/{email} → profile.
 * Rules đang chạy cho phép nhân sự email đã xác minh, hồ sơ ACTIVE, đọc cả hai.
 */
export async function resolveSignedInStaffProfile(uid: string, email: string): Promise<StaffProfileResolution> {
  const cleanEmail = email.trim().toLowerCase();
  const uidDoc = uid ? await readDoc('erp_users', uid) : { status: 'missing' as const };
  if (uidDoc.status === 'found') {
    const classified = classifyStaffDocument(uid, uidDoc.data);
    if (classified.kind !== 'skip') return classified;
  }

  if (!cleanEmail.includes('@')) {
    return uidDoc.status === 'denied' ? { kind: 'unreadable' } : { kind: 'missing' };
  }

  const index = await readDoc('erp_user_by_email', cleanEmail);
  if (index.status === 'denied') return { kind: 'unreadable' };
  if (index.status === 'missing') {
    return uidDoc.status === 'denied' ? { kind: 'unreadable' } : { kind: 'missing' };
  }

  const profileId = typeof index.data.profileId === 'string' ? index.data.profileId : '';
  if (!profileId) return { kind: 'missing' };
  if (profileId === uid && uidDoc.status === 'found') {
    const classified = classifyStaffDocument(uid, uidDoc.data);
    return classified.kind === 'skip' ? { kind: 'missing' } : classified;
  }

  const profile = await readDoc('erp_users', profileId);
  if (profile.status === 'denied') return { kind: 'unreadable' };
  if (profile.status === 'missing') return { kind: 'missing' };
  const classified = classifyStaffDocument(profileId, profile.data);
  return classified.kind === 'skip' ? { kind: 'missing' } : classified;
}

function mapAuthError(error: unknown): Error {
  const code = (error as { code?: string }).code || '';
  if (code.includes('wrong-password') || code.includes('invalid-credential') || code.includes('invalid-login-credentials')) {
    return new Error('Mật khẩu hiện tại không đúng.');
  }
  if (code.includes('weak-password')) {
    return new Error('Mật khẩu mới quá yếu. Hãy dùng ít nhất 8 ký tự.');
  }
  if (code.includes('requires-recent-login')) {
    return new Error('Phiên đăng nhập đã cũ. Nhập lại mật khẩu hiện tại để tiếp tục.');
  }
  const raw = error instanceof Error ? error.message : 'Không đổi được mật khẩu.';
  return new Error(raw.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\s*$/i, ''));
}

/** Đổi mật khẩu Auth rồi tắt mustChangePassword trên đúng hồ sơ của mình. */
export async function changeStaffPassword(
  profileId: string,
  currentPassword: string,
  nextPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) {
    throw new Error('Phiên đăng nhập đã hết. Hãy đăng nhập lại.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
  } catch (error) {
    throw mapAuthError(error);
  }
  const token = await user.getIdTokenResult();
  const profile = await getDoc(doc(db, 'erp_users', profileId));
  if (token.claims.passwordResetRequired === true || profile.get('authPasswordResetRequired') === true || profile.get('mustChangePassword') === true) {
    await clearPasswordResetFlag(currentPassword, nextPassword);
    await signInWithEmailAndPassword(auth, user.email!, nextPassword);
    return;
  }
  try {
    await updatePassword(user, nextPassword);
  } catch (error) {
    const code = (error as { code?: string }).code || '';
    if (!code.includes('requires-recent-login')) throw mapAuthError(error);
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, nextPassword);
    } catch (retryError) {
      throw mapAuthError(retryError);
    }
  }
  // Normal self-service change has no server reset flag to clear.
}
