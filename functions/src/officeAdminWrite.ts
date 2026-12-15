/**
 * Kiểm tra quyền ghi erp_office_admin (Mục 27: họp, phòng họp, xe, công tác). Chuyển nguyên văn từ
 * firestore.rules (oa / shape / make / change) sang máy chủ, vì tổng rules sau biên dịch vượt 256.000 byte.
 * Không phụ thuộc firebase-admin: callable (officeAdminCallables.ts) và test dùng chung.
 *
 * Quy ước như rules: đọc trường thiếu bằng f() thì cả nhánh điều kiện sai (rules báo lỗi = từ chối).
 * getAfter của rules = trạng thái sau cả lô (after); get = trạng thái trước lô.
 */
import { affectedKeys, isActiveStaff, mergeDoc, resolveIdentity, type Caller, type Reader } from './attendanceWrite';

export const OFFICE_COLLECTION = 'erp_office_admin';
export const MAX_OFFICE_WRITES = 20;

type Doc = Record<string, unknown>;

class Missing extends Error {}
const MISSING = new Missing('missing');

/** Đọc trường bắt buộc (như data.x trong rules): thiếu thì ném, nhánh điều kiện thành sai. */
function f(d: Doc | null | undefined, k: string): unknown {
  if (!d || !(k in d)) throw MISSING;
  return d[k];
}
const g = (d: Doc, k: string, fallback: unknown): unknown => (k in d ? d[k] : fallback);
const str = (v: unknown): v is string => typeof v === 'string';
const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): unknown[] => {
  if (!Array.isArray(v)) throw MISSING;
  return v;
};
/** Một nhánh trong chuỗi || của rules: lỗi thì nhánh đó sai. */
function branch(fn: () => boolean): boolean {
  try {
    return fn();
  } catch (error) {
    if (error instanceof Missing) return false;
    throw error;
  }
}

export interface OaActor {
  a: boolean; s: boolean; m: boolean; bgd: boolean; hcHead: boolean; acc: boolean;
  e: string; d: string; r: string; uid: string;
}

/** oa() của rules: let admin = subsystemCanonicalAdmin(); let p = admin ? {} : subsystemActor(); ... */
export async function resolveOaActor(caller: Caller, read: Reader): Promise<OaActor> {
  const id = await resolveIdentity(caller, read);
  const p = id.admin ? {} : id.profile;
  const staff = id.admin || isActiveStaff(p);
  const dept = typeof p.departmentCode === 'string' ? p.departmentCode : '';
  const role = typeof p.role === 'string' ? p.role : '';
  const e = 'entity' in p ? p.entity : '';
  return {
    a: id.admin,
    s: staff,
    m: id.admin || (staff && ['PHONG_HANH_CHINH_NHAN_SU', 'BAN_TONG_GIAM_DOC'].includes(dept)),
    bgd: id.admin || (staff && dept === 'BAN_TONG_GIAM_DOC'),
    hcHead: staff && role === 'DEPT_HEAD' && dept === 'PHONG_HANH_CHINH_NHAN_SU',
    acc: staff && dept === 'PHONG_TAI_CHINH_KE_TOAN',
    e: typeof e === 'string' ? e : '',
    d: dept,
    r: role,
    uid: caller.uid,
  };
}

const ent = (x: OaActor, data: Doc) => x.a || x.e === 'ALL' || f(data, 'entity') === x.e;
const KINDS = ['MEETING', 'ROOM', 'VEHICLE', 'HOLD', 'VEHICLE_REQ', 'TRIP', 'TRIP_CLAIM', 'GUEST', 'NOTICE', 'VSLOT', 'THRESHOLD'];
const SLOT_KEY = /^[0-9]{8}T[0-9]{4}$/;

