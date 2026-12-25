/**
 * Cơ cấu tổ chức theo pháp nhân (MIG giai đoạn 1 từ 11/2026; MVN giữ cơ cấu cũ).
 *
 * Mỗi đơn vị tổ chức (phòng/ban/chi nhánh) gắn với một NHÓM QUYỀN có sẵn
 * (ERPDepartmentCode). Nhóm quyền là thứ firestore.rules kiểm tra, nên đợt 1 không
 * thêm mã mới: tên đơn vị được lưu vào `departmentName` của tài khoản, còn
 * `departmentCode` vẫn là nhóm quyền. Đơn vị chưa có nhóm quyền phù hợp
 * (Đầu tư) chưa gán được tài khoản. Trung tâm nghiên cứu PTSP có nhóm quyền riêng
 * TT_NC_PTSP từ 12/2026 (utils/ttptsp.ts).
 *
 * Nội dung khối, chức năng các đơn vị theo bảng "Chức năng - Nhiệm vụ phòng ban MVN - MIG"
 * bản V10.03 (11/2026). Các tổ của Phòng Kinh doanh và Chi nhánh 1 ở utils/orgTeams.ts.
 */
import type { ERPDepartmentCode } from '../types/erp';

export type OrgEntity = 'MIG' | 'MVN' | 'MSG';
export type OrgBlockId = 'TGD' | 'PTGD_1' | 'PTGD_2' | 'PTGD_3';

export interface OrgBlock {
  id: OrgBlockId;
  title: string;
  /** Người giữ chức (theo xác nhận của chủ dự án 19/11/2026). */
  lead: string;
  scope: string;
}

export interface OrgUnit {
  id: string;
  entity: OrgEntity;
  name: string;
  /** Nhóm quyền dùng cho đơn vị này. null: chưa có phân hệ, chưa gán tài khoản. */
  permissionDept: ERPDepartmentCode | null;
  /** Khối lãnh đạo phụ trách (chỉ MIG giai đoạn 1 có). */
  block?: OrgBlockId;
  duties: string;
  /** Chức danh lãnh đạo: người thuộc đơn vị này phụ trách khối nào. */
  leaderOf?: OrgBlockId;
  /** Tên cũ của đơn vị (để nhận ra tờ trình, hồ sơ lập trước khi đổi cơ cấu). */
  aliases?: string[];
  /** Đơn vị của cơ cấu cũ, chỉ giữ để hiển thị tài khoản chưa chuyển phòng. */
  legacy?: boolean;
  /** Đơn vị cũ đã được thay bằng đơn vị này (id): suy phòng nhận theo đơn vị mới. */
  replacedBy?: string;
  note?: string;
}

/** Ban lãnh đạo MIG giai đoạn 1 và các đơn vị từng người phụ trách. */
export const MIG_BLOCKS: OrgBlock[] = [
  {
    id: 'TGD',
    title: 'Tổng Giám đốc',
    lead: 'ThS. Sử Từ Tân',
    scope: 'Phát triển chính sách, chiến lược và danh mục sản phẩm; điều hành chung và phụ trách 3 Phó Tổng Giám đốc. Kiêm Trưởng phòng Quản lý sản xuất; cùng Phó Tổng Giám đốc 3 duyệt hồ sơ Quản lý sản xuất và Phòng Đầu tư.'
  },
  {
    id: 'PTGD_1',
    title: 'Phó Tổng Giám đốc 1 (Hành chính – Tài chính)',
    lead: 'Nguyễn Quang Huy',
    scope: 'Phụ trách Hành chính – Tài chính – Mua hàng: Văn phòng, Tài chính – Kế toán, Mua hàng (kiêm Trưởng phòng Mua hàng; đồng thời Phó Giám đốc MVN).'
  },
  {
    id: 'PTGD_2',
    title: 'Phó Tổng Giám đốc 2 (Kinh doanh)',
    lead: 'Lê Ngọc Hà',
    scope: 'Phụ trách phát triển thị trường, khách hàng và hoạt động kinh doanh (Khối Kinh doanh): Phòng Kinh doanh (kiêm Trưởng phòng) và Chi nhánh 1.'
  },
  {
    id: 'PTGD_3',
    title: 'Phó Tổng Giám đốc 3 (Kỹ thuật)',
    lead: 'Lê Minh Khánh',
    scope: 'Phụ trách kỹ thuật, quản lý sản xuất, phát triển sản phẩm và đầu tư: Ban Công nghệ (kiêm Trưởng Ban), Trung tâm nghiên cứu phát triển sản phẩm, Quản lý sản xuất, Đầu tư. Hồ sơ Quản lý sản xuất và Đầu tư: Tổng Giám đốc cũng duyệt được.'
  }
];

