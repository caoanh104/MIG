/**
 * Kiểm tra quyền ghi erp_office_registers (Mục 26: công văn đến/đi, con dấu, giấy tờ pháp lý, sổ số).
 * Chuyển nguyên văn từ firestore.rules (cvNew / cvOk / cvNum / cvKeep / cvUp / cvSt ...) sang máy chủ,
 * vì tổng rules sau biên dịch vượt 256.000 byte. Không phụ thuộc firebase-admin.
 * get() của rules = trước lô; getAfter() = sau cả lô; exists() = trước lô.
 */
import { affectedKeys, deepEqual, isActiveStaff, mergeDoc, resolveIdentity, type Caller, type Reader } from './attendanceWrite';

export const REGISTER_COLLECTION = 'erp_office_registers';
export const MAX_REGISTER_WRITES = 10;

type Doc = Record<string, unknown>;

class Missing extends Error {}
const MISSING = new Missing('missing');
function f(d: Doc | null | undefined, k: string): unknown {
  if (!d || !(k in d)) throw MISSING;
  return d[k];
}
const g = (d: Doc, k: string, fallback: unknown): unknown => (k in d ? d[k] : fallback);
const str = (v: unknown): v is string => typeof v === 'string';
const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);
function sz(v: unknown): number {
  if (str(v) || Array.isArray(v)) return v.length;
  if (isMap(v)) return Object.keys(v).length;
  throw MISSING;
}
function inList(v: unknown, xs: unknown): boolean {
  if (!Array.isArray(xs)) throw MISSING;
  return xs.includes(v);
}
function matches(v: unknown, pattern: string): boolean {
  if (!str(v)) throw MISSING;
  let re: RegExp;
  try {
    re = new RegExp(pattern);
  } catch {
    throw MISSING;
  }
  return re.test(v);
}
function branch(fn: () => boolean): boolean {
  try {
    return fn();
  } catch (error) {
    if (error instanceof Missing) return false;
    throw error;
  }
}
/** string() của rules. */
const ruleString = (v: unknown): string => {
  if (typeof v !== 'number') throw MISSING;
  return String(v);
};
const plus1 = (v: unknown): number => {
  if (typeof v !== 'number') throw MISSING;
  return v + 1;
};
/** Phép + của rules: chỉ nối chuỗi, sai kiểu là lỗi. */
function cat(...xs: unknown[]): string {
  if (!xs.every(str)) throw MISSING;
  return (xs as string[]).join('');
}

const DAY = '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';

const broadProfile = (p: Doc) => g(p, 'role', '') === 'SUPREME_ADMIN' || g(p, 'departmentCode', '') === 'BAN_TONG_GIAM_DOC' || g(p, 'entity', '') === 'ALL';
const profileSees = (p: Doc, d: Doc) => broadProfile(p) || g(d, 'entity', 'MIG') === 'ALL' || g(p, 'entity', 'MIG') === g(d, 'entity', 'MIG');
const cvOff = (p: Doc) => g(p, 'role', '') === 'SUPREME_ADMIN' || ['BAN_TONG_GIAM_DOC', 'PHONG_HANH_CHINH_NHAN_SU'].includes(g(p, 'departmentCode', '') as string);

export interface RegLookups {
  before: (collection: string, id: string) => Doc | null;
  after: (collection: string, id: string) => Doc | null;
}

interface Ctx {
  uid: string;
  admin: boolean;
  p: Doc;
  live: boolean;
  look: RegLookups;
}

function cvDay(d: Doc, n: string): boolean {
  const v = g(d, n, '');
  return v === '' || (str(v) && new RegExp(DAY).test(v));
}

