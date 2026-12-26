/**
 * Thành viên "theo phòng" gồm cả người kiêm nhiệm / biệt phái / điều chuyển.
 *
 * Mỗi tài khoản chỉ có MỘT departmentCode (đơn vị chính). Người kiêm nhiệm dùng một tài khoản ở
 * đơn vị chính, nên danh sách lọc theo departmentCode bỏ sót họ. Hàm ở đây cộng thêm người có mục
 * kiêm nhiệm đang hiệu lực vào phòng nhận (utils/personnelSecondment.ts).
 *
 * CHỈ dùng cho danh sách hiển thị / chọn người. Không dùng để kiểm quyền: mọi can..., isDeptHeadOf
 * và firestore.rules vẫn chỉ xét departmentCode + role của tài khoản.
 */
import type { ERPEmployee } from '../types/erp';
import { isSecondmentActive, type Secondment, type SecondmentEntity } from './personnelSecondment';
import { effectiveHostDepartmentCodes } from './secondmentDept';
import { orgUnitFilterKey, orgUnitOfAccount } from './orgStructure';
import type { ERPDepartmentCode } from '../types/erp';

export interface MemberAccount {
  id: string;
  fullName: string;
  departmentCode?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
  email?: string;
  alternateEmails?: string[];
}

export type EmployeeLink = Pick<ERPEmployee, 'id'> & Partial<Pick<ERPEmployee, 'profileId' | 'email' | 'fullName'>>;

/** Một người kiêm nhiệm đã nối được với tài khoản. */
export interface ConcurrentLink {
  uid: string;
  departmentCode: string;
  /** Pháp nhân nơi người đó kiêm nhiệm. */
  entity: SecondmentEntity;
  hostTitle: string;
  kind: Secondment['kind'];
  confirmed: boolean;
  secondmentId: string;
  /** Tên đơn vị nhận, để ghi chú một lần cho cả mục kiêm nhiệm. */
  hostUnit: string;
  /** Tỷ trọng tại đơn vị nhận, nếu mục kiêm nhiệm có ghi. */
  allocationPct?: number;
}

export interface DeptMember<A extends MemberAccount = MemberAccount> {
  account: A;
  /** true: không thuộc phòng theo tài khoản, được thêm vì kiêm nhiệm / biệt phái / điều chuyển. */
  concurrent: boolean;
  link?: ConcurrentLink;
}

