import {
  ERPSalesActivity,
  ERPPricePolicy,
  ERPSiteSurvey,
  ERPDeploymentHandover,
  ERPCustomerCareRecord,
  ERPSalesTarget,
  ERPCommissionRecord,
  ERPWarrantyTicket,
  ERPMaintenanceSchedule,
  ERPAuditLog
} from '../types/erp';

export const INITIAL_SALES_ACTIVITIES: ERPSalesActivity[] = [
  {
    id: 'act-001',
    code: 'ACT-2026-001',
    type: 'DEMO',
    title: 'Trình diễn thực tế Thiết bị MIG-4G-C8i & Camera AI MVN-C2i trên xe tuần tra',
    customerId: 'cust-c08',
    customerName: 'Cục Cảnh sát Giao thông (C08) - Ban Quản lý Dự án',
    opportunityId: 'lead-081',
    opportunityCode: 'OPP-2026-081',
    assignedTo: 'Nguyễn Văn Hải (TP Kinh doanh)',
    teamName: 'Khối Khách hàng Chính phủ & An ninh',
    dueDate: '2026-10-25 09:00',
    completedAt: '2026-10-25 11:30',
    status: 'DONE',
    outcome: 'Đạt 100% tiêu chí truyền luồng video H.265 qua APN riêng, độ trễ < 350ms.',
    nextAction: 'Hoàn thiện Báo giá chính thức BG-2026-081/MIG-C08 trình ký số',
    attachmentName: 'Bien_Ban_Thu_Nghiem_Hien_Truong_C08.pdf',
    entity: 'MIG',
    updatedAt: '2026-10-25T11:30:00Z'
  },
  {
    id: 'act-002',
    code: 'ACT-2026-002',
    type: 'CONSULTATION',
    title: 'Họp kỹ thuật tích hợp MIG Network Controller với hệ thống ACS/TR-069 của FPT',
    customerId: 'cust-fpt',
    customerName: 'Công ty Cổ phần Viễn thông FPT (FPT Telecom)',
    opportunityId: 'lead-089',
    opportunityCode: 'OPP-2026-089',
    assignedTo: 'Trần Quốc Bảo',
    teamName: 'Khối Khách hàng Viễn thông & ISP',
    dueDate: '2026-10-30 14:00',
    status: 'PLANNED',
    outcome: 'Đang chuẩn bị kịch bản stress-test 5.000 node đồng thời.',
    nextAction: 'Chốt cấu hình BOM phần cứng WiFi 7 Tri-band để chào giá cuối',
    attachmentName: 'Kien_Truc_TR069_WiFi7_FPT.pdf',
    entity: 'MIG',
    updatedAt: '2026-10-28T09:00:00Z'
  },
  {
    id: 'act-003',
    code: 'ACT-2026-003',
    type: 'SITE_SURVEY',
    title: 'Khảo sát hiện trường 110 Trạm biến áp 110kV/22kV khu vực Đông Anh & Bắc Ninh',
    customerId: 'cust-avic',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    opportunityId: 'lead-092',
    opportunityCode: 'OPP-2026-092',
    assignedTo: 'Lê Đức Thắng',
    teamName: 'Khối Năng lượng & Công nghiệp',
    dueDate: '2026-10-20 08:30',
    status: 'OVERDUE',
    outcome: 'Đã khảo sát 85/110 trạm, còn 25 trạm chờ lịch cắt điện an toàn.',
    nextAction: 'Lập phiếu khảo sát tổng hợp KS-2026-012 để khóa khối lượng cảm biến',
    attachmentName: 'So_Do_Lap_Dat_TBA_AVIC.xlsx',
    entity: 'MIG',
    updatedAt: '2026-10-22T16:00:00Z'
  },
  {
    id: 'act-004',
    code: 'ACT-2026-004',
    type: 'CALL',
    title: 'Gọi điện chăm sóc định kỳ & rà soát nhu cầu mở rộng lô 2.000 thiết bị C8i Giai đoạn 3',
    customerId: 'cust-jact',
    customerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    assignedTo: 'Nguyễn Văn Hải (TP Kinh doanh)',
    teamName: 'Khối Doanh nghiệp B2B Nội địa',
    dueDate: '2026-10-31 10:00',
    status: 'IN_PROGRESS',
    outcome: 'Khách hàng đánh giá cao tỷ lệ ổn định 99.8% của lô 1.500 bộ đã bàn giao.',
    nextAction: 'Gửi đề xuất gia hạn gói thuê bao máy chủ MIG Smartcar năm 2027',
    entity: 'MIG',
    updatedAt: '2026-10-29T08:00:00Z'
  }
];

