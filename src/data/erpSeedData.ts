import {
  ERPCustomer,
  ERPLead,
  ERPQuote,
  ERPContract,
  ERPPayment,
  ERPExpense,
  ERPTask,
  ERPEmployee,
  ERPAsset
} from '../types/erp';
import { COMPANY_CONFIG, generateAutoSignatureDataUrl, numberToVietnameseWords } from '../config/company';

const defaultPartyBSig = {
  signed: true,
  signerName: COMPANY_CONFIG.representativeName,
  signerTitle: COMPANY_CONFIG.representativeTitle,
  signedAt: '20/10/2025 09:30',
  signatureDataUrl: generateAutoSignatureDataUrl(COMPANY_CONFIG.representativeName, COMPANY_CONFIG.representativeTitle, true, 'MIG'),
  method: 'auto' as const,
  hasRedSeal: true
};

export const INITIAL_CUSTOMERS: ERPCustomer[] = [
  {
    id: 'cust-jact',
    code: 'KH-SAOMOC',
    name: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    taxId: '0106829104',
    address: 'Tòa nhà Sao Mộc, Quận Cầu Giấy, TP Hà Nội',
    representative: 'Ông Lê Hoàng Nam',
    position: 'Tổng Giám đốc',
    phone: '0903.281.902',
    email: 'contact@saomoc.vn',
    bankAccount: '19028819201118 - Techcombank CN Hoàng Quốc Việt',
    category: 'Doanh nghiệp B2B Nội địa',
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'cust-avic',
    code: 'KH-AVIC',
    name: 'Công ty Cổ phần Năng lượng AVIC',
    taxId: '0107918231',
    address: 'Khu Công nghiệp Bắc Thăng Long, Đông Anh, TP Hà Nội',
    representative: 'Ông Trần Minh Tuấn',
    position: 'Giám đốc Điều hành',
    phone: '0912.482.119',
    email: 'procurement@avic-energy.vn',
    bankAccount: '112000928172 - VietinBank CN Đông Anh',
    category: 'Tập đoàn Viễn thông / Điện lực',
    entity: 'MIG',
    updatedAt: '2026-09-02T08:00:00Z'
  },
  {
    id: 'cust-egt',
    code: 'KH-EGT',
    name: 'Công ty TNHH Phát triển Công nghệ EGT Việt Nam',
    taxId: '0108192035',
    address: 'Số 88 Láng Hạ, Quận Đống Đa, TP Hà Nội',
    representative: 'Bà Phạm Thu Hương',
    position: 'Giám đốc',
    phone: '0988.712.390',
    email: 'huong.pt@egt.com.vn',
    bankAccount: '0011004291823 - Vietcombank Sở Giao Dịch',
    category: 'Doanh nghiệp B2B Nội địa',
    entity: 'MIG',
    updatedAt: '2026-09-03T08:00:00Z'
  },
  {
    id: 'cust-savior',
    code: 'KH-SAVIOR',
    name: 'SAVIOR BRAIN, INC (Hoa Kỳ)',
    taxId: 'US-94-3829104',
    address: 'Suite 400, Silicon Valley Blvd, San Jose, CA, USA',
    representative: 'Mr. David Morrison',
    position: 'VP of Global Supply Chain',
    phone: '+1-408-555-0192',
    email: 'dmorrison@saviorbrain.com',
    bankAccount: 'CITIBANK NA NEW YORK - SWIFT: CITIUS33',
    category: 'Đối tác Quốc tế (FDI / Xuất khẩu)',
    entity: 'MIG',
    updatedAt: '2026-09-04T08:00:00Z'
  },
  {
    id: 'cust-c08',
    code: 'KH-C08',
    name: 'Cục Cảnh sát Giao thông (C08) - Ban Quản lý Dự án',
    taxId: '0100109281',
    address: 'Số 112 Lê Duẩn, Quận Hoàn Kiếm, TP Hà Nội',
    representative: 'Đại diện Ban Quản lý Dự án Kỹ thuật',
    position: 'Trưởng ban Quản lý dự án',
    phone: '024.3822.1908',
    email: 'qlkt@csgt.gov.vn',
    bankAccount: 'Kho bạc Nhà nước TP Hà Nội',
    category: 'Cơ quan Nhà nước / An ninh',
    entity: 'MIG',
    updatedAt: '2026-09-05T08:00:00Z'
  },
  {
    id: 'cust-fpt',
    code: 'KH-FPT',
    name: 'Công ty Cổ phần Viễn thông FPT (FPT Telecom)',
    taxId: '0101778163',
    address: 'Tòa nhà FPT, Số 10 Phạm Văn Bạch, Quận Cầu Giấy, TP Hà Nội',
    representative: 'Ông Hoàng Việt Anh',
    position: 'Phó Tổng Giám đốc Hạ tầng',
    phone: '024.7300.8888',
    email: 'supplychain@fpt.com.vn',
    bankAccount: '0021000888999 - Vietcombank CN Hà Nội',
    category: 'Tập đoàn Viễn thông / Điện lực',
    entity: 'MIG',
    updatedAt: '2026-09-06T08:00:00Z'
  }
];

export const INITIAL_LEADS: ERPLead[] = [
  {
    id: 'lead-081',
    code: 'OPP-2026-081',
    title: 'Trang bị Thiết bị Giám sát Hành trình MIG-4G-C8i & Dashcam AI cho Đội xe Tuần tra',
    customerId: 'cust-c08',
    customerName: 'Cục Cảnh sát Giao thông (C08) - Ban Quản lý Dự án',
    contactPerson: 'Ban Quản lý Dự án Kỹ thuật',
    phone: '024.3822.1908',
    productInterest: 'MIG-4G-C8i + Camera MVN-C2i + APN Riêng',
    estimatedValue: 5800000000,
    stage: 'QUOTING',
    assignedTo: 'Nguyễn Văn Hải (TP Kinh doanh)',
    notes: 'Đã hoàn tất thử nghiệm hiện trường đạt chuẩn QCVN 31:2014/BGTVT và mã hóa AES-256.',
    entity: 'MIG',
    updatedAt: '2026-09-10T09:00:00Z'
  },
  {
    id: 'lead-089',
    code: 'OPP-2026-089',
    title: 'Cung cấp 5.000 bộ Router WiFi 7 Tri-band (MIG-NET-WF7) & Cloud Controller',
    customerId: 'cust-fpt',
    customerName: 'Công ty Cổ phần Viễn thông FPT (FPT Telecom)',
    contactPerson: 'Ông Hoàng Việt Anh',
    phone: '024.7300.8888',
    productInterest: 'MIG-NET-WF7 + MIG Network Controller Platform',
    estimatedValue: 12500000000,
    stage: 'DEMO_SAMPLE',
    assignedTo: 'Trần Quốc Bảo',
    notes: 'Đã bàn giao 50 mẫu EVT/DVT đo kiểm băng thông 320MHz tại phòng Lab FPT.',
    entity: 'MIG',
    updatedAt: '2026-09-11T09:00:00Z'
  },
  {
    id: 'lead-092',
    code: 'OPP-2026-092',
    title: 'Hệ thống Gateway Giám sát Trạm biến áp Phân phối Thông minh Giai đoạn 2',
    customerId: 'cust-avic',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    contactPerson: 'Ông Trần Minh Tuấn',
    phone: '0912.482.119',
    productInterest: 'MIG-GW-E08 + Cảm biến nhiệt độ đầu cáp không dây',
    estimatedValue: 4200000000,
    stage: 'SURVEY',
    assignedTo: 'Lê Đức Thắng',
    notes: 'Khảo sát lắp đặt mở rộng 110 trạm biến áp khu vực miền Bắc.',
    entity: 'MIG',
    updatedAt: '2026-09-12T09:00:00Z'
  }
];

