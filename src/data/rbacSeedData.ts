import {
  ERPUserAccount,
  ERPDepartmentPermission,
  ERPLoginLog,
  ERPDepartmentCode,
  ERPApprovalRequest,
  ERPCmsPost
} from '../types/erp';
import { SUBSYSTEMS } from './migData';

export const ALL_SUBSYSTEM_CODES: string[] = SUBSYSTEMS.map((s) => s.code);

export const DEPARTMENT_DIRECTORY: Record<
  ERPDepartmentCode,
  { name: string; lead: string; badgeColor: string }
> = {
  BAN_TONG_GIAM_DOC: {
    name: 'Ban Tổng Giám Đốc & Hội Đồng Cố Vấn',
    lead: 'TS. Hà Trần Minh (Chủ tịch HĐ Cố vấn) • ThS. Sử Từ Tân (Tổng Giám đốc)',
    badgeColor: 'bg-red-100 text-red-800 border-red-200'
  },
  PHONG_KINH_DOANH: {
    name: 'Phòng Kinh Doanh & Dự Án B2B',
    lead: 'Nguyễn Văn Hải (Trưởng phòng KD)',
    badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200'
  },
  KHOI_RD_CONG_NGHE: {
    name: 'Khối Nghiên Cứu & Phát Triển (R&D - 6 Bộ phận)',
    lead: 'KS. Trần Đức Minh (Trưởng khối R&D)',
    badgeColor: 'bg-violet-100 text-violet-800 border-violet-200'
  },
  PHONG_TAI_CHINH_KE_TOAN: {
    name: 'Phòng Tài Chính - Kế Toán',
    lead: 'ThS. Nguyễn Quang Huy (Kế toán trưởng)',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200'
  },
  KHOI_SAN_XUAT_MES: {
    name: 'Khối Sản Xuất Điện Tử & Nhà Máy SMT',
    lead: 'KS. Lê Quang Hùng (Giám đốc Sản xuất)',
    badgeColor: 'bg-orange-100 text-orange-800 border-orange-200'
  },
  PHONG_MUA_HANG_KHO: {
    name: 'Phòng Mua Hàng, Gia Công & Kho Vận',
    lead: 'Phạm Thị Lan (Trưởng phòng Cung ứng)',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-200'
  },
  PHONG_QA_QC: {
    name: 'Phòng Quản Lý Chất Lượng (QA / QC)',
    lead: 'KS. Hoàng Minh Tuấn (Trưởng phòng QA/QC)',
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-200'
  },
  PHONG_HANH_CHINH_NHAN_SU: {
    name: 'Phòng Hành Chính - Nhân Sự & Quản Lý Tài Sản',
    lead: 'Vũ Thị Hương (Trưởng phòng HC-NS)',
    badgeColor: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200'
  },
  PHONG_CSKH_BAO_HANH: {
    name: 'Phòng Triển Khai Hiện Trường & Bảo Hành SLA',
    lead: 'KS. Lê Đức Thắng (Trưởng bộ phận Triển khai)',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-200'
  }
};

/**
 * Danh sách tài khoản được cấp quyền RBAC (Xác thực hoàn toàn qua Firebase Auth Google & Email,
 * tuyệt đối không lưu mật khẩu thô trong mã nguồn hoặc Firestore)
 */
