import {
  LegalEntity,
  SubsystemMeta,
  FinancialMetricYear,
  ContractRecord,
  ProductItem,
  SerialTraceInfo,
  NPIPhase,
  ApprovalRequest
} from '../types/mig';

export const LEGAL_ENTITIES: LegalEntity[] = [
  {
    id: 'MIG',
    name: 'Công ty Cổ phần Giải pháp MIG',
    shortName: 'MIG Solutions',
    role: 'Đơn vị hạt nhân R&D, thiết kế vi mạch, phần mềm nhúng, phần mềm quản lý và tích hợp tổng thể',
    ownership: 'Pháp nhân mẹ / Cổ đông sáng lập',
    taxId: '0109685908',
    address: 'BT2-15 Khu đô thị mới Trung Văn, Phường Đại Mỗ, TP Hà Nội',
    factoryArea: 'Trụ sở & Trung tâm R&D: 149.3 m²',
    productionLines: 'Trung tâm Nghiên cứu & Phát triển (6 Khối chuyên môn, 159 thiết bị R&D)',
    isOwned: true
  },
  {
    id: 'MVN',
    name: 'Công ty Cổ phần Meritronics Việt Nam',
    shortName: 'Meritronics VN (MVN)',
    role: 'Chuyên biệt sản xuất, gia công phần cứng board mạch điện tử (PCBA) và thành phẩm',
    ownership: 'MIG sở hữu 48,52% vốn điều lệ (4.366.871 cổ phần / 90 tỷ ĐL)',
    taxId: '3603418290',
    address: 'Khu vực phía Nam & Hà Nội',
    factoryArea: 'Đơn vị R&D & thương mại hóa PCBA Quốc tế (Hoa Kỳ, EU)',
    productionLines: 'Chứng nhận ISO 9001:2015 & ISO 14001:2015',
    isOwned: true
  },
  {
    id: 'MSG',
    name: 'Công ty Cổ phần Meritronics Sài Gòn',
    shortName: 'Meritronics Sài Gòn (MSG)',
    role: 'Nhà máy sản xuất điện tử trực tiếp, đóng gói hoàn thiện sản phẩm',
    ownership: 'Công ty Cổ phần Meritronics Việt Nam sở hữu 100% vốn',
    taxId: '3603729102',
    address: 'Ấp Thanh Hóa, Xã Hố Nai, Trảng Bom, Tỉnh Đồng Nai',
    factoryArea: 'Nhà máy sản xuất 5.400 m²',
    productionLines: '09 Dây chuyền (03 SMT, 01 DIP, 01 MI, 04 FA)',
    isOwned: true
  },
  {
    id: 'SUNHOUSE',
    name: 'CTCP Nghiên cứu & Sản xuất Công nghệ Sunhouse',
    shortName: 'Đối tác Sunhouse Tech',
    role: 'Hợp tác sản xuất bo mạch điện tử linh kiện nhỏ (IoT), đóng gói thành phẩm phía Bắc',
    ownership: 'Đối tác chiến lược liên kết sản xuất (chia sẻ năng lực)',
    taxId: '0101072982',
    address: 'KCN Thạch Thất - Quốc Oai, Hà Nội',
    factoryArea: 'Cơ sở hợp tác liên kết',
    productionLines: '14 Dây chuyền huy động (10 SMT, 02 MI, 02 FA, 04 AI)',
    isOwned: false
  },
  {
    id: 'HOAAN',
    name: 'Công ty Cổ phần Xuất nhập khẩu Hòa An',
    shortName: 'Đối tác Khuôn vỏ Hòa An',
    role: 'Gia công, đúc ép chi tiết cơ khí và vỏ nhựa để hoàn thiện bao gói sản phẩm điện tử',
    ownership: 'Đối tác chiến lược phụ trợ cơ khí',
    taxId: '2300293810',
    address: 'Khu công nghiệp Thuận Thành, Tỉnh Bắc Ninh',
    factoryArea: 'Xưởng đúc ép nhựa & khuôn mẫu cơ khí chính xác',
    productionLines: 'Hệ thống ép khuôn nhựa V3, vỏ hộp chuyên dụng, đồ gá jig',
    isOwned: false
  }
];