export const INITIAL_QUOTES: ERPQuote[] = [
  {
    id: 'qt-2026-081',
    code: 'BG-2026-081/MIG-C08',
    date: '15/09/2026',
    validUntil: '15/10/2026',
    customerId: 'cust-c08',
    customerName: 'Cục Cảnh sát Giao thông (C08) - Ban Quản lý Dự án',
    customerTaxId: '0100109281',
    customerAddress: 'Số 112 Lê Duẩn, Quận Hoàn Kiếm, TP Hà Nội',
    customerRep: 'Đại diện Ban Quản lý Dự án Kỹ thuật',
    customerPosition: 'Trưởng ban Quản lý dự án',
    customerPhone: '024.3822.1908',
    subject: 'Báo giá Cung cấp Thiết bị Giám sát Hành trình MIG-4G-C8i, Camera AI MVN-C2i và Tích hợp Hạ tầng MIG Smartcar Platform',
    items: [
      {
        id: 'qi-1',
        itemCode: 'MIG-4G-C8i',
        description: 'Thiết bị Giám sát Hành trình Ô tô Hợp chuẩn 4G LTE (QCVN 31:2014/BGTVT, GNSS đa hệ, RFID)',
        category: 'Thiết bị phần cứng',
        unit: 'Bộ',
        quantity: 1200,
        unitPrice: 1850000,
        amount: 2220000000,
        warrantyMonths: 24
      },
      {
        id: 'qi-2',
        itemCode: 'MVN-C2i',
        description: 'Camera Hành trình Thông minh Dashcam AI (Cảnh báo ADAS/DMS, NPU 1.5 TOPS, 1080P Sony Starvis)',
        category: 'Thiết bị phần cứng',
        unit: 'Bộ',
        quantity: 800,
        unitPrice: 3200000,
        amount: 2560000000,
        warrantyMonths: 24
      },
      {
        id: 'qi-3',
        itemCode: 'MIG-SW-SMARTCAR',
        description: 'Bản quyền Nền tảng Quản lý Đội xe & Dữ liệu Hành trình MIG Smartcar Platform (Số 8577/2022/QTG)',
        category: 'Bản quyền Phần mềm',
        unit: 'Gói',
        quantity: 1,
        unitPrice: 350000000,
        amount: 350000000,
        warrantyMonths: 24
      },
      {
        id: 'qi-4',
        itemCode: 'MIG-SRV-INST',
        description: 'Dịch vụ Khảo sát, Lắp đặt hiện trường, Cấu hình APN riêng và Kiểm thử Nghiệm thu',
        category: 'Triển khai & Lắp đặt',
        unit: 'Xe',
        quantity: 1200,
        unitPrice: 120000,
        amount: 144000000,
        warrantyMonths: 24
      }
    ],
    subtotal: 5274000000,
    vatRate: 10,
    vatAmount: 527400000,
    totalAmount: 5801400000,
    deliveryTerms: 'Giao hàng từng đợt trong vòng 30 - 45 ngày kể từ ngày Hợp đồng có hiệu lực.',
    paymentTerms: 'Tạm ứng 30% sau khi ký HĐ; Thanh toán 50% khi giao thiết bị; 20% sau khi ký Biên bản nghiệm thu tổng thể.',
    warrantyTerms: 'Bảo hành chính hãng 24 tháng theo số Serial tại Trung tâm R&D MIG Hà Nội và Nhà máy Đồng Nai. Cam kết SLA phản hồi <= 2 giờ.',
    status: 'APPROVED',
    entity: 'MIG',
    partyBSignature: defaultPartyBSig,
    updatedAt: '2026-09-15T10:00:00Z'
  },
  {
    id: 'qt-2026-089',
    code: 'BG-2026-089/MIG-FPT',
    date: '16/09/2026',
    validUntil: '31/10/2026',
    customerId: 'cust-fpt',
    customerName: 'Công ty Cổ phần Viễn thông FPT (FPT Telecom)',
    customerTaxId: '0101778163',
    customerAddress: 'Tòa nhà FPT, Số 10 Phạm Văn Bạch, Quận Cầu Giấy, TP Hà Nội',
    customerRep: 'Ông Hoàng Việt Anh',
    customerPosition: 'Phó Tổng Giám đốc Hạ tầng',
    customerPhone: '024.7300.8888',
    subject: 'Báo giá Thiết kế R&D, Khuôn mẫu và Sản xuất Lô 3.000 bộ Router WiFi 7 Tri-band (MIG-NET-WF7)',
    items: [
      {
        id: 'qi-201',
        itemCode: 'MIG-NET-WF7',
        description: 'Thiết bị Đầu cuối Router WiFi 7 (IEEE 802.11be) Tri-band 2.4/5/6GHz, 4096-QAM, quản trị TR-369',
        category: 'Thiết bị phần cứng',
        unit: 'Bộ',
        quantity: 3000,
        unitPrice: 2450000,
        amount: 7350000000,
        warrantyMonths: 24
      },
      {
        id: 'qi-202',
        itemCode: 'MIG-NRE-FW',
        description: 'Phí R&D Tùy biến Firmware nhúng tích hợp hệ sinh thái quản trị tập trung MIG Network Controller',
        category: 'Phí R&D / NRE',
        unit: 'Trọn gói',
        quantity: 1,
        unitPrice: 450000000,
        amount: 450000000,
        warrantyMonths: 24
      },
      {
        id: 'qi-203',
        itemCode: 'MIG-MOLD-WF7',
        description: 'Chế tạo Khuôn ép nhựa vỏ hộp tản nhiệt chống cháy & Bộ đồ gá Jig kiểm tra FCT tự động',
        category: 'Khuôn mẫu / Jig',
        unit: 'Bộ khuôn',
        quantity: 1,
        unitPrice: 380000000,
        amount: 380000000,
        warrantyMonths: 36
      }
    ],
    subtotal: 8180000000,
    vatRate: 10,
    vatAmount: 818000000,
    totalAmount: 8998000000,
    deliveryTerms: 'Bàn giao mẫu PVT sau 25 ngày; Giao hàng loạt MP từ tuần thứ 6 tại Kho Hà Nội.',
    paymentTerms: 'Đợt 1: 40% khi ký HĐ; Đợt 2: 40% khi xuất xưởng lô MP; Đợt 3: 20% khi nghiệm thu hoàn tất.',
    warrantyTerms: 'Bảo hành 24 tháng theo mã QR/Serial từng thiết bị. Hỗ trợ cập nhật Firmware OTA miễn phí.',
    status: 'SENT',
    entity: 'MIG',
    partyBSignature: defaultPartyBSig,
    updatedAt: '2026-09-16T10:00:00Z'
  }
];

