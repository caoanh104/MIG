/**
 * Giao việc (phân hệ 23, phiếu GY-0024). Việc nằm trong erp_projects (cùng kho với việc sinh từ kết luận họp),
 * có dấu assigned = true. Rules cấm trình duyệt tạo/sửa bản ghi có dấu này; mọi thay đổi đi qua hàm writeWorkAssign.
 *
 * Ai giao được: quản trị và người thuộc Ban Tổng Giám đốc (kể cả trợ lý, thư ký) giao toàn công ty;
 * trưởng phòng (phòng chính hoặc phòng kiêm nhiệm có quyền trưởng phòng) giao trong phòng mình.
 * Việc từ biên bản họp: người ghi biên bản / chủ trì như trước, máy chủ đối chiếu lại với biên bản đã lưu.
 *
 * Không phụ thuộc firebase-admin: callable (workAssignCallables.ts) và test dùng chung.
 */
import { isActiveStaff, resolveIdentity, type Caller, type Reader } from './attendanceWrite';
import { activeExtraDepartmentCodes, isDeptHead, isDeptMember } from './extraDepartments';
import { DEPARTMENT_ROOM_NAMES } from './chatRooms';
import { ASSIGN_FILES_PER_TASK, readIncomingFiles, taskFiles, type AssignFile } from './workAssignFiles';

/** Tên đơn vị theo cơ cấu (src/utils/orgStructure.ts) được ghi lên việc giao cho phòng. */
const ASSIGN_UNIT_NAMES: Readonly<Record<string, readonly string[]>> = {
  BAN_TONG_GIAM_DOC: ['Ban Tổng Giám đốc', 'Ban Giám đốc MVN', 'Ban Giám đốc MSG'],
  PHONG_HANH_CHINH_NHAN_SU: ['Văn phòng – Nhân sự', 'P. Hành chính – Tổng hợp', 'Hành chính – Nhân sự'],
  PHONG_TAI_CHINH_KE_TOAN: ['Tài chính – Kế toán', 'P. Tài chính – Kế toán'],
  PHONG_MUA_HANG_KHO: ['Mua hàng', 'P. Mua hàng – XNK', 'Mua hàng & Kho'],
  PHONG_KINH_DOANH: ['Kinh doanh', 'Chi nhánh 1', 'P. KH-SX-KD'],
  KHOI_RD_CONG_NGHE: ['Ban Công nghệ', 'P. Kỹ thuật', 'Kỹ thuật – R&D'],
  PHONG_QA_QC: ['Ban Công nghệ – Kiểm tra chất lượng', 'P. Kỹ thuật – Chất lượng', 'Chất lượng (QA/QC)'],
  KHOI_SAN_XUAT_MES: ['Quản lý sản xuất', 'CN. Đồng Nai', 'Sản xuất'],
  TT_NC_PTSP: ['Trung tâm nghiên cứu phát triển sản phẩm', 'Trung tâm Nghiên cứu PTSP'],
  PHONG_CSKH_BAO_HANH: ['Bảo hành & CSKH', 'Bảo hành & CSKH (cơ cấu cũ)'],
};

function deptDisplayName(dept: string, unitName: string): string {
  const allowed = ASSIGN_UNIT_NAMES[dept] || [];
  return unitName && allowed.includes(unitName) ? unitName : (DEPARTMENT_ROOM_NAMES[dept] || dept);
}

export const TASK_COLLECTION = 'erp_projects';
export const BOARD_DEPT = 'BAN_TONG_GIAM_DOC';
export const MAX_TARGETS = 20;
export const MAX_COORDS = 10;
const MAX_LOG = 40;

type Doc = Record<string, unknown>;
type Entity = 'MIG' | 'MVN' | 'MSG';
const ENTITIES: readonly string[] = ['MIG', 'MVN', 'MSG'];
const PRIORITIES: readonly string[] = ['HIGH', 'MEDIUM', 'LOW'];
const SOURCES: readonly string[] = ['MEETING', 'DIRECTIVE', 'OTHER'];

const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);
const s = (d: Doc, k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);
const idOk = (v: unknown): v is string =>
  typeof v === 'string' && v.length >= 1 && v.length <= 128 && !v.includes('/') && v !== '.' && v !== '..';

export interface Person {
  id: string;
  name: string;
  title: string;
  departmentCode: string;
  departmentName: string;
  entity: string;
  profile: Doc;
}

export interface Actor extends Person {
  /** uid đăng nhập và mã hồ sơ (tài khoản cũ nối qua email có thể khác nhau). */
  ids: string[];
  board: boolean;
  /** Các phòng người này làm trưởng phòng. */
  heads: string[];
}

export interface AssignNotice {
  uids: string[];
  title: string;
  text: string;
}

export type AssignCode = 'invalid-argument' | 'permission-denied' | 'not-found' | 'failed-precondition';
export type AssignResult =
  | { ok: true; writes: Array<{ id: string; data: Doc }>; notices: AssignNotice[]; /** Kết luận họp chưa giao chính thức được: tên người nhận. */ skipped?: string[] }
  | { ok: false; code: AssignCode; message: string };

export interface AssignStore {
  read: Reader;
  /** Hồ sơ là trưởng phòng `dept` (phòng chính, hoặc phòng kiêm nhiệm có quyền trưởng phòng). */
  heads: (dept: string) => Promise<Array<{ id: string; data: Doc }>>;
  /** uid đăng nhập -> mã hồ sơ của tài khoản cũ nối qua email; '' nếu không có. */
  profileOf?: (uid: string) => Promise<string>;
  /** Tệp đã nằm trên Storage; null nếu chưa tải lên. */
  fileInfo?: (path: string) => Promise<{ size: number; contentType: string } | null>;
}

class Stop extends Error {
  constructor(readonly code: AssignCode, message: string) { super(message); }
}
const bad = (message: string): never => { throw new Stop('invalid-argument', message); };
const deny = (message: string): never => { throw new Stop('permission-denied', message); };
const wrong = (message: string): never => { throw new Stop('failed-precondition', message); };

/** Ngày hôm nay theo giờ Việt Nam, YYYY-MM-DD. */
export function vnDay(nowMs: number): string {
  return new Date(nowMs + 7 * 3600_000).toISOString().slice(0, 10);
}

