/**
 * Nhân sự điều chuyển, biệt phái, kiêm nhiệm giữa MIG, MVN và MSG.
 *
 * Nguyên tắc (dự thảo Quyết định Phòng Kinh doanh, mục 11.4):
 * - Người đứng đầu đơn vị quản lý chuyên môn giao đầu việc, đầu ra và lịch làm việc.
 * - Tỷ lệ phân bổ nguồn lực KHÔNG tự động đổi hợp đồng lao động hay lương.
 * - Công ty gốc (ký hợp đồng, trả lương) tách khỏi công ty - đơn vị đang làm việc.
 *
 * Lưu: mảng `secondments` ngay trên hồ sơ nhân sự `erp_employees` của công ty gốc
 * (rules hiện cho Hành chính – Nhân sự, Ban TGĐ, Tài chính – Kế toán, quản trị ghi;
 * giao diện chỉ mở cho Hành chính – Nhân sự, Ban TGĐ và quản trị). Không thêm
 * collection, không đổi firestore.rules. Không lưu lương, email hay số điện thoại.
 */
import type { ERPDepartmentCode, ERPEmployee, ERPUserAccount } from '../types/erp';
import { isAccountActive } from './dutyRoles';
import { cleanDepartmentCodes, isDepartmentCode, MAX_HOST_DEPARTMENTS } from './secondmentDept';

export type SecondmentEntity = 'MIG' | 'MVN' | 'MSG';
export type SecondmentKind = 'KIEM_NHIEM' | 'BIET_PHAI' | 'DIEU_CHUYEN';
export type SecondmentStatus = 'ACTIVE' | 'ENDED';

export const SECONDMENT_ENTITIES: readonly SecondmentEntity[] = ['MIG', 'MVN', 'MSG'];

export const SECONDMENT_KINDS: ReadonlyArray<{ id: SecondmentKind; label: string }> = [
  { id: 'KIEM_NHIEM', label: 'Kiêm nhiệm (giữ chức danh ở cả hai nơi)' },
  { id: 'BIET_PHAI', label: 'Biệt phái (có thời hạn)' },
  { id: 'DIEU_CHUYEN', label: 'Điều chuyển' }
];

export const SECONDMENT_PRINCIPLE =
  'Người đứng đầu đơn vị quản lý chuyên môn giao đầu việc, đầu ra và lịch làm việc. ' +
  'Tỷ lệ phân bổ nguồn lực không tự động làm thay đổi hợp đồng lao động hoặc tỷ lệ tiền lương.';