export const INITIAL_CONTRACTS: ERPContract[] = [
  {
    id: 'ct-02',
    code: '2010/2025/AVIC-MIG',
    signDate: '20/10/2025',
    partnerName: 'Công ty Cổ phần Năng lượng AVIC',
    partnerTaxId: '0107918231',
    partnerAddress: 'Khu Công nghiệp Bắc Thăng Long, Đông Anh, TP Hà Nội',
    partnerRep: 'Ông Trần Minh Tuấn',
    partnerPosition: 'Giám đốc Điều hành',
    partnerPhone: '0912.482.119',
    partnerBank: '112000928172 - Ngân hàng TMCP Công thương Việt Nam (VietinBank) - CN Đông Anh',
    entity: 'MIG',
    description: 'Hệ thống thiết bị giám sát trạm biến áp phân phối thông minh (80 bộ tủ giám sát TBA + 1.549 cảm biến)',
    value: 3493061809,
    paidAmount: 2650000000,
    period: '20/10/2025 - 19/10/2029',
    status: 'active',
    itemsSummary: '80 bộ tủ giám sát TBA MIG-GW-E08 + 1.549 phụ kiện cảm biến nhiệt độ dòng rò',
    revenueRecognized: 3234316490,
    paymentTerms: 'Thanh toán chuyển khoản thành 03 đợt: Đợt 1 tạm ứng 30% sau khi ký HĐ; Đợt 2 thanh toán 45% sau khi bàn giao thiết bị đợt 1; Đợt 3 thanh toán 25% còn lại sau khi nghiệm thu tổng thể và đối chiếu thanh lý.',
    deliveryLocation: 'Kho Tổng Công ty Cổ phần Năng lượng AVIC - KCN Bắc Thăng Long, Hà Nội',
    warrantyMonths: 24,
    items: [
      {
        id: 'ci-avic-1',
        itemCode: 'MIG-GW-E08',
        description: 'Tủ Gateway Giám sát Trạm biến áp Phân phối Thông minh (Chuẩn IEC 61850, RS485, 4G VPN)',
        category: 'Thiết bị phần cứng',
        unit: 'Bộ',
        quantity: 80,
        unitPrice: 24500000,
        amount: 1960000000,
        warrantyMonths: 24
      },
      {
        id: 'ci-avic-2',
        itemCode: 'MIG-SN-T01i',
        description: 'Cảm biến Nhiệt độ Đầu cáp Không dây & Cảm biến Dòng rò Trạm biến áp',
        category: 'Thiết bị phần cứng',
        unit: 'Bộ',
        quantity: 1549,
        unitPrice: 784699,
        amount: 1215498751,
        warrantyMonths: 24
      }
    ],
    annexes: [
      {
        id: 'anx-avic-01',
        code: 'PL01/2010/2025/AVIC-MIG',
        signDate: '15/01/2026',
        title: 'Phụ lục số 01: Bổ sung cấu hình chống sét lan truyền 6kV và hiệu chỉnh lịch giao hàng đợt 2',
        contentSummary: 'Bổ sung mạch bảo vệ quá xung sét 6kV theo tiêu chuẩn TCVN Điện lực trên 80 tủ trung tâm MIG-GW-E08, giữ nguyên đơn giá trọn gói ưu đãi cho đối tác chiến lược.',
        adjustmentAmount: 0,
        newDeliveryDate: '30/06/2026',
        items: [],
        status: 'SIGNED',
        partyBSignature: defaultPartyBSig
      }
    ],
    acceptances: [
      {
        id: 'acc-avic-01',
        code: 'BBNT-01/2025/AVIC-MIG',
        type: 'ACCEPTANCE',
        batchNumber: 1,
        date: '15/12/2025',
        title: 'Biên bản Nghiệm thu Kỹ thuật & Khối lượng Đợt 1 (50 bộ tủ MIG-GW-E08 & 950 cảm biến)',
        location: 'Trạm biến áp Đông Anh - Công ty Cổ phần Năng lượng AVIC',
        items: [
          {
            id: 'ai-1',
            name: 'Tủ Gateway Giám sát TBA MIG-GW-E08',
            unit: 'Bộ',
            contractQty: 80,
            acceptedQty: 50,
            serialRange: 'MIG-E08-2025-0001 → MIG-E08-2025-0050',
            qualityResult: 'Đạt 100% tiêu chuẩn FCT & OQC'
          },
          {
            id: 'ai-2',
            name: 'Cảm biến nhiệt độ & dòng rò MIG-SN-T01i',
            unit: 'Bộ',
            contractQty: 1549,
            acceptedQty: 950,
            serialRange: 'MIG-SN-2025-0001 → MIG-SN-2025-0950',
            qualityResult: 'Đạt chuẩn kết nối Modbus & cách điện'
          }
        ],
        acceptedValue: 2167250000,
        notes: 'Toàn bộ thiết bị đã kết nối thời gian thực về trung tâm điều độ AVIC.',
        status: 'SIGNED',
        partyBSignature: defaultPartyBSig
      },
      {
        id: 'acc-avic-02',
        code: 'BBBG-02/2026/AVIC-MIG',
        type: 'HANDOVER',
        batchNumber: 2,
        date: '20/03/2026',
        title: 'Biên bản Bàn giao Thiết bị & Hồ sơ Bảo hành Đợt 2 (30 bộ tủ MIG-GW-E08 & 599 cảm biến)',
        location: 'Kho Trung tâm AVIC - KCN Bắc Thăng Long, Hà Nội',
        items: [
          {
            id: 'ai-3',
            name: 'Tủ Gateway Giám sát TBA MIG-GW-E08',
            unit: 'Bộ',
            contractQty: 80,
            acceptedQty: 30,
            serialRange: 'MIG-E08-2025-0051 → MIG-E08-2025-0080',
            qualityResult: 'Nguyên đai nguyên kiện, đủ tem QR bảo hành'
          },
          {
            id: 'ai-4',
            name: 'Cảm biến nhiệt độ & dòng rò MIG-SN-T01i',
            unit: 'Bộ',
            contractQty: 1549,
            acceptedQty: 599,
            serialRange: 'MIG-SN-2025-0951 → MIG-SN-2025-1549',
            qualityResult: 'Đạt 100% OQC xuất xưởng'
          }
        ],
        acceptedValue: 1325811809,
        notes: 'Bàn giao kèm đầy đủ chứng nhận xuất xưởng và tài khoản quản trị đám mây.',
        status: 'SIGNED',
        partyBSignature: defaultPartyBSig
      }
    ],
    paymentRequests: [
      {
        id: 'pr-avic-01',
        code: 'ĐNTT-01/2025/AVIC-MIG',
        batchNumber: 1,
        date: '22/10/2025',
        dueDate: '30/10/2025',
        milestoneName: 'Thanh toán Tạm ứng Đợt 1 và Nghiệm thu Đợt 1 theo Hợp đồng số 2010/2025/AVIC-MIG',
        requestedAmount: 2650000000,
        amountInWords: numberToVietnameseWords(2650000000),
        supportingDocs: 'Hợp đồng số 2010/2025/AVIC-MIG; Biên bản nghiệm thu đợt 1 số BBNT-01/2025/AVIC-MIG; Hóa đơn GTGT điện tử.',
        bankAccountInfo: `${COMPANY_CONFIG.bankAccount} - ${COMPANY_CONFIG.bankName} (${COMPANY_CONFIG.bankBranch})`,
        status: 'PAID',
        partyBSignature: defaultPartyBSig
      },
      {
        id: 'pr-avic-02',
        code: 'ĐNTT-02/2026/AVIC-MIG',
        batchNumber: 2,
        date: '25/03/2026',
        dueDate: '15/04/2026',
        milestoneName: 'Đề nghị Thanh toán Đợt cuối (25% giá trị quyết toán còn lại sau bàn giao Đợt 2)',
        requestedAmount: 843061809,
        amountInWords: numberToVietnameseWords(843061809),
        supportingDocs: 'Biên bản bàn giao Đợt 2 số BBBG-02/2026/AVIC-MIG; Hóa đơn GTGT điện tử; Chứng nhận bảo hành 24 tháng.',
        bankAccountInfo: `${COMPANY_CONFIG.bankAccount} - ${COMPANY_CONFIG.bankName} (${COMPANY_CONFIG.bankBranch})`,
        status: 'PENDING',
        partyBSignature: defaultPartyBSig
      }
    ],
    liquidation: {
      id: 'liq-avic-01',
      code: 'BBTL-2026/AVIC-MIG',
      date: '28/03/2026',
      totalContractValue: 3493061809,
      totalAnnexAdjustment: 0,
      finalContractValue: 3493061809,
      paidAmount: 2650000000,
      remainingAmount: 843061809,
      paymentTerms: 'Bên A (Công ty Cổ phần Năng lượng AVIC) cam kết thanh toán dứt điểm số tiền còn lại là 843.061.809 VNĐ bằng hình thức chuyển khoản vào tài khoản của Bên B (Công ty Cổ phần Giải pháp MIG) trong vòng 10 ngày làm việc kể từ ngày hai bên ký Biên bản thanh lý hợp đồng này.',
      qualityEvaluation: 'Bên B đã bàn giao đầy đủ 80 bộ tủ giám sát TBA MIG-GW-E08 và 1.549 cảm biến theo đúng quy chuẩn kỹ thuật hợp đồng. Hệ thống vận hành ổn định 100%.',
      warrantyCommitment: 'Bên B tiếp tục thực hiện nghĩa vụ bảo hành kỹ thuật 24 tháng theo mã Serial thiết bị và cam kết SLA phản hồi <= 02 giờ.',
      status: 'DRAFT',
      partyBSignature: defaultPartyBSig
    },
    partyBSignature: defaultPartyBSig,
    updatedAt: '2026-09-15T08:00:00Z'
  },
  {
    id: 'ct-01',
    code: '012024/HĐKT/JACT-MIG',
    signDate: '05/01/2024',
    partnerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    partnerTaxId: '0106829104',
    partnerAddress: 'Tòa nhà Sao Mộc, Quận Cầu Giấy, TP Hà Nội',
    partnerRep: 'Ông Lê Hoàng Nam',
    partnerPosition: 'Tổng Giám đốc',
    partnerPhone: '0903.281.902',
    partnerBank: '19028819201118 - Techcombank CN Hoàng Quốc Việt',
    entity: 'MIG',
    description: 'Thiết bị giám sát hành trình MIG 4G C8i & Phí dịch vụ lắp đặt (3.386 bộ)',
    value: 2845599900,
    paidAmount: 2845599900,
    period: '05/01/2024 - 30/09/2024',
    status: 'completed',
    itemsSummary: '3.386 bộ MIG 4G C8i + Phí dịch vụ lắp đặt trọn gói',
    revenueRecognized: 2586909000,
    paymentTerms: 'Thanh toán 100% theo 02 đợt nghiệm thu bàn giao lô thiết bị MIG 4G C8i.',
    deliveryLocation: 'Kho Sao Mộc Logistics - Hà Nội & Hải Phòng',
    warrantyMonths: 24,
    items: [
      {
        id: 'ci-jact-1',
        itemCode: 'MIG-4G-C8i',
        description: 'Thiết bị Giám sát Hành trình Ô tô Hợp chuẩn MIG 4G C8i kèm phụ kiện ăng-ten GPS/4G, đầu đọc RFID',
        category: 'Thiết bị phần cứng',
        unit: 'Bộ',
        quantity: 3386,
        unitPrice: 764000,
        amount: 2586904000,
        warrantyMonths: 24
      }
    ],
    annexes: [],
    acceptances: [
      {
        id: 'acc-jact-01',
        code: 'BBNT-01/2024/JACT-MIG',
        type: 'ACCEPTANCE',
        batchNumber: 1,
        date: '25/09/2024',
        title: 'Biên bản Nghiệm thu Tổng thể 3.386 bộ Thiết bị Giám sát Hành trình MIG 4G C8i',
        location: 'Trụ sở Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
        items: [
          {
            id: 'ai-j1',
            name: 'Thiết bị Giám sát Hành trình MIG 4G C8i',
            unit: 'Bộ',
            contractQty: 3386,
            acceptedQty: 3386,
            serialRange: 'MIG-C8I-2024-0001 → MIG-C8I-2024-3386',
            qualityResult: 'Đạt hợp chuẩn QCVN 31:2014/BGTVT 100%'
          }
        ],
        acceptedValue: 2845599900,
        notes: 'Đã bàn giao toàn bộ danh sách Serial/IMEI kích hoạt trên MIG Smartcar Platform.',
        status: 'SIGNED',
        partyBSignature: defaultPartyBSig
      }
    ],
    paymentRequests: [
      {
        id: 'pr-jact-01',
        code: 'ĐNTT-01/2024/JACT-MIG',
        batchNumber: 1,
        date: '26/09/2024',
        dueDate: '05/10/2024',
        milestoneName: 'Thanh toán 100% giá trị Hợp đồng 012024/HĐKT/JACT-MIG',
        requestedAmount: 2845599900,
        amountInWords: numberToVietnameseWords(2845599900),
        supportingDocs: 'Biên bản nghiệm thu tổng thể BBNT-01/2024/JACT-MIG; Hóa đơn GTGT.',
        bankAccountInfo: `${COMPANY_CONFIG.bankAccount} - ${COMPANY_CONFIG.bankName}`,
        status: 'PAID',
        partyBSignature: defaultPartyBSig
      }
    ],
    liquidation: {
      id: 'liq-jact-01',
      code: 'BBTL-2024/JACT-MIG',
      date: '10/10/2024',
      totalContractValue: 2845599900,
      totalAnnexAdjustment: 0,
      finalContractValue: 2845599900,
      paidAmount: 2845599900,
      remainingAmount: 0,
      paymentTerms: 'Bên A đã thanh toán đầy đủ 100% giá trị hợp đồng cho Bên B. Công nợ bằng 0 VNĐ.',
      qualityEvaluation: 'Toàn bộ 3.386 thiết bị MIG 4G C8i hoạt động ổn định, truyền dữ liệu chuẩn QCVN 31.',
      warrantyCommitment: 'Bảo hành 24 tháng theo số Serial điện tử.',
      status: 'LIQUIDATED',
      partyBSignature: defaultPartyBSig
    },
    partyBSignature: defaultPartyBSig,
    updatedAt: '2026-09-10T08:00:00Z'
  },
  {
    id: 'ct-03',
    code: '01/2025/HĐMB/MIG-EGT',
    signDate: '19/04/2025',
    partnerName: 'Công ty TNHH Phát triển Công nghệ EGT Việt Nam',
    partnerTaxId: '0108192035',
    partnerAddress: 'Số 88 Láng Hạ, Quận Đống Đa, TP Hà Nội',
    partnerRep: 'Bà Phạm Thu Hương',
    partnerPosition: 'Giám đốc',
    partnerPhone: '0988.712.390',
    partnerBank: '0011004291823 - Vietcombank Sở Giao Dịch',
    entity: 'MIG',
    description: 'Thiết bị giám sát hành trình C8i & Dịch vụ vận chuyển, lắp đặt, kiểm thử',
    value: 1129032000,
    paidAmount: 1129032000,
    period: '19/04/2025 - 26/12/2025',
    status: 'completed',
    itemsSummary: 'Thiết bị MIG-4G-C8i kèm gói dịch vụ kỹ thuật hiện trường',
    revenueRecognized: 1045400000,
    paymentTerms: 'Thanh toán chuyển khoản 100% sau khi nghiệm thu bàn giao.',
    deliveryLocation: 'TP Hà Nội',
    warrantyMonths: 24,
    items: [],
    annexes: [],
    acceptances: [
      {
        id: 'acc-egt-01',
        code: 'BBNT-01/2025/MIG-EGT',
        type: 'ACCEPTANCE',
        batchNumber: 1,
        date: '20/12/2025',
        title: 'Biên bản Nghiệm thu Thiết bị C8i & Dịch vụ Kỹ thuật',
        location: 'Số 88 Láng Hạ, Đống Đa, Hà Nội',
        items: [
          {
            id: 'ai-egt-1',
            name: 'Thiết bị Giám sát Hành trình MIG 4G C8i & Lắp đặt',
            unit: 'Gói',
            contractQty: 1,
            acceptedQty: 1,
            serialRange: 'Lô EGT-2025',
            qualityResult: 'Đạt 100%'
          }
        ],
        acceptedValue: 1129032000,
        notes: 'Nghiệm thu hoàn thành đúng tiến độ.',
        status: 'SIGNED',
        partyBSignature: defaultPartyBSig
      }
    ],
    paymentRequests: [
      {
        id: 'pr-egt-01',
        code: 'ĐNTT-01/2025/MIG-EGT',
        batchNumber: 1,
        date: '22/12/2025',
        dueDate: '26/12/2025',
        milestoneName: 'Đề nghị thanh toán 100% Hợp đồng 01/2025/HĐMB/MIG-EGT',
        requestedAmount: 1129032000,
        amountInWords: numberToVietnameseWords(1129032000),
        supportingDocs: 'Biên bản nghiệm thu BBNT-01/2025/MIG-EGT; Hóa đơn GTGT.',
        bankAccountInfo: `${COMPANY_CONFIG.bankAccount} - ${COMPANY_CONFIG.bankName}`,
        status: 'PAID',
        partyBSignature: defaultPartyBSig
      }
    ],
    partyBSignature: defaultPartyBSig,
    updatedAt: '2026-09-10T08:00:00Z'
  },
  {
    id: 'ct-04',
    code: '1/2025/MIG-SB',
    signDate: '27/06/2025',
    partnerName: 'SAVIOR BRAIN, INC (Hoa Kỳ)',
    partnerTaxId: 'US-94-3829104',
    partnerAddress: 'Suite 400, Silicon Valley Blvd, San Jose, CA, USA',
    partnerRep: 'Mr. David Morrison',
    partnerPosition: 'VP of Global Supply Chain',
    partnerPhone: '+1-408-555-0192',
    partnerBank: 'CITIBANK NA NEW YORK',
    entity: 'MIG',
    description: 'Chi tiết nhựa giảm chấn mũ bảo hộ và quần áo bảo hộ model SoftShox V3 (30.090 chi tiết)',
    value: 1215815350,
    paidAmount: 950000000,
    period: '07/06/2025 - 31/12/2030',
    status: 'active',
    itemsSummary: '30.090 chi tiết nhựa giảm chấn SoftShox V3 xuất khẩu Hoa Kỳ',
    revenueRecognized: 1215815350,
    paymentTerms: 'Thanh toán quốc tế T/T trong vòng 30 ngày sau mỗi lô giao hàng FOB.',
    deliveryLocation: 'Cảng Hải Phòng / San Jose, California, USA',
    warrantyMonths: 36,
    items: [],
    annexes: [],
    acceptances: [
      {
        id: 'acc-sb-01',
        code: 'BBBG-01/2025/MIG-SB',
        type: 'HANDOVER',
        batchNumber: 1,
        date: '15/11/2025',
        title: 'Biên bản Bàn giao Xuất khẩu 30.090 Chi tiết Giảm chấn SoftShox V3',
        location: 'Kho Cảng Hải Phòng / Nhà máy Hòa An - MIG',
        items: [
          {
            id: 'ai-sb-1',
            name: 'Chi tiết nhựa giảm chấn công nghệ cao SoftShox V3',
            unit: 'Chiếc',
            contractQty: 30090,
            acceptedQty: 30090,
            serialRange: 'LOT-SOFTSHOX-V3-2025',
            qualityResult: 'Đạt chuẩn va đập ASTM Hoa Kỳ & RoHS'
          }
        ],
        acceptedValue: 1215815350,
        notes: 'Đã thông quan xuất khẩu sang Hoa Kỳ.',
        status: 'SIGNED',
        partyBSignature: defaultPartyBSig
      }
    ],
    paymentRequests: [
      {
        id: 'pr-sb-01',
        code: 'ĐNTT-01/2025/MIG-SB',
        batchNumber: 1,
        date: '20/11/2025',
        dueDate: '20/12/2025',
        milestoneName: 'Thanh toán Đợt 1 Lô hàng xuất khẩu SoftShox V3',
        requestedAmount: 950000000,
        amountInWords: numberToVietnameseWords(950000000),
        supportingDocs: 'Hóa đơn thương mại, phiếu đóng gói, vận đơn, biên bản OQC.',
        bankAccountInfo: `${COMPANY_CONFIG.bankAccount} - ${COMPANY_CONFIG.bankName}`,
        status: 'PAID',
        partyBSignature: defaultPartyBSig
      }
    ],
    partyBSignature: defaultPartyBSig,
    updatedAt: '2026-09-10T08:00:00Z'
  }
];

