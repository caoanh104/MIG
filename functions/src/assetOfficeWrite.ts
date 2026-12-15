/**
 * Kiểm tra quyền ghi erp_asset_office (Mục 17: mua sắm, sử dụng, bảo trì, sửa chữa, kiểm kê, thanh lý, bộ đếm mã).
 * Chuyển nguyên văn từ firestore.rules (aoShape / aoCreate / aoUpdate / aoStamp ...) sang máy chủ,
 * vì tổng rules sau biên dịch vượt 256.000 byte. Không phụ thuộc firebase-admin: callable và test dùng chung.
 *
 * Quy ước như rules: đọc trường thiếu (hoặc sai kiểu) bằng f() là lỗi; lỗi trong một vế || thì vế đó sai (branch);
 * lỗi trong chuỗi && làm cả điều kiện bị từ chối. Khối này chỉ dùng get() (trạng thái trước lô) trên erp_approvals,
 * không dùng getAfter. Khối này dùng subsystemActor() trực tiếp, không qua subsystemCanonicalAdmin().
 */
import { affectedKeys, isActiveStaff, mergeDoc, resolveIdentity, type Caller, type Reader } from './attendanceWrite';

export const ASSET_OFFICE_COLLECTION = 'erp_asset_office';
export const MAX_ASSET_OFFICE_WRITES = 10;

type Doc = Record<string, unknown>;

class Missing extends Error {}
const MISSING = new Missing('missing');
/** data.x của rules: thiếu trường là lỗi. */
function f(d: Doc | null | undefined, k: string): unknown {
  if (!d || !(k in d)) throw MISSING;
  return d[k];
}
const g = (d: Doc, k: string, fallback: unknown): unknown => (k in d ? d[k] : fallback);
const str = (v: unknown): v is string => typeof v === 'string';
const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const num = (v: unknown): v is number => typeof v === 'number';
const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);
/** size() của rules: chỉ chuỗi, list, map; kiểu khác là lỗi. */
function sz(v: unknown): number {
  if (str(v) || Array.isArray(v)) return v.length;
  if (isMap(v)) return Object.keys(v).length;
  throw MISSING;
}
/** Phép so sánh <, >, <=, >= của rules: khác kiểu số là lỗi. */
function n(v: unknown): number {
  if (!num(v)) throw MISSING;
  return v;
}
/** Một vế trong chuỗi || của rules: lỗi thì vế đó sai. */
function branch(fn: () => boolean): boolean {
  try {
    return fn();
  } catch (error) {
    if (error instanceof Missing) return false;
    throw error;
  }
}
function idShapeOk(id: unknown): id is string {
  return str(id) && id.length >= 1 && id.length <= 128 && !id.includes('/') && id !== '.' && id !== '..';
}

const KINDS = ['PURCHASE', 'USAGE', 'PLAN', 'REPAIR', 'STOCKTAKE', 'DISPOSAL', 'COUNTER'];
const ENTITIES = ['MIG', 'MVN', 'MSG'];
const GATED = ['PURCHASE', 'DISPOSAL'];

interface Ctx {
  /** request.auth.uid; '' khi chưa đăng nhập (rules: request.auth == null nên request.auth.uid là lỗi). */
  uid: string;
  /** subsystemActor() */
  p: Doc;
  /** get(/erp_approvals/$(id)) – trạng thái trước lô. */
  approval: (id: string) => Doc | null;
}

function authUid(c: Ctx): string {
  if (!c.uid) throw MISSING;
  return c.uid;
}

/** officeDesk(p, entity) */
function officeDesk(p: Doc, entity: unknown): boolean {
  return isActiveStaff(p) &&
    (g(p, 'role', '') === 'SUPREME_ADMIN' || ['PHONG_HANH_CHINH_NHAN_SU', 'BAN_TONG_GIAM_DOC'].includes(g(p, 'departmentCode', '') as string)) &&
    (g(p, 'entity', 'MIG') === 'ALL' || g(p, 'entity', 'MIG') === entity);
}

/** isValidBoundedString(field, maxLen) */
function boundedString(d: Doc, k: string, max: number): boolean {
  return !(k in d) || (str(d[k]) && (d[k] as string).length <= max);
}

/** isValidNonNegNumber(field) */
function nonNegNumber(d: Doc, k: string): boolean {
  return !(k in d) || (num(d[k]) && (d[k] as number) >= 0 && (d[k] as number) <= 1000000000000);
}

/** hasValidId(docId) */
function hasValidId(id: string, d: Doc): boolean {
  return 'id' in d && str(d.id) && d.id === id && d.id.length >= 1 && d.id.length <= 128 && Object.keys(d).length <= 80;
}

