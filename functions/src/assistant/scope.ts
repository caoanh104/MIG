/**
 * Hồ sơ quyền người xem (ViewerScope) cho Trợ lý MIG.
 *
 * Hàm thuần, không đọc CSDL. Mô phỏng các quy tắc ĐỌC trong firestore.rules
 * cho đúng những collection trợ lý dùng. Chỗ nào rules có nhiều nhánh, ở đây
 * chọn nhánh hẹp hơn (không bao giờ rộng hơn rules):
 *   - Chỉ nhân sự nội bộ có hồ sơ erp_users ACTIVE, email đã xác minh,
 *     accountKind '' hoặc 'STAFF'. Không dựa vào /admins hay token một mình.
 *   - Giá vốn / biên lợi nhuận (erp_order_pnl, costLines/costTotal/marginPercent
 *     trên báo giá và tờ trình, costPrice) theo pnlReadOk và canViewCostAndProfit
 *     ở client, kể cả khi rules của collection gốc cho đọc rộng hơn.
 *
 * Với phòng nhiều người: quyền hiệu lực là GIAO quyền của mọi thành viên.
 * Một bản ghi chỉ được nói trong phòng khi mọi thành viên đều thấy đúng
 * cùng một nội dung (kể cả cùng các trường) như người hỏi.
 */

export const ROLE_ADMIN = 'SUPREME_ADMIN';
export const ROLE_HEAD = 'DEPT_HEAD';
export const DEPT_BOARD = 'BAN_TONG_GIAM_DOC';
export const DEPT_FINANCE = 'PHONG_TAI_CHINH_KE_TOAN';
export const DEPT_SALES = 'PHONG_KINH_DOANH';

/** Pháp nhân giả cho "nhân viên thấp nhất": chỉ khớp bản ghi entity ALL. */
export const NO_ENTITY = '__NONE__';

export type Doc = Record<string, unknown> & { id: string };

export interface ViewerScope {
  uid: string;
  profileId: string;
  /** Hồ sơ tìm qua erp_user_by_email (không có erp_users/{uid}). */
  linked: boolean;
  emailVerified: boolean;
  /** erp_users.email (chữ thường) trùng email Auth đã xác minh. */
  emailBound: boolean;
  active: boolean;
  accountKind: string;
  role: string;
  departmentCode: string;
  /** undefined: hồ sơ thiếu trường, rules coi là MIG. */
  entity: string | undefined;
  financeDuty: string;
  /** Token có admin=true hoặc role=SUPREME_ADMIN. */
  adminClaim: boolean;
  customSubsystems: string[];
  deptSubsystems: string[];
}