export const INITIAL_PAYMENTS: ERPPayment[] = [
  {
    id: 'pay-01',
    receiptCode: 'pay-01',
    code: 'PT-2025-108',
    date: '28/10/2025',
    contractId: 'ct-02',
    contractCode: '2010/2025/AVIC-MIG',
    partnerName: 'Công ty Cổ phần Năng lượng AVIC',
    amount: 2650000000,
    method: 'Chuyển khoản Ngân hàng',
    bankRef: 'TCB-FT2530192831',
    note: 'Thu tiền tạm ứng & nghiệm thu đợt 1 Hợp đồng Giám sát Trạm biến áp thông minh AVIC',
    collector: 'Nguyễn Quang Huy (Kế toán trưởng)',
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'pay-02',
    receiptCode: 'pay-02',
    code: 'PT-2024-095',
    date: '02/10/2024',
    contractId: 'ct-01',
    contractCode: '012024/HĐKT/JACT-MIG',
    partnerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    amount: 2845599900,
    method: 'Chuyển khoản Ngân hàng',
    bankRef: 'TCB-FT2427581920',
    note: 'Thu tất toán 100% Hợp đồng 3.386 bộ MIG 4G C8i Sao Mộc',
    collector: 'Nguyễn Quang Huy (Kế toán trưởng)',
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'pay-03',
    receiptCode: 'pay-03',
    code: 'PT-2025-142',
    date: '25/12/2025',
    contractId: 'ct-03',
    contractCode: '01/2025/HĐMB/MIG-EGT',
    partnerName: 'Công ty TNHH Phát triển Công nghệ EGT Việt Nam',
    amount: 1129032000,
    method: 'Chuyển khoản Ngân hàng',
    bankRef: 'TCB-FT2535910293',
    note: 'Thu thanh toán 100% Hợp đồng thiết bị C8i EGT Việt Nam',
    collector: 'Nguyễn Quang Huy (Kế toán trưởng)',
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'pay-04',
    receiptCode: 'pay-04',
    code: 'PT-2025-156',
    date: '18/12/2025',
    contractId: 'ct-04',
    contractCode: '1/2025/MIG-SB',
    partnerName: 'SAVIOR BRAIN, INC (Hoa Kỳ)',
    amount: 950000000,
    method: 'Chuyển khoản Ngân hàng',
    bankRef: 'SWIFT-US9438291',
    note: 'Thu tiền xuất khẩu lô chi tiết giảm chấn SoftShox V3 đợt 1',
    collector: 'Nguyễn Quang Huy (Kế toán trưởng)',
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  }
];