export const INITIAL_USERS: ERPUserAccount[] = [
  // 1. QUẢN TRỊ VIÊN HỆ THỐNG
  {
    id: 'usr-supreme-admin',
    email: 'admin@mig.com.vn',
    username: 'admin',
    alternateEmails: [],
    fullName: 'Quản Trị Viên Hệ Thống',
    title: 'Quản Trị Hệ Thống & Phân Quyền Bảo Mật',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    departmentName: 'Ban Tổng Giám Đốc & Quản Trị Hệ Thống',
    role: 'SUPREME_ADMIN',
    entity: 'ALL',
    status: 'ACTIVE',
    customSubsystems: ALL_SUBSYSTEM_CODES,
    lastLoginAt: '29/10/2026 13:40',
    loginCount: 48,
    notes: 'Tài khoản Quản trị viên hệ thống — Xác thực qua Firebase Auth & điều phối toàn bộ phân hệ',
    updatedAt: '2026-10-29T13:40:00.000Z'
  },
  // 2. CHỦ TỊCH HỘI ĐỒNG CỐ VẤN - TS. HÀ TRẦN MINH
  {
    id: 'usr-supreme-hatranminh',
    email: 'hatranminh@mig.com.vn',
    username: 'hatranminh',
    alternateEmails: ['hatranminh@gmail.com', 'minh.hatran@mig.com.vn'],
    fullName: 'TS. Hà Trần Minh',
    title: 'Chủ Tịch Hội Đồng Cố Vấn / Ban Giám Đốc MIG',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    departmentName: 'Ban Tổng Giám Đốc & Hội Đồng Cố Vấn',
    role: 'DEPT_HEAD',
    entity: 'ALL',
    status: 'ACTIVE',
    customSubsystems: ALL_SUBSYSTEM_CODES,
    lastLoginAt: '29/10/2026 09:15',
    loginCount: 36,
    notes: 'Ban Giám đốc điều hành chiến lược, R&D, Công nghệ lõi và Tài chính MIG',
    updatedAt: '2026-10-29T09:15:00.000Z'
  },
  // 3. TỔNG GIÁM ĐỐC / ĐẠI DIỆN PHÁP LUẬT - ÔNG SỬ TỪ TÂN
  {
    id: 'usr-supreme-sututan',
    email: 'sututan@mig.com.vn',
    username: 'sututan',
    alternateEmails: ['sututan@gmail.com', 'tan.sutu@mig.com.vn'],
    fullName: 'ThS. Sử Từ Tân',
    title: 'Tổng Giám Đốc / Người Đại Diện Pháp Luật',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    departmentName: 'Ban Tổng Giám Đốc & Hội Đồng Cố Vấn',
    role: 'DEPT_HEAD',
    entity: 'ALL',
    status: 'ACTIVE',
    customSubsystems: ALL_SUBSYSTEM_CODES,
    lastLoginAt: '29/10/2026 10:05',
    loginCount: 42,
    notes: 'Tổng Giám đốc — Đại diện pháp luật ký số đóng dấu đỏ MIG, duyệt Hợp đồng, Thanh lý & Tài chính',
    updatedAt: '2026-10-29T10:05:00.000Z'
  },
  // 4. PHÒNG TÀI CHÍNH KẾ TOÁN
  {
    id: 'usr-dept-nguyenquanghuy',
    email: 'huy.nguyenquang@mig.com.vn',
    username: 'nguyenquanghuy',
    alternateEmails: ['nguyenquanghuy.mig@gmail.com'],
    fullName: 'ThS. Nguyễn Quang Huy',
    title: 'Kế Toán Trưởng / Giám Đốc Tài Chính',
    departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
    departmentName: 'Phòng Tài Chính - Kế Toán',
    role: 'DEPT_HEAD',
    entity: 'ALL',
    status: 'ACTIVE',
    lastLoginAt: '29/10/2026 08:45',
    loginCount: 28,
    notes: 'Quản lý Báo giá, Hợp đồng, Đề nghị thanh toán, Phiếu thu - Phiếu chi và Báo cáo tài chính',
    updatedAt: '2026-10-29T08:45:00.000Z'
  },
  // 5. PHÒNG KINH DOANH
  {
    id: 'usr-dept-nguyenvanhai',
    email: 'hai.nguyenvan@mig.com.vn',
    username: 'nguyenvanhai',
    alternateEmails: ['nguyenvanhai.mig@gmail.com'],
    fullName: 'Nguyễn Văn Hải',
    title: 'Trưởng Phòng Kinh Doanh B2B',
    departmentCode: 'PHONG_KINH_DOANH',
    departmentName: 'Phòng Kinh Doanh & Dự Án B2B',
    role: 'DEPT_HEAD',
    entity: 'MIG',
    status: 'ACTIVE',
    lastLoginAt: '29/10/2026 11:20',
    loginCount: 31,
    notes: 'Phụ trách CRM Khách hàng, Pipeline cơ hội, Báo giá và Hợp đồng kinh tế',
    updatedAt: '2026-10-29T11:20:00.000Z'
  },
  // 6. KHỐI R&D CÔNG NGHỆ
  {
    id: 'usr-dept-tranducminh',
    email: 'minh.tranduc@mig.com.vn',
    username: 'tranducminh',
    alternateEmails: ['tranducminh.mig@gmail.com'],
    fullName: 'KS. Trần Đức Minh',
    title: 'Trưởng Khối R&D Phần Cứng & NPI',
    departmentCode: 'KHOI_RD_CONG_NGHE',
    departmentName: 'Khối Nghiên Cứu & Phát Triển (R&D - 6 Bộ phận)',
    role: 'DEPT_HEAD',
    entity: 'MIG',
    status: 'ACTIVE',
    lastLoginAt: '28/10/2026 16:40',
    loginCount: 22,
    notes: 'Quản lý quy trình 8 giai đoạn NPI, BOM, Thiết bị đo kiểm R&D',
    updatedAt: '2026-10-28T16:40:00.000Z'
  },
  // 7. KHỐI SẢN XUẤT MES & NHÀ MÁY SMT
  {
    id: 'usr-dept-lequanghung',
    email: 'hung.lequang@mig.com.vn',
    username: 'lequanghung',
    alternateEmails: ['lequanghung.mig@gmail.com'],
    fullName: 'KS. Lê Quang Hùng',
    title: 'Giám Đốc Sản Xuất MES & Nhà Máy SMT',
    departmentCode: 'KHOI_SAN_XUAT_MES',
    departmentName: 'Khối Sản Xuất Điện Tử & Nhà Máy SMT',
    role: 'DEPT_HEAD',
    entity: 'MSG',
    status: 'ACTIVE',
    lastLoginAt: '28/10/2026 14:10',
    loginCount: 19,
    notes: 'Điều hành 23 dây chuyền SMT/FA, kế hoạch MRP và thực hiện sản xuất MES',
    updatedAt: '2026-10-28T14:10:00.000Z'
  },
  // 8. PHÒNG HÀNH CHÍNH NHÂN SỰ & TÀI SẢN QR
  {
    id: 'usr-dept-vuthihuong',
    email: 'huong.vuthi@mig.com.vn',
    username: 'vuthihuong',
    alternateEmails: ['vuthihuong.mig@gmail.com'],
    fullName: 'Vũ Thị Hương',
    title: 'Trưởng Phòng Hành Chính - Nhân Sự',
    departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
    departmentName: 'Phòng Hành Chính - Nhân Sự & Quản Lý Tài Sản',
    role: 'DEPT_HEAD',
    entity: 'ALL',
    status: 'ACTIVE',
    lastLoginAt: '29/10/2026 08:30',
    loginCount: 25,
    notes: 'Quản lý 109 nhân sự, cấp phát tài sản mã QR và biên bản bàn giao thiết bị',
    updatedAt: '2026-10-29T08:30:00.000Z'
  }
];