/** Họ tên để so: NFC, bỏ dấu cách thừa, không phân biệt hoa thường. */
export function normPersonName(v: string | undefined): string {
  // Bỏ học hàm, học vị đứng đầu: tài khoản ghi "TS. Hà Trần Minh", danh sách kiêm nhiệm ghi "Hà Trần Minh".
  return (v || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi').replace(/^(?:(?:pgs|gs|ts|ths|ks|cn)\.\s*)+/, '');
}

const normEmail = (v: string | undefined) => (v || '').trim().toLowerCase();

/** Tài khoản nhân sự đang làm việc (không khóa, không chờ duyệt, không phải khách). */
export function isWorkingAccount(a: Pick<MemberAccount, 'status' | 'accountKind'>): boolean {
  return a.status === 'ACTIVE' && a.accountKind !== 'CUSTOMER';
}

/**
 * Tìm tài khoản của người trong mục kiêm nhiệm. Thứ tự: hồ sơ nhân sự (employeeId) → tài khoản gắn
 * (profileId) → email hồ sơ; cuối cùng mới khớp họ tên chuẩn hóa. Họ tên trùng nhiều tài khoản: không nối.
 * Trả tài khoản (có thể đang khóa; người gọi tự lọc).
 */
export function resolveSecondmentAccount<A extends MemberAccount>(
  s: Pick<Secondment, 'personName' | 'employeeId'>,
  accounts: readonly A[],
  employees: readonly EmployeeLink[] = []
): A | null {
  const staff = accounts.filter((a) => a.accountKind !== 'CUSTOMER' && a.status !== 'DELETED');
  const emp = s.employeeId ? employees.find((e) => e.id === s.employeeId) : undefined;
  if (emp?.profileId) {
    const hit = staff.find((a) => a.id === emp.profileId);
    if (hit) return hit;
  }
  const email = normEmail(emp?.email);
  if (email) {
    const hits = staff.filter((a) => normEmail(a.email) === email || (a.alternateEmails || []).some((x) => normEmail(x) === email));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return null;
  }
  const name = normPersonName(s.personName);
  if (!name) return null;
  const byName = staff.filter((a) => normPersonName(a.fullName) === name);
  return byName.length === 1 ? byName[0] : null;
}

/**
 * Các cặp (tài khoản, phòng nhận) đang hiệu lực vào ngày `on`; mục tính vào nhiều phòng cho nhiều cặp.
 * Bỏ mục không suy được phòng nhận,
 * mục không nối được đúng một tài khoản, tài khoản không còn làm việc.
 */
export function concurrentLinks(
  accounts: readonly MemberAccount[],
  secondments: readonly Secondment[],
  employees: readonly EmployeeLink[],
  on: string
): ConcurrentLink[] {
  const out: ConcurrentLink[] = [];
  const seen = new Set<string>();
  for (const s of secondments) {
    if (!isSecondmentActive(s, on)) continue;
    // Một mục có thể tính vào nhiều phòng (vd. KH-SX-KD: Kinh doanh và Sản xuất): mỗi phòng một cặp.
    const depts = effectiveHostDepartmentCodes(s);
    if (!depts.length) continue;
    const account = resolveSecondmentAccount(s, accounts, employees);
    if (!account || !isWorkingAccount(account)) continue;
    for (const dept of depts) {
      const key = `${account.id}|${dept}|${s.hostEntity}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        uid: account.id,
        departmentCode: dept,
        entity: s.hostEntity,
        hostTitle: s.hostTitle,
        kind: s.kind,
        confirmed: s.confirmed,
        secondmentId: s.id,
        hostUnit: s.hostUnit,
        ...(s.allocationPct ? { allocationPct: s.allocationPct } : {})
      });
    }
  }
  return out;
}

/** Tài khoản thuộc pháp nhân `entity` theo đơn vị chính ('' = mọi pháp nhân; tài khoản ALL thuộc mọi nơi). */
function inEntity(a: MemberAccount, entity: string): boolean {
  return !entity || !a.entity || a.entity === 'ALL' || a.entity === entity;
}

/**
 * Thành viên của phòng `departmentCode` tại pháp nhân `entity`: người có departmentCode đó, cộng người
 * kiêm nhiệm vào phòng đó tại đúng pháp nhân. Người kiêm nhiệm được đánh dấu `concurrent`.
 */
export function deptMembers<A extends MemberAccount>(opts: {
  accounts: readonly A[];
  departmentCode: string;
  entity: string;
  secondments: readonly Secondment[];
  employees?: readonly EmployeeLink[];
  on: string;
}): DeptMember<A>[] {
  const { accounts, departmentCode, entity, secondments, employees = [], on } = opts;
  if (!departmentCode) return [];
  const out: DeptMember<A>[] = [];
  const ids = new Set<string>();
  for (const a of accounts) {
    if (!isWorkingAccount(a) || a.departmentCode !== departmentCode || !inEntity(a, entity) || ids.has(a.id)) continue;
    ids.add(a.id);
    out.push({ account: a, concurrent: false });
  }
  for (const link of concurrentLinks(accounts, secondments, employees, on)) {
    if (link.departmentCode !== departmentCode) continue;
    if (entity && link.entity !== entity) continue;
    if (ids.has(link.uid)) continue;
    const account = accounts.find((a) => a.id === link.uid);
    if (!account) continue;
    ids.add(link.uid);
    out.push({ account, concurrent: true, link });
  }
  return out;
}

/**
 * Mục kiêm nhiệm trùng đúng đơn vị chính của tài khoản thì không ghi chú thêm.
 * Tài khoản ALL thuộc cơ cấu MIG: kiêm nhiệm sang công ty khác vẫn phải hiện.
 * Kinh doanh và Chi nhánh 1 dùng chung mã phòng nhưng là hai đơn vị khác nhau.
 */
export function isOwnPrimaryUnit(
  person: { entity?: string; departmentCode?: string; departmentName?: string },
  link: { entity: string; hostUnit: string }
): boolean {
  const home = person.entity === 'MVN' || person.entity === 'MSG' ? person.entity : 'MIG';
  if (person.entity === 'ALL') {
    if (link.entity !== 'MIG') return false;
  } else if (home !== link.entity) {
    return false;
  }
  if (!person.departmentCode) return false;
  const own = orgUnitOfAccount({
    entity: home,
    departmentCode: person.departmentCode as ERPDepartmentCode,
    departmentName: person.departmentName
  });
  return !!own && orgUnitFilterKey(link.entity, link.hostUnit) === own.id;
}

/** Nhãn ngắn cho giao diện: "kiêm nhiệm", "biệt phái", "điều chuyển". */
export function concurrentLabel(kind: Secondment['kind']): string {
  if (kind === 'BIET_PHAI') return 'biệt phái';
  if (kind === 'DIEU_CHUYEN') return 'điều chuyển';
  return 'kiêm nhiệm';
}