function shape(d: Doc): boolean {
  const kind = f(d, 'kind');
  const owner = f(d, 'ownerUid');
  const title = f(d, 'title');
  const status = f(d, 'status');
  const parts = f(d, 'participantUids');
  const conf = f(d, 'confidential');
  const lines = g(d, 'lines', []);
  const slots = g(d, 'slotIds', []);
  const total = g(d, 'totalVnd', undefined);
  return KINDS.includes(kind as string) && ['MIG', 'MVN', 'MSG'].includes(f(d, 'entity') as string) &&
    str(owner) && owner.length > 0 && owner.length <= 128 &&
    str(title) && title.length > 0 && title.length <= 300 &&
    str(status) && status.length > 0 && status.length <= 32 &&
    Array.isArray(parts) && parts.length <= 40 &&
    typeof conf === 'boolean' && (conf === false || kind === 'MEETING' || kind === 'NOTICE') &&
    Array.isArray(lines) && lines.length <= 8 &&
    Array.isArray(slots) && slots.length <= 6 &&
    (!('totalVnd' in d) || (typeof total === 'number' && total >= 0 && total <= 1000000000000));
}

function hasValidId(id: string, n: Doc): boolean {
  return str(n.id) && n.id === id && n.id.length >= 1 && n.id.length <= 128 && Object.keys(n).length <= 80;
}

function amt(ls: unknown[], i: number): number {
  if (ls.length <= i) return 0;
  const row = ls[i];
  if (!isMap(row)) throw MISSING;
  const v = f(row, 'amountVnd');
  return int(v) && v >= 0 && v <= 1000000000 ? v : -1000000001;
}

function claimMath(d: Doc): boolean {
  const ls = f(d, 'lines');
  if (!Array.isArray(ls) || ls.length < 1 || ls.length > 8) return false;
  let sum = 0;
  for (let i = 0; i < 8; i += 1) sum += amt(ls, i);
  return f(d, 'totalVnd') === sum;
}

export interface OaLookups {
  /** get(): trạng thái trước lô. */
  before: (collection: string, id: string) => Doc | null;
  /** getAfter(): trạng thái sau cả lô. */
  after: (collection: string, id: string) => Doc | null;
}

function limitOf(look: OaLookups, entity: unknown): number {
  const t = look.before(OFFICE_COLLECTION, `oa-limit-${String(entity)}`);
  return t && int(t.limitVnd) ? t.limitVnd : 5000000;
}

function tripOk(look: OaLookups, d: Doc): boolean {
  const t = look.before(OFFICE_COLLECTION, String(f(d, 'tripId')));
  if (!t) throw MISSING;
  return f(t, 'kind') === 'TRIP' && f(t, 'status') === 'APPROVED' && f(t, 'entity') === f(d, 'entity') &&
    (f(t, 'ownerUid') === f(d, 'ownerUid') || list(f(t, 'participantUids')).includes(f(d, 'ownerUid')));
}

function slipOk(look: OaLookups, e: Doc, want: string): boolean {
  const a = look.before('erp_approvals', String(f(e, 'approvalId')));
  if (!a) throw MISSING;
  return f(a, 'status') === want && f(a, 'sourceId') === f(e, 'id') && f(a, 'sourceType') === OFFICE_COLLECTION &&
    f(a, 'kind') === f(e, 'kind') && f(a, 'entity') === f(e, 'entity') && f(a, 'requesterUid') === f(e, 'ownerUid');
}

function tiedSlot(look: OaLookups, id: string, d: Doc): boolean {
  const bookingId = String(f(d, 'bookingId'));
  const b = look.after(OFFICE_COLLECTION, bookingId);
  if (!b) throw MISSING;
  return f(b, 'kind') === 'VEHICLE_REQ' && f(b, 'id') === bookingId && f(b, 'vehicleId') === f(d, 'vehicleId') &&
    f(b, 'ownerUid') === f(d, 'ownerUid') && f(b, 'entity') === f(d, 'entity') && list(f(b, 'slotIds')).includes(id);
}

function slotBack(look: OaLookups, d: Doc, i: number): boolean {
  const s = look.after(OFFICE_COLLECTION, String(list(f(d, 'slotIds'))[i]));
  if (!s) throw MISSING;
  return f(s, 'kind') === 'VSLOT' && f(s, 'bookingId') === f(d, 'id') && f(s, 'vehicleId') === f(d, 'vehicleId');
}

