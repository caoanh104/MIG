/**
 * Phòng nhận của mục kiêm nhiệm / biệt phái / điều chuyển (mảng `secondments` trên erp_employees),
 * dùng chung cho máy chủ (nhóm chat phòng ban) và giao diện (src/utils/secondmentDept.ts).
 * Logic thuần, không gọi Firebase.
 *
 * Máy chủ chỉ tin mục ĐÃ XÁC NHẬN (confirmed = true, do Hành chính – Nhân sự lưu), đang hiệu lực.
 * Dữ liệu mẫu SECONDMENT_SEED (src/utils/personnelSecondment.ts) không bao giờ tới đây.
 *
 * Chỉ quyết định ai vào nhóm chat / danh sách theo phòng. Không cấp quyền thao tác nào khác.
 */

export const SECONDMENT_DEPT_CODES = [
  'BAN_TONG_GIAM_DOC',
  'PHONG_KINH_DOANH',
  'KHOI_RD_CONG_NGHE',
  'PHONG_TAI_CHINH_KE_TOAN',
  'KHOI_SAN_XUAT_MES',
  'PHONG_MUA_HANG_KHO',
  'PHONG_QA_QC',
  'PHONG_HANH_CHINH_NHAN_SU',
  'PHONG_CSKH_BAO_HANH',
  'TT_NC_PTSP',
] as const;

export type SecondmentDeptCode = (typeof SECONDMENT_DEPT_CODES)[number];

/** Một mục kiêm nhiệm tính vào tối đa ngần này phòng. */
export const MAX_HOST_DEPARTMENTS = 4;

export function isSecondmentDeptCode(v: unknown): v is SecondmentDeptCode {
  return typeof v === 'string' && (SECONDMENT_DEPT_CODES as readonly string[]).includes(v);
}

/** Lọc mã hợp lệ, bỏ trùng, giữ thứ tự, tối đa MAX_HOST_DEPARTMENTS. */
export function cleanHostDepartmentCodes(raw: unknown): SecondmentDeptCode[] {
  if (!Array.isArray(raw)) return [];
  const out: SecondmentDeptCode[] = [];
  for (const v of raw) {
    if (isSecondmentDeptCode(v) && !out.includes(v)) out.push(v);
    if (out.length >= MAX_HOST_DEPARTMENTS) break;
  }
  return out;
}

/** Bỏ dấu tiếng Việt, chữ thường, ký tự khác chữ/số thành dấu cách. */
export function foldVi(s: string | undefined): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Tên đơn vị để so: bỏ tiền tố "P."/"Phòng", bỏ đuôi tên pháp nhân. */
export function canonicalUnit(s: string | undefined): string {
  return foldVi(s).replace(/^(p|phong)\s+/, '').replace(/\s+(mig|mvn|msg)$/, '').trim();
}

export function hasPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

/**
 * Đơn vị gộp nhiều mảng: tính vào nhiều phòng. MVN "P. KH-SX-KD" (kế hoạch – sản xuất – kinh doanh)
 * tính vào cả Kinh doanh và Sản xuất (chủ repo chốt 17/12/2026).
 */