export function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** 2026-12-05 -> 5/12/2026, đúng dạng dueDate mà các màn hình cũ đang hiện. */
export function viDay(iso: string): string {
  return isDay(iso) ? `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}` : '';
}

export function person(id: string, p: Doc): Person {
  const dept = s(p, 'departmentCode');
  return {
    id,
    name: txt(p.fullName, 120) || 'Nhân sự',
    title: s(p, 'title'),
    departmentCode: dept,
    departmentName: txt(p.departmentName, 120) || DEPARTMENT_ROOM_NAMES[dept] || dept,
    entity: s(p, 'entity') || 'MIG',
    profile: p,
  };
}

export async function resolveAssignActor(caller: Caller, read: Reader, nowMs: number): Promise<Actor | null> {
  const id = await resolveIdentity(caller, read);
  const own = await read(`erp_users/${caller.uid}`);
  const profile = id.admin ? own || {} : id.profile;
  if (!id.admin && !isActiveStaff(profile)) return null;
  const pid = own ? caller.uid : id.linkedId || caller.uid;
  return makeActor(pid, profile, [caller.uid, pid], id.admin, nowMs);
}

/** Dùng chung cho máy chủ và giao diện (giao diện chỉ để ẩn/hiện nút). */
export function makeActor(pid: string, profile: Doc, ids: string[], admin: boolean, nowMs: number): Actor {
  const heads = new Set(activeExtraDepartmentCodes(profile.extraDeptHeadUntil, nowMs));
  if (profile.role === 'DEPT_HEAD' && s(profile, 'departmentCode')) heads.add(s(profile, 'departmentCode'));
  return {
    ...person(pid, profile),
    ids: [...new Set(ids.filter(Boolean))],
    board: admin || profile.role === 'SUPREME_ADMIN' || s(profile, 'departmentCode') === BOARD_DEPT,
    heads: [...heads],
  };
}

/** Chức danh đứng đầu đơn vị; trợ lý, thư ký không tính. */
const LEAD_TITLE = /(^|[^\p{L}])(trưởng|giám đốc|pgđ|tgđ|chủ tịch|quản lý)([^\p{L}]|$)/u;
const NOT_LEAD_TITLE = /trợ lý|thư ký|trưởng nhóm|tổ trưởng/u;

/**
 * Người đứng ra nhận việc giao cho cả phòng: trưởng phòng, hoặc lãnh đạo phòng đó đang giữ quyền Admin tối cao.
 * Tài khoản lên Admin tối cao thì vai trò DEPT_HEAD không còn, nên trước đây Tổng Giám đốc và Trưởng Ban Công nghệ
 * biến mất khỏi danh sách. Chức danh chỉ quyết định có đứng tên nhận việc phòng hay không, không cho thêm quyền nào.
 */
export function leadsDept(profile: Doc, dept: string, nowMs: number): boolean {
  if (isDeptHead(profile, dept, nowMs)) return true;
  if (profile.role !== 'SUPREME_ADMIN' || s(profile, 'departmentCode') !== dept) return false;
  const title = s(profile, 'title').normalize('NFC').toLowerCase();
  return LEAD_TITLE.test(title) && !NOT_LEAD_TITLE.test(title);
}

const sameEntity = (a: string, b: string) => a === 'ALL' || b === 'ALL' || a === b;

/** Phòng mà trưởng phòng `me` được giao việc cho người `p`; '' nếu không được. */
function headDeptFor(me: Actor, p: Person, nowMs: number): string {
  if (!sameEntity(me.entity, p.entity)) return '';
  return me.heads.find((d) => isDeptMember(p.profile, d, nowMs)) || '';
}

export function canAssignTo(me: Actor, p: Person, nowMs: number): boolean {
  return me.board || headDeptFor(me, p, nowMs) !== '';
}

const isMe = (me: Actor, uid: unknown) => typeof uid === 'string' && me.ids.includes(uid);
export const headOfTask = (me: Actor, t: Doc) => me.heads.includes(s(t, 'departmentCode')) && sameEntity(me.entity, s(t, 'entity') || 'MIG');

/** Người quản lý việc: người giao; Ban TGĐ (trừ khi chính mình là người làm); trưởng phòng với việc phòng mình tự giao. */
export function canManageTask(me: Actor, t: Doc): boolean {
  if (isMe(me, t.giverUid)) return true;
  if (isMe(me, t.assigneeUid)) return false;
  return me.board || (t.giverBoard !== true && s(t, 'sourceKind') !== 'MEETING' && headOfTask(me, t));
}

/** Người cập nhật tiến độ: người phụ trách; trưởng phòng với việc giao cho phòng. */
export function canWorkOn(me: Actor, t: Doc): boolean {
  return isMe(me, t.assigneeUid) || (t.targetKind === 'DEPT' && headOfTask(me, t));
}

/** Trưởng phòng, Ban TGĐ phân lại: việc giao cho phòng, hoặc việc giao cho chính mình. */
export function canDelegate(me: Actor, t: Doc): boolean {
  return (me.board || me.heads.length > 0) && ((t.targetKind === 'DEPT' && headOfTask(me, t)) || isMe(me, t.assigneeUid));
}

export function involved(me: Actor, t: Doc): boolean {
  const members = isMap(t.members) ? t.members : {};
  return me.board || headOfTask(me, t) || me.ids.some((id) => members[id] === true);
}

function withLog(t: Doc, me: Actor, nowIso: string, act: string, text = ''): unknown[] {
  const rows = [...(Array.isArray(t.log) ? t.log : []), { at: nowIso, by: me.name, byUid: me.id, act, text }];
  return rows.length > MAX_LOG ? [rows[0], ...rows.slice(rows.length - MAX_LOG + 1)] : rows;
}

function membersOf(t: Doc): Doc {
  const out: Doc = {};
  for (const uid of [s(t, 'giverUid'), s(t, 'assigneeUid'), s(t, 'viaUid'), ...strs(t.coordUids)]) if (uid) out[uid] = true;
  return out;
}