/** aoShape() */
function aoShape(d: Doc): boolean {
  const ownerUid = f(d, 'ownerUid');
  const title = f(d, 'title');
  const status = f(d, 'status');
  return Object.keys(d).length <= 32 &&
    KINDS.includes(f(d, 'kind') as string) &&
    ENTITIES.includes(f(d, 'entity') as string) &&
    str(ownerUid) && ownerUid.length >= 1 && ownerUid.length <= 128 &&
    str(title) && title.length >= 1 && title.length <= 300 &&
    str(status) && status.length >= 1 && status.length <= 32 &&
    str(f(d, 'departmentCode')) && (d.departmentCode as string).length <= 64 &&
    boundedString(d, 'note', 2000) && boundedString(d, 'reason', 2000) &&
    boundedString(d, 'result', 2000) && boundedString(d, 'got', 2000) &&
    boundedString(d, 'approvalId', 128) && boundedString(d, 'assetId', 128) &&
    nonNegNumber(d, 'estimate') && nonNegNumber(d, 'cost') &&
    (!('photo' in d) || (str(d.photo) && d.photo.length <= 160000)) &&
    (!('lines' in d) || (Array.isArray(d.lines) && d.lines.length <= 400)) &&
    (!('items' in d) || (Array.isArray(d.items) && d.items.length <= 40)) &&
    (!('rev' in d) || (int(d.rev) && d.rev >= 0 && d.rev <= 100000));
}

/** aoRow(row, status) */
function aoRow(row: Doc, status: string, d: Doc): boolean {
  return f(row, 'status') === status && f(row, 'sourceId') === f(d, 'id') &&
    f(row, 'sourceType') === ASSET_OFFICE_COLLECTION && f(row, 'entity') === f(d, 'entity') &&
    g(row, 'officeKind', '') === f(d, 'kind') &&
    g(row, 'requesterUid', '') === f(d, 'ownerUid');
}

/** get(/erp_approvals/$(id)).data: tài liệu không có hoặc id không thành đường dẫn hợp lệ là lỗi. */
function approvalRow(c: Ctx, id: unknown): Doc {
  if (!idShapeOk(id)) throw MISSING;
  const row = c.approval(id);
  if (!row) throw MISSING;
  return row;
}

/** aoLinked(status) */
function aoLinked(c: Ctx, d: Doc, status: string): boolean {
  const id = g(d, 'approvalId', '');
  return sz(id) >= 1 && aoRow(approvalRow(c, id), status, d);
}

/** aoStaffNew(p) */
function aoStaffNew(c: Ctx, d: Doc): boolean {
  const p = c.p;
  const kind = f(d, 'kind');
  const status = f(d, 'status');
  return isActiveStaff(p) && f(d, 'ownerUid') === authUid(c) &&
    (g(p, 'entity', 'MIG') === 'ALL' || f(d, 'entity') === g(p, 'entity', 'MIG')) &&
    ((kind === 'USAGE' && status === 'LOGGED') || (kind === 'REPAIR' && status === 'OPEN') ||
      (GATED.includes(kind as string) && ['DRAFT', 'SUBMITTED'].includes(status as string)));
}

/** aoOwnUpdate(p) */
function aoOwnUpdate(c: Ctx, d: Doc, e: Doc): boolean {
  const nst = () => f(d, 'status');
  return isActiveStaff(c.p) && f(e, 'ownerUid') === authUid(c) && (
    branch(() => GATED.includes(f(e, 'kind') as string) && f(e, 'status') === 'DRAFT' && ['DRAFT', 'SUBMITTED'].includes(nst() as string)) ||
    branch(() => GATED.includes(f(e, 'kind') as string) && f(e, 'status') === 'SUBMITTED' && nst() === 'DRAFT') ||
    branch(() => f(e, 'kind') === 'REPAIR' && f(e, 'status') === 'OPEN' && nst() === 'OPEN'));
}

/** aoCreate() */
function aoCreate(c: Ctx, d: Doc): boolean {
  // let gate / let counter: chỉ tính khi tới lượt (sau aoShape).
  const gate = () =>
    branch(() => !GATED.includes(f(d, 'kind') as string)) ||
    branch(() => f(d, 'status') === 'DRAFT') ||
    branch(() => f(d, 'status') === 'SUBMITTED' && aoLinked(c, d, 'Chờ phê duyệt'));
  const counter = () =>
    branch(() => f(d, 'kind') !== 'COUNTER') ||
    branch(() => int(f(d, 'rev')) && (d.rev as number) >= 0 && (d.rev as number) <= 10000);
  return aoShape(d) && gate() && counter() &&
    (branch(() => officeDesk(c.p, f(d, 'entity'))) || branch(() => aoStaffNew(c, d)));
}