function cvSt(d: Doc): boolean {
  const k = f(d, 'kind');
  const s = f(d, 'status') as string;
  return (k === 'IN' && ['W', 'P', 'X', 'L'].includes(s)) || (k === 'OUT' && ['N', 'C', 'A', 'R', 'H'].includes(s)) ||
    (k === 'SEAL' && ['G', 'M', 'S'].includes(s)) || (k === 'REQ' && ['C', 'A', 'R', 'K', 'M', 'T'].includes(s)) ||
    (k === 'LEGAL' && ['V', 'L'].includes(s)) || (k === 'COUNTER' && s === 'OPEN');
}

function cvOk(d: Doc): boolean {
  const kind = f(d, 'kind');
  const year = f(d, 'year');
  return cvSt(d) && ['COUNTER', 'IN', 'OUT', 'SEAL', 'REQ', 'LEGAL'].includes(kind as string) && ['MIG', 'MVN', 'MSG'].includes(f(d, 'entity') as string) &&
    sz(year) === 4 && sz(f(d, 'summary')) < 1001 && sz(f(d, 'note')) < 2001 && sz(f(d, 'uids')) < 13 &&
    sz(g(d, 'sender', '')) < 201 && sz(g(d, 'recipient', '')) < 201 && sz(g(d, 'docNo', '')) < 81 && sz(g(d, 'reason', '')) < 1001 &&
    sz(g(d, 'signerName', '')) < 121 && sz(g(d, 'assigneeName', '')) < 121 && sz(g(d, 'keeperName', '')) < 121 &&
    sz(g(d, 'sealName', '')) < 201 && sz(g(d, 'issuer', '')) < 201 && sz(g(d, 'lastId', '')) < 81 &&
    cvDay(d, 'receivedOn') && cvDay(d, 'dueOn') && cvDay(d, 'expiresOn') && cvDay(d, 'docDate') &&
    (kind !== 'IN' || matches(f(d, 'receivedOn'), cat('^', year, '-[0-9]{2}-[0-9]{2}$'))) &&
    (kind !== 'OUT' || (matches(f(d, 'docDate'), cat('^', year, '-[0-9]{2}-[0-9]{2}$')) &&
      ((f(d, 'status') !== 'H' && f(d, 'seq') === 0 && f(d, 'regNo') === '' && f(d, 'symbol') === '') || (d.status === 'H' && (f(d, 'seq') as number) > 0)))) &&
    (kind !== 'LEGAL' || matches(f(d, 'expiresOn'), DAY)) &&
    (kind !== 'COUNTER' || (['IN', 'OUT'].includes(f(d, 'book') as string) && Number.isInteger(f(d, 'seq')) && (d.seq as number) >= 0 &&
      sz(f(d, 'prefix')) > 1 && sz(d.prefix) < 17 && sz(f(d, 'uids')) === 0)) &&
    (kind === 'COUNTER' || (sz(f(d, 'summary')) > 0 && inList(f(d, 'createdByUid'), f(d, 'uids')))) &&
    ((kind !== 'SEAL' && kind !== 'REQ') || inList(f(d, 'keeperUid'), f(d, 'uids')));
}

function cvKeep(c: Ctx, d: Doc): boolean {
  // let của rules chỉ tính khi dùng: phiếu không phải REQ không cần sealId.
  if (f(d, 'kind') !== 'REQ') return true;
  const sealId = f(d, 'sealId');
  if (!idShapeOk(sealId)) throw MISSING;
  const s = c.look.before(REGISTER_COLLECTION, sealId);
  if (!s) throw MISSING;
  return f(s, 'kind') === 'SEAL' && f(s, 'entity') === f(d, 'entity') && g(s, 'keeperUid', '') === f(d, 'keeperUid');
}

