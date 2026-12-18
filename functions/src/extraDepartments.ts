/**
 * Phòng kiêm nhiệm có QUYỀN THAO TÁC (chủ repo chốt 17/12/2026): người kiêm nhiệm được làm việc như
 * thành viên của phòng kiêm nhiệm, không chỉ vào nhóm chat / danh sách mời họp.
 *
 * Máy chủ ghi erp_users/{profileId}.extraDeptUntil = { mã phòng: hạn (ms, epoch) }:
 * - chỉ từ mục kiêm nhiệm ĐÃ XÁC NHẬN, đang hiệu lực (giống nhóm chat, secondmentRooms.ts);
 * - chỉ khi kiêm nhiệm CÙNG pháp nhân với hồ sơ (hồ sơ entity ALL thì mọi pháp nhân). Kiêm nhiệm sang
 *   pháp nhân khác (MIG → MVN) không cấp quyền: hồ sơ không đọc được dữ liệu pháp nhân kia, cần quyết riêng;
 * - không gồm Ban Tổng Giám đốc (quyền Ban TGĐ là quyền điều hành, không phải "thành viên phòng")
 *   và không gồm phòng chính;
 * - hạn = hết ngày effectiveTo theo giờ Việt Nam; không có ngày kết thúc thì NO_END_MS.
 *
 * firestore.rules (deptIs) so hạn với request.time nên hết hạn là mất quyền ngay, không cần máy chủ chạy lại.
 *
 * Quyền TRƯỞNG PHÒNG kiêm nhiệm (chủ repo đồng ý 17/12/2026): erp_users.extraDeptHeadUntil, cùng dạng, là phần con
 * của extraDeptUntil gồm các mục có chức danh tại đơn vị nhận là trưởng phòng (isHeadTitle: "Trưởng phòng ...",
 * "Trưởng ban ...", "Trưởng khối ...", "Trưởng / Giám đốc Trung tâm ...", "Kế toán trưởng"; "Phó trưởng phòng" không tính). Rules: activeDeptHead.
 * Logic thuần, không gọi Firebase.
 */
import { isActiveInternalStaff, readChatStaffProfile } from './chatRooms';
import { foldVi, serverHostDeptCodes, serverSecondmentActive, type ServerSecondment } from './secondmentRooms';

export const EXTRA_DEPT_FIELD = 'extraDeptUntil';
export const EXTRA_DEPT_HEAD_FIELD = 'extraDeptHeadUntil';
const EXTRA_FIELDS = [EXTRA_DEPT_FIELD, EXTRA_DEPT_HEAD_FIELD];

/** Chức danh tại đơn vị nhận là trưởng phòng. So không dấu, phải đứng đầu chức danh (loại "Phó trưởng phòng"). */
export function isHeadTitle(title: string | undefined): boolean {
  // Trưởng / Giám đốc Trung tâm (Trung tâm Nghiên cứu PTSP, 12/2026) cũng là người đứng đầu đơn vị.
  return /^(truong (phong|ban|khoi|trung tam)|giam doc trung tam|ke toan truong)( |$)/.test(foldVi(title));
}

/** Tối đa ngần này phòng kiêm nhiệm có quyền trên một hồ sơ. */
export const MAX_EXTRA_DEPARTMENTS = 6;

/** Không có ngày kết thúc: 9999-12-31. */
export const NO_END_MS = Date.UTC(9999, 11, 31);

/** Không cấp qua kiêm nhiệm. */
export const EXCLUDED_EXTRA_DEPTS: readonly string[] = ['BAN_TONG_GIAM_DOC'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CODE_RE = /^[A-Z_]{2,64}$/;

/** 00:00 giờ Việt Nam của ngày SAU `date` (yyyy-mm-dd), tức hết ngày `date`. */
export function endOfVnDayMs(date: string): number {
  if (!DATE_RE.test(date)) return NaN;
  return Date.parse(`${date}T00:00:00+07:00`) + 24 * 60 * 60 * 1000;
}

export type ExtraDeptUntil = Record<string, number>;

/** Đọc giá trị đang lưu, bỏ phần sai dạng. */
export function readExtraDeptUntil(raw: unknown): ExtraDeptUntil {
  const out: ExtraDeptUntil = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [code, until] of Object.entries(raw as Record<string, unknown>)) {
    if (CODE_RE.test(code) && typeof until === 'number' && Number.isSafeInteger(until) && until > 0) out[code] = until;
  }
  return out;
}

/**
 * Tính extraDeptUntil cho một hồ sơ erp_users từ các mục kiêm nhiệm đã nối chắc chắn với hồ sơ (linkedSecondments).
 * `on`: ngày hôm nay theo giờ Việt Nam (vnToday()).
 */
export function extraDeptUntilOf(
  profileData: Record<string, unknown> | null | undefined,
  secondments: readonly ServerSecondment[],
  on: string,
  headOnly = false,
): ExtraDeptUntil {
  const profile = readChatStaffProfile(profileData);
  if (!profile || !isActiveInternalStaff(profile) || !DATE_RE.test(on)) return {};
  const entity = profile.entity || 'MIG';
  const primary = profile.departmentCode;
  const best = new Map<string, number>();
  for (const s of secondments) {
    if (!s.confirmed || !serverSecondmentActive(s, on)) continue;
    if (entity !== 'ALL' && s.hostEntity !== entity) continue;
    if (headOnly && !isHeadTitle(s.hostTitle)) continue;
    const until = s.effectiveTo ? endOfVnDayMs(s.effectiveTo) : NO_END_MS;
    if (!Number.isFinite(until)) continue;
    for (const code of serverHostDeptCodes(s)) {
      if (code === primary || EXCLUDED_EXTRA_DEPTS.includes(code)) continue;
      best.set(code, Math.max(best.get(code) || 0, until));
    }
  }
  const out: ExtraDeptUntil = {};
  for (const code of [...best.keys()].sort().slice(0, MAX_EXTRA_DEPARTMENTS)) out[code] = best.get(code)!;
  return out;
}

