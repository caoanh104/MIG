/**
 * Kiểm tra quyền ghi erp_hr_office (Mục 25: tuyển dụng, quyết định nhân sự, đào tạo, KPI).
 * Chuyển nguyên văn từ firestore.rules (hoS / hoK / hoC / hoU) sang máy chủ vì tổng rules sau biên dịch
 * vượt 256.000 byte. Không phụ thuộc firebase-admin. get() của rules = trạng thái trước lô.
 */
import { affectedKeys, deepEqual, isActiveStaff, mergeDoc, resolveIdentity, type Caller, type Reader } from './attendanceWrite';

export const HR_OFFICE_COLLECTION = 'erp_hr_office';
export const MAX_HR_WRITES = 20;

type Doc = Record<string, unknown>;

class Missing extends Error {}
const MISSING = new Missing('missing');
function f(d: unknown, k: string): unknown {
  if (!isMap(d) || !(k in d)) throw MISSING;
  return d[k];
}
function g(d: unknown, k: string, fallback: unknown): unknown {
  if (!isMap(d)) throw MISSING;
  return k in d ? d[k] : fallback;
}
const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function isMap(v: unknown): v is Doc {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function sz(v: unknown): number {
  if (str(v) || Array.isArray(v)) return v.length;
  if (isMap(v)) return Object.keys(v).length;
  throw MISSING;
}
function keys(v: unknown): string[] {
  if (!isMap(v)) throw MISSING;
  return Object.keys(v);
}
/** Phép `in` của rules: phần tử trong danh sách, hoặc khoá trong map. */
function has(x: unknown, xs: unknown): boolean {
  if (Array.isArray(xs)) return xs.some((y) => deepEqual(x, y));
  if (isMap(xs)) return str(x) && x in xs;
  throw MISSING;
}
const eq = (a: unknown, b: unknown) => deepEqual(a, b);
const ne = (a: unknown, b: unknown) => !deepEqual(a, b);
/** matches() của rules: khớp trọn chuỗi. */
function full(pattern: string, v: unknown): boolean {
  if (!str(v)) throw MISSING;
  return new RegExp(`^(?:${pattern})$`).test(v);
}
function branch(fn: () => boolean): boolean {
  try {
    return fn();
  } catch (error) {
    if (error instanceof Missing) return false;
    throw error;
  }
}
const any = (...fns: Array<() => boolean>) => fns.some(branch);

const KINDS = ['REQ', 'CAN', 'INT', 'DEC', 'PAY', 'CAS', 'PLN', 'CRS', 'ENR', 'ONB', 'SET', 'REV'];
const DEC_KEYS = ['title', 'note', 'code', 'seq', 'year', 'decisionType', 'employeeName', 'employeeEmail', 'employeeRecordId',
  'fromDept', 'toDept', 'fromTitle', 'toTitle', 'effectiveDate', 'hasPay'];

const dp = (p: Doc) => g(p, 'departmentCode', '');
const ro = (p: Doc) => g(p, 'role', '');
const hoE = (p: Doc, d: Doc) => ro(p) === 'SUPREME_ADMIN' || dp(p) === 'BAN_TONG_GIAM_DOC' || g(p, 'entity', '') === 'ALL' ||
  eq(f(d, 'entity'), g(p, 'entity', ''));
const hoM = (p: Doc) => ro(p) === 'SUPREME_ADMIN' || ['BAN_TONG_GIAM_DOC', 'PHONG_HANH_CHINH_NHAN_SU'].includes(dp(p) as string);
const hoA = (p: Doc) => dp(p) === 'BAN_TONG_GIAM_DOC' || ro(p) === 'SUPREME_ADMIN' ||
  (ro(p) === 'DEPT_HEAD' && dp(p) === 'PHONG_HANH_CHINH_NHAN_SU');
const hoFree = (v: unknown) => !str(v) || !full('.*[0-9]{5,}.*', v);
const hoLink = (v: unknown) => !str(v) || v.length === 0 || (v.length < 501 && full('https?://.+', v));

export function hoS(d: Doc): boolean {
  const kind = f(d, 'kind');
  const body = f(d, 'body');
  const ownerRule = ['CAN', 'INT', 'PAY', 'CRS'].includes(kind as string) ? eq(f(d, 'owner'), '') : sz(f(d, 'owner')) > 0;
  const bodyRule = () => {
    if (kind === 'PAY') {
      const amount = f(body, 'amount');
      const subject = f(body, 'subject');
      const ref = g(d, 'ref', '');
      return keys(body).every((k) => ['amount', 'subject'].includes(k)) && num(amount) && amount >= 0 &&
        str(subject) && subject.length > 0 && subject.length <= 128 && sz(ref) > 0 && sz(ref) < 121;
    }
    return sz(f(body, 'note')) < 4001 && sz(f(body, 'title')) < 301 &&
      !keys(body).some((k) => ['amount', 'salary', 'salaryAmount', 'luong'].includes(k)) &&
      hoFree(f(body, 'note')) && hoFree(f(body, 'title')) && hoFree(g(body, 'comment', '')) && hoFree(g(body, 'minutes', '')) &&
      hoFree(g(body, 'conclusion', '')) && hoFree(g(body, 'reason', '')) && hoFree(g(body, 'description', '')) &&
      hoLink(g(body, 'cvLink', '')) && (kind !== 'DEC' || keys(body).every((k) => DEC_KEYS.includes(k)));
  };
  return Object.keys(d).every((k) => ['id', 'kind', 'entity', 'status', 'dept', 'owner', 'viewers', 'body', 'by', 'at', 'up', 'ref'].includes(k)) &&
    KINDS.includes(kind as string) && ['MIG', 'MVN', 'MSG'].includes(f(d, 'entity') as string) &&
    sz(f(d, 'viewers')) < 31 && sz(body) < 41 &&
    (['CAN', 'INT', 'CRS', 'REQ', 'REV'].includes(kind as string) || sz(f(d, 'viewers')) === 0) &&
    ownerRule && bodyRule();
}

function hoK(n: Doc, e: Doc): boolean {
  return ['kind', 'entity', 'by', 'at', 'owner'].every((k) => eq(f(n, k), f(e, k))) && eq(g(n, 'ref', ''), g(e, 'ref', ''));
}

export interface HrActor {
  ad: boolean;
  p: Doc;
  live: boolean;
  u: string;
  pid: unknown;
}

export async function resolveHrActor(caller: Caller, read: Reader): Promise<HrActor> {
  const ident = await resolveIdentity(caller, read);
  const p = ident.admin ? {} : ident.profile;
  return { ad: ident.admin, p, live: isActiveStaff(p), u: caller.uid, pid: g(p, 'id', '') };
}

const mine = (x: HrActor, owner: unknown) => eq(owner, x.u) || eq(owner, x.pid);

export function hoC(x: HrActor, d: Doc): boolean {
  return branch(() => {
    if (!hoS(d) || !mine(x, f(d, 'by'))) return false;
    const kind = f(d, 'kind');
    const status = () => f(d, 'status');
    const body = () => f(d, 'body');
    const managerPath = () => (x.ad || (x.live && hoM(x.p) && hoE(x.p, d))) &&
      (kind !== 'DEC' || status() === 'D') && (kind !== 'PAY' || status() === 'D') &&
      (kind !== 'REV' || (ne(f(d, 'owner'), x.u) && ne(f(d, 'owner'), x.pid)) ||
        (status() === 'S' && sz(g(body(), 'm', [])) === 0 && eq(g(body(), 'g', ''), '') && eq(g(body(), 'hn', ''), '')));
    const base = () => !x.ad && x.live && hoE(x.p, d) && mine(x, f(d, 'owner')) && eq(f(d, 'dept'), dp(x.p));
    const ownPath = () => base() && any(
      () => kind === 'REQ' && status() === 'D' && sz(f(d, 'viewers')) < 8,
      () => kind === 'ONB' && status() === 'O' && sz(f(d, 'viewers')) === 0,
      () => kind === 'REV' && status() === 'S' && sz(f(d, 'viewers')) < 8 && sz(g(body(), 'm', [])) === 0 && eq(g(body(), 'g', ''), ''),
    );
    return any(managerPath, ownPath);
  });
}

export interface HrLookups {
  before: (id: string) => Doc | null;
}

export function hoU(x: HrActor, n: Doc, e: Doc, look: HrLookups): boolean {
  return branch(() => {
    if (!hoS(n) || !hoK(n, e)) return false;
    const a = () => f(e, 'status');
    const b = () => f(n, 'status');
    const k = f(e, 'kind');
    const nb = () => f(n, 'body');
    const eb = () => f(e, 'body');
    const ownE = () => mine(x, f(e, 'owner'));
    const same = () => eq(f(n, 'viewers'), f(e, 'viewers')) && eq(f(n, 'dept'), f(e, 'dept'));
    const payOk = () => k !== 'PAY' || (a() === 'D' && (b() === 'D' || (b() === 'I' &&
      eq(f(nb(), 'amount'), f(eb(), 'amount')) && eq(f(nb(), 'subject'), f(eb(), 'subject')) && (() => {
        const ref = g(e, 'ref', '');
        if (!str(ref) || ref.length === 0 || ref.includes('/')) throw MISSING;
        const target = look.before(ref);
        if (!target) throw MISSING;
        return f(target, 'status') === 'I';
      })())));
    const mgr = () => (k !== 'REV' || !ownE() ||
        (same() && a() === 'S' && b() === 'S' && eq(g(nb(), 'm', []), g(eb(), 'm', [])) && eq(g(nb(), 'g', ''), g(eb(), 'g', '')))) &&
      (x.ad || (x.live && hoM(x.p) && hoE(x.p, e))) && payOk() &&
      (eq(b(), a()) || !['A', 'I', 'X'].includes(b() as string) || x.ad || (x.live && hoA(x.p))) &&
      (a() !== 'I' || affectedKeys(n, e).every((key) => key === 'up'));
    const narrow = () => !x.ad && x.live && same() && any(
      () => k === 'REQ' && ownE() && a() === 'D' && (b() === 'D' || b() === 'P'),
      () => k === 'ONB' && ownE() && (b() === 'O' || b() === 'N'),
      () => k === 'REV' && ownE() && a() === 'S' && b() === 'S' && eq(g(nb(), 'm', []), g(eb(), 'm', [])) &&
        eq(g(nb(), 'g', ''), g(eb(), 'g', '')),
      () => k === 'REV' && ro(x.p) === 'DEPT_HEAD' && eq(f(e, 'dept'), dp(x.p)) && !ownE() && hoE(x.p, e) &&
        (a() === 'S' || a() === 'M') && b() === 'M' && eq(g(nb(), 's', []), g(eb(), 's', [])) && eq(g(nb(), 'g', ''), g(eb(), 'g', '')),
      () => k === 'INT' && (has(x.u, f(e, 'viewers')) || has(x.pid, f(e, 'viewers'))) && eq(b(), a()),
    );
    return any(mgr, narrow);
  });
}

function hasValidId(id: string, n: Doc): boolean {
  return str(n.id) && n.id === id && n.id.length >= 1 && n.id.length <= 128 && Object.keys(n).length <= 80;
}

export function createOk(x: HrActor, id: string, d: Doc): boolean {
  return hoC(x, d) && hasValidId(id, d);
}

export function updateOk(x: HrActor, id: string, n: Doc, e: Doc, look: HrLookups): boolean {
  return hoU(x, n, e, look) && hasValidId(id, n) && eq(n.id, e.id);
}

export interface HrWrite {
  id: string;
  data: Doc;
  merge: boolean;
  ifMatch?: string;
}

function idShapeOk(id: unknown): id is string {
  return str(id) && id.length >= 1 && id.length <= 128 && !id.includes('/') && id !== '.' && id !== '..';
}

/** Mốc so khi ghi: trường `up` (bản ghi nhân sự dùng `up` thay cho updatedAt). '' = phải chưa có. */
function stampOf(d: Doc | null): string {
  if (!d) return '';
  return str(d.up) ? d.up : '';
}

export async function planHrWrites(
  caller: Caller,
  writes: HrWrite[],
  read: Reader
): Promise<{ ok: true; plan: HrWrite[] } | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'aborted'; message: string }> {
  if (!Array.isArray(writes) || writes.length === 0 || writes.length > MAX_HR_WRITES) {
    return { ok: false, code: 'invalid-argument', message: `Cần từ 1 đến ${MAX_HR_WRITES} hồ sơ mỗi lần lưu.` };
  }
  const seen = new Set<string>();
  for (const w of writes) {
    if (!w || !idShapeOk(w.id) || !isMap(w.data) || seen.has(w.id)) {
      return { ok: false, code: 'invalid-argument', message: 'Dữ liệu nhân sự gửi lên không hợp lệ.' };
    }
    seen.add(w.id);
  }
  const actor = await resolveHrActor(caller, read);
  const cache = new Map<string, Doc | null>();
  const load = async (id: string) => {
    if (!cache.has(id)) cache.set(id, await read(`${HR_OFFICE_COLLECTION}/${id}`));
    return cache.get(id) ?? null;
  };
  const befores = await Promise.all(writes.map((w) => load(w.id)));
  // Quyết định gắn với phiếu lương: rules đọc get(ref) trước lô.
  await Promise.all(befores.map((b) => (b && idShapeOk(b.ref) ? load(b.ref) : null)));
  const look: HrLookups = { before: (id) => (idShapeOk(id) ? cache.get(id) ?? null : null) };

  for (let i = 0; i < writes.length; i += 1) {
    const w = writes[i];
    const before = befores[i];
    if (w.ifMatch !== undefined) {
      if ((before === null) !== (w.ifMatch === '') || (before && stampOf(before) !== w.ifMatch)) {
        return { ok: false, code: 'aborted', message: 'Hồ sơ vừa được người khác cập nhật. Tải lại rồi thử lại.' };
      }
    }
    const after = w.merge ? mergeDoc(before, w.data) : w.data;
    const allowed = before ? updateOk(actor, w.id, after, before, look) : createOk(actor, w.id, after);
    if (!allowed) return { ok: false, code: 'permission-denied', message: 'Không có quyền thực hiện thao tác này.' };
  }
  return { ok: true, plan: writes };
}