export interface ScopeInput {
  uid: string;
  authEmail: string;
  emailVerified: boolean;
  claims: Record<string, unknown>;
  profileId: string;
  linked: boolean;
  profile: Record<string, unknown> | null;
  /** erp_departments/{dept-perm-*}.allowedSubsystems của phòng trong hồ sơ. */
  deptAllowed: string[];
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** Giống subsystemDepartmentId trong rules. */
export function subsystemDepartmentId(code: string): string {
  const map: Record<string, string> = {
    BAN_TONG_GIAM_DOC: 'dept-perm-btgd',
    PHONG_KINH_DOANH: 'dept-perm-kd',
    KHOI_RD_CONG_NGHE: 'dept-perm-rd',
    PHONG_TAI_CHINH_KE_TOAN: 'dept-perm-tckt',
    KHOI_SAN_XUAT_MES: 'dept-perm-sx',
    PHONG_MUA_HANG_KHO: 'dept-perm-mh',
    PHONG_QA_QC: 'dept-perm-qaqc',
    PHONG_HANH_CHINH_NHAN_SU: 'dept-perm-hcns',
    PHONG_CSKH_BAO_HANH: 'dept-perm-cskh',
    TT_NC_PTSP: 'dept-perm-ttptsp',
  };
  return map[code] || '';
}

/** profileIsActive trong rules: thiếu status = ACTIVE. */
export function profileIsActive(profile: Record<string, unknown> | null | undefined): boolean {
  if (!profile) return false;
  const status = profile.status === undefined ? 'ACTIVE' : profile.status;
  return status === 'ACTIVE' && profile.authPasswordResetRequired !== true;
}

export function buildViewerScope(input: ScopeInput): ViewerScope {
  const p = input.profile;
  const claims = input.claims || {};
  const sessionOk = claims.passwordResetRequired !== true && claims.locked !== true;
  const profileEmail = str(p?.email).trim().toLowerCase();
  const authEmail = input.authEmail.trim().toLowerCase();
  return {
    uid: input.uid,
    profileId: input.profileId,
    linked: input.linked,
    emailVerified: input.emailVerified === true,
    emailBound: !!p && input.emailVerified === true && authEmail.includes('@') && profileEmail === authEmail,
    active: sessionOk && profileIsActive(p),
    accountKind: str(p?.accountKind),
    role: str(p?.role),
    departmentCode: str(p?.departmentCode),
    entity: p && typeof p.entity === 'string' ? p.entity : undefined,
    financeDuty: str(p?.financeDuty),
    adminClaim: claims.admin === true || claims.role === ROLE_ADMIN,
    customSubsystems: strList(p?.customSubsystems),
    deptSubsystems: input.deptAllowed.slice(),
  };
}

/**
 * "Nhân viên thấp nhất" cho phòng COMPANY: nhân sự nội bộ ACTIVE nhưng không có
 * phân hệ, không phải trưởng phòng, không thuộc pháp nhân nào. Chỉ thấy dữ liệu
 * mà mọi nhân sự đều xem được.
 */
export function lowestStaffScope(): ViewerScope {
  return {
    uid: '__lowest__',
    profileId: '__lowest__',
    linked: false,
    emailVerified: true,
    emailBound: true,
    active: true,
    accountKind: 'STAFF',
    role: 'STAFF',
    departmentCode: '',
    entity: NO_ENTITY,
    financeDuty: '',
    adminClaim: false,
    customSubsystems: [],
    deptSubsystems: [],
  };
}

function entityOf(data: Record<string, unknown>): string {
  return typeof data.entity === 'string' ? data.entity : 'MIG';
}

function profileEntity(s: ViewerScope): string {
  return s.entity === undefined ? 'MIG' : s.entity;
}

/** Nhân sự nội bộ được dùng trợ lý (hẹp hơn isInternalStaff). */
export function isInternalStaff(s: ViewerScope): boolean {
  return s.active && s.emailVerified && (s.accountKind === '' || s.accountKind === 'STAFF');
}

/** subsystemActor + subsystemActiveStaff + ràng buộc email của commercialVerifiedStaffSees. */
export function isCanonicalStaff(s: ViewerScope): boolean {
  return isInternalStaff(s) && s.emailBound;
}

/** subsystemCanonicalAdmin: token admin + hồ sơ uid SUPREME_ADMIN trùng email. */
export function isCanonicalAdmin(s: ViewerScope): boolean {
  return s.adminClaim && !s.linked && isCanonicalStaff(s) && s.role === ROLE_ADMIN;
}

export function isBroad(s: ViewerScope): boolean {
  return s.role === ROLE_ADMIN || s.departmentCode === DEPT_BOARD || s.entity === 'ALL';
}

export function profileSees(s: ViewerScope, data: Record<string, unknown>): boolean {
  return isBroad(s) || entityOf(data) === 'ALL' || profileEntity(s) === entityOf(data);
}

export function hasSubsystemGrant(s: ViewerScope, code: string): boolean {
  const accepted = code === 'KD08' ? ['KD08', '05_BAO_GIA_HOP_DONG'] : [code];
  return s.customSubsystems.some((c) => accepted.includes(c)) ||
    (subsystemDepartmentId(s.departmentCode) !== '' && s.deptSubsystems.some((c) => accepted.includes(c)));
}

// ---------- Quy tắc đọc theo collection ----------

/** erp_payments: subsystemCanReadDoc(data, 'KD08'). */
export function canReadPayment(s: ViewerScope, data: Record<string, unknown>): boolean {
  return isCanonicalAdmin(s) || (isCanonicalStaff(s) && profileSees(s, data) && hasSubsystemGrant(s, 'KD08'));
}

/** Có thể đọc ít nhất một phiếu thu (để báo "không có quyền" thay vì "không có dữ liệu"). */
export function mayReadPayments(s: ViewerScope): boolean {
  return isCanonicalAdmin(s) || (isCanonicalStaff(s) && hasSubsystemGrant(s, 'KD08'));
}

/** erp_contracts, erp_quotes: commercialVerifiedStaffSees. */
export function canReadCommercial(s: ViewerScope, data: Record<string, unknown>): boolean {
  return isCanonicalStaff(s) && profileSees(s, data);
}

/** erp_customers, erp_warranty_tickets: mayRead() && staffCanReadDoc(). */
export function canReadStaffDoc(s: ViewerScope, data: Record<string, unknown>): boolean {
  return isInternalStaff(s) && profileSees(s, data);
}

/** erp_leads: mayRead(). */
export function canReadLead(s: ViewerScope): boolean {
  return isInternalStaff(s);
}

function staffEntityValue(s: ViewerScope): string {
  return s.entity === 'MIG' || s.entity === 'MVN' || s.entity === 'MSG' ? s.entity : 'MIG';
}

export function isApprovalQueueReader(s: ViewerScope): boolean {
  return s.role === ROLE_ADMIN || s.role === ROLE_HEAD ||
    s.departmentCode === DEPT_BOARD || s.departmentCode === DEPT_FINANCE;
}

export function isApprovalParty(s: ViewerScope, data: Record<string, unknown>): boolean {
  const ids = [s.uid, s.profileId].filter(Boolean);
  return ids.includes(str(data.requesterUid)) || ids.includes(str(data.createdByUid));
}

/** erp_approvals: get. */
export function canReadApproval(s: ViewerScope, data: Record<string, unknown>): boolean {
  if (!isInternalStaff(s)) return false;
  return isApprovalParty(s, data) ||
    (isApprovalQueueReader(s) && (isBroad(s) || entityOf(data) === staffEntityValue(s))) ||
    strList(data.approverUids).includes(s.uid);
}

/**
 * Giá vốn và biên lợi nhuận: pnlReadOk (erp_order_pnl) và canViewCostAndProfit.
 * Pháp nhân so khớp chặt như pnlReadOk (không suy ra MIG cho hồ sơ người xem).
 */
export function canViewCost(s: ViewerScope, data: Record<string, unknown>): boolean {
  if (!isInternalStaff(s) || s.role === '') return false;
  const roleOk = s.role === ROLE_ADMIN || s.departmentCode === DEPT_BOARD ||
    s.departmentCode === DEPT_FINANCE || (s.role === ROLE_HEAD && s.departmentCode === DEPT_SALES);
  if (!roleOk) return false;
  return s.role === ROLE_ADMIN || isBroad(s) ||
    (typeof data.entity === 'string' && data.entity !== '' && data.entity === s.entity);
}

/** Có vai trò xem giá vốn ở ít nhất một pháp nhân. */
export function mayViewCost(s: ViewerScope): boolean {
  if (!isInternalStaff(s) || s.role === '') return false;
  return s.role === ROLE_ADMIN || s.departmentCode === DEPT_BOARD ||
    s.departmentCode === DEPT_FINANCE || (s.role === ROLE_HEAD && s.departmentCode === DEPT_SALES);
}

// ---------- Phòng và giao quyền ----------

export type RoomType = 'DM' | 'GROUP' | 'DEPT' | 'COMPANY' | 'AI';
export type Audience = 'ROOM' | 'PRIVATE';

/**
 * Tập hồ sơ quyền mà câu trả lời trong phòng phải thoả.
 * COMPANY: người hỏi và "nhân viên thấp nhất". Phòng khác: mọi thành viên.
 * Thành viên không dựng được hồ sơ (khóa, không phải nhân sự, không tìm thấy)
 * được coi là "nhân viên thấp nhất", không bị bỏ qua.
 */
export function roomScopes(
  type: RoomType,
  caller: ViewerScope,
  members: Array<ViewerScope | null>
): ViewerScope[] {
  if (type === 'COMPANY') return [caller, lowestStaffScope()];
  if (type === 'AI') return [caller];
  const out: ViewerScope[] = [caller];
  for (const member of members) {
    if (!member) out.push(lowestStaffScope());
    else if (member.uid !== caller.uid) out.push(isInternalStaff(member) ? member : lowestStaffScope());
  }
  return out;
}

/** Mọi hồ sơ trong tập đều thoả. */
export function everyone(scopes: ViewerScope[], test: (s: ViewerScope) => boolean): boolean {
  return scopes.every(test);
}

function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.keys(v).sort().reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = (v as Record<string, unknown>)[k];
        return acc;
      }, {});
    }
    return v;
  });
}

/**
 * render(scope, record) trả phần người đó được thấy, hoặc null nếu không thấy.
 * Kết quả ROOM khi mọi bản ghi người hỏi thấy cũng được mọi thành viên thấy
 * với đúng cùng nội dung; ngược lại PRIVATE.
 */
export function audienceFor<T>(
  records: T[],
  render: (s: ViewerScope, record: T) => unknown,
  caller: ViewerScope,
  room: ViewerScope[]
): Audience {
  for (const record of records) {
    const mine = render(caller, record);
    if (mine === null || mine === undefined) continue;
    const key = stable(mine);
    for (const s of room) {
      if (s === caller || s.uid === caller.uid) continue;
      const theirs = render(s, record);
      if (theirs === null || theirs === undefined || stable(theirs) !== key) return 'PRIVATE';
    }
  }
  return 'ROOM';
}

/** Tóm tắt không chứa số liệu, để ghi nhật ký. */
export function scopeSummary(s: ViewerScope): Record<string, string | boolean> {
  return {
    role: s.role,
    departmentCode: s.departmentCode,
    entity: s.entity ?? 'MIG',
    payments: mayReadPayments(s),
    cost: mayViewCost(s),
  };
}