const WHERE = 'Mở phân hệ 23, thẻ Giao việc để xem.';
const dueText = (t: Doc) => (s(t, 'dueIso') ? `, hạn ${viDay(s(t, 'dueIso'))}` : '');

function notice(me: Actor, uids: Array<string>, title: string, text: string): AssignNotice[] {
  const to = [...new Set(uids.filter((u) => u && !me.ids.includes(u)))];
  return to.length ? [{ uids: to, title: title.slice(0, 300), text: `${text} ${WHERE}`.slice(0, 1500) }] : [];
}

function assignedNotices(me: Actor, t: Doc): AssignNotice[] {
  const title = s(t, 'title');
  const from = s(t, 'sourceText') ? ` Nguồn: ${s(t, 'sourceText')}.` : '';
  return [
    ...notice(me, [s(t, 'assigneeUid')], `Việc mới: ${title}`,
      `${me.name} giao việc cho ${t.targetKind === 'DEPT' && !s(t, 'viaUid') ? s(t, 'department') : 'bạn'}: "${title}"${dueText(t)}.${from}`),
    ...notice(me, strs(t.coordUids).filter((u) => u !== t.assigneeUid), `Phối hợp việc: ${title}`,
      `${me.name} nhờ bạn phối hợp việc "${title}"${dueText(t)}, người phụ trách ${s(t, 'assignee')}.`),
  ];
}

async function getPerson(store: AssignStore, id: unknown): Promise<Person> {
  if (!idOk(id)) return bad('Chọn người trong danh sách.');
  const p = await store.read(`erp_users/${id}`);
  if (!p || !isActiveStaff(p)) return wrong('Có người trong danh sách không còn làm việc trên phần mềm. Chọn người khác.');
  return person(id, p);
}

/** Pháp nhân của việc: theo người phụ trách, để họ đọc được. */
function entityFor(me: Actor, p: Person, fallback = ''): Entity {
  for (const e of [p.entity, fallback, me.entity]) if (ENTITIES.includes(e)) return e as Entity;
  return 'MIG';
}

const canRead = (p: Person, entity: string) => p.entity === 'ALL' || p.entity === entity || p.departmentCode === BOARD_DEPT || p.profile.role === 'SUPREME_ADMIN';

async function getCoords(store: AssignStore, me: Actor, raw: unknown, nowMs: number, kept: string[] = []): Promise<Person[]> {
  const ids = [...new Set(strs(raw))];
  if (ids.length > MAX_COORDS) bad(`Tối đa ${MAX_COORDS} người phối hợp.`);
  const out: Person[] = [];
  for (const id of ids) {
    const p = await getPerson(store, id);
    if (!kept.includes(id) && !canAssignTo(me, p, nowMs)) deny(`Bạn chỉ chọn được người phối hợp trong phòng mình (${p.name} ở phòng khác).`);
    out.push(p);
  }
  return out;
}

function checkCoords(coords: Person[], entity: string): void {
  const far = coords.find((p) => !canRead(p, entity));
  if (far) wrong(`${far.name} thuộc công ty khác với người phụ trách nên không xem được việc này. Giao riêng cho ${far.name} một việc.`);
}

interface Content { title: string; content: string; priority: string; dueIso: string; workProject: string }

function readContent(input: Doc, today: string, before?: string): Content {
  const title = txt(input.title, 300);
  if (!title) bad('Nhập tên việc.');
  const dueIso = input.dueIso;
  if (!isDay(dueIso)) return bad('Chọn hạn hoàn thành.');
  if (today && dueIso < today && dueIso !== before) bad('Hạn hoàn thành phải từ hôm nay trở đi.');
  return {
    title,
    content: txt(input.content, 4000),
    priority: PRIORITIES.includes(input.priority as string) ? (input.priority as string) : 'MEDIUM',
    dueIso,
    workProject: txt(input.workProject, 200).replace(/\s+/g, ' '),
  };
}

const contentFields = (c: Content): Doc => ({ ...c, name: c.title, dueDate: viDay(c.dueIso) });

/**
 * Người nhận việc giao cho phòng. Phần lớn tài khoản có pháp nhân ALL nên một phòng có thể có nhiều trưởng phòng:
 * giao diện gửi kèm người được chọn (headUid); không gửi thì chọn theo pháp nhân, trưởng phòng trước phó phòng.
 */
async function deptHead(store: AssignStore, dept: string, entity: string, headUid: string, nowMs: number): Promise<Person> {
  const found = (await store.heads(dept))
    .filter((r) => isActiveStaff(r.data) && leadsDept(r.data, dept, nowMs))
    .map((r) => person(r.id, r.data))
    .filter((p) => (headUid ? p.id === headUid : sameEntity(p.entity, entity)));
  const rank = (p: Person) =>
    (p.title.trim().normalize('NFC').toLowerCase().startsWith('phó') ? 4 : 0) + (p.entity === entity ? 0 : 2) + (p.departmentCode === dept ? 0 : 1);
  found.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'vi'));
  return found[0] || wrong(`${DEPARTMENT_ROOM_NAMES[dept] || 'Phòng này'} (${entity}) chưa có tài khoản trưởng phòng. Giao cho một người cụ thể trong phòng.`);
}