// KD04 — Reuses ProductItem codes from migData.ts (Phân hệ 07)
export const INITIAL_PRICE_POLICIES: ERPPricePolicy[] = [
  {
    id: 'prc-001',
    code: 'BGIA-HW-C8I',
    productCode: 'MIG-4G-C8i',
    productName: 'Thiết bị Giám sát Hành trình Ô tô Hợp chuẩn 4G LTE (MIG-4G-C8i)',
    description: 'Thiết bị GSHT hợp chuẩn QCVN 31:2014/BGTVT & QCVN 12:2015/BTTTT, tích hợp GNSS đa hệ, đầu đọc RFID và kết nối liên thông hệ thống điều hành thông minh.',
    firmwareVersion: 'v4.8.2-prod (GitLab 3a9f02e)',
    bomCode: 'BOM-C8I-REV3.2',
    warrantyMonths: 24,
    hardwareFeatures: [
      'Vi xử lý ARM Cortex-M4 32-bit công nghiệp',
      'Modem 4G LTE Cat-1 / Fallback 2G đa băng tần',
      'Định vị đa hệ GNSS (GPS + GLONASS + BeiDou)',
      'Cổng giao tiếp RS232, RS485, CANbus J1939, 1-Wire',
      'Đầu đọc thẻ tài xế RFID chuẩn QCVN 31/BGTVT',
      'Nguồn rộng 9V–36V DC chống xung quá áp & đảo cực'
    ],
    softwareFeatures: [
      'Nâng cấp Firmware từ xa FOTA (GitLab CI/CD)',
      'Truyền dữ liệu thời gian thực 10s/lần về MIG Smartcar Cloud',
      'Cảnh báo quá tốc độ, thời gian lái xe liên tục > 4 giờ',
      'Tích hợp Webhook / REST API đồng bộ ERP/TMS khách hàng',
      'Báo cáo nhiên liệu, nhiệt độ thùng lạnh & trạng thái động cơ CANbus'
    ],
    smartSystemLinks: [
      {
        id: 'lnk-c8i-1',
        systemCode: 'SYS-SMARTCAR-CLOUD',
        systemName: 'Nền tảng Quản trị Đội xe MIG Smartcar IoT Cloud',
        category: 'IOT_CLOUD',
        protocol: 'MQTTs / TLS 1.3 (Protobuf)',
        endpointOrTopic: 'mqtts://iot.mig.com.vn:8883/v1/c8i/telemetry',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Đồng bộ vị trí GPS, tốc độ, trạng thái ACC và chẩn đoán từ xa FOTA'
      },
      {
        id: 'lnk-c8i-2',
        systemCode: 'SYS-BCA-C08-GATEWAY',
        systemName: 'Cổng Dữ liệu Quốc gia Cục CSGT (C08) & Bộ GTVT',
        category: 'GOV_GATEWAY',
        protocol: 'HTTPS / TCP Chuẩn QCVN 31',
        endpointOrTopic: 'https://gsht.csgt.bocongan.gov.vn/api/v2/stream',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Truyền dữ liệu bắt buộc theo quy chuẩn QCVN 31:2014/BGTVT'
      },
      {
        id: 'lnk-c8i-3',
        systemCode: 'SYS-CLIENT-TMS',
        systemName: 'Hệ thống ERP / TMS Điều vận Thông minh của Khách hàng B2B',
        category: 'CUSTOMER_SMART_SYSTEM',
        protocol: 'REST API / Webhook JSON',
        endpointOrTopic: 'https://erp-gateway.customer-b2b.vn/webhooks/mig-telemetry',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Đẩy dữ liệu hành trình, định mức nhiên liệu & cảnh báo tức thời sang ERP khách hàng'
      },
      {
        id: 'lnk-c8i-4',
        systemCode: 'SYS-ERP-07-BOM',
        systemName: 'Phân hệ 07 — Sản phẩm, Cấu hình BOM & GitLab Firmware',
        category: 'INTERNAL_ERP',
        protocol: 'Internal ERP Sync',
        endpointOrTopic: '07_SAN_PHAM_CAU_HINH / BOM-C8I-REV3.2',
        syncStatus: 'ACTIVE',
        subsystemTarget: '07_SAN_PHAM_CAU_HINH',
        dataFlowSummary: 'Đồng bộ cấu hình linh kiện BOM, lịch sử ECN và phiên bản Firmware xuất xưởng'
      }
    ],
    serviceType: 'HARDWARE',
    billingCycle: 'ONE_TIME',
    unit: 'Bộ',
    customerCategory: 'Tất cả nhóm khách hàng',
    listPrice: 1850000,
    costPrice: 1180000,
    vatRate: 10,
    maxAutoDiscountPercent: 8,
    validFrom: '01/01/2026',
    validTo: '31/12/2026',
    approvalStatus: 'ACTIVE',
    priceHistory: [
      {
        date: '01/01/2026',
        actor: 'Ông Sử Từ Tân (Tổng Giám đốc)',
        oldPrice: 1950000,
        newPrice: 1850000,
        note: 'Tối ưu giá thành sản xuất SMT loạt lớn tại Nhà máy Đồng Nai'
      }
    ],
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'prc-002',
    code: 'BGIA-HW-WF7',
    productCode: 'MIG-NET-WF7',
    productName: 'Bộ Định Tuyến Không Dây Công Nghiệp WiFi 7 Tri-band (MIG-NET-WF7)',
    description: 'Thiết bị đầu cuối WiFi 7 chuẩn IEEE 802.11be tốc độ cao hỗ trợ MLO 2.4/5/6 GHz, quản trị tập trung qua đám mây nhà mạng và doanh nghiệp.',
    firmwareVersion: 'v0.9.4-evt (GitLab 77e810a)',
    bomCode: 'BOM-WF7-REV1.4',
    warrantyMonths: 36,
    hardwareFeatures: [
      'Chipset WiFi 7 Tri-band (2.4GHz / 5GHz / 6GHz) chuẩn 802.11be',
      'Độ rộng kênh 320MHz, điều chế 4096-QAM, Multi-Link Operation (MLO)',
      'Cổng WAN/LAN 10GbE SFP+ & 2.5GbE PoE+ công nghiệp',
      'Ăng-ten MIMO 4x4 độ lợi cao, tản nhiệt hợp kim nhôm nguyên khối'
    ],
    softwareFeatures: [
      'Quản trị đám mây tập trung qua MIG Network Controller',
      'Hỗ trợ giao thức nhà mạng TR-069 / TR-369 (USP) tự động cấu hình',
      'Bảo mật WPA3-Enterprise, VLAN Segmentation & SD-WAN Failover',
      'AI WiFi Doctor tự động tối ưu kênh sóng và công suất phát'
    ],
    smartSystemLinks: [
      {
        id: 'lnk-wf7-1',
        systemCode: 'SYS-NET-CONTROLLER',
        systemName: 'Nền tảng MIG Network Controller Cloud (Bản quyền 8578/2022/QTG)',
        category: 'IOT_CLOUD',
        protocol: 'TLS 1.3 / gRPC / WebSockets',
        endpointOrTopic: 'wss://netctrl.mig.com.vn/v2/controller',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Quản lý tập trung hàng chục nghìn Access Point/Router không cần phần cứng tại chỗ'
      },
      {
        id: 'lnk-wf7-2',
        systemCode: 'SYS-ISP-ACS',
        systemName: 'Hệ thống Quản trị Thuê bao Thông minh ACS TR-069/TR-369 của Nhà mạng (FPT/VNPT/Viettel)',
        category: 'CUSTOMER_SMART_SYSTEM',
        protocol: 'CWMP TR-069 / USP TR-369',
        endpointOrTopic: 'https://acs.telecom-partner.vn:7547/cwmpWeb/WGCPEMgt',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Zero-touch provisioning, chẩn đoán chất lượng đường truyền thuê bao tự động'
      }
    ],
    serviceType: 'HARDWARE',
    billingCycle: 'ONE_TIME',
    unit: 'Bộ',
    customerCategory: 'Tập đoàn Viễn thông / Điện lực',
    listPrice: 2450000,
    costPrice: 1620000,
    vatRate: 10,
    maxAutoDiscountPercent: 10,
    validFrom: '01/01/2026',
    validTo: '31/12/2026',
    approvalStatus: 'ACTIVE',
    priceHistory: [
      {
        date: '15/03/2026',
        actor: 'TS. Hà Trần Minh (Chủ tịch HĐ Cố vấn)',
        oldPrice: 2600000,
        newPrice: 2450000,
        note: 'Chính sách giá sỉ cho nhà mạng viễn thông từ 1.000 thiết bị'
      }
    ],
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'prc-003',
    code: 'BGIA-HW-E08',
    productCode: 'MIG-GW-E08',
    productName: 'Tủ Trung Tâm Thu Thập Dữ Liệu & Giám Sát Trạm Biến Áp Thông Minh (MIG-GW-E08)',
    description: 'Hệ thống Gateway công nghiệp giám sát nhiệt độ đầu cáp, dòng rò, phóng điện cục bộ và cảnh báo cháy nổ trạm biến áp 110kV/22kV.',
    firmwareVersion: 'v3.1.0-grid (GitLab e08grid)',
    bomCode: 'BOM-GWE08-REV2.1',
    warrantyMonths: 24,
    hardwareFeatures: [
      'Cách ly quang học RS485 2.5kV & chống xung sét lan truyền 6kV',
      'Thu nhận đồng thời 64 cảm biến nhiệt độ đầu cáp không dây RF 433MHz',
      'Tích hợp 12 kênh đo biến dòng CT (KDE16080SLC) & cảm biến khói/nhiệt/mở cửa',
      'Vỏ tủ thép sơn tĩnh điện IP65 kèm ắc-quy dự phòng UPS 24 giờ'
    ],
    softwareFeatures: [
      'Chuẩn giao thức ngành điện IEC 60870-5-104, IEC 61850 & Modbus TCP/RTU',
      'Thuật toán AI dự báo quá nhiệt thanh cái & cảnh báo sớm sự cố phóng điện',
      'Đồng bộ trực tiếp về hệ thống SCADA Trung tâm Điều độ Điện lực'
    ],
    smartSystemLinks: [
      {
        id: 'lnk-e08-1',
        systemCode: 'SYS-EVN-SCADA',
        systemName: 'Hệ thống SCADA / DMS Điều độ Lưới điện Thông minh của Khách hàng Điện lực',
        category: 'CUSTOMER_SMART_SYSTEM',
        protocol: 'IEC 60870-5-104 / IEC 61850',
        endpointOrTopic: 'tcp://10.144.82.10:2404/iec104-substation',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Truyền thông số nhiệt độ đầu cáp, dòng tải 3 pha và cảnh báo rơ-le bảo vệ thời gian thực'
      },
      {
        id: 'lnk-e08-2',
        systemCode: 'SYS-ERP-09-SERIAL',
        systemName: 'Phân hệ 09 — Kho & Truy xuất Serial / Hiệu chuẩn Cảm biến',
        category: 'INTERNAL_ERP',
        protocol: 'Internal ERP Sync',
        endpointOrTopic: '09_KHO_TRUY_XUAT / LOT-E08-2026',
        syncStatus: 'ACTIVE',
        subsystemTarget: '09_KHO_TRUY_XUAT',
        dataFlowSummary: 'Quản lý danh mục Serial tủ Gateway và chứng chỉ kiểm định cảm biến đi kèm'
      }
    ],
    serviceType: 'HARDWARE',
    billingCycle: 'ONE_TIME',
    unit: 'Tủ / Hệ thống',
    customerCategory: 'Tập đoàn Viễn thông / Điện lực',
    listPrice: 38500000,
    costPrice: 24200000,
    vatRate: 10,
    maxAutoDiscountPercent: 5,
    validFrom: '01/01/2026',
    validTo: '31/12/2026',
    approvalStatus: 'ACTIVE',
    priceHistory: [],
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'prc-004',
    code: 'BGIA-SW-SMARTCAR',
    productCode: 'MIG-SW-SMARTCAR',
    productName: 'Thuê bao Nền tảng Quản trị Đội xe & Giám sát Hành trình MIG Smartcar Cloud',
    description: 'Bản quyền phần mềm đám mây (Số 8577/2022/QTG) quản trị phương tiện vận tải, phân tích hành vi lái xe AI ADAS/DMS và kết nối API đa nền tảng.',
    firmwareVersion: 'Cloud v5.4-Release',
    bomCode: 'SW-LIC-SMARTCAR',
    warrantyMonths: 12,
    hardwareFeatures: [
      'Hạ tầng cụm máy chủ Cloud High-Availability đặt tại Data Center Tier-3 Việt Nam',
      'Tương thích đa thiết bị: MIG-4G-C8i, Camera AI MVN-C2i, MIG-4G-M8i'
    ],
    softwareFeatures: [
      'Giám sát bản đồ số GIS trực tuyến, tua lại lịch sử hành trình 12 tháng',
      'Nhận diện khuôn mặt tài xế, cảnh báo buồn ngủ (DMS) & va chạm sớm (ADAS)',
      'Truyền phát Video trực tuyến H.265 chuẩn WebRTC/RTSP độ trễ < 350ms',
      'Cổng OpenAPI / Webhook tích hợp hai chiều với SAP, Oracle, Odoo, TMS khách hàng',
      'Báo cáo chuẩn Bộ GTVT, Cục CSGT (C08) và biểu đồ phân tích hiệu suất đội xe'
    ],
    smartSystemLinks: [
      {
        id: 'lnk-sw-1',
        systemCode: 'SYS-CLIENT-ERP-API',
        systemName: 'Cổng Tích hợp OpenAPI / Webhook sang ERP & App Thông minh của Khách hàng',
        category: 'CUSTOMER_SMART_SYSTEM',
        protocol: 'RESTful OpenAPI 3.0 + OAuth2 Webhook',
        endpointOrTopic: 'https://api.smartcar.mig.com.vn/v3/partner-bridge',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Cung cấp SDK, Webhook sự kiện hành trình, nhiên liệu, lệnh điều xe tự động cho khách hàng'
      },
      {
        id: 'lnk-sw-2',
        systemCode: 'SYS-ERP-KD09-RENEWAL',
        systemName: 'Phân hệ KD09 — Tự động Cảnh báo Gia hạn Thuê bao & Tái ký Hợp đồng',
        category: 'INTERNAL_ERP',
        protocol: 'Internal ERP Event',
        endpointOrTopic: 'KD09 / AUTO_RENEWAL_TRIGGER',
        syncStatus: 'ACTIVE',
        subsystemTarget: 'KD09',
        dataFlowSummary: 'Tự động tạo nhắc việc tái ký trước 30/60/90 ngày khi license sắp hết hạn'
      }
    ],
    serviceType: 'SUBSCRIPTION',
    billingCycle: 'ANNUAL',
    unit: 'License / Xe / Năm',
    customerCategory: 'Tất cả nhóm khách hàng',
    listPrice: 720000,
    costPrice: 180000,
    vatRate: 8,
    maxAutoDiscountPercent: 15,
    validFrom: '01/01/2026',
    validTo: '31/12/2026',
    approvalStatus: 'ACTIVE',
    priceHistory: [],
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'prc-005',
    code: 'BGIA-BUNDLE-FLEET',
    productCode: 'COMBO-C8I-SMARTCAR',
    productName: 'Gói Combo Trọn Gói: Thiết bị MIG-4G-C8i + SIM Data M2M + 12 Tháng MIG Smartcar + Lắp đặt',
    description: 'Giải pháp chìa khóa trao tay (Turnkey Bundle) bao gồm thiết bị phần cứng hợp chuẩn, SIM M2M APN riêng, bản quyền phần mềm 12 tháng và lắp đặt tận nơi.',
    firmwareVersion: 'Bundle v2026.4',
    bomCode: 'BOM-COMBO-FLEET01',
    warrantyMonths: 24,
    hardwareFeatures: [
      '01 Bộ thiết bị chính MIG-4G-C8i (kèm ăng-ten GPS/4G & đầu đọc thẻ RFID)',
      '01 SIM M2M Công nghiệp đa mạng (Viettel/Vinaphone/Mobifone) gắn chip chống rung',
      'Bộ dây nguồn chống cháy chuẩn ô tô kèm cầu chì bảo vệ kép'
    ],
    softwareFeatures: [
      '12 Tháng bản quyền nền tảng MIG Smartcar Cloud & Mobile App (iOS/Android)',
      'Tích hợp sẵn luồng truyền dữ liệu lên Tổng cục Đường bộ / Cục CSGT',
      'Kích hoạt sẵn cổng Webhook đẩy dữ liệu về phần mềm điều vận của khách hàng'
    ],
    smartSystemLinks: [
      {
        id: 'lnk-cb-1',
        systemCode: 'SYS-SMARTCAR-CLOUD',
        systemName: 'Nền tảng MIG Smartcar Cloud & App Di động Quản trị Đội xe',
        category: 'IOT_CLOUD',
        protocol: 'MQTTs / HTTPS REST',
        endpointOrTopic: 'mqtts://iot.mig.com.vn:8883/v1/combo-fleet',
        syncStatus: 'ACTIVE',
        dataFlowSummary: 'Tự động kích hoạt đồng bộ Serial phần cứng + SIM M2M + Tài khoản khách hàng ngay khi nghiệm thu'
      },
      {
        id: 'lnk-cb-2',
        systemCode: 'SYS-ERP-KD05-QUOTE',
        systemName: 'Phân hệ KD05 & KD11 — Liên kết Báo giá Nhanh & Bảo hành SLA theo Serial',
        category: 'INTERNAL_ERP',
        protocol: 'Internal ERP Sync',
        endpointOrTopic: 'KD05_BAO_GIA & KD11_BAO_HANH',
        syncStatus: 'ACTIVE',
        subsystemTarget: 'KD05',
        dataFlowSummary: 'Chuyển trực tiếp cấu hình gói Combo sang Báo giá KD05 và kích hoạt bảo hành 24 tháng tại KD11'
      }
    ],
    serviceType: 'BUNDLE',
    billingCycle: 'ONE_TIME',
    unit: 'Gói trọn bộ / Xe',
    customerCategory: 'Doanh nghiệp B2B Nội địa',
    listPrice: 2490000,
    costPrice: 1450000,
    vatRate: 10,
    maxAutoDiscountPercent: 7,
    bundleItems: ['MIG-4G-C8i', 'MIG-SW-SMARTCAR', 'MIG-SRV-INST'],
    validFrom: '01/01/2026',
    validTo: '31/12/2026',
    approvalStatus: 'ACTIVE',
    priceHistory: [],
    entity: 'MIG',
    updatedAt: '2026-09-01T08:00:00Z'
  }
];