const only = (keys: string[], allowed: string[]) => keys.every((k) => allowed.includes(k));

/** aoFrozen() */
function aoFrozen(d: Doc, e: Doc, keys: string[]): boolean {
  return branch(() => f(e, 'status') === 'DRAFT') ||
    branch(() => !GATED.includes(f(e, 'kind') as string)) ||
    branch(() => f(e, 'status') === 'SUBMITTED' && f(d, 'status') === 'DRAFT' &&
      g(d, 'approvalId', '') === '' && g(d, 'approvalState', '') === '' &&
      only(keys, ['status', 'approvalId', 'approvalState', 'updatedAt'])) ||
    branch(() => f(d, 'status') !== 'DRAFT' && only(keys, ['status', 'result', 'updatedAt', 'supplier', 'got']));
}

/** aoStampRow(id) */
function aoStampRow(c: Ctx, d: Doc, id: unknown): boolean {
  const want = f(d, 'approvalState') === 'APPROVED' ? 'Đã phê duyệt' : 'Từ chối';
  const row = approvalRow(c, id);
  return aoRow(row, want, d) && g(row, 'decidedByUid', '') === authUid(c);
}

/** aoStamp() */
function aoStamp(c: Ctx, d: Doc, e: Doc, keys: string[]): boolean {
  const id = g(e, 'approvalId', '');
  return only(keys, ['approvalState', 'updatedAt']) &&
    ['APPROVED', 'REJECTED'].includes(f(d, 'approvalState') as string) &&
    sz(id) >= 1 && authUid(c) !== f(e, 'ownerUid') && aoStampRow(c, d, id);
}

/** aoStateOk() */
function aoStateOk(d: Doc, e: Doc, keys: string[]): boolean {
  return branch(() => !keys.includes('approvalState')) ||
    branch(() => f(e, 'status') === 'SUBMITTED' && f(d, 'status') === 'DRAFT' && g(d, 'approvalState', '') === '');
}

/** aoSubmitOk() */
function aoSubmitOk(c: Ctx, d: Doc, e: Doc, keys: string[]): boolean {
  return branch(() => f(d, 'status') !== 'SUBMITTED') ||
    branch(() => f(e, 'status') === 'SUBMITTED') ||
    branch(() => aoLinked(c, d, 'Chờ phê duyệt') && only(keys, ['status', 'approvalId', 'updatedAt']));
}

/** aoGranted() */
function aoGranted(c: Ctx, d: Doc, e: Doc): boolean {
  const buy = () => f(d, 'kind') === 'PURCHASE' && f(d, 'status') === 'PURCHASED' && f(e, 'status') !== 'PURCHASED';
  const end = () => f(d, 'kind') === 'DISPOSAL' && f(d, 'status') === 'DONE' && f(e, 'status') !== 'DONE';
  return branch(() => !buy() && !end()) ||
    branch(() => f(e, 'status') === 'SUBMITTED' && g(d, 'approvalId', '') === g(e, 'approvalId', '') &&
      aoLinked(c, d, 'Đã phê duyệt'));
}

/** aoFlow() */
function aoFlow(d: Doc, e: Doc): boolean {
  const es = () => f(e, 'status');
  const ns = () => f(d, 'status');
  const first = branch(() => f(d, 'kind') !== 'PURCHASE') || branch(() => ns() !== 'RECEIVED') ||
    branch(() => es() === 'PURCHASED') || branch(() => es() === 'RECEIVED');
  return first && (
    branch(() => !['PURCHASED', 'RECEIVED', 'DONE'].includes(es() as string)) ||
    branch(() => es() === ns()) ||
    branch(() => es() === 'PURCHASED' && ns() === 'RECEIVED'));
}

/** aoCode() */
function aoCode(d: Doc, e: Doc, keys: string[]): boolean {
  return branch(() => f(e, 'kind') !== 'COUNTER') ||
    branch(() => int(f(d, 'rev')) && int(f(e, 'rev')) && n(d.rev) > n(e.rev) && n(d.rev) <= 10000 &&
      only(keys, ['rev', 'updatedAt']));
}

