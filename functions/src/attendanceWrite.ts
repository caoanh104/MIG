/**
 * Kiểm tra quyền ghi erp_attendance (Mục 24, Chấm công). Chuyển nguyên văn từ firestore.rules
 * (createOk / updateOk / restUpdate) sang máy chủ, vì tổng kích thước rules sau biên dịch vượt 256.000 byte.
 * File này không phụ thuộc firebase-admin: callable (attendanceCallables.ts) và test dùng chung.
 *
 * Quy ước như rules: trường thiếu hoặc sai kiểu làm điều kiện sai (rules báo lỗi = từ chối).
 */

export const ATTENDANCE_COLLECTION = 'erp_attendance';
export const MAX_ATTENDANCE_WRITES = 450;

type Doc = Record<string, unknown>;

/** Đọc một tài liệu theo đường dẫn "collection/id"; null nếu không có. */
export type Reader = (path: string) => Promise<Doc | null>;

export interface Caller {
  uid: string;
  email: string;
  emailVerified: boolean;
  claims: Record<string, unknown>;
}

export interface AttendanceWrite {
  id: string;
  data: Doc;
  /** true: gộp vào tài liệu cũ (như setDoc merge), false: ghi đè cả tài liệu. */
  merge: boolean;
  /** Điều kiện "chưa ai sửa": updatedAt hiện tại phải bằng giá trị này; '' = tài liệu chưa có. */
  ifMatch?: string;
}

export interface Actor {
  on: boolean;
  ex: boolean;
  hr: boolean;
  dept: string;
  role: string;
  ent: string;
  uid: string;
  /** profileId trong chỉ mục email, chỉ khi hasLinkedProfile() đúng; '' nếu không. */
  linkedId: string;
}

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const get = (d: Doc, k: string, fallback: unknown): unknown => (k in d ? d[k] : fallback);
const s = (d: Doc, k: string): string => {
  const v = get(d, k, '');
  return str(v) ? v : '';
};
const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);
const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const YM = /^[0-9]{4}-[0-9]{2}$/;
const full = (re: RegExp, v: unknown) => str(v) && re.test(v);

function profileIsActive(p: Doc): boolean {
  return get(p, 'status', 'ACTIVE') === 'ACTIVE' && get(p, 'authPasswordResetRequired', false) !== true;
}

function activeStaff(p: Doc | null): boolean {
  return !!p && Object.keys(p).length > 0 && profileIsActive(p) && ['', 'STAFF'].includes(s(p, 'accountKind'));
}

export interface SubsystemIdentity {
  /** subsystemCanonicalAdmin() */
  admin: boolean;
  /** subsystemActor(): hồ sơ theo uid (email khớp) hoặc theo chỉ mục email; {} nếu không có. */
  profile: Doc;
  /** profileId trong chỉ mục email khi hasLinkedProfile() đúng; '' nếu không. */
  linkedId: string;
}

/** subsystemCanonicalAdmin() + subsystemActor() + chỉ mục email, như firestore.rules. */
export async function resolveIdentity(caller: Caller, read: Reader): Promise<SubsystemIdentity> {
  const signedIn = !!caller.uid && caller.claims.passwordResetRequired !== true;
  const verified = signedIn && caller.emailVerified;
  const email = caller.email.toLowerCase();
  const uidProfile = signedIn ? await read(`erp_users/${caller.uid}`) : null;
  const index = verified && email ? await read(`erp_user_by_email/${email}`) : null;
  const indexId = index && str(index.profileId) ? index.profileId : '';
  const linked = indexId ? await read(`erp_users/${indexId}`) : null;
  const linkedId = linked ? indexId : '';

  const tokenAdmin = verified && (caller.claims.admin === true || caller.claims.role === 'SUPREME_ADMIN');
  const admin = tokenAdmin && !!uidProfile && activeStaff(uidProfile) &&
    s(uidProfile, 'role') === 'SUPREME_ADMIN' && s(uidProfile, 'email').toLowerCase() === email;

  let profile: Doc = {};
  if (uidProfile) {
    const bound = verified && !!email && s(uidProfile, 'email').toLowerCase() === email;
    profile = bound ? uidProfile : {};
  } else if (verified && linked) {
    profile = linked;
  }
  return { admin, profile, linkedId };
}

export function isActiveStaff(p: Doc): boolean {
  return activeStaff(p);
}