export const INITIAL_SURVEYS: ERPSiteSurvey[] = [
  {
    id: 'srv-001',
    code: 'KS-2026-001',
    customerId: 'cust-c08',
    customerName: 'Cục Cảnh sát Giao thông (C08) - Ban Quản lý Dự án',
    opportunityId: 'lead-081',
    opportunityCode: 'OPP-2026-081',
    surveyDate: '10/09/2026',
    location: 'Trung tâm Chỉ huy Giao thông - 112 Lê Duẩn, Hoàn Kiếm, Hà Nội',
    currentStatusSummary: 'Đội xe tuần tra đặc chủng sử dụng nguồn 12V/24V, yêu cầu chống rung xóc quân sự và truyền hình ảnh trực tiếp về Trung tâm Chỉ huy.',
    technicalRequirements: 'Chuẩn QCVN 31:2014/BGTVT, kết nối APN riêng bảo mật IPsec VPN, mã hóa luồng dữ liệu AES-256, chống nước IP67.',
    proposedSolution: 'Trang bị 1.200 bộ MIG-4G-C8i + 800 Camera AI MVN-C2i + Cụm Server On-Premise MIG Smartcar đặt tại DC nội bộ C08.',
    hardwareBomSummary: '1.200x MIG-4G-C8i (Rev 3.2) + 800x MVN-C2i + 1.200x Anten GPS/4G ngoài trời',
    salesOwner: 'Nguyễn Văn Hải (TP Kinh doanh)',
    technicalEngineer: 'KS. Trần Đức Minh (Trưởng Khối Phần cứng R&D)',
    attachmentDocs: 'Ho_So_Khao_Sat_Ky_Thuat_C08_Signed.pdf',
    status: 'QUOTED',
    entity: 'MIG',
    updatedAt: '2026-09-12T10:00:00Z'
  },
  {
    id: 'srv-002',
    code: 'KS-2026-002',
    customerId: 'cust-avic',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    opportunityId: 'lead-092',
    opportunityCode: 'OPP-2026-092',
    surveyDate: '18/09/2026',
    location: '110 Trạm biến áp phân phối tại KCN Bắc Thăng Long & KCN Quế Võ',
    currentStatusSummary: 'Các trạm biến áp hiện tại đo nhiệt độ thủ công, nhiễu điện từ trường cao xung quanh thanh cái trung thế.',
    technicalRequirements: 'Cách ly quang RS485 2.5kV, cảm biến nhiệt độ đầu cáp không dây tự nuôi nguồn, giao thức IEC 60870-5-104 về SCADA.',
    proposedSolution: 'Lắp đặt 110 tủ Gateway MIG-GW-E08 kèm 990 cảm biến nhiệt độ đầu cáp và 330 biến dòng KDE16080SLC.',
    hardwareBomSummary: '110x Tủ MIG-GW-E08 + 990x Sensor RF-Temp + 330x CT KDE16080SLC',
    salesOwner: 'Lê Đức Thắng',
    technicalEngineer: 'TS. Hà Trần Minh (Chủ tịch HĐ Cố vấn & Giám đốc R&D)',
    attachmentDocs: 'Ban_Ve_Dau_Noi_Nhi_Thu_TBA_AVIC.dwg',
    status: 'SOLUTION_APPROVED',
    entity: 'MIG',
    updatedAt: '2026-09-20T14:00:00Z'
  }
];

