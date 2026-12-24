/**
 * Khối Kinh doanh MIG (Phòng Kinh doanh chuyển đổi từ Phòng Sales and Marketing): lãnh đạo, các tổ của Phòng Kinh doanh và Chi nhánh 1, 7 nhóm sản phẩm
 * và chế độ báo cáo tiến độ dự án MVN – MIG.
 *
 * Theo bảng "Chức năng - Nhiệm vụ phòng ban MVN - MIG", sheet "KHỐI KINH DOANH - V10.03"
 * (11/2026). Chỉ để hiển thị sơ đồ tổ chức; quyền truy cập vẫn theo nhóm quyền của đơn vị
 * (utils/orgStructure.ts) và firestore.rules.
 */

/** Id đơn vị trong utils/orgStructure.ts mà tổ trực thuộc. */
export type SalesUnitId = 'mig-kinh-doanh' | 'mig-chi-nhanh-1';

export interface UnitLeader {
  title: string;
  person: string;
  note?: string;
  /** Người mà chức danh này báo cáo công việc của đơn vị (chỉ hiển thị). */
  reportsTo?: string;
}

export interface OrgTeam {
  id: string;
  unitId: SalesUnitId;
  name: string;
  /** Nhóm sản phẩm (1–7) tổ phụ trách; không có khi tổ phục vụ chung toàn Công ty. */
  productGroup?: number;
  /** Ghi chú phạm vi khi không theo một nhóm sản phẩm (ví dụ: chung cho toàn Công ty). */
  scopeNote?: string;
  lead: string;
  duties: string;
}

export interface ProductGroup {
  /** Số nhóm theo bảng V10.02. Nhóm 3 có hai phần: trong nước và xuất khẩu. */
  no: number;
  name: string;
  teamId: string;
  owner: string;
  note?: string;
}

export interface ProgressReport {
  name: string;
  scope: string;
  owner: string;
  cutoff: string;
  meeting: string;
}

/**
 * Lãnh đạo từng đơn vị theo "Danh sách nhân sự MIG – MVN" (có hiệu lực từ 12/2026), cập nhật 18/12/2026
 * theo sheet "MIG-MVN" bản anh Khánh gửi và các quyết định bổ nhiệm 12/2026.
 * Chức danh ghi đúng như trong danh sách. Người kiêm nhiệm hoặc làm cho công ty khác
 * xem thêm utils/personnelSecondment.ts.
 */