export const INITIAL_EXPENSES: ERPExpense[] = [
  {
    id: 'exp-01',
    code: 'PC-2026-041',
    date: '05/09/2026',
    category: 'Mua linh kiện & BOM',
    recipient: 'DigiKey Electronics & Quectel Wireless Solutions',
    contractCode: '2010/2025/AVIC-MIG',
    amount: 1420000000,
    method: 'Chuyển khoản Ngân hàng',
    note: 'Thanh toán PO-2026-041 & PO-2026-043 nhập khẩu MCU STM32 Cortex-M4 và Module 4G LTE Cat-1',
    approvedBy: 'Ông Sử Từ Tân (Tổng Giám đốc)',
    status: 'PAID',
    entity: 'MIG',
    updatedAt: '2026-09-05T08:00:00Z'
  },
  {
    id: 'exp-02',
    code: 'PC-2026-045',
    date: '10/09/2026',
    category: 'Gia công ngoài (Sunhouse/Hòa An)',
    recipient: 'Công ty Cổ phần Xuất nhập khẩu Hòa An',
    contractCode: '1/2025/MIG-SB',
    amount: 385000000,
    method: 'Chuyển khoản Ngân hàng',
    note: 'Thanh toán chi phí gia công đúc ép khuôn 8-Cavity vỏ hộp chống cháy và chi tiết SoftShox V3',
    approvedBy: 'Ông Sử Từ Tân (Tổng Giám đốc)',
    status: 'PAID',
    entity: 'MIG',
    updatedAt: '2026-09-10T08:00:00Z'
  },
  {
    id: 'exp-03',
    code: 'PC-2026-049',
    date: '14/09/2026',
    category: 'Chi phí R&D / Khuôn mẫu',
    recipient: 'Trung tâm Đo kiểm & Chứng nhận Hợp quy (Bộ TTTT)',
    amount: 165000000,
    method: 'Chuyển khoản Ngân hàng',
    note: 'Phí đo kiểm EMC/EMI và cấp chứng nhận Hợp quy QCVN 12:2015/BTTTT cho mẫu DVT thiết bị mới',
    approvedBy: 'TS. Hà Trần Minh (Khối R&D)',
    status: 'PAID',
    entity: 'MIG',
    updatedAt: '2026-09-14T08:00:00Z'
  }
];