export const INITIAL_DEPLOYMENT_HANDOVERS: ERPDeploymentHandover[] = [
  {
    id: 'hdv-001',
    code: 'BGDA-2026-001',
    contractId: 'ct-2025-jact',
    contractCode: '01/2025/HĐKT/JACT-MIG',
    customerId: 'cust-jact',
    customerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    projectCode: 'PRJ-SAOMOC-C8I',
    projectName: 'Dự án Cung cấp 3.500 Thiết bị Giám sát Hành trình MIG-4G-C8i & Nền tảng MIG Smartcar',
    handoverDate: '05/01/2026',
    deadlineDate: '30/06/2026',
    salesOwner: 'Nguyễn Văn Hải (TP Kinh doanh)',
    techLead: 'KS. Trần Đức Minh',
    committedFeatures: 'Giám sát vị trí GPS/Beidou thời gian thực 10 giây/lần, đọc thẻ tài xế RFID, cảnh báo quá tốc độ, nâng cấp OTA từ xa.',
    hardwareConfig: '3.500 Bộ MIG-4G-C8i (Firmware v3.4.2-release, BOM v3.2)',
    scopeIncluded: 'Cung cấp thiết bị phần cứng, bàn giao tại kho Hà Nội, cấp tài khoản quản trị MIG Smartcar và bảo hành 24 tháng.',
    scopeExcluded: 'Không bao gồm chi phí thuê bao SIM 4G hàng tháng từ năm thứ 2 và nhân công tháo lắp tại các tỉnh ngoài Hà Nội/TP.HCM.',
    acceptanceCriteria: 'Tỷ lệ thiết bị kết nối liên tục >= 99.5% trong 7 ngày chạy thử tải; đầy đủ tem hợp quy QCVN 31:2014/BGTVT.',
    financials: {
      contractValue: 6475000000,
      collectedAmount: 6475000000,
      hardwareBomCost: 4025000000,
      softwareCloudCost: 245000000,
      deploymentLaborCost: 310000000,
      commissionAndBonusCost: 195000000,
      warrantyReserveCost: 130000000
    },
    roleAssignments: [
      {
        id: 'role-sm-1',
        personName: 'Quản trị viên Hệ thống',
        department: 'Ban Tổng Giám đốc & R&D',
        roleTitle: 'PROJECT_DIRECTOR',
        roleLabel: 'Giám đốc Dự án (Project Director)',
        responsibility: 'Phê duyệt ngân sách, cấu hình kiến trúc IoT tổng thể và kiểm soát biên lợi nhuận ròng dự án.',
        allocationPercent: 25,
        bonusWeightPercent: 20
      },
      {
        id: 'role-sm-2',
        personName: 'KS. Trần Đức Minh',
        department: 'Phòng Triển khai Dự án MIG',
        roleTitle: 'PROJECT_MANAGER',
        roleLabel: 'Quản lý Dự án (Project Manager - PM)',
        responsibility: 'Điều phối tiến độ sản xuất 3.500 bộ C8i, nghiệm thu kỹ thuật với Sao Mộc và bàn giao đúng hạn.',
        allocationPercent: 100,
        bonusWeightPercent: 30
      },
      {
        id: 'role-sm-3',
        personName: 'Nguyễn Văn Hải (TP Kinh doanh)',
        department: 'Phòng Kinh doanh',
        roleTitle: 'SALES_OWNER',
        roleLabel: 'Chủ trì Hợp đồng & Quan hệ KH (AM)',
        responsibility: 'Quản lý hợp đồng 01/2025/HĐKT/JACT-MIG, đôn đốc nghiệm thu tài chính và thu hồi 100% công nợ.',
        allocationPercent: 40,
        bonusWeightPercent: 25
      },
      {
        id: 'role-sm-4',
        personName: 'KS. Lê Hoàng Nam',
        department: 'Nhà máy Meritronics & QA/QC',
        roleTitle: 'QA_ACCEPTANCE',
        roleLabel: 'Kỹ sư QA/QC & Kiểm định QCVN31',
        responsibility: 'Kiểm định FPY 100% lô thiết bị xuất xưởng, dán tem hợp quy và kích hoạt bảo hành điện tử theo Serial.',
        allocationPercent: 80,
        bonusWeightPercent: 25
      }
    ],
    contractTasks: [
      {
        id: 'ctask-sm-1',
        taskCode: 'NV-SM-01',
        title: 'Chốt phụ lục kỹ thuật, lịch giao hàng 2 đợt & tạm ứng 30% hợp đồng',
        assigneeName: 'Nguyễn Văn Hải (TP Kinh doanh)',
        roleLabel: 'Chủ trì Hợp đồng (AM)',
        dueDate: '15/01/2026',
        status: 'COMPLETED',
        progressPercent: 100,
        kpiMetricName: 'Tỷ lệ thu tiền tạm ứng & ký phụ lục đúng hạn',
        kpiTargetValue: 'Đạt 100% tạm ứng trong 10 ngày',
        kpiActualValue: 'Thu đủ 1,9425 tỷ trong 7 ngày',
        kpiWeightPercent: 25,
        kpiScorePercent: 100,
        deliverableNote: 'UNC Vietcombank & Phụ lục PL01 đã lưu kho hồ sơ số'
      },
      {
        id: 'ctask-sm-2',
        taskCode: 'NV-SM-02',
        title: 'Sản xuất SMT, nạp Firmware v3.4.2 & QC 3.500 bộ MIG-4G-C8i',
        assigneeName: 'KS. Lê Hoàng Nam',
        roleLabel: 'Kỹ sư QA/QC & Sản xuất',
        dueDate: '10/05/2026',
        status: 'COMPLETED',
        progressPercent: 100,
        kpiMetricName: 'Tỷ lệ đạt chất lượng lần đầu (FPY) & Tiến độ xuất kho',
        kpiTargetValue: 'FPY >= 99.2%, đúng hạn 100%',
        kpiActualValue: 'FPY đạt 99.6%, vượt tiến độ 3 ngày',
        kpiWeightPercent: 35,
        kpiScorePercent: 100,
        deliverableNote: 'Biên bản KCS 3.500 Serial & Chứng nhận QCVN 31'
      },
      {
        id: 'ctask-sm-3',
        taskCode: 'NV-SM-03',
        title: 'Tích hợp luồng dữ liệu 3.500 xe lên MIG Smartcar & Nghiệm thu tổng thể',
        assigneeName: 'KS. Trần Đức Minh',
        roleLabel: 'Quản lý Dự án (PM)',
        dueDate: '22/05/2026',
        status: 'COMPLETED',
        progressPercent: 100,
        kpiMetricName: 'Tỷ lệ thiết bị Online liên tục & Ký biên bản nghiệm thu',
        kpiTargetValue: 'Online >= 99.5% trong 7 ngày',
        kpiActualValue: 'Online đạt 99.84%, KH ký nghiệm thu 100%',
        kpiWeightPercent: 40,
        kpiScorePercent: 100,
        deliverableNote: 'Biên bản nghiệm thu tổng thể ngày 22/05/2026'
      }
    ],
    milestones: [
      {
        id: 'ms-1',
        name: 'Bàn giao Đợt 1 (1.500 bộ MIG-4G-C8i kèm danh sách Serial)',
        owner: 'Nhà máy Meritronics Sài Gòn',
        dueDate: '15/02/2026',
        status: 'DONE'
      },
      {
        id: 'ms-2',
        name: 'Bàn giao Đợt 2 (2.000 bộ MIG-4G-C8i & Nghiệm thu tổng thể)',
        owner: 'Phòng Triển khai Dự án MIG',
        dueDate: '20/05/2026',
        status: 'DONE'
      },
      {
        id: 'ms-3',
        name: 'Kích hoạt hồ sơ Bảo hành điện tử 24 tháng theo Serial',
        owner: 'Trung tâm CSKH & Bảo hành',
        dueDate: '25/05/2026',
        status: 'DONE'
      }
    ],
    customerConfirmed: true,
    customerConfirmedAt: '22/05/2026 15:30',
    warrantyActivated: true,
    warrantyRecordCode: 'BH-SAOMOC-2026-2028',
    status: 'WARRANTY_ACTIVE',
    entity: 'MIG',
    updatedAt: '2026-05-25T10:00:00Z'
  },
  {
    id: 'hdv-002',
    code: 'BGDA-2026-002',
    contractId: 'ct-2025-avic',
    contractCode: '0110/2025/AVIC-MIG',
    customerId: 'cust-avic',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    projectCode: 'PRJ-AVIC-TBA',
    projectName: 'Dự án Hệ thống Giám sát & Cảnh báo Sớm 85 Trạm Biến Áp Trung Thế AVIC (SCADA IEC-104)',
    handoverDate: '12/10/2025',
    deadlineDate: '30/11/2026',
    salesOwner: 'Lê Đức Thắng',
    techLead: 'KS. Trần Đức Minh',
    committedFeatures: 'Thu thập thông số dòng/áp/nhiệt độ 24/7, cảnh báo quá nhiệt tức thời qua SMS/App và đẩy dữ liệu IEC-104 về trung tâm điều độ.',
    hardwareConfig: '85 Tủ trung tâm MIG-GW-E08 + 765 Cảm biến nhiệt độ + 255 Biến dòng KDE16080SLC',
    scopeIncluded: 'Sản xuất tủ trung tâm, cấu hình phần mềm thu thập dữ liệu, hướng dẫn đấu nối tại hiện trường.',
    scopeExcluded: 'Không bao gồm thi công cáp ngầm trung thế và phí cắt điện lưới địa phương.',
    acceptanceCriteria: 'Đo kiểm cách điện đạt chuẩn IEC, sai số đo lường dòng/áp < 0.5%, nghiệm thu đóng điện từng phân đoạn.',
    financials: {
      contractValue: 4850000000,
      collectedAmount: 2910000000,
      hardwareBomCost: 2680000000,
      softwareCloudCost: 320000000,
      deploymentLaborCost: 440000000,
      commissionAndBonusCost: 145000000,
      warrantyReserveCost: 95000000
    },
    roleAssignments: [
      {
        id: 'role-avic-1',
        personName: 'KS. Trần Đức Minh',
        department: 'Khối Kỹ thuật & Triển khai Dự án',
        roleTitle: 'PROJECT_MANAGER',
        roleLabel: 'Quản lý Dự án (Project Manager - PM)',
        responsibility: 'Chỉ huy lắp đặt 85 trạm biến áp, phối hợp lịch cắt điện với Điện lực và nghiệm thu đóng điện.',
        allocationPercent: 100,
        bonusWeightPercent: 35
      },
      {
        id: 'role-avic-2',
        personName: 'Lê Đức Thắng',
        department: 'Phòng Kinh doanh Dự án B2B',
        roleTitle: 'SALES_OWNER',
        roleLabel: 'Chủ trì Hợp đồng & Thu hồi Công nợ (AM)',
        responsibility: 'Phụ trách nghiệm thu thanh toán từng đợt với AVIC và mở rộng gói Giai đoạn 2 (110 trạm).',
        allocationPercent: 50,
        bonusWeightPercent: 25
      },
      {
        id: 'role-avic-3',
        personName: 'KS. Vũ Quang Huy',
        department: 'Trung tâm R&D & Giải pháp IoT',
        roleTitle: 'SOLUTION_ARCHITECT',
        roleLabel: 'Kiến trúc sư Giải pháp SCADA / IEC-104',
        responsibility: 'Cấu hình giao thức IEC-60870-5-104 kết nối Trung tâm Điều độ AVIC và hiệu chuẩn thuật toán cảnh báo nhiệt.',
        allocationPercent: 75,
        bonusWeightPercent: 20
      },
      {
        id: 'role-avic-4',
        personName: 'KS. Phạm Văn Kiên',
        department: 'Đội Thi công Hiện trường',
        roleTitle: 'DEPLOYMENT_LEAD',
        roleLabel: 'Đội trưởng Lắp đặt & Đo kiểm Hiện trường',
        responsibility: 'Đấu nối tủ MIG-GW-E08, biến dòng KDE16080SLC và đo kiểm cách điện tại 85 trạm.',
        allocationPercent: 100,
        bonusWeightPercent: 20
      }
    ],
    contractTasks: [
      {
        id: 'ctask-avic-1',
        taskCode: 'NV-AVIC-01',
        title: 'Sản xuất, lắp ráp & nghiệm thu Giai đoạn 1 (50 Tủ MIG-GW-E08)',
        assigneeName: 'KS. Trần Đức Minh',
        roleLabel: 'Quản lý Dự án (PM)',
        dueDate: '15/06/2026',
        status: 'COMPLETED',
        progressPercent: 100,
        kpiMetricName: 'Tiến độ bàn giao GĐ1 & Nghiệm thu đóng điện an toàn',
        kpiTargetValue: '50/50 trạm đóng điện an toàn 100%',
        kpiActualValue: 'Hoàn thành 50/50 trạm, sai số < 0.32%',
        kpiWeightPercent: 35,
        kpiScorePercent: 100,
        deliverableNote: 'Đã nghiệm thu GĐ1 & thu 60% giá trị hợp đồng (2,91 tỷ)'
      },
      {
        id: 'ctask-avic-2',
        taskCode: 'NV-AVIC-02',
        title: 'Cấu hình cổng truyền dữ liệu SCADA IEC-104 & Cảnh báo AI phóng điện cục bộ',
        assigneeName: 'KS. Vũ Quang Huy',
        roleLabel: 'Kiến trúc sư Giải pháp SCADA',
        dueDate: '30/10/2026',
        status: 'COMPLETED',
        progressPercent: 100,
        kpiMetricName: 'Độ trễ gói tin IEC-104 & Độ chính xác cảnh báo',
        kpiTargetValue: 'Độ trễ < 250ms, Uptime >= 99.9%',
        kpiActualValue: 'Độ trễ 140ms, Uptime 99.95%',
        kpiWeightPercent: 25,
        kpiScorePercent: 100,
        deliverableNote: 'Biên bản kiểm thử kết nối SCADA AVIC đạt 100%'
      },
      {
        id: 'ctask-avic-3',
        taskCode: 'NV-AVIC-03',
        title: 'Lắp đặt, đấu nối biến dòng & hiệu chuẩn 35 Tủ MIG-GW-E08 Giai đoạn 2',
        assigneeName: 'KS. Phạm Văn Kiên',
        roleLabel: 'Đội trưởng Lắp đặt Hiện trường',
        dueDate: '15/11/2026',
        status: 'IN_PROGRESS',
        progressPercent: 72,
        kpiMetricName: 'Số trạm lắp đặt hoàn tất / tuần & An toàn lao động tuyệt đối',
        kpiTargetValue: '35/35 trạm trước 15/11/2026',
        kpiActualValue: 'Đã hoàn tất 23/35 trạm (còn 12 trạm)',
        kpiWeightPercent: 25,
        kpiScorePercent: 75,
        deliverableNote: 'Đang chờ lô 120 biến dòng KDE16080SLC thông quan để lắp 12 trạm cuối'
      },
      {
        id: 'ctask-avic-4',
        taskCode: 'NV-AVIC-04',
        title: 'Nghiệm thu quyết toán 40% giá trị hợp đồng còn lại (1,94 tỷ VNĐ)',
        assigneeName: 'Lê Đức Thắng',
        roleLabel: 'Chủ trì Hợp đồng (AM)',
        dueDate: '30/11/2026',
        status: 'TODO',
        progressPercent: 20,
        kpiMetricName: 'Tỷ lệ thu hồi công nợ đúng hạn sau nghiệm thu GĐ2',
        kpiTargetValue: 'Thu đủ 1,94 tỷ trước 30/11/2026',
        kpiActualValue: 'Đã chuẩn bị bộ hồ sơ thanh toán đợt cuối',
        kpiWeightPercent: 15,
        kpiScorePercent: 40,
        deliverableNote: 'Chờ biên bản nghiệm thu đóng điện 12 trạm cuối'
      }
    ],
    milestones: [
      {
        id: 'ms-avic-1',
        name: 'Xuất xưởng & Nghiệm thu 50 Tủ MIG-GW-E08 Giai đoạn 1',
        owner: 'Khối Tích hợp Giải pháp',
        dueDate: '15/06/2026',
        status: 'DONE'
      },
      {
        id: 'ms-avic-2',
        name: 'Lắp đặt & Hiệu chuẩn 35 Tủ MIG-GW-E08 Giai đoạn 2',
        owner: 'KS. Trần Đức Minh',
        dueDate: '15/11/2026',
        status: 'IN_PROGRESS',
        issueNote: 'Chờ 120 biến dòng KDE16080SLC thông quan để lắp nốt 12 trạm cuối'
      }
    ],
    customerConfirmed: false,
    warrantyActivated: false,
    status: 'DEPLOYING',
    entity: 'MIG',
    updatedAt: '2026-10-15T09:00:00Z'
  }
];