/** aoUpdate() */
function aoUpdate(c: Ctx, d: Doc, e: Doc, keys: string[]): boolean {
  return !only(keys, ['approvalState', 'updatedAt']) &&
    aoShape(d) && f(d, 'kind') === f(e, 'kind') &&
    f(d, 'ownerUid') === f(e, 'ownerUid') && f(d, 'entity') === f(e, 'entity') &&
    aoFrozen(d, e, keys) && aoSubmitOk(c, d, e, keys) && aoGranted(c, d, e) && aoFlow(d, e) && aoStateOk(d, e, keys) && aoCode(d, e, keys) &&
    // !(a && b): a sai thì không đọc b; a lỗi thì cả điều kiện lỗi (bị từ chối).
    !(f(e, 'kind') === 'STOCKTAKE' && f(e, 'status') === 'CLOSED') &&
    (branch(() => officeDesk(c.p, f(e, 'entity'))) || branch(() => aoOwnUpdate(c, d, e)));
}

/** idUnchanged() */
function idUnchanged(d: Doc, e: Doc): boolean {
  return f(d, 'id') === f(e, 'id');
}

/** allow create: if aoCreate() && hasValidId(docId); */
export function createOk(c: Ctx, id: string, d: Doc): boolean {
  return branch(() => aoCreate(c, d) && hasValidId(id, d));
}

/** Hai câu allow update (hoặc nhau): aoStamp hoặc aoUpdate, cùng hasValidId và idUnchanged. */
export function updateOk(c: Ctx, id: string, d: Doc, e: Doc): boolean {
  const keys = affectedKeys(d, e);
  return branch(() => aoStamp(c, d, e, keys) && hasValidId(id, d) && idUnchanged(d, e)) ||
    branch(() => aoUpdate(c, d, e, keys) && hasValidId(id, d) && idUnchanged(d, e));
}

export interface AssetOfficeWrite {
  id: string;
  data: Doc;
  /** true như updateDoc / setDoc merge; false ghi đè cả tài liệu. */
  merge: boolean;
  /** updatedAt đang thấy; '' nghĩa là tài liệu phải chưa có. Bỏ trống thì không so. */
  ifMatch?: string;
}

export type AssetOfficePlan =
  | { ok: true; plan: AssetOfficeWrite[] }
  | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'aborted'; message: string };

export async function planAssetOfficeWrites(caller: Caller, writes: AssetOfficeWrite[], read: Reader): Promise<AssetOfficePlan> {
  if (!Array.isArray(writes) || writes.length === 0 || writes.length > MAX_ASSET_OFFICE_WRITES) {
    return { ok: false, code: 'invalid-argument', message: `Cần từ 1 đến ${MAX_ASSET_OFFICE_WRITES} hồ sơ mỗi lần lưu.` };
  }
  const seen = new Set<string>();
  for (const w of writes) {
    if (!w || !idShapeOk(w.id) || !isMap(w.data) || seen.has(w.id)) {
      return { ok: false, code: 'invalid-argument', message: 'Dữ liệu hồ sơ tài sản gửi lên không hợp lệ.' };
    }
    seen.add(w.id);
  }
  const ident = await resolveIdentity(caller, read);
  const cache = new Map<string, Doc | null>();
  const load = async (path: string) => {
    if (!cache.has(path)) cache.set(path, await read(path));
    return cache.get(path) ?? null;
  };
  const befores = await Promise.all(writes.map((w) => load(`${ASSET_OFFICE_COLLECTION}/${w.id}`)));
  const afters = writes.map((w, i) => (w.merge ? mergeDoc(befores[i], w.data) : w.data));
  // Nạp trước tờ trình mà aoLinked / aoStampRow sẽ get() (trạng thái trước lô).
  const need = new Set<string>();
  writes.forEach((_, i) => {
    for (const d of [afters[i], befores[i]]) {
      if (d && idShapeOk(d.approvalId)) need.add(`erp_approvals/${d.approvalId}`);
    }
  });
  await Promise.all([...need].map(load));
  const ctx: Ctx = {
    uid: caller.uid,
    p: ident.profile,
    approval: (id) => cache.get(`erp_approvals/${id}`) ?? null,
  };
  for (let i = 0; i < writes.length; i += 1) {
    const w = writes[i];
    const before = befores[i];
    if (w.ifMatch !== undefined) {
      const current = before && str(before.updatedAt) ? before.updatedAt : '';
      if ((before === null) !== (w.ifMatch === '') || (before && current !== w.ifMatch)) {
        return { ok: false, code: 'aborted', message: 'Hồ sơ vừa được người khác cập nhật. Đang thử lại…' };
      }
    }
    const after = afters[i];
    const allowed = before ? updateOk(ctx, w.id, after, before) : createOk(ctx, w.id, after);
    if (!allowed) return { ok: false, code: 'permission-denied', message: 'Không có quyền thực hiện thao tác này.' };
  }
  return { ok: true, plan: writes };
}