/** slotIds 1..6, ô đầu đúng vs-<xe>-<giờ>, và mọi ô trỏ ngược về phiếu (sau cả lô). */
function slotsOk(look: OaLookups, d: Doc): boolean {
  const ids = list(f(d, 'slotIds'));
  if (ids.length < 1 || ids.length > 6) return false;
  if (ids[0] !== `vs-${String(f(d, 'vehicleId'))}-${String(f(d, 'slotKey'))}`) return false;
  for (let i = 0; i < ids.length; i += 1) if (!slotBack(look, d, i)) return false;
  return true;
}

export function makeOk(x: OaActor, id: string, d: Doc, look: OaLookups): boolean {
  return branch(() => {
    const kind = f(d, 'kind');
    const status = f(d, 'status');
    if (!(x.s && hasValidId(id, d) && shape(d) && f(d, 'ownerUid') === x.uid && ent(x, d))) return false;
    if (!(x.a || f(d, 'departmentCode') === x.d)) return false;
    if ((kind === 'ROOM' || kind === 'VEHICLE') && !x.m) return false;
    if (kind === 'THRESHOLD' && !((x.hcHead || x.a) && id === `oa-limit-${String(f(d, 'entity'))}` && int(f(d, 'limitVnd')) && (d.limitVnd as number) >= 0)) return false;
    if (kind === 'VSLOT' && !(id === `vs-${String(f(d, 'vehicleId'))}-${String(f(d, 'slotKey'))}` && str(d.slotKey) && SLOT_KEY.test(d.slotKey) &&
      status === 'HELD' && f(d, 'title') === 'Giữ xe' && f(d, 'note') === '' && tiedSlot(look, id, d))) return false;
    if (kind === 'HOLD') {
      const src = f(d, 'sourceId');
      if (!((f(d, 'title') === 'Đặt phòng' || d.title === 'Đặt xe') && f(d, 'note') === '' && (str(src) || Array.isArray(src)) && (src as string).length > 0)) return false;
    }
    if (kind === 'TRIP_CLAIM' && !(id === `claim-${String(f(d, 'tripId'))}` && claimMath(d) && tripOk(look, d) &&
      f(d, 'limitVnd') === limitOf(look, f(d, 'entity')) && ['DRAFT', 'PENDING'].includes(status as string))) return false;
    if (kind === 'VEHICLE_REQ' && !(['DRAFT', 'PENDING'].includes(status as string) && str(f(d, 'slotKey')) && SLOT_KEY.test(d.slotKey as string) && slotsOk(look, d))) return false;
    if (kind === 'TRIP' && !['DRAFT', 'PENDING'].includes(status as string)) return false;
    if (kind === 'NOTICE' && status !== 'NEW') return false;
    return !['APPROVED', 'DEPT_OK', 'CHUYEN_KE_TOAN'].includes(status as string);
  });
}