export const UNIT_LEADERS: Record<string, UnitLeader[]> = {
  'mig-van-phong-nhan-su': [{ title: 'Phó Chánh văn phòng', person: 'Nguyễn Duy Thành' }],
  'mig-tai-chinh-ke-toan': [{ title: 'Kế toán trưởng', person: 'Hoàng Thị Hương', note: 'Đồng thời Trưởng phòng Tài chính – Kế toán MVN' }],
  'mig-mua-hang': [
    { title: 'Trưởng phòng Mua hàng', person: 'Nguyễn Quang Huy', note: 'Phó Tổng Giám đốc 1 kiêm nhiệm' },
    { title: 'Phó phòng Mua hàng', person: 'Nguyễn Thị Thu Hằng' }
  ],
  'mig-kinh-doanh': [
    {
      title: 'Trưởng phòng',
      person: 'Lê Ngọc Hà',
      note: 'Phó TGĐ 2 phụ trách kinh doanh kiêm nhiệm đến khi bổ nhiệm Trưởng phòng chuyên trách'
    },
    { title: 'Phó phòng Kinh doanh', person: 'Trần Khánh Linh', note: 'Phó phòng phụ trách' }
  ],
  'mig-chi-nhanh-1': [{ title: 'Giám đốc Chi nhánh số 1', person: 'Trần Huy Đam' }],
  'mig-ban-cong-nghe': [
    { title: 'Trưởng Ban Công nghệ', person: 'Lê Minh Khánh', note: 'Phó Tổng Giám đốc 3 (Kỹ thuật) kiêm nhiệm' },
    { title: 'Phó Ban Công nghệ', person: 'Lê Ngọc Hoàng' }
  ],
  // Chủ repo chốt 18/12/2026: anh Khánh giữ phòng chính Ban Công nghệ, kiêm Trưởng Trung tâm (người phụ trách);
  // anh Tùng là Giám đốc Trung tâm, báo cáo công việc Trung tâm cho anh Khánh. Chỉ hiển thị: quyền theo tài khoản
  // (utils/ttptsp.ts isTtptspHead: Trưởng phòng TT_NC_PTSP hoặc kiêm nhiệm chức danh trưởng).
  'mig-trung-tam-rd': [
    { title: 'Trưởng Trung tâm (phụ trách)', person: 'Lê Minh Khánh', note: 'Phó TGĐ Kỹ thuật, Trưởng Ban Công nghệ kiêm nhiệm' },
    { title: 'Giám đốc Trung tâm nghiên cứu PTSP', person: 'Hà Minh Tùng', note: 'Phụ trách cải tiến sản phẩm', reportsTo: 'Lê Minh Khánh' }
  ],
  'mig-quan-ly-san-xuat': [
    { title: 'Trưởng phòng QLSX', person: 'Sử Từ Tân', note: 'Tổng Giám đốc kiêm nhiệm' },
    { title: 'Phó phòng QLSX', person: 'Nguyễn Văn Mạnh' }
  ],
  'mig-dau-tu': [
    { title: 'Trưởng phòng', person: 'Hà Trần Minh', note: 'Kiêm nhiệm; đồng thời Giám đốc MVN' },
    { title: 'Phó Trưởng phòng Đầu tư', person: 'Nguyễn Duy Thành', note: 'Kiêm nhiệm, đồng thời Phó Chánh văn phòng' }
  ]
};

