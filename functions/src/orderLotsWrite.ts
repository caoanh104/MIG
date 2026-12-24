/**
 * Kiểm tra quyền tạo/sửa erp_order_lots (nghiệm thu hàng loạt: lô hàng đạt / không đạt).
 * Chuyển nguyên văn từ firestore.rules (lotCreateOk / lotUpdateOk / lotShapeOk / lotNcrOk / lotGateOk /
 * lotBoardQualityOk / lotBoardQualityKeptOk / lotQuantityLockOk / lotLinkOnlyOk / shipmentGoneOrCancelled)
 * cùng các hàm chung orderIsTokenAdmin / orderActor / actorActive / actorEntityOk / actorBoard / actorDept /
 * logisticsActor / fulfillmentTouchOk / qtyField / noBoardQuality / boardStampOk,
 * vì tổng rules sau biên dịch sát giới hạn 256.000 byte. Không phụ thuộc firebase-admin.
 *
 * Quy ước như rules: trường thiếu hoặc sai kiểu là lỗi (từ chối); `||` xét lỗi theo từng vế (branch);
 * `let` chỉ tính khi dùng; get()/exists() = trạng thái trước lô (các tài liệu được tra không thuộc erp_order_lots).
 */
import { affectedKeys, deepEqual, mergeDoc, type Caller, type Reader } from './attendanceWrite';
import { isDeptMember } from './extraDepartments';
import { CONTRACT_COLLECTION, contractLotGate } from './orderLotsContractGate';
import { approvedProducts, contractEntities, isSelfDevContract } from './selfDevProduct';
import { BOM_GATE_PATH, lotBomGate } from './orderLotsBomGate';

export const LOT_COLLECTION = 'erp_order_lots';
export const MAX_LOT_WRITES = 10;

type Doc = Record<string, unknown>;