export const INITIAL_DEPT_PERMISSIONS: ERPDepartmentPermission[] = [
  {
    id: 'dept-perm-btgd',
    deptCode: 'BAN_TONG_GIAM_DOC',
    deptName: 'Ban Tổng Giám Đốc & Hội Đồng Cố Vấn',
    leadName: 'TS. Hà Trần Minh • ThS. Sử Từ Tân',
    description: 'Toàn quyền truy cập, điều hành, ký số đóng dấu đỏ, phê duyệt và cấp quyền trên cả 20 phân hệ.',
    allowedSubsystems: ALL_SUBSYSTEM_CODES,
    canView: true,
    canCreateEdit: true,
    canApprove: true,
    canSignSeal: true,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-kd',
    deptCode: 'PHONG_KINH_DOANH',
    deptName: 'Phòng Kinh Doanh & Dự Án B2B',
    leadName: 'Nguyễn Văn Hải',
    description: 'Quản lý trọn vẹn 11 phân hệ Kinh doanh (KD01-KD11), CRM Khách hàng, Pipeline, Báo giá, Hợp đồng, Bàn giao triển khai, Công nợ bán hàng, Chăm sóc tái ký và KPI.',
    allowedSubsystems: [
      '01_DIEU_HANH',
      '02_CMS',
      '04_CRM',
      '05_BAO_GIA_HOP_DONG',
      'KD01',
      'KD02',
      'KD03',
      'KD04',
      'KD05',
      'KD06',
      'KD07',
      'KD08',
      'KD09',
      'KD10',
      'KD11',
      '13_TRIEN_KHAI_DA',
      '14_DICH_VU_BAO_HANH',
      '18_HO_SO_NANG_LUC',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: false,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-rd',
    deptCode: 'KHOI_RD_CONG_NGHE',
    deptName: 'Khối Nghiên Cứu & Phát Triển (R&D - 6 Bộ phận)',
    leadName: 'KS. Trần Đức Minh',
    description: 'Quản lý quy trình 8 giai đoạn NPI, cấu hình BOM/Firmware, Khảo sát giải pháp (KD05), Bàn giao triển khai (KD07), Bảo hành kỹ thuật (KD11).',
    allowedSubsystems: [
      '01_DIEU_HANH',
      'KD04',
      'KD05',
      'KD07',
      'KD11',
      '06_RD_NPI',
      '07_SAN_PHAM_CAU_HINH',
      '12_CHAT_LUONG',
      '13_TRIEN_KHAI_DA',
      '17_TAI_SAN',
      '18_HO_SO_NANG_LUC',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: true,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-tckt',
    deptCode: 'PHONG_TAI_CHINH_KE_TOAN',
    deptName: 'Phòng Tài Chính - Kế Toán',
    leadName: 'ThS. Nguyễn Quang Huy',
    description: 'Quản lý Chính sách giá (KD04), Báo giá (KD05), Hợp đồng (KD06), Thanh toán & Công nợ bán hàng (KD08), Hoa hồng (KD10) và Tài chính.',
    allowedSubsystems: [
      '01_DIEU_HANH',
      '03_TO_CHUC',
      '05_BAO_GIA_HOP_DONG',
      'KD04',
      'KD05',
      'KD06',
      'KD08',
      'KD10',
      '08_MUA_HANG_GIA_CONG',
      '15_TAI_CHINH',
      '17_TAI_SAN',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: true,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-sx',
    deptCode: 'KHOI_SAN_XUAT_MES',
    deptName: 'Khối Sản Xuất Điện Tử & Nhà Máy SMT',
    leadName: 'KS. Lê Quang Hùng',
    description: 'Quản lý kế hoạch sản xuất MRP, thực hiện sản xuất 11 công đoạn MES, Kho Serial và Chất lượng.',
    allowedSubsystems: [
      '01_DIEU_HANH',
      '07_SAN_PHAM_CAU_HINH',
      '09_KHO_TRUY_XUAT',
      '10_KE_HOACH_SX',
      '11_THUC_HIEN_SX',
      '12_CHAT_LUONG',
      '17_TAI_SAN',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: true,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-mh',
    deptCode: 'PHONG_MUA_HANG_KHO',
    deptName: 'Phòng Mua Hàng, Gia Công & Kho Vận',
    leadName: 'Phạm Thị Lan',
    description: 'Quản lý mua hàng PO, gia công Sunhouse/Hòa An, quản lý kho linh kiện, truy xuất Serial và MRP.',
    allowedSubsystems: [
      '01_DIEU_HANH',
      '08_MUA_HANG_GIA_CONG',
      '09_KHO_TRUY_XUAT',
      '10_KE_HOACH_SX',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: false,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-qaqc',
    deptCode: 'PHONG_QA_QC',
    deptName: 'Phòng Quản Lý Chất Lượng (QA / QC)',
    leadName: 'KS. Hoàng Minh Tuấn',
    description: 'Kiểm soát IQC, IPQC, OQC, biên bản NCR, tỷ lệ FPY và chứng nhận hợp chuẩn/hợp quy.',
    allowedSubsystems: [
      '01_DIEU_HANH',
      '07_SAN_PHAM_CAU_HINH',
      '09_KHO_TRUY_XUAT',
      '11_THUC_HIEN_SX',
      '12_CHAT_LUONG',
      '18_HO_SO_NANG_LUC',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: true,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-hcns',
    deptCode: 'PHONG_HANH_CHINH_NHAN_SU',
    deptName: 'Phòng Hành Chính - Nhân Sự & Quản Lý Tài Sản',
    leadName: 'Vũ Thị Hương',
    description: 'Quản lý tổ chức pháp nhân, hồ sơ 109 nhân sự, cấp phát tài sản mã QR và hồ sơ năng lực.',
    allowedSubsystems: [
      '01_DIEU_HANH',
      '03_TO_CHUC',
      '16_NHAN_SU',
      '17_TAI_SAN',
      '18_HO_SO_NANG_LUC',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: false,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  },
  {
    id: 'dept-perm-cskh',
    deptCode: 'PHONG_CSKH_BAO_HANH',
    deptName: 'Phòng Triển Khai Hiện Trường & Bảo Hành SLA',
    leadName: 'KS. Lê Đức Thắng',
    description: 'Triển khai lắp đặt tại khách hàng, nghiệm thu kỹ thuật, tra cứu bảo hành theo Serial và xử lý SLA.',
    allowedSubsystems: [
      '01_DIEU_HANH',
      '09_KHO_TRUY_XUAT',
      '13_TRIEN_KHAI_DA',
      '14_DICH_VU_BAO_HANH',
      '19_CONG_VIEC_PHE_DUYET'
    ],
    canView: true,
    canCreateEdit: true,
    canApprove: false,
    canSignSeal: false,
    canExportPrint: true,
    updatedAt: '2026-10-29T08:00:00.000Z'
  }
];

export const INITIAL_LOGIN_LOGS: ERPLoginLog[] = [
  {
    id: 'log-init-01',
    email: 'huy.nguyenquang@mig.com.vn',
    fullName: 'ThS. Nguyễn Quang Huy (Giám đốc Tài chính)',
    role: 'DEPT_HEAD',
    departmentName: 'Phòng Tài Chính - Kế Toán',
    authMethod: 'Firebase Auth (Email & Password)',
    timestamp: '29/10/2026 13:40:12',
    status: 'SUCCESS'
  },
  {
    id: 'log-init-02',
    email: 'sututan@mig.com.vn',
    fullName: 'ThS. Sử Từ Tân',
    role: 'SUPREME_ADMIN',
    departmentName: 'Ban Tổng Giám Đốc & Quản Trị Tối Cao',
    authMethod: 'Firebase Auth (Google OAuth 2.0)',
    timestamp: '29/10/2026 10:05:44',
    status: 'SUCCESS'
  },
  {
    id: 'log-init-03',
    email: 'hatranminh@mig.com.vn',
    fullName: 'TS. Hà Trần Minh',
    role: 'SUPREME_ADMIN',
    departmentName: 'Ban Tổng Giám Đốc & Quản Trị Tối Cao',
    authMethod: 'Firebase Auth (Google OAuth 2.0)',
    timestamp: '29/10/2026 09:15:20',
    status: 'SUCCESS'
  },
  {
    id: 'log-init-04',
    email: 'hai.nguyenvan@mig.com.vn',
    fullName: 'Nguyễn Văn Hải',
    role: 'DEPT_HEAD',
    departmentName: 'Phòng Kinh Doanh & Dự Án B2B',
    authMethod: 'Firebase Auth (Google OAuth 2.0)',
    timestamp: '29/10/2026 08:50:05',
    status: 'SUCCESS'
  }
];

export const INITIAL_APPROVALS: ERPApprovalRequest[] = [
  {
    id: 'APR-2026-108',
    title: 'Phê duyệt BOM v2.4 & Gerber cho lô sản xuất MIG-SAFE-01 (500 bộ)',
    dept: 'R&D -> Ban Giám đốc',
    requester: 'KS. Trần Đức Minh',
    status: 'Chờ phê duyệt',
    createdAt: '28/10/2026',
    updatedAt: '2026-10-28T09:00:00.000Z'
  },
  {
    id: 'APR-2026-109',
    title: 'Đề nghị đặt mua linh kiện MCU STM32 & Module 4G Quectel (PO-2026-089)',
    dept: 'Mua hàng -> Tài chính -> BGĐ',
    requester: 'Phạm Thị Lan',
    status: 'Chờ phê duyệt',
    createdAt: '29/10/2026',
    updatedAt: '2026-10-29T10:00:00.000Z'
  },
  {
    id: 'APR-2026-105',
    title: 'Phê duyệt xuất xưởng lô 200 bộ Thiết bị giám sát Kho thông minh (OQC Pass)',
    dept: 'QA/QC -> Kho vận',
    requester: 'KS. Hoàng Minh Tuấn',
    status: 'Đã phê duyệt',
    approvedBy: 'ThS. Sử Từ Tân',
    approvedAt: '27/10/2026 15:30',
    createdAt: '27/10/2026',
    updatedAt: '2026-10-27T15:30:00.000Z'
  }
];

export const INITIAL_CMS_POSTS: ERPCmsPost[] = [
  {
    id: 'cms-post-01',
    title: 'MIG ra mắt thế hệ Thiết bị truyền tin cảnh báo sự cố PCCC chuẩn Nghị định 136/2020/NĐ-CP',
    cat: 'Tin công nghệ & Sản phẩm',
    status: 'Đã xuất bản',
    date: '15/10/2026',
    updatedAt: '2026-10-15T08:00:00.000Z'
  },
  {
    id: 'cms-post-02',
    title: 'Nhà máy Meritronics Sài Gòn vận hành đồng bộ 10 dây chuyền SMT và 13 dây chuyền lắp ráp FA',
    cat: 'Năng lực Sản xuất',
    status: 'Đã xuất bản',
    date: '02/10/2026',
    updatedAt: '2026-10-02T08:00:00.000Z'
  },
  {
    id: 'cms-post-03',
    title: 'Ứng dụng công nghệ Potting đổ keo chống ẩm IP67/IP68 cho mạch điện tử công nghiệp tại Việt Nam',
    cat: 'Góc chuyên gia R&D',
    status: 'Đã xuất bản',
    date: '20/09/2026',
    updatedAt: '2026-09-20T08:00:00.000Z'
  },
  {
    id: 'cms-post-04',
    title: 'Tuyển dụng Kỹ sư Thiết kế Mạch cứng (PCB/Altium) & Kỹ sư Nhúng Firmware Quý 4/2026',
    cat: 'Tuyển dụng',
    status: 'Bản nháp',
    date: '25/10/2026',
    updatedAt: '2026-10-25T08:00:00.000Z'
  }
];