export const INITIAL_TASKS: ERPTask[] = [
  {
    id: 'tsk-01',
    code: 'TSK-RD-101',
    title: 'Hoàn thiện PCB Layout 6 lớp & Đo kiểm RF cho Router WiFi 7 (MIG-NET-WF7)',
    projectCode: 'PRJ-WF7-2026',
    projectName: 'Dự án R&D Router WiFi 7 Tri-band (IEEE 802.11be)',
    assignee: 'Trần Đức Minh (Kỹ sư Trưởng Hardware)',
    department: 'Khối Phần cứng (Hardware R&D)',
    dueDate: '25/09/2026',
    priority: 'HIGH',
    status: 'IN_PROGRESS',
    progress: 85,
    updatedAt: '2026-09-15T08:00:00Z'
  },
  {
    id: 'tsk-02',
    code: 'TSK-FW-102',
    title: 'Tích hợp mã hóa AES-256 & Cảnh báo cắt dây cáp quang trên Vòng đeo An ninh MIG-SEC-PRISON01',
    projectCode: 'PRJ-SEC-2026',
    projectName: 'Tổ hợp Thiết bị Giám sát An ninh Chuyên dụng',
    assignee: 'Vũ Đức Thịnh (Kỹ sư Firmware Nhúng)',
    department: 'Khối Phần mềm Nhúng (Firmware)',
    dueDate: '22/09/2026',
    priority: 'HIGH',
    status: 'DONE',
    progress: 100,
    updatedAt: '2026-09-15T08:00:00Z'
  },
  {
    id: 'tsk-03',
    code: 'TSK-DEP-103',
    title: 'Bàn giao & Cấu hình 30 Tủ Giám sát TBA MIG-GW-E08 Đợt 2 cho Đối tác Năng lượng AVIC',
    projectCode: '2010/2025/AVIC-MIG',
    projectName: 'Dự án Giám sát Trạm biến áp Thông minh AVIC',
    assignee: 'Lê Đức Thắng (Trưởng nhóm Triển khai)',
    department: 'Khối Tích hợp Giải pháp (Solution)',
    dueDate: '28/09/2026',
    priority: 'HIGH',
    status: 'IN_PROGRESS',
    progress: 90,
    updatedAt: '2026-09-15T08:00:00Z'
  },
  {
    id: 'tsk-04',
    code: 'TSK-QC-104',
    title: 'Kiểm tra xuất xưởng OQC Lô 1.200 bộ MIG-4G-C8i (Lot-C8I-2509) tại Nhà máy Đồng Nai',
    projectCode: 'MO-2026-0814',
    projectName: 'Lệnh Sản xuất Hàng loạt MIG-4G-C8i Quý 3/2026',
    assignee: 'Vũ Thị Hằng (Trưởng nhóm OQC)',
    department: 'Phòng Quản lý Chất lượng (QA/QC)',
    dueDate: '19/09/2026',
    priority: 'MEDIUM',
    status: 'REVIEW',
    progress: 95,
    updatedAt: '2026-09-15T08:00:00Z'
  }
];