export const INITIAL_CUSTOMER_CARE: ERPCustomerCareRecord[] = [
  {
    id: 'care-001',
    code: 'CSKH-2026-001',
    customerId: 'cust-jact',
    customerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    contractId: 'ct-2025-jact',
    contractCode: '01/2025/HĐKT/JACT-MIG',
    careType: 'RENEWAL_ALERT',
    title: 'Nhắc gia hạn Gói Thuê bao Nền tảng MIG Smartcar & SIM M2M cho 3.500 xe (Kỳ 2027)',
    careDate: '25/10/2026',
    expiryOrRenewalDate: '31/12/2026',
    csatScore: 5,
    feedbackSummary: 'Khách hàng rất hài lòng với độ ổn định của thiết bị C8i và tốc độ hỗ trợ kỹ thuật. Đề nghị gửi báo giá gia hạn sớm kèm ưu đãi 5% và mua thêm 1.000 bộ mới.',
    expansionValue: 2520000000,
    assignedTo: 'Nguyễn Văn Hải (TP Kinh doanh)',
    status: 'IN_PROGRESS',
    entity: 'MIG',
    updatedAt: '2026-10-25T14:00:00Z'
  },
  {
    id: 'care-002',
    code: 'CSKH-2026-002',
    customerId: 'cust-avic',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    contractId: 'ct-2025-avic',
    contractCode: '0110/2025/AVIC-MIG',
    careType: 'UPSELL_CROSS_SELL',
    title: 'Đề xuất nâng cấp Module AI Dự báo Quá tải Trạm biến áp & Mở rộng 110 trạm Giai đoạn 2',
    careDate: '20/10/2026',
    expiryOrRenewalDate: '15/12/2026',
    csatScore: 5,
    feedbackSummary: 'Ban Giám đốc AVIC đánh giá cao giao diện SCADA của MIG, muốn tích hợp thêm thuật toán cảnh báo phóng điện cục bộ.',
    createdOpportunityCode: 'OPP-2026-092',
    expansionValue: 4200000000,
    assignedTo: 'Lê Đức Thắng',
    status: 'RENEWED_CONVERTED',
    entity: 'MIG',
    updatedAt: '2026-10-20T10:00:00Z'
  },
  {
    id: 'care-003',
    code: 'CSKH-2026-003',
    customerId: 'cust-egt',
    customerName: 'Công ty TNHH Phát triển Công nghệ EGT Việt Nam',
    contractId: 'ct-2025-egt',
    contractCode: '1210/2025/EGT-MIG',
    careType: 'CSAT_SURVEY',
    title: 'Khảo sát mức độ hài lòng sau bàn giao Khuôn mẫu & Lô thiết bị Định vị M8i',
    careDate: '15/10/2026',
    csatScore: 4,
    feedbackSummary: 'Chất lượng vỏ nhựa đúc ép và mạch điện tử rất tốt. Đề xuất rút ngắn thời gian cập nhật tài liệu hướng dẫn API từ 3 ngày xuống 1 ngày.',
    linkedSupportTicketCode: 'TK-SLA-2026-002',
    assignedTo: 'Trần Quốc Bảo',
    status: 'RESOLVED',
    entity: 'MIG',
    updatedAt: '2026-10-16T09:00:00Z'
  }
];