const MIG_UNITS: OrgUnit[] = [
  {
    id: 'mig-ban-tgd',
    entity: 'MIG',
    name: 'Ban Tổng Giám đốc',
    permissionDept: 'BAN_TONG_GIAM_DOC',
    block: 'TGD',
    duties: 'Thành viên Ban Tổng Giám đốc chưa gán chức danh cụ thể.',
    aliases: ['Ban Tổng Giám Đốc & Hội Đồng Cố Vấn']
  },
  {
    id: 'mig-tgd',
    entity: 'MIG',
    name: 'Tổng Giám đốc',
    permissionDept: 'BAN_TONG_GIAM_DOC',
    block: 'TGD',
    leaderOf: 'TGD',
    duties: 'Chính sách, chiến lược, danh mục sản phẩm; điều hành chung và phụ trách 3 Phó Tổng Giám đốc.'
  },
  {
    id: 'mig-ptgd-1',
    entity: 'MIG',
    name: 'Phó Tổng Giám đốc 1 (Hành chính – Tài chính)',
    permissionDept: 'BAN_TONG_GIAM_DOC',
    block: 'TGD',
    leaderOf: 'PTGD_1',
    duties: 'Phụ trách Văn phòng – Nhân sự, Tài chính – Kế toán, Mua hàng.'
  },
  {
    id: 'mig-ptgd-2',
    entity: 'MIG',
    name: 'Phó Tổng Giám đốc 2 (Kinh doanh)',
    permissionDept: 'BAN_TONG_GIAM_DOC',
    block: 'TGD',
    leaderOf: 'PTGD_2',
    duties: 'Phụ trách Khối Kinh doanh: Phòng Kinh doanh (kiêm Trưởng phòng) và Chi nhánh 1.'
  },
  {
    id: 'mig-ptgd-3',
    entity: 'MIG',
    name: 'Phó Tổng Giám đốc 3 (Kỹ thuật)',
    permissionDept: 'BAN_TONG_GIAM_DOC',
    block: 'TGD',
    leaderOf: 'PTGD_3',
    duties: 'Phụ trách Ban Công nghệ, Quản lý sản xuất, Đầu tư, Trung tâm nghiên cứu phát triển sản phẩm.'
  },
  {
    id: 'mig-van-phong-nhan-su',
    aliases: ['Phòng Hành Chính - Nhân Sự & Quản Lý Tài Sản', 'Hành chính nhân sự', 'P. Văn phòng', 'Phòng Văn phòng'],
    entity: 'MIG',
    name: 'Văn phòng – Nhân sự',
    permissionDept: 'PHONG_HANH_CHINH_NHAN_SU',
    block: 'PTGD_1',
    duties: 'Tham mưu quản trị hành chính, tổ chức bộ máy, nhân sự, pháp chế: văn thư, con dấu, cơ sở vật chất; tuyển dụng, hồ sơ nhân sự; tiền lương, chấm công, bảo hiểm, quan hệ lao động; pháp chế và kiểm soát nội bộ; đào tạo, KPI, văn hóa doanh nghiệp.'
  },
  {
    id: 'mig-tai-chinh-ke-toan',
    aliases: ['Phòng Tài Chính - Kế Toán', 'Tài chính', 'P. Tài chính - Kế toán'],
    entity: 'MIG',
    name: 'Tài chính – Kế toán',
    permissionDept: 'PHONG_TAI_CHINH_KE_TOAN',
    block: 'PTGD_1',
    duties: 'Kế hoạch tài chính, ngân sách, dòng tiền; hạch toán và báo cáo, thuế; giá thành sản xuất (PCB, PCBA, SMT); công nợ phải thu, phải trả; tiền, ngân hàng, thanh toán; tài sản, tồn kho kế toán; thẩm định tài chính hợp đồng; cổ phần, cổ đông, vốn điều lệ; kiểm toán.'
  },
  {
    id: 'mig-mua-hang',
    aliases: ['Phòng Mua Hàng, Gia Công & Kho Vận', 'P. Mua hàng', 'Phòng Mua hàng'],
    entity: 'MIG',
    name: 'Mua hàng',
    permissionDept: 'PHONG_MUA_HANG_KHO',
    block: 'PTGD_1',
    duties: 'Chuỗi cung ứng: quản lý nhà cung cấp, hợp đồng và PO; kế hoạch và thu mua linh kiện điện tử, vật tư SMT, máy móc thiết bị; xuất nhập khẩu, hải quan, vận chuyển và logistics; phối hợp kiểm soát chất lượng đầu vào, tồn kho, công nợ.',
    note: 'Xuất nhập khẩu và vận chuyển: Mua hàng và Tổ Xuất nhập khẩu và vận chuyển (Phòng Kinh doanh) đều làm.'
  },
  {
    id: 'mig-kinh-doanh',
    aliases: ['Phòng Kinh Doanh & Dự Án B2B', 'Phòng Kinh doanh', 'P. Kinh doanh', 'Phòng Sales and Marketing', 'Sales and Marketing'],
    entity: 'MIG',
    name: 'Kinh doanh',
    permissionDept: 'PHONG_KINH_DOANH',
    block: 'PTGD_2',
    duties: 'Phát triển kinh doanh, phát triển khách hàng, tham mưu; truyền thông – marketing chung cho Công ty; xuất nhập khẩu và vận chuyển cho toàn Công ty. Báo giá, hợp đồng, kênh phân phối; bảo hành và CSKH theo sản phẩm. Gồm 8 tổ.',
    note: 'Chuyển đổi từ Phòng Sales and Marketing (danh sách nhân sự mới có hiệu lực từ 12/2026).'
  },
  {
    id: 'mig-chi-nhanh-1',
    aliases: ['Chi nhánh số 1'],
    entity: 'MIG',
    name: 'Chi nhánh 1',
    permissionDept: 'PHONG_KINH_DOANH',
    block: 'PTGD_2',
    duties: 'Phân phối sản phẩm, dịch vụ ra thị trường trong nước, trọng tâm sản phẩm có vận hành dịch vụ và lắp đặt; kế hoạch bán hàng, kênh phân phối, đại lý; chăm sóc khách hàng; bảo hành và CSKH theo sản phẩm. Gồm 2 tổ.',
    note: 'Đợt 1 dùng chung nhóm quyền Kinh doanh; chưa tách dữ liệu riêng của chi nhánh.'
  },
  {
    id: 'mig-ban-cong-nghe',
    aliases: ['Khối Nghiên Cứu & Phát Triển (R&D - 6 Bộ phận)'],
    entity: 'MIG',
    name: 'Ban Công nghệ',
    permissionDept: 'KHOI_RD_CONG_NGHE',
    block: 'PTGD_3',
    duties: 'Khoa học, công nghệ, đổi mới sáng tạo, chuyển đổi số; chiến lược công nghệ, hệ thống test, hợp tác công nghệ, sở hữu trí tuệ; đánh giá khả thi kỹ thuật đơn hàng; thông tin kỹ thuật, BOM, tài liệu sản xuất, kế hoạch phát triển sản phẩm và tiêu chuẩn chất lượng; duyệt chuyển giai đoạn.'
  },
  {
    id: 'mig-ban-cong-nghe-chat-luong',
    aliases: ['Phòng Quản Lý Chất Lượng (QA / QC)'],
    entity: 'MIG',
    name: 'Ban Công nghệ – Kiểm tra chất lượng',
    permissionDept: 'PHONG_QA_QC',
    block: 'PTGD_3',
    duties: 'Kiểm tra chất lượng kỹ thuật, sản xuất, SMT, lắp ráp (thuộc Ban Công nghệ).'
  },
  {
    id: 'mig-quan-ly-san-xuat',
    aliases: ['Khối Sản Xuất Điện Tử & Nhà Máy SMT', 'P. QL Sản xuất', 'Phòng Quản lý sản xuất'],
    entity: 'MIG',
    name: 'Quản lý sản xuất',
    permissionDept: 'KHOI_SAN_XUAT_MES',
    block: 'PTGD_3',
    note: 'Phó TGĐ 3 và Tổng Giám đốc (kiêm Trưởng phòng) đều duyệt được hồ sơ của phòng (chủ repo chốt 18/12/2026).',
    duties: 'Quản lý sản xuất hàng loạt; quy hoạch nhà máy cho từng loại sản phẩm; báo giá sản xuất gửi Kinh doanh; kế hoạch và điều hành sản xuất (tiến độ, nhân lực, thiết bị); xử lý phát sinh; kiểm soát tồn kho NVL, bán thành phẩm, thành phẩm; đồng bộ kế hoạch xuất của các nhà máy.'
  },
  {
    id: 'mig-trung-tam-rd',
    entity: 'MIG',
    name: 'Trung tâm nghiên cứu phát triển sản phẩm',
    aliases: ['Trung tâm R&D sản phẩm', 'Phòng PTSP', 'Trung tâm Nghiên cứu PTSP'],
    permissionDept: 'TT_NC_PTSP',
    block: 'PTGD_3',
    duties: 'Định hướng nghiên cứu, phát triển sản phẩm, dịch vụ mới và cải tiến sản phẩm hiện có; chủ trì ý tưởng sản phẩm và đợt đánh giá đề xuất sản phẩm hằng quý; kế hoạch đề tài; thiết kế, chế tạo và thử nghiệm mẫu; quản lý thay đổi thiết kế; bàn giao Ban Công nghệ chuẩn hóa hồ sơ sản xuất; bảo mật và sở hữu trí tuệ kết quả nghiên cứu.',
    note: 'Nhóm quyền riêng TT_NC_PTSP (12/2026). Chức năng, nhiệm vụ: utils/ttptsp.ts.'
  },
  {
    // Tài khoản TT PTSP gán trước 12/2026 (nhóm quyền Ban Công nghệ). Giữ để vẫn hiện đúng tên đơn vị
    // cho tới khi quản trị chuyển sang nhóm quyền riêng ở phân hệ 20.
    id: 'mig-trung-tam-rd-cu',
    entity: 'MIG',
    name: 'Trung tâm nghiên cứu phát triển sản phẩm (nhóm quyền cũ)',
    aliases: ['Trung tâm nghiên cứu phát triển sản phẩm', 'Trung tâm R&D sản phẩm', 'Phòng PTSP', 'Trung tâm Nghiên cứu PTSP'],
    permissionDept: 'KHOI_RD_CONG_NGHE',
    block: 'PTGD_3',
    legacy: true,
    replacedBy: 'mig-trung-tam-rd',
    duties: 'Tài khoản Trung tâm gán khi còn dùng chung nhóm quyền Ban Công nghệ.',
    note: 'Chuyển tài khoản sang đơn vị "Trung tâm nghiên cứu phát triển sản phẩm" ở phân hệ 20.'
  },
  {
    id: 'mig-dau-tu',
    entity: 'MIG',
    name: 'Đầu tư',
    aliases: ['P. Đầu tư', 'Phòng Đầu tư'],
    permissionDept: null,
    block: 'PTGD_3',
    duties: 'Chiến lược, kế hoạch và danh mục đầu tư; lập, thẩm định, triển khai dự án đầu tư (nhà máy, mở rộng sản xuất, công nghệ); góp vốn, liên doanh, M&A, đầu tư tài chính; theo dõi hiệu quả, thoái vốn.',
    note: 'Phần mềm chưa có phân hệ Đầu tư nên chưa gán tài khoản vào đơn vị này. Phó TGĐ 3 và Tổng Giám đốc đều duyệt được hồ sơ của phòng (chủ repo chốt 18/12/2026).'
  },
  {
    id: 'mig-cskh-cu',
    aliases: ['Phòng Triển Khai Hiện Trường & Bảo Hành SLA'],
    entity: 'MIG',
    name: 'Bảo hành & CSKH (cơ cấu cũ)',
    permissionDept: 'PHONG_CSKH_BAO_HANH',
    legacy: true,
    duties: 'Cơ cấu mới giao bảo hành, CSKH cho Kinh doanh hoặc Chi nhánh 1 theo sản phẩm.'
  }
];