export const INITIAL_EMPLOYEES: ERPEmployee[] = [
  {
    id: 'emp-01',
    code: 'MIG-BOD-001',
    fullName: 'Ông Sử Từ Tân',
    degree: 'Thạc sĩ',
    position: 'Tổng Giám đốc (Người đại diện pháp luật)',
    department: 'Ban Tổng Giám đốc',
    entity: 'MIG',
    phone: '0989.685.908',
    email: 'tan.st@mig.com.vn',
    joinDate: '15/06/2021',
    skills: ['Quản trị Chiến lược', 'Điều hành Sản xuất Điện tử', 'Hợp tác Quốc tế'],
    status: 'ACTIVE',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'emp-02',
    code: 'MIG-RD-002',
    fullName: 'TS. Hà Trần Minh',
    degree: 'Tiến sĩ',
    position: 'Giám đốc Nghiên cứu & Phát triển (R&D Director)',
    department: 'Trung tâm R&D (6 Khối Chuyên môn)',
    entity: 'MIG',
    phone: '0913.508.219',
    email: 'minh.ht@mig.com.vn',
    joinDate: '01/08/2021',
    skills: ['Thiết kế Vi mạch', 'Hệ thống Nhúng An ninh', 'Kiến trúc IoT & AI'],
    status: 'ACTIVE',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'emp-03',
    code: 'MIG-FIN-003',
    fullName: 'ThS. Nguyễn Quang Huy',
    degree: 'Thạc sĩ',
    position: 'Giám đốc Tài chính / Kế toán trưởng',
    department: 'Phòng Tài chính - Kế toán',
    entity: 'MIG',
    phone: '0904.618.392',
    email: 'huy.nq@mig.com.vn',
    joinDate: '10/09/2021',
    skills: ['Tài chính Doanh nghiệp', 'Kiểm soát Giá thành BOM', 'Quản trị Ngân sách'],
    status: 'ACTIVE',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'emp-04',
    code: 'MIG-BIZ-004',
    fullName: 'Ông Nguyễn Văn Hải',
    degree: 'Cử nhân',
    position: 'Trưởng phòng Kinh doanh B2B & Dự án',
    department: 'Phòng Kinh doanh & Đấu thầu',
    entity: 'MIG',
    phone: '0982.319.405',
    email: 'hai.nv@mig.com.vn',
    joinDate: '05/01/2022',
    skills: ['Đấu thầu Dự án Nhà nước', 'CRM B2B', 'Pháp lý Hợp đồng'],
    status: 'ACTIVE',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'emp-05',
    code: 'MIG-HW-005',
    fullName: 'KS. Trần Đức Minh',
    degree: 'Kỹ sư',
    position: 'Trưởng khối thiết kế phần cứng',
    department: 'Khối Phần cứng (Hardware R&D)',
    entity: 'MIG',
    phone: '0977.812.601',
    email: 'minh.td@mig.com.vn',
    joinDate: '12/03/2022',
    skills: ['Altium Designer PCB 8-Layer', 'RF/Antenna 4G/WiFi 7', 'Đo kiểm EMC/EMI'],
    status: 'ACTIVE',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'emp-06',
    code: 'MIG-QC-006',
    fullName: 'Bà Vũ Thị Hằng',
    degree: 'Kỹ sư',
    position: 'Trưởng bộ phận Kiểm soát Chất lượng Xuất xưởng (OQC Lead)',
    department: 'Phòng Quản lý Chất lượng (QA/QC)',
    entity: 'MSG',
    phone: '0938.291.744',
    email: 'hang.vt@meritronics.vn',
    joinDate: '20/05/2022',
    skills: ['ISO 9001:2015', 'IPC-A-610', 'Kiểm định FCT/OQC'],
    status: 'ACTIVE',
    updatedAt: '2026-09-01T08:00:00Z'
  }
];