export function changeOk(x: OaActor, id: string, n: Doc, e: Doc, look: OaLookups): boolean {
  const meta = branch(() => hasValidId(id, n) && shape(n) && n.id === e.id && f(n, 'kind') === f(e, 'kind') &&
    f(n, 'ownerUid') === f(e, 'ownerUid') && f(n, 'entity') === f(e, 'entity') &&
    f(n, 'departmentCode') === f(e, 'departmentCode') && f(n, 'createdAt') === f(e, 'createdAt'));
  if (!meta) return false;
  const changed = affectedKeys(n, e);
  const keys = (ok: string[]) => changed.every((k) => ok.includes(k));
  const own = x.uid === e.ownerUid;
  const ek = e.kind;
  const notParty = () => x.uid !== f(e, 'ownerUid') && !list(f(e, 'participantUids')).includes(x.uid);

  const draft = () => own && ['VEHICLE_REQ', 'TRIP', 'TRIP_CLAIM', 'GUEST'].includes(ek as string) &&
    ['DRAFT', 'REJECTED'].includes(f(e, 'status') as string) && ['DRAFT', 'REJECTED', 'PENDING'].includes(f(n, 'status') as string) &&
    (ek !== 'TRIP_CLAIM' || (claimMath(n) && f(n, 'tripId') === f(e, 'tripId') && f(n, 'limitVnd') === f(e, 'limitVnd'))) &&
    (ek !== 'VEHICLE_REQ' || n.status !== 'PENDING' || slotsOk(look, n));
  const withdraw = () => own && f(e, 'status') === 'PENDING' && f(n, 'status') === 'DRAFT' && f(n, 'approvalId') === '' &&
    keys(['status', 'approvalId', 'updatedAt']);
  const claimForward = () => {
    const to = f(n, 'status');
    const from = f(e, 'status');
    const total = f(e, 'totalVnd') as number;
    const over = int(e.limitVnd) ? total > e.limitVnd : total > limitOf(look, f(e, 'entity'));
    const head = x.r === 'DEPT_HEAD' && x.d === f(e, 'departmentCode');
    const board = x.a || x.bgd;
    return notParty() && (
      branch(() => to === 'DEPT_OK' && from === 'PENDING' && over && head) ||
      branch(() => to === 'APPROVED' && from === 'PENDING' && !over && head && slipOk(look, e, 'Đã phê duyệt')) ||
      branch(() => to === 'APPROVED' && from === 'DEPT_OK' && over && board && slipOk(look, e, 'Đã phê duyệt')) ||
      branch(() => to === 'REJECTED' && (from === 'PENDING' || from === 'DEPT_OK') && (head || board) && slipOk(look, e, 'Từ chối')) ||
      branch(() => to === 'CHUYEN_KE_TOAN' && from === 'APPROVED' && (x.m || board))
    );
  };
  const reqForward = () => {
    const to = f(n, 'status');
    return notParty() && (x.m || x.a) && f(e, 'status') === 'PENDING' &&
      (branch(() => to === 'APPROVED' && slipOk(look, e, 'Đã phê duyệt')) || branch(() => to === 'REJECTED' && slipOk(look, e, 'Từ chối')));
  };
  const decide = () => keys(['status', 'updatedAt', 'driverUid', 'driverName']) &&
    (branch(() => ek === 'TRIP_CLAIM' && claimForward()) || branch(() => ['VEHICLE_REQ', 'TRIP'].includes(ek as string) && reqForward()));
  const meeting = () => own && ek === 'MEETING' &&
    (f(n, 'status') === f(e, 'status') || ['SCHEDULED', 'CANCELLED', 'MINUTED'].includes(n.status as string));
  const chair = () => ek === 'MEETING' && f(e, 'chairUid') === x.uid && x.s && keys(['minutes', 'conclusions', 'status', 'updatedAt']) &&
    (f(n, 'status') === f(e, 'status') || n.status === 'MINUTED');
  const holdOk = () => ek === 'HOLD' && f(n, 'note') === '' && f(n, 'title') === f(e, 'title') && f(n, 'sourceId') === f(e, 'sourceId') && (
    branch(() => f(n, 'status') === 'CANCELLED' && keys(['status', 'updatedAt']) && (own || ((x.m || x.a) && ent(x, e)))) ||
    branch(() => own && (f(n, 'status') === f(e, 'status') || (e.status === 'CANCELLED' && n.status === 'BOOKED')) &&
      keys(['startsAt', 'endsAt', 'roomId', 'vehicleId', 'status', 'updatedAt'])));
  const driver = () => ek === 'VEHICLE_REQ' && f(n, 'status') === f(e, 'status') && ['PENDING', 'APPROVED'].includes(e.status as string) &&
    (x.m || x.a) && ent(x, e) && keys(['driverUid', 'driverName', 'updatedAt']);
  const cancelMeeting = () => ek === 'MEETING' && f(n, 'status') === 'CANCELLED' && keys(['status', 'updatedAt']) && ent(x, e) &&
    (own || ((x.m || x.a) && (!f(e, 'confidential') || x.a || x.bgd || x.hcHead)));
  const attach = () => own && f(e, 'status') === 'PENDING' && f(n, 'status') === 'PENDING' && str(f(n, 'approvalId')) &&
    (n.approvalId as string).length > 0 && keys(['approvalId', 'updatedAt']);
  const catalog = () => (x.m || x.a) && ent(x, e) && ['ROOM', 'VEHICLE'].includes(ek as string);
  const threshold = () => (x.hcHead || x.a) && ek === 'THRESHOLD' && f(e, 'id') === `oa-limit-${String(f(e, 'entity'))}`;

  return [draft, withdraw, decide, meeting, chair, holdOk, driver, cancelMeeting, attach, catalog, threshold].some(branch);
}