/** who() của khối erp_attendance. */
export async function resolveActor(caller: Caller, read: Reader): Promise<Actor> {
  const id = await resolveIdentity(caller, read);
  const u: Doc = id.admin ? {} : id.profile;
  const ex = id.admin || s(u, 'role') === 'SUPREME_ADMIN' || s(u, 'departmentCode') === 'BAN_TONG_GIAM_DOC';
  const entRaw = get(u, 'entity', 'MIG');
  return {
    on: id.admin || activeStaff(u),
    ex,
    hr: ex || s(u, 'departmentCode') === 'PHONG_HANH_CHINH_NHAN_SU',
    dept: s(u, 'departmentCode'),
    role: s(u, 'role'),
    ent: str(entRaw) ? entRaw : '',
    uid: caller.uid,
    linkedId: id.linkedId,
  };
}

const see = (w: Actor, d: Doc) => w.ex || w.ent === 'ALL' || w.ent === d.entity;
const own = (w: Actor, d: Doc) => [s(d, 'ownerUid'), s(d, 'profileId'), s(d, 'personKey')].includes(w.uid);
const head = (w: Actor, d: Doc) => w.role === 'DEPT_HEAD' && w.dept !== '' && w.dept === s(d, 'departmentCode');
const legacy = (w: Actor, d: Doc) => w.linkedId !== '' &&
  [s(d, 'profileId'), s(d, 'ownerUid'), s(d, 'personKey')].includes(w.linkedId);
const base = (d: Doc) => ['SHEET', 'LEAVE', 'QUOTA', 'OT', 'LOCK', 'CAL'].includes(d.kind as string) &&
  ['MIG', 'MVN', 'MSG'].includes(d.entity as string);
const dayOk = (v: unknown) => v === '' || full(DAY, v);
const daysOk = (v: unknown) => full(/^[.CNPKLT]{31}$/, v);
const calOk = (d: Doc) => ['OFF', 'HALF', 'WORK'].includes(d.saturday as string) && Array.isArray(d.holidays) && d.holidays.length <= 40;
const leaveShape = (d: Doc) => str(d.from) && str(d.to) && d.from <= d.to && num(d.days) && d.days > 0 && d.days <= 60 &&
  (d.from !== d.to || d.days <= 1) && full(DAY, d.from) && full(DAY, d.to);
const hoursOk = (d: Doc) => num(d.hours) && d.hours > 0 && d.hours <= 12;