function cvNew(c: Ctx, id: string, d: Doc): boolean {
  const off = c.admin || (c.live && cvOff(c.p) && profileSees(c.p, d));
  const own = c.live && profileSees(c.p, d) && f(d, 'createdByUid') === c.uid;
  const kind = f(d, 'kind');
  const status = f(d, 'status');
  const start = (kind === 'IN' && status === 'W') ||
    (kind === 'OUT' && status === 'N' && g(d, 'approvalId', '') === '' && f(d, 'seq') === 0) ||
    (kind === 'SEAL' && status === 'G') ||
    (kind === 'REQ' && status === 'C' && g(d, 'approvalId', '') === '') ||
    (kind === 'LEGAL' && status === 'V');
  const slot = () => cat(f(d, 'entity'), '-', f(d, 'year'), '-');
  return f(d, 'createdByUid') === c.uid && (
    branch(() => kind === 'COUNTER' && [0, 1].includes(f(d, 'seq') as number) && id === cat(slot(), f(d, 'book')) && off) ||
    branch(() => start && id !== `${slot()}IN` && id !== `${slot()}OUT` && (off || (own && ['OUT', 'REQ'].includes(kind as string)))));
}

function cvApr(c: Ctx, d: Doc): boolean {
  const aid = f(d, 'approvalId');
  if (!idShapeOk(aid)) throw MISSING;
  const x = c.look.before('erp_approvals', aid);
  if (!x) throw MISSING;
  const who = g(x, 'approvedByUid', '') as string;
  const scope = g(x, 'approverEntity', '');
  return f(x, 'status') === 'Đã phê duyệt' && f(x, 'sourceId') === f(d, 'id') && g(x, 'sourceType', '') === REGISTER_COLLECTION &&
    g(x, 'entity', '') === f(d, 'entity') && g(x, 'createdByUid', '') === f(d, 'createdByUid') && g(x, 'kind', '') === f(d, 'kind') &&
    sz(who) > 0 && who !== d.createdByUid && who !== g(x, 'requesterUid', '') &&
    (scope === d.entity || scope === 'ALL' || g(x, 'approverDept', '') === 'BAN_TONG_GIAM_DOC');
}

function cvGate(c: Ctx, d: Doc, e: Doc): boolean {
  const ds = f(d, 'status');
  const es = f(e, 'status');
  return (ds !== 'H' || es === 'A') && (ds !== 'K' || es === 'A') && (ds !== 'T' || es === 'M') &&
    ((ds !== 'A' && !(f(d, 'kind') === 'REQ' && ds === 'M' && ds !== es)) || cvApr(c, d));
}

function cvNum(c: Ctx, method: 'create' | 'update', d: Doc, e: Doc | null): boolean {
  const go = method === 'update' && f(d, 'kind') === 'OUT' && f(e, 'status') === 'A' && f(d, 'status') === 'H';
  const inn = method === 'create' && f(d, 'kind') === 'IN';
  if (!go && !inn) return true;
  const book = inn ? 'IN' : 'OUT';
  const cid = cat(f(d, 'entity'), '-', f(d, 'year'), '-', book);
  if (!idShapeOk(cid)) throw MISSING;
  const after = c.look.after(REGISTER_COLLECTION, cid);
  if (!after) throw MISSING;
  const before = c.look.before(REGISTER_COLLECTION, cid);
  const step = before ? f(after, 'seq') === plus1(f(before, 'seq')) : f(after, 'seq') === 1;
  return f(d, 'seq') === f(after, 'seq') && g(after, 'lastId', '') === f(d, 'id') && step &&
    matches(f(d, 'regNo'), cat('^0*', ruleString(f(d, 'seq')), '/', f(d, 'year'), '$')) &&
    (inn || f(d, 'symbol') === cat(f(d, 'regNo'), '/', f(after, 'prefix')));
}

function cvFwd(d: Doc, e: Doc): boolean {
  const ek = f(e, 'kind');
  const es = f(e, 'status');
  const ds = f(d, 'status') as string;
  const to = (xs: string[]) => xs.includes(ds);
  return (ek !== 'OUT' && ek !== 'REQ') ||
    (ek === 'OUT' && ((es === 'N' && to(['N', 'C'])) || (es === 'R' && to(['R', 'N', 'C'])) || (es === 'C' && to(['C', 'A', 'R'])) ||
      (es === 'A' && to(['A', 'H'])) || (es === 'H' && ds === 'H'))) ||
    (ek === 'REQ' && ((es === 'C' && to(['C', 'A', 'R', 'M'])) || (es === 'R' && to(['R', 'C'])) || (es === 'A' && to(['A', 'K'])) ||
      (es === 'M' && to(['M', 'T'])) || ((es === 'K' || es === 'T') && ds === es)));
}