export const INITIAL_SALES_TARGETS: ERPSalesTarget[] = [
  {
    id: 'tgt-001',
    code: 'KPI-KD-2026-HAI',
    periodLabel: 'Năm 2026',
    assigneeName: 'Nguyễn Văn Hải (TP Kinh doanh)',
    teamName: 'Khối Chính phủ & B2B Trọng điểm',
    entity: 'MIG',
    targetNewCustomers: 8,
    targetOpportunityValue: 35000000000,
    targetSignedContractValue: 25000000000,
    targetCollectedCash: 20000000000,
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'tgt-002',
    code: 'KPI-KD-2026-THANG',
    periodLabel: 'Năm 2026',
    assigneeName: 'Lê Đức Thắng',
    teamName: 'Khối Năng lượng & Công nghiệp',
    entity: 'MIG',
    targetNewCustomers: 6,
    targetOpportunityValue: 22000000000,
    targetSignedContractValue: 15000000000,
    targetCollectedCash: 12000000000,
    updatedAt: '2026-09-01T08:00:00Z'
  },
  {
    id: 'tgt-003',
    code: 'KPI-KD-2026-BAO',
    periodLabel: 'Năm 2026',
    assigneeName: 'Trần Quốc Bảo',
    teamName: 'Khối Viễn thông & FDI Quốc tế',
    entity: 'MIG',
    targetNewCustomers: 6,
    targetOpportunityValue: 28000000000,
    targetSignedContractValue: 18000000000,
    targetCollectedCash: 15000000000,
    updatedAt: '2026-09-01T08:00:00Z'
  }
];