export const ORG_TEAMS: OrgTeam[] = [
  {
    id: 'pkd-dich-vu-nghien-cuu',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Dịch vụ nghiên cứu',
    productGroup: 1,
    lead: 'Trần Khánh Linh (Phó phòng kiêm tổ trưởng)',
    duties: 'Nghiên cứu khoa học, dịch vụ nghiên cứu khoa học, giải pháp IoT ngành điện; các hoạt động có hợp đồng, từ nghiên cứu cơ bản đến hình thành sản phẩm.'
  },
  {
    id: 'pkd-thuong-mai-quoc-te',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Thương mại quốc tế',
    productGroup: 3,
    scopeNote: 'Xuất khẩu các nhóm sản phẩm',
    lead: 'Hà Minh Tùng (Giám đốc Trung tâm nghiên cứu PTSP, phụ trách tổ; cần xác nhận người làm tổ trưởng)',
    duties: 'Xuất khẩu, thương mại quốc tế, thương mại điện tử trên sàn quốc tế như Amazon (Smarthome, đèn LED xuất khẩu); phối hợp Tổ Truyền thông – Marketing về nội dung, quảng cáo trên sàn.'
  },
  {
    id: 'pkd-san-pham-iot',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Sản phẩm IoT',
    productGroup: 4,
    lead: 'Lê Ngọc Hà phụ trách (đề xuất bổ nhiệm tổ trưởng)',
    duties: 'Phát triển, sản xuất và kinh doanh các sản phẩm IoT, không gồm IoT ngành điện (thuộc Tổ Dịch vụ nghiên cứu).'
  },
  {
    id: 'pkd-che-tao-gia-cong',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Chế tạo, gia công, sản xuất',
    productGroup: 5,
    lead: 'Trần Khánh Linh (Phó phòng kiêm tổ trưởng); Hà Trần Minh chỉ đạo trực tiếp; Lê Ngọc Hà tiếp quản dần đến hết năm 2027',
    duties: 'Gia công, sản xuất EMS/OEM/ODM: phân tích yêu cầu gia công, lấy báo giá đầu vào, tính giá gia công – sản xuất, điều phối đơn hàng với nhà máy, theo dõi giao hàng, công nợ.'
  },
  {
    id: 'pkd-cong-nghe-ban-dan',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Công nghệ bán dẫn',
    productGroup: 6,
    lead: 'Lê Ngọc Hà (Trưởng phòng kiêm tổ trưởng đến khi có sản phẩm và người chuyên trách)',
    duties: 'Phát triển kinh doanh công nghệ bán dẫn, liên doanh, liên kết vi mạch; tìm kiếm đối tác, sản phẩm và nhân sự chuyên trách.'
  },
  {
    id: 'pkd-giai-phap-tu-dong-hoa',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Giải pháp tự động hóa',
    productGroup: 7,
    lead: 'Trần Khánh Linh (Phó phòng kiêm tổ trưởng)',
    duties: 'Sản xuất, cung cấp giải pháp tự động hóa cho Softshox, Công an nhân dân, Quân đội nhân dân.'
  },
  {
    id: 'pkd-truyen-thong-marketing',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Truyền thông – Marketing',
    scopeNote: 'Chung cho toàn Công ty',
    lead: 'Lê Ngọc Hà phụ trách; Hoàng Quỳnh Anh phụ trách nội dung, truyền thông chung',
    duties: 'Định vị thương hiệu Công ty; truyền thông – marketing cho từng sản phẩm, nhóm sản phẩm; điều phối kênh bán lẻ Amazon phối hợp Tổ Thương mại quốc tế. Cần bổ sung nhân sự Social Media Marketing.'
  },
  {
    id: 'pkd-xnk-van-chuyen',
    unitId: 'mig-kinh-doanh',
    name: 'Tổ Xuất nhập khẩu và vận chuyển',
    scopeNote: 'Chung cho toàn Công ty',
    lead: 'Lục Thị Trang (tổ trưởng; Trưởng phòng Mua hàng – XNK của MVN, xem mục điều chuyển/kiêm nhiệm); Lê Ngọc Hà phụ trách quản lý',
    duties: 'Nghiệp vụ xuất nhập khẩu, hải quan và vận chuyển, giao nhận, làm cùng Phòng Mua hàng. Nhận 2 nhân sự chuyên trách từ Phòng Mua hàng (1 XNK, 1 vận chuyển).'
  },
  {
    id: 'cn1-gps-smart',
    unitId: 'mig-chi-nhanh-1',
    name: 'Tổ GPS Smart',
    productGroup: 2,
    lead: 'Trần Huy Đam (Giám đốc Chi nhánh số 1, phụ trách)',
    duties: 'Kinh doanh, triển khai lắp đặt, vận hành sản phẩm GPS – Smart: định vị C8i, M6i, Dashcam, OBD, nền tảng MIG Smart, Trip Tracking, dịch vụ gia hạn; dự án Suriname (NFC).'
  },
  {
    id: 'cn1-smarthome-trong-nuoc',
    unitId: 'mig-chi-nhanh-1',
    name: 'Tổ SmartHome trong nước',
    productGroup: 3,
    lead: 'Lê Ngọc Hà phụ trách (sau tuyển tổ trưởng kiêm trợ lý Phó TGĐ Kinh doanh)',
    duties: 'Kinh doanh Smarthome MIG KONIGIN trong nước (bếp từ, hút mùi, quạt thông minh…), gồm đèn LED bán trong nước dòng giá rẻ.'
  }
];