function cvLock(d: Doc, e: Doc): boolean {
  const ek = f(e, 'kind');
  const es = f(e, 'status') as string;
  const ds = f(d, 'status') as string;
  const soft = (ek !== 'OUT' && ek !== 'REQ') || (ek === 'OUT' && ['N', 'R'].includes(es) && ['N', 'R', 'C'].includes(ds)) ||
    (ek === 'REQ' && es === 'R' && ['R', 'C'].includes(ds));
  const k = affectedKeys(d, e);
  return soft || k.every((x) => ['status', 'seq', 'regNo', 'symbol', 'updatedAt', 'updatedBy', 'borrowedAt', 'returnedAt', 'stampedAt', 'approvalId'].includes(x));
}

function cvUp(c: Ctx, d: Doc, e: Doc): boolean {
  const off = c.admin || (c.live && cvOff(c.p) && profileSees(c.p, d));
  const k = affectedKeys(d, e);
  const only = (xs: string[]) => k.every((x) => xs.includes(x));
  return branch(() => f(d, 'kind') === 'COUNTER' && f(d, 'entity') === f(e, 'entity') && f(d, 'book') === f(e, 'book') &&
      f(d, 'year') === f(e, 'year') && off &&
      (branch(() => only(['seq', 'lastId', 'updatedAt', 'updatedBy']) && f(d, 'seq') === plus1(f(e, 'seq')) &&
        f(d, 'prefix') === f(e, 'prefix') && sz(g(d, 'lastId', '')) > 0) ||
       branch(() => only(['prefix', 'updatedAt', 'updatedBy']) && f(d, 'seq') === f(e, 'seq')))) ||
    branch(() => {
      if (f(d, 'kind') === 'COUNTER') return false;
      const eq = (k: string) => deepEqual(f(d, k), f(e, k));
      const hold = eq('entity') && eq('kind') && eq('createdByUid') && eq('createdAt') && eq('year');
      const sameNo = deepEqual(g(d, 'seq', 0), g(e, 'seq', 0)) && deepEqual(g(d, 'regNo', ''), g(e, 'regNo', '')) &&
        deepEqual(g(d, 'symbol', ''), g(e, 'symbol', ''));
      const issuing = d.kind === 'OUT' && f(e, 'status') === 'A' && f(d, 'status') === 'H';
      return hold && cvFwd(d, e) && (sameNo || issuing) && cvGate(c, d, e) && (!issuing || cvNum(c, 'update', d, e)) && cvLock(d, e) &&
        (off || (c.live && profileSees(c.p, e) && inList(c.uid, f(e, 'uids')) &&
          only(['status', 'approvalId', 'updatedAt', 'updatedBy', 'borrowedAt', 'returnedAt', 'stampedAt']) &&
          !['H', 'L', 'S'].includes(f(d, 'status') as string) && (d.kind !== 'REQ' || f(d, 'keeperUid') === f(e, 'keeperUid')) &&
          ((d.status !== 'K' && d.status !== 'T' && d.kind !== 'SEAL') || g(e, 'keeperUid', '') === c.uid)));
    });
}

function hasValidId(id: string, n: Doc): boolean {
  return str(n.id) && n.id === id && n.id.length >= 1 && n.id.length <= 128 && Object.keys(n).length <= 80;
}

export function createOk(c: Ctx, id: string, d: Doc): boolean {
  return branch(() => cvNew(c, id, d) && cvOk(d) && cvNum(c, 'create', d, null) && cvKeep(c, d) && hasValidId(id, d));
}

