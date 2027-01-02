import { Modal } from '../common/Modal';
import {
  defaultWarrantyOwner,
  makePatchSaver,
  warrantyCoopUnitsOf,
  warrantyOwnerOf,
  warrantyOwnerUnits
} from '../../utils/serviceOwnership';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { useRef, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { LegalEntityId, SalesModuleCode, SubsystemCode } from '../../types/mig';
import { PRODUCTS_LIST, SUBSYSTEMS, kd04CatalogFor } from '../../data/migData';
import { bomIsComplete, bomLinesFromContractItems, bomTotal, ProjectBomLine } from '../../utils/projectBom';
import { isGeneratedInvoiceNumber } from '../../utils/invoiceNumber';
import { endOfYear, quarterLabel, startOfYear, vietnamDate, vietnamYear } from '../../utils/vietnamYear';
import { isCertainlyNotSaved, newAttemptId, nextCollectionCode, receiptErrorMessage } from '../../utils/receiptCode';
import { nextSeriesCode, nextSeriesNumber } from '../../utils/seriesCode';
import { findSavedReceipt } from '../../lib/receiptClaim';
import { UnconfirmedSaveNotice } from './UnconfirmedSaveNotice';
import { todayVi } from '../../utils/csv';
import { expandSerialRange } from '../../utils/serials';
import { findSerialOwner } from '../../utils/serialOwner';
import { normalizeViDueDate, paymentRequestIssues } from '../../utils/paymentRequestForm';
import { viLabel } from '../../lib/viLabels';
import {
  ACTIVITY_CUSTOMER_REQUIRED_TOAST,
  emptyEntityCustomerNote,
  pickActivityCustomer
} from '../../utils/activityCustomer';
import { customerAssigneeLabel } from '../../utils/customerProfile';
import { clampLeadStageForQuoteGate, funnelDisplayStage } from '../../utils/leadFunnelStage';
import { isConfirmedReceipt } from '../../utils/financeReceipt';
import { financeDutyOf, recordEntityFor } from '../../utils/dutyRoles';
import { kd04CommittedPrices, kd04DiscountCapIssue, kd04PersistedPrices } from '../../utils/kd04PricePolicy';
import { RejectReasonDialog } from './RejectReasonDialog';
import { ContractPlanControl } from './SalesProcessPanel';
import { OrderFulfillmentPanel } from './OrderFulfillmentPanel';
import { bookedContractCosts, canonicalProfit, pnlForContract, projectEstimate, PROFIT_BASIS_LABELS } from '../../utils/orderProfit';
import { actualRevenueFromPayments, revenueShareOfReceipts } from '../../utils/orderFulfillment';
import { useOrderPnls } from '../../hooks/useOrderPnls';
import { ReceivableReminderBanner } from './finance/ReceivableReminderBanner';
import { ContractModelPanel } from './ContractModelPanel';
import { ContractStartPanel } from './ContractStartPanel';
import { warrantyStepLabel } from '../../utils/warrantyStep';
import { compressProductImage } from '../../utils/compressProductImage';
import { productImageIssue } from '../../utils/uploadLimits';
import {
  ERPCustomer,
  ERPLead,
  ERPContract,
  LeadStage,
  DecisionRoleType,
  ERPSalesActivity,
  SalesActivityType,
  ERPPricePolicy,
  ERPSmartSystemLink,
  ERPSiteSurvey,
  ERPDeploymentHandover,
  ERPProjectRoleTitle,
  ERPProjectRoleMember,
  ERPProjectContractTaskKpi,
  ERPPayment,
  ERPCustomerCareRecord,
  ERPSalesTarget,
  ERPCommissionRecord,
  ERPWarrantyTicket,
  WarrantyTicketStep,
  ERPMaintenanceSchedule
} from '../../types/erp';
import { CRMManager } from './CRMManager';
import { BusinessLegalManager } from './BusinessLegalManager';
import { Customer360Modal } from './Customer360Modal';
import {
  Users,
  CalendarClock,
  TrendingUp,
  ShoppingBag,
  FileText,
  CheckSquare,
  Truck,
  DollarSign,
  UserCheck,
  Award,
  Headphones,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Lock,
  Eye,
  Building2,
  Phone,
  Mail,
  ArrowRight,
  RefreshCw,
  Wrench,
  QrCode,
  Sparkles,
  History,
  X,
  Star,
  Banknote,
  Layers,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Code2,
  Image as ImageIcon,
  Link2,
  Trash2,
  Edit3,
  Upload,
  Globe
} from 'lucide-react';

interface SalesLifecycleManagerProps {
  activeModule: SalesModuleCode;
  onSelectModule: (code: SubsystemCode) => void;
  selectedEntity: LegalEntityId;
  onOpenSerialTrace: (serial?: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const KD_TABS: { code: SalesModuleCode; shortLabel: string; fullTitle: string; icon: React.ReactNode }[] = [
  { code: 'KD01', shortLabel: 'KD01 • KH, Hoạt động & Cơ hội', fullTitle: 'Khách hàng, Tiềm năng, Hoạt động bán hàng & Cơ hội KD', icon: <Users className="w-3.5 h-3.5" /> },
  { code: 'KD04', shortLabel: 'KD04 • SP, Tính năng & Giá', fullTitle: 'Sản phẩm, Dịch vụ & Chính sách Giá', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
  { code: 'KD05', shortLabel: 'KD05 • Khảo sát & BG', fullTitle: 'Khảo sát, Giải pháp & Báo giá', icon: <FileText className="w-3.5 h-3.5" /> },
  { code: 'KD06', shortLabel: 'KD06 • Hợp đồng', fullTitle: 'Hợp đồng & Đơn hàng', icon: <CheckSquare className="w-3.5 h-3.5" /> },
  { code: 'KD07', shortLabel: 'KD07 • Quản lý Dự án & KPI', fullTitle: 'Quản lý Dự án, Lợi nhuận, Phân công Vai trò & KPI', icon: <Truck className="w-3.5 h-3.5" /> },
  { code: 'KD08', shortLabel: 'KD08 • Công nợ & Thu', fullTitle: 'Thanh toán & Công nợ', icon: <DollarSign className="w-3.5 h-3.5" /> },
  { code: 'KD09', shortLabel: 'KD09 • CSKH & Tái ký', fullTitle: 'Chăm sóc, Tái ký & Upsell', icon: <UserCheck className="w-3.5 h-3.5" /> },
  { code: 'KD10', shortLabel: 'KD10 • KPI & Hoa hồng', fullTitle: 'Điều hành KD, KPI & Hoa hồng', icon: <Award className="w-3.5 h-3.5" /> },
  { code: 'KD11', shortLabel: 'KD11 • Bảo hành & BT', fullTitle: 'Bảo hành, Bảo trì & SLA', icon: <Headphones className="w-3.5 h-3.5" /> }
];

const PIPELINE_6_STAGES: { stage: LeadStage; label: string; prob: number; badge: string }[] = [
  { stage: 'NEW', label: '1. Mới tiếp nhận', prob: 20, badge: 'bg-slate-100 text-slate-800 border-slate-300' },
  { stage: 'QUALIFIED', label: '2. Đã xác minh', prob: 40, badge: 'bg-sky-100 text-sky-800 border-sky-300' },
  { stage: 'SOLUTION', label: '3. Tư vấn / Giải pháp', prob: 60, badge: 'bg-indigo-100 text-indigo-800 border-indigo-300' },
  { stage: 'QUOTING', label: '4. Đã gửi Báo giá', prob: 75, badge: 'bg-purple-100 text-purple-800 border-purple-300' },
  { stage: 'NEGOTIATION', label: '5. Đàm phán HĐ', prob: 90, badge: 'bg-amber-100 text-amber-800 border-amber-300' },
  { stage: 'WON', label: '6. Thắng thầu (Won)', prob: 100, badge: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
];

const WARRANTY_7_STEPS: { step: WarrantyTicketStep; label: string }[] = [
  { step: 'RECEIVED', label: '1. Tiếp nhận' },
  { step: 'CLASSIFIED', label: '2. Phân loại' },
  { step: 'QUOTED', label: '3. Báo giá' },
  { step: 'PROCESSING', label: '4. Xử lý KT' },
  { step: 'COMPLETED', label: '5. Hoàn tất' },
  { step: 'DELIVERED', label: '6. Trả khách' },
  { step: 'CLOSED', label: '7. Đóng phiếu' }
];

const DECISION_ROLE_LABELS: Record<DecisionRoleType, string> = {
  DECISION_MAKER: 'Người quyết định',
  APPROVER: 'Người phê duyệt',
  INFLUENCER: 'Người ảnh hưởng / Cố vấn',
  TECHNICAL_EVALUATOR: 'Thẩm định kỹ thuật',
  TECHNICAL: 'Đầu mối kỹ thuật',
  PROCUREMENT: 'Mua hàng / Đấu thầu',
  ACCOUNTING: 'Kế toán thanh toán',
  END_USER: 'Người vận hành trực tiếp',
  USER: 'Người sử dụng'
};

const createProductSvgDataUrl = (
  badge: string,
  title: string,
  sub: string,
  bgFrom: string,
  bgTo: string,
  accent: string
) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260" width="400" height="260">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgFrom}"/>
        <stop offset="100%" stop-color="${bgTo}"/>
      </linearGradient>
    </defs>
    <rect width="400" height="260" rx="20" fill="url(#bg)"/>
    <circle cx="340" cy="50" r="85" fill="${accent}" opacity="0.14"/>
    <circle cx="60" cy="220" r="70" fill="${accent}" opacity="0.1"/>
    <rect x="24" y="22" width="136" height="26" rx="8" fill="${accent}" opacity="0.22" stroke="${accent}" stroke-width="1"/>
    <text x="92" y="39" font-family="monospace" font-size="11" font-weight="bold" fill="#ffffff" text-anchor="middle">${badge}</text>
    <rect x="42" y="68" width="316" height="112" rx="14" fill="#0f172a" opacity="0.55" stroke="${accent}" stroke-width="1.5"/>
    <circle cx="88" cy="124" r="26" fill="${accent}" opacity="0.25" stroke="${accent}" stroke-width="2"/>
    <path d="M78 124 h20 M88 114 v20" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>
    <text x="132" y="112" font-family="sans-serif" font-size="17" font-weight="bold" fill="#ffffff">${title}</text>
    <text x="132" y="136" font-family="monospace" font-size="11" fill="#cbd5e1">${sub}</text>
    <circle cx="138" cy="156" r="4" fill="#34d399"/>
    <text x="148" y="160" font-family="sans-serif" font-size="10" fill="#6ee7b7">MAKE IN VIETNAM • QCVN / ISO</text>
    <text x="200" y="225" font-family="monospace" font-size="11" fill="#e2e8f0" text-anchor="middle">MIG INDUSTRIAL HARDWARE &amp; AI CLOUD</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const KD04_IMAGE_PRESETS: { id: string; label: string; productCodeMatch: string; url: string }[] = [
  {
    id: 'img-c8i',
    label: 'Thiết bị GSHT 4G MIG-4G-C8i',
    productCodeMatch: 'MIG-4G-C8i',
    url: createProductSvgDataUrl('4G LTE + GNSS', 'MIG-4G-C8i Telematics', 'QCVN 31/BGTVT • CANbus • RFID', '#0f172a', '#1e3a8a', '#38bdf8')
  },
  {
    id: 'img-c2i',
    label: 'Camera Hành trình AI MVN-C2i',
    productCodeMatch: 'MVN-C2i',
    url: createProductSvgDataUrl('EDGE AI 1.5 TOPS', 'MVN-C2i AI Dashcam', 'ADAS + DMS • Dual MicroSD • 4G', '#1e1b4b', '#312e81', '#818cf8')
  },
  {
    id: 'img-wf7',
    label: 'Router Công nghiệp WiFi 7',
    productCodeMatch: 'MIG-NET-WF7',
    url: createProductSvgDataUrl('IEEE 802.11be', 'MIG-NET-WF7 Router', 'Tri-Band 320MHz • 10GbE • TR-369', '#042f2e', '#115e59', '#2dd4bf')
  },
  {
    id: 'img-e08',
    label: 'Tủ Giám sát Trạm biến áp E08',
    productCodeMatch: 'MIG-GW-E08',
    url: createProductSvgDataUrl('IEC 60870-5-104', 'MIG-GW-E08 Substation', '64 RF Temp Sensors • 12 CT Channels', '#451a03', '#78350f', '#fbbf24')
  },
  {
    id: 'img-sec',
    label: 'Thiết bị Đeo Giám sát An ninh',
    productCodeMatch: 'MIG-SEC-PRISON01',
    url: createProductSvgDataUrl('IP68 AES-256', 'MIG-SEC Smart Tracker', 'Optical Anti-Cut • Private APN', '#3b0764', '#581c87', '#c084fc')
  },
  {
    id: 'img-cloud',
    label: 'Nền tảng MIG Smartcar & Combo',
    productCodeMatch: 'MIG-SW-SMARTCAR',
    url: createProductSvgDataUrl('CLOUD + AI API', 'MIG Smartcar Platform', 'GIS Realtime • WebRTC • ERP Webhook', '#0c4a6e', '#0369a1', '#7dd3fc')
  }
];

const KD04_SMART_SYSTEM_TEMPLATES: ERPSmartSystemLink[] = [
  {
    id: 'tpl-sys-client-tms',
    systemCode: 'SYS-CLIENT-TMS',
    systemName: 'Hệ thống ERP / TMS / FMS Điều vận Thông minh của Khách hàng B2B',
    category: 'CUSTOMER_SMART_SYSTEM',
    protocol: 'REST API / Webhook JSON',
    endpointOrTopic: 'https://erp-gateway.customer-b2b.vn/webhooks/mig-telemetry',
    syncStatus: 'ACTIVE',
    dataFlowSummary: 'Đẩy dữ liệu hành trình, nhiên liệu, cảnh báo AI & trạng thái thiết bị trực tiếp sang hệ thống khách hàng'
  },
  {
    id: 'tpl-sys-smartcar',
    systemCode: 'SYS-SMARTCAR-CLOUD',
    systemName: 'Nền tảng Quản trị Đội xe MIG Smartcar IoT Cloud (8577/2022/QTG)',
    category: 'IOT_CLOUD',
    protocol: 'MQTTs / TLS 1.3 (Protobuf)',
    endpointOrTopic: 'mqtts://iot.mig.com.vn:8883/v1/telemetry',
    syncStatus: 'ACTIVE',
    dataFlowSummary: 'Quản trị thiết bị tập trung, cấu hình từ xa FOTA và giám sát trực tuyến 24/7'
  },
  {
    id: 'tpl-sys-bca-c08',
    systemCode: 'SYS-BCA-C08-GATEWAY',
    systemName: 'Cổng Dữ liệu Quốc gia Cục CSGT (C08) & Bộ GTVT (QCVN 31)',
    category: 'GOV_GATEWAY',
    protocol: 'HTTPS / TCP Chuẩn QCVN 31',
    endpointOrTopic: 'https://gsht.csgt.bocongan.gov.vn/api/v2/stream',
    syncStatus: 'ACTIVE',
    dataFlowSummary: 'Truyền dữ liệu giám sát hành trình & hình ảnh người lái liên thông máy chủ cơ quan quản lý'
  },
  {
    id: 'tpl-sys-isp-acs',
    systemCode: 'SYS-ISP-ACS',
    systemName: 'Hệ thống Quản trị Thuê bao Thông minh ACS TR-069/TR-369 Nhà mạng & MIG Controller',
    category: 'CUSTOMER_SMART_SYSTEM',
    protocol: 'CWMP TR-069 / USP TR-369',
    endpointOrTopic: 'https://acs.telecom-partner.vn:7547/cwmpWeb/WGCPEMgt',
    syncStatus: 'ACTIVE',
    dataFlowSummary: 'Tự động cấu hình Zero-touch, quản lý băng thông & mật độ kết nối thiết bị mạng'
  },
  {
    id: 'tpl-sys-evn-scada',
    systemCode: 'SYS-EVN-SCADA',
    systemName: 'Hệ thống SCADA / DMS Điều độ Lưới điện Thông minh của Khách hàng Điện lực',
    category: 'CUSTOMER_SMART_SYSTEM',
    protocol: 'IEC 60870-5-104 / IEC 61850 / Modbus TCP',
    endpointOrTopic: 'tcp://10.144.82.10:2404/iec104-substation',
    syncStatus: 'ACTIVE',
    dataFlowSummary: 'Đồng bộ nhiệt độ đầu cáp, dòng rò và cảnh báo sự cố trạm biến áp về Trung tâm Điều độ'
  },
  {
    id: 'tpl-sys-erp-07',
    systemCode: 'SYS-ERP-07-BOM',
    systemName: 'Phân hệ 07 — Quản trị Cấu hình BOM Phần cứng & GitLab Firmware OTA',
    category: 'INTERNAL_ERP',
    protocol: 'Internal ERP Sync',
    endpointOrTopic: '07_SAN_PHAM_CAU_HINH',
    syncStatus: 'ACTIVE',
    subsystemTarget: '07_SAN_PHAM_CAU_HINH',
    dataFlowSummary: 'Liên kết trực tiếp danh mục linh kiện BOM, lịch sử ECN và mã nguồn Firmware GitLab'
  },
  {
    id: 'tpl-sys-erp-09',
    systemCode: 'SYS-ERP-09-SERIAL',
    systemName: 'Phân hệ 09 — Kho & Truy xuất Nguồn gốc Serial / IMEI / SIM M2M',
    category: 'INTERNAL_ERP',
    protocol: 'Internal ERP Sync',
    endpointOrTopic: '09_KHO_TRUY_XUAT',
    syncStatus: 'ACTIVE',
    subsystemTarget: '09_KHO_TRUY_XUAT',
    dataFlowSummary: 'Định danh từng Serial xuất kho gắn với khách hàng, lô sản xuất và SIM M2M'
  },
  {
    id: 'tpl-sys-erp-kd05',
    systemCode: 'SYS-ERP-KD05-QUOTE',
    systemName: 'Phân hệ KD05 & KD11 — Tự động Báo giá Kỹ thuật & Bảo hành SLA theo Serial',
    category: 'INTERNAL_ERP',
    protocol: 'Internal ERP Sync',
    endpointOrTopic: 'KD05_BAO_GIA & KD11_BAO_HANH',
    syncStatus: 'ACTIVE',
    subsystemTarget: 'KD05',
    dataFlowSummary: 'Đồng bộ thông số phần cứng/phần mềm và chính sách giá sang Báo giá & Bảo hành'
  }
];

const QUICK_HW_FEATURE_SUGGESTIONS = [
  'Modem 4G LTE Cat-1/Cat-4 đa băng tần',
  'Định vị đa hệ GNSS (GPS + GLONASS + BeiDou)',
  'Cổng giao tiếp RS232 / RS485 / CANbus J1939',
  'Đầu đọc thẻ tài xế RFID chuẩn QCVN 31',
  'Vỏ hợp kim nhôm đúc IP67 chống nước & bụi',
  'Chip xử lý AI biên NPU 1.5 TOPS',
  'Cách ly quang học 2.5kV & chống sét 6kV',
  'Pin dự phòng LiFePO4 chống cháy nổ'
];

const QUICK_SW_FEATURE_SUGGESTIONS = [
  'Nâng cấp Firmware từ xa FOTA (GitLab CI/CD)',
  'AI ADAS/DMS cảnh báo buồn ngủ & lệch làn',
  'Truyền phát Video H.265 WebRTC/RTSP < 350ms',
  'Cổng OpenAPI / Webhook đẩy dữ liệu sang ERP khách hàng',
  'Mã hóa đường truyền AES-256 qua APN riêng',
  'Tự động đồng bộ Cổng dữ liệu Cục CSGT (C08)',
  'Cảnh báo tháo gỡ / cắt nguồn / vùng cấm Geo-fence',
  'Phân tích biểu đồ tiêu hao nhiên liệu CANbus'
];

const warrantyPatchSaver = makePatchSaver<ERPWarrantyTicket>();

export const SalesLifecycleManager: React.FC<SalesLifecycleManagerProps> = ({
  activeModule,
  onSelectModule,
  selectedEntity,
  onOpenSerialTrace,
  onShowToast
}) => {
  const {
    customers,
    leads,
    quotes,
    contracts,
    payments,
    salesActivities,
    pricePolicies,
    surveys,
    deploymentHandovers,
    customerCareRecords,
    salesTargets,
    commissions,
    warrantyTickets,
    assets,
    expenses,
    maintenanceSchedules,
    auditLogs,
    currentUser,
    canConfirmAccountingCash,
    canApproveDiscountOrContract,
    canViewCostAndProfit,
    canEditListPrice,
    canEditCostPrice,
    canEditDiscountCap,
    canViewCommission,
    canDeleteRecord,
    upsertCustomer,
    upsertLead,
    upsertContract,
    upsertPayment,
    confirmPaymentByAccounting,
    rejectPaymentByAccounting,
    savePaymentInvoice,
    upsertSalesActivity,
    upsertPricePolicy,
    deletePricePolicy,
    upsertSurvey,
    upsertDeploymentHandover,
    upsertCustomerCare,
    upsertSalesTarget,
    upsertCommission,
    upsertWarrantyTicket,
    upsertMaintenanceSchedule,
    recordAuditLog
  } = useERP();
  const saveWarrantyPatch = (tk: ERPWarrantyTicket, patch: Partial<ERPWarrantyTicket>) =>
    warrantyPatchSaver(tk, patch, upsertWarrantyTicket);
  // KD07 đọc lãi lỗ từ bảng lãi lỗ theo đơn (nguồn chuẩn, utils/orderProfit.ts) khi đơn đã có bảng.
  const orderPnls = useOrderPnls(currentUser, activeModule === 'KD07');

  // Customer 360 Modal, Audit Log Modal & Module Dropdown
  const [customer360Id, setCustomer360Id] = useState<string | null>(null);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'policy'; policy: ERPPricePolicy }
    | { kind: 'task'; handover: ERPDeploymentHandover; taskId: string; taskTitle: string }
    | null
  >(null);
  const [deletingRecord, setDeletingRecord] = useState(false);
  const [isKdDropdownOpen, setIsKdDropdownOpen] = useState(false);

  // Unified KD01 Sub-View ('ALL' | 'CUSTOMERS' | 'ACTIVITIES' | 'OPPORTUNITIES')
  const effectiveActiveModule: SalesModuleCode =
    activeModule === 'KD02' || activeModule === 'KD03' ? 'KD01' : activeModule;
  const [kd01SubView, setKd01SubView] = useState<'ALL' | 'CUSTOMERS' | 'ACTIVITIES' | 'OPPORTUNITIES'>('ALL');

  React.useEffect(() => {
    if (activeModule === 'KD02') {
      setKd01SubView('ACTIVITIES');
    } else if (activeModule === 'KD03') {
      setKd01SubView('OPPORTUNITIES');
    }
  }, [activeModule]);

  const activeTabIndex = Math.max(0, KD_TABS.findIndex((t) => t.code === effectiveActiveModule));
  const activeTabObj = KD_TABS[activeTabIndex] || KD_TABS[0];

  // Filter helper by selected legal entity
  function filterByEntity<T extends { entity?: string }>(list: T[] = []): T[] {
    if (selectedEntity === 'ALL') return list;
    return list.filter((item) => !item.entity || item.entity === selectedEntity);
  }

  const entCustomers: ERPCustomer[] = filterByEntity(customers);
  const entLeads: ERPLead[] = filterByEntity(leads);
  const entContracts: ERPContract[] = filterByEntity(contracts);
  const entPayments: ERPPayment[] = filterByEntity(payments);
  const entActivities: ERPSalesActivity[] = filterByEntity(salesActivities);
  const entPolicies: ERPPricePolicy[] = filterByEntity(pricePolicies);
  const entSurveys: ERPSiteSurvey[] = filterByEntity(surveys);
  const entHandovers: ERPDeploymentHandover[] = filterByEntity(deploymentHandovers);
  const entCare: ERPCustomerCareRecord[] = filterByEntity(customerCareRecords);
  const entTargets: ERPSalesTarget[] = filterByEntity(salesTargets);
  const entCommissions: ERPCommissionRecord[] = filterByEntity(commissions);
  const entTickets: ERPWarrantyTicket[] = filterByEntity(warrantyTickets);
  const entMaintenances: ERPMaintenanceSchedule[] = filterByEntity(maintenanceSchedules);

  // --- KD01 State: Duplicate check & assignment transfer ---
  const [dupTaxCheck, setDupTaxCheck] = useState('');
  const [dupPhoneCheck, setDupPhoneCheck] = useState('');
  const [transferCustId, setTransferCustId] = useState('');
  const [transferToAssignee, setTransferToAssignee] = useState('');
  const [transferReason, setTransferReason] = useState(`Phân bổ lại danh mục khách hàng chiến lược ${quarterLabel()}`);

  // --- KD02 State: New Sales Activity & Outcome Reporting ---
  const [actType, setActType] = useState<SalesActivityType>('MEETING');
  const [actTitle, setActTitle] = useState('');
  const [actCustId, setActCustId] = useState('');
  const [actOpportunityId, setActOpportunityId] = useState('');
  const [actContactPerson, setActContactPerson] = useState('');
  // null = chưa ai sửa: luôn tính theo hôm nay, kể cả khi màn hình mở qua đêm.
  const [actDateTyped, setActDate] = useState<string | null>(null);
  const actDate = actDateTyped ?? `${vietnamDate()} 09:30`;
  const [actInitialOutcome, setActInitialOutcome] = useState('');
  const [actNextAction, setActNextAction] = useState('');
  const [actNextDateTyped, setActNextDate] = useState<string | null>(null);
  const actNextDate = actNextDateTyped ?? vietnamDate(5);
  const [actNextStepModule, setActNextStepModule] = useState<'KD02' | 'KD03' | 'KD05' | 'KD06'>('KD05');
  const [actStatusFilter, setActStatusFilter] = useState<'ALL' | 'PLANNED' | 'OVERDUE' | 'DONE'>('ALL');

  // --- KD02 State: Reporting Outcome & Chaining Next Business Step ---
  const [reportingActId, setReportingActId] = useState<string | null>(null);
  const [reportOutcome, setReportOutcome] = useState('');
  const [reportReaction, setReportReaction] = useState<'POSITIVE' | 'NEEDS_INFO' | 'NEUTRAL' | 'DELAYED'>('POSITIVE');
  const [reportNextAction, setReportNextAction] = useState('');
  const [reportNextDate, setReportNextDate] = useState(todayVi());
  const [reportChainMode, setReportChainMode] = useState<
    'NONE' | 'FOLLOWUP_KD02' | 'OPPORTUNITY_KD03' | 'SURVEY_KD05' | 'CONTRACT_KD06'
  >('SURVEY_KD05');
  const [reportFollowupType, setReportFollowupType] = useState<SalesActivityType>('DEMO');
  const [reportTargetLeadStage, setReportTargetLeadStage] = useState<LeadStage>('SOLUTION');
  const [reportEstimatedValue, setReportEstimatedValue] = useState<number>(0);
  const [reportSurveyAddress, setReportSurveyAddress] = useState('');
  const [reportSurveyBom, setReportSurveyBom] = useState('Thiết bị MIG-4G-C8i + Camera AI MVN-C2i + SIM M2M APN riêng');
  const [reportAutoNavigate, setReportAutoNavigate] = useState<boolean>(false);

  // --- KD04 State: Product (Hardware & Software), Features, Image, Price Policy & Smart Systems ---
  const kd04CatalogEntity = selectedEntity === 'MVN' || selectedEntity === 'MSG' ? selectedEntity : 'MIG';
  const kd04Catalog = kd04CatalogFor(kd04CatalogEntity);
  const canEditKd04Price = canEditListPrice || canEditCostPrice || canEditDiscountCap;
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
  const [isCustomProductMode, setIsCustomProductMode] = useState<boolean>(kd04Catalog.length === 0);
  const [polProductCode, setPolProductCode] = useState(kd04Catalog[0]?.code ?? '');
  const [polCustomCode, setPolCustomCode] = useState('');
  const [polCustomName, setPolCustomName] = useState(kd04Catalog[0]?.name ?? '');
  const [polServiceType, setPolServiceType] = useState<
    'HARDWARE' | 'SOFTWARE_LICENSE' | 'SUBSCRIPTION' | 'BUNDLE' | 'DEPLOYMENT' | 'MAINTENANCE'
  >('HARDWARE');
  const [polUnit, setPolUnit] = useState('Bộ');
  const [polBillingCycle, setPolBillingCycle] = useState<'ONE_TIME' | 'ANNUAL' | 'MONTHLY'>('ONE_TIME');
  const [polBasePrice, setPolBasePrice] = useState<number>(0);
  const [polCostPrice, setPolCostPrice] = useState<number>(0);
  const [polMaxDiscount, setPolMaxDiscount] = useState<number>(0);
  const [polCustCat, setPolCustCat] = useState('Doanh nghiệp B2B Nội địa');
  const [polWarrantyMonths, setPolWarrantyMonths] = useState<number>(24);
  const kd04CatalogBlank = kd04Catalog.length === 0;
  const [polFirmwareVersion, setPolFirmwareVersion] = useState(kd04CatalogBlank ? '' : 'v4.8.2-prod (GitLab 3a9f02e)');
  const [polBomCode, setPolBomCode] = useState(kd04CatalogBlank ? '' : 'BOM-C8I-REV3.2');
  const [polDescription, setPolDescription] = useState(
    kd04CatalogBlank
      ? ''
      : 'Thiết bị hợp chuẩn QCVN 31:2014/BGTVT & QCVN 12:2015/BTTTT, tích hợp GNSS đa hệ và kết nối liên thông hệ thống quản trị thông minh.'
  );
  const [polImageUrl, setPolImageUrl] = useState<string>(kd04CatalogBlank ? '' : KD04_IMAGE_PRESETS[0].url);
  const [polHwFeatures, setPolHwFeatures] = useState<string[]>(
    kd04CatalogBlank
      ? []
      : [
          'Vi xử lý ARM Cortex-M4 32-bit công nghiệp',
          'Modem 4G LTE Cat-1 / Fallback 2G đa băng tần',
          'Định vị đa hệ GNSS (GPS + GLONASS + BeiDou)',
          'Cổng giao tiếp RS232, RS485, CANbus J1939, 1-Wire'
        ]
  );
  const [polSwFeatures, setPolSwFeatures] = useState<string[]>(
    kd04CatalogBlank
      ? []
      : [
          'Nâng cấp Firmware từ xa FOTA (GitLab CI/CD)',
          'Truyền dữ liệu thời gian thực 10s/lần về MIG Smartcar Cloud',
          'Tích hợp Webhook / REST API đồng bộ ERP/TMS khách hàng',
          'Cảnh báo quá tốc độ, thời gian lái xe liên tục & nhiên liệu'
        ]
  );
  const [newHwFeatureInput, setNewHwFeatureInput] = useState('');
  const [newSwFeatureInput, setNewSwFeatureInput] = useState('');
  const [polSmartLinks, setPolSmartLinks] = useState<ERPSmartSystemLink[]>(
    kd04CatalogBlank
      ? []
      : [
          KD04_SMART_SYSTEM_TEMPLATES[0],
          KD04_SMART_SYSTEM_TEMPLATES[1],
          KD04_SMART_SYSTEM_TEMPLATES[2],
          KD04_SMART_SYSTEM_TEMPLATES[5]
        ]
  );
  const [customSysName, setCustomSysName] = useState('');
  const [customSysProtocol, setCustomSysProtocol] = useState('REST API / Webhook JSON');
  const [customSysEndpoint, setCustomSysEndpoint] = useState('');
  const [kd04Search, setKd04Search] = useState('');
  const [kd04CategoryFilter, setKd04CategoryFilter] = useState<'ALL' | 'HARDWARE' | 'SOFTWARE' | 'BUNDLE'>('ALL');
  const [inlineHwInputs, setInlineHwInputs] = useState<Record<string, string>>({});
  const [inlineSwInputs, setInlineSwInputs] = useState<Record<string, string>>({});
  const [inlineSysSelects, setInlineSysSelects] = useState<Record<string, string>>({});
  const enteringNewProduct = kd04Catalog.length === 0 || isCustomProductMode;

  // --- KD05 State: New Site Survey ---
  const [srvTitle, setSrvTitle] = useState('');
  const [srvCustId, setSrvCustId] = useState('');
  const [srvAddress, setSrvAddress] = useState('');
  const [srvSolution, setSrvSolution] = useState('');
  const [srvBom, setSrvBom] = useState('MIG-4G-C8i + Ăng-ten GPS/4G + SIM M2M');

  // --- KD07 State: Project Management, Profit Tracking, Role Assignments & Contract Task KPIs ---
  const [hdContractId, setHdContractId] = useState(contracts[0]?.id || '');
  const [hdProjectName, setHdProjectName] = useState('');
  const [hdTechLead, setHdTechLead] = useState('KS. Trần Đức Minh (PM Khối Triển khai)');
  const [hdScopeIn, setHdScopeIn] = useState('Cung cấp thiết bị phần cứng, cấu hình kết nối máy chủ MIG Smartcar, đào tạo vận hành & nghiệm thu');
  const [hdScopeOut, setHdScopeOut] = useState('Hạ tầng cáp quang nội bộ tại trạm của Chủ đầu tư');
  const [hdCommitted, setHdCommitted] = useState('Độ sẵn sàng tín hiệu >= 99.5%, bảo hành 24 tháng theo Serial');
  const [editingFinanceProjectId, setEditingFinanceProjectId] = useState<string | null>(null);
  const [finEditDraft, setFinEditDraft] = useState<{
    contractValue: number;
    collectedAmount: number;
    hardwareBomCost: number;
    softwareCloudCost: number;
    deploymentLaborCost: number;
    commissionAndBonusCost: number;
    warrantyReserveCost: number;
  }>({
    contractValue: 0,
    collectedAmount: 0,
    hardwareBomCost: 0,
    softwareCloudCost: 0,
    deploymentLaborCost: 0,
    commissionAndBonusCost: 0,
    warrantyReserveCost: 0
  });
  const [roleFormByProject, setRoleFormByProject] = useState<
    Record<
      string,
      {
        personName: string;
        department: string;
        roleTitle: ERPProjectRoleTitle;
        responsibility: string;
        allocationPercent: number;
        bonusWeightPercent: number;
      }
    >
  >({});
  const [taskFormByProject, setTaskFormByProject] = useState<
    Record<
      string,
      {
        title: string;
        assigneeName: string;
        roleLabel: string;
        dueDate: string;
        kpiMetricName: string;
        kpiTargetValue: string;
        kpiActualValue: string;
        kpiWeightPercent: number;
        kpiScorePercent: number;
      }
    >
  >({});

  // --- KD08 State: New Payment Request ---
  const [payContractId, setPayContractId] = useState('');
  const [rejectPaymentId, setRejectPaymentId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<number | ''>('');
  const [payMilestone, setPayMilestone] = useState('');
  const [payDueDate, setPayDueDate] = useState('');
  const [payRequestId, setPayRequestId] = useState('');
  const paySavingRef = useRef(false);
  const [paySaving, setPaySaving] = useState(false);
  // id và mã của lần lập, giữ tới khi lưu xong: lần gửi trước có tới máy chủ muộn thì vẫn là cùng một phiếu.
  const payAttemptRef = useRef<{ id: string; code: string } | null>(null);
  // Lần lập báo lỗi mà chưa chắc đã lưu: form khóa, gửi lại đúng phiếu này hoặc đọc máy chủ để biết kết quả.
  const [unconfirmedPay, setUnconfirmedPay] = useState<{ payment: ERPPayment; message: string } | null>(null);
  const [invoiceDrafts, setInvoiceDrafts] = useState<
    Record<string, { number: string; date: string }>
  >({});

  // --- KD09 State: New Customer Care ---
  const [careCustId, setCareCustId] = useState('');
  const [careTitle, setCareTitle] = useState('');
  const [careType, setCareType] = useState<ERPCustomerCareRecord['type']>('RENEWAL');
  const [careCsat, setCareCsat] = useState<number>(5);
  const [careActionPlan, setCareActionPlan] = useState('');

  // --- KD11 State: New Warranty Ticket ---
  const [wtSerial, setWtSerial] = useState('');
  const [wtIssue, setWtIssue] = useState('');
  const [wtSolution, setWtSolution] = useState('');
  const [wtPriority, setWtPriority] = useState<ERPWarrantyTicket['priority']>('HIGH');
  const paymentDraft = useDraftAutosave('kd08-payment', {
    payContractId,
    payAmount,
    payMilestone,
    payDueDate
  });
  const careDraft = useDraftAutosave('kd09-care', {
    careCustId,
    careTitle,
    careType,
    careActionPlan
  });
  const warrantyDraft = useDraftAutosave('kd11-warranty', {
    wtSerial,
    wtIssue,
    wtPriority
  });

  const entCustomerKey = entCustomers.map((customer) => customer.id).join('\u0001');
  React.useEffect(() => {
    const allowed = new Set(entCustomerKey ? entCustomerKey.split('\u0001') : []);
    if (actCustId && !allowed.has(actCustId)) {
      setActCustId('');
      setActOpportunityId('');
    }
    if (srvCustId && !allowed.has(srvCustId)) setSrvCustId('');
    if (careCustId && !allowed.has(careCustId)) setCareCustId('');
    if (transferCustId && !allowed.has(transferCustId)) setTransferCustId('');
  }, [entCustomerKey, actCustId, srvCustId, careCustId, transferCustId]);

  const selectedCustomer360 = customer360Id
    ? customers.find((c) => c.id === customer360Id) || null
    : null;

  // Duplicate check helper for KD01
  const normalizedTax = dupTaxCheck.trim().replace(/\s+/g, '').toLowerCase();
  const normalizedPhone = dupPhoneCheck.trim().replace(/[\s.\-]/g, '');
  const duplicateMatches = entCustomers.filter((c) => {
    const matchTax = normalizedTax && c.taxId.trim().toLowerCase().includes(normalizedTax);
    const matchPhone =
      normalizedPhone && c.phone.replace(/[\s.\-]/g, '').includes(normalizedPhone);
    return Boolean(matchTax || matchPhone);
  });

  // Handlers
  const handleTransferCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = pickActivityCustomer(entCustomers, transferCustId);
    if (!cust) {
      onShowToast(ACTIVITY_CUSTOMER_REQUIRED_TOAST, 'error');
      return;
    }
    if (!transferToAssignee.trim()) {
      onShowToast('Nhập tên người nhận bàn giao.', 'error');
      return;
    }
    const prevAssignee = (cust.assignedTo || '').trim();
    const updated: ERPCustomer = {
      ...cust,
      assignedTo: transferToAssignee,
      assignmentHistory: [
        ...(cust.assignmentHistory || []),
        {
          id: `asg-${Date.now()}`,
          fromAssignee: prevAssignee,
          toAssignee: transferToAssignee,
          reason: transferReason,
          date: new Date().toLocaleDateString('vi-VN')
        }
      ],
      updatedAt: new Date().toISOString()
    };
    await upsertCustomer(updated);
    await recordAuditLog({
      subsystem: 'KD01',
      action: 'CHUYEN_GIAO_KHACH_HANG',
      targetId: cust.id,
      targetCode: cust.code,
      summary: `Chuyển giao khách hàng ${cust.name} từ ${customerAssigneeLabel(prevAssignee)} sang ${transferToAssignee}`,
      entity: cust.entity
    });
    onShowToast(`Đã chuyển giao khách hàng ${cust.name} sang ${transferToAssignee} và ghi nhận lịch sử!`, 'success');
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = pickActivityCustomer(entCustomers, actCustId);
    if (!cust) {
      onShowToast(ACTIVITY_CUSTOMER_REQUIRED_TOAST, 'error');
      return;
    }
    if (!actTitle.trim()) return;
    const linkedLead = leads.find((l) => l.id === actOpportunityId);
    const hasInitialOutcome = Boolean(actInitialOutcome.trim());
    const newAct: ERPSalesActivity = {
      id: `act-${Date.now()}`,
      code: nextSeriesCode(salesActivities.map((item) => item.code), `ACT-${vietnamYear()}-`, { floor: 101 }),
      type: actType,
      title: actTitle.trim(),
      customerId: cust.id,
      customerName: cust.name,
      contactPerson: actContactPerson.trim() || cust.representative,
      opportunityId: linkedLead?.id,
      opportunityCode: linkedLead?.code,
      scheduledAt: actDate,
      completedAt: hasInitialOutcome ? new Date().toLocaleString('vi-VN') : undefined,
      status: hasInitialOutcome ? 'DONE' : 'PLANNED',
      outcome: hasInitialOutcome ? actInitialOutcome.trim() : undefined,
      customerReaction: hasInitialOutcome ? 'POSITIVE' : undefined,
      nextAction: actNextAction.trim() || 'Báo cáo kết quả và chuyển bước kinh doanh tiếp theo',
      nextActionDate: actNextDate,
      nextStepModule: actNextStepModule,
      assignedTo: currentUser?.fullName || 'Nguyễn Văn Hải (TP Kinh doanh)',
      entity: recordEntityFor(currentUser, selectedEntity === 'ALL' ? cust.entity : selectedEntity),
      updatedAt: new Date().toISOString()
    };
    await upsertSalesActivity(newAct);
    setActTitle('');
    setActInitialOutcome('');
    setActNextAction('');
    setActDate(null);
    setActNextDate(null);
    onShowToast(
      hasInitialOutcome
        ? `Đã ghi nhận hoạt động & kết quả ${newAct.code} (Gắn kết ${actNextStepModule})!`
        : `Đã lập lịch hoạt động bán hàng ${newAct.code} gắn kết bước ${actNextStepModule}!`,
      'success'
    );
  };

  const openReportActivityModal = (act: ERPSalesActivity) => {
    const cust = customers.find((c) => c.id === act.customerId);
    const linkedLead =
      leads.find((l) => l.id === act.opportunityId) ||
      leads.find((l) => l.customerId === act.customerId);
    setReportingActId(act.id);
    setReportOutcome(
      act.outcome ||
        'Đã hoàn thành buổi làm việc với khách hàng, thống nhất thông số kỹ thuật và lộ trình triển khai bước tiếp theo.'
    );
    setReportReaction(act.customerReaction || 'POSITIVE');
    setReportNextAction(
      act.nextAction || 'Chuyển sang khảo sát kỹ thuật hiện trường & lập báo giá chính thức'
    );
    setReportNextDate(act.nextActionDate || vietnamDate(7));
    if (act.nextStepModule === 'KD02') {
      setReportChainMode('FOLLOWUP_KD02');
    } else if (act.nextStepModule === 'KD03') {
      setReportChainMode('OPPORTUNITY_KD03');
    } else if (act.nextStepModule === 'KD06') {
      setReportChainMode('CONTRACT_KD06');
    } else {
      setReportChainMode('SURVEY_KD05');
    }
    setReportTargetLeadStage(
      !linkedLead
        ? 'SOLUTION'
        : linkedLead.stage === 'NEW'
        ? 'QUALIFIED'
        : linkedLead.stage === 'QUALIFIED'
        ? 'SOLUTION'
        : linkedLead.stage === 'SOLUTION'
        ? 'QUOTING'
        : 'NEGOTIATION'
    );
    setReportEstimatedValue(linkedLead?.estimatedValue || 0);
    setReportSurveyAddress(cust?.address || 'Trụ sở / Hiện trường xe & trạm của khách hàng');
    setReportSurveyBom('Thiết bị MIG-4G-C8i + Camera AI MVN-C2i + SIM M2M APN riêng');
  };

  const handleSaveActivityReportAndNextStep = async (e: React.FormEvent) => {
    e.preventDefault();
    const act = salesActivities.find((a) => a.id === reportingActId);
    if (!act) return;
    const cust = customers.find((c) => c.id === act.customerId);
    if (!cust) {
      onShowToast('Không tìm thấy khách hàng của hoạt động này. Không lưu được báo cáo.', 'error');
      return;
    }
    const actorName = currentUser?.fullName || 'Nguyễn Văn Hải (TP Kinh doanh)';

    let generatedNextStepModule: ERPSalesActivity['nextStepModule'] = act.nextStepModule;
    let generatedRecordCode: string | undefined = act.nextStepRecordCode;
    let linkedOpportunityId = act.opportunityId;
    let linkedOpportunityCode = act.opportunityCode;
    let heldStageNote = '';

    // 1. Chain to Follow-up Activity in KD02
    if (reportChainMode === 'FOLLOWUP_KD02') {
      const followupCode = nextSeriesCode(salesActivities.map((item) => item.code), `ACT-${vietnamYear()}-`, { floor: 101 });
      const followupAct: ERPSalesActivity = {
        id: `act-${Date.now() + 1}`,
        code: followupCode,
        type: reportFollowupType,
        title: reportNextAction.trim() || `Hoạt động tiếp theo sau ${act.code}: ${act.title}`,
        customerId: act.customerId,
        customerName: act.customerName,
        contactPerson: act.contactPerson,
        opportunityId: act.opportunityId,
        opportunityCode: act.opportunityCode,
        scheduledAt: reportNextDate,
        status: 'PLANNED',
        nextAction: 'Đánh giá kết quả và thúc đẩy chốt cơ hội / báo giá',
        nextActionDate: reportNextDate,
        nextStepModule: 'KD05',
        assignedTo: act.assignedTo || actorName,
        entity: act.entity,
        updatedAt: new Date().toISOString()
      };
      await upsertSalesActivity(followupAct);
      generatedNextStepModule = 'KD02';
      generatedRecordCode = followupCode;
    }

    // 2. Chain to Create or Advance Opportunity in KD03
    if (reportChainMode === 'OPPORTUNITY_KD03') {
      const existingLead =
        leads.find((l) => l.id === act.opportunityId) ||
        leads.find((l) => l.customerId === act.customerId);
      const clamped = clampLeadStageForQuoteGate(existingLead, reportTargetLeadStage, quotes);
      const appliedStage = clamped.stage as LeadStage;
      const stageMeta =
        PIPELINE_6_STAGES.find((s) => s.stage === appliedStage) || PIPELINE_6_STAGES[2];
      if (clamped.held) {
        heldStageNote = `${clamped.held} Bước phễu giữ nguyên.`;
      }

      if (existingLead) {
        const reportNote = `[Báo cáo từ ${act.code}]: ${reportOutcome.trim()} → Bước tiếp: ${reportNextAction.trim()}`;
        const nextValue = Number(reportEstimatedValue) || existingLead.estimatedValue;
        const stageUnchanged = clamped.held || appliedStage === existingLead.stage;
        if (stageUnchanged && !heldStageNote) {
          heldStageNote = 'Bước phễu giữ nguyên.';
        }
        const updatedLead: ERPLead = stageUnchanged
          ? {
              ...existingLead,
              estimatedValue: nextValue,
              notes: reportNote,
              updatedAt: new Date().toISOString()
            }
          : {
              ...existingLead,
              stage: appliedStage,
              probability: stageMeta.prob,
              estimatedValue: nextValue,
              notes: reportNote,
              stageHistory: [
                ...(existingLead.stageHistory || []),
                {
                  id: `stg-${Date.now()}`,
                  fromStage: existingLead.stage,
                  toStage: appliedStage,
                  changedAt: new Date().toLocaleDateString('vi-VN'),
                  changedBy: actorName,
                  durationDays: 2,
                  note: `Chuyển bước từ kết quả hoạt động ${act.code}: ${reportOutcome.trim()}`
                }
              ],
              updatedAt: new Date().toISOString()
            };
        await upsertLead(updatedLead);
        linkedOpportunityId = updatedLead.id;
        linkedOpportunityCode = updatedLead.code;
        generatedRecordCode = updatedLead.code;
      } else {
        const newLeadCode = nextSeriesCode(leads.map((item) => item.code), `OPP-${vietnamYear()}-`, { floor: 101 });
        const newLead: ERPLead = {
          id: `lead-${Date.now() + 2}`,
          code: newLeadCode,
          title: `Dự án ${act.customerName} — ${act.title}`,
          customerId: act.customerId,
          customerName: act.customerName,
          contactPerson: act.contactPerson || cust?.representative || 'Ban Quản lý Dự án',
          phone: cust?.phone || '',
          productInterest: reportSurveyBom,
          estimatedValue: Number(reportEstimatedValue) || 0,
          stage: appliedStage,
          probability: stageMeta.prob,
          expectedCloseDate: reportNextDate,
          assignedTo: act.assignedTo || actorName,
          notes: `Khởi tạo từ báo cáo hoạt động ${act.code}: ${reportOutcome.trim()}`,
          entity: recordEntityFor(currentUser, act.entity),
          stageHistory: [
            {
              id: `stg-${Date.now()}`,
              fromStage: 'NEW',
              toStage: appliedStage,
              changedAt: new Date().toLocaleDateString('vi-VN'),
              changedBy: actorName,
              durationDays: 1,
              note: `Khởi tạo cơ hội từ hoạt động ${act.code}`
            }
          ],
          updatedAt: new Date().toISOString()
        };
        await upsertLead(newLead);
        linkedOpportunityId = newLead.id;
        linkedOpportunityCode = newLead.code;
        generatedRecordCode = newLeadCode;
      }
      generatedNextStepModule = 'KD03';
    }

    // 3. Chain to Technical Site Survey & Solution/Quote in KD05
    if (reportChainMode === 'SURVEY_KD05') {
      const newSurveyCode = nextSeriesCode(surveys.map((item) => item.code), `SRV-${vietnamYear()}-`, { floor: 101 });
      const newSurvey: ERPSiteSurvey = {
        id: `srv-${Date.now() + 3}`,
        code: newSurveyCode,
        title: `Khảo sát & Giải pháp từ ${act.code}: ${act.title}`,
        customerId: act.customerId,
        customerName: act.customerName,
        opportunityId: linkedOpportunityId,
        opportunityCode: linkedOpportunityCode,
        surveyDate: reportNextDate,
        location: reportSurveyAddress.trim() || cust?.address || 'Theo địa điểm khách hàng',
        siteAddress: reportSurveyAddress.trim() || cust?.address || 'Theo địa điểm khách hàng',
        currentStatusSummary: reportOutcome.trim(),
        technicalRequirements: reportNextAction.trim(),
        proposedSolution: `Giải pháp kỹ thuật đề xuất sau hoạt động ${act.code} (${act.type}): ${reportNextAction.trim()}`,
        hardwareBomSummary: reportSurveyBom.trim(),
        bomSummary: reportSurveyBom.trim(),
        salesOwner: act.assignedTo || actorName,
        technicalEngineer: 'Đội Kỹ thuật Triển khai & R&D MIG',
        status: 'SOLUTION_APPROVED',
        entity: act.entity,
        updatedAt: new Date().toISOString()
      };
      await upsertSurvey(newSurvey);
      generatedNextStepModule = 'KD05';
      generatedRecordCode = newSurveyCode;
    }

    // 4. Chain to Contract / Negotiation in KD06
    if (reportChainMode === 'CONTRACT_KD06') {
      generatedNextStepModule = 'KD06';
      generatedRecordCode = linkedOpportunityCode || `HD-DU-THAO-${act.code}`;
    }

    // Update the reported Sales Activity itself
    const updatedAct: ERPSalesActivity = {
      ...act,
      status: 'DONE',
      completedAt: new Date().toLocaleString('vi-VN'),
      outcome: reportOutcome.trim(),
      customerReaction: reportReaction,
      nextAction: reportNextAction.trim() || act.nextAction,
      nextActionDate: reportNextDate,
      opportunityId: linkedOpportunityId,
      opportunityCode: linkedOpportunityCode,
      nextStepModule: generatedNextStepModule,
      nextStepRecordCode: generatedRecordCode,
      updatedAt: new Date().toISOString()
    };

    await upsertSalesActivity(updatedAct);
    await recordAuditLog({
      subsystem: 'KD02',
      action: 'BAO_CAO_KET_QUA_VA_CHUYEN_BUOC',
      targetId: act.id,
      targetCode: act.code,
      summary: `Báo cáo KQ hoạt động ${act.code} (${act.customerName}): "${reportOutcome.trim()}" → Chuyển bước ${
        generatedNextStepModule || 'KD02'
      } ${generatedRecordCode ? `(${generatedRecordCode})` : ''}`,
      entity: act.entity
    });

    setReportingActId(null);
    onShowToast(
      `Đã lưu báo cáo kết quả ${act.code}${
        generatedRecordCode ? ` và khởi tạo hồ sơ bước tiếp theo ${generatedRecordCode} tại ${generatedNextStepModule}` : ''
      }!${heldStageNote ? ` ${heldStageNote}` : ''}`,
      heldStageNote ? 'info' : 'success'
    );

    if (reportAutoNavigate && generatedNextStepModule) {
      onSelectModule(generatedNextStepModule);
    }
  };

  // Helper to ensure every ERPPricePolicy has rich hardware/software features, image, and smart system links
  const resolvePolicyRichProfile = (pol: ERPPricePolicy) => {
    const matchedProd = PRODUCTS_LIST.find((p) => p.code === pol.productCode);
    const presetImg =
      KD04_IMAGE_PRESETS.find((img) => pol.productCode.includes(img.productCodeMatch))?.url ||
      (pol.serviceType === 'SUBSCRIPTION' || pol.serviceType === 'BUNDLE'
        ? KD04_IMAGE_PRESETS[5].url
        : KD04_IMAGE_PRESETS[0].url);

    const defaultHw =
      pol.hardwareFeatures && pol.hardwareFeatures.length > 0
        ? pol.hardwareFeatures
        : matchedProd
        ? Object.entries(matchedProd.specs).map(([k, v]) => `${k}: ${v}`)
        : [
            'Vi xử lý ARM Cortex-M4 32-bit công nghiệp',
            'Modem 4G LTE Cat-1 / Fallback 2G đa băng tần',
            'Định vị đa hệ GNSS (GPS + GLONASS + BeiDou)',
            'Cổng RS232, RS485, CANbus J1939 & Đầu đọc thẻ RFID'
          ];

    const defaultSw =
      pol.softwareFeatures && pol.softwareFeatures.length > 0
        ? pol.softwareFeatures
        : pol.productCode.includes('WF7')
        ? [
            'Quản trị đám mây qua MIG Network Controller (8578/2022/QTG)',
            'Tự động cấu hình nhà mạng TR-069 / TR-369 (USP)',
            'Bảo mật WPA3-Enterprise, VLAN & AI WiFi Doctor'
          ]
        : pol.productCode.includes('E08')
        ? [
            'Giao thức ngành điện IEC 60870-5-104, IEC 61850 & Modbus TCP',
            'AI dự báo quá nhiệt đầu cáp & cảnh báo phóng điện cục bộ',
            'Đồng bộ trực tiếp Trung tâm Điều độ SCADA Điện lực'
          ]
        : [
            'Nâng cấp Firmware từ xa FOTA (GitLab CI/CD)',
            'Truyền dữ liệu thời gian thực 10s/lần về MIG Smartcar Cloud',
            'Cổng OpenAPI / Webhook đẩy dữ liệu sang ERP/TMS khách hàng',
            'Cảnh báo quá tốc độ, thời gian lái xe liên tục & nhiên liệu'
          ];

    const defaultLinks: ERPSmartSystemLink[] =
      pol.smartSystemLinks && pol.smartSystemLinks.length > 0
        ? pol.smartSystemLinks
        : pol.productCode.includes('WF7')
        ? [KD04_SMART_SYSTEM_TEMPLATES[3], KD04_SMART_SYSTEM_TEMPLATES[5]]
        : pol.productCode.includes('E08')
        ? [KD04_SMART_SYSTEM_TEMPLATES[4], KD04_SMART_SYSTEM_TEMPLATES[6]]
        : [
            KD04_SMART_SYSTEM_TEMPLATES[0],
            KD04_SMART_SYSTEM_TEMPLATES[1],
            KD04_SMART_SYSTEM_TEMPLATES[2],
            KD04_SMART_SYSTEM_TEMPLATES[5]
          ];

    return {
      imageUrl: pol.imageUrl || presetImg,
      hardwareFeatures: defaultHw,
      softwareFeatures: defaultSw,
      smartSystemLinks: defaultLinks,
      firmwareVersion: pol.firmwareVersion || matchedProd?.firmwareLatest || 'v4.8.2-prod',
      bomCode: pol.bomCode || `BOM-${pol.productCode}`,
      warrantyMonths: pol.warrantyMonths ?? 24,
      description:
        pol.description ||
        matchedProd?.description ||
        'Sản phẩm công nghệ cao Make in Vietnam tích hợp phần cứng công nghiệp và nền tảng quản trị thông minh.'
    };
  };

  const handleSelectCatalogProduct = (code: string) => {
    setPolProductCode(code);
    const prod = kd04Catalog.find((p) => p.code === code);
    if (prod) {
      setPolCustomName(prod.name);
      setPolDescription(prod.description);
      setPolFirmwareVersion(`${prod.firmwareLatest} (${prod.gitlabRef})`);
      setPolBomCode(`BOM-${prod.code}-REV3`);
      const specList = Object.entries(prod.specs).map(([k, v]) => `${k}: ${v}`);
      if (specList.length > 0) {
        setPolHwFeatures(specList);
      }
      const matchedPreset = KD04_IMAGE_PRESETS.find((img) => code.includes(img.productCodeMatch));
      if (matchedPreset) {
        setPolImageUrl(matchedPreset.url);
      }
    }
  };

  const kd04EntitySeen = React.useRef(kd04CatalogEntity);
  const editingPolicyIdRef = React.useRef(editingPolicyId);
  editingPolicyIdRef.current = editingPolicyId;
  React.useEffect(() => {
    if (kd04EntitySeen.current === kd04CatalogEntity) return;
    kd04EntitySeen.current = kd04CatalogEntity;
    if (editingPolicyIdRef.current) return;
    setPolServiceType('HARDWARE');
    setPolUnit('Bộ');
    setPolBillingCycle('ONE_TIME');
    setPolBasePrice(0);
    setPolCostPrice(0);
    setPolMaxDiscount(0);
    setPolWarrantyMonths(24);
    setPolCustCat('Doanh nghiệp B2B Nội địa');
    setPolCustomCode('');
    if (kd04Catalog.length === 0) {
      setIsCustomProductMode(true);
      setPolProductCode('');
      setPolCustomCode('');
      setPolCustomName('');
      setPolDescription('');
      setPolFirmwareVersion('');
      setPolBomCode('');
      setPolImageUrl('');
      setPolHwFeatures([]);
      setPolSwFeatures([]);
      setPolSmartLinks([]);
      return;
    }
    setIsCustomProductMode(false);
    setPolSwFeatures([
      'Nâng cấp Firmware từ xa FOTA (GitLab CI/CD)',
      'Truyền dữ liệu thời gian thực 10s/lần về MIG Smartcar Cloud',
      'Tích hợp Webhook / REST API đồng bộ ERP/TMS khách hàng',
      'Cảnh báo quá tốc độ, thời gian lái xe liên tục & nhiên liệu'
    ]);
    setPolSmartLinks([
      KD04_SMART_SYSTEM_TEMPLATES[0],
      KD04_SMART_SYSTEM_TEMPLATES[1],
      KD04_SMART_SYSTEM_TEMPLATES[2],
      KD04_SMART_SYSTEM_TEMPLATES[5]
    ]);
    handleSelectCatalogProduct(kd04Catalog[0].code);
  }, [kd04CatalogEntity]);

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const issue = productImageIssue(file);
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    void compressProductImage(file)
      .then((url) => {
        setPolImageUrl(url);
        onShowToast(`Đã tải lên hình ảnh "${file.name}" cho sản phẩm!`, 'info');
      })
      .catch((err: unknown) => {
        onShowToast(err instanceof Error ? err.message : 'Không xử lý được ảnh.', 'error');
      });
  };

  const handleAddCustomSmartSystem = () => {
    if (!customSysName.trim()) {
      onShowToast('Vui lòng nhập tên hệ thống thông minh của khách hàng cần gắn kết!', 'error');
      return;
    }
    const newLink: ERPSmartSystemLink = {
      id: `sys-custom-${Date.now()}`,
      systemCode: `SYS-KH-${Math.floor(100 + Math.random() * 900)}`,
      systemName: customSysName.trim(),
      category: 'CUSTOMER_SMART_SYSTEM',
      protocol: customSysProtocol,
      endpointOrTopic: customSysEndpoint.trim() || 'https://api-partner.customer.vn/v1/mig-bridge',
      syncStatus: 'ACTIVE',
      dataFlowSummary: 'Kết nối hai chiều đồng bộ telemetry, cảnh báo và lệnh điều khiển từ hệ thống khách hàng'
    };
    setPolSmartLinks((prev) => [...prev, newLink]);
    setCustomSysName('');
    setCustomSysEndpoint('');
    onShowToast(`Đã gắn kết hệ thống "${newLink.systemName}" vào cấu hình sản phẩm!`, 'info');
  };

  const handleEditPolicy = (pol: ERPPricePolicy) => {
    const rich = resolvePolicyRichProfile(pol);
    const inCatalog = kd04Catalog.some((p) => p.code === pol.productCode);
    setEditingPolicyId(pol.id);
    setIsCustomProductMode(!inCatalog);
    if (inCatalog) {
      setPolProductCode(pol.productCode);
    } else {
      setPolCustomCode(pol.productCode);
    }
    setPolCustomName(pol.productName);
    setPolServiceType((pol.serviceType || pol.productType || 'HARDWARE') as typeof polServiceType);
    setPolUnit(pol.unit || 'Bộ');
    setPolBillingCycle((pol.billingCycle || 'ONE_TIME') as 'ONE_TIME' | 'ANNUAL' | 'MONTHLY');
    const unitPrice = pol.basePrice ?? pol.listPrice ?? 0;
    setPolBasePrice(unitPrice);
    setPolCostPrice(canViewCostAndProfit || canEditCostPrice ? (pol.costPrice > 0 ? pol.costPrice : 0) : 0);
    setPolMaxDiscount(pol.maxDiscountPercentWithoutApproval ?? pol.maxAutoDiscountPercent ?? 0);
    setPolCustCat(pol.customerCategory || 'Doanh nghiệp B2B Nội địa');
    setPolWarrantyMonths(rich.warrantyMonths);
    setPolFirmwareVersion(rich.firmwareVersion);
    setPolBomCode(rich.bomCode);
    setPolDescription(rich.description);
    setPolImageUrl(rich.imageUrl);
    setPolHwFeatures([...rich.hardwareFeatures]);
    setPolSwFeatures([...rich.softwareFeatures]);
    setPolSmartLinks([...rich.smartSystemLinks]);
    onShowToast(`Đang nạp cấu hình "${pol.productCode}" lên khung chỉnh sửa phần cứng, phần mềm & hệ thống!`, 'info');
  };

  const handleResetPolicyForm = () => {
    setEditingPolicyId(null);
    setIsCustomProductMode(kd04Catalog.length === 0);
    if (kd04Catalog[0]) {
      handleSelectCatalogProduct(kd04Catalog[0].code);
    } else {
      setPolProductCode('');
      setPolCustomCode('');
      setPolCustomName('');
      setPolDescription('');
      setPolFirmwareVersion('');
      setPolBomCode('');
      setPolImageUrl('');
      setPolHwFeatures([]);
      setPolSwFeatures([]);
      setPolSmartLinks([]);
    }
    setPolServiceType('HARDWARE');
    setPolUnit('Bộ');
    setPolBillingCycle('ONE_TIME');
    setPolBasePrice(0);
    setPolCostPrice(0);
    setPolMaxDiscount(0);
    setPolWarrantyMonths(24);
    setPolCustCat('Doanh nghiệp B2B Nội địa');
    setPolCustomCode('');
  };

  const handleCreatePricePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = enteringNewProduct ? undefined : kd04Catalog.find((p) => p.code === polProductCode);
    const finalCode = enteringNewProduct
      ? polCustomCode.trim().toUpperCase() ||
        `${kd04CatalogEntity === 'MIG' ? 'MIG-SP' : 'SP'}-${Date.now().toString().slice(-4)}`
      : prod?.code || polProductCode;
    const finalName = polCustomName.trim() || prod?.name || '';
    if (!finalCode || !finalName) {
      onShowToast('Nhập mã và tên sản phẩm trước khi lưu chính sách giá.', 'error');
      return;
    }
    const existingPol = editingPolicyId ? pricePolicies.find((p) => p.id === editingPolicyId) : undefined;
    const priceEdits = { canEditListPrice, canEditCostPrice, canEditDiscountCap };
    const typedPrices = { listPrice: Number(polBasePrice), costPrice: Number(polCostPrice), discountCap: Number(polMaxDiscount) };
    if (canEditDiscountCap) {
      const capIssue = kd04DiscountCapIssue(typedPrices.discountCap);
      if (capIssue) {
        onShowToast(capIssue, 'error');
        return;
      }
    }
    if (canEditListPrice && (!Number.isFinite(typedPrices.listPrice) || typedPrices.listPrice < 0)) {
      onShowToast('Đơn giá niêm yết không được âm.', 'error');
      return;
    }
    if (canEditCostPrice && (!Number.isFinite(typedPrices.costPrice) || typedPrices.costPrice < 0)) {
      onShowToast('Giá vốn không được âm.', 'error');
      return;
    }
    const committed = kd04CommittedPrices(priceEdits, typedPrices, existingPol);
    const persisted = kd04PersistedPrices(priceEdits, typedPrices, existingPol);
    const priceVal = committed.basePrice;

    const prevPrice = existingPol ? existingPol.basePrice ?? existingPol.listPrice ?? priceVal : priceVal;
    const updatedHistory = [...(existingPol?.priceHistory || [])];
    if (existingPol && canEditListPrice && prevPrice !== priceVal) {
      updatedHistory.unshift({
        date: new Date().toLocaleDateString('vi-VN'),
        actor: currentUser?.fullName || 'Quản trị viên Hệ thống',
        oldPrice: prevPrice,
        newPrice: priceVal,
        note: 'Cập nhật cấu hình tính năng phần cứng/phần mềm & điều chỉnh đơn giá niêm yết'
      });
    }

    const newPol: ERPPricePolicy = {
      id: existingPol?.id || `pol-${Date.now()}`,
      code: existingPol?.code || `BGIA-${vietnamYear()}-${pricePolicies.length + 11}`,
      productId: prod ? prod.id : `custom-${finalCode}`,
      productCode: finalCode,
      productName: finalName,
      description: polDescription.trim(),
      imageUrl: polImageUrl,
      hardwareFeatures: polHwFeatures,
      softwareFeatures: polSwFeatures,
      smartSystemLinks: polSmartLinks,
      firmwareVersion: polFirmwareVersion.trim(),
      bomCode: polBomCode.trim(),
      warrantyMonths: Number(polWarrantyMonths) || 24,
      serviceType: polServiceType,
      productType: polServiceType,
      billingCycle: polBillingCycle,
      unit: polUnit.trim() || 'Bộ',
      basePrice: committed.basePrice,
      listPrice: committed.listPrice,
      costPrice: committed.costPrice,
      vatRate: polServiceType === 'SUBSCRIPTION' || polServiceType === 'SOFTWARE_LICENSE' ? 8 : 10,
      customerCategory: polCustCat,
      minQuantity: existingPol?.minQuantity ?? 1,
      maxDiscountPercentWithoutApproval: committed.maxDiscountPercentWithoutApproval,
      maxAutoDiscountPercent: committed.maxAutoDiscountPercent,
      effectiveFrom: existingPol?.effectiveFrom || startOfYear(),
      effectiveTo: existingPol?.effectiveTo || endOfYear(),
      validFrom: existingPol?.validFrom || startOfYear(),
      validTo: existingPol?.validTo || endOfYear(),
      approvalStatus: 'ACTIVE',
      status: 'ACTIVE',
      priceHistory: updatedHistory,
      entity: recordEntityFor(
        currentUser,
        selectedEntity === 'ALL' ? existingPol?.entity || prod?.entity || 'MIG' : selectedEntity
      ),
      updatedAt: new Date().toISOString()
    };
    if (persisted.basePrice === undefined) delete newPol.basePrice;
    if (persisted.listPrice === undefined) delete newPol.listPrice;
    if (persisted.costPrice === undefined) {
      delete (newPol as { costPrice?: number }).costPrice;
    }
    if (persisted.maxDiscountPercentWithoutApproval === undefined) {
      delete newPol.maxDiscountPercentWithoutApproval;
    }
    if (persisted.maxAutoDiscountPercent === undefined) {
      delete newPol.maxAutoDiscountPercent;
    }

    await upsertPricePolicy(newPol);
    await recordAuditLog({
      subsystem: 'KD04',
      action: existingPol ? 'CAP_NHAT_SAN_PHAM_VA_GIA' : 'THEM_SAN_PHAM_VA_CHINH_SACH_GIA',
      targetId: newPol.id,
      targetCode: newPol.productCode,
      summary: `${existingPol ? 'Cập nhật' : 'Ban hành mới'} sản phẩm ${newPol.productCode} (${newPol.hardwareFeatures?.length || 0} tính năng phần cứng, ${newPol.softwareFeatures?.length || 0} tính năng phần mềm, gắn kết ${newPol.smartSystemLinks?.length || 0} hệ thống thông minh)`,
      entity: newPol.entity
    });

    setEditingPolicyId(null);
    onShowToast(
      existingPol
        ? `Đã lưu cập nhật tính năng phần cứng/phần mềm, hình ảnh & hệ thống quản trị cho ${newPol.productCode}!`
        : `Đã thêm sản phẩm & chính sách giá ${newPol.code} (${newPol.productCode}) thành công!`,
      'success'
    );
  };

  const handleDeletePolicyItem = async (pol: ERPPricePolicy) => {
    await deletePricePolicy(pol.id);
    await recordAuditLog({
      subsystem: 'KD04',
      action: 'XOA_SAN_PHAM_CHINH_SACH_GIA',
      targetId: pol.id,
      targetCode: pol.productCode,
      summary: `Đã xóa bỏ chính sách sản phẩm ${pol.code} (${pol.productCode} - ${pol.productName}) khỏi danh mục KD04`,
      entity: pol.entity
    });
    if (editingPolicyId === pol.id) {
      setEditingPolicyId(null);
    }
    onShowToast(`Đã xóa sản phẩm / chính sách giá ${pol.productCode} (${pol.code})!`, 'info');
  };

  // Inline quick handlers on each product card so user can add/remove HW/SW features & Smart Systems with 1 click
  const handleQuickAddHwFeature = async (pol: ERPPricePolicy) => {
    const val = (inlineHwInputs[pol.id] || '').trim();
    if (!val) {
      onShowToast('Nhập tên tính năng trước khi bấm Thêm.', 'info');
      return;
    }
    const rich = resolvePolicyRichProfile(pol);
    const updated: ERPPricePolicy = {
      ...pol,
      imageUrl: rich.imageUrl,
      hardwareFeatures: [...rich.hardwareFeatures, val],
      softwareFeatures: rich.softwareFeatures,
      smartSystemLinks: rich.smartSystemLinks,
      updatedAt: new Date().toISOString()
    };
    await upsertPricePolicy(updated);
    setInlineHwInputs((prev) => ({ ...prev, [pol.id]: '' }));
    onShowToast(`Đã bổ sung tính năng phần cứng "${val}" cho ${pol.productCode}!`, 'success');
  };

  const handleQuickRemoveHwFeature = async (pol: ERPPricePolicy, idx: number) => {
    const rich = resolvePolicyRichProfile(pol);
    const removed = rich.hardwareFeatures[idx];
    const updated: ERPPricePolicy = {
      ...pol,
      imageUrl: rich.imageUrl,
      hardwareFeatures: rich.hardwareFeatures.filter((_, i) => i !== idx),
      softwareFeatures: rich.softwareFeatures,
      smartSystemLinks: rich.smartSystemLinks,
      updatedAt: new Date().toISOString()
    };
    await upsertPricePolicy(updated);
    onShowToast(`Đã bớt tính năng phần cứng "${removed}" khỏi ${pol.productCode}!`, 'info');
  };

  const handleQuickAddSwFeature = async (pol: ERPPricePolicy) => {
    const val = (inlineSwInputs[pol.id] || '').trim();
    if (!val) {
      onShowToast('Nhập tên tính năng trước khi bấm Thêm.', 'info');
      return;
    }
    const rich = resolvePolicyRichProfile(pol);
    const updated: ERPPricePolicy = {
      ...pol,
      imageUrl: rich.imageUrl,
      hardwareFeatures: rich.hardwareFeatures,
      softwareFeatures: [...rich.softwareFeatures, val],
      smartSystemLinks: rich.smartSystemLinks,
      updatedAt: new Date().toISOString()
    };
    await upsertPricePolicy(updated);
    setInlineSwInputs((prev) => ({ ...prev, [pol.id]: '' }));
    onShowToast(`Đã bổ sung tính năng phần mềm "${val}" cho ${pol.productCode}!`, 'success');
  };

  const handleQuickRemoveSwFeature = async (pol: ERPPricePolicy, idx: number) => {
    const rich = resolvePolicyRichProfile(pol);
    const removed = rich.softwareFeatures[idx];
    const updated: ERPPricePolicy = {
      ...pol,
      imageUrl: rich.imageUrl,
      hardwareFeatures: rich.hardwareFeatures,
      softwareFeatures: rich.softwareFeatures.filter((_, i) => i !== idx),
      smartSystemLinks: rich.smartSystemLinks,
      updatedAt: new Date().toISOString()
    };
    await upsertPricePolicy(updated);
    onShowToast(`Đã bớt tính năng phần mềm "${removed}" khỏi ${pol.productCode}!`, 'info');
  };

  const handleQuickAttachSmartSystem = async (pol: ERPPricePolicy) => {
    const selectedCode = inlineSysSelects[pol.id] || KD04_SMART_SYSTEM_TEMPLATES[0].systemCode;
    const tpl =
      KD04_SMART_SYSTEM_TEMPLATES.find((t) => t.systemCode === selectedCode) ||
      KD04_SMART_SYSTEM_TEMPLATES[0];
    const rich = resolvePolicyRichProfile(pol);
    if (rich.smartSystemLinks.some((s) => s.systemCode === tpl.systemCode)) {
      onShowToast(`Hệ thống "${tpl.systemName}" đã được gắn kết với ${pol.productCode}!`, 'info');
      return;
    }
    const updated: ERPPricePolicy = {
      ...pol,
      imageUrl: rich.imageUrl,
      hardwareFeatures: rich.hardwareFeatures,
      softwareFeatures: rich.softwareFeatures,
      smartSystemLinks: [...rich.smartSystemLinks, { ...tpl, id: `lnk-${Date.now()}` }],
      updatedAt: new Date().toISOString()
    };
    await upsertPricePolicy(updated);
    onShowToast(`Đã gắn kết "${tpl.systemName}" vào sản phẩm ${pol.productCode}!`, 'success');
  };

  const handleQuickRemoveSmartSystem = async (pol: ERPPricePolicy, sysId: string) => {
    const rich = resolvePolicyRichProfile(pol);
    const updated: ERPPricePolicy = {
      ...pol,
      imageUrl: rich.imageUrl,
      hardwareFeatures: rich.hardwareFeatures,
      softwareFeatures: rich.softwareFeatures,
      smartSystemLinks: rich.smartSystemLinks.filter((s) => s.id !== sysId),
      updatedAt: new Date().toISOString()
    };
    await upsertPricePolicy(updated);
    onShowToast(`Đã gỡ kết nối hệ thống khỏi sản phẩm ${pol.productCode}!`, 'info');
  };

  const handleCreateSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = pickActivityCustomer(entCustomers, srvCustId);
    if (!cust) {
      onShowToast(ACTIVITY_CUSTOMER_REQUIRED_TOAST, 'error');
      return;
    }
    if (!srvTitle.trim()) return;
    const newSrv: ERPSiteSurvey = {
      id: `srv-${Date.now()}`,
      code: nextSeriesCode(surveys.map((item) => item.code), `KS-${vietnamYear()}-`, { floor: 101 }),
      title: srvTitle.trim(),
      customerId: cust.id,
      customerName: cust.name,
      siteAddress: srvAddress.trim() || cust.address,
      surveyDate: new Date().toLocaleDateString('vi-VN'),
      surveyTeam: `${currentUser?.fullName || 'KS. Hoàng Văn Tùng'} • Phòng Giải pháp R&D`,
      currentCondition: 'Khảo sát hiện trường trạm/phương tiện và điều kiện nguồn điện, sóng 4G LTE.',
      proposedArchitecture: srvSolution.trim() || 'Giải pháp thiết bị đầu cuối MIG + Nền tảng đám mây MIG Smartcar',
      bomSummary: srvBom.trim(),
      status: 'PROPOSED',
      entity: cust.entity,
      updatedAt: new Date().toISOString()
    };
    await upsertSurvey(newSrv);
    setSrvTitle('');
    setSrvSolution('');
    onShowToast(`Đã lưu Hồ sơ khảo sát kỹ thuật ${newSrv.code}!`, 'success');
  };

  const ROLE_TITLE_LABELS: Record<ERPProjectRoleTitle, string> = {
    PROJECT_DIRECTOR: 'Giám đốc Dự án (Project Director)',
    PROJECT_MANAGER: 'Quản lý Dự án (Project Manager - PM)',
    SALES_OWNER: 'Chủ trì hợp đồng và khách hàng',
    SOLUTION_ARCHITECT: 'Kiến trúc sư Giải pháp (Solution Architect)',
    HARDWARE_ENGINEER: 'Kỹ sư Phần cứng / BOM / Firmware',
    DEPLOYMENT_LEAD: 'Đội trưởng Triển khai Hiện trường',
    QA_ACCEPTANCE: 'Kỹ sư QA/QC & Nghiệm thu Kỹ thuật',
    FINANCE_CONTROLLER: 'Kế toán Dự án & Kiểm soát Công nợ'
  };

  const buildDefaultProjectFromContract = (
    ct: ERPContract,
    customProjectName?: string,
    customTechLead?: string,
    customScopeIn?: string,
    customScopeOut?: string
  ): ERPDeploymentHandover => {
    const cust = customers.find((c) => c.id === ct.customerId) || customers.find((c) => c.name === ct.partnerName);
    const contractVal = Number(ct.value) || 0;
    const paidVal = Number(ct.paidAmount) || 0;
    const pmName = customTechLead || hdTechLead || 'Chưa phân công';
    const salesName = currentUser?.fullName || 'Phòng Kinh doanh';
    const nextIdx = nextSeriesNumber(deploymentHandovers.map((item) => item.code), `DA-${vietnamYear()}-`, { floor: 101 });
    const lineItems = Array.isArray(ct.items) ? ct.items : [];
    const bomLines = bomLinesFromContractItems(lineItems, pricePolicies);
    const bomReady = bomIsComplete(bomLines);
    const scopeFromItems =
      lineItems.map((item) => `${item.quantity} ${item.unit} ${item.description || item.itemCode}`).join('; ') ||
      ct.itemsSummary ||
      ct.description;

    return {
      id: `hd-${Date.now()}`,
      code: `DA-${vietnamYear()}-${nextIdx}`,
      projectCode: `PRJ-${ct.code.replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase()}-${nextIdx}`,
      projectName:
        customProjectName?.trim() ||
        `Dự án Triển khai Hợp đồng ${ct.code} — ${ct.partnerName}`,
      contractId: ct.id,
      contractCode: ct.code,
      customerId: cust?.id || ct.customerId || '',
      customerName: ct.partnerName,
      handoverDate: new Date().toLocaleDateString('vi-VN'),
      deadlineDate: ct.period || endOfYear(),
      salesOwner: salesName,
      techLead: pmName,
      techManager: pmName,
      committedFeatures: scopeFromItems,
      includedScope: customScopeIn?.trim() ? customScopeIn : scopeFromItems,
      excludedScope: customScopeOut || hdScopeOut,
      siteContact: `${ct.partnerRep} (${ct.partnerPhone})`,
      bomLines,
      financials: {
        contractValue: contractVal,
        collectedAmount: paidVal,
        hardwareBomCost: bomReady ? bomTotal(bomLines) : 0,
        softwareCloudCost: 0,
        deploymentLaborCost: 0,
        commissionAndBonusCost: 0,
        warrantyReserveCost: 0
      },
      roleAssignments: [
        {
          id: `role-1-${Date.now()}`,
          personName: pmName,
          department: 'Phòng Quản lý & Triển khai Dự án',
          roleTitle: 'PROJECT_MANAGER',
          roleLabel: ROLE_TITLE_LABELS.PROJECT_MANAGER,
          responsibility: 'Chịu trách nhiệm tổng thể tiến độ, chất lượng lắp đặt và nghiệm thu kỹ thuật dự án.',
          allocationPercent: 100,
          bonusWeightPercent: 35
        },
        {
          id: `role-2-${Date.now() + 1}`,
          personName: salesName,
          department: 'Phòng Kinh doanh B2B',
          roleTitle: 'SALES_OWNER',
          roleLabel: ROLE_TITLE_LABELS.SALES_OWNER,
          responsibility: 'Quản lý hợp đồng, phụ lục phát sinh, chăm sóc chủ đầu tư và đôn đốc thu hồi công nợ.',
          allocationPercent: 50,
          bonusWeightPercent: 25
        },
        {
          id: `role-3-${Date.now() + 2}`,
          personName: 'Chưa phân công',
          department: 'Theo hợp đồng',
          roleTitle: 'SOLUTION_ARCHITECT',
          roleLabel: ROLE_TITLE_LABELS.SOLUTION_ARCHITECT,
          responsibility: 'Cấu hình Firmware, máy chủ MIG Platform và tích hợp API liên thông hệ thống khách hàng.',
          allocationPercent: 60,
          bonusWeightPercent: 20
        },
        {
          id: `role-4-${Date.now() + 3}`,
          personName: 'Chưa phân công',
          department: 'Theo hợp đồng',
          roleTitle: 'QA_ACCEPTANCE',
          roleLabel: ROLE_TITLE_LABELS.QA_ACCEPTANCE,
          responsibility: 'Kiểm định chất lượng FPY thiết bị theo Serial, bàn giao hồ sơ CO/CQ & kích hoạt bảo hành.',
          allocationPercent: 60,
          bonusWeightPercent: 20
        }
      ],
      contractTasks: (lineItems.length > 0 ? lineItems : [{
        id: 'scope',
        itemCode: ct.code,
        description: ct.description,
        unit: 'Gói',
        quantity: 1,
        amount: contractVal
      }]).map((item, index) => ({
        id: `ctask-${ct.id}-${index}`,
        taskCode: `NV-${nextIdx}-${String(index + 1).padStart(2, '0')}`,
        title: `Triển khai ${item.quantity} ${item.unit} ${item.description || item.itemCode} theo ${ct.code}`,
        assigneeName: pmName,
        roleLabel: ROLE_TITLE_LABELS.PROJECT_MANAGER,
        dueDate: ct.period?.split('-').pop()?.trim() || 'Theo hợp đồng',
        status: 'TODO' as const,
        progressPercent: 0,
        kpiMetricName: 'Khối lượng hạng mục hợp đồng hoàn thành',
        kpiTargetValue: `${item.quantity} ${item.unit}`,
        kpiActualValue: 'Chưa ghi nhận',
        kpiWeightPercent: Math.max(1, Math.round(100 / Math.max(lineItems.length, 1))),
        kpiScorePercent: 0,
        deliverableNote: `Giá trị hạng mục ${(item.amount || 0).toLocaleString('vi-VN')} đ`
      })),
      milestones: [
        {
          id: `ms-1-${Date.now()}`,
          name: '1. Xuất kho thiết bị theo Serial & cấu hình OTA',
          dueDate: vietnamDate(7),
          status: 'IN_PROGRESS',
          owner: 'Phòng Kho & Khối Firmware'
        },
        {
          id: `ms-2-${Date.now()}`,
          name: '2. Lắp đặt hiện trường & Tích hợp hệ thống',
          dueDate: vietnamDate(21),
          status: 'PENDING',
          owner: 'Khối Triển khai Dự án (Phân hệ 13)'
        },
        {
          id: `ms-3-${Date.now()}`,
          name: '3. Nghiệm thu tổng thể & Kích hoạt bảo hành',
          dueDate: vietnamDate(30),
          status: 'PENDING',
          owner: 'Kinh doanh + Kỹ thuật + Chủ đầu tư'
        }
      ],
      status: 'IN_DEPLOYMENT',
      warrantyActivated: false,
      entity: ct.entity,
      updatedAt: new Date().toISOString()
    };
  };

  const handleCreateHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    const ct = contracts.find((c) => c.id === hdContractId) || contracts[0];
    if (!ct) {
      onShowToast('Chưa có hợp đồng nào trên hệ thống để khởi tạo dự án bàn giao!', 'error');
      return;
    }
    const newHd = buildDefaultProjectFromContract(ct, hdProjectName, hdTechLead, hdScopeIn, hdScopeOut);
    await upsertDeploymentHandover(newHd);
    setHdProjectName('');
    onShowToast(
      `Đã khởi tạo Dự án ${newHd.code} (${newHd.projectName}) kèm bảng Lợi nhuận, Phân công vai trò & KPI từ Hợp đồng ${ct.code}!`,
      'success'
    );
  };

  const handleEnsureProjectFromContract = async (ct: ERPContract) => {
    const existing = deploymentHandovers.find(
      (h) => h.contractId === ct.id || h.contractCode === ct.code
    );
    if (existing) {
      onSelectModule('KD07');
      onShowToast(`Đã mở Hồ sơ Quản lý Dự án & KPI (${existing.code}) của Hợp đồng ${ct.code}!`, 'info');
      return;
    }
    const created = buildDefaultProjectFromContract(ct);
    await upsertDeploymentHandover(created);
    onSelectModule('KD07');
    onShowToast(
      `Đã khởi tạo Dự án ${created.code} từ Hợp đồng ${ct.code} để quản lý Lợi nhuận, Phân công vai trò & Nhiệm vụ KPI!`,
      'success'
    );
  };

  const handleOpenEditProjectFinance = (hd: ERPDeploymentHandover) => {
    const fin = hd.financials || {
      contractValue: 1850000000,
      collectedAmount: 925000000,
      hardwareBomCost: 1020000000,
      softwareCloudCost: 110000000,
      deploymentLaborCost: 145000000,
      commissionAndBonusCost: 65000000,
      warrantyReserveCost: 35000000
    };
    setEditingFinanceProjectId(hd.id);
    setFinEditDraft({ ...fin });
  };

  const handleSaveProjectFinance = async (hd: ERPDeploymentHandover) => {
    await upsertDeploymentHandover({
      ...hd,
      financials: {
        contractValue: Number(finEditDraft.contractValue) || 0,
        collectedAmount: Number(finEditDraft.collectedAmount) || 0,
        hardwareBomCost: Number(finEditDraft.hardwareBomCost) || 0,
        softwareCloudCost: Number(finEditDraft.softwareCloudCost) || 0,
        deploymentLaborCost: Number(finEditDraft.deploymentLaborCost) || 0,
        commissionAndBonusCost: Number(finEditDraft.commissionAndBonusCost) || 0,
        warrantyReserveCost: Number(finEditDraft.warrantyReserveCost) || 0
      },
      updatedAt: new Date().toISOString()
    });
    setEditingFinanceProjectId(null);
    onShowToast(`Đã cập nhật bảng Doanh thu - Chi phí - Lợi nhuận ròng cho Dự án ${hd.code}!`, 'success');
  };

  const handleAddProjectRole = async (hd: ERPDeploymentHandover) => {
    const draft = roleFormByProject[hd.id] || {
      personName: '',
      department: 'Khối Kỹ thuật & Dự án',
      roleTitle: 'HARDWARE_ENGINEER' as ERPProjectRoleTitle,
      responsibility: '',
      allocationPercent: 80,
      bonusWeightPercent: 15
    };
    if (!draft.personName.trim()) {
      onShowToast('Vui lòng nhập họ tên nhân sự được phân công vai trò!', 'error');
      return;
    }
    const newRole: ERPProjectRoleMember = {
      id: `role-${Date.now()}`,
      personName: draft.personName.trim(),
      department: draft.department.trim() || 'Phòng Triển khai Dự án',
      roleTitle: draft.roleTitle,
      roleLabel: ROLE_TITLE_LABELS[draft.roleTitle],
      responsibility:
        draft.responsibility.trim() ||
        `Thực hiện nhiệm vụ chuyên môn theo vai trò ${ROLE_TITLE_LABELS[draft.roleTitle]}`,
      allocationPercent: Number(draft.allocationPercent) || 80,
      bonusWeightPercent: Number(draft.bonusWeightPercent) || 15
    };
    const nextRoles = [...(hd.roleAssignments || []), newRole];
    await upsertDeploymentHandover({
      ...hd,
      roleAssignments: nextRoles,
      updatedAt: new Date().toISOString()
    });
    setRoleFormByProject((prev) => ({
      ...prev,
      [hd.id]: {
        personName: '',
        department: 'Khối Kỹ thuật & Dự án',
        roleTitle: 'HARDWARE_ENGINEER',
        responsibility: '',
        allocationPercent: 80,
        bonusWeightPercent: 15
      }
    }));
    onShowToast(`Đã phân công ${newRole.personName} giữ vai trò "${newRole.roleLabel}" trong dự án ${hd.code}!`, 'success');
  };

  const handleRemoveProjectRole = async (hd: ERPDeploymentHandover, roleId: string) => {
    const nextRoles = (hd.roleAssignments || []).filter((r) => r.id !== roleId);
    await upsertDeploymentHandover({
      ...hd,
      roleAssignments: nextRoles,
      updatedAt: new Date().toISOString()
    });
    onShowToast(`Đã gỡ phân công vai trò khỏi dự án ${hd.code}!`, 'info');
  };

  const handleAddProjectContractTask = async (hd: ERPDeploymentHandover) => {
    const defaultRole = hd.roleAssignments?.[0];
    const draft = taskFormByProject[hd.id] || {
      title: '',
      assigneeName: defaultRole?.personName || hd.techLead || 'KS. Trần Đức Minh',
      roleLabel: defaultRole?.roleLabel || 'Quản lý Dự án (PM)',
      dueDate: vietnamDate(14),
      kpiMetricName: '',
      kpiTargetValue: 'Đạt 100% khối lượng & đúng hạn',
      kpiActualValue: 'Đang triển khai thực hiện',
      kpiWeightPercent: 25,
      kpiScorePercent: 85
    };
    if (!draft.title.trim()) {
      onShowToast('Vui lòng nhập tên nhiệm vụ cần phân công thực hiện từ hợp đồng!', 'error');
      return;
    }
    const existingTasks = hd.contractTasks || [];
    const newTask: ERPProjectContractTaskKpi = {
      id: `ctask-${Date.now()}`,
      taskCode: nextSeriesCode(existingTasks.map((item) => item.taskCode), 'NV-', { floor: 101 }),
      title: draft.title.trim(),
      assigneeName: draft.assigneeName.trim() || 'KS. Trần Đức Minh',
      roleLabel: draft.roleLabel.trim() || 'Chuyên viên Dự án',
      dueDate: draft.dueDate.trim() || vietnamDate(14),
      status: 'IN_PROGRESS',
      progressPercent: 30,
      kpiMetricName: draft.kpiMetricName.trim() || 'Tỷ lệ hoàn thành nhiệm vụ hợp đồng đúng hạn & đạt chuẩn QC',
      kpiTargetValue: draft.kpiTargetValue.trim() || '100% đúng hạn cam kết',
      kpiActualValue: draft.kpiActualValue.trim() || 'Đang thực hiện theo tiến độ',
      kpiWeightPercent: Number(draft.kpiWeightPercent) || 20,
      kpiScorePercent: Number(draft.kpiScorePercent) || 85,
      deliverableNote: `Giao việc từ Hợp đồng ${hd.contractCode}`
    };
    await upsertDeploymentHandover({
      ...hd,
      contractTasks: [...existingTasks, newTask],
      updatedAt: new Date().toISOString()
    });
    setTaskFormByProject((prev) => ({
      ...prev,
      [hd.id]: {
        title: '',
        assigneeName: defaultRole?.personName || hd.techLead || 'KS. Trần Đức Minh',
        roleLabel: defaultRole?.roleLabel || 'Quản lý Dự án (PM)',
        dueDate: vietnamDate(14),
        kpiMetricName: '',
        kpiTargetValue: 'Đạt 100% khối lượng & đúng hạn',
        kpiActualValue: 'Đang triển khai thực hiện',
        kpiWeightPercent: 25,
        kpiScorePercent: 85
      }
    }));
    onShowToast(
      `Đã giao nhiệm vụ "${newTask.title}" cho ${newTask.assigneeName} (${newTask.roleLabel}) kèm chỉ số KPI!`,
      'success'
    );
  };

  const handleUpdateProjectTaskStatus = async (
    hd: ERPDeploymentHandover,
    taskId: string,
    nextStatus: ERPProjectContractTaskKpi['status'],
    nextProgress: number,
    nextKpiScore: number,
    nextActualText?: string
  ) => {
    const updatedTasks = (hd.contractTasks || []).map((t) => {
      if (t.id !== taskId) return t;
      return {
        ...t,
        status: nextStatus,
        progressPercent: nextProgress,
        kpiScorePercent: nextKpiScore,
        kpiActualValue: nextActualText || t.kpiActualValue
      };
    });
    await upsertDeploymentHandover({
      ...hd,
      contractTasks: updatedTasks,
      updatedAt: new Date().toISOString()
    });
    onShowToast(`Đã cập nhật tiến độ & điểm KPI nhiệm vụ trong dự án ${hd.code}!`, 'success');
  };

  const handleDeleteProjectTask = async (hd: ERPDeploymentHandover, taskId: string) => {
    const updatedTasks = (hd.contractTasks || []).filter((t) => t.id !== taskId);
    await upsertDeploymentHandover({
      ...hd,
      contractTasks: updatedTasks,
      updatedAt: new Date().toISOString()
    });
    onShowToast(`Đã xóa nhiệm vụ khỏi dự án ${hd.code}!`, 'info');
  };

  const whilePaySaving = async (work: () => Promise<void>) => {
    if (paySavingRef.current) return;
    paySavingRef.current = true;
    setPaySaving(true);
    try {
      await work();
    } finally {
      paySavingRef.current = false;
      setPaySaving(false);
    }
  };

  const finishPayForm = (code: string, amount: number, warning?: string) => {
    payAttemptRef.current = null;
    setUnconfirmedPay(null);
    setPayContractId('');
    setPayAmount('');
    setPayMilestone('');
    setPayDueDate('');
    setPayRequestId('');
    paymentDraft.clearSavedDraft();
    onShowToast(
      warning || `Đã tạo Đề nghị thanh toán ${code} (${amount.toLocaleString('vi-VN')} đ). Chờ Kế toán xác nhận tiền về!`,
      'info'
    );
  };

  const savePay = (payment: ERPPayment, retry: boolean) =>
    whilePaySaving(async () => {
      try {
        const saved = await upsertPayment(payment);
        finishPayForm(saved.code, payment.amount, saved.warning);
      } catch (error) {
        const message = receiptErrorMessage(error);
        // Lần thử lại bị từ chối vẫn chưa nói được lần trước đã ghi hay chưa.
        if (!retry && isCertainlyNotSaved(error)) onShowToast(message, 'error');
        else setUnconfirmedPay({ payment, message });
      }
    });

  const checkPay = (payment: ERPPayment) =>
    whilePaySaving(async () => {
      try {
        const code = await findSavedReceipt(payment, payments);
        if (code) return finishPayForm(code, payment.amount);
        setUnconfirmedPay(null);
        onShowToast('Máy chủ chưa lưu phiếu này. Có thể sửa rồi lập lại.', 'info');
      } catch {
        setUnconfirmedPay({ payment, message: 'Chưa đọc được máy chủ để kiểm tra.' });
      }
    });

  const handleCreatePaymentRequestKD08 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paySavingRef.current || unconfirmedPay) return;
    const linkedOwner = payRequestId
      ? contracts.find((c) => (c.paymentRequests || []).some((pr) => pr.id === payRequestId))
      : undefined;
    const ct = contracts.find((c) => c.id === payContractId) || linkedOwner;
    const requestOnSource = (ct?.paymentRequests || []).find((pr) => pr.id === payRequestId);
    const amount = requestOnSource ? requestOnSource.requestedAmount : Number(payAmount);
    const milestone = requestOnSource?.milestoneName || payMilestone;
    const dueDate = normalizeViDueDate(requestOnSource?.dueDate || payDueDate);
    const issue = paymentRequestIssues({
      contractId: ct?.id || '',
      amount,
      milestone,
      dueDate
    });
    if (issue || !ct) {
      onShowToast(issue || 'Chọn hợp đồng trước khi tạo đề nghị thu tiền.', 'error');
      return;
    }
    const cust = customers.find((c) => c.name === ct.partnerName);
    const sourceContract = ct;
    const attempt = (payAttemptRef.current ??= { id: newAttemptId('pay'), code: nextCollectionCode(payments) });
    const newPay: ERPPayment = {
      id: requestOnSource ? `pay-${requestOnSource.id}` : attempt.id,
      code: requestOnSource ? `PT-${requestOnSource.code}`.slice(0, 64) : attempt.code,
      contractId: sourceContract.id,
      contractCode: sourceContract.code,
      customerId: cust?.id || sourceContract.customerId,
      partnerName: sourceContract.partnerName,
      date: new Date().toLocaleDateString('vi-VN'),
      dueDate: requestOnSource?.dueDate || payDueDate,
      amount: requestOnSource ? requestOnSource.requestedAmount : Number(payAmount) || 0,
      method: 'Chuyển khoản Ngân hàng',
      milestone: requestOnSource?.milestoneName || payMilestone,
      paymentRequestId: requestOnSource?.id,
      paymentRequestCode: requestOnSource?.code,
      note: requestOnSource
        ? `Phiếu thu gắn đề nghị ${requestOnSource.code} (Chờ Kế toán xác nhận thực thu)`
        : `Đề nghị thanh toán theo tiến độ Hợp đồng ${ct.code} (Chờ Kế toán xác nhận thực thu)`,
      entity: sourceContract.entity,
      accountingStatus: 'PENDING_ACCOUNTING',
      status: 'REQUESTED',
      updatedAt: new Date().toISOString()
    };
    await savePay(newPay, false);
  };

  const invoiceDraftFor = (payment: ERPPayment) =>
    invoiceDrafts[payment.id] ?? {
      number: payment.invoiceNumber || '',
      date: payment.invoiceDate || ''
    };

  const patchInvoiceDraft = (
    payment: ERPPayment,
    patch: Partial<{ number: string; date: string }>
  ) => {
    setInvoiceDrafts((prev) => {
      const current = prev[payment.id] ?? {
        number: payment.invoiceNumber || '',
        date: payment.invoiceDate || ''
      };
      return { ...prev, [payment.id]: { ...current, ...patch } };
    });
  };

  const handleAccountingConfirmPayment = async (payment: ERPPayment) => {
    const draft = invoiceDraftFor(payment);
    try {
      const confirmed = await confirmPaymentByAccounting(payment, {
        invoiceNumber: draft.number.trim(),
        invoiceDate: draft.date.trim()
      });
      if (!confirmed) {
        onShowToast(`Phiếu ${payment.code} đã được xác nhận thực thu trước đó (chống cộng trùng)!`, 'info');
        return;
      }
      onShowToast(
        `Kế toán đã xác nhận tiền về cho phiếu ${payment.code} (${payment.amount.toLocaleString('vi-VN')} đ) và cập nhật công nợ Hợp đồng!`,
        'success'
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không đủ quyền xác nhận thực thu kế toán', 'error');
    }
  };

  const handleRejectPayment = async (reason: string) => {
    if (!rejectPaymentId) return;
    try {
      await rejectPaymentByAccounting(rejectPaymentId, reason);
      onShowToast('Đã từ chối phiếu thu. Tiền chưa ghi vào công nợ đã thu.', 'info');
      setRejectPaymentId(null);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không từ chối được phiếu thu.', 'error');
    }
  };

  const handleSavePaymentInvoice = async (payment: ERPPayment) => {
    const draft = invoiceDraftFor(payment);
    try {
      await savePaymentInvoice(payment, {
        invoiceNumber: draft.number.trim(),
        invoiceDate: draft.date.trim()
      });
      onShowToast(`Đã lưu số hóa đơn điện tử cho phiếu ${payment.code}.`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không lưu được số hóa đơn điện tử', 'error');
    }
  };

  const handleCreateCareRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = pickActivityCustomer(entCustomers, careCustId);
    if (!cust) {
      onShowToast(ACTIVITY_CUSTOMER_REQUIRED_TOAST, 'error');
      return;
    }
    if (!careTitle.trim()) return;
    const newCare: ERPCustomerCareRecord = {
      id: `care-${Date.now()}`,
      code: nextSeriesCode(customerCareRecords.map((item) => item.code), `CSKH-${vietnamYear()}-`, { floor: 101 }),
      customerId: cust.id,
      customerName: cust.name,
      type: careType || 'PERIODIC_CARE',
      title: careTitle.trim(),
      careDate: new Date().toLocaleDateString('vi-VN'),
      csatScore: Number.isFinite(careCsat) ? careCsat : undefined,
      feedback: careActionPlan.trim() || 'Khách hàng hài lòng với độ ổn định của thiết bị và nền tảng MIG.',
      actionPlan: `Theo dõi định kỳ và đề xuất gói mở rộng dịch vụ năm ${vietnamYear() + 1}`,
      renewalDate: endOfYear(),
      status: 'IN_PROGRESS',
      assignedTo: currentUser?.fullName || 'Nguyễn Văn Hải (TP Kinh doanh)',
      entity: cust.entity === 'MVN' || cust.entity === 'MSG' || cust.entity === 'MIG' ? cust.entity : 'MIG',
      updatedAt: new Date().toISOString()
    };
    try {
      await upsertCustomerCare(newCare);
      setCareTitle('');
      setCareActionPlan('');
      careDraft.clearSavedDraft();
      onShowToast(`Đã ghi nhận phiếu Chăm sóc / Tái ký ${newCare.code}!`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không tạo được phiếu chăm sóc khách hàng.', 'error');
    }
  };

  const handleSpawnRenewalOpportunity = async (care: ERPCustomerCareRecord) => {
    const renewalNote = `Khởi tạo tự động từ hồ sơ CSKH/Tái ký ${care.code}`;
    const existingRenewal =
      leads.find((lead) => lead.id === care.upsellOpportunityId) ||
      leads.find((lead) => lead.notes === renewalNote);
    if (existingRenewal && care.upsellOpportunityId !== existingRenewal.id) {
      try {
        await upsertCustomerCare({
          ...care,
          upsellOpportunityId: existingRenewal.id,
          status: 'RESOLVED'
        });
        onShowToast(`Đã gắn cơ hội ${existingRenewal.code} vào phiếu ${care.code}.`, 'success');
      } catch (error) {
        console.error('Link renewal lead error:', error);
        onShowToast(
          `Cơ hội ${existingRenewal.code} đã có. Chưa gắn được vào phiếu chăm sóc — không tạo thêm.`,
          'error'
        );
      }
      onSelectModule('KD03');
      return;
    }
    if (care.upsellOpportunityId || existingRenewal) {
      onShowToast(
        `Phiếu ${care.code} đã có cơ hội tái ký${existingRenewal ? ` ${existingRenewal.code}` : ''}.`,
        'info'
      );
      onSelectModule('KD03');
      return;
    }
    const cust = customers.find((c) => c.id === care.customerId);
    if (!cust) {
      onShowToast('Không tìm thấy khách hàng của phiếu chăm sóc này. Không tạo được cơ hội.', 'error');
      return;
    }
    const newLead: ERPLead = {
      id: `lead-renew-${Date.now()}`,
      code: nextSeriesCode(leads.map((item) => item.code), 'OPP-RENEW-', { floor: 101 }),
      title: `[Tái ký / Mở rộng] ${care.title}`,
      customerId: care.customerId,
      customerName: care.customerName,
      contactPerson: cust?.representative || 'Ban Giám đốc',
      phone: cust?.phone || '',
      productInterest: 'Gia hạn Thuê bao MIG Platform & Mở rộng thiết bị IoT Giai đoạn 2',
      estimatedValue: 0,
      probability: 60,
      expectedCloseDate: care.renewalDate || endOfYear(),
      stage: 'SOLUTION',
      assignedTo: care.assignedTo,
      notes: renewalNote,
      entity: recordEntityFor(currentUser, care.entity),
      updatedAt: new Date().toISOString()
    };
    let leadSaved = false;
    try {
      await upsertLead(newLead);
      leadSaved = true;
      await upsertCustomerCare({ ...care, upsellOpportunityId: newLead.id, status: 'RESOLVED' });
    } catch (error) {
      console.error('Create renewal lead error:', error);
      if (leadSaved) {
        onShowToast(
          `Đã tạo cơ hội ${newLead.code}. Chưa gắn được vào phiếu chăm sóc — không bấm tạo lại kẻo trùng cơ hội.`,
          'error'
        );
        onSelectModule('KD03');
      } else {
        onShowToast('Không lưu được cơ hội bán hàng, xin thử lại.', 'error');
      }
      return;
    }
    onShowToast(`Đã khởi tạo cơ hội tái ký/mở rộng ${newLead.code} vào phễu KD03!`, 'success');
    onSelectModule('KD03');
  };

  const deliveredSerialOptions = contracts.flatMap((ct) =>
    (ct.acceptances || []).flatMap((acc) =>
      (acc.items || []).flatMap((it) =>
        expandSerialRange(it.serialRange || '').map((serialNumber) => ({
          serialNumber,
          productCode: String(it.name || '').slice(0, 40),
          productName: it.name || 'Thiết bị theo hợp đồng',
          customerName: ct.partnerName,
          contractCode: ct.code
        }))
      )
    )
  );

  const handleCreateWarrantyTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const serial = wtSerial.trim();
    if (!wtIssue.trim() || !serial) return;
    const owner = findSerialOwner(serial, { contracts, assets, customers });
    const listed = deliveredSerialOptions.find((item) => item.serialNumber === serial);
    const isUnderWarranty = owner ? owner.warrantyActive : false;
    const solution = wtSolution.trim();

    const newTicket: ERPWarrantyTicket = {
      id: `wt-${Date.now()}`,
      code: nextSeriesCode(warrantyTickets.map((item) => item.code), `BH-${vietnamYear()}-`, { floor: 301 }),
      serialNumber: serial,
      productCode: listed?.productCode || 'THEO-HOP-DONG',
      productName: owner?.productName || listed?.productName || 'Thiết bị theo hợp đồng / dải serial đã bàn giao',
      customerId: owner?.customerId || '',
      customerName: owner?.customerName || 'Chưa gắn khách hàng',
      customerEmail: owner?.customerEmail,
      contractCode: owner?.contractCode || '',
      installationSite: owner?.installationSite,
      handoverDate: owner?.handoverDate || undefined,
      warrantyStatus: owner ? (isUnderWarranty ? 'IN_WARRANTY' : 'OUT_OF_WARRANTY') : undefined,
      warrantyCoverage: owner ? (isUnderWarranty ? 'FREE_WARRANTY' : 'PAID_SERVICE') : 'PENDING_VERIFICATION',
      warrantyExpireDate: owner?.warrantyExpireDate || 'Chưa cập nhật',
      issueDescription: wtIssue.trim(),
      technicalDiagnosis: 'Đang kiểm tra log thiết bị và đo kiểm bo mạch tại Trung tâm Bảo hành MIG.',
      solution: solution || undefined,
      step: 'RECEIVED',
      priority: wtPriority,
      slaTargetHours: 2,
      slaActualHours: 0.5,
      repairFee: owner && !isUnderWarranty ? 450000 : 0,
      assignedEngineer: 'KS. Trần Quốc Bảo (TT Bảo hành & Dịch vụ KT)',
      receivedDate: new Date().toLocaleDateString('vi-VN'),
      entity: owner?.entity || 'MIG',
      ownerUnitId: defaultWarrantyOwner(owner?.entity || 'MIG', currentUser)?.id,
      updatedAt: new Date().toISOString()
    };
    try {
      await upsertWarrantyTicket(newTicket);
      setWtIssue('');
      setWtSolution('');
      setWtSerial('');
      warrantyDraft.clearSavedDraft();
      onShowToast(
        owner
          ? `Đã lập phiếu ${newTicket.code} cho serial ${newTicket.serialNumber}, khách hàng ${newTicket.customerName} (${
              isUnderWarranty ? 'còn hạn bảo hành' : 'hết hạn bảo hành'
            })${owner.warrantyMonthsAssumed ? '. Hợp đồng chưa ghi số tháng bảo hành, tạm tính 12 tháng.' : '.'}`
          : `Đã lập phiếu ${newTicket.code} cho serial ${newTicket.serialNumber}. Chưa gắn được khách hàng vì serial không có trên hợp đồng hoặc tài sản.`,
        owner ? 'success' : 'info'
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không tạo được phiếu bảo hành.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* TOP COMPACT SALES LIFECYCLE DROPDOWN SWITCHER BAR */}
      <div className="bg-slate-900 text-white px-4 py-3 rounded-2xl border border-slate-800 shadow-md space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Compact Dropdown Selector for KD Modules + Prev/Next */}
          <div className="flex flex-wrap items-center gap-2 relative">
            <span className="px-2 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 font-mono text-[11px] font-bold whitespace-nowrap">
              NHÓM KINH DOANH ({activeTabIndex + 1}/{KD_TABS.length})
            </span>

            {/* Dropdown Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsKdDropdownOpen((prev) => !prev)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/60 font-bold text-xs flex items-center gap-2.5 shadow-sm transition-colors min-w-[270px] justify-between"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="p-1 rounded-md bg-white/15 shrink-0">{activeTabObj.icon}</span>
                  <span className="truncate">
                    {activeTabObj.code} — {activeTabObj.fullTitle}
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 ${
                    isKdDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isKdDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setIsKdDropdownOpen(false)}
                  />
                  <div className="absolute left-0 mt-2 w-80 sm:w-96 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-2 z-40 space-y-1 max-h-[420px] overflow-y-auto">
                    <div className="px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
                      <span>Chọn mục Kinh doanh &amp; Quản lý Dự án</span>
                      <span className="font-mono text-indigo-400">{KD_TABS.length} Mục</span>
                    </div>
                    {KD_TABS.map((tab, idx) => {
                      const isActive = effectiveActiveModule === tab.code;
                      return (
                        <button
                          key={tab.code}
                          type="button"
                          onClick={() => {
                            onSelectModule(tab.code);
                            setIsKdDropdownOpen(false);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-colors flex items-center justify-between gap-2 ${
                            isActive
                              ? 'bg-indigo-600 text-white font-bold shadow-xs'
                              : 'text-slate-200 hover:bg-slate-800 font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 truncate">
                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                isActive ? 'bg-white/20 text-white' : 'bg-slate-800 text-indigo-400'
                              }`}
                            >
                              {tab.icon}
                            </span>
                            <div className="truncate">
                              <div className="truncate">
                                <span className="font-mono font-bold mr-1.5">{tab.code}</span>
                                {tab.fullTitle}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 tabular-nums ${
                              isActive ? 'bg-white/20 text-white' : 'text-slate-500'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Quick Prev / Next Stepper */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={activeTabIndex <= 0}
                onClick={() => {
                  if (activeTabIndex > 0) onSelectModule(KD_TABS[activeTabIndex - 1].code);
                }}
                title="Phân hệ trước"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activeTabIndex >= KD_TABS.length - 1}
                onClick={() => {
                  if (activeTabIndex < KD_TABS.length - 1) onSelectModule(KD_TABS[activeTabIndex + 1].code);
                }}
                title="Phân hệ tiếp theo"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right: Customer 360 & Audit Log Buttons */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={() => setCustomer360Id(entCustomers[0]?.id || customers[0]?.id || null)}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" /> Hồ Sơ Khách Hàng 360°
            </button>
            <button
              onClick={() => setIsAuditModalOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5 text-amber-400" /> Nhật Ký Kiểm Toán ({auditLogs.length})
            </button>
          </div>
        </div>

        {/* Granular RBAC Guardrails Status Bar */}
        <div className="pt-2 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Người dùng: <strong className="text-white">{currentUser?.fullName}</strong> ({currentUser?.departmentName})
            </span>
            <span className={canViewCostAndProfit ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
              • Xem Giá vốn & Biên LN: {canViewCostAndProfit ? 'Được phép' : 'Ẩn theo quyền'}
            </span>
            <span className={canApproveDiscountOrContract ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
              • Duyệt Chiết khấu vượt trần & HĐ: {canApproveDiscountOrContract ? 'Có quyền duyệt' : 'Cần trình cấp trên'}
            </span>
            <span className={canConfirmAccountingCash ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
              • Xác nhận Thực thu Kế toán (KD08): {canConfirmAccountingCash ? 'Kế toán / Admin' : 'Chỉ tạo Đề nghị TT'}
            </span>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* KD01 (GỘP CHUNG): KHÁCH HÀNG, TIỀM NĂNG, HOẠT ĐỘNG & CƠ HỘI KD      */}
      {/* =================================================================== */}
      {effectiveActiveModule === 'KD01' && (
        <div className="bg-white p-5 rounded-2xl border border-indigo-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white font-mono text-[11px] font-bold">
                  KD01 HỢP NHẤT 4 TRONG 1
                </span>
                <h3 className="text-base font-extrabold text-slate-900">
                  Khách Hàng • Khách Hàng Tiềm Năng • Hoạt Động Bán Hàng • Cơ Hội Kinh Doanh
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Toàn bộ dữ liệu khách hàng, khách tiềm năng, lịch và báo cáo kết quả hoạt động bán hàng, cùng phễu cơ hội kinh doanh 6 bước được gộp chung vào một không gian điều hành duy nhất.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200">
                <span className="text-[10px] text-slate-500 block">Khách hàng B2B/B2G</span>
                <strong className="font-mono text-slate-900">{entCustomers.length} hồ sơ</strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200">
                <span className="text-[10px] text-sky-700 block">Hoạt động bán hàng</span>
                <strong className="font-mono text-sky-900">{entActivities.length} hoạt động</strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200">
                <span className="text-[10px] text-indigo-700 block">Cơ hội &amp; Tiềm năng</span>
                <strong className="font-mono text-indigo-900">{entLeads.length} cơ hội</strong>
              </div>
            </div>
          </div>

          {/* Sub-View Switcher inside Unified KD01 */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setKd01SubView('ALL')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                kd01SubView === 'ALL'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Xem Tất Cả Trong 1 Mục (Tổng Hợp)
            </button>
            <button
              type="button"
              onClick={() => setKd01SubView('CUSTOMERS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                kd01SubView === 'CUSTOMERS'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              1. Khách Hàng &amp; Khách Tiềm Năng ({entCustomers.length})
            </button>
            <button
              type="button"
              onClick={() => setKd01SubView('ACTIVITIES')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                kd01SubView === 'ACTIVITIES'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              2. Hoạt Động Bán Hàng &amp; Báo Cáo KQ ({entActivities.length})
            </button>
            <button
              type="button"
              onClick={() => setKd01SubView('OPPORTUNITIES')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                kd01SubView === 'OPPORTUNITIES'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              3. Cơ hội kinh doanh và phễu 6 bước ({entLeads.length})
            </button>
          </div>
        </div>
      )}

      {/* PHẦN 1 TRONG MỤC KD01: KHÁCH HÀNG & KHÁCH TIỀM NĂNG */}
      {effectiveActiveModule === 'KD01' && (kd01SubView === 'ALL' || kd01SubView === 'CUSTOMERS') && (
        <div className="space-y-6">
          {/* Top KD01 Extended Governance Cards: Duplicate Check & Assignment Transfer */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Card 1: Real-time Duplicate Check by Normalized TaxID / Phone / Email */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  Kiểm Tra Trùng Khách Hàng (Theo MST / SĐT Chuẩn Hóa Trong Pháp Nhân)
                </h4>
                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                  Chống trùng dữ liệu B2B
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={dupTaxCheck}
                  onChange={(e) => setDupTaxCheck(e.target.value)}
                  placeholder="Nhập Mã số thuế cần kiểm tra (VD: 0107918231)..."
                  className="p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
                <input
                  type="text"
                  value={dupPhoneCheck}
                  onChange={(e) => setDupPhoneCheck(e.target.value)}
                  placeholder="Nhập Số điện thoại (VD: 0912482119)..."
                  className="p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
              {(normalizedTax || normalizedPhone) && (
                <div className="p-3 rounded-xl border bg-slate-50 space-y-1.5">
                  {duplicateMatches.length > 0 ? (
                    <>
                      <div className="font-bold text-amber-700 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" /> Phát hiện {duplicateMatches.length} hồ sơ khách hàng đã tồn tại:
                      </div>
                      {duplicateMatches.map((m) => (
                        <div key={m.id} className="flex items-center justify-between bg-white p-2 rounded-lg border border-amber-200">
                          <div>
                            <strong className="text-slate-900">{m.name}</strong> • MST:{' '}
                            <span className="font-mono">{m.taxId}</span> • Phụ trách:{' '}
                            <strong>{customerAssigneeLabel(m.assignedTo)}</strong>
                          </div>
                          <button
                            onClick={() => setCustomer360Id(m.id)}
                            className="px-2.5 py-1 bg-indigo-600 text-white rounded-lg font-bold text-[11px]"
                          >
                            Mở Hồ Sơ 360°
                          </button>
                        </div>
                      ))}
                    </>
                  ) : (
                    <div className="text-emerald-700 font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> Không trùng lặp! Có thể tạo mới hồ sơ khách hàng này.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Card 2: Customer Assignment & Transfer Log */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-blue-600" />
                  Phân Công & Chuyển Giao Người Phụ Trách Khách Hàng
                </h4>
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold text-[10px]">
                  Lưu vết chuyển giao
                </span>
              </div>
              <form onSubmit={handleTransferCustomer} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={transferCustId}
                  onChange={(e) => setTransferCustId(e.target.value)}
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="">-- Chọn khách hàng / đơn vị --</option>
                  {entCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={transferToAssignee}
                  onChange={(e) => setTransferToAssignee(e.target.value)}
                  placeholder="Người nhận bàn giao..."
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
                <button
                  type="submit"
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold"
                >
                  Chuyển Giao & Ghi Nhận
                </button>
              </form>
              <div className="text-[11px] text-slate-500">
                Bấm vào nút <strong>"Hồ Sơ 360°"</strong> trên bất kỳ thẻ khách hàng nào bên dưới để quản lý danh sách nhiều người liên hệ theo vai trò quyết định mua (Người quyết định, Phê duyệt, Kỹ thuật, Mua hàng, Kế toán).
              </div>
            </div>
          </div>

          {/* Existing Full-Featured CRMManager with Excel Bulk Import/Export & Customer 360° button */}
          <CRMManager
            selectedEntity={selectedEntity}
            initialTab="customers"
            onNavigateToQuotes={() => onSelectModule('KD05')}
            onShowToast={onShowToast}
            onOpenCustomer360={(id) => setCustomer360Id(id)}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* PHẦN 2 TRONG MỤC KD01: HOẠT ĐỘNG BÁN HÀNG & BÁO CÁO KẾT QUẢ         */}
      {/* =================================================================== */}
      {effectiveActiveModule === 'KD01' && (kd01SubView === 'ALL' || kd01SubView === 'ACTIVITIES') && (() => {
        const activityTypeLabel: Record<SalesActivityType, { label: string; color: string }> = {
          MEETING: { label: 'Gặp mặt trực tiếp', color: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
          CALL: { label: 'Gọi điện thoại', color: 'bg-sky-100 text-sky-800 border-sky-200' },
          DEMO: { label: 'Demo thiết bị / Nền tảng', color: 'bg-purple-100 text-purple-800 border-purple-200' },
          SURVEY: { label: 'Khảo sát kỹ thuật', color: 'bg-amber-100 text-amber-800 border-amber-200' },
          SITE_SURVEY: { label: 'Khảo sát hiện trường', color: 'bg-amber-100 text-amber-800 border-amber-200' },
          CONSULTATION: { label: 'Tư vấn giải pháp', color: 'bg-teal-100 text-teal-800 border-teal-200' },
          FOLLOW_UP: { label: 'Bám sát sau báo giá', color: 'bg-rose-100 text-rose-800 border-rose-200' }
        };

        const reactionBadgeMap: Record<
          NonNullable<ERPSalesActivity['customerReaction']>,
          { label: string; badge: string }
        > = {
          POSITIVE: {
            label: 'Phản hồi tích cực • Sẵn sàng chuyển bước',
            badge: 'bg-emerald-50 text-emerald-800 border-emerald-200'
          },
          NEEDS_INFO: {
            label: 'Cần bổ sung giải pháp / khảo sát / báo giá',
            badge: 'bg-indigo-50 text-indigo-800 border-indigo-200'
          },
          NEUTRAL: {
            label: 'Đang cân nhắc ngân sách / phương án',
            badge: 'bg-amber-50 text-amber-800 border-amber-200'
          },
          DELAYED: {
            label: 'Tạm hoãn tiến độ dự án',
            badge: 'bg-slate-100 text-slate-700 border-slate-300'
          }
        };

        const nextStepModuleLabel: Record<string, { name: string; color: string }> = {
          KD02: { name: 'KD02 • Lịch bám sát tiếp theo', color: 'bg-sky-100 text-sky-800 border-sky-300' },
          KD03: { name: 'KD03 • Phễu cơ hội kinh doanh', color: 'bg-indigo-100 text-indigo-800 border-indigo-300' },
          KD05: { name: 'KD05 • Khảo sát & Báo giá', color: 'bg-purple-100 text-purple-800 border-purple-300' },
          KD06: { name: 'KD06 • Đàm phán & Hợp đồng', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
          KD07: { name: 'KD07 • Bàn giao triển khai', color: 'bg-amber-100 text-amber-800 border-amber-300' },
          KD09: { name: 'KD09 • CSKH & Tái ký', color: 'bg-teal-100 text-teal-800 border-teal-300' }
        };

        const filteredActivities = entActivities.filter((a) => {
          if (actStatusFilter === 'ALL') return true;
          return a.status === actStatusFilter;
        });

        const reportingAct = entActivities.find((a) => a.id === reportingActId) || null;

        return (
          <div className="space-y-6 text-xs">
            {/* Header & Filter / Chaining Summary Bar */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold text-[11px]">
                      KD02
                    </span>
                    <h3 className="text-base font-bold text-slate-900">
                      Quản Lý Hoạt Động Bán Hàng, Báo Cáo Kết Quả & Liên Kết Bước Tiếp Theo
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Ghi nhận chi tiết kết quả từng buổi làm việc (Gọi điện, Gặp mặt, Demo EVT/DVT, Tư vấn) và tự động khởi tạo bước kế tiếp trong chu trình kinh doanh (KD03 Cơ hội → KD05 Khảo sát & Báo giá → KD06 Hợp đồng).
                  </p>
                </div>

                {/* Chu trình liên kết nhanh */}
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-500 mr-1">Chu trình gắn kết:</span>
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold text-[11px]">
                    1. Hoạt động (KD02)
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => onSelectModule('KD03')}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-slate-700 border border-slate-200 font-semibold text-[11px] transition"
                  >
                    2. Cơ hội KD (KD03)
                  </button>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => onSelectModule('KD05')}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-slate-700 border border-slate-200 font-semibold text-[11px] transition"
                  >
                    3. Khảo sát & Báo giá (KD05)
                  </button>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => onSelectModule('KD06')}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-slate-700 border border-slate-200 font-semibold text-[11px] transition"
                  >
                    4. Hợp đồng (KD06)
                  </button>
                </div>
              </div>

              {/* 4 Status Filter Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => setActStatusFilter('ALL')}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    actStatusFilter === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  <div className="text-[11px] opacity-80 font-semibold">Tổng số hoạt động bán hàng</div>
                  <div className="text-xl font-black mt-1">{entActivities.length} hoạt động</div>
                  <div className="text-[10px] opacity-75 mt-0.5">Toàn bộ lịch hẹn, demo, tư vấn & khảo sát</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActStatusFilter('OVERDUE')}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    actStatusFilter === 'OVERDUE'
                      ? 'bg-red-600 text-white border-red-600 shadow-xs'
                      : 'bg-red-50/70 hover:bg-red-100/80 text-red-900 border-red-200'
                  }`}
                >
                  <div className="text-[11px] font-semibold flex items-center justify-between">
                    <span>Quá hạn cần báo cáo ngay</span>
                    <AlertTriangle className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xl font-black mt-1">
                    {entActivities.filter((a) => a.status === 'OVERDUE').length} hoạt động
                  </div>
                  <div className="text-[10px] opacity-80 mt-0.5">Cần cập nhật kết quả & bước tiếp theo</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActStatusFilter('PLANNED')}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    actStatusFilter === 'PLANNED'
                      ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                      : 'bg-amber-50/70 hover:bg-amber-100/80 text-amber-900 border-amber-200'
                  }`}
                >
                  <div className="text-[11px] font-semibold flex items-center justify-between">
                    <span>Sắp tới / Theo kế hoạch</span>
                    <Clock className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xl font-black mt-1">
                    {entActivities.filter((a) => a.status === 'PLANNED').length} hoạt động
                  </div>
                  <div className="text-[10px] opacity-80 mt-0.5">Đã lên lịch & gắn mục tiêu làm việc</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActStatusFilter('DONE')}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    actStatusFilter === 'DONE'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-900 border-emerald-200'
                  }`}
                >
                  <div className="text-[11px] font-semibold flex items-center justify-between">
                    <span>Đã báo cáo KQ & Chuyển bước</span>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xl font-black mt-1">
                    {entActivities.filter((a) => a.status === 'DONE').length} hoạt động
                  </div>
                  <div className="text-[10px] opacity-80 mt-0.5">Đã lưu kết quả & liên kết phân hệ kế tiếp</div>
                </button>
              </div>

              {/* Structured 2-Row Activity Planning & Outcome Form */}
              <form
                onSubmit={handleCreateActivity}
                className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-900 flex items-center gap-2 text-xs">
                    <Plus className="w-4 h-4 text-indigo-600" />
                    Lập Kế Hoạch Hoạt Động Mới Hoặc Ghi Nhận Nhanh Kết Quả Làm Việc
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Nếu điền ngay ô "Kết quả đạt được", hệ thống sẽ tự động đánh dấu Hoàn thành và gắn kết bước tiếp theo.
                  </span>
                </div>

                {/* Row 1: Loại hoạt động, Khách hàng, Cơ hội KD liên kết, Thời gian & Người liên hệ */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3">
                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      1. Loại hoạt động bán hàng
                    </label>
                    <select
                      value={actType}
                      onChange={(e) => setActType(e.target.value as SalesActivityType)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                    >
                      <option value="MEETING">Gặp mặt trực tiếp</option>
                      <option value="CALL">Gọi điện thoại</option>
                      <option value="DEMO">Demo thiết bị / Nền tảng</option>
                      <option value="SURVEY">Khảo sát kỹ thuật</option>
                      <option value="CONSULTATION">Tư vấn giải pháp</option>
                      <option value="FOLLOW_UP">Bám sát sau báo giá</option>
                    </select>
                  </div>

                  <div className="lg:col-span-4">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      2. Khách hàng / Đơn vị làm việc
                    </label>
                    <select
                      value={actCustId}
                      onChange={(e) => {
                        const newCustId = e.target.value;
                        setActCustId(newCustId);
                        const matchingLead = entLeads.find((l) => l.customerId === newCustId);
                        setActOpportunityId(matchingLead ? matchingLead.id : '');
                      }}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                    >
                      <option value="">-- Chọn khách hàng / đơn vị --</option>
                      {entCustomers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                    {entCustomers.length === 0 && (
                      <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-900">
                        <p>{emptyEntityCustomerNote(selectedEntity)}</p>
                        <button
                          type="button"
                          onClick={() => setKd01SubView('CUSTOMERS')}
                          className="mt-1 font-bold text-amber-950 underline underline-offset-2"
                        >
                          Thêm khách hàng
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      3. Gắn với Cơ hội KD (KD03)
                    </label>
                    <select
                      value={actOpportunityId}
                      onChange={(e) => setActOpportunityId(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-800"
                    >
                      <option value="">-- Chưa gắn / Tạo cơ hội sau --</option>
                      {entLeads.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.code} • {l.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      4. Thời gian thực hiện
                    </label>
                    <input
                      type="text"
                      value={actDate}
                      onChange={(e) => setActDate(e.target.value)}
                      placeholder="DD/MM/YYYY HH:mm"
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono text-slate-800"
                    />
                  </div>
                </div>

                {/* Row 2: Nội dung hoạt động, Kết quả đạt được, Bước tiếp theo & Phân hệ đích */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      5. Nội dung & Mục tiêu buổi làm việc *
                    </label>
                    <input
                      type="text"
                      value={actTitle}
                      onChange={(e) => setActTitle(e.target.value)}
                      placeholder="VD: Demo thiết bị MIG-4G-C8i & Camera AI..."
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                      required
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      6. Báo cáo kết quả (nếu đã thực hiện xong)
                    </label>
                    <input
                      type="text"
                      value={actInitialOutcome}
                      onChange={(e) => setActInitialOutcome(e.target.value)}
                      placeholder="VD: Đạt 100% tiêu chí, KH yêu cầu khảo sát & báo giá..."
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      7. Bước tiếp theo cần làm
                    </label>
                    <input
                      type="text"
                      value={actNextAction}
                      onChange={(e) => setActNextAction(e.target.value)}
                      placeholder="VD: Lập phiếu khảo sát & báo giá..."
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      8. Phân hệ bước tiếp theo
                    </label>
                    <select
                      value={actNextStepModule}
                      onChange={(e) =>
                        setActNextStepModule(e.target.value as 'KD02' | 'KD03' | 'KD05' | 'KD06')
                      }
                      className="w-full p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl font-bold text-indigo-900"
                    >
                      <option value="KD02">KD02 • Hẹn làm việc tiếp</option>
                      <option value="KD03">KD03 • Cơ hội kinh doanh</option>
                      <option value="KD05">KD05 • Khảo sát & Báo giá</option>
                      <option value="KD06">KD06 • Đàm phán Hợp đồng</option>
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <button
                      type="submit"
                      className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-xs transition"
                    >
                      <Plus className="w-4 h-4" /> Lưu Hoạt Động
                    </button>
                  </div>
                </div>
              </form>
            </div>

            {/* ================================================================= */}
            {/* PANEL BÁO CÁO KẾT QUẢ & KHỞI TẠO BƯỚC TIẾP THEO TRONG CHU TRÌNH KD */}
            {/* ================================================================= */}
            {reportingAct && (
              <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-900 text-white p-6 rounded-2xl border-2 border-indigo-500 shadow-xl space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-700">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-emerald-500 text-slate-950 font-black text-[11px]">
                        BÁO CÁO KẾT QUẢ & CHUYỂN BƯỚC TIẾP THEO
                      </span>
                      <span className="font-mono font-bold text-indigo-300 text-sm">
                        {reportingAct.code}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[11px] font-semibold">
                        {activityTypeLabel[reportingAct.type]?.label || reportingAct.type}
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-white mt-1.5">
                      {reportingAct.title} — <span className="text-indigo-300">{reportingAct.customerName}</span>
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReportingActId(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold flex items-center gap-1"
                  >
                    <X className="w-4 h-4" /> Đóng bảng báo cáo
                  </button>
                </div>

                <form onSubmit={handleSaveActivityReportAndNextStep} className="space-y-5">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* Cột trái: Nội dung Báo cáo Kết quả & Phản hồi của Khách hàng */}
                    <div className="lg:col-span-6 space-y-4 bg-slate-900/90 p-4 rounded-xl border border-slate-700">
                      <div className="font-bold text-indigo-300 uppercase tracking-wider text-[11px]">
                        Phần 1 — Báo Cáo Kết Quả Thực Hiện Hoạt Động
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                          Mẫu kết quả nhanh (Bấm để điền nhanh):
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            'Demo thiết bị MIG-4G-C8i & Camera AI đạt 100% tiêu chí kỹ thuật, độ trễ < 350ms, khách hàng đánh giá cao.',
                            'Khách hàng đồng ý chủ trương đầu tư, đề nghị khảo sát kỹ thuật hiện trường và gửi báo giá chính thức.',
                            'Đã tư vấn kiến trúc giải pháp & chính sách giá, khách hàng cần trình Ban Giám đốc phê duyệt ngân sách.',
                            'Đã thống nhất cấu hình, số lượng và điều khoản thương mại, sẵn sàng chuyển bước dự thảo Hợp đồng.'
                          ].map((sample, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setReportOutcome(sample)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-900/80 text-slate-200 border border-slate-700 text-[11px] text-left transition"
                            >
                              + Mẫu {idx + 1}: {sample.slice(0, 48)}...
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-white mb-1">
                          Chi tiết kết quả đạt được sau buổi làm việc *
                        </label>
                        <textarea
                          rows={3}
                          value={reportOutcome}
                          onChange={(e) => setReportOutcome(e.target.value)}
                          placeholder="Nhập chi tiết kết quả buổi làm việc, các thống nhất về kỹ thuật, số lượng dự kiến, yêu cầu đặc thù của khách hàng..."
                          className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:border-indigo-400 focus:outline-none"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-white mb-1.5">
                          Đánh giá mức độ phản hồi & Tín hiệu mua hàng của Khách hàng
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              {
                                id: 'POSITIVE',
                                title: 'Tích cực • Sẵn sàng tiến tới',
                                desc: 'Đạt mục tiêu, chuyển bước tiếp ngay'
                              },
                              {
                                id: 'NEEDS_INFO',
                                title: 'Quan tâm • Cần khảo sát/báo giá',
                                desc: 'Cần bổ sung hồ sơ kỹ thuật & giá'
                              },
                              {
                                id: 'NEUTRAL',
                                title: 'Đang cân nhắc ngân sách',
                                desc: 'Cần lịch bám sát tiếp theo'
                              },
                              {
                                id: 'DELAYED',
                                title: 'Tạm hoãn / Chờ phê duyệt',
                                desc: 'Giữ liên lạc chăm sóc định kỳ'
                              }
                            ] as const
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setReportReaction(item.id)}
                              className={`p-2.5 rounded-xl border text-left transition ${
                                reportReaction === item.id
                                  ? 'bg-indigo-600/40 border-indigo-400 text-white'
                                  : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                              }`}
                            >
                              <div className="font-bold text-[11px]">{item.title}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5">{item.desc}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Cột phải: Gắn kết & Khởi tạo tự động Bước tiếp theo */}
                    <div className="lg:col-span-6 space-y-4 bg-slate-900/90 p-4 rounded-xl border border-slate-700">
                      <div className="font-bold text-emerald-400 uppercase tracking-wider text-[11px]">
                        Phần 2 — Gắn Kết & Khởi Tạo Tự Động Bước Tiếp Theo Trong Kinh Doanh
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-white mb-1">
                            Nội dung công việc / Hành động bước tiếp theo *
                          </label>
                          <input
                            type="text"
                            value={reportNextAction}
                            onChange={(e) => setReportNextAction(e.target.value)}
                            placeholder="VD: Cử kỹ sư khảo sát hiện trường & lập báo giá..."
                            className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-white mb-1">
                            Hạn hoàn thành bước tiếp
                          </label>
                          <input
                            type="text"
                            value={reportNextDate}
                            onChange={(e) => setReportNextDate(e.target.value)}
                            placeholder="DD/MM/YYYY"
                            className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl font-mono text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-white mb-1.5">
                          Chọn thao tác liên kết tự động sang bước tiếp theo trên hệ thống:
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setReportChainMode('SURVEY_KD05')}
                            className={`p-3 rounded-xl border text-left transition ${
                              reportChainMode === 'SURVEY_KD05'
                                ? 'bg-purple-600/35 border-purple-400 text-white'
                                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <div className="font-bold text-xs flex items-center justify-between">
                              <span>→ Chuyển Khảo sát & Báo giá (KD05)</span>
                              <span className="px-1.5 py-0.5 rounded bg-purple-500/30 text-purple-200 text-[10px]">
                                KD05
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-300 mt-1">
                              Tự động tạo Phiếu khảo sát giải pháp & BOM tại KD05 từ kết quả buổi làm việc này.
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setReportChainMode('OPPORTUNITY_KD03')}
                            className={`p-3 rounded-xl border text-left transition ${
                              reportChainMode === 'OPPORTUNITY_KD03'
                                ? 'bg-indigo-600/35 border-indigo-400 text-white'
                                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <div className="font-bold text-xs flex items-center justify-between">
                              <span>→ Mở / Thúc đẩy Cơ hội KD (KD03)</span>
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 text-[10px]">
                                KD03
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-300 mt-1">
                              Tạo mới hoặc đẩy cơ hội kinh doanh sang bước tiếp theo trong phễu 6 bước.
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setReportChainMode('FOLLOWUP_KD02')}
                            className={`p-3 rounded-xl border text-left transition ${
                              reportChainMode === 'FOLLOWUP_KD02'
                                ? 'bg-sky-600/35 border-sky-400 text-white'
                                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <div className="font-bold text-xs flex items-center justify-between">
                              <span>→ Tạo lịch Bám sát kế tiếp (KD02)</span>
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/30 text-sky-200 text-[10px]">
                                KD02
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-300 mt-1">
                              Tự động sinh một lịch hẹn / demo / gọi điện tiếp theo vào ngày {reportNextDate}.
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setReportChainMode('CONTRACT_KD06')}
                            className={`p-3 rounded-xl border text-left transition ${
                              reportChainMode === 'CONTRACT_KD06'
                                ? 'bg-emerald-600/35 border-emerald-400 text-white'
                                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <div className="font-bold text-xs flex items-center justify-between">
                              <span>→ Chuyển Đàm phán Hợp đồng (KD06)</span>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/30 text-emerald-200 text-[10px]">
                                KD06
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-300 mt-1">
                              Gắn kết hoạt động với bước thương thảo điều khoản & ký kết hợp đồng tại KD06.
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Dynamic Parameters based on selected Next-Step Chain Mode */}
                      {reportChainMode === 'SURVEY_KD05' && (
                        <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/40 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-purple-200 mb-1">
                              Địa điểm khảo sát / Triển khai (KD05)
                            </label>
                            <input
                              type="text"
                              value={reportSurveyAddress}
                              onChange={(e) => setReportSurveyAddress(e.target.value)}
                              className="w-full p-2 bg-slate-950 border border-purple-500/40 rounded-lg text-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-purple-200 mb-1">
                              Cấu hình BOM / Giải pháp đề xuất (KD05)
                            </label>
                            <input
                              type="text"
                              value={reportSurveyBom}
                              onChange={(e) => setReportSurveyBom(e.target.value)}
                              className="w-full p-2 bg-slate-950 border border-purple-500/40 rounded-lg text-white text-xs"
                            />
                          </div>
                        </div>
                      )}

                      {reportChainMode === 'OPPORTUNITY_KD03' && (
                        <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/40 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-indigo-200 mb-1">
                              Bước phễu cơ hội mục tiêu (KD03)
                            </label>
                            <select
                              value={reportTargetLeadStage}
                              onChange={(e) => setReportTargetLeadStage(e.target.value as LeadStage)}
                              className="w-full p-2 bg-slate-950 border border-indigo-500/40 rounded-lg text-white text-xs font-bold"
                            >
                              {PIPELINE_6_STAGES.map((s) => (
                                <option key={s.stage} value={s.stage}>
                                  {s.label} (Xác suất {s.prob}%)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-indigo-200 mb-1">
                              Giá trị cơ hội dự kiến (VNĐ)
                            </label>
                            <input
                              type="number"
                              value={reportEstimatedValue}
                              onChange={(e) => setReportEstimatedValue(Number(e.target.value))}
                              className="w-full p-2 bg-slate-950 border border-indigo-500/40 rounded-lg text-white text-xs font-mono"
                            />
                          </div>
                        </div>
                      )}

                      {reportChainMode === 'FOLLOWUP_KD02' && (
                        <div className="p-3 rounded-xl bg-sky-950/40 border border-sky-500/40">
                          <label className="block text-[10px] font-bold text-sky-200 mb-1">
                            Loại hoạt động bám sát kế tiếp sẽ tự động tạo trong KD02
                          </label>
                          <select
                            value={reportFollowupType}
                            onChange={(e) => setReportFollowupType(e.target.value as SalesActivityType)}
                            className="w-full p-2 bg-slate-950 border border-sky-500/40 rounded-lg text-white text-xs font-bold"
                          >
                            <option value="DEMO">Demo thiết bị / Nền tảng</option>
                            <option value="SURVEY">Khảo sát kỹ thuật hiện trường</option>
                            <option value="CONSULTATION">Tư vấn chuyên sâu giải pháp</option>
                            <option value="FOLLOW_UP">Bám sát phê duyệt báo giá</option>
                            <option value="MEETING">Họp chốt phương án thương mại</option>
                          </select>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={reportAutoNavigate}
                            onChange={(e) => setReportAutoNavigate(e.target.checked)}
                            className="rounded border-slate-600 text-indigo-500 focus:ring-indigo-500"
                          />
                          <span>Mở ngay phân hệ bước tiếp theo sau khi lưu báo cáo</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReportingActId(null)}
                            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                          >
                            Hủy
                          </button>
                          <button
                            type="submit"
                            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1.5 shadow-lg transition"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Lưu Báo Cáo KQ & Khởi Tạo Bước Tiếp Theo
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {/* ================================================================= */}
            {/* DANH SÁCH HOẠT ĐỘNG BÁN HÀNG, KẾT QUẢ BÁO CÁO & LIÊN KẾT CHU TRÌNH */}
            {/* ================================================================= */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="font-bold text-slate-800">
                  Nhật Ký Hoạt Động Bán Hàng, Báo Cáo Kết Quả & Bước Tiếp Theo ({filteredActivities.length} bản ghi)
                </div>
                <div className="text-[11px] text-slate-500">
                  Bấm <strong>"Báo cáo KQ & Chuyển bước"</strong> trên từng dòng để ghi nhận kết quả làm việc và tự động chuyển sang Cơ hội (KD03) hoặc Khảo sát & Báo giá (KD05).
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                    <tr>
                      <th className="p-3.5 min-w-[150px]">Mã & Loại Hoạt Động</th>
                      <th className="p-3.5 min-w-[250px]">Khách Hàng & Nội Dung Làm Việc</th>
                      <th className="p-3.5 min-w-[290px]">Báo Cáo Kết Quả Thực Hiện</th>
                      <th className="p-3.5 min-w-[270px]">Gắn Kết Bước Tiếp Theo (Chu Trình KD)</th>
                      <th className="p-3.5 min-w-[140px]">Phụ Trách</th>
                      <th className="p-3.5 text-right min-w-[190px]">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredActivities.map((act) => {
                      const typeInfo = activityTypeLabel[act.type] || {
                        label: act.type,
                        color: 'bg-slate-100 text-slate-800 border-slate-200'
                      };
                      const reactionInfo = act.customerReaction
                        ? reactionBadgeMap[act.customerReaction]
                        : null;
                      const targetModuleCode =
                        act.nextStepModule ||
                        (act.type === 'DEMO' || act.type === 'SURVEY'
                          ? 'KD05'
                          : act.type === 'FOLLOW_UP'
                          ? 'KD06'
                          : 'KD03');
                      const targetModuleMeta =
                        nextStepModuleLabel[targetModuleCode] || nextStepModuleLabel.KD03;

                      return (
                        <tr
                          key={act.id}
                          className={`hover:bg-slate-50/80 transition align-top ${
                            reportingActId === act.id ? 'bg-indigo-50/60' : ''
                          }`}
                        >
                          {/* Col 1: Code, Type, Status, Date */}
                          <td className="p-3.5">
                            <div className="font-mono font-bold text-indigo-700 text-xs">{act.code}</div>
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${typeInfo.color}`}
                            >
                              {typeInfo.label}
                            </span>
                            <div className="mt-2">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  act.status === 'DONE'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : act.status === 'OVERDUE'
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {act.status === 'DONE'
                                  ? 'Đã báo cáo KQ'
                                  : act.status === 'OVERDUE'
                                  ? 'Quá hạn báo cáo'
                                  : 'Theo kế hoạch'}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-1.5">
                              Lịch: {act.scheduledAt || act.dueDate || '—'}
                            </div>
                          </td>

                          {/* Col 2: Customer, Contact, Linked Opportunity, Title */}
                          <td className="p-3.5">
                            <div className="font-bold text-slate-900 text-xs leading-snug">
                              {act.title}
                            </div>
                            <div className="text-[11px] text-slate-700 mt-1">
                              KH: <strong className="text-slate-900">{act.customerName}</strong>
                            </div>
                            {act.contactPerson && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                Đầu mối: {act.contactPerson}
                              </div>
                            )}
                            {act.opportunityCode && (
                              <div className="mt-1.5">
                                <button
                                  type="button"
                                  onClick={() => onSelectModule('KD03')}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-bold"
                                >
                                  Cơ hội: {act.opportunityCode} <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </td>

                          {/* Col 3: Activity Outcome Report */}
                          <td className="p-3.5">
                            {act.outcome ? (
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                {reactionInfo && (
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${reactionInfo.badge}`}
                                  >
                                    {reactionInfo.label}
                                  </span>
                                )}
                                <div className="text-slate-800 leading-relaxed font-medium">
                                  {act.outcome}
                                </div>
                                {act.completedAt && (
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    Cập nhật lúc: {act.completedAt}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="p-3 rounded-xl bg-amber-50/60 border border-dashed border-amber-300 text-amber-900 space-y-1.5">
                                <div className="font-bold text-[11px] flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                                  Chưa có báo cáo kết quả thực hiện
                                </div>
                                <p className="text-[11px] text-amber-800">
                                  Bấm nút <strong>"Báo cáo KQ & Chuyển bước"</strong> để ghi nhận kết quả buổi làm việc và kích hoạt bước tiếp theo.
                                </p>
                              </div>
                            )}
                          </td>

                          {/* Col 4: Next Step in Business Lifecycle */}
                          <td className="p-3.5">
                            <div className="p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-100 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10px] font-bold ${targetModuleMeta.color}`}
                                >
                                  {targetModuleMeta.name}
                                </span>
                                {act.nextActionDate && (
                                  <span className="text-[10px] font-mono font-bold text-slate-600">
                                    Hạn: {act.nextActionDate}
                                  </span>
                                )}
                              </div>

                              <div className="text-slate-900 font-semibold leading-snug">
                                → {act.nextAction || 'Xác nhận nhu cầu & chuyển khảo sát báo giá'}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-indigo-100">
                                {act.nextStepRecordCode ? (
                                  <span className="font-mono text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    Hồ sơ đích: {act.nextStepRecordCode}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-500">
                                    Sẵn sàng chuyển bước
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectModule(targetModuleCode as SalesModuleCode)
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:text-indigo-900"
                                >
                                  Mở {targetModuleCode} <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </td>

                          {/* Col 5: Assigned To */}
                          <td className="p-3.5">
                            <div className="font-semibold text-slate-800">{act.assignedTo}</div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              Pháp nhân: <strong>{act.entity}</strong>
                            </div>
                          </td>

                          {/* Col 6: Actions */}
                          <td className="p-3.5 text-right">
                            <div className="flex flex-col items-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openReportActivityModal(act)}
                                className={`px-3 py-1.5 rounded-xl font-bold text-[11px] flex items-center gap-1.5 shadow-2xs transition ${
                                  act.status === 'DONE'
                                    ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {act.status === 'DONE'
                                  ? 'Cập nhật KQ & Bước tiếp'
                                  : 'Báo cáo KQ & Chuyển bước'}
                              </button>

                              <button
                                type="button"
                                onClick={() => setCustomer360Id(act.customerId)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold text-[11px]"
                              >
                                Hồ sơ KH 360°
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* KD03 / PHẦN 3 TRONG KD01: CƠ HỘI KINH DOANH (PIPELINE 6 BƯỚC CHUẨN) */}
      {/* =================================================================== */}
      {(activeModule === 'KD03' ||
        (effectiveActiveModule === 'KD01' &&
          (kd01SubView === 'ALL' || kd01SubView === 'OPPORTUNITIES'))) && (
        <div className="space-y-6">
          {/* 6-Stage Kanban Board & Weighted Forecast */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  KD03 — Phễu cơ hội kinh doanh 6 giai đoạn và dự báo doanh thu có trọng số
                </h3>
                <p className="text-xs text-slate-500">
                  Luồng chuẩn: Mới → Đã xác minh → Tư vấn/Giải pháp → Báo giá → Đàm phán → Thắng thầu / Thất bại.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="px-3.5 py-2 bg-indigo-50 rounded-xl border border-indigo-200">
                  <span className="text-[10px] font-bold text-indigo-700 uppercase block">
                    Tổng giá trị phễu dự kiến
                  </span>
                  <span className="font-mono font-black text-sm text-indigo-950">
                    {entLeads.reduce((s, l) => s + (l.estimatedValue || 0), 0).toLocaleString('vi-VN')} đ
                  </span>
                </div>
                <div className="px-3.5 py-2 bg-emerald-50 rounded-xl border border-emerald-200">
                  <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                    Doanh Thu Trọng Số (Weighted)
                  </span>
                  <span className="font-mono font-black text-sm text-emerald-900">
                    {Math.round(
                      entLeads.reduce(
                        (s, l) => s + (l.estimatedValue || 0) * ((l.probability ?? 60) / 100),
                        0
                      )
                    ).toLocaleString('vi-VN')}{' '}
                    đ
                  </span>
                </div>
              </div>
            </div>

            {/* 6 Columns Kanban */}
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {PIPELINE_6_STAGES.map((col) => {
                const colLeads = entLeads.filter((l) => {
                  const stage = funnelDisplayStage(l, quotes);
                  if (col.stage === 'QUALIFIED') return stage === 'QUALIFIED' || stage === 'SURVEY';
                  if (col.stage === 'SOLUTION') return stage === 'SOLUTION' || stage === 'DEMO_SAMPLE';
                  return stage === col.stage;
                });
                return (
                  <div
                    key={col.stage}
                    className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-col justify-between space-y-2.5"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${col.badge}`}>
                          {col.label}
                        </span>
                        <span className="font-mono font-bold text-slate-600">{colLeads.length}</span>
                      </div>
                      <div className="space-y-2">
                        {colLeads.map((ld) => (
                          <div
                            key={ld.id}
                            className="p-2.5 bg-white rounded-lg border border-slate-200 shadow-2xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-bold text-[10px] text-indigo-700">
                                {ld.code}
                              </span>
                              <span className="font-mono text-[10px] text-emerald-700 font-bold">
                                {ld.probability ?? col.prob}%
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 leading-snug">{ld.customerName}</div>
                            <div className="text-[11px] text-slate-600 line-clamp-2">{ld.title}</div>
                            <div className="font-mono font-bold text-slate-900 text-[11px]">
                              {ld.estimatedValue.toLocaleString('vi-VN')} đ
                            </div>
                            <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-1">
                              <button
                                onClick={() => setCustomer360Id(ld.customerId)}
                                className="text-[10px] text-indigo-600 font-bold hover:underline"
                              >
                                Hồ sơ 360°
                              </button>
                              <button
                                onClick={() => onSelectModule('KD05')}
                                className="text-[10px] text-emerald-700 font-bold hover:underline"
                              >
                                Báo giá →
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Full Pipeline Table from CRMManager */}
          <CRMManager
            selectedEntity={selectedEntity}
            initialTab="pipeline"
            onNavigateToQuotes={() => onSelectModule('KD05')}
            onShowToast={onShowToast}
            onOpenCustomer360={(id) => setCustomer360Id(id)}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* KD04: SẢN PHẨM, TÍNH NĂNG PHẦN CỨNG/PHẦN MỀM, HÌNH ẢNH, GIÁ & HỆ THỐNG THÔNG MINH */}
      {/* =================================================================== */}
      {activeModule === 'KD04' && (
        <div className="space-y-6 text-xs">
          {/* Header & Studio Editor Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  KD04 — Quản Trị Sản Phẩm (Phần Cứng &amp; Phần Mềm), Hình Ảnh, Chính Sách Giá &amp; Kết Nối Hệ Thống Thông Minh
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Thêm, bớt, bổ sung tính năng phần cứng &amp; phần mềm, cập nhật hình ảnh sản phẩm, chính sách giá/chiết khấu và gắn kết trực tiếp với các hệ thống thông minh của khách hàng &amp; nội bộ MIG.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectModule('07_SAN_PHAM_CAU_HINH')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1.5 transition"
                >
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  Mở Phân hệ 07 (Cấu hình BOM &amp; GitLab FW)
                </button>
                <span
                  className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 ${
                    canViewCostAndProfit
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  {canViewCostAndProfit
                    ? 'Quyền Ban Giám Đốc / Tài Chính: Đang hiển thị Giá vốn BOM & Biên lợi nhuận'
                    : 'Đã ẩn giá vốn BOM và biên lợi nhuận'}
                </span>
              </div>
            </div>

            {/* Comprehensive Product, Feature, Image & Smart System Studio Form */}
            {canEditKd04Price && (
            <form
              onSubmit={handleCreatePricePolicy}
              className={`p-5 rounded-2xl border space-y-5 transition ${
                editingPolicyId
                  ? 'bg-indigo-50/50 border-indigo-300 ring-2 ring-indigo-500/20'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold text-[11px] flex items-center gap-1.5">
                    {editingPolicyId ? <Edit3 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    {editingPolicyId ? 'CHẾ ĐỘ CHỈNH SỬA / BỔ SUNG TÍNH NĂNG & HỆ THỐNG' : 'KHỞI TẠO / BỔ SUNG SẢN PHẨM & CHÍNH SÁCH GIÁ'}
                  </span>
                  <span className="text-slate-600 font-medium">
                    Lưu ngay lên hệ thống &amp; dùng chung cho Báo giá KD05 / Hợp đồng KD06
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {kd04Catalog.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isCustomProductMode;
                      setIsCustomProductMode(next);
                      if (next) {
                        setPolCustomCode('');
                        setPolCustomName('');
                        setPolDescription('');
                        setPolImageUrl('');
                        setPolHwFeatures([]);
                        setPolSwFeatures([]);
                        setPolSmartLinks([]);
                        if (canEditListPrice) setPolBasePrice(0);
                        if (canEditCostPrice) setPolCostPrice(0);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg font-bold border transition ${
                      isCustomProductMode
                        ? 'bg-purple-600 text-white border-purple-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {isCustomProductMode ? '✓ Đang tự nhập Mã SP / Phần mềm mới' : '+ Tự nhập Mã SP / Phần mềm mới'}
                  </button>
                  )}
                  {editingPolicyId && (
                    <button
                      type="button"
                      onClick={handleResetPolicyForm}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold"
                    >
                      Hủy chỉnh sửa (Tạo mới)
                    </button>
                  )}
                </div>
              </div>

              {/* Row 1: Product Identification, Category, Customer Segment & Pricing */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5">
                <div className="lg:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    {enteringNewProduct ? 'Mã Sản Phẩm / Phần Mềm Mới *' : 'Chọn Sản Phẩm Gốc (Liên kết Phân hệ 07) *'}
                  </label>
                  {enteringNewProduct ? (
                    <input
                      type="text"
                      value={polCustomCode}
                      onChange={(e) => setPolCustomCode(e.target.value)}
                      placeholder="VD: MIG-AI-BOX09 hoặc MIG-SW-FLEETPRO"
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-indigo-700"
                      required
                    />
                  ) : (
                    <select
                      value={polProductCode}
                      onChange={(e) => handleSelectCatalogProduct(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                    >
                      {kd04Catalog.map((p) => (
                        <option key={p.id} value={p.code}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                      <option value="MIG-SW-SMARTCAR">MIG-SW-SMARTCAR — Thuê bao Nền tảng MIG Smartcar Cloud</option>
                      <option value="COMBO-C8I-SMARTCAR">COMBO-C8I-SMARTCAR — Gói Combo Thiết bị + SIM + Cloud</option>
                    </select>
                  )}
                </div>

                <div className="lg:col-span-5">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Tên Thương Mại Sản Phẩm / Giải Pháp Phần Cứng &amp; Phần Mềm *
                  </label>
                  <input
                    type="text"
                    value={polCustomName}
                    onChange={(e) => setPolCustomName(e.target.value)}
                    placeholder="Nhập tên đầy đủ hiển thị trên Báo giá & Hợp đồng..."
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                    required
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Phân Loại (Phần Cứng / Phần Mềm / Combo)
                  </label>
                  <select
                    value={polServiceType}
                    onChange={(e) => setPolServiceType(e.target.value as typeof polServiceType)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold text-indigo-900"
                  >
                    <option value="HARDWARE">HARDWARE — Thiết bị Phần cứng</option>
                    <option value="SOFTWARE_LICENSE">SOFTWARE — Bản quyền Phần mềm / AI</option>
                    <option value="SUBSCRIPTION">SUBSCRIPTION — Thuê bao Cloud / Dữ liệu</option>
                    <option value="BUNDLE">BUNDLE — Gói Combo Phần cứng + Phần mềm</option>
                    <option value="DEPLOYMENT">DEPLOYMENT — Dịch vụ Triển khai / Tích hợp</option>
                    <option value="MAINTENANCE">MAINTENANCE — Dịch vụ Bảo trì &amp; SLA</option>
                  </select>
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Nhóm Khách Hàng Áp Dụng Chính Sách
                  </label>
                  <select
                    value={polCustCat}
                    onChange={(e) => setPolCustCat(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-medium"
                  >
                    <option value="Tất cả nhóm khách hàng">Tất cả nhóm khách hàng</option>
                    <option value="Doanh nghiệp B2B Nội địa">Doanh nghiệp B2B Nội địa</option>
                    <option value="Tập đoàn Viễn thông / Điện lực">Tập đoàn Viễn thông / Điện lực</option>
                    <option value="Cơ quan Nhà nước / An ninh">Cơ quan Nhà nước / An ninh (B2G)</option>
                    <option value="Cá nhân">Cá nhân</option>
                    <option value="Đối tác Quốc tế (FDI / Xuất khẩu)">Đối tác Quốc tế (FDI / Xuất khẩu)</option>
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Đơn Giá Niêm Yết (VNĐ)
                  </label>
                  <input
                    type="number"
                    value={polBasePrice}
                    onChange={(e) => setPolBasePrice(Number(e.target.value))}
                    disabled={!canEditListPrice}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-slate-900 disabled:bg-slate-100"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Giá Vốn BOM (VNĐ)
                  </label>
                  <input
                    type="number"
                    value={canViewCostAndProfit || canEditCostPrice ? polCostPrice : ''}
                    onChange={(e) => setPolCostPrice(Number(e.target.value))}
                    disabled={!canEditCostPrice}
                    placeholder={canViewCostAndProfit || canEditCostPrice ? undefined : 'Ẩn'}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono text-slate-700 disabled:bg-slate-100"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Trần CK Tự Duyệt (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={polMaxDiscount}
                    onChange={(e) => setPolMaxDiscount(Number(e.target.value))}
                    disabled={!canEditDiscountCap}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-amber-800 disabled:bg-slate-100"
                  />
                </div>

                <div className="lg:col-span-1">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">ĐVT</label>
                  <input
                    type="text"
                    value={polUnit}
                    onChange={(e) => setPolUnit(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-medium"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Bảo Hành &amp; Firmware/BOM
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      value={polWarrantyMonths}
                      onChange={(e) => setPolWarrantyMonths(Number(e.target.value))}
                      title="Số tháng bảo hành"
                      className="w-16 p-2.5 bg-white border border-slate-300 rounded-xl font-mono text-center"
                    />
                    <input
                      type="text"
                      value={polFirmwareVersion}
                      onChange={(e) => setPolFirmwareVersion(e.target.value)}
                      placeholder="Phiên bản FW/BOM"
                      className="flex-1 min-w-0 p-2.5 bg-white border border-slate-300 rounded-xl font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Product Image Manager + Hardware Features + Software Features */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2">
                {/* Product Image Column (4 cols) */}
                <div className="lg:col-span-4 bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-indigo-600" />
                      Hình Ảnh Nhận Diện Sản Phẩm
                    </span>
                    <label className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold cursor-pointer flex items-center gap-1 transition">
                      <Upload className="w-3.5 h-3.5" />
                      Tải ảnh từ máy
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900 h-36 flex items-center justify-center">
                    <img
                      src={polImageUrl}
                      alt={polCustomName}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase mb-1.5">
                      Chọn nhanh mẫu ảnh thiết bị / nền tảng hoặc dán URL ảnh:
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 mb-2">
                      {KD04_IMAGE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setPolImageUrl(preset.url)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-semibold text-left truncate border transition ${
                            polImageUrl === preset.url
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={polImageUrl.startsWith('data:') ? '' : polImageUrl}
                      onChange={(e) => setPolImageUrl(e.target.value)}
                      placeholder="Hoặc dán đường dẫn URL hình ảnh sản phẩm (https://...)"
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono"
                    />
                  </div>
                </div>

                {/* Hardware Features Builder Column (4 cols) */}
                <div className="lg:col-span-4 bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Cpu className="w-4 h-4 text-sky-600" />
                        Tính Năng &amp; Cấu Hình Phần Cứng ({polHwFeatures.length})
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-sky-50 text-sky-800 font-bold">
                        Thêm / Bớt linh hoạt
                      </span>
                    </div>

                    {/* Add Hardware Feature Input */}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newHwFeatureInput}
                        onChange={(e) => setNewHwFeatureInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (newHwFeatureInput.trim()) {
                              setPolHwFeatures((prev) => [...prev, newHwFeatureInput.trim()]);
                              setNewHwFeatureInput('');
                            }
                          }
                        }}
                        placeholder="Nhập tính năng phần cứng mới (VD: Chống nước IP68)..."
                        className="flex-1 p-2 bg-slate-50 border border-slate-300 rounded-lg text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (newHwFeatureInput.trim()) {
                            setPolHwFeatures((prev) => [...prev, newHwFeatureInput.trim()]);
                            setNewHwFeatureInput('');
                          } else onShowToast('Nhập tên tính năng trước khi bấm Thêm.', 'info');
                        }}
                        className="px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold whitespace-nowrap"
                      >
                        + Thêm
                      </button>
                    </div>

                    {/* Current Hardware Features List */}
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {polHwFeatures.map((feat, idx) => (
                        <div
                          key={`${feat}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-sky-50/70 border border-sky-200/80 text-slate-800"
                        >
                          <span className="text-[11px] font-medium leading-snug">• {feat}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPolHwFeatures((prev) => prev.filter((_, i) => i !== idx))
                            }
                            title="Bớt / Xóa tính năng phần cứng này"
                            className="p-0.5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 transition shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      {polHwFeatures.length === 0 && (
                        <div className="text-slate-400 italic text-[11px] py-2">
                          Chưa có tính năng phần cứng. Hãy nhập hoặc bấm gợi ý bên dưới để thêm.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Hardware Suggestions */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">
                      + Bổ sung nhanh thông số phần cứng:
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_HW_FEATURE_SUGGESTIONS.slice(0, 4).map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => {
                            if (!polHwFeatures.includes(sug)) {
                              setPolHwFeatures((prev) => [...prev, sug]);
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-sky-100 text-slate-600 hover:text-sky-800 text-[10px] transition"
                        >
                          + {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Software & AI Features Builder Column (4 cols) */}
                <div className="lg:col-span-4 bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Code2 className="w-4 h-4 text-purple-600" />
                        Tính Năng Phần Mềm, Firmware &amp; AI ({polSwFeatures.length})
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-purple-50 text-purple-800 font-bold">
                        Cloud / Edge AI / OTA
                      </span>
                    </div>

                    {/* Add Software Feature Input */}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newSwFeatureInput}
                        onChange={(e) => setNewSwFeatureInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (newSwFeatureInput.trim()) {
                              setPolSwFeatures((prev) => [...prev, newSwFeatureInput.trim()]);
                              setNewSwFeatureInput('');
                            }
                          }
                        }}
                        placeholder="Nhập tính năng phần mềm/AI mới (VD: AI nhận diện tài xế)..."
                        className="flex-1 p-2 bg-slate-50 border border-slate-300 rounded-lg text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (newSwFeatureInput.trim()) {
                            setPolSwFeatures((prev) => [...prev, newSwFeatureInput.trim()]);
                            setNewSwFeatureInput('');
                          } else onShowToast('Nhập tên tính năng trước khi bấm Thêm.', 'info');
                        }}
                        className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold whitespace-nowrap"
                      >
                        + Thêm
                      </button>
                    </div>

                    {/* Current Software Features List */}
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {polSwFeatures.map((feat, idx) => (
                        <div
                          key={`${feat}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-purple-50/70 border border-purple-200/80 text-slate-800"
                        >
                          <span className="text-[11px] font-medium leading-snug">• {feat}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPolSwFeatures((prev) => prev.filter((_, i) => i !== idx))
                            }
                            title="Bớt / Xóa tính năng phần mềm này"
                            className="p-0.5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 transition shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      {polSwFeatures.length === 0 && (
                        <div className="text-slate-400 italic text-[11px] py-2">
                          Chưa có tính năng phần mềm. Hãy nhập hoặc bấm gợi ý bên dưới để thêm.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Software Suggestions */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">
                      + Bổ sung nhanh tính năng phần mềm / AI:
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_SW_FEATURE_SUGGESTIONS.slice(0, 4).map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => {
                            if (!polSwFeatures.includes(sug)) {
                              setPolSwFeatures((prev) => [...prev, sug]);
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-purple-100 text-slate-600 hover:text-purple-800 text-[10px] transition"
                        >
                          + {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 3: Smart System Governance Integration (Gắn kết với các hệ thống khách thông minh & nội bộ để quản trị) */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                      <Link2 className="w-4 h-4 text-emerald-600" />
                      Gắn Kết Với Các Hệ Thống Khách Hàng Thông Minh &amp; Hệ Thống Quản Trị Nội Bộ ({polSmartLinks.length} kết nối đang bật)
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Chọn các cổng hệ thống thông minh để sản phẩm tự động đồng bộ dữ liệu hành trình, cảnh báo AI, cấu hình BOM/Serial hoặc đẩy Webhook sang ERP/TMS/SCADA của khách hàng.
                    </p>
                  </div>
                </div>

                {/* Standard Smart System Toggle Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {KD04_SMART_SYSTEM_TEMPLATES.map((tpl) => {
                    const isSelected = polSmartLinks.some((s) => s.systemCode === tpl.systemCode);
                    return (
                      <button
                        key={tpl.systemCode}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setPolSmartLinks((prev) =>
                              prev.filter((s) => s.systemCode !== tpl.systemCode)
                            );
                          } else {
                            setPolSmartLinks((prev) => [...prev, tpl]);
                          }
                        }}
                        className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between ${
                          isSelected
                            ? 'bg-emerald-50/90 border-emerald-400 text-slate-900 shadow-2xs'
                            : 'bg-slate-50/70 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                                tpl.category === 'CUSTOMER_SMART_SYSTEM'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : tpl.category === 'GOV_GATEWAY'
                                  ? 'bg-rose-100 text-rose-800'
                                  : tpl.category === 'IOT_CLOUD'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {tpl.category === 'CUSTOMER_SMART_SYSTEM'
                                ? 'HỆ THỐNG KHÁCH THÔNG MINH'
                                : tpl.category === 'GOV_GATEWAY'
                                ? 'CỔNG QUỐC GIA C08/BGTVT'
                                : tpl.category === 'IOT_CLOUD'
                                ? 'NỀN TẢNG IOT CLOUD'
                                : 'LIÊN KẾT PHÂN HỆ ERP'}
                            </span>
                            <span
                              className={`text-[10px] font-bold ${
                                isSelected ? 'text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {isSelected ? '✓ Đang gắn kết' : '+ Bấm để gắn'}
                            </span>
                          </div>
                          <div className="font-bold text-[11px] leading-snug line-clamp-2">
                            {tpl.systemName}
                          </div>
                        </div>
                        <div className="mt-1.5 pt-1.5 border-t border-slate-200/60 text-[10px] font-mono text-slate-500 truncate">
                          {tpl.protocol}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Add Custom Customer Smart System Connection */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <div className="md:col-span-4">
                    <input
                      type="text"
                      value={customSysName}
                      onChange={(e) => setCustomSysName(e.target.value)}
                      placeholder="Tên hệ thống thông minh riêng của khách (VD: SAP ERP / TMS ViettelPost)..."
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg text-[11px]"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <select
                      value={customSysProtocol}
                      onChange={(e) => setCustomSysProtocol(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg text-[11px] font-mono"
                    >
                      <option value="REST API / Webhook JSON">REST API / Webhook JSON</option>
                      <option value="MQTTs / TLS 1.3 Broker">MQTTs / TLS 1.3 Broker</option>
                      <option value="IEC 60870-5-104 / SCADA">IEC 60870-5-104 / SCADA</option>
                      <option value="CWMP TR-069 / USP TR-369">CWMP TR-069 / USP TR-369</option>
                      <option value="OPC-UA / Modbus TCP">OPC-UA / Modbus TCP</option>
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <input
                      type="text"
                      value={customSysEndpoint}
                      onChange={(e) => setCustomSysEndpoint(e.target.value)}
                      placeholder="Endpoint / Topic (VD: https://api.khachhang.vn/webhook)"
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg text-[11px] font-mono"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddCustomSmartSystem}
                      className="w-full px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1"
                    >
                      <Globe className="w-3.5 h-3.5" /> + Gắn Hệ Thống Khách
                    </button>
                  </div>
                </div>
              </div>

              {/* Submit Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-[11px] text-slate-600">
                  Đang cấu hình: <strong className="text-indigo-700">{enteringNewProduct ? polCustomCode || 'Mã mới' : polProductCode}</strong> •{' '}
                  <strong>{polHwFeatures.length}</strong> tính năng phần cứng •{' '}
                  <strong>{polSwFeatures.length}</strong> tính năng phần mềm •{' '}
                  <strong>{polSmartLinks.length}</strong> hệ thống quản trị gắn kết
                </div>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center gap-2 shadow-xs transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {editingPolicyId
                    ? 'Lưu Cập Nhật Sản Phẩm, Tính Năng, Hình Ảnh & Chính Sách Giá'
                    : 'Ban Hành Sản Phẩm, Tính Năng Phần Cứng/Phần Mềm & Chính Sách Giá'}
                </button>
              </div>
            </form>
            )}
          </div>

          {/* Filter & Search Bar for Product & Price Policy Cards */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'ALL', label: `Tất cả Sản phẩm & Giá (${entPolicies.length})` },
                  { id: 'HARDWARE', label: 'Thiết bị Phần cứng (Hardware)' },
                  { id: 'SOFTWARE', label: 'Phần mềm, AI & Thuê bao Cloud' },
                  { id: 'BUNDLE', label: 'Gói Combo Trọn bộ (Turnkey)' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKd04CategoryFilter(tab.id)}
                  className={`px-3.5 py-2 rounded-xl font-bold text-xs transition ${
                    kd04CategoryFilter === tab.id
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative min-w-[280px] flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={kd04Search}
                onChange={(e) => setKd04Search(e.target.value)}
                placeholder="Tìm theo mã SP, tính năng phần cứng/phần mềm, hệ thống khách..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
              />
            </div>
          </div>

          {/* Interactive Product (Hardware & Software), Image & Smart System Cards */}
          <div className="grid grid-cols-1 gap-5">
            {entPolicies
              .filter((pol) => {
                const st = pol.serviceType || pol.productType || 'HARDWARE';
                if (kd04CategoryFilter === 'HARDWARE' && st !== 'HARDWARE') return false;
                if (
                  kd04CategoryFilter === 'SOFTWARE' &&
                  st !== 'SOFTWARE_LICENSE' &&
                  st !== 'SUBSCRIPTION'
                )
                  return false;
                if (kd04CategoryFilter === 'BUNDLE' && st !== 'BUNDLE') return false;
                if (!kd04Search.trim()) return true;
                const q = kd04Search.toLowerCase();
                const rich = resolvePolicyRichProfile(pol);
                return (
                  pol.productCode.toLowerCase().includes(q) ||
                  pol.productName.toLowerCase().includes(q) ||
                  pol.customerCategory.toLowerCase().includes(q) ||
                  rich.hardwareFeatures.some((f) => f.toLowerCase().includes(q)) ||
                  rich.softwareFeatures.some((f) => f.toLowerCase().includes(q)) ||
                  rich.smartSystemLinks.some((s) => s.systemName.toLowerCase().includes(q))
                );
              })
              .map((pol) => {
                const rich = resolvePolicyRichProfile(pol);
                const unitPrice = pol.basePrice ?? pol.listPrice ?? 0;
                const costPriceVal = pol.costPrice > 0 ? pol.costPrice : 0;
                const marginPct =
                  costPriceVal > 0 && unitPrice > 0
                    ? Math.round(((unitPrice - costPriceVal) / unitPrice) * 100)
                    : null;
                const maxDisc =
                  pol.maxDiscountPercentWithoutApproval ?? pol.maxAutoDiscountPercent ?? 0;
                const sType = pol.serviceType || pol.productType || 'HARDWARE';

                return (
                  <div
                    key={pol.id}
                    className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden hover:border-indigo-300 transition"
                  >
                    {/* Card Top Header */}
                    <div className="p-5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-mono font-bold text-xs">
                          {pol.productCode}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-900 font-bold text-[11px]">
                          {sType === 'HARDWARE'
                            ? 'Thiết bị Phần cứng'
                            : sType === 'SUBSCRIPTION'
                            ? 'Thuê bao Cloud / Phần mềm'
                            : sType === 'BUNDLE'
                            ? 'Gói Combo Phần cứng + Phần mềm'
                            : sType}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-800 font-mono text-[11px]">
                          Mã CS: {pol.code}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-semibold text-[11px]">
                          Nhóm khách: {pol.customerCategory}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canEditKd04Price && (
                        <button
                          type="button"
                          onClick={() => handleEditPolicy(pol)}
                          className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold flex items-center gap-1.5 transition"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Chỉnh sửa / Đổi ảnh &amp; Giá
                        </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectModule('KD05')}
                          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold flex items-center gap-1.5 transition"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Đưa vào Báo giá (KD05)
                        </button>
                        {canDeleteRecord && (
                        <button
                          type="button"
                          onClick={() => setPendingDelete({ kind: 'policy', policy: pol })}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold flex items-center gap-1 transition"
                          title="Xóa bỏ sản phẩm / chính sách giá này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Xóa
                        </button>
                        )}
                      </div>
                    </div>

                    {/* Card Body: 12-Column Grid */}
                    <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                      {/* Left 3 Cols: Product Visual, Pricing, BOM & Margin */}
                      <div className="lg:col-span-3 space-y-3">
                        <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900 h-40">
                          <img
                            src={rich.imageUrl}
                            alt={pol.productName}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <div className="font-bold text-sm text-slate-900 leading-snug">
                            {pol.productName}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                            {rich.description}
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Đơn giá niêm yết:</span>
                            <span className="font-mono font-bold text-sm text-indigo-700">
                              {unitPrice.toLocaleString('vi-VN')} đ/{pol.unit}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Giá vốn BOM &amp; Biên gộp:</span>
                            {canViewCostAndProfit ? (
                              <span className="font-mono font-bold text-emerald-700">
                                {costPriceVal > 0
                                  ? `${costPriceVal.toLocaleString('vi-VN')} đ (${marginPct}%)`
                                  : 'Chưa nhập giá vốn'}
                              </span>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">
                                🔒 Bảo mật
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Trần CK tự duyệt:</span>
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono font-bold">
                              &le; {maxDisc}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200/80">
                            <span className="font-mono text-slate-500">FW: {rich.firmwareVersion}</span>
                            <span className="font-semibold text-slate-700">BH: {rich.warrantyMonths} tháng</span>
                          </div>
                        </div>
                      </div>

                      {/* Middle 5 Cols: Hardware Features & Software Features (Inline Add/Remove) */}
                      <div className="lg:col-span-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Hardware Features Box */}
                        <div className="p-3.5 rounded-xl bg-sky-50/40 border border-sky-200/80 flex flex-col justify-between space-y-3">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sky-950 flex items-center gap-1.5">
                                <Cpu className="w-3.5 h-3.5 text-sky-600" />
                                Tính Năng Phần Cứng ({rich.hardwareFeatures.length})
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {rich.hardwareFeatures.map((hw, idx) => (
                                <div
                                  key={`${hw}-${idx}`}
                                  className="flex items-start justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-sky-200/80 text-slate-800 shadow-2xs"
                                >
                                  <span className="text-[11px] leading-snug">• {hw}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickRemoveHwFeature(pol, idx)}
                                    title="Bớt tính năng phần cứng này"
                                    className="text-slate-400 hover:text-rose-600 p-0.5 shrink-0"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Inline Quick Add Hardware Feature */}
                          <div className="pt-2 border-t border-sky-200/60 flex gap-1">
                            <input
                              type="text"
                              value={inlineHwInputs[pol.id] || ''}
                              onChange={(e) =>
                                setInlineHwInputs((prev) => ({ ...prev, [pol.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleQuickAddHwFeature(pol);
                                }
                              }}
                              placeholder="+ Thêm tính năng phần cứng..."
                              className="flex-1 min-w-0 px-2 py-1.5 bg-white border border-sky-300 rounded-lg text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleQuickAddHwFeature(pol)}
                              className="px-2.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold text-[11px] shrink-0"
                            >
                              + Thêm
                            </button>
                          </div>
                        </div>

                        {/* Software Features Box */}
                        <div className="p-3.5 rounded-xl bg-purple-50/40 border border-purple-200/80 flex flex-col justify-between space-y-3">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-purple-950 flex items-center gap-1.5">
                                <Code2 className="w-3.5 h-3.5 text-purple-600" />
                                Tính Năng Phần Mềm &amp; AI ({rich.softwareFeatures.length})
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {rich.softwareFeatures.map((sw, idx) => (
                                <div
                                  key={`${sw}-${idx}`}
                                  className="flex items-start justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-purple-200/80 text-slate-800 shadow-2xs"
                                >
                                  <span className="text-[11px] leading-snug">• {sw}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickRemoveSwFeature(pol, idx)}
                                    title="Bớt tính năng phần mềm này"
                                    className="text-slate-400 hover:text-rose-600 p-0.5 shrink-0"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Inline Quick Add Software Feature */}
                          <div className="pt-2 border-t border-purple-200/60 flex gap-1">
                            <input
                              type="text"
                              value={inlineSwInputs[pol.id] || ''}
                              onChange={(e) =>
                                setInlineSwInputs((prev) => ({ ...prev, [pol.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleQuickAddSwFeature(pol);
                                }
                              }}
                              placeholder="+ Thêm tính năng phần mềm..."
                              className="flex-1 min-w-0 px-2 py-1.5 bg-white border border-purple-300 rounded-lg text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleQuickAddSwFeature(pol)}
                              className="px-2.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold text-[11px] shrink-0"
                            >
                              + Thêm
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Right 4 Cols: Connected Customer Smart Systems & Internal ERP Governance */}
                      <div className="lg:col-span-4 p-3.5 rounded-xl bg-emerald-50/40 border border-emerald-200/80 flex flex-col justify-between space-y-3">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                              <Link2 className="w-4 h-4 text-emerald-600" />
                              Hệ Thống Thông Minh Đang Gắn Kết Quản Trị ({rich.smartSystemLinks.length})
                            </span>
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              Đồng bộ 2 chiều
                            </span>
                          </div>

                          <div className="space-y-2">
                            {rich.smartSystemLinks.map((sys) => (
                              <div
                                key={sys.id}
                                className="p-2.5 rounded-xl bg-white border border-emerald-200 shadow-2xs space-y-1"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="font-bold text-slate-900 text-[11px] leading-snug">
                                    {sys.systemName}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[9px] font-bold">
                                      {sys.syncStatus}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickRemoveSmartSystem(pol, sys.id)}
                                      title="Gỡ kết nối hệ thống này"
                                      className="p-0.5 text-slate-400 hover:text-rose-600"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-slate-500">
                                  <span>Giao thức: {sys.protocol}</span>
                                  {sys.subsystemTarget && (
                                    <button
                                      type="button"
                                      onClick={() => onSelectModule(sys.subsystemTarget!)}
                                      className="text-indigo-600 hover:underline font-sans font-bold flex items-center gap-0.5"
                                    >
                                      Mở phân hệ <ArrowRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded truncate">
                                  {sys.endpointOrTopic}
                                </div>
                                {sys.dataFlowSummary && (
                                  <div className="text-[10px] text-slate-600 leading-snug">
                                    {sys.dataFlowSummary}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Quick Attach Smart System Dropdown */}
                        <div className="pt-2 border-t border-emerald-200/70 space-y-1.5">
                          <div className="text-[10px] font-bold text-emerald-900">
                            + Gắn kết thêm Hệ thống Khách hàng Thông minh / Phân hệ:
                          </div>
                          <div className="flex gap-1.5">
                            <select
                              value={
                                inlineSysSelects[pol.id] ||
                                KD04_SMART_SYSTEM_TEMPLATES[0].systemCode
                              }
                              onChange={(e) =>
                                setInlineSysSelects((prev) => ({
                                  ...prev,
                                  [pol.id]: e.target.value
                                }))
                              }
                              className="flex-1 min-w-0 p-1.5 bg-white border border-emerald-300 rounded-lg text-[11px]"
                            >
                              {KD04_SMART_SYSTEM_TEMPLATES.map((tpl) => (
                                <option key={tpl.systemCode} value={tpl.systemCode}>
                                  {tpl.systemName}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleQuickAttachSmartSystem(pol)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] shrink-0"
                            >
                              + Gắn kết
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* KD05: KHẢO SÁT, GIẢI PHÁP & BÁO GIÁ                                 */}
      {/* =================================================================== */}
      {activeModule === 'KD05' && (
        <div className="space-y-6">
          {/* Technical Site Surveys Section */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  KD05 (Phần 1) — Hồ Sơ Khảo Sát Hiện Trường & Đề Xuất Kiến Trúc Giải Pháp Kỹ Thuật
                </h3>
                <p className="text-xs text-slate-500">
                  Lưu trữ biên bản khảo sát trạm biến áp, đội xe, trung tâm điều hành và danh mục vật tư BOM đề xuất trước khi lập Báo giá.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleCreateSurvey}
              className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
            >
              <select
                value={srvCustId}
                onChange={(e) => setSrvCustId(e.target.value)}
                className="p-2 bg-white border border-slate-300 rounded-lg font-semibold"
              >
                <option value="">-- Chọn khách hàng / đơn vị --</option>
                {entCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={srvTitle}
                onChange={(e) => setSrvTitle(e.target.value)}
                placeholder="Tiêu đề khảo sát kỹ thuật..."
                className="p-2 bg-white border border-slate-300 rounded-lg"
                required
              />
              <input
                type="text"
                value={srvAddress}
                onChange={(e) => setSrvAddress(e.target.value)}
                placeholder="Địa điểm khảo sát..."
                className="p-2 bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={srvSolution}
                onChange={(e) => setSrvSolution(e.target.value)}
                placeholder="Kiến trúc giải pháp đề xuất..."
                className="p-2 bg-white border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Lưu Khảo Sát
              </button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {entSurveys.map((srv) => (
                <div key={srv.id} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-indigo-700">{srv.code}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {viLabel(srv.status)} • {srv.surveyDate}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 text-sm">
                    {srv.title || `Khảo sát kỹ thuật — ${srv.customerName}`}
                  </div>
                  <div className="text-slate-600">
                    Khách hàng: <strong>{srv.customerName}</strong> • Địa điểm:{' '}
                    {srv.siteAddress || srv.location}
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1 text-[11px]">
                    <div>
                      <strong>Giải pháp đề xuất:</strong>{' '}
                      {srv.proposedArchitecture || srv.proposedSolution}
                    </div>
                    <div>
                      <strong>Cấu hình BOM:</strong>{' '}
                      <span className="font-mono text-indigo-700">
                        {srv.bomSummary || srv.hardwareBomSummary}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quotes & 1-Touch Idempotent Conversion to Contract */}
          <BusinessLegalManager
            selectedEntity={selectedEntity}
            initialTab="quotes"
            onShowToast={onShowToast}
            onOpenCustomer360={(id) => setCustomer360Id(id)}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* KD06: HỢP ĐỒNG & ĐƠN HÀNG (GẮN KẾT TRỰC TIẾP VỚI QUẢN LÝ DỰ ÁN & KPI) */}
      {/* =================================================================== */}
      {activeModule === 'KD06' && (
        <div className="space-y-6">
          {/* Quick Bridge from Contract -> Project Management, Role Assignment, Task Breakdown & KPIs (KD07) */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 rounded-2xl border border-indigo-500/40 shadow-md space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-mono text-[10px] font-bold">
                  LIÊN KẾT HỢP ĐỒNG → QUẢN LÝ DỰ ÁN, VAI TRÒ, NHIỆM VỤ &amp; KPI (KD07)
                </span>
                <h4 className="text-sm sm:text-base font-extrabold mt-1">
                  Phân Chia Nhiệm Vụ Thực Hiện, Gắn Vai Trò Cụ Thể &amp; Quản Lý Chỉ Số KPI Ngay Khi Có Hợp Đồng
                </h4>
                <p className="text-slate-300 text-xs mt-0.5">
                  Chọn bất kỳ hợp đồng nào bên dưới để khởi tạo hoặc mở không gian <strong>Quản lý Dự án (KD07)</strong>: theo dõi Lợi nhuận ròng, phân công Vai trò cụ thể cho từng người, giao Nhiệm vụ thực hiện và chấm điểm KPI.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectModule('KD07')}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1.5 shadow-sm transition shrink-0"
              >
                <Truck className="w-4 h-4" />
                Mở Quản Lý Dự Án, Lợi Nhuận &amp; KPI (KD07)
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {entContracts.map((ct) => {
                const linkedProj = entHandovers.find(
                  (h) => h.contractId === ct.id || h.contractCode === ct.code
                );
                const roleCount = linkedProj?.roleAssignments?.length || 0;
                const taskCount = linkedProj?.contractTasks?.length || 0;
                return (
                  <div
                    key={ct.id}
                    className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-700/90 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-indigo-300">{ct.code}</span>
                        <span className="font-mono font-bold text-emerald-400">
                          {ct.value.toLocaleString('vi-VN')} đ
                        </span>
                      </div>
                      <div className="font-bold text-white mt-1 line-clamp-1">{ct.partnerName}</div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {linkedProj ? (
                          <span className="text-emerald-300">
                            ✓ Đã có Dự án <strong>{linkedProj.code}</strong> • {roleCount} vai trò • {taskCount} nhiệm vụ KPI
                          </span>
                        ) : (
                          <span className="text-amber-300">
                            Chưa phân bổ Ban dự án &amp; nhiệm vụ KPI
                          </span>
                        )}
                      </div>
                    </div>

                    <ContractModelPanel contract={ct} onToast={onShowToast} />
                    <ContractStartPanel contract={ct} onToast={onShowToast} />
                    <ContractPlanControl contract={ct} onToast={onShowToast} />
                    <OrderFulfillmentPanel contract={ct} onToast={onShowToast} />

                    <button
                      type="button"
                      onClick={() => handleEnsureProjectFromContract(ct)}
                      className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 transition"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      {linkedProj
                        ? 'Mở Dự Án: Xem Lợi Nhuận, Vai Trò & Giao Việc KPI'
                        : '+ Khởi Tạo Dự Án, Phân Công Vai Trò & Giao Việc KPI'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <BusinessLegalManager
            selectedEntity={selectedEntity}
            initialTab="contracts"
            onShowToast={onShowToast}
            onOpenCustomer360={(id) => setCustomer360Id(id)}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* KD07: QUẢN LÝ DỰ ÁN, THEO DÕI LỢI NHUẬN, PHÂN CÔNG VAI TRÒ & KPI     */}
      {/* =================================================================== */}
      {activeModule === 'KD07' && (() => {
        // Compute portfolio-wide P&L and KPI summary
        const portfolioStats = entHandovers.reduce(
          (acc, hd) => {
            const linkedCt = contracts.find((c) => c.id === hd.contractId || c.code === hd.contractCode);
            const storedFin = hd.financials;
            const isTemplateFin =
              storedFin?.contractValue === 1850000000 && storedFin?.hardwareBomCost === 1020000000;
            const fin = !storedFin || isTemplateFin
              ? {
                  contractValue: linkedCt?.value || storedFin?.contractValue || 0,
                  collectedAmount: linkedCt?.paidAmount || 0,
                  hardwareBomCost: 0,
                  softwareCloudCost: 0,
                  deploymentLaborCost: 0,
                  commissionAndBonusCost: 0,
                  warrantyReserveCost: 0
                }
              : storedFin;
            // Cùng một cách tính với thẻ dự án bên dưới (utils/orderProfit.ts).
            const portfolioProfit = canonicalProfit({
              pnl: pnlForContract(orderPnls, linkedCt?.id || hd.contractId),
              confirmedRevenue: actualRevenueFromPayments(payments, linkedCt?.id || hd.contractId, revenueShareOfReceipts(linkedCt)).actualRevenue,
              estimate: projectEstimate({
                fin,
                explicitBom: hd.bomLines || [],
                catalogBom: bomLinesFromContractItems(linkedCt?.items || [], pricePolicies),
                booked: bookedContractCosts(expenses, hd.contractCode)
              }),
              contractValue: fin.contractValue
            });
            const totalCost = portfolioProfit.cost;
            const netProfit = portfolioProfit.margin;
            const tasks = hd.contractTasks || [];
            const kpiAvg =
              tasks.length > 0
                ? tasks.reduce((s, t) => s + (t.kpiScorePercent || 0), 0) / tasks.length
                : 90;

            acc.totalRevenue += fin.contractValue;
            acc.totalCollected += fin.collectedAmount;
            acc.totalCost += totalCost;
            acc.totalProfit += netProfit;
            acc.totalRoles += (hd.roleAssignments || []).length;
            acc.totalTasks += tasks.length;
            acc.kpiSum += kpiAvg;
            return acc;
          },
          {
            totalRevenue: 0,
            totalCollected: 0,
            totalCost: 0,
            totalProfit: 0,
            totalRoles: 0,
            totalTasks: 0,
            kpiSum: 0
          }
        );

        const portfolioMarginPercent =
          portfolioStats.totalRevenue > 0
            ? ((portfolioStats.totalProfit / portfolioStats.totalRevenue) * 100).toFixed(1)
            : '0.0';
        const portfolioAvgKpi =
          entHandovers.length > 0
            ? Math.round(portfolioStats.kpiSum / entHandovers.length)
            : 95;

        return (
          <div className="space-y-6 text-xs">
            {/* Top Portfolio Summary Banner */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white font-mono text-[11px] font-bold">
                      KD07 • PROJECT P&amp;L, ROLES &amp; CONTRACT KPIs
                    </span>
                    <h3 className="text-base font-extrabold text-slate-900">
                      Quản Lý Dự Án, Theo Dõi Lợi Nhuận Ròng, Phân Công Vai Trò &amp; Giao Nhiệm Vụ Hợp Đồng Gắn Với KPI
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Khi có hợp đồng/dự án: kiểm soát chặt chẽ Doanh thu – Giá vốn BOM – Chi phí triển khai – Lợi nhuận ròng, phân công vai trò cụ thể cho từng nhân sự, chia nhỏ nhiệm vụ thực hiện và đánh giá chỉ số KPI liên quan.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectModule('KD06')}
                    className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl font-bold flex items-center gap-1.5"
                  >
                    <CheckSquare className="w-4 h-4" /> Mở Hợp Đồng Nguồn (KD06)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectModule('13_TRIEN_KHAI_DA')}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center gap-1.5"
                  >
                    <Truck className="w-4 h-4 text-teal-400" /> Mở Phân Hệ 13 (Triển Khai Kỹ Thuật)
                  </button>
                </div>
              </div>

              {/* 4 Executive Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                    Tổng Giá Trị Hợp Đồng Dự Án
                  </span>
                  <div className="text-lg font-mono font-black text-white">
                    {portfolioStats.totalRevenue.toLocaleString('vi-VN')} đ
                  </div>
                  <div className="text-[11px] text-emerald-400 font-semibold">
                    Đã thu về: {portfolioStats.totalCollected.toLocaleString('vi-VN')} đ ({entHandovers.length} dự án)
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                    Lợi Nhuận Ròng Dự Án &amp; Tỷ Suất LN
                  </span>
                  {canViewCostAndProfit ? (
                    <>
                      <div className="text-lg font-mono font-black text-emerald-900">
                        +{portfolioStats.totalProfit.toLocaleString('vi-VN')} đ
                      </div>
                      <div className="text-[11px] text-emerald-700 font-bold">
                        Biên lợi nhuận ròng TB: {portfolioMarginPercent}% (Tổng chi phí: {portfolioStats.totalCost.toLocaleString('vi-VN')} đ)
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-bold text-amber-800 flex items-center gap-1 pt-1">
                        <Lock className="w-4 h-4" /> Bảo mật theo phân quyền RBAC
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Chỉ Ban Giám đốc &amp; Tài chính được xem chi tiết lãi ròng &amp; giá vốn BOM
                      </div>
                    </>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                    Nhân Sự &amp; Phân Công Vai Trò Dự Án
                  </span>
                  <div className="text-lg font-mono font-black text-indigo-950">
                    {portfolioStats.totalRoles} vị trí vai trò
                  </div>
                  <div className="text-[11px] text-indigo-700 font-semibold">
                    Gắn trách nhiệm rõ ràng: PM, AM, Solution Architect, QA/QC, Đội trưởng thi công
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    Nhiệm Vụ Hợp Đồng &amp; Chỉ Số KPI
                  </span>
                  <div className="text-lg font-mono font-black text-amber-950">
                    {portfolioStats.totalTasks} nhiệm vụ • KPI TB: {portfolioAvgKpi}%
                  </div>
                  <div className="text-[11px] text-amber-800 font-semibold">
                    Mỗi nhiệm vụ hợp đồng đều gắn Trọng số % &amp; Điểm hoàn thành KPI cá nhân
                  </div>
                </div>
              </div>

              {/* Create New Project from Contract Form */}
              <form
                onSubmit={handleCreateHandover}
                className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3"
              >
                <div className="font-bold text-slate-900 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-indigo-600" />
                  Khởi Tạo Dự Án Mới Từ Hợp Đồng (Tự Động Thiết Lập Bảng Theo Dõi Lợi Nhuận, Phân Công Vai Trò &amp; Nhiệm Vụ KPI)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  <select
                    value={hdContractId}
                    onChange={(e) => setHdContractId(e.target.value)}
                    className="p-2.5 bg-white border border-slate-300 rounded-xl font-semibold"
                  >
                    {entContracts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.partnerName} ({c.value.toLocaleString('vi-VN')} đ)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={hdProjectName}
                    onChange={(e) => setHdProjectName(e.target.value)}
                    placeholder="Tên dự án (VD: Dự án 1.500 xe C8i GĐ2)..."
                    className="p-2.5 bg-white border border-slate-300 rounded-xl"
                  />
                  <input
                    type="text"
                    value={hdTechLead}
                    onChange={(e) => setHdTechLead(e.target.value)}
                    placeholder="Quản lý dự án (PM) chủ trì..."
                    className="p-2.5 bg-white border border-slate-300 rounded-xl"
                  />
                  <input
                    type="text"
                    value={hdScopeIn}
                    onChange={(e) => setHdScopeIn(e.target.value)}
                    placeholder="Phạm vi công việc trong hợp đồng..."
                    className="p-2.5 bg-white border border-slate-300 rounded-xl"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Plus className="w-4 h-4" /> Khởi Tạo Dự Án &amp; Giao KPI
                  </button>
                </div>
              </form>
            </div>

            {/* Project Management Cards */}
            <div className="space-y-6">
              {entHandovers.map((hd) => {
                const linkedCt = contracts.find((c) => c.id === hd.contractId || c.code === hd.contractCode);
                const storedFin = hd.financials;
                const isTemplateFin =
                  storedFin?.contractValue === 1850000000 && storedFin?.hardwareBomCost === 1020000000;
                const fin = !storedFin || isTemplateFin
                  ? {
                      contractValue: linkedCt?.value || storedFin?.contractValue || 0,
                      collectedAmount: linkedCt?.paidAmount || 0,
                      hardwareBomCost: 0,
                      softwareCloudCost: 0,
                      deploymentLaborCost: 0,
                      commissionAndBonusCost: 0,
                      warrantyReserveCost: 0
                    }
                  : storedFin;
                const projectEst = projectEstimate({
                  fin,
                  explicitBom: hd.bomLines || [],
                  catalogBom: bomLinesFromContractItems(linkedCt?.items || [], pricePolicies),
                  booked: bookedContractCosts(expenses, hd.contractCode)
                });
                const { bomLines, costReady, bomValue, projectExpenseTotal } = projectEst;
                const profit = canonicalProfit({
                  pnl: pnlForContract(orderPnls, linkedCt?.id || hd.contractId),
                  confirmedRevenue: actualRevenueFromPayments(payments, linkedCt?.id || hd.contractId, revenueShareOfReceipts(linkedCt)).actualRevenue,
                  estimate: projectEst,
                  contractValue: fin.contractValue
                });
                const profitReady = profit.basis !== 'NOT_READY';
                const netProfit = profit.margin;
                const profitMargin = profit.marginPercent;
                const roles = hd.roleAssignments || [];
                const tasks = hd.contractTasks || [];
                const completedTasksCount = tasks.filter((t) => t.status === 'COMPLETED').length;
                const weightedKpiScore =
                  tasks.length > 0
                    ? Math.round(
                        tasks.reduce(
                          (sum, t) => sum + (t.kpiScorePercent || 0) * ((t.kpiWeightPercent || 20) / 100),
                          0
                        ) /
                          Math.max(
                            1,
                            tasks.reduce((sum, t) => sum + (t.kpiWeightPercent || 20), 0) / 100
                          )
                      )
                    : 100;

                const roleDraft = roleFormByProject[hd.id] || {
                  personName: '',
                  department: 'Khối Kỹ thuật & Dự án',
                  roleTitle: 'HARDWARE_ENGINEER' as ERPProjectRoleTitle,
                  responsibility: '',
                  allocationPercent: 80,
                  bonusWeightPercent: 15
                };

                const taskDraft = taskFormByProject[hd.id] || {
                  title: '',
                  assigneeName: roles[0]?.personName || hd.techLead || 'KS. Trần Đức Minh',
                  roleLabel: roles[0]?.roleLabel || 'Quản lý Dự án (PM)',
                  dueDate: vietnamDate(14),
                  kpiMetricName: '',
                  kpiTargetValue: 'Đạt 100% khối lượng & đúng hạn',
                  kpiActualValue: 'Đang triển khai thực hiện',
                  kpiWeightPercent: 25,
                  kpiScorePercent: 85
                };

                return (
                  <div
                    key={hd.id}
                    className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6"
                  >
                    {/* Project Header */}
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-mono font-bold text-xs">
                            {hd.projectCode || hd.code}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 font-mono text-xs font-bold">
                            Hợp đồng: {hd.contractCode}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                            {viLabel(hd.status)}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                            Điểm KPI Dự án: {weightedKpiScore}%
                          </span>
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-base pt-1">
                          {hd.projectName || `Dự án Triển khai Hợp đồng ${hd.contractCode} — ${hd.customerName}`}
                        </h4>
                        <div className="text-slate-600 flex flex-wrap items-center gap-4 text-xs">
                          <span>
                            Khách hàng: <strong className="text-slate-900">{hd.customerName}</strong>
                          </span>
                          <span>
                            Chủ trì KD (AM): <strong className="text-slate-900">{hd.salesOwner}</strong>
                          </span>
                          <span>
                            Quản lý Dự án (PM):{' '}
                            <strong className="text-indigo-700">{hd.techLead || hd.techManager}</strong>
                          </span>
                          {hd.deadlineDate && (
                            <span>
                              Hạn hoàn thành: <strong className="font-mono text-slate-900">{hd.deadlineDate}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canViewCostAndProfit && (
                          <button
                            type="button"
                            onClick={() =>
                              editingFinanceProjectId === hd.id
                                ? setEditingFinanceProjectId(null)
                                : handleOpenEditProjectFinance(hd)
                            }
                            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1.5 border border-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                            {editingFinanceProjectId === hd.id
                              ? 'Đóng Bảng Sửa Chi Phí'
                              : 'Điều Chỉnh Chi Phí & Lợi Nhuận'}
                          </button>
                        )}

                        {hd.warrantyActivated ? (
                          <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> Đã kích hoạt Bảo hành (KD11)
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await upsertDeploymentHandover({
                                ...hd,
                                status: 'ACCEPTED',
                                warrantyActivated: true,
                                updatedAt: new Date().toISOString()
                              });
                              onShowToast(
                                `Đã nghiệm thu dự án ${hd.code} và kích hoạt bảo hành điện tử sang KD11!`,
                                'success'
                              );
                            }}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold"
                          >
                            Nghiệm Thu Dự Án &amp; Kích Hoạt Bảo Hành
                          </button>
                        )}
                      </div>
                    </div>

                    {/* ============================================================= */}
                    {/* 1. BẢNG THEO DÕI DOANH THU, CHI PHÍ & LỢI NHUẬN DỰ ÁN (P&L)   */}
                    {/* ============================================================= */}
                    <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-xs uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                          <DollarSign className="w-4 h-4" />
                          1. Quản Trị Tài Chính &amp; Theo Dõi Lợi Nhuận Dự Án (Project P&amp;L)
                        </div>
                        <span className="text-[11px] text-slate-300">
                          Tiền thực thu:{' '}
                          <strong className="font-mono text-white">
                            {fin.collectedAmount.toLocaleString('vi-VN')} đ
                          </strong>{' '}
                          /{' '}
                          <span className="font-mono">
                            {fin.contractValue.toLocaleString('vi-VN')} đ
                          </span>{' '}
                          ({Math.round((fin.collectedAmount / Math.max(1, fin.contractValue)) * 100)}%)
                        </span>
                      </div>

                      {canViewCostAndProfit ? (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                            <div className="p-3 rounded-xl bg-slate-800/90 border border-slate-700">
                              <div className="text-[10px] text-slate-400">Doanh thu Hợp đồng</div>
                              <div className="font-mono font-bold text-sm text-white mt-0.5">
                                {fin.contractValue.toLocaleString('vi-VN')} đ
                              </div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-800/90 border border-slate-700">
                              <div className="text-[10px] text-slate-400">Giá vốn Phần cứng (BOM)</div>
                              <div className="font-mono font-bold text-sm text-amber-300 mt-0.5">
                                {costReady ? `${bomValue.toLocaleString('vi-VN')} đ` : 'Chưa nhập giá vốn'}
                              </div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-800/90 border border-slate-700">
                              <div className="text-[10px] text-slate-400">Phần mềm / Cloud / SIM</div>
                              <div className="font-mono font-bold text-sm text-sky-300 mt-0.5">
                                {fin.softwareCloudCost.toLocaleString('vi-VN')} đ
                              </div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-800/90 border border-slate-700">
                              <div className="text-[10px] text-slate-400">Chi phí Triển khai &amp; Lắp đặt</div>
                              <div className="font-mono font-bold text-sm text-purple-300 mt-0.5">
                                {fin.deploymentLaborCost.toLocaleString('vi-VN')} đ
                              </div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-800/90 border border-slate-700">
                              <div className="text-[10px] text-slate-400">Thưởng KPI, Hoa hồng &amp; BH</div>
                              <div className="font-mono font-bold text-sm text-rose-300 mt-0.5">
                                {(fin.commissionAndBonusCost + fin.warrantyReserveCost).toLocaleString('vi-VN')} đ
                              </div>
                            </div>
                            <div className="p-3 rounded-xl bg-emerald-950/90 border border-emerald-500/50">
                              <div className="text-[10px] text-emerald-300 font-bold">
                                {profitReady ? `LỢI NHUẬN RÒNG (${profitMargin}%)` : 'LỢI NHUẬN RÒNG'}
                              </div>
                              <div className="font-mono font-black text-sm text-emerald-400 mt-0.5">
                                {profitReady ? `${netProfit.toLocaleString('vi-VN')} đ` : 'Chưa nhập giá vốn'}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="text-[11px] text-slate-300">
                              Giá vốn lấy từ danh mục sản phẩm lúc lập dự án. Chi phí phiếu chi đã duyệt của hợp đồng:{' '}
                              <strong className="text-white">{projectExpenseTotal.toLocaleString('vi-VN')} đ</strong>.
                              {!costReady && ' Có hạng mục chưa có giá vốn — lợi nhuận chưa được tính.'}
                              {' '}Lợi nhuận: <strong className="text-white">{PROFIT_BASIS_LABELS[profit.basis]}</strong>
                              {profit.rdCost > 0 ? ` · Chi phí R&D (TK 242): ${profit.rdCost.toLocaleString('vi-VN')} đ` : ''}.
                            </div>
                            {bomLines.map((line) => (
                              <div key={line.id} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center text-[11px]">
                                <div className="sm:col-span-2 text-slate-200">
                                  {line.quantity} {line.unit} {line.description}
                                </div>
                                <div className="text-slate-400">
                                  {line.costSource === 'MANUAL' ? 'Sửa tay' : line.costSource === 'CATALOG' ? 'Danh mục' : 'Chưa nhập giá vốn'}
                                </div>
                                <input
                                  type="number"
                                  value={line.unitCost ?? ''}
                                  placeholder="Giá vốn / đơn vị"
                                  onChange={async (event) => {
                                    const nextCost = Number(event.target.value);
                                    const nextLines = bomLines.map((entry) =>
                                      entry.id === line.id
                                        ? {
                                            ...entry,
                                            unitCost: Number.isFinite(nextCost) && nextCost > 0 ? nextCost : null,
                                            costSource: Number.isFinite(nextCost) && nextCost > 0 ? 'MANUAL' as const : 'MISSING' as const
                                          }
                                        : entry
                                    );
                                    const nextReady = bomIsComplete(nextLines);
                                    await upsertDeploymentHandover({
                                      ...hd,
                                      bomLines: nextLines,
                                      financials: {
                                        ...fin,
                                        hardwareBomCost: nextReady ? bomTotal(nextLines) : 0
                                      },
                                      updatedAt: new Date().toISOString()
                                    });
                                  }}
                                  className="sm:col-span-2 p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                />
                              </div>
                            ))}
                          </div>

                          {/* Inline P&L Editor */}
                          {editingFinanceProjectId === hd.id && (
                            <div className="p-4 rounded-xl bg-slate-950 border border-indigo-500/50 space-y-3">
                              <div className="font-bold text-indigo-300 text-xs">
                                Cập nhật Chi phí &amp; Doanh thu Dự án {hd.code}
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-[11px]">
                                <div>
                                  <label className="block text-slate-400 mb-1">Giá trị HĐ (VNĐ)</label>
                                  <input
                                    type="number"
                                    value={finEditDraft.contractValue}
                                    onChange={(e) =>
                                      setFinEditDraft((p) => ({ ...p, contractValue: Number(e.target.value) }))
                                    }
                                    className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-400 mb-1">Đã thu (VNĐ)</label>
                                  <input
                                    type="number"
                                    value={finEditDraft.collectedAmount}
                                    onChange={(e) =>
                                      setFinEditDraft((p) => ({ ...p, collectedAmount: Number(e.target.value) }))
                                    }
                                    className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-400 mb-1">Giá vốn BOM</label>
                                  <input
                                    type="number"
                                    value={finEditDraft.hardwareBomCost}
                                    onChange={(e) =>
                                      setFinEditDraft((p) => ({ ...p, hardwareBomCost: Number(e.target.value) }))
                                    }
                                    className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-400 mb-1">Cloud / Phần mềm</label>
                                  <input
                                    type="number"
                                    value={finEditDraft.softwareCloudCost}
                                    onChange={(e) =>
                                      setFinEditDraft((p) => ({ ...p, softwareCloudCost: Number(e.target.value) }))
                                    }
                                    className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-400 mb-1">Nhân công Triển khai</label>
                                  <input
                                    type="number"
                                    value={finEditDraft.deploymentLaborCost}
                                    onChange={(e) =>
                                      setFinEditDraft((p) => ({
                                        ...p,
                                        deploymentLaborCost: Number(e.target.value)
                                      }))
                                    }
                                    className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-400 mb-1">Thưởng KPI &amp; HH</label>
                                  <input
                                    type="number"
                                    value={finEditDraft.commissionAndBonusCost}
                                    onChange={(e) =>
                                      setFinEditDraft((p) => ({
                                        ...p,
                                        commissionAndBonusCost: Number(e.target.value)
                                      }))
                                    }
                                    className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-400 mb-1">Dự phòng Bảo hành</label>
                                  <input
                                    type="number"
                                    value={finEditDraft.warrantyReserveCost}
                                    onChange={(e) =>
                                      setFinEditDraft((p) => ({
                                        ...p,
                                        warrantyReserveCost: Number(e.target.value)
                                      }))
                                    }
                                    className="w-full p-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                                  />
                                </div>
                              </div>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingFinanceProjectId(null)}
                                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-semibold"
                                >
                                  Hủy
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveProjectFinance(hd)}
                                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black"
                                >
                                  Lưu Bảng Lợi Nhuận Dự Án
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-amber-300 text-xs flex items-center gap-2">
                          <Lock className="w-4 h-4" /> Chi tiết Giá vốn BOM và Lợi nhuận ròng dự án được ẩn theo phân quyền RBAC.
                        </div>
                      )}
                    </div>

                    {/* ============================================================= */}
                    {/* 2. PHÂN CÔNG VAI TRÒ CỤ THỂ CHO TỪNG NGƯỜI TRONG BAN DỰ ÁN    */}
                    {/* ============================================================= */}
                    <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200/80 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h5 className="font-extrabold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-2">
                            <Users className="w-4 h-4 text-indigo-600" />
                            2. Phân Công Vai Trò Cụ Thể Cho Từng Người Trong Dự Án ({roles.length} nhân sự)
                          </h5>
                          <p className="text-[11px] text-slate-500">
                            Xác định rõ ai làm Giám đốc DA, Quản lý dự án (PM), Chủ trì Hợp đồng (AM), Kiến trúc sư giải pháp, Kỹ sư QA/QC và tỷ trọng thưởng KPI dự án.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                        {roles.map((r) => (
                          <div
                            key={r.id}
                            className="p-3.5 bg-white rounded-xl border border-indigo-200 shadow-2xs flex flex-col justify-between space-y-2"
                          >
                            <div className="space-y-1">
                              <div className="flex items-start justify-between gap-1">
                                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[10px]">
                                  {r.roleLabel}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveProjectRole(hd, r.id)}
                                  title="Gỡ vai trò"
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="font-extrabold text-slate-900 text-xs pt-0.5">
                                {r.personName}
                              </div>
                              <div className="text-[10px] text-slate-500 font-semibold">{r.department}</div>
                              <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                                {r.responsibility}
                              </p>
                            </div>
                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] font-mono font-bold">
                              <span className="text-slate-600">Tham gia: {r.allocationPercent}%</span>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Trọng số thưởng: {r.bonusWeightPercent}%
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Add New Person & Role Form */}
                      <div className="p-3 bg-white rounded-xl border border-indigo-200/90 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-center">
                        <input
                          type="text"
                          value={roleDraft.personName}
                          onChange={(e) =>
                            setRoleFormByProject((prev) => ({
                              ...prev,
                              [hd.id]: { ...roleDraft, personName: e.target.value }
                            }))
                          }
                          placeholder="Họ tên nhân sự (VD: KS. Đỗ Văn B)..."
                          className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                        />
                        <select
                          value={roleDraft.roleTitle}
                          onChange={(e) =>
                            setRoleFormByProject((prev) => ({
                              ...prev,
                              [hd.id]: {
                                ...roleDraft,
                                roleTitle: e.target.value as ERPProjectRoleTitle
                              }
                            }))
                          }
                          className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold"
                        >
                          {(Object.keys(ROLE_TITLE_LABELS) as ERPProjectRoleTitle[]).map((key) => (
                            <option key={key} value={key}>
                              {ROLE_TITLE_LABELS[key]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={roleDraft.department}
                          onChange={(e) =>
                            setRoleFormByProject((prev) => ({
                              ...prev,
                              [hd.id]: { ...roleDraft, department: e.target.value }
                            }))
                          }
                          placeholder="Phòng ban / Bộ phận..."
                          className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                        />
                        <input
                          type="text"
                          value={roleDraft.responsibility}
                          onChange={(e) =>
                            setRoleFormByProject((prev) => ({
                              ...prev,
                              [hd.id]: { ...roleDraft, responsibility: e.target.value }
                            }))
                          }
                          placeholder="Trách nhiệm cụ thể trong dự án..."
                          className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs lg:col-span-2"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddProjectRole(hd)}
                          className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Gắn Vai Trò
                        </button>
                      </div>
                    </div>

                    {/* ============================================================= */}
                    {/* 3. PHÂN CHIA NHIỆM VỤ TỪ HỢP ĐỒNG & QUẢN LÝ CHỈ SỐ KPI LIÊN QUAN */}
                    {/* ============================================================= */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h5 className="font-extrabold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-2">
                            <Award className="w-4 h-4 text-amber-600" />
                            3. Phân Chia Nhiệm Vụ Thực Hiện Theo Hợp Đồng, Gắn Vai Trò &amp; Quản Lý Chỉ Số KPI ({completedTasksCount}/{tasks.length} hoàn thành • Điểm KPI: {weightedKpiScore}%)
                          </h5>
                          <p className="text-[11px] text-slate-500">
                            Mỗi đầu việc từ hợp đồng được giao đích danh cho người thực hiện kèm vai trò, chỉ số đo lường KPI, mục tiêu, kết quả thực tế và điểm KPI đạt được.
                          </p>
                        </div>
                      </div>

                      <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] border-b border-slate-200">
                            <tr>
                              <th className="p-3">Mã &amp; Nhiệm Vụ Thực Hiện Từ Hợp Đồng</th>
                              <th className="p-3">Người Thực Hiện &amp; Vai Trò</th>
                              <th className="p-3">Chỉ Số KPI Liên Quan &amp; Mục Tiêu</th>
                              <th className="p-3">Kết Quả Thực Tế &amp; Điểm KPI</th>
                              <th className="p-3">Tiến Độ / Trạng Thái</th>
                              <th className="p-3 text-right">Cập Nhật Nhanh</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {tasks.map((t) => (
                              <tr key={t.id} className="hover:bg-slate-50/80">
                                <td className="p-3">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-bold text-indigo-700 text-[11px]">
                                      {t.taskCode}
                                    </span>
                                    <span className="text-[10px] text-slate-500 font-mono">
                                      Hạn: {t.dueDate}
                                    </span>
                                  </div>
                                  <div className="font-bold text-slate-900 mt-0.5">{t.title}</div>
                                  {t.deliverableNote && (
                                    <div className="text-[10px] text-slate-500 mt-0.5">
                                      Sản phẩm bàn giao: {t.deliverableNote}
                                    </div>
                                  )}
                                </td>
                                <td className="p-3">
                                  <div className="font-bold text-slate-900">{t.assigneeName}</div>
                                  <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                                    {t.roleLabel}
                                  </span>
                                </td>
                                <td className="p-3">
                                  <div className="font-bold text-slate-800">{t.kpiMetricName}</div>
                                  <div className="text-[11px] text-slate-600 mt-0.5">
                                    Mục tiêu: <strong>{t.kpiTargetValue}</strong>
                                  </div>
                                  <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[10px] font-bold">
                                    Trọng số KPI: {t.kpiWeightPercent}%
                                  </span>
                                </td>
                                <td className="p-3">
                                  <div className="text-slate-800 font-medium">{t.kpiActualValue}</div>
                                  <div className="mt-1 flex items-center gap-2">
                                    <span
                                      className={`px-2 py-0.5 rounded font-mono text-[11px] font-extrabold ${
                                        t.kpiScorePercent >= 95
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : t.kpiScorePercent >= 80
                                          ? 'bg-blue-100 text-blue-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      Điểm KPI: {t.kpiScorePercent}%
                                    </span>
                                  </div>
                                </td>
                                <td className="p-3">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      t.status === 'COMPLETED'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : t.status === 'IN_PROGRESS'
                                        ? 'bg-blue-100 text-blue-800'
                                        : t.status === 'OVERDUE'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {t.status === 'COMPLETED'
                                      ? 'HOÀN THÀNH'
                                      : t.status === 'IN_PROGRESS'
                                      ? 'ĐANG THỰC HIỆN'
                                      : t.status === 'OVERDUE'
                                      ? 'QUÁ HẠN'
                                      : 'CHỜ THỰC HIỆN'}
                                  </span>
                                  <div className="w-28 bg-slate-200 h-1.5 rounded-full overflow-hidden mt-1.5">
                                    <div
                                      className="bg-emerald-600 h-full rounded-full"
                                      style={{ width: `${Math.min(100, t.progressPercent)}%` }}
                                    />
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                    Tiến độ: {t.progressPercent}%
                                  </div>
                                </td>
                                <td className="p-3 text-right">
                                  <div className="flex flex-col items-end gap-1">
                                    {t.status !== 'COMPLETED' ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateProjectTaskStatus(
                                            hd,
                                            t.id,
                                            'COMPLETED',
                                            100,
                                            100,
                                            'Hoàn thành 100% đạt chuẩn nghiệm thu KPI'
                                          )
                                        }
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px]"
                                      >
                                        ✓ Chốt Hoàn Thành (KPI 100%)
                                      </button>
                                    ) : (
                                      <span className="text-[10px] font-bold text-emerald-700">
                                        ✓ Đã nghiệm thu KPI
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPendingDelete({
                                          kind: 'task',
                                          handover: hd,
                                          taskId: t.id,
                                          taskTitle: t.title
                                        })
                                      }
                                      className="text-[10px] text-slate-400 hover:text-rose-600"
                                    >
                                      Xóa nhiệm vụ
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Form to Assign New Contract Task & KPI */}
                      <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-2.5">
                        <div className="font-bold text-slate-800 text-xs">
                          + Giao Nhiệm Vụ Cụ Thể Mới Từ Hợp Đồng {hd.contractCode} &amp; Gắn Chỉ Số KPI
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                          <input
                            type="text"
                            value={taskDraft.title}
                            onChange={(e) =>
                              setTaskFormByProject((prev) => ({
                                ...prev,
                                [hd.id]: { ...taskDraft, title: e.target.value }
                              }))
                            }
                            placeholder="Tên nhiệm vụ cần thực hiện..."
                            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs lg:col-span-2"
                          />
                          <select
                            value={taskDraft.assigneeName}
                            onChange={(e) => {
                              const picked = roles.find((r) => r.personName === e.target.value);
                              setTaskFormByProject((prev) => ({
                                ...prev,
                                [hd.id]: {
                                  ...taskDraft,
                                  assigneeName: e.target.value,
                                  roleLabel: picked?.roleLabel || taskDraft.roleLabel
                                }
                              }));
                            }}
                            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold"
                          >
                            {roles.map((r) => (
                              <option key={r.id} value={r.personName}>
                                {r.personName} ({r.roleLabel})
                              </option>
                            ))}
                            <option value="KS. Trần Đức Minh">KS. Trần Đức Minh (PM)</option>
                            <option value="Nguyễn Văn Hải (TP Kinh doanh)">
                              Nguyễn Văn Hải (TP Kinh doanh)
                            </option>
                          </select>
                          <input
                            type="text"
                            value={taskDraft.kpiMetricName}
                            onChange={(e) =>
                              setTaskFormByProject((prev) => ({
                                ...prev,
                                [hd.id]: { ...taskDraft, kpiMetricName: e.target.value }
                              }))
                            }
                            placeholder="Chỉ số KPI (VD: Tỷ lệ lắp đặt đúng hạn)..."
                            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                          />
                          <input
                            type="text"
                            value={taskDraft.kpiTargetValue}
                            onChange={(e) =>
                              setTaskFormByProject((prev) => ({
                                ...prev,
                                [hd.id]: { ...taskDraft, kpiTargetValue: e.target.value }
                              }))
                            }
                            placeholder="Mục tiêu KPI (VD: >= 99.5%)..."
                            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddProjectContractTask(hd)}
                            className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Giao Nhiệm Vụ &amp; KPI
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* ============================================================= */}
                    {/* 4. PHẠM VI IN/OUT-OF-SCOPE & CÁC MỐC BÀN GIAO NGHIỆM THU      */}
                    {/* ============================================================= */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <strong className="text-slate-800 block mb-1">Cam kết kỹ thuật &amp; SLA:</strong>
                        <p className="text-slate-600">{hd.committedFeatures}</p>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <strong className="text-emerald-800 block mb-1">Phạm vi bao gồm (In-Scope):</strong>
                        <p className="text-slate-600">{hd.includedScope || hd.scopeIncluded}</p>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <strong className="text-rose-800 block mb-1">Phạm vi loại trừ (Out-of-Scope):</strong>
                        <p className="text-slate-600">{hd.excludedScope || hd.scopeExcluded}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {hd.milestones.map((ms) => (
                        <div
                          key={ms.id}
                          className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{ms.name}</div>
                            <div className="text-[10px] text-slate-500">
                              Hạn: {ms.dueDate} • {ms.owner}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              ms.status === 'DONE'
                                ? 'bg-emerald-100 text-emerald-800'
                                : ms.status === 'IN_PROGRESS'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {viLabel(ms.status)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* KD08: THANH TOÁN & CÔNG NỢ BÁN HÀNG (PHÂN TÁCH KẾ TOÁN XÁC NHẬN)     */}
      {/* =================================================================== */}
      {activeModule === 'KD08' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                KD08 — Đề Nghị Thanh Toán, Xuất Hóa Đơn VAT & Đối Soát Công Nợ Phải Thu
              </h3>
              <p className="text-xs text-slate-500">
                Nguyên tắc kiểm soát nội bộ: Kinh doanh phát hành đề nghị; Kế toán viên ghi nhận chờ xác nhận; <strong>chỉ Kế toán trưởng, Ban Giám đốc hoặc quản trị viên</strong> xác nhận tiền về hoặc từ chối kèm lý do.
              </p>
            </div>
            <button
              onClick={() => onSelectModule('15_TAI_CHINH')}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold flex items-center gap-1.5"
            >
              <Banknote className="w-4 h-4" /> Mở Phân Hệ 15 (Tài Chính & Sổ Quỹ)
            </button>
          </div>

          <ReceivableReminderBanner selectedEntity={selectedEntity} />

          {/* Create Payment Request Form */}
          <DraftRestoreNotice
            visible={!!paymentDraft.savedDraft && !unconfirmedPay && !paySaving}
            onDismiss={paymentDraft.dismissDraft}
            onRestore={() => {
              const saved = paymentDraft.savedDraft;
              if (!saved) return;
              if (typeof saved.payContractId === 'string') setPayContractId(saved.payContractId);
              if (typeof saved.payMilestone === 'string') setPayMilestone(saved.payMilestone);
              if (typeof saved.payDueDate === 'string') setPayDueDate(saved.payDueDate);
              if (typeof saved.payAmount === 'number' || saved.payAmount === '') setPayAmount(saved.payAmount);
              paymentDraft.dismissDraft();
            }}
          />
          <form
            onSubmit={handleCreatePaymentRequestKD08}
            className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
          >
            <fieldset disabled={paySaving || Boolean(unconfirmedPay)} className="contents">
            <select
              value={payRequestId}
              onChange={(e) => {
                const nextId = e.target.value;
                setPayRequestId(nextId);
                const owner = entContracts.find((c) =>
                  (c.paymentRequests || []).some((pr) => pr.id === nextId)
                );
                const pr = owner?.paymentRequests?.find((item) => item.id === nextId);
                if (owner && pr) {
                  setPayContractId(owner.id);
                  setPayAmount(pr.requestedAmount);
                  setPayMilestone(pr.milestoneName);
                  setPayDueDate(normalizeViDueDate(pr.dueDate) || pr.dueDate);
                }
              }}
              className="p-2 bg-white border border-slate-300 rounded-lg font-semibold"
            >
              <option value="">Phiếu thu không gắn ĐNTT (KD06)</option>
              {entContracts.flatMap((c) =>
                (c.paymentRequests || [])
                  .filter((pr) => pr.status !== 'PAID')
                  .map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.code} — {c.partnerName} ({pr.requestedAmount.toLocaleString('vi-VN')} đ)
                    </option>
                  ))
              )}
            </select>
            <select
              value={payContractId}
              onChange={(e) => setPayContractId(e.target.value)}
              required
              className="p-2 bg-white border border-slate-300 rounded-lg font-semibold"
            >
              <option value="">Chọn hợp đồng</option>
              {entContracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.partnerName}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={payMilestone}
              onChange={(e) => setPayMilestone(e.target.value)}
              placeholder="Đợt thanh toán (VD: Đợt 2 - 50%)"
              required
              className="p-2 bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={1}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Số tiền đề nghị thu (VNĐ)"
              required
              className="p-2 bg-white border border-slate-300 rounded-lg font-mono"
            />
            <input
              type="text"
              value={payDueDate}
              onChange={(e) => setPayDueDate(e.target.value)}
              placeholder="Hạn thanh toán (DD/MM/YYYY)"
              required
              className="p-2 bg-white border border-slate-300 rounded-lg font-mono"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tạo Đề Nghị Thu Tiền
            </button>
            </fieldset>
          </form>
          {unconfirmedPay && (
            <UnconfirmedSaveNotice
              message={unconfirmedPay.message}
              busy={paySaving}
              onRetry={() => void savePay(unconfirmedPay.payment, true)}
              onCheck={() => void checkPay(unconfirmedPay.payment)}
            />
          )}

          {/* Payments & AR Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
                <tr>
                  <th className="p-3">Mã Chứng Từ / HĐ</th>
                  <th className="p-3">Khách Hàng & Đợt Thanh Toán</th>
                  <th className="p-3 text-right">Số Tiền</th>
                  <th className="p-3">Hóa Đơn VAT & Hạn TT</th>
                  <th className="p-3">Trạng Thái Đối Soát</th>
                  <th className="p-3 text-right">Xác Nhận Thực Thu (Kế Toán)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {entPayments.map((pay) => {
                  const isConfirmed = isConfirmedReceipt(pay);
                  const isRejected = pay.accountingStatus === 'REJECTED' || pay.status === 'REJECTED';
                  return (
                    <tr key={pay.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono whitespace-nowrap">
                        <div className="font-bold text-indigo-700">{pay.code}</div>
                        <div className="text-[11px] text-slate-500">{pay.contractCode}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{pay.partnerName}</div>
                        <div className="text-[11px] text-slate-600">
                          {pay.paymentRequestCode
                            ? `Theo đề nghị ${pay.paymentRequestCode}`
                            : pay.milestone}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {isConfirmed ? 'Kế toán đã xác nhận thực thu' : pay.note}
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {pay.paymentType === 'REFUND' && <div className="font-sans text-[11px] text-red-700">Hoàn tiền cho khách</div>}
                        {pay.paymentType === 'REFUND' ? '-' : ''}
                        {(pay.amount || 0).toLocaleString('vi-VN')} đ
                      </td>
                      <td className="p-3 font-mono text-[11px] align-top">
                        <div>
                          HĐ VAT:{' '}
                          {pay.invoiceNumber?.trim() ? pay.invoiceNumber : 'Chưa có số hóa đơn'}
                        </div>
                        {isGeneratedInvoiceNumber(pay.invoiceNumber) && (
                          <div className="mt-1 max-w-[220px] whitespace-normal rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold leading-snug text-amber-900">
                            Số tự sinh, cần nhập số hóa đơn thật
                          </div>
                        )}
                        {pay.invoiceDate?.trim() && (
                          <div className="text-slate-500">Ngày HĐ: {pay.invoiceDate}</div>
                        )}
                        <div className="text-slate-500">Hạn: {pay.dueDate || pay.date}</div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            isConfirmed
                              ? 'bg-emerald-100 text-emerald-800'
                              : pay.status === 'OVERDUE'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isConfirmed
                            ? '✓ Kế toán trưởng đã xác nhận tiền về'
                            : isRejected
                            ? 'Từ chối'
                            : pay.status === 'OVERDUE'
                            ? 'Quá hạn thanh toán'
                            : 'Chờ Kế toán trưởng xác nhận'}
                        </span>
                        {(pay.confirmedByAccounting || pay.confirmedByAccountant) && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Bởi: {pay.confirmedByAccounting || pay.confirmedByAccountant} ({pay.confirmedAt})
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right align-top">
                        {canConfirmAccountingCash ? (
                          <div className="ml-auto w-[260px] space-y-1.5 text-left">
                            <label className="block text-[10px] font-semibold leading-snug text-slate-700">
                              Số hóa đơn điện tử (phát hành bên MISA/nhà cung cấp HĐĐT)
                            </label>
                            <input
                              type="text"
                              value={invoiceDraftFor(pay).number}
                              onChange={(e) => patchInvoiceDraft(pay, { number: e.target.value })}
                              placeholder="Nhập số hóa đơn thật"
                              className="w-full rounded-lg border border-slate-300 bg-white p-1.5 font-mono text-[11px]"
                            />
                            <label className="block text-[10px] font-semibold text-slate-700">
                              Ngày hóa đơn
                            </label>
                            <input
                              type="text"
                              value={invoiceDraftFor(pay).date}
                              onChange={(e) => patchInvoiceDraft(pay, { date: e.target.value })}
                              placeholder="DD/MM/YYYY"
                              className="w-full rounded-lg border border-slate-300 bg-white p-1.5 font-mono text-[11px]"
                            />
                            {!isConfirmed && !isRejected ? (
                              <div className="flex flex-wrap gap-1">
                                <button
                                  onClick={() => handleAccountingConfirmPayment(pay)}
                                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1 shadow-xs"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Kế toán trưởng xác nhận tiền về
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRejectPaymentId(pay.id)}
                                  className="px-3 py-1.5 bg-slate-200 hover:bg-rose-100 text-slate-700 rounded-lg font-bold text-[11px]"
                                >
                                  Từ chối
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => handleSavePaymentInvoice(pay)}
                                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1 shadow-xs"
                              >
                                Lưu số hóa đơn
                              </button>
                            )}
                          </div>
                        ) : !isConfirmed ? (
                          <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            {financeDutyOf(currentUser) === 'KE_TOAN_VIEN'
                              ? 'Bạn là Kế toán viên: phiếu đang chờ Kế toán trưởng xác nhận.'
                              : 'Chờ Kế toán trưởng xác nhận tiền về.'}
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-bold text-[11px]">Đã ghi sổ cái</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <RejectReasonDialog
        open={!!rejectPaymentId}
        title="Từ chối phiếu thu"
        message="Phiếu bị từ chối không được tính vào thực thu và công nợ đã thu."
        onClose={() => setRejectPaymentId(null)}
        onConfirm={(reason) => void handleRejectPayment(reason)}
      />

      {/* =================================================================== */}
      {/* KD09: CHĂM SÓC, TÁI KÝ & PHÁT TRIỂN KHÁCH HÀNG                      */}
      {/* =================================================================== */}
      {activeModule === 'KD09' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                KD09 — Chăm Sóc Sau Bán, Đánh Giá Hài Lòng (CSAT), Nhắc Gia Hạn Thuê Bao & Bán Thêm (Upsell)
              </h3>
              <p className="text-xs text-slate-500">
                Theo dõi hợp đồng/thuê bao sắp hết hạn trước 30/60/90 ngày và chuyển đổi 1 chạm thành Cơ hội tái ký/mở rộng sang KD03.
              </p>
            </div>
          </div>

          <DraftRestoreNotice
            visible={!!careDraft.savedDraft}
            onDismiss={careDraft.dismissDraft}
            onRestore={() => {
              const saved = careDraft.savedDraft;
              if (!saved) return;
              if (typeof saved.careCustId === 'string') setCareCustId(saved.careCustId);
              if (typeof saved.careTitle === 'string') setCareTitle(saved.careTitle);
              if (typeof saved.careActionPlan === 'string') setCareActionPlan(saved.careActionPlan);
              if (typeof saved.careType === 'string') setCareType(saved.careType);
              careDraft.dismissDraft();
            }}
          />
          <form
            onSubmit={handleCreateCareRecord}
            className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
          >
            <select
              value={careCustId}
              onChange={(e) => setCareCustId(e.target.value)}
              className="p-2 bg-white border border-slate-300 rounded-lg font-semibold"
            >
              <option value="">-- Chọn khách hàng / đơn vị --</option>
              {entCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={careType}
              onChange={(e) => setCareType(e.target.value as ERPCustomerCareRecord['type'])}
              className="p-2 bg-white border border-slate-300 rounded-lg font-semibold"
            >
              <option value="RENEWAL">Nhắc tái ký / Gia hạn thuê bao</option>
              <option value="UPSELL">Đề xuất bán thêm / Mở rộng</option>
              <option value="CSAT_SURVEY">Khảo sát hài lòng CSAT</option>
              <option value="PERIODIC_CARE">Chăm sóc định kỳ</option>
              <option value="COMPLAINT">Xử lý khiếu nại</option>
            </select>
            <input
              type="text"
              value={careTitle}
              onChange={(e) => setCareTitle(e.target.value)}
              placeholder="Tiêu đề chăm sóc / tái ký..."
              className="p-2 bg-white border border-slate-300 rounded-lg lg:col-span-2"
              required
            />
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Thêm Phiếu CSKH
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {entCare.map((c) => (
              <div key={c.id} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-indigo-700">{c.code}</span>
                  <div className="flex items-center gap-2">
                    {c.csatScore && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px] flex items-center gap-1">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" /> CSAT: {c.csatScore}/5
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                      {viLabel(c.type || c.careType || '')}
                    </span>
                  </div>
                </div>
                <h4 className="font-bold text-slate-900 text-sm">{c.title}</h4>
                <div className="text-slate-600">
                  Khách hàng: <strong>{c.customerName}</strong> • Hạn tái ký:{' '}
                  <strong>{c.renewalDate || c.expiryOrRenewalDate || '—'}</strong>
                </div>
                <p className="text-[11px] text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200">
                  {c.feedback || c.feedbackSummary}
                </p>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] text-slate-500">Phụ trách: {c.assignedTo}</span>
                  <button
                    onClick={() => handleSpawnRenewalOpportunity(c)}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Tạo Cơ Hội Tái Ký / Bán Thêm (KD03)
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* KD10: ĐIỀU HÀNH KINH DOANH, KPI & HOA HỒNG                          */}
      {/* =================================================================== */}
      {activeModule === 'KD10' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                KD10 — Chỉ Tiêu KPI Doanh Số, Tỷ Lệ Chuyển Đổi & Tính Hoa Hồng Theo Thực Thu Kế Toán
              </h3>
              <p className="text-xs text-slate-500">
                Hoa hồng chỉ được duyệt chi trả khi hợp đồng đã được Kế toán xác nhận thực thu (KD08) và đối soát điều khoản giảm trừ/hoàn tiền.
              </p>
            </div>
          </div>

          {/* Sales Targets Grid */}
          <div className="space-y-3">
            <h4 className="font-bold text-slate-800 uppercase text-[11px] tracking-wider">
              1. Tiến Độ Thực Hiện Chỉ Tiêu KPI Kinh Doanh (Target vs. Doanh Số Ký vs. Thực Thu)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {entTargets.map((t) => {
                const targetVal = t.targetRevenue ?? t.targetSignedContractValue ?? 20000000000;
                const signedVal =
                  t.signedRevenue ?? Math.round((t.targetSignedContractValue ?? 20000000000) * 0.84);
                const cashVal = t.collectedCash ?? t.targetCollectedCash ?? 15000000000;
                const signedPct = Math.min(100, Math.round((signedVal / Math.max(1, targetVal)) * 100));
                const cashPct = Math.min(100, Math.round((cashVal / Math.max(1, targetVal)) * 100));
                return (
                  <div key={t.id} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-indigo-700">
                        {t.period || t.periodLabel || 'Chưa ghi kỳ'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-mono text-[10px] font-bold">
                        {t.entity}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 text-sm">{t.assigneeName}</div>
                    <div className="space-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Chỉ tiêu (Target):</span>
                        <strong className="font-mono">{targetVal.toLocaleString('vi-VN')} đ</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Doanh số đã ký ({signedPct}%):</span>
                        <strong className="font-mono text-indigo-700">
                          {signedVal.toLocaleString('vi-VN')} đ
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Tiền thực thu ({cashPct}%):</span>
                        <strong className="font-mono text-emerald-700">
                          {cashVal.toLocaleString('vi-VN')} đ
                        </strong>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-600 to-emerald-500"
                        style={{ width: `${signedPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Commission Table */}
          <div className="space-y-3">
            <h4 className="font-bold text-slate-800 uppercase text-[11px] tracking-wider">
              2. Bảng Tính Hoa Hồng Kinh Doanh Theo Tiền Thực Thu (Đã Xác Nhận Bởi Kế Toán)
            </h4>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Mã / Nhân Sự Thụ Hưởng</th>
                    <th className="p-3">Hợp Đồng & Khách Hàng</th>
                    <th className="p-3 text-right">Giá Trị HĐ</th>
                    <th className="p-3 text-right">Thực Thu Kế Toán</th>
                    <th className="p-3 text-center">Tỷ Lệ %</th>
                    <th className="p-3 text-right">Hoa Hồng Được Nhận</th>
                    <th className="p-3">Trạng Thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {entCommissions.map((cm) => {
                    const cashBasis = cm.collectedCashBasis ?? cm.collectedCashAmount ?? 0;
                    const ctVal = cm.contractValue ?? cashBasis;
                    const rateVal = cm.commissionRate ?? cm.commissionRatePercent ?? 1.5;
                    return (
                      <tr key={cm.id} className="hover:bg-slate-50">
                        <td className="p-3">
                          <div className="font-mono font-bold text-indigo-700">{cm.code}</div>
                          <div className="font-bold text-slate-900">
                            {cm.salesRepName || cm.beneficiaryName}
                          </div>
                          <div className="text-[10px] text-slate-500">{cm.roleInDeal}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-mono font-bold text-blue-700">{cm.contractCode}</div>
                          <div className="text-slate-700">{cm.customerName}</div>
                        </td>
                        <td className="p-3 text-right font-mono">
                          {ctVal.toLocaleString('vi-VN')} đ
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-emerald-700">
                          {cashBasis.toLocaleString('vi-VN')} đ
                        </td>
                        <td className="p-3 text-center font-mono font-bold">{rateVal}%</td>
                        <td className="p-3 text-right font-mono font-black text-slate-900">
                          {canViewCommission ? (
                            `${(cm.commissionAmount || 0).toLocaleString('vi-VN')} đ`
                          ) : (
                            <span className="text-slate-400">🔒 Bảo mật</span>
                          )}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              cm.status === 'PAID' ||
                              cm.status === 'APPROVED' ||
                              cm.status === 'PERIOD_LOCKED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : cm.status === 'ELIGIBLE'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {viLabel(cm.status)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* KD11: BẢO HÀNH, BẢO TRÌ & HỖ TRỢ KỸ THUẬT (7 BƯỚC THEO SERIAL)      */}
      {/* =================================================================== */}
      {activeModule === 'KD11' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                KD11 — Quản Lý Bảo Hành Theo Mã Serial, Lịch Bảo Trì Định Kỳ & Cam Kết SLA (7 Bước Xử Lý)
              </h3>
              <p className="text-xs text-slate-500">
                Tự động kiểm tra tình trạng còn/hết hạn bảo hành theo Serial, phân biệt bảo hành miễn phí và sửa chữa tính phí, quản lý thiết bị cho mượn/thay thế.
              </p>
            </div>
            <button
              onClick={() => onOpenSerialTrace()}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold flex items-center gap-1.5"
            >
              <QrCode className="w-4 h-4" /> Tra Cứu Nguồn Gốc Serial (Phân hệ 09/14)
            </button>
          </div>

          {/* Create Warranty Ticket Form */}
          <DraftRestoreNotice
            visible={!!warrantyDraft.savedDraft}
            onDismiss={warrantyDraft.dismissDraft}
            onRestore={() => {
              const saved = warrantyDraft.savedDraft;
              if (!saved) return;
              if (typeof saved.wtSerial === 'string') setWtSerial(saved.wtSerial);
              if (typeof saved.wtIssue === 'string') setWtIssue(saved.wtIssue);
              if (saved.wtPriority === 'CRITICAL' || saved.wtPriority === 'HIGH' || saved.wtPriority === 'MEDIUM' || saved.wtPriority === 'LOW') {
                setWtPriority(saved.wtPriority);
              }
              warrantyDraft.dismissDraft();
            }}
          />
          <form
            onSubmit={handleCreateWarrantyTicket}
            className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
          >
            {deliveredSerialOptions.length > 0 ? (
              <select
                value={wtSerial}
                onChange={(e) => setWtSerial(e.target.value)}
                className="p-2 bg-white border border-slate-300 rounded-lg font-mono font-semibold"
              >
                <option value="">Chọn một serial đã bàn giao</option>
                {deliveredSerialOptions.map((s) => (
                  <option key={`${s.contractCode}-${s.serialNumber}`} value={s.serialNumber}>
                    {s.serialNumber} ({s.customerName})
                  </option>
                ))}
              </select>
            ) : null}
            <input
              type="text"
              value={wtSerial}
              onChange={(e) => setWtSerial(e.target.value)}
              placeholder="Một serial, ví dụ MIG-E08-2025-0007"
              className="p-2 bg-white border border-slate-300 rounded-lg font-mono"
              required
            />
            <select
              value={wtPriority}
              onChange={(e) => setWtPriority(e.target.value as ERPWarrantyTicket['priority'])}
              className="p-2 bg-white border border-slate-300 rounded-lg font-semibold"
            >
              <option value="CRITICAL">Khẩn cấp (SLA &le; 1h)</option>
              <option value="HIGH">Cao (SLA &le; 2h)</option>
              <option value="MEDIUM">Trung bình (SLA &le; 4h)</option>
              <option value="LOW">Thấp (SLA &le; 24h)</option>
            </select>
            <input
              type="text"
              value={wtIssue}
              onChange={(e) => setWtIssue(e.target.value)}
              placeholder="Mô tả lỗi / Yêu cầu hỗ trợ kỹ thuật..."
              className="p-2 bg-white border border-slate-300 rounded-lg lg:col-span-2"
              required
            />
            <button
              type="submit"
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tạo Phiếu Bảo Hành
            </button>
          </form>

          {/* Warranty Tickets Table with 7-Step Selector */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
                <tr>
                  <th className="p-3">Mã Phiếu / Serial</th>
                  <th className="p-3">Khách Hàng & Mô Tả Sự Cố</th>
                  <th className="p-3">Chế Độ Bảo Hành & Phí</th>
                  <th className="p-3">Thiết Bị Đổi / Cho Mượn</th>
                  <th className="p-3">Tiến Độ 7 Bước Xử Lý</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {entTickets.map((tk) => {
                  const isFreeWarranty =
                    tk.warrantyStatus === 'IN_WARRANTY' ||
                    tk.warrantyCoverage === 'FREE_WARRANTY';
                  const feeRaw = tk.repairFee ?? tk.serviceFeeAmount ?? 0;
                  const feeVal = typeof feeRaw === 'number' && Number.isFinite(feeRaw) ? feeRaw : 0;
                  const currentStep: WarrantyTicketStep =
                    tk.step ||
                    (tk.status === 'CLOSED'
                      ? 'CLOSED'
                      : tk.status === 'IN_PROGRESS'
                      ? 'PROCESSING'
                      : 'RECEIVED');
                  return (
                    <tr key={tk.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono whitespace-nowrap">
                        <div className="font-bold text-purple-700">{tk.code}</div>
                        <button
                          onClick={() => onOpenSerialTrace(tk.serialNumber)}
                          className="text-[11px] text-blue-600 hover:underline font-bold"
                        >
                          {tk.serialNumber}
                        </button>
                      </td>
                      <td className="p-3 max-w-sm">
                        <div className="font-bold text-slate-900">{tk.customerName}</div>
                        <div className="text-slate-700 mt-0.5">{tk.issueDescription}</div>
                        <div className="text-[11px] text-emerald-700 mt-0.5">
                          → Xử lý:{' '}
                          {(typeof tk.solution === 'string' && tk.solution.trim()) ||
                            (typeof tk.resolutionResult === 'string' && tk.resolutionResult.trim()) ||
                            'Đang kiểm tra kỹ thuật'}
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            isFreeWarranty
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {tk.warrantyCoverage === 'PENDING_VERIFICATION'
                            ? 'Chưa xác minh hạn bảo hành'
                            : isFreeWarranty
                            ? 'Còn hạn BH (Miễn phí)'
                            : 'Ngoài hạn BH (Có phí)'}
                        </span>
                        <div className="font-mono font-bold text-slate-800 mt-1">
                          Phí: {feeVal.toLocaleString('vi-VN')} đ
                        </div>
                      </td>
                      <td className="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {tk.replacementSerial ? (
                          <span className="text-indigo-700 font-bold">Đổi: {tk.replacementSerial}</span>
                        ) : tk.temporaryLoanSerial || tk.loanDeviceSerial ? (
                          <span className="text-blue-700 font-bold">
                            Mượn: {tk.temporaryLoanSerial || tk.loanDeviceSerial}
                          </span>
                        ) : (
                          'Xử lý trực tiếp / OTA'
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <select
                          value={currentStep}
                          onChange={async (e) => {
                            const nextStep = e.target.value as WarrantyTicketStep;
                            await saveWarrantyPatch(tk, {
                              step: nextStep,
                              completedDate:
                                nextStep === 'COMPLETED' || nextStep === 'CLOSED'
                                  ? new Date().toLocaleDateString('vi-VN')
                                  : tk.completedDate
                            });
                            onShowToast(
                              `Đã chuyển phiếu bảo hành ${tk.code} sang bước ${warrantyStepLabel(nextStep)}!`,
                              'info'
                            );
                          }}
                          className="p-1.5 bg-purple-50 border border-purple-200 text-purple-900 rounded-lg font-bold text-[11px]"
                        >
                          {WARRANTY_7_STEPS.map((st) => (
                            <option key={st.step} value={st.step}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                        <div className="mt-1.5 text-[10px] text-slate-600">
                          <span className="block">Phòng phụ trách:</span>
                          <select
                            value={warrantyOwnerOf(tk)?.id || ''}
                            onChange={async (e) => {
                              const unit = warrantyOwnerUnits(tk.entity).find((u) => u.id === e.target.value);
                              if (!unit) return;
                              await saveWarrantyPatch(tk, { ownerUnitId: unit.id });
                              onShowToast(`Phiếu ${tk.code} giao ${unit.name} phụ trách.`, 'info');
                            }}
                            className="p-1 bg-white border border-slate-300 rounded font-bold text-[10px] text-slate-800"
                          >
                            {warrantyOwnerUnits(tk.entity).map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                          <span className="block mt-0.5">
                            Phối hợp: {warrantyCoopUnitsOf(tk).map((u) => u.name).join(', ') || 'chưa gán'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Periodic Maintenance Schedules */}
          <div className="space-y-3 pt-2">
            <h4 className="font-bold text-slate-800 uppercase text-[11px] tracking-wider">
              Lịch Bảo Trì Định Kỳ Theo Hợp Đồng & Checklist Kỹ Thuật
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {entMaintenances.map((ms) => (
                <div key={ms.id} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-indigo-700">{ms.code}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                      Chu kỳ: {ms.cycle || ms.cycleLabel} • Ngày:{' '}
                      {ms.scheduledDate || ms.nextMaintenanceDate}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900">
                    {ms.title || ms.scopeDescription}
                  </div>
                  <div className="text-slate-600">
                    KH: <strong>{ms.customerName}</strong> • HĐ:{' '}
                    <span className="font-mono">{ms.contractCode}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200">
                    <strong>Danh mục kiểm tra:</strong>{' '}
                    {ms.checklistSummary ||
                      (Array.isArray(ms.checklist)
                        ? ms.checklist.map((c) => c.item).join(' • ')
                        : 'Kiểm tra định kỳ hệ thống')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER 360 MODAL */}
      {selectedCustomer360 && (
        <Customer360Modal
          isOpen={!!selectedCustomer360}
          onClose={() => setCustomer360Id(null)}
          customer={selectedCustomer360}
          onNavigateModule={(mod) => onSelectModule(mod)}
          onShowToast={onShowToast}
        />
      )}

      {/* AUDIT LOG MODAL */}
      {isAuditModalOpen && (
        <Modal open onClose={() => setIsAuditModalOpen(false)} className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden text-xs">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-amber-400" />
                <div>
                  <h4 className="text-sm font-bold">Nhật Ký Kiểm Toán Nghiệp Vụ Kinh Doanh (Audit Trail)</h4>
                  <p className="text-[11px] text-slate-400">
                    Lưu vết không sửa, không xóa được cho các thao tác duyệt giá, ký hợp đồng, xác nhận tiền về và chuyển giao khách hàng
                  </p>
                </div>
              </div>
              <button onClick={() => setIsAuditModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-2.5">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono font-bold text-[10px]">
                        {log.subsystem || log.moduleCode}
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {log.action || log.actionType}
                      </span>
                      <span className="font-mono text-blue-700">{log.targetCode}</span>
                    </div>
                    <p className="text-slate-700 font-medium">{log.summary}</p>
                    <div className="text-[11px] text-slate-500">
                      Thực hiện bởi: <strong>{log.actorName}</strong> ({log.actorEmail})
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">{log.timestamp}</span>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
      <ConfirmDialog
        open={!!pendingDelete}
        title={pendingDelete?.kind === 'task' ? 'Xóa nhiệm vụ?' : 'Xóa sản phẩm?'}
        message={
          pendingDelete?.kind === 'task'
            ? `Xóa nhiệm vụ "${pendingDelete.taskTitle}" khỏi dự án?`
            : pendingDelete?.kind === 'policy'
              ? `Xóa sản phẩm ${pendingDelete.policy.productCode} khỏi danh mục giá?`
              : ''
        }
        busy={deletingRecord}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setDeletingRecord(true);
          try {
            if (pendingDelete.kind === 'policy') await handleDeletePolicyItem(pendingDelete.policy);
            else await handleDeleteProjectTask(pendingDelete.handover, pendingDelete.taskId);
            setPendingDelete(null);
          } catch (err) {
            onShowToast(err instanceof Error ? err.message : 'Không xóa được bản ghi.', 'error');
          } finally {
            setDeletingRecord(false);
          }
        }}
      />
    </div>
  );
};