async function create(store: AssignStore, me: Actor, input: Doc, nowMs: number): Promise<AssignResult> {
  if (!me.board && !me.heads.length) deny('Chỉ Ban Tổng Giám đốc, trợ lý Ban Tổng Giám đốc và trưởng phòng được giao việc.');
  const nowIso = new Date(nowMs).toISOString();
  const batchId = txt(input.batchId, 40);
  if (!/^[a-z0-9]{8,40}$/.test(batchId)) bad('Thiếu mã lần giao. Tải lại trang rồi thử lại.');
  // Hạn đã qua chỉ xét sau khi biết đây không phải lần gửi lại của việc đã lưu.
  const c = readContent(input, '');
  const sourceKind = SOURCES.includes(input.sourceKind as string) ? (input.sourceKind as string) : 'OTHER';
  const sourceText = txt(input.sourceText, 200);
  if (sourceKind === 'MEETING' && !sourceText) bad('Ghi tên cuộc họp.');
  if (sourceKind === 'DIRECTIVE' && !sourceText) bad('Ghi tên người kết luận, chỉ đạo.');
  const uids = [...new Set(strs(input.targetUids))];
  // Người nhận dùng chung các công ty (ALL): việc thuộc công ty người giao chọn. Người giao thuộc một công ty thì theo công ty mình.
  const want: Entity = (me.board || me.entity === 'ALL') && ENTITIES.includes(input.targetEntity as string) ? (input.targetEntity as Entity) : entityFor(me, me);
  const dept = txt(input.targetDept, 64);
  if (dept ? uids.length : !uids.length) bad('Chọn người phụ trách, hoặc chọn một phòng.');
  if (uids.length > MAX_TARGETS) bad(`Mỗi lần giao tối đa ${MAX_TARGETS} người.`);

  let targets: Array<{ who: Person; entity: Entity; dept: string; deptName: string; kind: 'PERSON' | 'DEPT' }>;
  if (dept) {
    if (!me.board) deny('Trưởng phòng chọn từng người trong phòng mình để giao.');
    if (!(dept in DEPARTMENT_ROOM_NAMES)) bad('Chọn phòng trong danh sách.');
    const who = await deptHead(store, dept, want, txt(input.targetHeadUid, 128), nowMs);
    const entity = entityFor(me, who, want);
    targets = [{ who, entity, dept, deptName: deptDisplayName(dept, txt(input.targetUnitName, 120)), kind: 'DEPT' }];
  } else {
    targets = [];
    for (const uid of uids) {
      const who = await getPerson(store, uid);
      const own = me.board ? '' : headDeptFor(me, who, nowMs);
      if (!me.board && !own) deny(`Bạn chỉ giao được việc cho người trong phòng mình (${who.name} ở phòng khác).`);
      const code = own || who.departmentCode;
      targets.push({
        who, entity: entityFor(me, who, want), dept: code, kind: 'PERSON',
        deptName: code === who.departmentCode ? who.departmentName : DEPARTMENT_ROOM_NAMES[code] || code,
      });
    }
  }
  const coords = await getCoords(store, me, input.coordUids, nowMs);

  // Mã lần giao đã có: người dùng gửi lại sau khi mất phản hồi. Giống hệt thì coi như xong, đã sửa thì báo để sửa trên việc đã lưu.
  const olds: Doc[] = [];
  for (let i = 0; i <= Math.min(targets.length, MAX_TARGETS - 1); i += 1) {
    const old = await store.read(`${TASK_COLLECTION}/viec-${batchId}-${i + 1}`);
    if (old) olds.push(old);
  }
  if (olds.length) {
    if (olds.some((old) => !isMe(me, old.giverUid))) bad('Mã lần giao bị trùng. Tải lại trang rồi thử lại.');
    const same = olds.length === targets.length && olds.every((old, i) => {
      const rest = coords.filter((p) => p.id !== targets[i].who.id).map((p) => p.id);
      return (['title', 'content', 'dueIso', 'priority', 'workProject'] as const).every((k) => (old[k] || '') === c[k]) &&
        old.sourceKind === sourceKind && old.sourceText === sourceText && old.targetKind === targets[i].kind &&
        ((old.assigneeUid === targets[i].who.id && old.entity === targets[i].entity) || !!old.viaUid) && strs(old.coordUids).join() === rest.join();
    });
    if (!same) wrong('Lần giao trước đã được lưu. Đóng cửa sổ này, mở việc đó trong danh sách để sửa.');
    return { ok: true, writes: [], notices: olds.flatMap((old) => assignedNotices(me, old)) };
  }

  if (c.dueIso < vnDay(nowMs)) bad('Hạn hoàn thành phải từ hôm nay trở đi.');

  const writes: Array<{ id: string; data: Doc }> = [];
  const notices: AssignNotice[] = [];
  for (let i = 0; i < targets.length; i += 1) {
    const t = targets[i];
    // "viec-" xếp sau "tsk-" theo mã, để danh sách 500 việc dự án đang đồng bộ không bị việc giao chiếm chỗ.
    const id = `viec-${batchId}-${i + 1}`;
    const rest = coords.filter((p) => p.id !== t.who.id);
    checkCoords(rest, t.entity);
    const data: Doc = {
      id,
      code: `VIEC-${batchId.slice(-6).toUpperCase()}-${i + 1}`,
      budget: 0,
      ...contentFields(c),
      projectCode: '',
      projectName: sourceText || 'Việc được giao',
      assignee: t.who.name,
      assigneeUid: t.who.id,
      department: t.deptName,
      departmentCode: t.dept,
      targetKind: t.kind,
      coordUids: rest.map((p) => p.id),
      coordNames: rest.map((p) => p.name),
      giverUid: me.id,
      giverName: me.name,
      giverDept: me.departmentCode,
      giverBoard: me.board,
      sourceKind,
      sourceText,
      batchId,
      entity: t.entity,
      status: 'TODO',
      progress: 0,
      assigned: true,
      open: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    data.members = membersOf(data);
    data.log = withLog(data, me, nowIso, 'Giao việc', `Người phụ trách: ${t.who.name}`);
    writes.push({ id, data });
    notices.push(...assignedNotices(me, data));
  }
  return { ok: true, writes, notices };
}

interface MeetingRow { text: string; uid: string; name: string; deadline: string; taskId: string }

/** Chỉ nhận mã đúng dạng tsk-oa-{mã họp}-{số} của chính cuộc họp này, để biên bản này không chiếm việc của cuộc họp khác. */
function meetingRows(m: Doc): MeetingRow[] {
  const prefix = `tsk-oa-${s(m, 'id')}-`;
  return (Array.isArray(m.conclusions) ? m.conclusions : []).filter(isMap).map((r) => ({
    text: txt(r.text, 300), uid: s(r, 'assigneeUid'), name: txt(r.assigneeName, 120), deadline: s(r, 'deadline'), taskId: s(r, 'taskId'),
  })).filter((r) => r.text && idOk(r.taskId) && r.taskId.startsWith(prefix) && /^[1-9]\d{0,2}$/.test(r.taskId.slice(prefix.length)));
}

/**
 * Đưa một kết luận họp vào danh sách giao việc. Mọi thứ lấy từ biên bản đã lưu (hàm máy chủ kiểm quyền ghi), không lấy từ
 * bản ghi việc cũ vì trình duyệt ghi được bản ghi đó. Tiến độ cũ được giữ (tối đa 99%) nhưng không bao giờ tự thành chờ xác nhận hay
 * đã xong; trạng thái cũ chép vào phần quá trình. before = null: kết luận mới, bắt đầu từ đầu.
 */
async function fromMeeting(store: AssignStore, me: Actor, m: Doc, row: MeetingRow, before: Doc | null, nowIso: string): Promise<Doc> {
  const profile = idOk(row.uid) ? await store.read(`erp_users/${row.uid}`) : null;
  const who = profile && isActiveStaff(profile) ? person(row.uid, profile) : null;
  // Người có quyền đang thao tác đứng tên người giao. Việc của chính mình thì người kia (chủ trì hoặc người ghi biên bản) đứng tên,
  // để không ai tự xác nhận việc của mình khi còn người khác phụ trách họp.
  const other = [s(m, 'chairUid'), s(m, 'ownerUid')].find((uid) => uid !== '' && uid !== row.uid);
  const giverUid = isMe(me, row.uid) && other ? other : me.id;
  const giverName = giverUid === me.id ? me.name : (giverUid === s(m, 'chairUid') ? s(m, 'chairName') : s(m, 'ownerName')) || 'Người phụ trách cuộc họp';
  const owner = await store.read(`erp_users/${giverUid || '-'}`);
  const entity = who && !canRead(who, s(m, 'entity')) ? who.entity : s(m, 'entity') || 'MIG';
  const due = isDay(row.deadline) ? row.deadline : '';
  const meetingName = m.confidential === true ? 'Họp nội bộ' : `Họp: ${s(m, 'title')}`.slice(0, 200);
  const was = before && typeof before.progress === 'number' && before.progress > 0 ? Math.min(100, Math.round(before.progress)) : 0;
  const said = before?.status === 'DONE' ? 'đã xong' : before?.status === 'REVIEW' ? 'chờ nghiệm thu' : before?.status === 'IN_PROGRESS' || was ? 'đang làm' : '';
  const data: Doc = {
    id: row.taskId,
    code: `TSK-OA-${s(m, 'id').slice(-6)}-${row.taskId.slice(row.taskId.lastIndexOf('-') + 1)}`,
    budget: 0,
    title: row.text,
    name: row.text,
    content: '',
    priority: 'MEDIUM',
    dueIso: due,
    dueDate: viDay(due),
    projectCode: s(m, 'id'),
    projectName: meetingName,
    assignee: who?.name || row.name || 'Chưa giao',
    assigneeUid: who?.id || '',
    department: who?.departmentName || s(m, 'departmentName') || s(m, 'departmentCode'),
    departmentCode: who?.departmentCode || '',
    targetKind: 'PERSON',
    coordUids: [],
    coordNames: [],
    giverUid,
    giverName,
    giverDept: giverUid === me.id ? me.departmentCode : s(owner || {}, 'departmentCode'),
    giverBoard: giverUid === me.id ? me.board : s(owner || {}, 'departmentCode') === BOARD_DEPT || s(owner || {}, 'role') === 'SUPREME_ADMIN',
    sourceKind: 'MEETING',
    sourceText: meetingName,
    meetingId: s(m, 'id'),
    batchId: '',
    entity,
    status: said ? 'IN_PROGRESS' : 'TODO',
    progress: Math.min(was, 99),
    assigned: true,
    open: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    log: [{ at: nowIso, by: s(m, 'ownerName') || 'Người ghi biên bản', byUid: s(m, 'ownerUid'), act: 'Giao từ biên bản họp', text: [s(m, 'chairName') ? `Chủ trì: ${s(m, 'chairName')}` : '', said ? `Trước khi giao chính thức đã ghi: ${said}, ${was}%` : ''].filter(Boolean).join('. ') }],
  };
  data.members = membersOf(data);
  return data;
}

/**
 * Người đang gọi hàm có được biến kết luận họp thành việc giao chính thức không. Quyền đến từ hồ sơ của chính họ trên máy chủ;
 * danh sách dự họp và tên chủ trì do người lập họp tự ghi nên không cho ai thêm quyền:
 * - giao được cho người nhận như giao việc trực tiếp (canAssignTo); hoặc
 * - là trưởng phòng, đồng thời lập / chủ trì cuộc họp: thêm người dự họp thuộc phòng khác, đúng phạm vi pháp nhân.
 * Nhân viên thường không giao chính thức được; kết luận chờ người có quyền bấm Giao chính thức.
 */
async function mayAdopt(store: AssignStore, me: Actor, m: Doc, row: MeetingRow, nowMs: number): Promise<boolean> {
  if (me.board) return true;
  if (!me.heads.length) return false;
  const runs = isMe(me, m.ownerUid) || isMe(me, m.chairUid);
  if (!row.uid) return runs;
  const p = idOk(row.uid) ? await store.read(`erp_users/${row.uid}`) : null;
  if (!p || !isActiveStaff(p)) return false;
  const who = person(row.uid, p);
  return canAssignTo(me, who, nowMs) ||
    (runs && sameEntity(me.entity, who.entity) && [s(m, 'ownerUid'), s(m, 'chairUid'), ...strs(m.participantUids)].includes(row.uid));
}

/** Câu từ chối: lý do và ai giao được. */
async function whyNot(store: AssignStore, me: Actor, row: MeetingRow, adopting: boolean, nowMs: number): Promise<string> {
  const p = idOk(row.uid) ? await store.read(`erp_users/${row.uid}`) : null;
  const who = p && isActiveStaff(p) ? person(row.uid, p) : null;
  const heads = who
    ? (await store.heads(who.departmentCode)).filter((r) => isActiveStaff(r.data) && leadsDept(r.data, who.departmentCode, nowMs))
      .map((r) => person(r.id, r.data)).filter((h) => sameEntity(h.entity, who.entity)).map((h) => h.name)
    : [];
  const ask = `Người giao được: ${[...new Set(heads)].slice(0, 4).concat('Ban Tổng Giám đốc').join(', ')}.`;
  if (!adopting) return `Việc này mới ghi trong biên bản, chưa giao chính thức. ${ask}`;
  if (!me.heads.length) return `Bạn chưa có quyền giao việc cho người khác. ${ask}`;
  if (!who) return `Người nhận chưa được chọn hoặc không còn làm việc trên phần mềm. ${ask}`;
  if (!sameEntity(me.entity, who.entity)) return `${who.name} thuộc công ty khác. ${ask}`;
  return `${who.name} không thuộc phòng bạn; chỉ giao được khi bạn lập hoặc chủ trì cuộc họp và ${who.name} có dự họp. ${ask}`;
}

/** Người lập, chủ trì ghi theo uid đăng nhập, người nhận ghi theo mã hồ sơ: đưa hết về mã hồ sơ rồi mới so. */
async function meetingById(store: AssignStore, me: Actor, id: string): Promise<Doc | null> {
  const m = await store.read(`erp_office_admin/${id}`);
  if (!m || m.kind !== 'MEETING') return null;
  const canon = async (uid: string) => {
    if (!idOk(uid)) return '';
    if (isMe(me, uid)) return me.id;
    if (await store.read(`erp_users/${uid}`)) return uid;
    return (await store.profileOf?.(uid)) || uid;
  };
  return { ...m, id, ownerUid: await canon(s(m, 'ownerUid')), chairUid: await canon(s(m, 'chairUid')) };
}

async function adoptMeeting(store: AssignStore, me: Actor, input: Doc, nowMs: number): Promise<AssignResult> {
  if (!idOk(input.meetingId)) return bad('Thiếu mã cuộc họp.');
  const m = await meetingById(store, me, input.meetingId);
  if (!m) throw new Stop('not-found', 'Không tìm thấy cuộc họp.');
  if (!isMe(me, m.ownerUid) && !isMe(me, m.chairUid)) deny('Chỉ người lập hoặc chủ trì cuộc họp được giao việc từ biên bản.');
  if (m.status !== 'MINUTED') wrong('Cuộc họp chưa có biên bản.');
  const fresh = strs(input.newTaskIds);
  const skipped: string[] = [];
  const nowIso = new Date(nowMs).toISOString();
  const writes: Array<{ id: string; data: Doc }> = [];
  const notices: AssignNotice[] = [];
  for (const row of meetingRows(m).slice(0, 60)) {
    const before = await store.read(`${TASK_COLLECTION}/${row.taskId}`);
    if (before?.assigned === true) continue;
    const isNew = fresh.includes(row.taskId);
    // Lưu lại biên bản cũ thì không tự mở lại việc đã ghi xong từ trước; ai có quyền thì bấm Giao chính thức.
    if (before?.status === 'DONE' && !isNew) continue;
    if (!(await mayAdopt(store, me, m, row, nowMs))) {
      skipped.push(row.name || 'Kết luận chưa chọn người thực hiện');
      continue;
    }
    const data = await fromMeeting(store, me, m, row, isNew ? null : before, nowIso);
    writes.push({ id: row.taskId, data });
    notices.push(...assignedNotices(me, data));
  }
  return { ok: true, writes, notices, skipped: [...new Set(skipped)] };
}

/** Đọc việc; việc họp cũ (chưa có dấu assigned) thì dựng lại từ biên bản. */
async function loadTask(store: AssignStore, me: Actor, id: unknown, action: unknown, nowMs: number, nowIso: string): Promise<{ t: Doc; formal: boolean }> {
  if (!idOk(id)) return bad('Thiếu mã việc.');
  const t = await store.read(`${TASK_COLLECTION}/${id}`);
  if (!t) throw new Stop('not-found', 'Không tìm thấy việc này.');
  if (t.assigned === true) return { t: { ...t, id }, formal: true };
  const mid = s(t, 'projectCode');
  const m = id.startsWith('tsk-oa-') && idOk(mid) ? await meetingById(store, me, mid) : null;
  const row = m ? meetingRows(m).find((r) => r.taskId === id) : undefined;
  if (!m || !row) return wrong('Việc này thuộc dự án, cập nhật ở phân hệ 13.');
  if (action !== 'adopt' || !(await mayAdopt(store, me, m, row, nowMs))) return deny(await whyNot(store, me, row, action === 'adopt', nowMs));
  return { t: await fromMeeting(store, me, m, row, t, nowIso), formal: false };
}

const FILE_ACTS: Readonly<Record<string, string>> = { progress: 'Cập nhật tiến độ', complete: 'Báo hoàn thành', note: 'Trao đổi' };
const FILE_ACTIONS = Object.keys(FILE_ACTS);

/** Tệp gửi kèm thao tác: đúng việc, đúng người, đã có thật trên Storage. */
async function newFiles(store: AssignStore, me: Actor, t: Doc, raw: unknown, nowIso: string, label: string): Promise<AssignFile[]> {
  const list = readIncomingFiles(raw, s(t, 'id'), me.ids);
  if (typeof list === 'string') return bad(list);
  if (list.length && s(t, 'cancelledAt')) wrong('Việc này đã hủy.');
  const have = taskFiles(t.files);
  const fresh = list.filter((f) => !have.some((x) => x.path === f.path));
  if (have.length + fresh.length > ASSIGN_FILES_PER_TASK) wrong(`Mỗi việc tối đa ${ASSIGN_FILES_PER_TASK} tệp.`);
  const out: AssignFile[] = [];
  for (const f of fresh) {
    const info = store.fileInfo ? await store.fileInfo(f.path) : null;
    if (!info) return wrong(`Tệp "${f.name}" chưa tải lên xong. Chọn lại tệp rồi gửi.`);
    out.push({ ...f, size: info.size, contentType: info.contentType, at: nowIso, by: me.name, byUid: me.id, act: label });
  }
  return out;
}

async function act(store: AssignStore, me: Actor, input: Doc, nowMs: number): Promise<AssignResult> {
  const nowIso = new Date(nowMs).toISOString();
  const today = vnDay(nowMs);
  const { t, formal } = await loadTask(store, me, input.id, input.action, nowMs, nowIso);
  const title = s(t, 'title');
  const status = s(t, 'status');
  const cancelled = s(t, 'cancelledAt') !== '';
  const note = txt(input.note, 1000);
  if (!involved(me, t)) deny('Việc này không liên quan đến bạn.');
  const files = FILE_ACTIONS.includes(input.action as string) ? await newFiles(store, me, t, input.files, nowIso, FILE_ACTS[input.action as string]) : [];
  const fileText = files.length ? `Tệp: ${files.map((f) => f.name).join(', ')}` : '';
  const save = (patch: Doc, log: [string, string?], notices: AssignNotice[] = []): AssignResult => {
    const next: Doc = {
      ...t, ...patch, updatedAt: nowIso, log: withLog(t, me, nowIso, log[0], [log[1] || '', fileText].filter(Boolean).join('. ').slice(0, 2000)),
      ...(files.length ? { files: [...taskFiles(t.files), ...files] } : {}),
    };
    next.members = membersOf(next);
    next.open = next.status !== 'DONE' && !s(next, 'cancelledAt');
    return { ok: true, writes: [{ id: s(t, 'id'), data: next }], notices };
  };
  const live = () => {
    if (cancelled) wrong('Việc này đã hủy.');
    if (status === 'DONE') wrong('Việc này đã được xác nhận hoàn thành.');
  };
  const manage = () => { if (!canManageTask(me, t)) deny('Chỉ người giao việc hoặc Ban Tổng Giám đốc làm được thao tác này.'); };
  /** Đã quá hạn thì phải có lý do chậm (ghi lần này hoặc đã ghi cho đúng hạn này). */
  const late = (): Doc => {
    const reason = txt(input.lateReason, 1000);
    const due = s(t, 'dueIso');
    if (due && due < today && !reason && !(s(t, 'lateReason') && s(t, 'lateFor') === due)) bad('Việc đã quá hạn. Ghi lý do chậm.');
    return reason ? { lateReason: reason, lateFor: due, lateAt: nowIso } : {};
  };

  switch (input.action) {
    case 'adopt': {
      if (formal) wrong('Việc này đã giao chính thức rồi.');
      // Quyền đã xét ở loadTask (mayAdopt), người giao đặt ở fromMeeting.
      return save({}, ['Giao chính thức'], assignedNotices(me, t));
    }
    case 'progress': {
      live();
      if (!canWorkOn(me, t)) deny('Chỉ người phụ trách được cập nhật tiến độ.');
      if (status === 'REVIEW') wrong('Việc đang chờ người giao xác nhận.');
      const value = input.progress;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 99) return bad('Tiến độ từ 0 đến 99%. Xong hẳn thì bấm Báo hoàn thành.');
      const patch = late();
      const text = [`${value}%`, note, patch.lateReason ? `Lý do chậm: ${patch.lateReason as string}` : ''].filter(Boolean).join('. ');
      return save({ ...patch, progress: value, status: 'IN_PROGRESS' }, ['Cập nhật tiến độ', text],
        patch.lateReason ? notice(me, [s(t, 'giverUid')], `Việc chậm: ${title}`, `${me.name} báo chậm việc "${title}": ${patch.lateReason as string}.`) : []);
    }
    case 'complete': {
      live();
      if (!canWorkOn(me, t)) deny('Chỉ người phụ trách được báo hoàn thành.');
      if (status === 'REVIEW') wrong('Việc đang chờ người giao xác nhận.');
      const patch = late();
      const text = [note, patch.lateReason ? `Lý do chậm: ${patch.lateReason as string}` : ''].filter(Boolean).join('. ');
      const base: Doc = { ...patch, progress: 100, doneNote: note, reportedAt: nowIso, returnReason: '' };
      if (isMe(me, t.giverUid)) return save({ ...base, status: 'DONE', confirmedAt: nowIso, confirmedBy: me.name }, ['Hoàn thành', text]);
      return save({ ...base, status: 'REVIEW' }, ['Báo hoàn thành', text],
        notice(me, [s(t, 'giverUid'), s(t, 'viaUid')], `Chờ xác nhận: ${title}`, `${me.name} báo đã làm xong việc "${title}"${files.length ? `, gửi kèm ${files.length} tệp` : ''}. Bạn xem rồi xác nhận hoặc trả lại.`));
    }
    case 'confirm': {
      live();
      manage();
      if (status !== 'REVIEW') wrong('Người phụ trách chưa báo hoàn thành.');
      return save({ status: 'DONE', progress: 100, confirmedAt: nowIso, confirmedBy: me.name }, ['Xác nhận hoàn thành', note],
        notice(me, [s(t, 'assigneeUid'), s(t, 'viaUid')], `Đã xác nhận: ${title}`, `${me.name} xác nhận việc "${title}" đã hoàn thành.`));
    }
    case 'return': {
      live();
      if (!canManageTask(me, t) && !(canDelegate(me, t) && !isMe(me, t.assigneeUid))) manage();
      if (status !== 'REVIEW') wrong('Người phụ trách chưa báo hoàn thành.');
      if (!note) bad('Ghi rõ cần làm lại phần nào.');
      return save({ status: 'IN_PROGRESS', progress: 90, returnReason: note, reportedAt: '' }, ['Trả lại', note],
        notice(me, [s(t, 'assigneeUid')], `Việc bị trả lại: ${title}`, `${me.name} trả lại việc "${title}": ${note}.`));
    }
    case 'reassign': {
      live();
      if (status === 'REVIEW') wrong('Việc đang chờ xác nhận. Trả lại trước khi giao người khác.');
      const manager = canManageTask(me, t);
      if (!manager && !canDelegate(me, t)) deny('Chỉ người giao việc, Ban Tổng Giám đốc hoặc trưởng phòng được phân lại việc.');
      const who = await getPerson(store, input.toUid);
      if (who.id === t.assigneeUid) bad('Người này đang phụ trách việc rồi.');
      if (!me.board && !me.heads.length) deny('Bạn không có quyền giao việc cho người khác. Nhờ trưởng phòng hoặc Ban Tổng Giám đốc phân lại.');
      if (!canAssignTo(me, who, nowMs)) deny(`Bạn chỉ phân lại được cho người trong phòng mình (${who.name} ở phòng khác).`);
      const inTaskDept = t.targetKind === 'DEPT' && isDeptMember(who.profile, s(t, 'departmentCode'), nowMs);
      const viaHead = !manager;
      const dept = (me.board ? '' : headDeptFor(me, who, nowMs)) || who.departmentCode;
      const entity = canRead(who, s(t, 'entity')) ? s(t, 'entity') : entityFor(me, who);
      const coordUids = strs(t.coordUids);
      const keep = coordUids.map((id, i) => ({ id, name: strs(t.coordNames)[i] || '' })).filter((c) => c.id !== who.id);
      if (entity !== s(t, 'entity') && keep.length) checkCoords(await Promise.all(keep.map((c) => getPerson(store, c.id))), entity);
      const patch: Doc = {
        assigneeUid: who.id, assignee: who.name, entity,
        coordUids: keep.map((c) => c.id), coordNames: keep.map((c) => c.name),
        // Việc của phòng vẫn đứng tên phòng để trưởng phòng theo dõi tiếp.
        ...(inTaskDept ? {} : {
          targetKind: 'PERSON', departmentCode: dept,
          department: dept === who.departmentCode ? who.departmentName : DEPARTMENT_ROOM_NAMES[dept] || dept,
        }),
        ...(viaHead ? { viaUid: me.id, viaName: me.name } : inTaskDept ? {} : { viaUid: '', viaName: '' }),
      };
      const next = { ...t, ...patch };
      return save(patch, ['Phân lại', [`${s(t, 'assignee')} sang ${who.name}`, note].filter(Boolean).join('. ')], [
        ...notice(me, [who.id], `Việc mới: ${title}`, `${me.name} giao việc cho bạn: "${title}"${dueText(next)}.${note ? ` ${note}` : ''}`),
        ...notice(me, [s(t, 'assigneeUid')], `Đã chuyển việc: ${title}`, `Việc "${title}" đã chuyển sang ${who.name}.`),
      ]);
    }
    case 'edit': {
      live();
      manage();
      // Trang mở từ trước bản có ô Dự án không gửi trường này: giữ nguyên dự án đang ghi.
      const c = readContent('workProject' in input ? input : { ...input, workProject: s(t, 'workProject') }, today, s(t, 'dueIso'));
      const kept = strs(t.coordUids);
      const coords = (await getCoords(store, me, input.coordUids, nowMs, kept)).filter((p) => p.id !== t.assigneeUid);
      checkCoords(coords, s(t, 'entity'));
      const next: Doc = { ...t, ...contentFields(c) };
      const changes = [
        c.dueIso !== s(t, 'dueIso') ? `hạn ${viDay(s(t, 'dueIso')) || 'chưa có'} sang ${viDay(c.dueIso)}` : '',
        c.title !== title ? 'tên việc' : '',
        c.content !== s(t, 'content') ? 'nội dung' : '',
        c.priority !== t.priority ? 'mức ưu tiên' : '',
        c.workProject !== s(t, 'workProject') ? 'dự án' : '',
      ].filter(Boolean).join(', ');
      const added = coords.filter((p) => !kept.includes(p.id));
      return save({ ...contentFields(c), coordUids: coords.map((p) => p.id), coordNames: coords.map((p) => p.name) },
        ['Sửa việc', changes || (added.length ? 'người phối hợp' : '')], [
          ...(changes ? notice(me, [s(t, 'assigneeUid')], `Việc có thay đổi: ${c.title}`, `${me.name} sửa việc "${c.title}": ${changes}.`) : []),
          ...notice(me, added.map((p) => p.id), `Phối hợp việc: ${c.title}`, `${me.name} nhờ bạn phối hợp việc "${c.title}"${dueText(next)}, người phụ trách ${s(t, 'assignee')}.`),
        ]);
    }
    case 'cancel': {
      live();
      manage();
      if (!note) bad('Ghi lý do hủy việc.');
      return save({ cancelledAt: nowIso, cancelReason: note }, ['Hủy việc', note],
        notice(me, [s(t, 'assigneeUid'), s(t, 'viaUid'), ...strs(t.coordUids)], `Đã hủy việc: ${title}`, `${me.name} hủy việc "${title}". Lý do: ${note}.`));
    }
    case 'note': {
      if (!note && !files.length) bad('Nhập nội dung trao đổi hoặc chọn tệp.');
      return save({}, ['Trao đổi', note],
        notice(me, [s(t, 'giverUid'), s(t, 'assigneeUid')], `Trao đổi: ${title}`, note
          ? `${me.name} ghi về việc "${title}": ${note}.${files.length ? ` Gửi kèm ${files.length} tệp.` : ''}`
          : `${me.name} gửi ${files.length} tệp cho việc "${title}".`));
    }
    case 'removeFile': {
      live();
      const list = taskFiles(t.files);
      const file = list.find((f) => f.path === input.path);
      if (!file) return wrong('Tệp không còn trong việc này.');
      if (!canManageTask(me, t)) {
        if (!me.ids.includes(file.byUid)) deny('Chỉ người tải lên hoặc người giao việc bỏ được tệp.');
        if (status === 'REVIEW') wrong('Việc đang chờ xác nhận nên không bỏ tệp được. Gửi thêm tệp đúng bằng nút Trao đổi.');
      }
      return save({ files: list.filter((f) => f.path !== file.path) }, ['Bỏ tệp', file.name]);
    }
    default:
      return bad('Thao tác không hợp lệ.');
  }
}

export async function planWorkAssign(caller: Caller, raw: unknown, store: AssignStore, nowMs: number): Promise<AssignResult> {
  const input = isMap(raw) ? raw : {};
  try {
    const me = await resolveAssignActor(caller, store.read, nowMs);
    if (!me) return deny('Tài khoản không dùng được mục giao việc.');
    if (input.action === 'create') return await create(store, me, input, nowMs);
    if (input.action === 'adoptMeeting') return await adoptMeeting(store, me, input, nowMs);
    return await act(store, me, input, nowMs);
  } catch (error) {
    if (error instanceof Stop) return { ok: false, code: error.code, message: error.message };
    throw error;
  }
}