export const MULTI_DEPT_UNITS: ReadonlyArray<readonly [string, readonly SecondmentDeptCode[]]> = [
  ['kh sx kd', ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']],
];

/** Thứ tự ưu tiên: nhóm từ khóa cụ thể trước, chung chung sau. */
export const KEYWORD_PHASES: ReadonlyArray<ReadonlyArray<readonly [SecondmentDeptCode, readonly string[]]>> = [
  [
    ['PHONG_QA_QC', ['kiem tra chat luong', 'chat luong', 'qa qc', 'qa', 'qc']],
    ['PHONG_KINH_DOANH', ['kh sx kd']],
    ['PHONG_CSKH_BAO_HANH', ['cskh', 'cham soc khach hang', 'bao hanh']],
    // Trung tâm Nghiên cứu PTSP có nhóm quyền riêng từ 12/2026; xét trước từ khóa chung "nghien cuu phat trien".
    ['TT_NC_PTSP', ['trung tam nghien cuu', 'phat trien san pham', 'ptsp', 'trung tam r d']],
  ],
  [
    ['BAN_TONG_GIAM_DOC', ['ban tong giam doc', 'ban giam doc', 'tong giam doc', 'ban tgd', 'bgd', 'btgd']],
    ['PHONG_KINH_DOANH', ['kinh doanh', 'chi nhanh 1', 'chi nhanh so 1']],
    ['PHONG_MUA_HANG_KHO', ['mua hang', 'kho']],
    ['KHOI_SAN_XUAT_MES', ['quan ly san xuat', 'san xuat', 'qlsx', 'mes']],
    ['PHONG_TAI_CHINH_KE_TOAN', ['tai chinh', 'ke toan']],
    ['KHOI_RD_CONG_NGHE', ['ban cong nghe', 'cong nghe', 'r d', 'nghien cuu phat trien', 'ky thuat']],
    ['PHONG_HANH_CHINH_NHAN_SU', ['hanh chinh', 'nhan su', 'van phong', 'hcns']],
  ],
];

/** Đơn vị gộp (MULTI_DEPT_UNITS) thì trả các phòng của nó; không phải thì []. */
export function multiDeptCodesOf(hostUnit: string | undefined): SecondmentDeptCode[] {
  const unit = canonicalUnit(hostUnit);
  if (!unit) return [];
  for (const [phrase, codes] of MULTI_DEPT_UNITS) {
    if (hasPhrase(unit, phrase)) return [...codes];
  }
  return [];
}

/** Suy MỘT mã phòng theo từ khóa. Trong cùng một nhóm mà ra hai phòng khác nhau thì không đoán (''). */
export function keywordDeptCode(hostUnit: string | undefined): SecondmentDeptCode | '' {
  const unit = canonicalUnit(hostUnit);
  if (!unit) return '';
  for (const phase of KEYWORD_PHASES) {
    const hits = new Set<SecondmentDeptCode>();
    for (const [code, phrases] of phase) {
      if (phrases.some((p) => hasPhrase(unit, p))) hits.add(code);
    }
    if (hits.size === 1) return [...hits][0];
    if (hits.size > 1) return '';
  }
  return '';
}

/**
 * Suy phòng nhận ở máy chủ (chỉ cho mục cũ không ghi mã): đơn vị gộp, rồi từ khóa.
 * Không đọc cơ cấu tổ chức như giao diện, nên có thể trả [] ở chỗ giao diện suy ra được
 * (thận trọng hơn, không bao giờ suy ra phòng khác giao diện; có test đối chiếu).
 */
export function inferHostDeptCodesServer(hostUnit: string | undefined): SecondmentDeptCode[] {
  const multi = multiDeptCodesOf(hostUnit);
  if (multi.length) return multi;
  const one = keywordDeptCode(hostUnit);
  return one ? [one] : [];
}

/** Mục kiêm nhiệm rút gọn cho máy chủ. */
export interface ServerSecondment {
  id: string;
  hostEntity: 'MIG' | 'MVN' | 'MSG';
  hostUnit: string;
  /** Chức danh tại đơn vị nhận (quyết định quyền trưởng phòng kiêm nhiệm, extraDepartments.ts). */
  hostTitle?: string;
  /** undefined: không ghi; '' : đã chọn "không tính vào phòng nào". */
  hostDepartmentCode?: SecondmentDeptCode | '';
  /** Có mảng (kể cả rỗng) thì mảng thắng hostDepartmentCode. */
  hostDepartmentCodes?: SecondmentDeptCode[];
  status: 'ACTIVE' | 'ENDED';
  confirmed: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

/** Đọc mảng `secondments` của một tài liệu erp_employees; bỏ mục sai dạng. */
export function readServerSecondments(raw: unknown): ServerSecondment[] {
  if (!Array.isArray(raw)) return [];
  const out: ServerSecondment[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = str(r.id, 80);
    const from = str(r.effectiveFrom, 10);
    const hostEntity = r.hostEntity;
    if (!id || !DATE_RE.test(from)) continue;
    if (hostEntity !== 'MIG' && hostEntity !== 'MVN' && hostEntity !== 'MSG') continue;
    const to = str(r.effectiveTo, 10);
    const s: ServerSecondment = {
      id,
      hostEntity,
      hostUnit: str(r.hostUnit, 200),
      hostTitle: str(r.hostTitle, 200),
      status: r.status === 'ENDED' ? 'ENDED' : 'ACTIVE',
      confirmed: r.confirmed === true,
      effectiveFrom: from,
    };
    if (DATE_RE.test(to)) s.effectiveTo = to;
    if (r.hostDepartmentCode === '') s.hostDepartmentCode = '';
    else if (isSecondmentDeptCode(r.hostDepartmentCode)) s.hostDepartmentCode = r.hostDepartmentCode;
    if (Array.isArray(r.hostDepartmentCodes)) s.hostDepartmentCodes = cleanHostDepartmentCodes(r.hostDepartmentCodes);
    out.push(s);
  }
  return out;
}

/** Phòng nhận của một mục ở máy chủ: mảng ghi sẵn → mã đơn ghi sẵn → suy (thận trọng). */
export function serverHostDeptCodes(s: Pick<ServerSecondment, 'hostDepartmentCode' | 'hostDepartmentCodes' | 'hostUnit'>): SecondmentDeptCode[] {
  if (Array.isArray(s.hostDepartmentCodes)) return cleanHostDepartmentCodes(s.hostDepartmentCodes);
  if (s.hostDepartmentCode === '') return [];
  if (isSecondmentDeptCode(s.hostDepartmentCode)) return [s.hostDepartmentCode];
  return inferHostDeptCodesServer(s.hostUnit);
}

/** Đang hiệu lực vào ngày `on` (yyyy-mm-dd), giống isSecondmentActive ở giao diện. */
export function serverSecondmentActive(s: Pick<ServerSecondment, 'status' | 'effectiveFrom' | 'effectiveTo'>, on: string): boolean {
  if (s.status !== 'ACTIVE') return false;
  if (s.effectiveFrom > on) return false;
  if (s.effectiveTo && s.effectiveTo < on) return false;
  return true;
}

/** Ngày hôm nay theo giờ Việt Nam, yyyy-mm-dd. */
export function vnToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Hồ sơ erp_users mà một hồ sơ nhân sự (erp_employees) trỏ tới, giống resolveSecondmentAccount ở
 * giao diện nhưng KHÔNG khớp theo họ tên (quá rủi ro cho quyền đọc chat):
 * - `profileId` của hồ sơ nhân sự trỏ đúng một hồ sơ nhân viên (không phải khách, chưa xóa);
 * - nếu không, email của hồ sơ nhân sự khớp email chính / email phụ của ĐÚNG MỘT hồ sơ.
 */
export function pickEmployeeProfileId(input: {
  /** profileId ghi trên erp_employees ('' nếu không có). */
  profileId: string;
  /** Hồ sơ erp_users/{profileId} tồn tại, không phải CUSTOMER, chưa DELETED. */
  profileIdUsable: boolean;
  /** id các hồ sơ (không phải CUSTOMER, chưa DELETED) có email chính hoặc email phụ trùng email hồ sơ nhân sự. */
  emailMatches: readonly string[];
}): string | null {
  if (input.profileId && input.profileIdUsable) return input.profileId;
  const ids = Array.from(new Set(input.emailMatches.filter((v) => typeof v === 'string' && v !== '')));
  return ids.length === 1 ? ids[0] : null;
}

/** Hồ sơ được tính khi nối email (như lọc `staff` của resolveSecondmentAccount). */
export function profileLinkable(data: Record<string, unknown> | undefined | null): boolean {
  if (!data) return false;
  return data.accountKind !== 'CUSTOMER' && data.status !== 'DELETED';
}

/** Email (chữ thường) của hồ sơ nhân sự, '' nếu không hợp lệ. */
export function employeeEmail(data: Record<string, unknown> | undefined | null): string {
  const e = data ? str(data.email, 320).toLowerCase() : '';
  return e.includes('@') ? e : '';
}

/** Email chính + email phụ (chữ thường, bỏ trùng) của một hồ sơ erp_users. */
export function profileEmails(data: Record<string, unknown> | undefined | null): string[] {
  if (!data) return [];
  const list = [data.email, ...(Array.isArray(data.alternateEmails) ? data.alternateEmails : [])]
    .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : ''))
    .filter((v) => v.includes('@'));
  return Array.from(new Set(list));
}

/** Phần của hồ sơ nhân sự ảnh hưởng nhóm chat: đổi thứ khác thì trigger bỏ qua. */
export function employeeChatKey(data: Record<string, unknown> | undefined | null): string {
  if (!data) return '';
  return JSON.stringify({
    profileId: str(data.profileId, 200),
    email: employeeEmail(data),
    secondments: readServerSecondments(data.secondments),
  });
}