export const INITIAL_COMMISSIONS: ERPCommissionRecord[] = [
  {
    id: 'com-001',
    code: 'HH-2026-001',
    periodLabel: 'Quý 3/2026',
    contractId: 'ct-2025-jact',
    contractCode: '01/2025/HĐKT/JACT-MIG',
    paymentId: 'pay-001',
    paymentCode: 'PT-2026-001/MIG',
    customerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    productLine: 'Thiết bị Giám sát Hành trình MIG-4G-C8i',
    collectedCashAmount: 16217121000,
    commissionRatePercent: 1.5,
    commissionAmount: 243256815,
    beneficiaryName: 'Nguyễn Văn Hải (TP Kinh doanh)',
    roleInDeal: 'Chủ trì Deal (Account Manager)',
    status: 'PERIOD_LOCKED',
    approvedBy: 'Ông Sử Từ Tân (Tổng Giám đốc)',
    entity: 'MIG',
    updatedAt: '2026-09-30T17:00:00Z'
  },
  {
    id: 'com-002',
    code: 'HH-2026-002',
    periodLabel: 'Quý 3/2026',
    contractId: 'ct-2025-avic',
    contractCode: '0110/2025/AVIC-MIG',
    paymentId: 'pay-002',
    paymentCode: 'PT-2026-002/MIG',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    productLine: 'Tủ Giám sát Trạm biến áp MIG-GW-E08',
    collectedCashAmount: 6500000000,
    commissionRatePercent: 1.8,
    commissionAmount: 117000000,
    beneficiaryName: 'Lê Đức Thắng',
    roleInDeal: 'Chủ trì Deal (Account Manager)',
    status: 'APPROVED',
    approvedBy: 'Ông Sử Từ Tân (Tổng Giám đốc)',
    entity: 'MIG',
    updatedAt: '2026-10-05T10:00:00Z'
  },
  {
    id: 'com-003',
    code: 'HH-2026-003',
    periodLabel: 'Quý 4/2026',
    contractId: 'ct-2025-egt',
    contractCode: '1210/2025/EGT-MIG',
    paymentId: 'pay-003',
    paymentCode: 'PT-2026-003/MIG',
    customerName: 'Công ty TNHH Phát triển Công nghệ EGT Việt Nam',
    productLine: 'Thiết bị Định vị M8i & Khuôn mẫu',
    collectedCashAmount: 6416634000,
    commissionRatePercent: 1.5,
    commissionAmount: 96249510,
    beneficiaryName: 'Trần Quốc Bảo',
    roleInDeal: 'Chủ trì Deal (Account Manager)',
    status: 'PENDING_APPROVAL',
    entity: 'MIG',
    updatedAt: '2026-10-20T11:00:00Z'
  }
];

export const INITIAL_WARRANTY_TICKETS: ERPWarrantyTicket[] = [
  {
    id: 'wtk-001',
    code: 'TK-SLA-2026-001',
    customerId: 'cust-jact',
    customerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    contractCode: '01/2025/HĐKT/JACT-MIG',
    assetType: 'HARDWARE_DEVICE',
    serialNumber: 'MIG-C8I-2026-008192',
    modelOrSoftwareName: 'Thiết bị Giám sát Hành trình MIG-4G-C8i',
    softwareVersion: 'v3.4.2-release',
    installationSite: 'Đội xe Vận tải Bắc Nam - Bãi xe Nước Ngầm, Hà Nội',
    handoverDate: '15/02/2026',
    warrantyExpireDate: '15/02/2028',
    issueCategory: 'Lỗi kết nối 4G / GPS',
    issueDescription: 'Thiết bị mất tín hiệu GPS khi đi qua khu vực hầm đèo, cần hiệu chỉnh độ nhạy thu GNSS đa hệ và nâng cấp Firmware OTA.',
    priority: 'HIGH',
    assignedEngineer: 'KS. Trần Đức Minh',
    appointmentDate: '2026-10-26 14:00',
    mediaAttachmentNote: 'Log_GNSS_NMEA_C8I_008192.txt',
    status: 'CLOSED',
    warrantyCoverage: 'FREE_WARRANTY',
    repairMethod: 'REMOTE_FIRMWARE_FIX',
    serviceFeeAmount: 0,
    feeQuoteApproved: true,
    slaResponseHoursLimit: 2,
    slaResolveHoursLimit: 4,
    actualResolutionHours: 1.5,
    slaPaused: false,
    slaBreached: false,
    resolutionResult: 'Đã đẩy bản vá Firmware v3.4.5-ota tối ưu bộ lọc Kalman GNSS. Thiết bị chốt vị trí < 3 giây sau khi ra khỏi hầm.',
    evidenceNote: 'Ảnh chụp màn hình giám sát trực tuyến MIG Smartcar xác nhận tín hiệu xanh ổn định.',
    customerConfirmedClose: true,
    csatRating: 5,
    activityLogs: [
      { time: '26/10/2026 13:10', actor: 'Hệ thống SLA', action: 'Tiếp nhận phiếu hỗ trợ tự động, phân loại ưu tiên Cao (SLA 4h)' },
      { time: '26/10/2026 13:25', actor: 'KS. Trần Đức Minh', action: 'Phân tích log từ xa, phát hiện cấu hình thu vệ tinh Beidou cần cập nhật' },
      { time: '26/10/2026 14:40', actor: 'KS. Trần Đức Minh', action: 'Hoàn tất nâng cấp OTA v3.4.5 và xác nhận khách hàng đóng phiếu' }
    ],
    entity: 'MIG',
    updatedAt: '2026-10-26T14:40:00Z'
  },
  {
    id: 'wtk-002',
    code: 'TK-SLA-2026-002',
    customerId: 'cust-avic',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    contractCode: '0110/2025/AVIC-MIG',
    assetType: 'HARDWARE_DEVICE',
    serialNumber: 'MIG-GWE08-2025-00104',
    modelOrSoftwareName: 'Tủ Trung Tâm Giám Sát Trạm Biến Áp MIG-GW-E08',
    softwareVersion: 'v2.1.0-scada',
    installationSite: 'Trạm biến áp 110kV Đông Anh 2 - Hà Nội',
    handoverDate: '15/06/2026',
    warrantyExpireDate: '15/06/2028',
    issueCategory: 'Hư hỏng ngoại lực',
    issueDescription: 'Sét đánh lan truyền trên đường dây RS485 bên ngoài làm cháy khối bảo vệ TVS trên cổng truyền thông số 2.',
    priority: 'CRITICAL',
    assignedEngineer: 'KS. Trần Đức Minh',
    appointmentDate: '2026-10-29 09:30',
    mediaAttachmentNote: 'Anh_Chup_Bo_Mach_RS485_TBA_DongAnh.jpg',
    status: 'IN_PROGRESS',
    warrantyCoverage: 'PAID_SERVICE',
    repairMethod: 'SWAP_NEW_SERIAL',
    replacementSerial: 'MIG-GWE08-2026-00512',
    loanDeviceSerial: 'MIG-GWE08-LOAN-02',
    sparePartsUsed: '01 Module Cách ly RS485 5kV + 02 Diode TVS SMCJ15CA',
    serviceFeeAmount: 4500000,
    feeQuoteApproved: true,
    slaResponseHoursLimit: 2,
    slaResolveHoursLimit: 24,
    actualResolutionHours: 6,
    slaPaused: false,
    slaBreached: false,
    resolutionResult: 'Đã cấp thiết bị cho mượn MIG-GWE08-LOAN-02 để trạm hoạt động không gián đoạn; khách hàng đã duyệt chi phí thay module chống sét.',
    evidenceNote: 'Biên bản bàn giao thiết bị cho mượn hiện trường có chữ ký kỹ sư trưởng trạm.',
    customerConfirmedClose: false,
    activityLogs: [
      { time: '29/10/2026 08:15', actor: 'Trung tâm CSKH MIG', action: 'Tiếp nhận báo sự cố khẩn cấp từ Trạm biến áp Đông Anh 2' },
      { time: '29/10/2026 09:20', actor: 'KS. Trần Đức Minh', action: 'Có mặt tại hiện trường, lắp thiết bị cho mượn MIG-GWE08-LOAN-02' },
      { time: '29/10/2026 11:00', actor: 'Nguyễn Văn Hải (TP Kinh doanh)', action: 'Khách hàng xác nhận phê duyệt báo giá sửa chữa có phí 4.500.000đ (ngoài phạm vi bảo hành thiên tai)' }
    ],
    entity: 'MIG',
    updatedAt: '2026-10-29T11:00:00Z'
  }
];