/** Phòng kiêm nhiệm có quyền trưởng phòng: cùng điều kiện extraDeptUntilOf, thêm chức danh trưởng phòng. */
export function extraDeptHeadUntilOf(
  profileData: Record<string, unknown> | null | undefined,
  secondments: readonly ServerSecondment[],
  on: string,
): ExtraDeptUntil {
  return extraDeptUntilOf(profileData, secondments, on, true);
}

export interface ExtraDeptMaps {
  extra: ExtraDeptUntil;
  head: ExtraDeptUntil;
}

export function extraDeptMapsOf(
  profileData: Record<string, unknown> | null | undefined,
  secondments: readonly ServerSecondment[],
  on: string,
): ExtraDeptMaps {
  return { extra: extraDeptUntilOf(profileData, secondments, on), head: extraDeptHeadUntilOf(profileData, secondments, on) };
}

/** Phần cần ghi lên erp_users (map rỗng thì xóa trường), hoặc null nếu cả hai trường đã đúng. */
export function extraDeptUpdate(
  stored: Record<string, unknown> | null | undefined,
  next: ExtraDeptMaps,
  deleteValue: unknown,
): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const [field, value] of [[EXTRA_DEPT_FIELD, next.extra], [EXTRA_DEPT_HEAD_FIELD, next.head]] as const) {
    if (extraDeptWriteNeeded(stored ? stored[field] : undefined, value)) {
      out[field] = Object.keys(value).length ? value : deleteValue;
    }
  }
  return Object.keys(out).length ? out : null;
}

export function sameExtraDeptUntil(a: unknown, b: unknown): boolean {
  const x = readExtraDeptUntil(a);
  const y = readExtraDeptUntil(b);
  const kx = Object.keys(x).sort();
  const ky = Object.keys(y).sort();
  return kx.length === ky.length && kx.every((k, i) => k === ky[i] && x[k] === y[k]);
}

/** Cần ghi không: giá trị đang lưu (thô) khác giá trị tính được. Thiếu trường và {} coi như nhau. */
export function extraDeptWriteNeeded(stored: unknown, next: ExtraDeptUntil): boolean {
  const raw = stored === undefined || stored === null ? {} : stored;
  // Giá trị sai dạng (ai đó ghi tay) thì ghi đè dù phần đọc được trùng.
  const clean = readExtraDeptUntil(raw);
  const malformed = typeof raw !== 'object' || Array.isArray(raw) ||
    Object.keys(raw as object).length !== Object.keys(clean).length;
  return malformed || !sameExtraDeptUntil(clean, next);
}

/** Các phòng kiêm nhiệm còn hạn lúc nowMs. */
export function activeExtraDepartmentCodes(raw: unknown, nowMs: number): string[] {
  const map = readExtraDeptUntil(raw);
  return Object.keys(map).filter((code) => map[code] > nowMs).sort();
}

/**
 * Trưởng phòng `code` (như activeDeptHead trong firestore.rules): hồ sơ ACTIVE, role DEPT_HEAD ở phòng chính,
 * hoặc phòng kiêm nhiệm có quyền trưởng phòng còn hạn.
 */
export function isDeptHead(
  profile: { role?: unknown; departmentCode?: unknown; extraDeptHeadUntil?: unknown } | null | undefined,
  code: string,
  nowMs: number,
): boolean {
  if (!profile || !code) return false;
  if (profile.role === 'DEPT_HEAD' && profile.departmentCode === code) return true;
  return activeExtraDepartmentCodes(profile.extraDeptHeadUntil, nowMs).includes(code);
}

/** Thành viên phòng `code`: phòng chính hoặc phòng kiêm nhiệm còn hạn (như deptIs trong firestore.rules). */
export function isDeptMember(
  profile: { departmentCode?: unknown; extraDeptUntil?: unknown } | null | undefined,
  code: string,
  nowMs: number,
): boolean {
  if (!profile || !code) return false;
  if (profile.departmentCode === code) return true;
  return activeExtraDepartmentCodes(profile.extraDeptUntil, nowMs).includes(code);
}

function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  const obj = value as Record<string, unknown>;
  if (typeof (obj as { toMillis?: unknown }).toMillis === 'function' && typeof (obj as { isEqual?: unknown }).isEqual === 'function') {
    return `ts:${(obj as { toMillis: () => number }).toMillis()}`;
  }
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) throw new Error('unsupported');
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`).join(',')}}`;
}

/**
 * Lần ghi erp_users chỉ đổi extraDeptUntil / extraDeptHeadUntil (do chính máy chủ ghi): trigger không đồng bộ lại nhóm chat,
 * tránh vòng lặp. Giá trị lạ không so được thì coi như có đổi khác (an toàn: chạy đủ).
 */
export function onlyExtraDeptChanged(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): boolean {
  if (!before || !after) return false;
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const f of EXTRA_FIELDS) keys.delete(f);
  try {
    for (const k of keys) if (stable(before[k]) !== stable(after[k])) return false;
    return EXTRA_FIELDS.some((f) => stable(before[f] ?? null) !== stable(after[f] ?? null));
  } catch {
    return false;
  }
}