const MVN_UNITS: OrgUnit[] = [
  {
    id: 'mvn-ban-giam-doc',
    entity: 'MVN',
    name: 'Ban Giám đốc MVN',
    aliases: ['Ban Giám đốc', 'BGĐ'],
    permissionDept: 'BAN_TONG_GIAM_DOC',
    duties: 'Điều hành MVN.'
  },
  {
    id: 'mvn-hanh-chinh-tong-hop',
    entity: 'MVN',
    name: 'P. Hành chính – Tổng hợp',
    permissionDept: 'PHONG_HANH_CHINH_NHAN_SU',
    duties: 'Hành chính, tổ chức, tổng hợp hồ sơ cho Ban Giám đốc.'
  },
  {
    id: 'mvn-tai-chinh-ke-toan',
    entity: 'MVN',
    name: 'P. Tài chính – Kế toán',
    permissionDept: 'PHONG_TAI_CHINH_KE_TOAN',
    duties: 'Kế toán, tài chính, ngân hàng, chứng từ.'
  },
  {
    id: 'mvn-kh-sx-kd',
    entity: 'MVN',
    name: 'P. KH-SX-KD',
    permissionDept: 'PHONG_KINH_DOANH',
    duties: 'Khách hàng, báo giá, hợp đồng, kế hoạch và quản lý sản xuất, công nợ dự án.'
  },
  {
    id: 'mvn-mua-hang-xnk',
    entity: 'MVN',
    name: 'P. Mua hàng – XNK',
    permissionDept: 'PHONG_MUA_HANG_KHO',
    duties: 'Nhà cung cấp linh kiện, mua hàng, tồn kho, xuất nhập khẩu.'
  },
  {
    id: 'mvn-ky-thuat',
    entity: 'MVN',
    name: 'P. Kỹ thuật',
    permissionDept: 'KHOI_RD_CONG_NGHE',
    duties: 'Khả thi kỹ thuật, R&D theo đơn hàng, giám sát chất lượng, hệ thống CNTT.'
  },
  {
    id: 'mvn-ky-thuat-chat-luong',
    entity: 'MVN',
    name: 'P. Kỹ thuật – Chất lượng',
    permissionDept: 'PHONG_QA_QC',
    duties: 'Giám sát và đảm bảo chất lượng sản xuất.'
  },
  {
    id: 'mvn-cn-dong-nai',
    entity: 'MVN',
    name: 'CN. Đồng Nai',
    permissionDept: 'KHOI_SAN_XUAT_MES',
    duties: 'Tiếp nhận và sắp xếp sản xuất đơn hàng từ MVN, quản lý tồn kho.'
  },
  {
    id: 'mvn-cskh',
    entity: 'MVN',
    name: 'Bảo hành & CSKH',
    permissionDept: 'PHONG_CSKH_BAO_HANH',
    legacy: true,
    duties: 'Nhóm quyền cũ, giữ cho tài khoản chưa chuyển phòng.'
  }
];