export interface OfficeWrite {
  id: string;
  data: Doc;
  merge: boolean;
  ifMatch?: string;
}

function idShapeOk(id: unknown): id is string {
  return str(id) && id.length >= 1 && id.length <= 128 && !id.includes('/') && id !== '.' && id !== '..';
}

/**
 * Xét cả lô. get() đọc trạng thái trước lô, getAfter() đọc trạng thái sau cả lô (như rules trong một batch).
 * Một lệnh hỏng thì cả lô bị từ chối.
 */
export async function planOfficeWrites(
  caller: Caller,
  writes: OfficeWrite[],
  read: Reader
): Promise<{ ok: true; plan: OfficeWrite[] } | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'aborted'; message: string }> {
  if (!Array.isArray(writes) || writes.length === 0 || writes.length > MAX_OFFICE_WRITES) {
    return { ok: false, code: 'invalid-argument', message: `Cần từ 1 đến ${MAX_OFFICE_WRITES} bản ghi mỗi lần lưu.` };
  }
  const seen = new Set<string>();
  for (const w of writes) {
    if (!w || !idShapeOk(w.id) || !isMap(w.data) || seen.has(w.id)) {
      return { ok: false, code: 'invalid-argument', message: 'Dữ liệu hành chính gửi lên không hợp lệ.' };
    }
    seen.add(w.id);
  }
  const actor = await resolveOaActor(caller, read);
  const cache = new Map<string, Doc | null>();
  const load = async (path: string) => {
    if (!cache.has(path)) cache.set(path, await read(path));
    return cache.get(path) ?? null;
  };
  const befores = await Promise.all(writes.map((w) => load(`${OFFICE_COLLECTION}/${w.id}`)));
  const afters = new Map<string, Doc>();
  writes.forEach((w, i) => afters.set(w.id, w.merge ? mergeDoc(befores[i], w.data) : w.data));

  // Tải trước mọi tài liệu mà điều kiện có thể đọc: chuyến, ngưỡng, phiếu Mục 19, phiếu xe và ô giờ.
  const need = new Set<string>();
  const addOffice = (id: unknown) => { if (idShapeOk(id)) need.add(`${OFFICE_COLLECTION}/${id}`); };
  writes.forEach((w, i) => {
    for (const d of [afters.get(w.id), befores[i]]) {
      if (!d) continue;
      addOffice(d.tripId);
      addOffice(d.bookingId);
      if (str(d.entity)) addOffice(`oa-limit-${d.entity}`);
      if (Array.isArray(d.slotIds)) d.slotIds.slice(0, 6).forEach(addOffice);
      if (idShapeOk(d.approvalId)) need.add(`erp_approvals/${d.approvalId}`);
    }
  });
  await Promise.all([...need].map(load));
  const look: OaLookups = {
    before: (collection, id) => (idShapeOk(id) ? cache.get(`${collection}/${id}`) ?? null : null),
    after: (collection, id) => {
      if (collection === OFFICE_COLLECTION && afters.has(id)) return afters.get(id) ?? null;
      return idShapeOk(id) ? cache.get(`${collection}/${id}`) ?? null : null;
    },
  };

  for (let i = 0; i < writes.length; i += 1) {
    const w = writes[i];
    const before = befores[i];
    if (w.ifMatch !== undefined) {
      const current = before && str(before.updatedAt) ? before.updatedAt : '';
      if ((before === null) !== (w.ifMatch === '') || (before && current !== w.ifMatch)) {
        return { ok: false, code: 'aborted', message: 'Dữ liệu vừa được người khác cập nhật. Tải lại rồi thử lại.' };
      }
    }
    const after = afters.get(w.id) as Doc;
    const allowed = before ? changeOk(actor, w.id, after, before, look) : makeOk(actor, w.id, after, look);
    if (!allowed) return { ok: false, code: 'permission-denied', message: 'Không có quyền thực hiện thao tác này.' };
  }
  return { ok: true, plan: writes };
}