class Missing extends Error {}
const MISSING = new Missing('missing');
function isMap(v: unknown): v is Doc {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
/** d.k của rules: thiếu trường là lỗi. */
function f(d: unknown, k: string): unknown {
  if (!isMap(d) || !(k in d)) throw MISSING;
  return d[k];
}
/** d.get(k, mặc định) của rules. */
function g(d: unknown, k: string, fallback: unknown): unknown {
  if (!isMap(d)) throw MISSING;
  return k in d ? d[k] : fallback;
}
const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function sz(v: unknown): number {
  if (str(v) || Array.isArray(v)) return v.length;
  if (isMap(v)) return Object.keys(v).length;
  throw MISSING;
}
const eq = (a: unknown, b: unknown) => deepEqual(a, b);
const ne = (a: unknown, b: unknown) => !deepEqual(a, b);
/** So sánh < > của rules: khác kiểu số là lỗi. */
function cmp(a: unknown, b: unknown): number {
  if (num(a) && num(b)) return a - b;
  if (str(a) && str(b)) return a < b ? -1 : a > b ? 1 : 0;
  throw MISSING;
}
const gt = (a: unknown, b: unknown) => cmp(a, b) > 0;
const ge = (a: unknown, b: unknown) => cmp(a, b) >= 0;
const le = (a: unknown, b: unknown) => cmp(a, b) <= 0;
function add(a: unknown, b: unknown): number {
  if (!num(a) || !num(b)) throw MISSING;
  return a + b;
}
function keys(v: unknown): string[] {
  if (!isMap(v)) throw MISSING;
  return Object.keys(v);
}
const hasOnly = (ks: string[], allowed: string[]) => ks.every((k) => allowed.includes(k));
function branch(fn: () => boolean): boolean {
  try {
    return fn();
  } catch (error) {
    if (error instanceof Missing) return false;
    throw error;
  }
}
const any = (...fns: Array<() => boolean>) => fns.some(branch);

/** Id hợp lệ cho tài liệu Firestore (không có /, không rỗng, không quá dài). */
function idShapeOk(id: unknown): id is string {
  return str(id) && id.length >= 1 && id.length <= 128 && !id.includes('/') && id !== '.' && id !== '..';
}

interface Look {
  /** get()/exists() của rules, trạng thái trước lô. null = không tồn tại. */
  before: (collection: string, id: string) => Doc | null;
}

interface Ctx {
  uid: string;
  /** orderIsTokenAdmin() */
  admin: boolean;
  /** orderActor(): ném Missing nếu rules báo lỗi (ví dụ thiếu chỉ mục email). Chỉ gọi khi admin sai (let lười). */
  actor: () => Doc;
  look: Look;
}

/** get(...).data: tài liệu không có là lỗi. */
function getDoc(c: Ctx, collection: string, id: unknown): Doc {
  if (!idShapeOk(id)) throw MISSING;
  const d = c.look.before(collection, id);
  if (!d) throw MISSING;
  return d;
}

// ---- Hàm chung (đầu firestore.rules) ----

function actorActive(d: Doc): boolean {
  return g(d, 'accountKind', '') !== 'CUSTOMER' &&
    g(d, 'role', '') !== '' &&
    g(d, 'status', 'ACTIVE') === 'ACTIVE' && g(d, 'authPasswordResetRequired', false) !== true;
}
const actorDept = (d: Doc) => g(d, 'departmentCode', '');
const actorBoard = (d: Doc) => g(d, 'role', '') === 'SUPREME_ADMIN' || actorDept(d) === 'BAN_TONG_GIAM_DOC';
const actorBroad = (d: Doc) => actorBoard(d) || g(d, 'entity', '') === 'ALL';
const actorEntityOk = (d: Doc, n: Doc) => actorBroad(d) || eq(g(d, 'entity', ''), f(n, 'entity'));
/** deptIs của rules: phòng chính hoặc phòng kiêm nhiệm còn hạn (extraDeptUntil). */
const deptIs = (d: Doc, dept: string) => isDeptMember(d, dept, Date.now());
function logisticsActor(d: Doc): boolean {
  return actorBoard(d) || deptIs(d, 'PHONG_MUA_HANG_KHO') || deptIs(d, 'PHONG_KINH_DOANH');
}

function fulfillmentTouchOk(c: Ctx, n: Doc): boolean {
  const at = f(n, 'updatedAt');
  return str(at) && gt(sz(at), 0) && le(sz(at), 40) && eq(f(n, 'updatedByUid'), c.uid);
}

function qtyField(n: Doc, field: string): boolean {
  const v = f(n, field);
  return num(v) && ge(v, 0) && le(v, 1000000000000);
}

const noBoardQuality = (n: Doc) => g(n, 'boardQuality', null) === null;

function boardStampOk(c: Ctx, bq: unknown): boolean {
  return isMap(bq) &&
    hasOnly(keys(bq), ['by', 'byUid', 'at', 'note']) &&
    eq(g(bq, 'byUid', ''), c.uid) &&
    str(g(bq, 'by', '')) && le(sz(g(bq, 'by', '')), 120) &&
    str(g(bq, 'at', '')) && gt(sz(g(bq, 'at', '')), 0) && le(sz(g(bq, 'at', '')), 40) &&
    str(g(bq, 'note', '')) && le(sz(g(bq, 'note', '')), 2000);
}

// ---- Khối match /erp_order_lots/{docId} ----

const LOT_KEYS = [
  'id', 'planId', 'entity', 'contractId', 'lotCode',
  'quantityAccepted', 'quantityRejected', 'ncrId', 'note',
  'linkedShipmentId', 'acceptedFloor', 'boardQuality', 'updatedAt', 'updatedByUid',
];

function lotShapeOk(c: Ctx, docId: string, n: Doc): boolean {
  return hasOnly(keys(n), LOT_KEYS) &&
    eq(f(n, 'id'), docId) &&
    str(f(n, 'planId')) && ge(sz(n.planId), 4) && le(sz(n.planId), 128) &&
    ['MIG', 'MVN', 'MSG'].some((e) => eq(e, f(n, 'entity'))) &&
    str(f(n, 'contractId')) && ge(sz(n.contractId), 4) && le(sz(n.contractId), 128) &&
    str(f(n, 'lotCode')) && gt(sz(n.lotCode), 0) && le(sz(n.lotCode), 64) &&
    qtyField(n, 'quantityAccepted') &&
    qtyField(n, 'quantityRejected') &&
    gt(add(n.quantityAccepted, n.quantityRejected), 0) &&
    str(f(n, 'ncrId')) && le(sz(n.ncrId), 128) &&
    str(f(n, 'note')) && le(sz(n.note), 2000) &&
    str(f(n, 'linkedShipmentId')) && le(sz(n.linkedShipmentId), 128) &&
    qtyField(n, 'acceptedFloor') &&
    fulfillmentTouchOk(c, n);
}

function lotNcrMatches(c: Ctx, n: Doc): boolean {
  // let ncr chỉ tính khi tới vế dùng nó (sau kiểm tra độ dài).
  if (!ge(sz(f(n, 'ncrId')), 4)) return false;
  const ncr = getDoc(c, 'erp_ncr', n.ncrId);
  return eq(g(ncr, 'entity', ''), f(n, 'entity')) &&
    any(
      () => eq(g(ncr, 'planId', ''), f(n, 'planId')),
      () => eq(g(ncr, 'contractId', ''), f(n, 'contractId'))
    );
}

function lotNcrOk(c: Ctx, n: Doc): boolean {
  return any(() => eq(f(n, 'ncrId'), ''), () => lotNcrMatches(c, n));
}

function lotGateOk(c: Ctx, n: Doc): boolean {
  const gate = getDoc(c, 'erp_order_acceptance', f(n, 'planId'));
  return eq(f(gate, 'massOpen'), true) &&
    eq(f(gate, 'entity'), f(n, 'entity')) &&
    eq(f(gate, 'contractId'), f(n, 'contractId')) &&
    eq(f(gate, 'planId'), f(n, 'planId'));
}

function lotCreateOk(c: Ctx, docId: string, n: Doc): boolean {
  const qa = () => {
    if (c.admin) return true;
    const data = c.actor();
    return actorActive(data) && actorEntityOk(data, n) && (actorBoard(data) || deptIs(data, 'PHONG_QA_QC'));
  };
  return branch(() => qa() &&
    lotShapeOk(c, docId, n) &&
    eq(f(n, 'linkedShipmentId'), '') &&
    eq(f(n, 'acceptedFloor'), 0) &&
    noBoardQuality(n) &&
    lotGateOk(c, n) &&
    lotNcrOk(c, n));
}

function cancelledOnThisLot(c: Ctx, shipmentId: string, e: Doc): boolean {
  const ship = getDoc(c, 'erp_order_shipments', shipmentId);
  return eq(f(ship, 'status'), 'CANCELLED') &&
    eq(f(ship, 'entity'), f(e, 'entity')) &&
    eq(f(ship, 'planId'), f(e, 'planId')) &&
    eq(f(ship, 'lotId'), f(e, 'id'));
}

function shipmentGoneOrCancelled(c: Ctx, shipmentId: unknown, e: Doc): boolean {
  // Đường dẫn rules ghép $(shipmentId): id không hợp lệ thì rules báo lỗi.
  if (!idShapeOk(shipmentId)) throw MISSING;
  const present = c.look.before('erp_order_shipments', shipmentId) !== null;
  return any(() => !present, () => cancelledOnThisLot(c, shipmentId, e));
}

// Bước VII: Ban TGĐ duyệt chất lượng lô có số lượng đạt, chưa giữ cho lô hàng.
function lotBoardQualityOk(c: Ctx, n: Doc, e: Doc): boolean {
  return g(e, 'boardQuality', null) === null &&
    gt(f(e, 'quantityAccepted'), 0) &&
    eq(g(e, 'linkedShipmentId', ''), '') &&
    boardStampOk(c, g(n, 'boardQuality', null)) &&
    hasOnly(affectedKeys(n, e), ['boardQuality', 'updatedAt', 'updatedByUid']);
}

// QA sửa lô: giữ dấu duyệt khi số lượng không đổi, đổi số lượng thì xóa dấu (duyệt lại).
function lotBoardQualityKeptOk(n: Doc, e: Doc): boolean {
  const same = eq(f(n, 'quantityAccepted'), f(e, 'quantityAccepted')) &&
    eq(f(n, 'quantityRejected'), f(e, 'quantityRejected'));
  return same
    ? eq(g(n, 'boardQuality', null), g(e, 'boardQuality', null))
    : noBoardQuality(n);
}

const sameQty = (n: Doc, e: Doc) =>
  eq(f(n, 'quantityAccepted'), f(e, 'quantityAccepted')) && eq(f(n, 'quantityRejected'), f(e, 'quantityRejected'));

// Giữ số lượng khi lô đã trỏ tới một lô hàng. Nhả giữ khi lô hàng chưa tồn tại hoặc đã hủy.
function lotQuantityLockOk(c: Ctx, n: Doc, e: Doc): boolean {
  const linked = () => g(e, 'linkedShipmentId', '');
  const nextLink = () => f(n, 'linkedShipmentId');
  const open = () => eq(linked(), '') && eq(nextLink(), '') && eq(f(n, 'acceptedFloor'), 0);
  const locking = () => eq(linked(), '') &&
    ne(nextLink(), '') &&
    g(e, 'boardQuality', null) !== null &&
    eq(f(n, 'acceptedFloor'), f(n, 'quantityAccepted')) &&
    sameQty(n, e);
  const frozen = () => ne(linked(), '') &&
    eq(nextLink(), linked()) &&
    eq(f(n, 'acceptedFloor'), g(e, 'acceptedFloor', 0)) &&
    sameQty(n, e);
  const release = () => ne(linked(), '') &&
    eq(nextLink(), '') &&
    eq(f(n, 'acceptedFloor'), 0) &&
    sameQty(n, e) &&
    shipmentGoneOrCancelled(c, linked(), e);
  return any(open, locking, frozen, release);
}

// Kho vận và kinh doanh chỉ được giữ hoặc nhả liên kết lô hàng. Mọi trường khác giữ nguyên.
function lotLinkOnlyOk(c: Ctx, n: Doc, e: Doc): boolean {
  const linked = () => g(e, 'linkedShipmentId', '');
  const nextLink = () => f(n, 'linkedShipmentId');
  const sameLot = () => sameQty(n, e) &&
    eq(f(n, 'lotCode'), f(e, 'lotCode')) &&
    eq(f(n, 'ncrId'), g(e, 'ncrId', '')) &&
    eq(f(n, 'note'), g(e, 'note', '')) &&
    hasOnly(affectedKeys(n, e), ['linkedShipmentId', 'acceptedFloor', 'updatedAt', 'updatedByUid']);
  const reserve = () => eq(linked(), '') &&
    g(e, 'boardQuality', null) !== null &&
    ge(sz(nextLink()), 4) &&
    le(sz(nextLink()), 128) &&
    eq(f(n, 'acceptedFloor'), f(n, 'quantityAccepted')) &&
    sameLot();
  const release = () => ne(linked(), '') &&
    eq(nextLink(), '') &&
    eq(f(n, 'acceptedFloor'), 0) &&
    sameLot() &&
    shipmentGoneOrCancelled(c, linked(), e);
  return any(reserve, release);
}

function lotUpdateOk(c: Ctx, docId: string, n: Doc, e: Doc): boolean {
  // let active/qa/shipper/board: lười, actor chỉ nạp khi không phải token admin.
  const active = () => c.admin || (actorActive(c.actor()) && actorEntityOk(c.actor(), n));
  const qa = () => active() && (c.admin || actorBoard(c.actor()) || deptIs(c.actor(), 'PHONG_QA_QC'));
  const shipper = () => active() && (c.admin || logisticsActor(c.actor()));
  const board = () => active() && (c.admin || actorBoard(c.actor()));
  return branch(() => lotShapeOk(c, docId, n) &&
    eq(f(n, 'planId'), f(e, 'planId')) &&
    eq(f(n, 'entity'), f(e, 'entity')) &&
    eq(f(n, 'contractId'), f(e, 'contractId')) &&
    any(
      // Nhánh Ban TGĐ duyệt chất lượng lô.
      () => g(e, 'boardQuality', null) === null && g(n, 'boardQuality', null) !== null &&
        board() && lotBoardQualityOk(c, n, e),
      () => qa() && lotQuantityLockOk(c, n, e) && lotBoardQualityKeptOk(n, e) &&
        any(() => eq(f(n, 'ncrId'), g(e, 'ncrId', '')), () => lotNcrOk(c, n)),
      () => shipper() && lotLinkOnlyOk(c, n, e)
    ));
}

export const createOk = lotCreateOk;
export const updateOk = lotUpdateOk;

// ---- Danh tính: orderIsTokenAdmin() + orderActor() ----

export interface OrderIdentity {
  admin: boolean;
  /** Kết quả orderActor(); null nghĩa là rules báo lỗi khi tính (bị từ chối nếu cần tới). */
  actor: Doc | null;
}

/** orderIsTokenAdmin() và orderActor() như firestore.rules (không phải subsystemActor). */
export async function resolveOrderIdentity(caller: Caller, read: Reader): Promise<OrderIdentity> {
  const claims = caller.claims || {};
  const signedIn = !!caller.uid && claims.passwordResetRequired !== true;
  const locked = claims.locked === true;
  const verified = caller.emailVerified === true;
  const uidProfile = signedIn ? await read(`erp_users/${caller.uid}`) : null;

  // adminClaimMatchesProfile(): không có hồ sơ uid thì claim còn hiệu lực; có thì phải ACTIVE và SUPREME_ADMIN.
  const profileActive = (d: Doc) => g(d, 'status', 'ACTIVE') === 'ACTIVE' && g(d, 'authPasswordResetRequired', false) !== true;
  const claimMatches = !uidProfile || (profileActive(uidProfile) && g(uidProfile, 'role', '') === 'SUPREME_ADMIN');
  const admin = signedIn && !locked && (claims.admin === true || claims.role === 'SUPREME_ADMIN') && claimMatches;

  let actor: Doc | null;
  if (!signedIn || locked) {
    actor = {};
  } else if (verified && uidProfile) {
    actor = uidProfile;
  } else if (verified && str(caller.email) && caller.email !== '') {
    // orderEmailActor(): get(erp_users/(get(erp_user_by_email/email).data.profileId)).data — thiếu bước nào là lỗi.
    const index = await read(`erp_user_by_email/${caller.email.toLowerCase()}`);
    const profileId = index ? index.profileId : undefined;
    actor = idShapeOk(profileId) ? await read(`erp_users/${profileId}`) : null;
  } else if (verified) {
    actor = null;
  } else {
    actor = {};
  }
  return { admin, actor };
}

export interface LotWrite {
  id: string;
  data: Doc;
  /** true: gộp vào tài liệu cũ (như setDoc merge), false: ghi đè cả tài liệu. */
  merge: boolean;
  /** updatedAt đang thấy; '' nghĩa là tài liệu phải chưa có. Bỏ trống thì không so. */
  ifMatch?: string;
}

/**
 * Xét cả lô ghi erp_order_lots. Mỗi lệnh xét trên trạng thái TRƯỚC lô (như rules).
 * Trả lỗi tiếng Việt đầu tiên, hoặc danh sách lệnh sẽ ghi.
 */
export async function planOrderLotWrites(
  caller: Caller,
  writes: LotWrite[],
  read: Reader,
  /** Phiếu chuyển giao sản phẩm đã chốt (erp_ecn CN1_HANDOVER, APPROVED). Chỉ gọi khi lập lô cho hợp đồng sản phẩm tự phát triển. */
  listApprovedHandovers: () => Promise<Doc[]> = async () => []
): Promise<{ ok: true; plan: LotWrite[] } | {
  ok: false;
  code: 'invalid-argument' | 'permission-denied' | 'aborted' | 'failed-precondition';
  message: string;
}> {
  if (!Array.isArray(writes) || writes.length === 0 || writes.length > MAX_LOT_WRITES) {
    return { ok: false, code: 'invalid-argument', message: `Cần từ 1 đến ${MAX_LOT_WRITES} lô mỗi lần lưu.` };
  }
  const seen = new Set<string>();
  for (const w of writes) {
    if (!w || !idShapeOk(w.id) || !isMap(w.data) || seen.has(w.id)) {
      return { ok: false, code: 'invalid-argument', message: 'Dữ liệu lô gửi lên không hợp lệ.' };
    }
    seen.add(w.id);
  }
  const ident = await resolveOrderIdentity(caller, read);
  const cache = new Map<string, Doc | null>();
  const load = async (path: string) => {
    if (!cache.has(path)) cache.set(path, await read(path));
    return cache.get(path) ?? null;
  };
  const befores = await Promise.all(writes.map((w) => load(`${LOT_COLLECTION}/${w.id}`)));
  const afters = writes.map((w, i) => (w.merge ? mergeDoc(befores[i], w.data) : w.data));

  // Tra trước mọi tài liệu rules đọc: nghiệm thu (lotGateOk), NCR (lotNcrMatches), lô hàng (shipmentGoneOrCancelled).
  const need = new Set<string>();
  writes.forEach((_, i) => {
    const n = afters[i];
    const e = befores[i];
    if (idShapeOk(n.planId)) need.add(`erp_order_acceptance/${n.planId}`);
    if (idShapeOk(n.ncrId)) need.add(`erp_ncr/${n.ncrId}`);
    if (e && idShapeOk(e.linkedShipmentId)) need.add(`erp_order_shipments/${e.linkedShipmentId}`);
    // Lô mới: tra hợp đồng để chặn theo loại hình (orderLotsContractGate.ts).
    if (!e && idShapeOk(n.contractId)) need.add(`${CONTRACT_COLLECTION}/${n.contractId}`);
    // Lô mới: BOM của hợp đồng phải đã chốt (orderLotsBomGate.ts).
    if (!e && idShapeOk(n.contractId)) need.add(BOM_GATE_PATH(n.contractId));
  });
  await Promise.all([...need].map(load));

  const ctx: Ctx = {
    uid: caller.uid,
    admin: ident.admin,
    actor: () => {
      if (!ident.actor) throw MISSING;
      return ident.actor;
    },
    look: {
      before: (collection, id) => (idShapeOk(id) ? cache.get(`${collection}/${id}`) ?? null : null),
    },
  };

  for (let i = 0; i < writes.length; i += 1) {
    const w = writes[i];
    const before = befores[i];
    if (w.ifMatch !== undefined) {
      const current = before && str(before.updatedAt) ? before.updatedAt : '';
      if ((before === null) !== (w.ifMatch === '') || (before && current !== w.ifMatch)) {
        return { ok: false, code: 'aborted', message: 'Lô vừa được người khác cập nhật. Tải lại rồi thử lại.' };
      }
    }
    const after = afters[i];
    const allowed = before ? lotUpdateOk(ctx, w.id, after, before) : lotCreateOk(ctx, w.id, after);
    if (!allowed) return { ok: false, code: 'permission-denied', message: 'Không có quyền thực hiện thao tác này.' };
    if (!before) {
      const contract = idShapeOk(after.contractId) ? cache.get(`${CONTRACT_COLLECTION}/${after.contractId}`) ?? null : null;
      const approved = isSelfDevContract(contract)
        ? approvedProducts(await listApprovedHandovers(), contractEntities(contract))
        : undefined;
      const gate = contractLotGate(contract, approved);
      if (!gate.ok) return { ok: false, code: 'failed-precondition', message: gate.message };
      const bom = lotBomGate(after.contractId, (path) => cache.get(path) ?? null);
      if (!bom.ok) return { ok: false, code: 'failed-precondition', message: bom.message };
    }
  }
  return { ok: true, plan: writes };
}