export const INITIAL_ASSETS: ERPAsset[] = [
  {
    id: 'ast-rd-001',
    assetCode: 'MIG-AST-RD-001',
    name: 'Hệ thống Máy Soi X-Ray Kiểm tra Vi mạch BGA & QFN Độ phân giải cao',
    category: 'Thiết bị Đo kiểm R&D',
    department: 'Khối Phần cứng (Hardware R&D)',
    entity: 'MIG',
    serialNumber: 'XRAY-SEC-2024-8821',
    model: 'Scienscope X-Scope 1800 Industrial',
    value: 685000000,
    purchaseDate: '15/03/2024',
    warrantyUntil: '15/03/2027',
    calibrationDate: '10/08/2026',
    status: 'IN_USE',
    holderName: 'Trưởng Khối Thiết kế Phần cứng',
    holderPosition: 'Trưởng Khối Thiết kế Phần cứng',
    holderDept: 'Khối Phần cứng (Hardware R&D)',
    location: 'Phòng Lab R&D Tầng 2 - BT2-15 Trung Văn, Đại Mỗ, Hà Nội',
    specsSummary: 'Ống phát tia X 90kV khép kín, độ phóng đại 450x, kiểm tra rỗng mối hàn BGA/CSP trên bo mạch C8i & WiFi 7.',
    assignmentHistory: [
      {
        id: 'ah-001',
        handoverCode: 'BBBG-TS-2024-001',
        date: '16/03/2024',
        fromPerson: 'Phòng Hành chính - Quản trị Tài sản MIG',
        toPerson: 'Trưởng Khối Thiết kế Phần cứng',
        toPosition: 'Trưởng Khối Thiết kế Phần cứng',
        toDepartment: 'Khối Phần cứng (Hardware R&D)',
        location: 'Phòng Lab R&D Trung Văn, Hà Nội',
        condition: 'Mới 100%, đã hiệu chuẩn đạt chuẩn an toàn bức xạ',
        purpose: 'Phục vụ kiểm tra chất lượng hàn chip BGA và nghiên cứu mẫu EVT/DVT'
      }
    ],
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'ast-rd-002',
    assetCode: 'MIG-AST-RD-002',
    name: 'Bộ Nguồn DC Lập Trình Độ Chính Xác Cao & Hệ Thống Jig ICT/FCT Tự Động',
    category: 'Thiết bị Đo kiểm R&D',
    department: 'Khối Phần cứng (Hardware R&D)',
    entity: 'MIG',
    serialNumber: 'RIGOL-DP932E-99102',
    model: 'Rigol DP932E + MIG Custom FCT Bench v4',
    value: 245000000,
    purchaseDate: '20/06/2024',
    warrantyUntil: '20/06/2027',
    calibrationDate: '15/07/2026',
    status: 'IN_USE',
    holderName: 'TS. Hà Trần Minh',
    holderPosition: 'Giám đốc R&D',
    holderDept: 'Trung tâm R&D MIG',
    location: 'Phòng Thử nghiệm Nhúng - BT2-15 Trung Văn, Đại Mỗ, Hà Nội',
    specsSummary: '3 kênh độc lập 30V/3A, đo dòng ngủ sâu micro-ampere (<2mA) cho thiết bị định vị M8i và vòng đeo an ninh.',
    assignmentHistory: [
      {
        id: 'ah-002',
        handoverCode: 'BBBG-TS-2024-018',
        date: '22/06/2024',
        fromPerson: 'Phòng Quản trị Thiết bị MIG',
        toPerson: 'TS. Hà Trần Minh',
        toPosition: 'Giám đốc R&D',
        toDepartment: 'Trung tâm R&D MIG',
        location: 'Phòng Thử nghiệm Nhúng - Trung Văn, Hà Nội',
        condition: 'Hoạt động tốt 100%, kèm tem hiệu chuẩn VMI',
        purpose: 'Đo kiểm tiêu thụ năng lượng và kiểm thử tự động FCT'
      }
    ],
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'ast-smt-003',
    assetCode: 'MIG-AST-SMT-003',
    name: 'Máy In Kem Hàn Tự Động DEK Horizon & Máy Phân Phối Keo UV Ausbond',
    category: 'Dây chuyền Máy SMT / FA',
    department: 'Khối Công nghệ Sản xuất (PE)',
    entity: 'MSG',
    serialNumber: 'DEK-HRZ-2023-0918',
    model: 'ASM DEK Horizon 03iX + Ausbond UV Dispense',
    value: 1601394101,
    purchaseDate: '10/01/2024',
    warrantyUntil: '10/01/2028',
    calibrationDate: '01/09/2026',
    status: 'IN_USE',
    holderName: 'Bà Vũ Thị Hằng',
    holderPosition: 'Trưởng bộ phận QA/OQC Nhà máy',
    holderDept: 'Nhà máy Meritronics Sài Gòn (Đồng Nai)',
    location: 'Xưởng SMT Line 01 - Ấp Thanh Hóa, Hố Nai, Trảng Bom, Đồng Nai',
    specsSummary: 'Độ chính xác căn chỉnh stencil ±15 micron, tích hợp kiểm tra độ phủ kem hàn SPI 2D/3D tự động.',
    assignmentHistory: [
      {
        id: 'ah-003',
        handoverCode: 'BBBG-TS-2024-005',
        date: '15/01/2024',
        fromPerson: 'Khối Công nghệ Sản xuất MIG',
        toPerson: 'Bà Vũ Thị Hằng',
        toPosition: 'Trưởng bộ phận QA/OQC Nhà máy',
        toDepartment: 'Nhà máy Meritronics Sài Gòn',
        location: 'Xưởng SMT Line 01 - Trảng Bom, Đồng Nai',
        condition: 'Đạt chuẩn vận hành công nghiệp 24/7',
        purpose: 'Vận hành công đoạn số 2 (SPI) & công đoạn số 9 (Potting) trong 11 công đoạn chuẩn'
      }
    ],
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'ast-mech-004',
    assetCode: 'MIG-AST-MECH-004',
    name: 'Hệ Thống Khuôn Ép Nhựa 8-Cavity Độ Chính Xác Cao & Máy Đo Lực Kéo Nén FM204',
    category: 'Khuôn mẫu & Đồ gá Jig',
    department: 'Khối Cơ khí (Mechanical R&D)',
    entity: 'MIG',
    serialNumber: 'MOLD-HA-V3-2025',
    model: '8-Cavity Hot Runner Mold + FM204 Force Gauge',
    value: 1268684979,
    purchaseDate: '05/05/2025',
    warrantyUntil: '05/05/2028',
    calibrationDate: '20/08/2026',
    status: 'IN_USE',
    holderName: 'Quản lý Dự án Xuất khẩu & Liên kết',
    holderPosition: 'Quản lý Dự án Xuất khẩu & Liên kết',
    holderDept: 'Khối Cơ khí & Liên kết Hòa An',
    location: 'Xưởng Đúc ép Khuôn mẫu Liên kết Hòa An - KCN Thuận Thành, Bắc Ninh',
    specsSummary: 'Khuôn thép SKD61 gia công CNC chính xác micromet, công suất 35.000 sản phẩm/tháng cho vỏ C8i và SoftShox V3.',
    assignmentHistory: [
      {
        id: 'ah-004',
        handoverCode: 'BBBG-TS-2025-012',
        date: '10/05/2025',
        fromPerson: 'Ban Tổng Giám đốc MIG',
        toPerson: 'Quản lý Dự án Xuất khẩu & Liên kết',
        toPosition: 'Quản lý Dự án Xuất khẩu & Liên kết',
        toDepartment: 'Khối Cơ khí & Liên kết Hòa An',
        location: 'KCN Thuận Thành, Bắc Ninh',
        condition: 'Khuôn mới 100%, đã thử mẫu T1/T2 đạt chuẩn ASTM',
        purpose: 'Sản xuất chi tiết giảm chấn SoftShox V3 xuất khẩu Hoa Kỳ và vỏ thiết bị C8i'
      }
    ],
    updatedAt: '2026-09-01T08:00:00Z'
  }
];