export interface Secondment {
  id: string;
  /** Họ tên người được kiêm nhiệm / điều chuyển. */
  personName: string;
  /** Mã hồ sơ erp_employees nếu có. */
  employeeId?: string;
  /** Công ty gốc: ký hợp đồng lao động và trả lương. Rỗng nếu chưa xác định. */
  homeEntity: SecondmentEntity | '';
  /** Công ty đang làm việc theo kiêm nhiệm / điều chuyển. */
  hostEntity: SecondmentEntity;
  /** Phòng, ban, chi nhánh tại đơn vị nhận. */
  hostUnit: string;
  /**
   * Nhóm quyền (mã phòng) của phòng nhận, dùng để đưa người kiêm nhiệm vào danh sách "theo phòng".
   * Thiếu trường (mục cũ): suy từ hostUnit (utils/secondmentDept.ts). '': đã chọn "không thuộc phòng nào".
   * Không cấp thêm quyền.
   */
  hostDepartmentCode?: ERPDepartmentCode | '';
  /**
   * Các phòng nhận (tối đa 4), ví dụ MVN "KH-SX-KD" tính vào cả Kinh doanh và Sản xuất. Có mảng (kể cả rỗng)
   * thì mảng thắng `hostDepartmentCode`; khi lưu, `hostDepartmentCode` = phòng đầu tiên cho bản cũ.
   * Chỉ ảnh hưởng danh sách theo phòng (mời họp) và nhóm chat phòng ban. Không cấp thêm quyền thao tác.
   */
  hostDepartmentCodes?: ERPDepartmentCode[];
  /** Chức danh tại đơn vị nhận, ghi đúng như quyết định / danh sách nhân sự. */
  hostTitle: string;
  kind: SecondmentKind;
  /** Tỷ lệ phân bổ nguồn lực, 1-100. Bỏ trống nếu không phân bổ theo tỷ lệ. */
  allocationPct?: number;
  /** yyyy-mm-dd */
  effectiveFrom: string;
  /** yyyy-mm-dd. Trống: chưa có thời hạn. */
  effectiveTo?: string;
  note?: string;
  status: SecondmentStatus;
  /** true: Hành chính – Nhân sự đã xác nhận. Mục dữ liệu mẫu luôn là false. */
  confirmed: boolean;
  /** Ai, lúc nào xác nhận (script scripts/confirm-secondment-seed.ts ghi; giao diện giữ nguyên khi sửa). */
  confirmedAt?: string;
  confirmedBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const MAX_SECONDMENTS_PER_PERSON = 10;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isEntity(v: unknown): v is SecondmentEntity {
  return v === 'MIG' || v === 'MVN' || v === 'MSG';
}

function isKind(v: unknown): v is SecondmentKind {
  return v === 'KIEM_NHIEM' || v === 'BIET_PHAI' || v === 'DIEU_CHUYEN';
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

/** Đọc mảng `secondments` từ tài liệu Firestore: bỏ mục sai dạng, cắt độ dài chuỗi. */
export function normalizeSecondments(raw: unknown): Secondment[] {
  if (!Array.isArray(raw)) return [];
  const out: Secondment[] = [];
  for (const item of raw.slice(0, MAX_SECONDMENTS_PER_PERSON * 2)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = text(r.id, 80);
    const personName = text(r.personName, 200);
    const hostUnit = text(r.hostUnit, 200);
    const hostTitle = text(r.hostTitle, 200);
    const from = text(r.effectiveFrom, 10);
    if (!id || !personName || !hostUnit || !hostTitle || !isEntity(r.hostEntity) || !DATE_RE.test(from)) continue;
    const to = text(r.effectiveTo, 10);
    const hostDept = r.hostDepartmentCode === '' ? '' : isDepartmentCode(r.hostDepartmentCode) ? r.hostDepartmentCode : undefined;
    const pct = typeof r.allocationPct === 'number' && r.allocationPct >= 1 && r.allocationPct <= 100 ? Math.round(r.allocationPct) : undefined;
    out.push({
      id,
      personName,
      employeeId: text(r.employeeId, 120) || undefined,
      homeEntity: isEntity(r.homeEntity) ? r.homeEntity : '',
      hostEntity: r.hostEntity,
      hostUnit,
      ...(hostDept !== undefined ? { hostDepartmentCode: hostDept } : {}),
      ...(Array.isArray(r.hostDepartmentCodes) ? { hostDepartmentCodes: cleanDepartmentCodes(r.hostDepartmentCodes) } : {}),
      hostTitle,
      kind: isKind(r.kind) ? r.kind : 'KIEM_NHIEM',
      allocationPct: pct,
      effectiveFrom: from,
      effectiveTo: DATE_RE.test(to) ? to : undefined,
      note: text(r.note, 500) || undefined,
      status: r.status === 'ENDED' ? 'ENDED' : 'ACTIVE',
      confirmed: r.confirmed === true,
      ...(text(r.confirmedAt, 40) ? { confirmedAt: text(r.confirmedAt, 40) } : {}),
      ...(text(r.confirmedBy, 120) ? { confirmedBy: text(r.confirmedBy, 120) } : {}),
      updatedAt: text(r.updatedAt, 40) || undefined,
      updatedBy: text(r.updatedBy, 120) || undefined
    });
  }
  return out;
}

/** Lỗi nhập liệu (tiếng Việt). Mảng rỗng: hợp lệ. */
export function validateSecondment(s: Secondment, others: Secondment[] = []): string[] {
  const errors: string[] = [];
  if (!s.personName.trim()) errors.push('Chưa chọn người.');
  if (!s.homeEntity) errors.push('Chưa chọn công ty gốc (nơi ký hợp đồng và trả lương).');
  if (!isEntity(s.hostEntity)) errors.push('Chưa chọn công ty đang làm việc.');
  if (s.homeEntity && s.homeEntity === s.hostEntity && s.kind !== 'KIEM_NHIEM') {
    errors.push('Điều chuyển, biệt phái phải sang công ty khác công ty gốc. Cùng công ty thì chọn kiêm nhiệm.');
  }
  if (!s.hostUnit.trim()) errors.push('Chưa ghi phòng ban tại đơn vị nhận.');
  if (s.hostDepartmentCode !== undefined && s.hostDepartmentCode !== '' && !isDepartmentCode(s.hostDepartmentCode)) {
    errors.push('Mã phòng nhận không hợp lệ.');
  }
  if (s.hostDepartmentCodes !== undefined) {
    const codes = s.hostDepartmentCodes;
    if (!Array.isArray(codes) || codes.some((c) => !isDepartmentCode(c))) errors.push('Mã phòng nhận không hợp lệ.');
    else if (new Set(codes).size !== codes.length) errors.push('Phòng nhận bị chọn trùng.');
    else if (codes.length > MAX_HOST_DEPARTMENTS) errors.push(`Một mục chỉ tính vào tối đa ${MAX_HOST_DEPARTMENTS} phòng.`);
  }
  if (!s.hostTitle.trim()) errors.push('Chưa ghi chức danh tại đơn vị nhận.');
  if (!DATE_RE.test(s.effectiveFrom)) errors.push('Ngày bắt đầu hiệu lực không hợp lệ.');
  if (s.effectiveTo && !DATE_RE.test(s.effectiveTo)) errors.push('Ngày kết thúc không hợp lệ.');
  if (s.effectiveTo && DATE_RE.test(s.effectiveFrom) && s.effectiveTo < s.effectiveFrom) {
    errors.push('Ngày kết thúc không được trước ngày bắt đầu.');
  }
  if (s.kind === 'BIET_PHAI' && !s.effectiveTo) errors.push('Biệt phái cần có ngày kết thúc dự kiến.');
  if (s.allocationPct !== undefined && !(Number.isInteger(s.allocationPct) && s.allocationPct >= 1 && s.allocationPct <= 100)) {
    errors.push('Tỷ lệ phân bổ phải là số nguyên từ 1 đến 100.');
  }
  const active = others.filter((o) => o.id !== s.id && o.status === 'ACTIVE');
  if (s.status === 'ACTIVE' && active.length >= MAX_SECONDMENTS_PER_PERSON) {
    errors.push(`Một người tối đa ${MAX_SECONDMENTS_PER_PERSON} mục đang hiệu lực.`);
  }
  if (s.status === 'ACTIVE' && s.allocationPct !== undefined) {
    const total = active.reduce((sum, o) => sum + (o.allocationPct || 0), 0) + s.allocationPct;
    if (total > 100) errors.push(`Tổng tỷ lệ phân bổ đang hiệu lực là ${total}%, vượt 100%.`);
  }
  return errors;
}

/** Còn hiệu lực vào ngày `on` (yyyy-mm-dd): chưa kết thúc, đã đến ngày bắt đầu, chưa quá ngày kết thúc. */
export function isSecondmentActive(s: Secondment, on: string): boolean {
  if (s.status !== 'ACTIVE') return false;
  if (s.effectiveFrom > on) return false;
  if (s.effectiveTo && s.effectiveTo < on) return false;
  return true;
}

/** Thêm mới hoặc thay thế theo id. Không sửa mảng gốc. */
export function upsertSecondment(list: Secondment[], next: Secondment, now: string, by: string): Secondment[] {
  const stamped = { ...next, updatedAt: now, updatedBy: by.slice(0, 120) };
  const exists = list.some((s) => s.id === next.id);
  return exists ? list.map((s) => (s.id === next.id ? stamped : s)) : [...list, stamped];
}

/** Kết thúc một mục: giữ lại lịch sử, đặt ngày kết thúc (không muộn hơn ngày bắt đầu). */
export function endSecondment(list: Secondment[], id: string, endDate: string, now: string, by: string): Secondment[] {
  return list.map((s) => {
    if (s.id !== id) return s;
    const to = endDate < s.effectiveFrom ? s.effectiveFrom : endDate;
    return { ...s, status: 'ENDED' as const, effectiveTo: to, updatedAt: now, updatedBy: by.slice(0, 120) };
  });
}

export function secondmentId(now = Date.now(), rand = Math.random()): string {
  return `sec-${now.toString(36)}-${Math.floor(rand * 1e6).toString(36)}`;
}

export function blankSecondment(id: string, today: string): Secondment {
  return {
    id,
    personName: '',
    homeEntity: '',
    hostEntity: 'MIG',
    hostUnit: '',
    hostTitle: '',
    kind: 'KIEM_NHIEM',
    effectiveFrom: today,
    status: 'ACTIVE',
    confirmed: false
  };
}

type Actor = Pick<ERPUserAccount, 'role' | 'departmentCode' | 'status' | 'entity'> | null | undefined;

/** Thêm / sửa / kết thúc: Hành chính – Nhân sự, Ban Tổng Giám đốc, quản trị tối cao. */
export function canManageSecondments(user: Actor): boolean {
  if (!user || !isAccountActive(user)) return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

export function entityLabel(e: SecondmentEntity | ''): string {
  return e || 'chưa xác định';
}

export function secondmentSummary(s: Secondment): string {
  const pct = s.allocationPct ? `, phân bổ ${s.allocationPct}%` : '';
  return `${s.hostTitle} (${s.hostUnit}, ${s.hostEntity})${pct}`;
}

export interface SecondmentRow extends Secondment {
  /** Dữ liệu cấu hình mẫu, chưa có trên hồ sơ nhân sự. */
  seed: boolean;
}

function normName(v: string): string {
  return v.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Họ tên để so: bỏ học hàm, học vị đứng đầu (tài khoản ghi "TS. Hà Trần Minh", danh sách kiêm nhiệm ghi "Hà Trần Minh"). */
export function normPersonName(v: string | undefined): string {
  return normName(v || '').replace(/^(?:(?:pgs|gs|ts|ths|ks|cn)\.\s*)+/, '');
}

/**
 * Dữ liệu cấu hình mẫu cho các trường hợp thấy trong danh sách nhân sự MIG – MVN (12/2026)
 * và sheet Phân công nhân sự do Văn phòng gửi. Chỉ tên, chức danh, đơn vị, tỷ trọng.
 * Công ty gốc (ký hợp đồng, trả lương) của người kiêm nhiệm tại MVN là MIG, đã chốt ngày 17/12/2026.
 * Hành chính – Nhân sự còn xác nhận tỷ lệ phân bổ và thời hạn. Ngày bắt đầu lấy theo ngày
 * danh sách có hiệu lực. Mục mẫu chưa xác nhận chỉ dùng cho danh sách hiển thị; nhóm chat,
 * extraDeptUntil và quyền giao việc chỉ nhận mục đã xác nhận trên hồ sơ nhân sự.
 */
const SEED_FROM = '2026-12-16';
const seed = (
  key: string,
  personName: string,
  homeEntity: SecondmentEntity | '',
  hostEntity: SecondmentEntity,
  hostUnit: string,
  hostDepartmentCode: ERPDepartmentCode | '',
  hostTitle: string,
  note: string,
  hostDepartmentCodes?: ERPDepartmentCode[],
  allocationPct?: number
): Secondment => ({
  id: `seed-${key}`,
  personName,
  homeEntity,
  hostEntity,
  hostUnit,
  hostDepartmentCode,
  ...(hostDepartmentCodes ? { hostDepartmentCodes } : {}),
  hostTitle,
  kind: 'KIEM_NHIEM',
  ...(allocationPct !== undefined ? { allocationPct } : {}),
  effectiveFrom: SEED_FROM,
  note: `${note} Công ty gốc MIG (đã chốt 17/12/2026). Cần Hành chính – Nhân sự xác nhận tỷ lệ phân bổ và thời hạn.`,
  status: 'ACTIVE',
  confirmed: false
});

export const SECONDMENT_SEED: readonly Secondment[] = [
  // Kiêm nhiệm tại MVN
  seed('huy-mvn', 'Nguyễn Quang Huy', 'MIG', 'MVN', 'Ban Giám đốc', 'BAN_TONG_GIAM_DOC', 'Phó Giám đốc',
    'MIG: Phó Tổng Giám đốc 1 phụ trách tài chính kiêm Trưởng phòng Mua hàng.'),
  // KH-SX-KD: tính vào cả Kinh doanh và Sản xuất (chủ repo chốt 17/12/2026).
  seed('hoang-khanh-tung-mvn', 'Hoàng Khánh Tùng', 'MIG', 'MVN', 'KH-SX-KD', 'PHONG_KINH_DOANH', 'Nhân viên',
    'MIG: Nhân viên Quản lý sản xuất. Tỷ trọng sheet Phân công nhân sự: 60% tại MVN.', ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'], 60),
  seed('huong-mvn', 'Hoàng Thị Hương', 'MIG', 'MVN', 'Tài chính – Kế toán', 'PHONG_TAI_CHINH_KE_TOAN', 'Trưởng phòng',
    'MIG: Kế toán trưởng.'),
  seed('ha-tran-minh-mvn', 'Hà Trần Minh', 'MIG', 'MVN', 'Ban Giám đốc', 'BAN_TONG_GIAM_DOC', 'Giám đốc',
    'MIG: Trưởng phòng Phòng đầu tư.'),
  seed('luc-thi-trang-mvn', 'Lục Thị Trang', 'MIG', 'MVN', 'Mua hàng – XNK', 'PHONG_MUA_HANG_KHO', 'Trưởng phòng',
    'MIG: Tổ trưởng Tổ Xuất nhập khẩu và vận chuyển (Phòng Kinh doanh).'),
  // Kiêm nhiệm trong cùng MIG (tài khoản ở Ban Tổng Giám đốc)
  seed('le-ngoc-ha-mig-kd', 'Lê Ngọc Hà', 'MIG', 'MIG', 'Kinh doanh', 'PHONG_KINH_DOANH', 'Trưởng phòng Kinh doanh',
    'MIG: Phó Tổng Giám đốc 2 phụ trách kinh doanh, kiêm Trưởng phòng Kinh doanh.'),
  seed('su-tu-tan-mig-qlsx', 'Sử Từ Tân', 'MIG', 'MIG', 'Quản lý sản xuất', 'KHOI_SAN_XUAT_MES', 'Trưởng phòng Quản lý sản xuất',
    'MIG: Tổng Giám đốc, kiêm Trưởng phòng Quản lý sản xuất.'),
  seed('huy-mig-mua-hang', 'Nguyễn Quang Huy', 'MIG', 'MIG', 'Mua hàng', 'PHONG_MUA_HANG_KHO', 'Trưởng phòng Mua hàng',
    'MIG: Phó Tổng Giám đốc 1 phụ trách tài chính, văn phòng, mua hàng, kiêm Trưởng phòng Mua hàng.'),
  seed('le-minh-khanh-mig-cong-nghe', 'Lê Minh Khánh', 'MIG', 'MIG', 'Ban Công nghệ', 'KHOI_RD_CONG_NGHE', 'Trưởng Ban Công nghệ',
    'MIG: Phó Tổng Giám đốc 3 phụ trách kỹ thuật, kiêm Trưởng Ban Công nghệ.'),
  // Sheet Phân công nhân sự (Linh, 12/2026): người có tỷ trọng ở đơn vị thứ hai. Phòng chính giữ trên tài khoản;
  // mục dưới đây là đơn vị kiêm nhiệm. Phòng Đầu tư chưa có nhóm quyền nên hostDepartmentCode để trống.
  seed('ha-tran-minh-mig-dau-tu', 'Hà Trần Minh', 'MIG', 'MIG', 'Đầu tư', '', 'Trưởng phòng Đầu tư',
    'MIG: Chủ tịch HĐQT / Giám đốc MVN, đứng đầu Phòng Đầu tư. Phần mềm chưa có nhóm quyền Đầu tư.'),
  seed('nguyen-duy-thanh-mig-dau-tu', 'Nguyễn Duy Thành', 'MIG', 'MIG', 'Đầu tư', '', 'Phó trưởng phòng Đầu tư',
    'MIG: Phó Chánh văn phòng (tỷ trọng Văn phòng 80%). Phòng Đầu tư chưa có nhóm quyền.', undefined, 20),
  seed('dao-thi-linh-mig-kd', 'Đào Thị Linh', 'MIG', 'MIG', 'Kinh doanh', 'PHONG_KINH_DOANH', 'Nhân viên',
    'MIG: Nhân viên Mua hàng (tỷ trọng Mua hàng 70%).', undefined, 30),
  seed('vo-quoc-tuan-mig-mh', 'Võ Quốc Tuấn', 'MIG', 'MIG', 'Mua hàng', 'PHONG_MUA_HANG_KHO', 'Nhân viên',
    'MIG: Nhân viên Ban Công nghệ (tỷ trọng Ban Công nghệ 70%).', undefined, 30),
  seed('nguyen-manh-tien-mig-mh', 'Nguyễn Mạnh Tiến', 'MIG', 'MIG', 'Mua hàng', 'PHONG_MUA_HANG_KHO', 'Nhân viên',
    'MIG: Nhân viên Ban Công nghệ (tỷ trọng Ban Công nghệ 80%).', undefined, 20),
  seed('tru-ngoc-an-mig-mh', 'Trừ Ngọc An', 'MIG', 'MIG', 'Mua hàng', 'PHONG_MUA_HANG_KHO', 'Nhân viên',
    'MIG: Nhân viên Quản lý sản xuất (tỷ trọng Quản lý sản xuất 80%).', undefined, 20),
  seed('mai-chi-thanh-mig-mh', 'Mai Chí Thanh', 'MIG', 'MIG', 'Mua hàng', 'PHONG_MUA_HANG_KHO', 'Nhân viên',
    'MIG: Nhân viên Quản lý sản xuất (tỷ trọng Quản lý sản xuất 80%).', undefined, 20),
  seed('nguyen-van-manh-mig-cn', 'Nguyễn Văn Mạnh', 'MIG', 'MIG', 'Ban Công nghệ', 'KHOI_RD_CONG_NGHE', 'Nhân viên',
    'MIG: Phó phòng Quản lý sản xuất (tỷ trọng Quản lý sản xuất 70%).', undefined, 30),
  seed('ha-minh-tung-mig-kd', 'Hà Minh Tùng', 'MIG', 'MIG', 'Kinh doanh', 'PHONG_KINH_DOANH', 'Phó phòng Kinh doanh',
    'MIG: Giám đốc Trung tâm nghiên cứu PTSP. Tỷ trọng Kinh doanh 30%.', undefined, 30),
  seed('hoang-khanh-tung-mig-tt', 'Hoàng Khánh Tùng', 'MIG', 'MIG', 'Trung tâm nghiên cứu phát triển sản phẩm', 'TT_NC_PTSP', 'Nhân viên',
    'MIG: Nhân viên Quản lý sản xuất (tỷ trọng 20%) kiêm Trung tâm nghiên cứu PTSP (20%).', undefined, 20)
];

/**
 * Gộp mục thật trên hồ sơ nhân sự với dữ liệu mẫu. Người nào đã có mục thật tại một đơn vị thì bỏ
 * mục mẫu của người đó tại đúng đơn vị ấy (Hành chính – Nhân sự đã nhập, không hiện trùng). Mục mẫu
 * tại đơn vị khác vẫn giữ (ví dụ Hoàng Khánh Tùng: MVN KH-SX-KD và Trung tâm nghiên cứu PTSP ở MIG).
 */
export function collectSecondments(employees: ReadonlyArray<Pick<ERPEmployee, 'id' | 'fullName' | 'entity' | 'secondments'>>): SecondmentRow[] {
  const real: SecondmentRow[] = [];
  for (const emp of employees) {
    for (const s of normalizeSecondments(emp.secondments)) {
      real.push({ ...s, employeeId: emp.id, homeEntity: s.homeEntity || emp.entity, seed: false });
    }
  }
  const key = (s: Pick<Secondment, 'personName' | 'hostEntity' | 'hostUnit'>) =>
    `${normPersonName(s.personName)}|${s.hostEntity}|${normName(s.hostUnit)}`;
  const covered = new Set(real.map(key));
  const seeds: SecondmentRow[] = SECONDMENT_SEED.filter((s) => !covered.has(key(s))).map((s) => ({ ...s, seed: true }));
  return [...real, ...seeds];
}

export function secondmentsOfPerson(rows: readonly SecondmentRow[], personName: string): SecondmentRow[] {
  const n = normPersonName(personName);
  return rows.filter((r) => normPersonName(r.personName) === n);
}

/** Mục đang hiệu lực làm việc tại một đơn vị (theo tên, không phân biệt hoa thường). */
export function secondedInto(rows: readonly SecondmentRow[], entity: SecondmentEntity, on: string): SecondmentRow[] {
  return rows.filter((r) => r.hostEntity === entity && isSecondmentActive(r, on));
}