/** MSG chưa có cơ cấu riêng được duyệt: dùng tên nhóm quyền chung. */
const MSG_UNITS: OrgUnit[] = [
  { id: 'msg-ban-giam-doc', entity: 'MSG', name: 'Ban Giám đốc MSG', aliases: ['Ban Giám đốc'], permissionDept: 'BAN_TONG_GIAM_DOC', duties: 'Điều hành MSG.' },
  { id: 'msg-hanh-chinh-nhan-su', entity: 'MSG', name: 'Hành chính – Nhân sự', permissionDept: 'PHONG_HANH_CHINH_NHAN_SU', duties: 'Hành chính, nhân sự.' },
  { id: 'msg-tai-chinh-ke-toan', entity: 'MSG', name: 'Tài chính – Kế toán', permissionDept: 'PHONG_TAI_CHINH_KE_TOAN', duties: 'Tài chính, kế toán.' },
  { id: 'msg-kinh-doanh', entity: 'MSG', name: 'Kinh doanh', permissionDept: 'PHONG_KINH_DOANH', duties: 'Kinh doanh.' },
  { id: 'msg-mua-hang', entity: 'MSG', name: 'Mua hàng & Kho', permissionDept: 'PHONG_MUA_HANG_KHO', duties: 'Mua hàng, kho.' },
  { id: 'msg-ky-thuat', entity: 'MSG', name: 'Kỹ thuật – R&D', permissionDept: 'KHOI_RD_CONG_NGHE', duties: 'Kỹ thuật.' },
  { id: 'msg-chat-luong', entity: 'MSG', name: 'Chất lượng (QA/QC)', permissionDept: 'PHONG_QA_QC', duties: 'Chất lượng.' },
  { id: 'msg-san-xuat', entity: 'MSG', name: 'Sản xuất', permissionDept: 'KHOI_SAN_XUAT_MES', duties: 'Sản xuất.' },
  { id: 'msg-cskh', entity: 'MSG', name: 'Bảo hành & CSKH', permissionDept: 'PHONG_CSKH_BAO_HANH', duties: 'Bảo hành, CSKH.' }
];