export function updateOk(c: Ctx, id: string, d: Doc, e: Doc): boolean {
  return branch(() => cvUp(c, d, e) && cvSt(d) && hasValidId(id, d) && d.id === e.id);
}

export interface RegisterWrite {
  id: string;
  data: Doc;
  merge: boolean;
  ifMatch?: string;
}

function idShapeOk(id: unknown): id is string {
  return str(id) && id.length >= 1 && id.length <= 128 && !id.includes('/') && id !== '.' && id !== '..';
}

export async function planRegisterWrites(
  caller: Caller,
  writes: RegisterWrite[],
  read: Reader
): Promise<{ ok: true; plan: RegisterWrite[] } | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'aborted'; message: string }> {
  if (!Array.isArray(writes) || writes.length === 0 || writes.length > MAX_REGISTER_WRITES) {
    return { ok: false, code: 'invalid-argument', message: `Cần từ 1 đến ${MAX_REGISTER_WRITES} bản ghi mỗi lần lưu.` };
  }
  const seen = new Set<string>();
  for (const w of writes) {
    if (!w || !idShapeOk(w.id) || !isMap(w.data) || seen.has(w.id)) {
      return { ok: false, code: 'invalid-argument', message: 'Dữ liệu công văn gửi lên không hợp lệ.' };
    }
    seen.add(w.id);
  }
  const ident = await resolveIdentity(caller, read);
  const p = ident.admin ? {} : ident.profile;
  const cache = new Map<string, Doc | null>();
  const load = async (path: string) => {
    if (!cache.has(path)) cache.set(path, await read(path));
    return cache.get(path) ?? null;
  };
  const befores = await Promise.all(writes.map((w) => load(`${REGISTER_COLLECTION}/${w.id}`)));
  const afters = new Map<string, Doc>();
  writes.forEach((w, i) => afters.set(w.id, w.merge ? mergeDoc(befores[i], w.data) : w.data));
  const need = new Set<string>();
  writes.forEach((w, i) => {
    for (const d of [afters.get(w.id), befores[i]]) {
      if (!d) continue;
      if (idShapeOk(d.sealId)) need.add(`${REGISTER_COLLECTION}/${d.sealId}`);
      if (idShapeOk(d.approvalId)) need.add(`erp_approvals/${d.approvalId}`);
      if (str(d.entity) && str(d.year)) {
        for (const book of ['IN', 'OUT']) {
          const cid = `${d.entity}-${d.year}-${book}`;
          if (idShapeOk(cid)) need.add(`${REGISTER_COLLECTION}/${cid}`);
        }
      }
    }
  });
  await Promise.all([...need].map(load));
  const ctx: Ctx = {
    uid: caller.uid,
    admin: ident.admin,
    p,
    live: isActiveStaff(p),
    look: {
      before: (collection, id) => (idShapeOk(id) ? cache.get(`${collection}/${id}`) ?? null : null),
      after: (collection, id) => {
        if (collection === REGISTER_COLLECTION && afters.has(id)) return afters.get(id) ?? null;
        return idShapeOk(id) ? cache.get(`${collection}/${id}`) ?? null : null;
      },
    },
  };
  for (let i = 0; i < writes.length; i += 1) {
    const w = writes[i];
    const before = befores[i];
    if (w.ifMatch !== undefined) {
      const current = before && str(before.updatedAt) ? before.updatedAt : '';
      if ((before === null) !== (w.ifMatch === '') || (before && current !== w.ifMatch)) {
        return { ok: false, code: 'aborted', message: 'Sổ vừa được người khác cập nhật. Đang thử lại…' };
      }
    }
    const after = afters.get(w.id) as Doc;
    const allowed = before ? updateOk(ctx, w.id, after, before) : createOk(ctx, w.id, after);
    if (!allowed) return { ok: false, code: 'permission-denied', message: 'Không có quyền thực hiện thao tác này.' };
  }
  return { ok: true, plan: writes };
}