export const SUBSYSTEMS: SubsystemMeta[] = [
  // Ban điều hành
  {
    code: '01_DIEU_HANH',
    number: '01',
    title: 'Điều hành & Tổng quan',
    leadDept: 'Ban Điều Hành',
    group: 'executive',
    description: 'Tổng quan đơn hàng, tiến độ dự án, vật tư thiếu, sản lượng, lỗi FPY, công nợ, dòng tiền và việc chờ duyệt; mở chứng từ nguồn.',
    iconName: 'LayoutDashboard'
  },
  // Nhóm Kinh doanh (Hợp nhất Khách hàng + Tiềm năng + Hoạt động + Cơ hội vào KD01, bổ sung Quản lý Dự án, Lợi nhuận, Phân công & KPI tại KD07)
  {
    code: 'KD01',
    number: 'KD01',
    title: 'KH, Tiềm năng, Hoạt động & Cơ hội KD',
    leadDept: 'Phòng Kinh doanh',
    group: 'business',
    description: 'Gộp chung Khách hàng, Khách hàng tiềm năng, Hoạt động bán hàng (báo cáo kết quả và gắp bước tiếp theo) và cơ hội kinh doanh (phễu 6 bước) vào một mục duy nhất.',
    iconName: 'Users'
  },
  {
    code: 'KD04',
    number: 'KD04',
    title: 'Sản phẩm, Dịch vụ & Giá',
    leadDept: 'Kinh doanh & Kỹ thuật SP',
    group: 'business',
    description: 'Liên kết trực tiếp danh mục Sản phẩm & Cấu hình (Phân hệ 07), quản lý tính năng phần cứng/phần mềm, hình ảnh, gắn kết hệ thống thông minh, bảng giá và chiết khấu.',
    iconName: 'ShoppingBag'
  },
  {
    code: 'KD05',
    number: 'KD05',
    title: 'Khảo sát, Giải pháp & Báo giá',
    leadDept: 'Kinh doanh & Giải pháp R&D',
    group: 'business',
    description: 'Phiếu khảo sát kỹ thuật hiện trường, báo giá nhiều dòng (chiết khấu, thuế, làm tròn), quản lý phiên bản, quy trình duyệt, xuất PDF MIG và chuyển thành hợp đồng.',
    iconName: 'FileText'
  },
  {
    code: 'KD06',
    number: 'KD06',
    title: 'Hợp đồng & Đơn hàng',
    leadDept: 'Kinh doanh & Pháp chế',
    group: 'business',
    description: 'Số hợp đồng, pháp nhân ký, phạm vi, mốc bàn giao, nghiệm thu, lịch thanh toán, phụ lục sửa đổi/gia hạn/chấm dứt và khởi tạo dự án phân công nhiệm vụ + KPI.',
    iconName: 'CheckSquare'
  },
  {
    code: 'KD07',
    number: 'KD07',
    title: 'Quản lý Dự án, Lợi nhuận & KPI',
    leadDept: 'Kinh doanh & Quản lý dự án',
    group: 'business',
    description: 'Quản lý dự án từ hợp đồng: theo dõi doanh thu - chi phí - lợi nhuận ròng, phân công vai trò cụ thể cho từng người, giao nhiệm vụ thực hiện và quản lý các chỉ số KPI liên quan.',
    iconName: 'Truck'
  },
  {
    code: 'KD08',
    number: 'KD08',
    title: 'Thanh toán & Công nợ bán hàng',
    leadDept: 'Kinh doanh & Kế toán',
    group: 'business',
    description: 'Lịch đặt cọc & thanh toán từng đợt, đề nghị xuất hóa đơn, báo cáo tuổi nợ, Kế toán độc lập xác nhận tiền thực thu, hoàn tiền/điều chỉnh và tách bạch doanh số.',
    iconName: 'DollarSign'
  },
  {
    code: 'KD09',
    number: 'KD09',
    title: 'Chăm sóc, Tái ký & Phát triển KH',
    leadDept: 'CSKH & Kinh doanh',
    group: 'business',
    description: 'Kế hoạch chăm sóc, khảo sát CSAT, tiếp nhận phản ánh liên kết kỹ thuật, cảnh báo hết hạn hợp đồng/thuê bao, tạo cơ hội gia hạn, bán thêm (Upsell) & bán chéo.',
    iconName: 'Award'
  },
  {
    code: 'KD10',
    number: 'KD10',
    title: 'Điều hành KD, KPI & Hoa hồng',
    leadDept: 'Ban Giám đốc & Kinh doanh',
    group: 'business',
    description: 'Giao chỉ tiêu KPI theo nhân sự/nhóm/pháp nhân, Dashboard chuyển đổi, tính hoa hồng theo tiền thực thu đã phân bổ, chia/thu hồi hoa hồng và chốt kỳ.',
    iconName: 'Sliders'
  },
  {
    code: 'KD11',
    number: 'KD11',
    title: 'Bảo hành, Bảo trì & Hỗ trợ KT',
    leadDept: 'Trung tâm Bảo hành & CSKH',
    group: 'business',
    description: 'Hồ sơ thiết bị theo Serial & phần mềm, phiếu hỗ trợ 7 bước, kiểm tra điều kiện bảo hành miễn phí/có phí, đổi trả/cho mượn, lịch bảo trì định kỳ và cam kết SLA.',
    iconName: 'Headphones'
  },
  {
    code: 'CN1',
    number: 'CN1',
    title: 'Chi nhánh 1: Bán trong nước',
    leadDept: 'Chi nhánh 1 (Tổ GPS Smart, Tổ SmartHome)',
    group: 'business',
    description: 'Lưu đồ VIII.2: tiếp nhận sản phẩm từ Ban Công nghệ, kế hoạch kinh doanh B2C/B2B trình Ban TGĐ duyệt, đại lý / nhà phân phối, chiến dịch quảng bá, phản hồi khách đưa vào lộ trình sản phẩm.',
    iconName: 'Building2'
  },
  // Nhóm Phát triển sản phẩm
  {
    code: '06_RD_NPI',
    number: '06',
    title: 'R&D và NPI',
    leadDept: 'Trưởng phòng R&D',
    group: 'rd_product',
    description: 'Quy trình 8 giai đoạn: Yêu cầu → Khả thi → Thiết kế → EVT → DVT → PVT → MP → Sustaining. Phân công 6 khối chuyên môn.',
    iconName: 'Cpu'
  },
  {
    code: '07_SAN_PHAM_CAU_HINH',
    number: '07',
    title: 'Sản phẩm & Cấu hình',
    leadDept: 'Kỹ thuật sản phẩm',
    group: 'rd_product',
    description: 'Mã sản phẩm, BOM nhiều cấp, bản vẽ PCB, phiên bản firmware gắn GitLab commit nội bộ, thay đổi kỹ thuật ECN.',
    iconName: 'Layers'
  },
  {
    code: '21_KIEM_SOAT_TAI_LIEU',
    number: '21',
    title: 'Kiểm soát tài liệu kỹ thuật',
    leadDept: 'Thư ký tài liệu',
    group: 'rd_product',
    description: 'Sổ đăng ký tài liệu, phiên bản Nháp / Thử nghiệm / Ban hành / Hết hiệu lực, duyệt qua phân hệ 19 và tệp kỹ thuật theo pháp nhân.',
    iconName: 'FileText'
  },
  // Nhóm Chuỗi cung ứng
  {
    code: '08_MUA_HANG_GIA_CONG',
    number: '08',
    title: 'Mua hàng & Gia công',
    leadDept: 'Phòng Mua hàng',
    group: 'supply_chain',
    description: 'Yêu cầu mua, hỏi giá RFQ, so sánh NCC, PO đơn mua, kiểm tra đầu vào, đơn gia công Sunhouse / Hòa An.',
    iconName: 'ShoppingBag'
  },
  {
    code: '09_KHO_TRUY_XUAT',
    number: '09',
    title: 'Kho & Truy xuất Serial',
    leadDept: 'Phòng Kho',
    group: 'supply_chain',
    description: 'Nhiều kho (Hà Nội, Đồng Nai), vị trí, chủ sở hữu, mã lô, date code, số serial, IMEI, MAC, SIM, nhập xuất kiểm kê.',
    iconName: 'Boxes'
  },
  {
    code: '10_KE_HOACH_SX',
    number: '10',
    title: 'Kế hoạch sản xuất (MRP)',
    leadDept: 'Kế hoạch sản xuất',
    group: 'supply_chain',
    description: 'Nhu cầu vật tư theo BOM, đơn mua đang về, lịch 23 dây chuyền, năng lực khả dụng, ca làm, lệnh sản xuất MO.',
    iconName: 'CalendarClock'
  },
  // Nhóm Sản xuất & Chất lượng
  {
    code: '11_THUC_HIEN_SX',
    number: '11',
    title: 'Thực hiện sản xuất (MES)',
    leadDept: 'Phòng Sản xuất',
    group: 'manufacturing',
    description: 'Quy trình 11 công đoạn chuẩn MIG (IQC, In kem hàn, SMT, Reflow, AOI, DIP, Nạp FW, FCT, Potting, OQC, Đóng gói).',
    iconName: 'Factory'
  },
  {
    code: '12_CHAT_LUONG',
    number: '12',
    title: 'Quản lý chất lượng (QA/QC)',
    leadDept: 'QA và QC',
    group: 'manufacturing',
    description: 'Kiểm tra đầu vào, trong quá trình và xuất xưởng; tiêu chí test, biên bản xử lý lỗi NCR, tỷ lệ đạt lần đầu FPY, CAPA.',
    iconName: 'ShieldCheck'
  },
  // Nhóm Triển khai & Dịch vụ
  {
    code: '13_TRIEN_KHAI_DA',
    number: '13',
    title: 'Triển khai dự án',
    leadDept: 'Quản lý dự án',
    group: 'deployment',
    description: 'Khảo sát, phạm vi, vật tư thiết bị, đội triển khai, chi phí, liên kết serial thiết bị với địa điểm, nghiệm thu từng phần.',
    iconName: 'Truck'
  },
  {
    code: '14_DICH_VU_BAO_HANH',
    number: '14',
    title: 'Dịch vụ & Bảo hành',
    leadDept: 'Vận hành và CSKH',
    group: 'deployment',
    description: 'Thiết bị đã lắp, bảo hành theo serial, đổi thiết bị liên kết serial cũ/mới, SLA thời gian phản hồi, ticketing.',
    iconName: 'Headphones'
  },
  // Nhóm Tài chính & Tổ chức
  {
    code: '03_TO_CHUC',
    number: '03',
    title: 'Tổ chức & Pháp nhân',
    leadDept: 'Hành chính & Quản trị',
    group: 'finance_hr',
    description: 'Công ty, cơ sở, phòng ban, nhóm dự án, chức danh, quan hệ sở hữu 48.5% và hợp tác, phân tách dữ liệu pháp nhân.',
    iconName: 'Building2'
  },
  {
    code: '15_TAI_CHINH',
    number: '15',
    title: 'Tài chính quản trị',
    leadDept: 'Tài chính kế toán',
    group: 'finance_hr',
    description: 'Ngân sách, giá thành dự kiến vs thực tế, doanh thu đã ký vs ghi nhận vs thu tiền, công nợ, phân bổ chi phí khuôn/R&D.',
    iconName: 'DollarSign'
  },
  {
    code: '16_NHAN_SU',
    number: '16',
    title: 'Nhân sự & Năng lực',
    leadDept: 'Phòng Nhân sự',
    group: 'finance_hr',
    description: '109 nhân sự (15 cấp cao, 34 kỹ sư tay nghề cao, 60 công nhân), chứng chỉ, phân quyền công đoạn sản xuất.',
    iconName: 'UserCheck'
  },
  {
    code: '24_CHAM_CONG',
    number: '24',
    title: 'Chấm công & Nghỉ phép',
    leadDept: 'P. Hành chính – Nhân sự',
    group: 'finance_hr',
    description: 'Bảng công tháng theo pháp nhân, đơn nghỉ phép, quỹ phép năm, làm thêm giờ và báo cáo cho lương.',
    iconName: 'CalendarClock'
  },
  {
    code: '17_TAI_SAN',
    number: '17',
    title: 'Tài sản & Bảo trì',
    leadDept: 'Hành chính & Bảo trì',
    group: 'finance_hr',
    description: '2.376 tài sản, danh mục thiết bị R&D 159 mục (5.17 tỷ), máy SMT Juki/Samsung, máy X-ray, lịch bảo trì và hiệu chuẩn. Vòng đời văn phòng: mua sắm, cấp phát, điều chuyển, kiểm kê và thanh lý.',
    iconName: 'Wrench'
  },
  {
    code: '18_HO_SO_NANG_LUC',
    number: '18',
    title: 'Hồ sơ năng lực & Chứng nhận',
    leadDept: 'Quản lý hồ sơ',
    group: 'finance_hr',
    description: 'Chứng nhận ISO 9001, ISO 14001, QCVN 31/BGTVT, QCVN 12/BTTTT, 3 bản quyền phần mềm, xuất hồ sơ thầu theo đối tác.',
    iconName: 'Award'
  },
  {
    code: '22_VAN_THU',
    number: '22',
    title: 'Văn thư & Lưu trữ',
    leadDept: 'Hành chính tổng hợp',
    group: 'finance_hr',
    description: 'Thư viện tài liệu chung: biểu mẫu, quy chế, hồ sơ pháp lý, tài liệu họp theo pháp nhân và phòng ban; giữ lịch sử phiên bản.',
    iconName: 'FileText'
  },
  {
    code: '27_HANH_CHINH',
    number: '27',
    title: 'Họp, Phòng họp, Xe & Công tác',
    leadDept: 'P. Hành chính - Nhân sự',
    group: 'finance_hr',
    description: 'Lịch họp, đặt phòng, biên bản và việc phát sinh, đăng ký xe, giấy đi đường, thanh toán công tác phí (chuyển Kế toán, không ghi sổ) và sổ đón khách.',
    iconName: 'CalendarClock'
  },
  {
    code: '25_TUYEN_DUNG_KPI',
    number: '25',
    title: 'Tuyển dụng, Quyết định, Đào tạo & KPI',
    leadDept: 'Phòng Hành chính - Nhân sự',
    group: 'finance_hr',
    description: 'Yêu cầu tuyển dụng, hồ sơ ứng viên, quyết định nhân sự, đào tạo hội nhập và đánh giá KPI theo pháp nhân.',
    iconName: 'Users'
  },
  {
    code: '26_CONG_VAN',
    number: '26',
    title: 'Công văn & Con dấu',
    leadDept: 'Hành chính - Nhân sự',
    group: 'finance_hr',
    description: 'Sổ công văn đến, sổ công văn đi, quản lý con dấu và nhắc hạn giấy tờ pháp lý theo từng công ty.',
    iconName: 'FileText'
  },
  // Nhóm Vận hành & Hệ thống
  {
    code: '23_KE_HOACH_CV',
    number: '23',
    title: 'Kế hoạch & Giao việc',
    leadDept: 'Từng nhân sự, trưởng phòng duyệt',
    group: 'operations',
    description: 'Giao việc và theo dõi việc được giao; kế hoạch tuần, kế hoạch ngày 60–20–20, đánh giá cuối ngày, sổ nút thắt và báo cáo tuần theo hướng dẫn HD-HC-KHCV-01.',
    iconName: 'CheckSquare'
  },
  {
    code: '19_CONG_VIEC_PHE_DUYET',
    number: '19',
    title: 'Công việc & Phê duyệt',
    leadDept: 'Chủ quy trình',
    group: 'operations',
    description: 'Quy trình duyệt đa cấp theo hạn mức rủi ro, ủy quyền, nhắc việc hạn chót, nhật ký quyết định không ghi đè.',
    iconName: 'CheckSquare'
  },
  {
    code: '20_QUAN_TRI_HE_THONG',
    number: '20',
    title: 'Quản trị hệ thống & RBAC',
    leadDept: 'Quản trị kỹ thuật',
    group: 'operations',
    description: 'Tài khoản người dùng, ma trận phân quyền theo vai trò x pháp nhân, audit log bất biến, kết nối API GitLab & nền tảng.',
    iconName: 'Sliders'
  },
  {
    code: '02_CMS',
    number: '02',
    title: 'CMS Quản trị Website',
    leadDept: 'Phòng Marketing',
    group: 'operations',
    description: 'Trang, menu, banner, bài viết, sản phẩm công khai, đội ngũ, dự án, tuyển dụng. Quy trình: Nháp → Gửi duyệt → Xuất bản.',
    iconName: 'Globe'
  }
];