export const PRODUCT_GROUPS: ProductGroup[] = [
  { no: 1, name: 'Dịch vụ nghiên cứu (gồm giải pháp IoT ngành điện)', teamId: 'pkd-dich-vu-nghien-cuu', owner: 'Trần Khánh Linh', note: 'Hoạt động có hợp đồng nghiên cứu cơ bản hoặc hình thành sản phẩm' },
  { no: 2, name: 'GPS – Smart', teamId: 'cn1-gps-smart', owner: 'Trần Huy Đam', note: 'C8i, M6i, Dashcam, OBD, MIG Smart' },
  { no: 3, name: 'Smarthome – trong nước (gồm đèn LED giá rẻ)', teamId: 'cn1-smarthome-trong-nuoc', owner: 'Lê Ngọc Hà', note: 'Đồ gia dụng Smarthome' },
  { no: 3, name: 'Smarthome – xuất khẩu, TMĐT quốc tế (đèn LED pin cảm ứng)', teamId: 'pkd-thuong-mai-quoc-te', owner: 'Hà Minh Tùng', note: 'Amazon, đối tác quốc tế' },
  { no: 4, name: 'Các sản phẩm IoT khác (không gồm IoT ngành điện)', teamId: 'pkd-san-pham-iot', owner: 'Lê Ngọc Hà', note: 'Phụ trách đến khi có nhân sự; đề xuất bổ nhiệm tổ trưởng' },
  { no: 5, name: 'Chế tạo, gia công, sản xuất', teamId: 'pkd-che-tao-gia-cong', owner: 'Trần Khánh Linh; Hà Trần Minh chỉ đạo', note: 'Lê Ngọc Hà tiếp quản dần đến hết 2027' },
  { no: 6, name: 'Công nghệ bán dẫn', teamId: 'pkd-cong-nghe-ban-dan', owner: 'Lê Ngọc Hà', note: 'Đến khi có sản phẩm và người chuyên trách' },
  { no: 7, name: 'Giải pháp tự động hóa', teamId: 'pkd-giai-phap-tu-dong-hoa', owner: 'Trần Khánh Linh', note: 'Softshox, CAND, QĐND' }
];

export const PROGRESS_REPORTS: ProgressReport[] = [
  {
    name: 'Kế hoạch sản xuất',
    scope: 'Đơn hàng đã có PO, số lượng trên 1.000 sản phẩm, đã xong phát triển sản phẩm',
    owner: 'Chị Thảo; P. KHSX (MVN); Tổ Chế tạo, gia công, sản xuất và Tổ Giải pháp tự động hóa (đơn MIG đặt nhà máy)',
    cutoff: 'Cập nhật hằng ngày; chốt trước 16h00 thứ Sáu',
    meeting: 'Khối Sản xuất, thứ Bảy hằng tuần'
  },
  {
    name: 'Kế hoạch phát triển sản phẩm mới',
    scope: 'Sản phẩm MIG tự phát triển hoặc phát triển cho khách hàng',
    owner: 'Anh Khánh; PKD (Giám đốc Trung tâm nghiên cứu PTSP phụ trách cải tiến sản phẩm); P. KHSX (phần sản xuất)',
    cutoff: 'Hằng ngày; chốt trước 16h00 thứ Tư',
    meeting: 'Khối PTSP, thứ Năm hằng tuần'
  },
  {
    name: 'Khách hàng tiềm năng',
    scope: 'Khách hàng đã có nhu cầu, ý tưởng',
    owner: 'Trần Khánh Linh; PKD (các tổ)',
    cutoff: 'Cập nhật ngay khi có; chốt trước 16h00 thứ Tư tuần 2 và 4',
    meeting: 'Thứ Năm tuần 2 và 4 hằng tháng'
  },
  {
    name: 'Sản phẩm – dịch vụ khác',
    scope: 'Sản phẩm đang bán khác (GPS, RFID, dashcam...)',
    owner: 'Trần Huy Đam (Giám đốc Chi nhánh số 1); CN1 – Tổ GPS Smart, PKD',
    cutoff: 'Hằng tháng; chốt trước 16h00 thứ Hai tuần cuối tháng',
    meeting: 'Thứ Ba tuần cuối tháng'
  }
];

export const PROGRESS_REPORT_RULE =
  'Phòng, tổ theo dõi dự án nào cập nhật dữ liệu dự án đó trên file báo cáo chung; lãnh đạo phòng kiểm soát dữ liệu; ' +
  'sai lệch báo cáo trừ vào điểm thưởng của Phòng; Trợ lý Phó TGĐ Kinh doanh tổng hợp ngắn gọn trước giao ban.';

export const teamsOfUnit = (unitId: string): OrgTeam[] => ORG_TEAMS.filter((t) => t.unitId === unitId);

export const leadersOfUnit = (unitId: string): UnitLeader[] => UNIT_LEADERS[unitId] || [];
