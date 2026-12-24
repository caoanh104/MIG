/**
 * Trung tâm Nghiên cứu phát triển sản phẩm (TT PTSP) của MIG, khối Phó Tổng Giám đốc 3.
 *
 * Từ 12/2026 Trung tâm có nhóm quyền riêng `TT_NC_PTSP` (trước đó dùng chung Ban Công nghệ).
 * Quyền phân hệ thật nằm ở erp_departments/dept-perm-ttptsp trên Firestore; bản dưới đây là
 * cấu hình mặc định để quản trị tạo bản ghi đó ở phân hệ 20.
 *
 * Trưởng Trung tâm là VAI TRÒ (tài khoản có role DEPT_HEAD trong nhóm quyền này), không ghi tên người.
 * Chức năng, nhiệm vụ theo bảng "Chức năng - Nhiệm vụ phòng ban MVN - MIG" (sheet "Cấu trúc phòng ban",
 * ô R16–R17, bản 18/12/2026). Danh sách nhiệm vụ là cấu hình: thêm/sửa ở mảng TTPTSP_DUTIES.
 *
 * Mọi kiểm tra ở đây chỉ để hiển thị nút / mục. Quyền thật nằm ở firestore.rules.
 */
import type { ERPDepartmentCode, ERPDepartmentPermission } from '../types/erp';
import { isDeptMember, isExtraDeptHead } from './extraDepartments';
import { orgUnitOfAccount } from './orgStructure';

export const TTPTSP_DEPT: ERPDepartmentCode = 'TT_NC_PTSP';
/** Đơn vị trong utils/orgStructure.ts. */
export const TTPTSP_UNIT_ID = 'mig-trung-tam-rd';
/** Tài khoản TT PTSP gán trước 12/2026, còn nằm trong nhóm quyền Ban Công nghệ. */
export const TTPTSP_LEGACY_UNIT_ID = 'mig-trung-tam-rd-cu';
export const TTPTSP_NAME = 'Trung tâm Nghiên cứu phát triển sản phẩm';
export const TTPTSP_SHORT = 'TT Nghiên cứu PTSP';
export const TTPTSP_HEAD_TITLE = 'Trưởng Trung tâm Nghiên cứu PTSP';

/** Chức năng, chép đúng ô R16 sheet "Cấu trúc phòng ban " (bản đã ban hành, anh Khánh xác nhận 18/12/2026). */
export const TTPTSP_FUNCTIONS: string[] = [
  'Tham mưu, đề xuất cho Ban Tổng Giám đốc về định hướng nghiên cứu, phát triển sản phẩm, dịch vụ mới.',
  'Tham mưu, đề xuất cho Ban Tổng Giám đốc về định hướng cải tiến phát triển sản phẩm, dịch vụ hiện có của Công ty.',
  'Đề xuất, tổ chức thực hiện và quản lý quá trình phát triển SP.'
];

/** Nhiệm vụ, chép đúng ô R17 sheet "Cấu trúc phòng ban ". Sheet này là chuẩn khi khác sheet "PKD updated V10.03". */
export const TTPTSP_DUTIES: string[] = [
  'Nghiên cứu xu hướng công nghệ, vật liệu và giải pháp kỹ thuật; phối hợp Phòng Kinh doanh xác định nhu cầu thị trường, khách hàng để đề xuất danh mục sản phẩm mới và các nội dung cải tiến sản phẩm.',
  'Phối hợp Ban Công nghệ và các đơn vị liên quan đánh giá tính khả thi của ý tưởng, khả năng đáp ứng yêu cầu kỹ thuật, giá thành mục tiêu và điều kiện sản xuất trước khi triển khai nghiên cứu.',
  'Lập kế hoạch thực hiện từng đề tài, dự án nghiên cứu; xác định mục tiêu, yêu cầu sản phẩm, tiến độ, nhân lực, kinh phí và kết quả cần đạt, trình cấp có thẩm quyền phê duyệt.',
  'Tổ chức nghiên cứu, thiết kế, lựa chọn giải pháp và chế tạo mẫu thử sản phẩm; quản lý các thay đổi thiết kế trong quá trình nghiên cứu, phát triển.',
  'Tổ chức thử nghiệm, đánh giá mẫu theo yêu cầu và tiêu chí được phê duyệt; phối hợp Ban Công nghệ kiểm tra mức độ đáp ứng về tính năng, chất lượng, độ tin cậy và an toàn; hoàn thiện thiết kế trên cơ sở kết quả đánh giá.',
  'Bàn giao kết quả nghiên cứu, thiết kế và mẫu thử cho Ban Công nghệ để chuẩn hóa, hoàn thiện hồ sơ kỹ thuật phục vụ sản xuất; phối hợp Phòng Quản lý sản xuất triển khai sản xuất thử, đánh giá và xử lý các vấn đề kỹ thuật phát sinh.',
  'Phối hợp Phòng Kinh doanh đánh giá khả năng thương mại hóa kết quả nghiên cứu; hỗ trợ giới thiệu, trình diễn sản phẩm và tiếp nhận phản hồi từ khách hàng, sản xuất để đề xuất cải tiến.',
  'Quản lý hồ sơ, dữ liệu, thiết kế và kết quả nghiên cứu; thực hiện bảo mật thông tin; phối hợp Ban Công nghệ đề xuất bảo hộ và khai thác tài sản sở hữu trí tuệ của Công ty.',
  'Theo dõi, kiểm soát tiến độ, kinh phí và chất lượng từng đề tài, dự án; báo cáo kết quả thực hiện, đề xuất điều chỉnh, tiếp tục hoặc dừng nghiên cứu khi cần thiết.'
];