function hasValidId(id: string, n: Doc): boolean {
  return str(n.id) && n.id === id && n.id.length >= 1 && n.id.length <= 128 && Object.keys(n).length <= 80;
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (isMap(a) && isMap(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return false;
}

/** Trường đổi giữa hai bản (như diff().affectedKeys() của rules). */
export function affectedKeys(n: Doc, e: Doc): string[] {
  const keys = new Set([...Object.keys(n), ...Object.keys(e)]);
  return [...keys].filter((k) => !(k in n) || !(k in e) || !deepEqual(n[k], e[k]));
}

/** Kết quả setDoc(..., { merge: true }): gộp đệ quy các map, thay mảng và giá trị đơn. */
export function mergeDoc(before: Doc | null, patch: Doc): Doc {
  const out: Doc = { ...(before || {}) };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isMap(v) && isMap(out[k]) ? mergeDoc(out[k] as Doc, v) : v;
  }
  return out;
}

interface Lookups {
  lockClosed: (entity: unknown, month: unknown) => boolean;
  mateRow: (personKey: unknown) => Doc | null;
}

function selfOwned(w: Actor, d: Doc): boolean {
  return d.createdByUid === w.uid && d.ownerUid === w.uid && (d.personKey === w.uid || (w.linkedId !== '' && d.personKey === w.linkedId));
}

function mate(d: Doc, row: Doc | null): boolean {
  const r = row || {};
  return d.ownerUid === d.personKey && d.profileId === d.personKey && str(d.departmentCode) &&
    s(r, 'departmentCode') === d.departmentCode && (s(r, 'entity') === d.entity || s(r, 'entity') === 'ALL');
}

export function createOk(w: Actor, id: string, d: Doc, look: Lookups): boolean {
  if (!(w.on && hasValidId(id, d) && base(d) && see(w, d) && dayOk(get(d, 'from', '')) && dayOk(get(d, 'to', '')) &&
    dayOk(get(d, 'date', '')) && (d.kind === 'LOCK' || !/^lk-/.test(id)))) return false;
  const otId = () => id === `ot-${d.entity}-${d.personKey}-${d.date}`;
  const otShape = () => hoursOk(d) && full(DAY, d.date) && d.yearMonth === (d.date as string).slice(0, 7) && otId();
  switch (d.kind) {
    case 'SHEET':
      return w.hr && !own(w, d) && !legacy(w, d) && full(YM, d.yearMonth) && !look.lockClosed(d.entity, d.yearMonth) && daysOk(d.days);
    case 'QUOTA':
      return w.hr && !own(w, d) && !legacy(w, d);
    case 'CAL':
      return w.hr && calOk(d);
    case 'LOCK':
      return w.hr && d.locked === true && full(YM, d.yearMonth) && id === `lk-${d.entity}-${d.yearMonth}`;
    case 'LEAVE':
      return selfOwned(w, d) && d.status === 'CHO_QUAN_LY' && (w.ex || d.departmentCode === w.dept) && leaveShape(d);
    case 'OT':
      return (selfOwned(w, d) && d.status === 'CHO_QUAN_LY' && (w.ex || d.departmentCode === w.dept) && otShape()) ||
        (head(w, d) && !own(w, d) && !legacy(w, d) && mate(d, look.mateRow(d.personKey)) && d.status === 'CHO_HCNS' &&
          d.createdByUid === w.uid && d.managerUid === w.uid && otShape());
    default:
      return false;
  }
}

const OWNER_KEYS = ['status', 'reason', 'from', 'to', 'days', 'hours', 'leaveType', 'dayKind', 'startHalf', 'endHalf', 'year', 'updatedAt'];
const DECIDE_KEYS = ['status', 'managerUid', 'managerName', 'managerAt', 'managerNote', 'hrUid', 'hrName', 'hrAt', 'hrNote', 'updatedAt'];

export function updateOk(w: Actor, id: string, n: Doc, e: Doc, look: Lookups): boolean {
  const idSame = hasValidId(id, n) && n.id === e.id;
  // Chủ đơn gửi lại đăng ký làm thêm bị từ chối (rules không xét who()).
  if (e.kind === 'OT' && e.status === 'TU_CHOI' && n.status === 'CHO_QUAN_LY' && n.kind === 'OT' &&
    s(e, 'ownerUid') === w.uid && n.date === e.date && n.personKey === e.personKey && n.entity === e.entity &&
    n.yearMonth === e.yearMonth && hoursOk(n) && idSame) return true;

  const keys = affectedKeys(n, e);
  const only = (allowed: string[]) => keys.every((k) => allowed.includes(k));
  if (!(w.on && idSame && base(n) && see(w, e) && n.kind === e.kind && n.entity === e.entity &&
    s(n, 'personKey') === s(e, 'personKey') && s(n, 'yearMonth') === s(e, 'yearMonth') &&
    (n.kind !== 'OT' || n.date === e.date) && (s(n, 'ownerUid') === s(e, 'ownerUid') || s(e, 'ownerUid') === ''))) return false;

  if (e.kind === 'SHEET') {
    return w.hr && !own(w, e) && !own(w, n) && !legacy(w, e) && !legacy(w, n) && !look.lockClosed(e.entity, e.yearMonth) && daysOk(n.days);
  }
  if (e.kind === 'QUOTA') return w.hr && !own(w, e) && !legacy(w, e);
  if (e.kind === 'CAL') return w.hr && calOk(n);
  if (e.kind === 'LOCK') return (n.locked === true && w.hr) || (e.locked === true && n.locked === false && w.ex);
  if (e.kind !== 'LEAVE' && e.kind !== 'OT') return false;

  if (own(w, e)) {
    return e.status === 'CHO_QUAN_LY' && ['CHO_QUAN_LY', 'TU_CHOI'].includes(n.status as string) && only(OWNER_KEYS) &&
      dayOk(get(n, 'from', '')) && dayOk(get(n, 'to', '')) && dayOk(get(n, 'date', '')) &&
      (n.kind !== 'LEAVE' || leaveShape(n)) && (n.kind !== 'OT' || hoursOk(n));
  }
  if (!only(DECIDE_KEYS)) return false;
  const eMgr = s(e, 'managerUid');
  return (e.status === 'CHO_QUAN_LY' && n.status === 'CHO_HCNS' && s(n, 'managerUid') === w.uid && (eMgr === '' || eMgr === w.uid) && (head(w, e) || w.ex)) ||
    (e.status === 'CHO_QUAN_LY' && n.status === 'TU_CHOI' && (head(w, e) || w.ex)) ||
    (e.status === 'CHO_HCNS' && ['DUYET', 'TU_CHOI'].includes(n.status as string) && w.hr && (w.ex || (eMgr !== '' && eMgr !== w.uid))) ||
    (e.status === 'DUYET' && n.status === 'HUY' && w.hr);
}

/** Id hợp lệ cho tài liệu Firestore (không có /, không rỗng, không quá dài). */
function idShapeOk(id: unknown): id is string {
  return str(id) && id.length >= 1 && id.length <= 128 && !id.includes('/') && id !== '.' && id !== '..';
}

export interface Planned {
  id: string;
  data: Doc;
  merge: boolean;
}

/**
 * Xét cả lô ghi. Mỗi lệnh được xét trên trạng thái TRƯỚC lô (như rules xét từng lệnh trong một batch).
 * Trả lỗi tiếng Việt đầu tiên, hoặc danh sách lệnh sẽ ghi.
 */
export async function planAttendanceWrites(
  caller: Caller,
  writes: AttendanceWrite[],
  read: Reader
): Promise<{ ok: true; plan: Planned[] } | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'aborted'; message: string }> {
  if (!Array.isArray(writes) || writes.length === 0 || writes.length > MAX_ATTENDANCE_WRITES) {
    return { ok: false, code: 'invalid-argument', message: `Cần từ 1 đến ${MAX_ATTENDANCE_WRITES} bản ghi mỗi lần lưu.` };
  }
  const seen = new Set<string>();
  for (const wr of writes) {
    if (!wr || !idShapeOk(wr.id) || !isMap(wr.data) || seen.has(wr.id)) {
      return { ok: false, code: 'invalid-argument', message: 'Dữ liệu chấm công gửi lên không hợp lệ.' };
    }
    seen.add(wr.id);
  }
  const actor = await resolveActor(caller, read);
  const cache = new Map<string, Doc | null>();
  const cached = async (path: string) => {
    if (!cache.has(path)) cache.set(path, await read(path));
    return cache.get(path) ?? null;
  };
  const befores = await Promise.all(writes.map((wr) => cached(`${ATTENDANCE_COLLECTION}/${wr.id}`)));

  // Tra trước khóa sổ và hồ sơ người được đăng ký giúp mà lô cần.
  const lockIds = new Set<string>();
  const people = new Set<string>();
  writes.forEach((wr, i) => {
    const after = wr.merge ? mergeDoc(befores[i], wr.data) : wr.data;
    for (const d of [after, befores[i]]) {
      if (d && str(d.entity) && full(YM, d.yearMonth)) lockIds.add(`lk-${d.entity}-${d.yearMonth}`);
    }
    if (str(after.personKey) && after.personKey) people.add(after.personKey);
  });
  const locks = new Map<string, Doc | null>();
  await Promise.all([...lockIds].map(async (lid) => locks.set(lid, await cached(`${ATTENDANCE_COLLECTION}/${lid}`))));
  const rows = new Map<string, Doc | null>();
  await Promise.all([...people].map(async (pk) => rows.set(pk, await cached(`erp_users/${pk}`))));
  const look: Lookups = {
    lockClosed: (entity, month) => {
      if (!str(entity) || !full(YM, month)) return false;
      const lk = locks.get(`lk-${entity}-${month}`);
      return !!lk && lk.kind === 'LOCK' && lk.entity === entity && lk.yearMonth === month && lk.locked === true;
    },
    mateRow: (pk) => (str(pk) ? rows.get(pk) ?? null : null),
  };

  const plan: Planned[] = [];
  for (let i = 0; i < writes.length; i += 1) {
    const wr = writes[i];
    const before = befores[i];
    if (wr.ifMatch !== undefined) {
      const current = before ? s(before, 'updatedAt') : '';
      if ((before === null) !== (wr.ifMatch === '') || (before && current !== wr.ifMatch)) {
        return { ok: false, code: 'aborted', message: 'Dữ liệu vừa được người khác cập nhật. Tải lại rồi thử lại.' };
      }
    }
    const after = wr.merge ? mergeDoc(before, wr.data) : wr.data;
    const allowed = before ? updateOk(actor, wr.id, after, before, look) : createOk(actor, wr.id, after, look);
    if (!allowed) {
      return { ok: false, code: 'permission-denied', message: 'Không có quyền thực hiện thao tác này.' };
    }
    plan.push({ id: wr.id, data: wr.data, merge: wr.merge });
  }
  return { ok: true, plan };
}