const UNITS: Record<OrgEntity, OrgUnit[]> = { MIG: MIG_UNITS, MVN: MVN_UNITS, MSG: MSG_UNITS };

/** Tài khoản `entity: 'ALL'` (lãnh đạo tập đoàn) thuộc cơ cấu MIG. */
export const orgEntityOf = (entity: string | undefined): OrgEntity =>
  entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';

export const orgUnitsFor = (entity: string | undefined): OrgUnit[] => UNITS[orgEntityOf(entity)];

/** Đơn vị gán được cho tài khoản: có nhóm quyền và không thuộc cơ cấu cũ. */
export const assignableOrgUnits = (entity: string | undefined): OrgUnit[] =>
  orgUnitsFor(entity).filter((u) => u.permissionDept !== null && !u.legacy);

const norm = (s: string | undefined): string =>
  (s || '').normalize('NFC').replace(/[-–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

export const findOrgUnitById = (id: string): OrgUnit | undefined =>
  [...MIG_UNITS, ...MVN_UNITS, ...MSG_UNITS].find((u) => u.id === id);

/** Đơn vị mặc định của một nhóm quyền trong pháp nhân (đơn vị đầu tiên dùng nhóm quyền đó). */
export const defaultOrgUnit = (
  entity: string | undefined,
  dept: ERPDepartmentCode
): OrgUnit | undefined => orgUnitsFor(entity).find((u) => u.permissionDept === dept);

/**
 * Đơn vị của một tài khoản: khớp theo tên đã lưu trong `departmentName` (và đúng nhóm quyền),
 * không khớp thì lấy đơn vị mặc định của nhóm quyền.
 */
export const orgUnitOfAccount = (account: {
  entity?: string;
  departmentCode: ERPDepartmentCode;
  departmentName?: string;
}): OrgUnit | undefined => {
  const units = orgUnitsFor(account.entity);
  const wanted = norm(account.departmentName);
  const sameGroup = units.filter((u) => u.permissionDept === account.departmentCode);
  // Tên chính trước, rồi tới tên gọi khác (tên cũ trước khi đổi), để đổi tên đơn vị không làm
  // tài khoản đang ghi tên cũ rơi về đơn vị mặc định của nhóm quyền.
  return (
    sameGroup.find((u) => norm(u.name) === wanted) ||
    (wanted ? sameGroup.find((u) => (u.aliases || []).some((a) => norm(a) === wanted)) : undefined) ||
    defaultOrgUnit(account.entity, account.departmentCode)
  );
};

/**
 * Khóa lọc phòng: tên mới, tên cũ và tên gọi khác của cùng một đơn vị về một mã.
 * Không khớp đơn vị nào thì giữ chuỗi đã chuẩn hóa, để hồ sơ cũ vẫn lọc được.
 */
export const orgUnitFilterKey = (entity: string | undefined, label: string | undefined): string => {
  const loose = (s: string | undefined) => norm(s).replace(/^(p|phong)\.?\s+/, '');
  const wanted = loose(label);
  if (!wanted) return '';
  const hit = orgUnitsFor(entity).find(
    (u) => loose(u.name) === wanted || (u.aliases || []).some((a) => loose(a) === wanted)
  );
  return hit?.id || wanted;
};

export const orgUnitFilterLabel = (entity: string | undefined, label: string | undefined): string => {
  const key = orgUnitFilterKey(entity, label);
  return findOrgUnitById(key)?.name || (label || '').trim();
};

/** Tên phòng ban hiển thị theo cơ cấu hiện hành của pháp nhân. */
export const orgUnitLabel = (account: {
  entity?: string;
  departmentCode: ERPDepartmentCode;
  departmentName?: string;
}): string => orgUnitOfAccount(account)?.name || account.departmentName || account.departmentCode;

/** Tên nhóm quyền theo cơ cấu MIG mới, liệt kê mọi đơn vị dùng chung nhóm quyền. */
export const permissionGroupLabel = (dept: ERPDepartmentCode, entity: string = 'MIG'): string => {
  const group = orgUnitsFor(entity).filter((u) => u.permissionDept === dept);
  // Đơn vị cũ chỉ dùng khi nhóm quyền không còn đơn vị hiện hành nào (như Bảo hành & CSKH).
  const current = group.filter((u) => !u.legacy);
  const names = (current.length > 0 ? current : group).map((u) => u.name);
  return names.length > 0 ? names.join(' • ') : dept;
};

export const unitsOfBlock = (block: OrgBlockId): OrgUnit[] =>
  MIG_UNITS.filter((u) => u.block === block && !u.legacy);

export const blockOfAccount = (account: {
  entity?: string;
  departmentCode: ERPDepartmentCode;
  departmentName?: string;
}): OrgBlock | undefined => {
  if (orgEntityOf(account.entity) !== 'MIG') return undefined;
  const unit = orgUnitOfAccount(account);
  return MIG_BLOCKS.find((b) => b.id === unit?.block);
};

/** Khối mà tài khoản này giữ chức lãnh đạo (TGĐ hoặc Phó TGĐ), nếu có. */
export const ledBlockOfAccount = (
  account: { entity?: string; departmentCode: ERPDepartmentCode; departmentName?: string } | null | undefined
): OrgBlockId | undefined => {
  if (!account || orgEntityOf(account.entity) !== 'MIG') return undefined;
  return orgUnitOfAccount(account)?.leaderOf;
};

/** Khối của một tên phòng MIG (tên mới hoặc tên cũ). */
export const blockOfDeptName = (name: string | undefined): OrgBlockId | undefined => {
  const wanted = norm(name);
  if (!wanted) return undefined;
  return MIG_UNITS.find(
    (u) => !u.leaderOf && (norm(u.name) === wanted || (u.aliases || []).some((a) => norm(a) === wanted))
  )?.block;
};

type AccountLike = {
  id: string;
  entity?: string;
  departmentCode: ERPDepartmentCode;
  departmentName?: string;
};

/**
 * Tờ trình có thuộc khối do `leader` phụ trách không. Chỉ để lọc danh sách cho gọn,
 * không phải kiểm soát quyền: quyền duyệt vẫn do firestore.rules quyết định.
 * Tổng Giám đốc phụ trách chung nên mọi tờ trình MIG đều thuộc phạm vi.
 */
export const approvalInLedBlock = (
  leader: AccountLike | null | undefined,
  approval: { entity?: string; dept?: string; requesterUid?: string; createdByUid?: string },
  accounts: AccountLike[]
): boolean => {
  const led = ledBlockOfAccount(leader);
  if (!led) return false;
  if (orgEntityOf(approval.entity) !== 'MIG') return false;
  if (led === 'TGD') return true;
  const requester = accounts.find(
    (a) => a.id === approval.requesterUid || a.id === approval.createdByUid
  );
  const block =
    (requester && orgEntityOf(requester.entity) === 'MIG' ? orgUnitOfAccount(requester)?.block : undefined) ||
    blockOfDeptName(approval.dept);
  return block === led;
};