/**
 * Phân vai theo 9 nhiệm vụ: nhiệm vụ nào làm ở đâu trên phần mềm. Cấu hình, sửa khi thêm màn hình.
 * Chỉ để hiển thị cạnh danh sách nhiệm vụ.
 */
export const TTPTSP_DUTY_WHERE: string[] = [
  'KD04/06: Danh mục ý tưởng sản phẩm (TT chủ trì) và đợt đánh giá đề xuất sản phẩm hằng quý.',
  'KD04/06: Sàng lọc, phạm vi nghiên cứu, kết luận nghiên cứu; 06: phiếu đánh giá khả thi kỹ thuật cùng Ban Công nghệ.',
  'KD04/06: Phương án kinh doanh (giá thành mục tiêu, kinh phí); trình Ban TGĐ qua đợt quý hoặc từng ý tưởng.',
  '06: Biên bản mốc duyệt thiết kế, mẫu; 07: thay đổi thiết kế (ECN).',
  '06: Biên bản mốc thử nghiệm (trial) cùng Ban Công nghệ.',
  '06: Mốc sản xuất hàng loạt; Chi nhánh 1: phiếu chuyển giao sản phẩm.',
  'Chi nhánh 1: phản hồi khách hàng, lộ trình cải tiến.',
  '21: Kiểm soát tài liệu (hồ sơ, thiết kế, kết quả nghiên cứu).',
  '06: Theo dõi đề tài, dự án và các mốc duyệt.'
];

/**
 * Quyền phân hệ mặc định của Trung tâm: 06 R&D/NPI (đề tài, mốc duyệt), KD04 (ý tưởng sản phẩm),
 * xem Chi nhánh 1 (sản phẩm chuyển giao, phản hồi khách), 07 cấu hình sản phẩm, điều hành (báo cáo),
 * hồ sơ năng lực, hộp phê duyệt và kiểm soát tài liệu (hồ sơ nghiên cứu).
 */
export const TTPTSP_DEFAULT_SUBSYSTEMS: string[] = [
  '01_DIEU_HANH',
  'KD04',
  'CN1',
  '06_RD_NPI',
  '07_SAN_PHAM_CAU_HINH',
  '18_HO_SO_NANG_LUC',
  '19_CONG_VIEC_PHE_DUYET',
  '21_KIEM_SOAT_TAI_LIEU'
];

export const TTPTSP_DEPT_PERMISSION_ID = 'dept-perm-ttptsp';

export const TTPTSP_DEPT_PERMISSION: ERPDepartmentPermission = {
  id: TTPTSP_DEPT_PERMISSION_ID,
  deptCode: TTPTSP_DEPT,
  deptName: 'Trung tâm nghiên cứu phát triển sản phẩm',
  leadName: 'Trưởng Trung tâm (gán ở phân hệ 20)',
  description:
    'Chủ trì ý tưởng sản phẩm tự phát triển (KD04) và đợt đánh giá đề xuất sản phẩm hằng quý; đề tài, mốc duyệt R&D/NPI (06); xem Chi nhánh 1 và báo cáo liên quan. Quyết định chủ trương do Ban Tổng Giám đốc.',
  allowedSubsystems: TTPTSP_DEFAULT_SUBSYSTEMS,
  canView: true,
  canCreateEdit: true,
  canApprove: false,
  canSignSeal: false,
  canExportPrint: true,
  updatedAt: '2026-12-18T08:00:00.000Z'
};