export const CORE_PLATFORMS = [
  {
    name: 'MIG Network Controller Platform',
    certNumber: '8578/2022/QTG',
    certYear: '2022',
    role: 'Nền tảng quản trị tập trung hạ tầng mạng không dây qua đám mây',
    desc: 'Quản lý tập trung các thiết bị phát sóng, gateway WiFi 6/7 và thiết bị định tuyến RA250 mà không cần controller phần cứng tại chỗ.',
    techStack: 'Cloud Distributed, Microservices, Go/Rust, TLS 1.3, Local Servers in Vietnam'
  },
  {
    name: 'MIG Smartcar Platform',
    certNumber: '8577/2022/QTG',
    certYear: '2022',
    role: 'Nền tảng quản lý phương tiện, đội xe và dữ liệu hành trình',
    desc: 'Vận hành giám sát phương tiện vận tải đường bộ theo QCVN 31:2014/BGTVT, tích hợp AI Dashcam (MVN-C2i) cảnh báo ADAS/DMS và phiên bản nghiệp vụ ngành Công an.',
    techStack: 'High-throughput Telematics, Kafka, TimescaleDB, GIS Digital Maps, APN Private Carrier'
  },
  {
    name: 'VN - Smart Manufacturing Execution (VN-SME)',
    certNumber: '8380/2023/QTG',
    certYear: '2023',
    role: 'Nền tảng điều hành sản xuất, thu thập và chuẩn hoá dữ liệu thiết bị nhà máy',
    desc: 'Kết nối trực tiếp thiết bị máy móc SMT, lò hàn, AOI, FCT theo chuẩn OPC UA, Hermes, SECS/GEM. Tính toán OEE, FPY và truy xuất serial nguồn gốc.',
    techStack: 'Industrial IoT Edge Node, OPC UA Gateway, Realtime MES Engine, Audit Ledger'
  }
];