export const INITIAL_MAINTENANCE_SCHEDULES: ERPMaintenanceSchedule[] = [
  {
    id: 'mnt-001',
    code: 'BTDK-2026-001',
    customerId: 'cust-avic',
    customerName: 'Công ty Cổ phần Năng lượng AVIC',
    contractCode: '0110/2025/AVIC-MIG',
    scheduleType: 'PERIODIC_MAINTENANCE',
    scopeDescription: 'Bảo trì định kỳ Quý 4/2026 cho 50 Tủ giám sát trạm biến áp MIG-GW-E08 đã đóng điện Giai đoạn 1',
    cycleLabel: 'Hàng quý (3 tháng)',
    contractFee: 0,
    startDate: '15/06/2026',
    endDate: '15/06/2028',
    nextMaintenanceDate: '15/11/2026',
    technician: 'KS. Trần Đức Minh',
    checklist: [
      { item: 'Kiểm tra vệ sinh công nghiệp & độ kín gioăng tủ IP65', done: true },
      { item: 'Đo kiểm điện áp ắc quy dự phòng 24VDC & mạch sạc UPS', done: true },
      { item: 'Kiểm tra sai số biến dòng & nhiệt độ đầu cáp qua máy chuẩn', done: false },
      { item: 'Sao lưu cấu hình và nâng cấp bản vá bảo mật Firmware', done: false }
    ],
    reportAttachmentNote: 'Ke_Hoach_Bao_Tri_Dinh_Ky_AVIC_Q4_2026.pdf',
    status: 'SCHEDULED',
    entity: 'MIG',
    updatedAt: '2026-10-20T09:00:00Z'
  },
  {
    id: 'mnt-002',
    code: 'HDBT-2026-002',
    customerId: 'cust-jact',
    customerName: 'Công ty Cổ phần Công nghệ và Ứng dụng Sao Mộc',
    contractCode: '01/2025/HĐKT/JACT-MIG',
    scheduleType: 'MAINTENANCE_CONTRACT',
    scopeDescription: 'Hợp đồng Bảo trì Mở rộng & Đảm bảo SLA 99.9% cho Hạ tầng Máy chủ MIG Smartcar & 3.500 thiết bị C8i',
    cycleLabel: '6 tháng / lần',
    contractFee: 180000000,
    startDate: '01/01/2026',
    endDate: '31/12/2026',
    nextMaintenanceDate: '01/12/2026',
    technician: 'Đội Vận hành Cloud & Nhúng MIG',
    checklist: [
      { item: 'Kiểm tra hiệu năng cụm cơ sở dữ liệu hành trình & tối ưu chỉ mục', done: true },
      { item: 'Kiểm thử chuyển đổi dự phòng (Failover DR) máy chủ trung tâm', done: true },
      { item: 'Rà soát danh sách thiết bị suy hao tín hiệu anten 4G để bảo dưỡng', done: true }
    ],
    reportAttachmentNote: 'Bien_Ban_Bao_Tri_He_Thong_SaoMoc_Dot1.pdf',
    status: 'RENEWAL_NEEDED',
    entity: 'MIG',
    updatedAt: '2026-10-25T10:00:00Z'
  }
];

export const INITIAL_AUDIT_LOGS: ERPAuditLog[] = [
  {
    id: 'aud-001',
    timestamp: '29/10/2026 09:15:00',
    actorEmail: 'huy.nguyenquang@mig.com.vn',
    actorName: 'ThS. Nguyễn Quang Huy (Giám đốc Tài chính)',
    actorRole: 'DEPT_HEAD',
    departmentName: 'Phòng Tài Chính - Kế Toán',
    entity: 'ALL',
    moduleCode: 'KD10',
    actionType: 'COMMISSION_UPDATE',
    targetCode: 'HH-2026-001',
    summary: 'Xác nhận chốt kỳ hoa hồng Quý 3/2026 dựa trên khoản tiền thực thu PT-2026-001/MIG đã được Kế toán đối chiếu.'
  },
  {
    id: 'aud-002',
    timestamp: '28/10/2026 16:20:00',
    actorEmail: 'sututan@mig.com.vn',
    actorName: 'Ông Sử Từ Tân (Tổng Giám đốc)',
    actorRole: 'SUPREME_ADMIN',
    departmentName: 'Ban Tổng Giám Đốc & Quản Trị Tối Cao',
    entity: 'MIG',
    moduleCode: 'KD05',
    actionType: 'APPROVAL_DECISION',
    targetCode: 'BG-2026-081/MIG-C08',
    summary: 'Phê duyệt Báo giá kỹ thuật & ký số đóng dấu đỏ cho gói thầu Cục CSGT (C08) trị giá 5.801.400.000 VNĐ.'
  },
  {
    id: 'aud-003',
    timestamp: '26/10/2026 14:40:00',
    actorEmail: 'hatranminh@mig.com.vn',
    actorName: 'TS. Hà Trần Minh (Chủ tịch HĐ Cố vấn)',
    actorRole: 'SUPREME_ADMIN',
    departmentName: 'Ban Tổng Giám Đốc & Quản Trị Tối Cao',
    entity: 'MIG',
    moduleCode: 'KD11',
    actionType: 'TICKET_CLOSE_OR_REOPEN',
    targetCode: 'TK-SLA-2026-001',
    summary: 'Đóng phiếu hỗ trợ kỹ thuật TK-SLA-2026-001 sau khi nâng cấp Firmware OTA v3.4.5 và có xác nhận nghiệm thu từ khách hàng Sao Mộc.'
  }
];