type Member = {
  entity?: string;
  departmentCode?: string;
  departmentName?: string;
  role?: string;
  status?: string;
  accountKind?: string;
  extraDeptUntil?: unknown;
  extraDeptHeadUntil?: unknown;
} | null | undefined;

const isActiveStaff = (user: Member): user is NonNullable<Member> =>
  !!user && user.status !== 'LOCKED' && user.status !== 'DELETED' && (!user.accountKind || user.accountKind === 'STAFF');

/** Tài khoản thuộc đơn vị TT (theo tên đã lưu), gồm tài khoản còn ở nhóm quyền cũ. */
function inTtptspUnit(user: NonNullable<Member>): boolean {
  if (!user.departmentCode) return false;
  const unit = orgUnitOfAccount({
    entity: user.entity,
    departmentCode: user.departmentCode as ERPDepartmentCode,
    departmentName: user.departmentName
  });
  return unit?.id === TTPTSP_UNIT_ID || unit?.id === TTPTSP_LEGACY_UNIT_ID;
}

/** Thành viên Trung tâm: nhóm quyền TT_NC_PTSP (chính hoặc kiêm nhiệm còn hạn), hoặc tài khoản cũ mang tên đơn vị TT. */
export function isTtptspMember(user: Member, nowMs: number = Date.now()): boolean {
  if (!isActiveStaff(user)) return false;
  return isDeptMember(user, TTPTSP_DEPT, nowMs) || inTtptspUnit(user);
}

/** Trưởng Trung tâm: Trưởng phòng của nhóm quyền TT_NC_PTSP (chính hoặc kiêm nhiệm), hoặc trưởng phòng ở tài khoản cũ mang tên TT. */
export function isTtptspHead(user: Member, nowMs: number = Date.now()): boolean {
  if (!isActiveStaff(user)) return false;
  if (user.role === 'DEPT_HEAD' && user.departmentCode === TTPTSP_DEPT) return true;
  if (isExtraDeptHead(user, TTPTSP_DEPT, nowMs)) return true;
  return user.role === 'DEPT_HEAD' && inTtptspUnit(user);
}

/** Khối kỹ thuật phát triển sản phẩm: Ban Công nghệ hoặc Trung tâm (phòng chính hoặc kiêm nhiệm còn hạn). */
export function isProductTechMember(user: Member, nowMs: number = Date.now()): boolean {
  if (!user) return false;
  return isDeptMember(user, 'KHOI_RD_CONG_NGHE', nowMs) || isDeptMember(user, TTPTSP_DEPT, nowMs);
}

/** Tài khoản đang hoạt động của Trung tâm (để biết đã gán người chưa). */
export function ttptspMembers<T extends NonNullable<Member>>(accounts: T[], nowMs: number = Date.now()): T[] {
  return accounts.filter((a) => isTtptspMember(a, nowMs));
}

/** Tài khoản TT còn ở nhóm quyền Ban Công nghệ: cần chuyển sang TT_NC_PTSP ở phân hệ 20. */
export function ttptspLegacyAccounts<T extends NonNullable<Member>>(accounts: T[]): T[] {
  return accounts.filter((a) => isActiveStaff(a) && a.departmentCode !== TTPTSP_DEPT && inTtptspUnit(a));
}

/**
 * Ai làm các bước của ý tưởng sản phẩm (sàng lọc → phương án, dừng) và lập đợt đánh giá quý:
 * thành viên Trung tâm, Ban Tổng Giám đốc, quản trị. Khi Trung tâm chưa có tài khoản nào đang hoạt động
 * thì tạm cho mọi nhân sự làm như trước, để việc không bị treo. Chỉ ở giao diện.
 */
export function canProcessIdea(user: Member, accounts: Array<NonNullable<Member>>, nowMs: number = Date.now()): boolean {
  if (!isActiveStaff(user)) return false;
  if (user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC') return true;
  if (isTtptspMember(user, nowMs)) return true;
  return ttptspMembers(accounts, nowMs).length === 0;
}

/**
 * Ai trình đợt đánh giá quý lên Ban TGĐ: Trưởng Trung tâm, Ban Tổng Giám đốc, quản trị. Chưa gán Trưởng
 * Trung tâm thì thành viên Trung tâm trình thay (hoặc mọi nhân sự khi Trung tâm chưa có ai).
 */
export function canSubmitReviewRound(user: Member, accounts: Array<NonNullable<Member>>, nowMs: number = Date.now()): boolean {
  if (!isActiveStaff(user)) return false;
  if (user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC') return true;
  if (isTtptspHead(user, nowMs)) return true;
  const hasHead = accounts.some((a) => isTtptspHead(a, nowMs));
  return !hasHead && canProcessIdea(user, accounts, nowMs);
}