export const PRODUCTS_LIST: ProductItem[] = [
  {
    id: 'c8i',
    code: 'MIG-4G-C8i',
    name: 'Thiết bị Giám sát Hành trình Ô tô Hợp chuẩn 4G',
    category: 'IoT Giám Sát',
    entity: 'MIG',
    description: 'Thiết bị giám sát hành trình cao cấp đạt chuẩn QCVN 31:2014/BGTVT và QCVN 12:2015/BTTTT, tích hợp GPS/GNSS đa hệ, cảm biến gia tốc và đầu đọc thẻ lái xe RFID.',
    standards: ['QCVN 31:2014/BGTVT (GTVT)', 'QCVN 12:2015/BTTTT (BTTTT)', 'ISO 9001:2015'],
    specs: {
      'Vi xử lý': 'Cortex-M4 32-bit hiệu năng cao',
      'Mạng di động': '4G LTE Cat-1 / Fallback 2G',
      'Định vị': 'GNSS (GPS, GLONASS, BeiDou)',
      'Cổng giao tiếp': 'RS232, RS485, CAN bus, 1-Wire',
      'Nguồn cấp': '9V - 36V DC có bảo vệ quá áp'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'v4.8.2-prod',
    gitlabRef: 'commit/3a9f02e (GitLab Internal)'
  },
  {
    id: 'mvn-c2i',
    code: 'MVN-C2i',
    name: 'Camera Hành trình Thông minh Dashcam AI',
    category: 'IoT Giám Sát',
    entity: 'MVN',
    description: 'Camera hành trình tích hợp trí tuệ nhân tạo biên (Edge AI) phát hiện ngủ gật, mất tập trung của lái xe (DMS) và cảnh báo va chạm sớm (ADAS).',
    standards: ['QCVN 12:2015/BTTTT', 'Chứng nhận hợp quy Bộ TTTT'],
    specs: {
      'Cảm biến hình ảnh': 'Full HD 1080P WDR Sony Starvis',
      'Xử lý AI': 'NPU 1.5 TOPS phân tích hành vi thời gian thực',
      'Lưu trữ': '2 khe thẻ nhớ MicroSD tối đa 512GB, chống rung sốc',
      'Kết nối': '4G LTE, WiFi 5GHz, GPS độc lập'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'v2.1.4-ai',
    gitlabRef: 'commit/c4b8109 (GitLab Internal)'
  },
  {
    id: 'm8i',
    code: 'MIG-4G-M8i',
    name: 'Thiết bị Giám sát & Chống trộm Xe máy 4G',
    category: 'IoT Giám Sát',
    entity: 'MIG',
    description: 'Thiết bị định vị siêu nhỏ gọn chuyên dụng cho mô tô, xe máy, tiêu thụ điện cực thấp, hỗ trợ rơ-le ngắt nguồn từ xa an toàn.',
    standards: ['QCVN 12:2015/BTTTT', 'IP67 Chống nước'],
    specs: {
      'Kích thước': 'Siêu nhỏ gọn, chống nước IP67',
      'Tiêu thụ điện': '< 2mA chế độ ngủ sâu',
      'Bảo vệ ắc quy': 'Tự động ngắt khi điện áp dưới 11.5V',
      'Điều khiển': 'Rơle ngắt máy từ xa khi tốc độ < 20km/h'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'v3.2.0-secure',
    gitlabRef: 'commit/8e17dd2'
  },
  {
    id: 'prison-tracker',
    code: 'MIG-SEC-PRISON01',
    name: 'Vòng đeo Giám sát Phạm nhân Chống phá hủy (Chuyên dụng)',
    category: 'Chuyên Dụng An Ninh',
    entity: 'MIG',
    description: 'Thiết bị vòng đeo tay/cổ chân an ninh cao cấp cho quản lý phạm nhân, trang bị cảm biến quang/cơ cắt dây đeo, định vị GNSS đa hệ + WiFi/LBS trong nhà, mã hóa đầu cuối APN riêng.',
    standards: ['Cấp độ an ninh cao', 'IP68 Chống phá hủy', 'Nghị định 85/2016/NĐ-CP'],
    specs: {
      'Dạng thiết bị': 'Vòng đeo cổ chân/cổ tay, khóa cơ điện tử đặc chủng',
      'Định vị': 'GNSS đa hệ (GPS/GLONASS/BeiDou/Galileo) + WiFi indoor + LBS',
      'Chống can thiệp': 'Cảm biến cáp quang chống cắt, cảm biến tách da, cảnh báo tức thời',
      'Truyền dẫn': '4G LTE Cat-M/NB-IoT, mạng APN riêng, mã hóa AES-256',
      'Thời lượng pin': '≥ 5 - 7 ngày, công nghệ sạc không tiếp xúc'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'v1.0.8-sec',
    gitlabRef: 'commit/9b271a3 (Secret repo)'
  },
  {
    id: 'addict-tracker',
    code: 'MIG-SEC-REHAB02',
    name: 'Thiết bị Định vị Quản lý Người sau Cai nghiện tại Cộng đồng',
    category: 'Chuyên Dụng An Ninh',
    entity: 'MIG',
    description: 'Thiết bị giám sát đeo chân trọng lượng nhẹ (≤ 400g), thời lượng pin dài 7-10 ngày, kết nối ứng dụng di động điểm danh sinh trắc học bám sát Luật Phòng chống ma túy.',
    standards: ['Luật Phòng chống ma túy 2021', 'IP67 Chống bụi nước'],
    specs: {
      'Trọng lượng': '≤ 400g, êm ái, kín đáo khi sinh hoạt thường ngày',
      'Thời lượng pin': '7 - 10 ngày tùy tần suất di chuyển',
      'Cảnh báo': 'Ra khỏi khu vực cư trú (Geo-fence), vắng mặt ban đêm, tháo gỡ trái phép',
      'Phần mềm': 'Phân cấp tới Công an cấp xã, xuất biểu mẫu chuẩn'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'v1.1.2-comm',
    gitlabRef: 'commit/5f72e01'
  },
  {
    id: 'wifi7-gw',
    code: 'MIG-NET-WF7',
    name: 'Router WiFi 7 Thế hệ mới (IEEE 802.11be)',
    category: 'Thiết Bị Mạng',
    entity: 'MIG',
    description: 'Thiết bị đầu cuối mạng không dây thế hệ mới tốc độ siêu cao hỗ trợ băng tần 2.4/5/6 GHz, độ rộng kênh 320MHz, 4096-QAM, quản trị qua MIG Cloud Controller.',
    standards: ['IEEE 802.11be', 'WPA3 Enterprise', 'TR-069/TR-369'],
    specs: {
      'Băng tần': 'Tri-band 2.4 / 5 / 6 GHz (MLO)',
      'Tốc độ': 'Lên tới 9.3 Gbps lý thuyết',
      'Cấu hình': 'Bản 2x2 cho hộ gia đình, 4x4 cho cơ quan doanh nghiệp',
      'Quản lý': 'MIG Cloud Controller tập trung / On-premise an ninh mạng'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'v0.9.4-evt',
    gitlabRef: 'commit/77e810a'
  },
  {
    id: 'transformer-gw',
    code: 'MIG-GW-E08',
    name: 'Gateway Giám sát Trạm Biến áp Phân phối & Lưới điện',
    category: 'Trạm Biến Áp',
    entity: 'MIG',
    description: 'Hệ thống giám sát trạm biến áp phân phối trực tuyến, thu thập dữ liệu nhiệt độ đầu cáp, dòng rò, mức dầu và cảnh báo cháy nổ trạm điện cho ngành năng lượng.',
    standards: ['IEC 61850', 'TCVN Điện lực EVN', 'Bảo vệ quá xung sét 6kV'],
    specs: {
      'Cảm biến hỗ trợ': 'Cảm biến nhiệt độ không dây MIG-SN-T01i, cảm biến dòng MIG-SN-CT',
      'Truyền thông': 'RS485 Modbus RTU, 4G VPN công nghiệp, Ethernet LAN',
      'Tính năng an toàn': 'Cảnh báo quá nhiệt, quá tải tức thì, tích hợp rơle cắt khẩn'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'v2.4.1-grid',
    gitlabRef: 'commit/11f87aa'
  },
  {
    id: 'softshox-v3',
    code: 'SOFTSHOX-V3',
    name: 'Chi tiết Nhựa Giảm chấn Công nghệ cao SoftShox V3',
    category: 'Gia Công Phụ Trợ',
    entity: 'MIG',
    description: 'Chi tiết nhựa kỹ thuật giảm chấn đa lớp dùng trong mũ bảo hộ và quân tư trang chuyên dụng cao cấp, xuất khẩu cho SAVIOR BRAIN, INC (Hoa Kỳ).',
    standards: ['Tiêu chuẩn va đập Hoa Kỳ ASTM', 'Chứng nhận an toàn vật liệu RoHS/REACH'],
    specs: {
      'Vật liệu': 'Polymer kỹ thuật hấp thụ năng lượng đàn hồi cao',
      'Khuôn ép': 'Khuôn ép nhựa 8 cavity độ chính xác micromet (Hòa An)',
      'Khối lượng xuất xưởng': 'Hơn 30.000 sản phẩm đã bàn giao 2025'
    },
    isMakeInVietnam: true,
    publishedOnWebsite: true,
    firmwareLatest: 'N/A (Cơ khí chính xác)',
    gitlabRef: 'cad/softshox-v3.step'
  }
];

/** Danh mục chọn sẵn trên KD04. MIG giữ PRODUCTS_LIST. MVN và MSG để trống, tự nhập sản phẩm mới. */
export function kd04CatalogFor(entity: string | null | undefined): ProductItem[] {
  if (entity === 'MVN' || entity === 'MSG') return [];
  return PRODUCTS_LIST;
}

export const CONTRACTS_LIST: ContractRecord[] = [
  {
    id: 'ct-01',
    code: '012024/HĐKT/JACT-MIG',
    signDate: '05/01/2024',
    partnerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    entity: 'MIG',
    description: 'Thiết bị giám sát hành trình MIG 4G C8i & Phí dịch vụ lắp đặt',
    value: 2845599900,
    period: '05/01/2024 - 30/09/2024',
    status: 'completed',
    itemsSummary: '3.386 bộ MIG 4G C8i + Phí dịch vụ lắp đặt',
    revenueRecognized: 2586909000
  },
  {
    id: 'ct-02',
    code: '2010/2025/AVIC-MIG',
    signDate: '20/10/2025',
    partnerName: 'Công ty Cổ phần Năng lượng AVIC',
    entity: 'MIG',
    description: 'Hệ thống thiết bị giám sát trạm biến áp phân phối thông minh',
    value: 3493061809,
    period: '20/10/2025 - 19/10/2029',
    status: 'active',
    itemsSummary: '80 bộ tủ giám sát TBA + 1.549 phụ kiện cảm biến nhiệt độ dòng rò',
    revenueRecognized: 3234316490
  },
  {
    id: 'ct-03',
    code: '01/2025/HĐMB/MIG-EGT',
    signDate: '19/04/2025',
    partnerName: 'Công ty TNHH Phát triển Công nghệ EGT Việt Nam',
    entity: 'MIG',
    description: 'Thiết bị giám sát hành trình C8i & Dịch vụ vận chuyển, lắp đặt, kiểm thử',
    value: 1129032000,
    period: '19/04/2025 - 26/12/2025',
    status: 'completed',
    itemsSummary: 'Thiết bị C8i kèm gói dịch vụ kỹ thuật',
    revenueRecognized: 1045400000
  },
  {
    id: 'ct-04',
    code: '1/2025/MIG-SB',
    signDate: '27/06/2025',
    partnerName: 'SAVIOR BRAIN, INC (Hoa Kỳ)',
    entity: 'MIG',
    description: 'Chi tiết nhựa giảm chấn mũ bảo hộ và quần áo bảo hộ model SoftShox V3',
    value: 1215815350,
    period: '07/06/2025 - 31/12/2030',
    status: 'active',
    itemsSummary: '30.090 chi tiết nhựa giảm chấn SoftShox V3 xuất khẩu',
    revenueRecognized: 1215815350
  },
  {
    id: 'ct-05',
    code: '06032022/Mvinix-MVN',
    signDate: '02/06/2023',
    partnerName: 'Mvinix Corporation',
    entity: 'MVN',
    description: 'Cung cấp PCBA IOT USB Motherboard & IOT Mini board',
    value: 7686375480,
    period: '02/06/2023 - 17/07/2023',
    status: 'completed',
    itemsSummary: 'Gia công PCBA xuất khẩu thị trường Bắc Mỹ',
    revenueRecognized: 7686375480
  },
  {
    id: 'ct-06',
    code: '290724/MVN-TLS',
    signDate: '29/07/2024',
    partnerName: 'Công ty CP Giải pháp và Công nghệ TLS',
    entity: 'MVN',
    description: 'Cung cấp nguyên vật liệu sản xuất thiết bị giám sát hành trình camera TLS-Smartcam-08-AI',
    value: 6598108188,
    period: '29/07/2024 - 27/10/2024',
    status: 'completed',
    itemsSummary: 'Đầu ghi hình camera AI, Camera ADAS 1080P, Camera DSM giám sát tài xế',
    revenueRecognized: 6598108188
  },
  {
    id: 'ct-07',
    code: '05082022/SAFETRUST-MVN',
    signDate: '25/12/2024',
    partnerName: 'Safetrust, Inc (Hoa Kỳ)',
    entity: 'MVN',
    description: 'Hộp bảng mạch thông minh BRD52-8 WALLMOUNT',
    value: 8372314879,
    period: '25/12/2024 - 15/04/2025',
    status: 'active',
    itemsSummary: 'PCBA RFID kiểm soát truy cập không chạm xuất khẩu Hoa Kỳ',
    revenueRecognized: 8372314879
  },
  {
    id: 'ct-08',
    code: '02.01/HDDV/MSG-MVN',
    signDate: '02/01/2024',
    partnerName: 'CTCP Meritronics Việt Nam (Giao nhận gia công nội bộ)',
    entity: 'MSG',
    description: 'Nạp chương trình và kiểm tra chức năng sản phẩm hộp mạch điện tử BRD52-8',
    value: 9322500600,
    period: '02/01/2024 - 28/12/2024',
    status: 'completed',
    itemsSummary: 'Gia công FCT, nạp firmware, kiểm tra chất lượng',
    revenueRecognized: 9322500600
  }
];

// Financial data 2023 - 2025 directly from tables in PDF
export const FINANCIAL_DATA: Record<'MIG' | 'MVN' | 'MSG', FinancialMetricYear[]> = {
  MIG: [
    {
      year: 2023,
      revenue: 2624552001,
      cogs: 1099000000,
      grossProfit: 1525000000,
      netProfit: -1344036260,
      ros: -51.21,
      roa: -0.92,
      roe: -0.92,
      totalAssets: 146469480033,
      shortTermAssets: 31624077094,
      equity: 145792297484,
      totalDebt: 677182549,
      inventory: 5248321635,
      cashAndEquivalents: 16782914202
    },
    {
      year: 2024,
      revenue: 19102452231,
      cogs: 11457000000,
      grossProfit: 7645000000,
      netProfit: 5044271539,
      ros: 26.41,
      roa: 3.32,
      roe: 3.34,
      totalAssets: 151924848810,
      shortTermAssets: 37640885173,
      equity: 150836569023,
      totalDebt: 1088279787,
      inventory: 3063231528,
      cashAndEquivalents: 16669617395
    },
    {
      year: 2025,
      revenue: 15201252198,
      cogs: 6185000000,
      grossProfit: 9016000000,
      netProfit: 6320774966,
      ros: 41.58,
      roa: 3.96,
      roe: 4.02,
      totalAssets: 159587379665,
      shortTermAssets: 40297486292,
      equity: 157159219410,
      totalDebt: 2428160255,
      inventory: 12180163877,
      cashAndEquivalents: 11442063139
    }
  ],
  MVN: [
    {
      year: 2023,
      revenue: 56763116708,
      cogs: 41799159434,
      grossProfit: 14963957274,
      netProfit: 6030591129,
      ros: 10.62,
      roa: 6.49,
      roe: 12.31,
      totalAssets: 92886904846,
      shortTermAssets: 66183576835,
      equity: 49006654970,
      totalDebt: 43880249876,
      inventory: 18214459078,
      cashAndEquivalents: 5684828471
    },
    {
      year: 2024,
      revenue: 140329504056,
      cogs: 118374024944,
      grossProfit: 21955479112,
      netProfit: 3616238893,
      ros: 2.58,
      roa: 2.96,
      roe: 6.87,
      totalAssets: 122090068148,
      shortTermAssets: 88779098447,
      equity: 52613554089,
      totalDebt: 69476514059,
      inventory: 12957557952,
      cashAndEquivalents: 3425517366
    },
    {
      year: 2025,
      revenue: 249492711445,
      cogs: 218926893425,
      grossProfit: 30565818020,
      netProfit: 7100859533,
      ros: 2.85,
      roa: 2.94,
      roe: 10.88,
      totalAssets: 241587526287,
      shortTermAssets: 194984839455,
      equity: 65257143622,
      totalDebt: 176330382665,
      inventory: 104049389964,
      cashAndEquivalents: 281721164
    }
  ],
  MSG: [
    {
      year: 2023,
      revenue: 341342400,
      cogs: 450033532,
      grossProfit: -108691132,
      netProfit: -5659274942,
      ros: -1657.95,
      roa: -21.44,
      roe: -12.44,
      totalAssets: 26389901595,
      shortTermAssets: 6675477541,
      equity: 45500000000,
      totalDebt: 2195891949,
      inventory: 0,
      cashAndEquivalents: 71790118
    },
    {
      year: 2024,
      revenue: 10329918440,
      cogs: 4200000000,
      grossProfit: 6129918440,
      netProfit: 5089574307,
      ros: 49.27,
      roa: 15.00,
      roe: 11.19,
      totalAssets: 33931528254,
      shortTermAssets: 15815945009,
      equity: 45500000000,
      totalDebt: 4647944301,
      inventory: 66168566,
      cashAndEquivalents: 299155600
    },
    {
      year: 2025,
      revenue: 26189390832,
      cogs: 9766160722,
      grossProfit: 16423230110,
      netProfit: 15930218843,
      ros: 60.83,
      roa: 29.92,
      roe: 35.01,
      totalAssets: 53247486978,
      shortTermAssets: 36626120215,
      equity: 45500000000,
      totalDebt: 8033684182,
      inventory: 26168566,
      cashAndEquivalents: 392630614
    }
  ]
};

// 11 Production Steps as defined in PDF Page 7 & Page 12
export const PRODUCTION_11_STEPS = [
  { step: 1, code: 'IQC', name: 'IQC Đầu vào', controlPoint: 'Đối chiếu linh kiện với BOM, kiểm ngoại quan, thông số R/L/C, nhận hoặc cách ly' },
  { step: 2, code: 'SPI', name: 'In kem hàn (Solder Paste Printing)', controlPoint: 'Kiểm tra độ dày, độ phủ, đồng đều của kem hàn (SPI), kiểm stencil' },
  { step: 3, code: 'SMT', name: 'Gắn linh kiện dán (SMT)', controlPoint: 'Kiểm tra reel linh kiện cấp vào, máy, chương trình, vị trí đặt linh kiện' },
  { step: 4, code: 'REFLOW', name: 'Hàn nóng chảy (Reflow)', controlPoint: 'Kiểm soát biên nhiệt độ (thermal profile) theo từng vùng gia nhiệt của lò' },
  { step: 5, code: 'AOI', name: 'Kiểm tra quang học tự động (AOI)', controlPoint: 'Camera tự động phát hiện lệch, thiếu linh kiện, cầu chì hàn, lỗi mối hàn' },
  { step: 6, code: 'DIP', name: 'Cắm & Hàn linh kiện xuyên lỗ (DIP)', controlPoint: 'Lắp ráp linh kiện cắm xuyên lỗ, kiểm tra mối hàn sóng, kiểm tra xỉ hàn' },
  { step: 7, code: 'FIRMWARE', name: 'Nạp Firmware (Programming)', controlPoint: 'Ghi số serial phần cứng, nạp phiên bản firmware đã duyệt, checksum kiểm tra' },
  { step: 8, code: 'FCT', name: 'Kiểm tra chức năng (FCT Test)', controlPoint: 'Cấp nguồn, đo kiểm GPS, 4G, cảm biến gia tốc, RS485, dòng tiêu thụ ngủ' },
  { step: 9, code: 'POTTING', name: 'Đổ keo bảo vệ (Potting)', controlPoint: 'Đổ keo bảo vệ mạch chống ẩm, chống rung, kiểm tra độ phủ keo không bọt khí' },
  { step: 10, code: 'OQC', name: 'Kiểm tra xuất xưởng (OQC)', controlPoint: 'Lấy mẫu theo AQL lô thành phẩm, kiểm ngoại quan, tính năng toàn diện' },
  { step: 11, code: 'PACKAGING', name: 'Đóng gói & Tem nhãn', controlPoint: 'Dán tem IMEI/Serial, dán tem hợp quy QCVN, quét barcode hộp và đóng thùng' }
];

// NPI 8 Phases
export const NPI_PHASES: NPIPhase[] = [
  {
    phaseIndex: 1,
    code: 'REQ',
    name: '1. Tiếp nhận & Phân tích yêu cầu',
    englishName: 'Requirements & SRS',
    goal: 'Xác định rõ yêu cầu chức năng, kỹ thuật, pháp lý và tiêu chuẩn',
    deliverables: 'Tài liệu SRS, bản đặc tả chức năng thiết bị',
    gateCriteria: 'Yêu cầu được Hội đồng Kỹ thuật & Kinh doanh phê duyệt',
    leadDept: 'Kinh doanh / R&D',
    status: 'COMPLETED',
    progress: 100
  },
  {
    phaseIndex: 2,
    code: 'FEASIBILITY',
    name: '2. Nghiên cứu khả thi',
    englishName: 'Feasibility Study',
    goal: 'Đánh giá tính khả thi kỹ thuật, lựa chọn công nghệ, ước tính giá thành BOM',
    deliverables: 'Báo cáo khả thi, phương án kiến trúc công nghệ',
    gateCriteria: 'Phương án công nghệ & ngân sách R&D được duyệt',
    leadDept: 'Khối R&D',
    status: 'COMPLETED',
    progress: 100
  },
  {
    phaseIndex: 3,
    code: 'DESIGN',
    name: '3. Thiết kế chi tiết',
    englishName: 'Design & Engineering',
    goal: 'Thiết kế schematic, layout PCB, cơ khí 3D vỏ, viết firmware nền tảng, xét DFM/DFT',
    deliverables: 'Bộ hồ sơ thiết kế đầy đủ (Gerber, BOM, CAD, Firmware spec)',
    gateCriteria: 'Thông qua Design Review đa phòng ban',
    leadDept: 'R&D (Hardware, Firmware, Cơ khí)',
    status: 'COMPLETED',
    progress: 100
  },
  {
    phaseIndex: 4,
    code: 'EVT',
    name: '4. Kiểm tra xác nhận kỹ thuật',
    englishName: 'Engineering Validation Test (EVT)',
    goal: 'Dựng mẫu kỹ thuật ban đầu, thử nghiệm chức năng cốt lõi, sửa lỗi thiết kế mạch',
    deliverables: 'Mẫu bo mạch EVT, biên bản thử nghiệm chức năng phòng Lab',
    gateCriteria: 'Đạt toàn bộ chỉ tiêu chức năng cơ bản theo đặc tả',
    leadDept: 'R&D',
    status: 'COMPLETED',
    progress: 100
  },
  {
    phaseIndex: 5,
    code: 'DVT',
    name: '5. Kiểm tra xác nhận thiết kế',
    englishName: 'Design Validation Test (DVT)',
    goal: 'Thử độ tin cậy, thử môi trường, đo kiểm EMC/EMI, đo sóng vô tuyến, đo hợp quy QCVN',
    deliverables: 'Mẫu DVT hoàn chỉnh, hồ sơ chứng nhận, bản vẽ "khóa" thiết kế',
    gateCriteria: 'Đạt tiêu chuẩn đo kiểm độc lập & hợp quy cơ quan nhà nước',
    leadDept: 'R&D / QA-QC',
    status: 'IN_PROGRESS',
    progress: 85
  },
  {
    phaseIndex: 6,
    code: 'PVT',
    name: '6. Kiểm tra xác nhận sản xuất',
    englishName: 'Production Validation Test (PVT)',
    goal: 'Sản xuất thử bằng dây chuyền/khuôn thật, đánh giá tỷ lệ đạt (yield), hoàn thiện đồ gá jig',
    deliverables: 'Lô PVT 100-500 bộ, báo cáo năng suất, hướng dẫn công đoạn SOP',
    gateCriteria: 'Tỷ lệ đạt lần đầu (FPY) ≥ 98.5%, chi phí đạt mục tiêu',
    leadDept: 'Sản xuất / R&D',
    status: 'UPCOMING',
    progress: 30
  },
  {
    phaseIndex: 7,
    code: 'MP',
    name: '7. Sản xuất hàng loạt',
    englishName: 'Mass Production (MP)',
    goal: 'Sản xuất ổn định số lượng lớn theo quy trình 11 công đoạn, kiểm soát chất lượng liên tục',
    deliverables: 'Sản phẩm thương mại xuất xưởng, hồ sơ lưu lô và serial',
    gateCriteria: 'Kiểm soát SPC, tỷ lệ lỗi NG < 0.5%',
    leadDept: 'Nhà máy Sản xuất',
    status: 'UPCOMING',
    progress: 0
  },
  {
    phaseIndex: 8,
    code: 'SUSTAINING',
    name: '8. Hỗ trợ vòng đời sản phẩm',
    englishName: 'Sustaining & Lifecycle Support',
    goal: 'Bảo hành, cập nhật firmware qua OTA, xử lý sự cố hiện trường, quản lý linh kiện thay thế',
    deliverables: 'Bản vá firmware, báo cáo chất lượng trường, phiếu bảo hành',
    gateCriteria: 'Duy trì SLA dịch vụ ≥ 99.5%',
    leadDept: 'Vận hành / CSKH',
    status: 'UPCOMING',
    progress: 0
  }
];

// Sample Serial Database with End-to-End Traceability
export const SAMPLE_SERIAL_DATABASE: SerialTraceInfo[] = [
  {
    serialNumber: 'MIG-C8I-2025-0892',
    imei: '862934051829301',
    productCode: 'MIG-4G-C8i',
    productName: 'Thiết bị Giám sát Hành trình Ô tô MIG 4G C8i',
    manufacturingOrder: 'MO-2025-0814',
    factory: 'Nhà máy Meritronics Sài Gòn (Trảng Bom, Đồng Nai)',
    productionDate: '12/08/2025',
    firmwareVersion: 'v4.8.2-prod-signed',
    gitCommit: '3a9f02e8 (gitlab.mig.vn/rd-firmware/c8i)',
    bomVersion: 'BOM-C8I-REV4.2',
    lotComponents: [
      { partName: 'MCU STM32 Cortex-M4', lotCode: 'LOT-STM-2506', supplier: 'STMicroelectronics qua DigiKey', origin: 'Nhập khẩu (*)' },
      { partName: 'Module 4G Quectel LTE Cat-1', lotCode: 'LOT-QUEC-2507', supplier: 'Quectel Wireless', origin: 'Nhập khẩu (*)' },
      { partName: 'Bo mạch trần PCB 4 lớp', lotCode: 'LOT-PCB-2508A', supplier: 'Meritronics Việt Nam', origin: 'Việt Nam (Nội địa hóa)' },
      { partName: 'Vỏ hộp nhựa chống cháy', lotCode: 'LOT-HA-PLAST-2508', supplier: 'CTCP XNK Hòa An', origin: 'Việt Nam (Nội địa hóa)' },
      { partName: 'Cảm biến gia tốc 3 trục MEMS', lotCode: 'LOT-BOSCH-2503', supplier: 'Bosch Sensortec', origin: 'Nhập khẩu (*)' }
    ],
    processHistory: [
      { stepIndex: 1, stepName: '1. IQC Kiểm tra linh kiện đầu vào', timestamp: '10/08/2025 08:30', operator: 'Lê Văn Nam (QC-04)', lineName: 'Trạm kiểm IQC', result: 'PASS' },
      { stepIndex: 2, stepName: '2. In kem hàn (SPI Stencil)', timestamp: '12/08/2025 09:15', operator: 'Trần Văn Tám', lineName: 'SMT Line 01 (DEK)', result: 'PASS', notes: 'Độ phủ keo 99.8%' },
      { stepIndex: 3, stepName: '3. Gắn chip SMT cao tốc', timestamp: '12/08/2025 09:40', operator: 'Nguyễn Đình Phúc', lineName: 'Juki SMT Line 01', result: 'PASS' },
      { stepIndex: 4, stepName: '4. Hàn nóng chảy Reflow', timestamp: '12/08/2025 10:05', operator: 'Phạm Tuấn Anh', lineName: 'Lò hàn Heller 8 vùng nhiệt', result: 'PASS' },
      { stepIndex: 5, stepName: '5. Soi quang học AOI', timestamp: '12/08/2025 10:25', operator: 'Hệ thống tự động Koh Young', lineName: 'AOI Station 01', result: 'PASS', notes: 'Không phát hiện lệch chân hay ngắn mạch' },
      { stepIndex: 6, stepName: '6. Cắm linh kiện xuyên lỗ DIP', timestamp: '12/08/2025 11:10', operator: 'Nhóm chuyền DIP 01', lineName: 'DIP Wave Soldering Line', result: 'PASS' },
      { stepIndex: 7, stepName: '7. Nạp Firmware & Ghi Serial OTP', timestamp: '12/08/2025 13:30', operator: 'Vũ Đức Thịnh (R&D Tester)', lineName: 'Automated Flash Rig 02', result: 'PASS', notes: 'Checksum OK: SHA256: 9e32f... Nạp v4.8.2-prod' },
      { stepIndex: 8, stepName: '8. Kiểm tra chức năng FCT', timestamp: '12/08/2025 14:15', operator: 'Hoàng Minh Châu (QC-02)', lineName: 'Jig FCT Bench 04', result: 'PASS', notes: 'GPS Fix: 9 vệ tinh; 4G Ping: 28ms; Dòng tiêu thụ chờ: 1.8mA' },
      { stepIndex: 9, stepName: '9. Đổ keo bảo vệ mạch Potting', timestamp: '12/08/2025 15:00', operator: 'Đỗ Văn Cường', lineName: 'Máy đổ keo SAV-100', result: 'PASS' },
      { stepIndex: 10, stepName: '10. Kiểm tra xuất xưởng OQC', timestamp: '12/08/2025 16:30', operator: 'Vũ Thị Hằng (Trưởng nhóm OQC)', lineName: 'Phòng OQC Final Check', result: 'PASS', notes: 'Ngoại quan chuẩn, tem QCVN sắc nét' },
      { stepIndex: 11, stepName: '11. Đóng gói dán tem IMEI/Serial', timestamp: '12/08/2025 17:00', operator: 'Nguyễn Thị Loan', lineName: 'Chuyền đóng gói FA 02', result: 'PASS' }
    ],
    contractCode: '012024/HĐKT/JACT-MIG',
    customerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    deliveryDate: '25/08/2025',
    installationSite: 'Đội xe vận tải Container Sao Mộc Logistics - Cảng Hải Phòng (Biển số: 15C-382.91)',
    warrantyExpireDate: '25/08/2027',
    warrantyStatus: 'ACTIVE',
    supportTicketsCount: 0
  },
  {
    serialNumber: 'MIG-SEC-2025-0019',
    imei: '864019283746192',
    productCode: 'MIG-SEC-PRISON01',
    productName: 'Vòng đeo Giám sát Phạm nhân Chống phá hủy (Bản thử nghiệm)',
    manufacturingOrder: 'MO-2025-SEC-01',
    factory: 'Phòng Thí nghiệm Khối R&D MIG (Trung Văn, Hà Nội)',
    productionDate: '15/09/2025',
    firmwareVersion: 'v1.0.8-sec-lock',
    gitCommit: '9b271a3 (gitlab.mig.vn/sec-rd/ankle-band)',
    bomVersion: 'BOM-SEC-REV1.1',
    lotComponents: [
      { partName: 'Khung vòng hợp kim siêu nhẹ bọc Polymer', lotCode: 'LOT-HA-SEC-01', supplier: 'CTCP XNK Hòa An', origin: 'Việt Nam' },
      { partName: 'Cảm biến quang học cắt dây', lotCode: 'LOT-OPT-912', supplier: 'MIG R&D thiết kế', origin: 'Việt Nam' },
      { partName: 'Module GNSS đa hệ + 4G Cat-M', lotCode: 'LOT-MOD-551', supplier: 'Nhập khẩu chính hãng', origin: 'Nhập khẩu (*)' }
    ],
    processHistory: [
      { stepIndex: 1, stepName: '1. Kiểm tra vật liệu chống cắt & va đập', timestamp: '14/09/2025 09:00', operator: 'Trần Đình Trọng (Lab)', lineName: 'Lab Thử bền R&D', result: 'PASS' },
      { stepIndex: 7, stepName: '7. Nạp Firmware bảo mật mã hóa AES-256', timestamp: '15/09/2025 11:30', operator: 'Kỹ sư Firmware Khối R&D', lineName: 'Trạm nạp bảo mật độc lập', result: 'PASS' },
      { stepIndex: 8, stepName: '8. Kiểm tra ngắt mạch cảnh báo tháo', timestamp: '15/09/2025 14:00', operator: 'Kỹ sư An ninh R&D', lineName: 'Buồng test cảnh báo', result: 'PASS', notes: 'Gửi SMS & còi báo trung tâm trong 1.2s khi mở khóa' }
    ],
    contractCode: 'DỰ ÁN NGHIÊN CỨU TỔ HỢP AN NINH QUỐC GIA',
    customerName: 'Cơ quan Đơn vị Kỹ thuật Nghiệp vụ An ninh (Đề xuất)',
    deliveryDate: '20/09/2025',
    installationSite: 'Khu vực thử nghiệm hiện trường Trại giam thí điểm',
    warrantyExpireDate: '20/09/2027',
    warrantyStatus: 'ACTIVE',
    supportTicketsCount: 1
  }
];

// 159 R&D Equipment Summary (from Page 14-15 of PDF 2)
export const RD_EQUIPMENT_BY_DEPT = [
  { dept: 'Hardware (Khối Phần cứng)', count: 27, value: 1500927327, mainEquip: 'Máy tính thiết kế, bộ nguồn DC Rigol DP932E, Jig ICT, kính hiển vi soi nổi, máy X-ray, máy đo chống thấm' },
  { dept: 'Firmware (Khối Phần mềm nhúng)', count: 28, value: 354384454, mainEquip: 'Máy tính trạm, USB Hub 16 cổng Orico, thiết bị nạp Cortex-M, máy tính cấu hình cao' },
  { dept: 'Cơ khí (Khối Thiết kế vỏ & khuôn)', count: 43, value: 1268684979, mainEquip: 'Hệ thống khuôn mẫu, máy đo lực kéo nén FM204, máy tạo hình chân không, phần mềm SOLIDWORKS bản quyền' },
  { dept: 'Software (Khối Phần mềm nền tảng)', count: 11, value: 80949091, mainEquip: 'Máy trạm phát triển hệ thống, màn hình chuyên dụng đồ họa, bản quyền Windows Pro, máy tính Core i9' },
  { dept: 'Solution (Khối Tích hợp giải pháp)', count: 37, value: 57900000, mainEquip: 'Thiết bị mạng Ruijie switch, router RB1100AHx4, UPS lưu điện, Microsoft 365 phục vụ quản lý dự án' },
  { dept: 'Công nghệ sản xuất (Process Tech)', count: 10, value: 1601394101, mainEquip: 'Máy in kem hàn DEK, máy khắc laser, khuôn in PCB nano, máy phân phối keo UV Ausbond, máy hàn RF' },
  { dept: 'Quản lý sản xuất (Manufacturing Admin)', count: 3, value: 305676800, mainEquip: 'Hệ thống kệ chứa hàng Selective 2 tầng, phần mềm quản lý kho Sapo Omnichannel' }
];

// Total R&D: 159 items, Total value: 5.169.916.752 VNĐ

// Personnel Structure (from Page 7 of PDF 2)
export const PERSONNEL_STRUCTURE = {
  total: 109,
  seniorStaff: {
    total: 15,
    doctor: 1, // Tiến sĩ Hà Trần Minh
    master: 3, // Thạc sĩ Sử Từ Tân, Nguyễn Quang Huy,...
    engineer: 4,
    bachelor: 7
  },
  skilledEngineers: {
    total: 34,
    master: 1,
    engineer: 7,
    bachelor: 18,
    specialized: 8
  },
  productionWorkers: {
    total: 60,
    smtOperators: 24,
    assemblyFA: 22,
    qcInspectors: 14
  },
  rdDivision: {
    total: 48,
    hardware: 14,
    firmware: 10,
    mechanical: 8,
    software: 8,
    solution: 5,
    processTech: 3
  }
};

// Pending approval workflow demo items
export const DEMO_APPROVALS: ApprovalRequest[] = [
  {
    id: 'APR-2025-014',
    title: 'Phê duyệt Báo giá & Điều khoản Hợp đồng Cung cấp Thiết bị Giám sát Xe máy M8i (Lô 1.500 bộ)',
    subsystem: '05_BAO_GIA_HOP_DONG',
    submittedBy: 'Nguyễn Văn Hải (Trưởng phòng Kinh doanh)',
    submittedDate: '15/09/2026',
    amount: 1450000000,
    entity: 'MIG',
    priority: 'HIGH',
    status: 'PENDING',
    approverChain: [
      { level: '1. Trưởng Bộ phận Kinh doanh', officer: 'Nguyễn Văn Hải', status: 'APPROVED', date: '15/09/2026 09:20' },
      { level: '2. Thẩm định Tài chính & Giá vốn', officer: 'Nguyễn Quang Huy (ThS Tài chính)', status: 'APPROVED', date: '15/09/2026 14:15' },
      { level: '3. Phê duyệt Thẩm quyền', officer: 'Sử Từ Tân (Tổng Giám đốc)', status: 'PENDING' }
    ]
  },
  {
    id: 'APR-2025-015',
    title: 'Phát hành Phiên bản Thay đổi Kỹ thuật (ECN-2025-04): Nâng cấp Module GPS chống nhiễu trên C8i',
    subsystem: '07_SAN_PHAM_CAU_HINH',
    submittedBy: 'Kỹ sư Thiết kế Phần cứng (Trần Đức Minh)',
    submittedDate: '16/09/2026',
    entity: 'MIG',
    priority: 'HIGH',
    status: 'PENDING',
    approverChain: [
      { level: '1. R&D Design Review', officer: 'Trưởng phòng R&D', status: 'APPROVED', date: '16/09/2026 08:30' },
      { level: '2. Thẩm định Tồn kho & Đơn mua', officer: 'Trưởng phòng Mua hàng & Kho', status: 'PENDING' },
      { level: '3. Phê duyệt Hiệu lực Sản xuất', officer: 'Giám đốc Sản xuất (Meritronics)', status: 'WAITING' }
    ]
  },
  {
    id: 'APR-2025-016',
    title: 'Yêu cầu Mua vật tư Lô linh kiện vi xử lý Cortex-M phục vụ Kế hoạch Lệnh sản xuất MO-2025-091',
    subsystem: '08_MUA_HANG_GIA_CONG',
    submittedBy: 'Phạm Hồng Thái (Phòng Mua hàng)',
    submittedDate: '16/09/2026',
    amount: 850000000,
    entity: 'MVN',
    priority: 'MEDIUM',
    status: 'PENDING',
    approverChain: [
      { level: '1. Kiểm tra đối chiếu MRP theo BOM', officer: 'Phòng Kế hoạch SX', status: 'APPROVED', date: '16/09/2026 10:00' },
      { level: '2. Thẩm định Giá NCC & Điều khoản', officer: 'Trưởng phòng Mua hàng', status: 'PENDING' },
      { level: '3. Phê duyệt Chi ngân sách', officer: 'Ban Giám đốc Meritronics', status: 'WAITING' }
    ]
  },
  {
    id: 'APR-2025-017',
    title: 'Biên bản Giải phóng Lô hàng OQC (Lot-C8I-2509) - 1.200 bộ đạt 100% FCT',
    subsystem: '12_CHAT_LUONG',
    submittedBy: 'Vũ Thị Hằng (Trưởng nhóm OQC)',
    submittedDate: '16/09/2026',
    entity: 'MSG',
    priority: 'HIGH',
    status: 'PENDING',
    approverChain: [
      { level: '1. Xác nhận Kiểm định FCT & Đóng gói', officer: 'Kỹ sư QC Chuyền FA', status: 'APPROVED', date: '16/09/2026 11:15' },
      { level: '2. Phê duyệt Giải phóng Chất lượng', officer: 'Trưởng phòng QA/QC', status: 'PENDING' }
    ]
  }
];

export const APPROVAL_REQUESTS: ApprovalRequest[] = DEMO_APPROVALS;
