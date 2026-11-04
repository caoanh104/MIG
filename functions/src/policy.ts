export type StaffAction = 'create' | 'disable' | 'enable' | 'resetPassword' | 'delete' | 'clearPasswordReset';

export interface CallerIdentity {
  uid: string;
  email: string;
  adminClaim: boolean;
  tokenRole: string;
  migClaim: boolean;
  profileRole?: string;
  profileStatus?: string;
}

export interface ExistingAuth {
  authExists: boolean;
  emailVerified: boolean;
  migClaim: boolean;
  hasStaffProfile: boolean;
}

export type AccountClass = 'absent' | 'mig' | 'foreign';

const ADMIN_ROLES = new Set(['SUPREME_ADMIN']);
const STAFF_ROLES = new Set(['SUPREME_ADMIN', 'DEPT_HEAD', 'STAFF']);

export function isMigClaim(claims: Record<string, unknown> | undefined): boolean {
  if (!claims) return false;
  return claims.migStaff === true || claims.app === 'mig';
}

export function callerIsMigAdmin(caller: CallerIdentity): boolean {
  if (caller.profileStatus && caller.profileStatus !== 'ACTIVE') return false;
  const isAdmin =
    caller.adminClaim ||
    caller.tokenRole === 'SUPREME_ADMIN' ||
    caller.profileRole === 'SUPREME_ADMIN';
  const belongsToMig = caller.migClaim || (!!caller.profileRole && STAFF_ROLES.has(caller.profileRole));
  return isAdmin && belongsToMig && ADMIN_ROLES.has(caller.profileRole || caller.tokenRole || (caller.adminClaim ? 'SUPREME_ADMIN' : ''));
}

export function classifyAccount(existing: ExistingAuth): AccountClass {
  if (!existing.authExists) return 'absent';
  if (!existing.emailVerified) return 'foreign';
  if (existing.migClaim || existing.hasStaffProfile) return 'mig';
  return 'foreign';
}

export function refusalForCreate(kind: AccountClass): string | null {
  if (kind === 'absent') return null;
  if (kind === 'mig') return 'Email này đã là tài khoản nhân sự MIG.';
  return 'Email này đã có tài khoản đăng nhập trên hệ thống dùng chung. Không tiếp quản tài khoản của ứng dụng khác.';
}

export function mutationGuard(input: {
  action: 'disable' | 'enable' | 'delete' | 'resetPassword';
  actorUid: string;
  targetUid: string;
  targetIsActiveAdmin: boolean;
  otherActiveAdminCount: number;
}): string | null {
  if (input.action !== 'disable' && input.action !== 'delete') return null;
  if (input.actorUid && input.targetUid && input.actorUid === input.targetUid) {
    return input.action === 'delete'
      ? 'Không thể xóa chính tài khoản đang đăng nhập.'
      : 'Không thể tạm khóa chính tài khoản đang đăng nhập.';
  }
  if (input.targetIsActiveAdmin && input.otherActiveAdminCount < 1) {
    return 'Không thể khóa hoặc xóa quản trị viên cuối cùng.';
  }
  return null;
}

export function passwordIssue(password: string): string | null {
  if (password.length < 12) return 'Mật khẩu cần ít nhất 12 ký tự.';
  if (!/[a-z]/.test(password)) return 'Mật khẩu cần có chữ thường.';
  if (!/[A-Z]/.test(password)) return 'Mật khẩu cần có chữ hoa.';
  if (!/[0-9]/.test(password)) return 'Mật khẩu cần có chữ số.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Mật khẩu cần có ký tự đặc biệt.';
  return null;
}

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%*-_';

export function generateTempPassword(randomInt: (max: number) => number): string {
  const pick = (alphabet: string) => alphabet[randomInt(alphabet.length)] || alphabet[0];
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
  const all = UPPER + LOWER + DIGITS + SYMBOLS;
  while (chars.length < 16) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const swap = chars[i];
    chars[i] = chars[j];
    chars[j] = swap;
  }
  return chars.join('');
}

export function buildAudit(input: {
  actorUid: string;
  targetUid: string;
  targetEmail: string;
  action: string;
}): Record<string, string> {
  return {
    actorUid: input.actorUid,
    targetUid: input.targetUid,
    targetEmail: input.targetEmail,
    action: input.action,
    summary: `${input.action} ${input.targetEmail}`
  };
}
