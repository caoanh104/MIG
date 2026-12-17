import React, { Suspense, lazy, useState } from 'react';
import { SubsystemCode, SalesModuleCode, LegalEntityId, ApprovalRequest } from '../../types/mig';
import {
  LEGAL_ENTITIES,
  SUBSYSTEMS,
  PRODUCTS_LIST,
  CONTRACTS_LIST,
  FINANCIAL_DATA,
  PRODUCTION_11_STEPS,
  NPI_PHASES,
  SAMPLE_SERIAL_DATABASE,
  RD_EQUIPMENT_BY_DEPT,
  PERSONNEL_STRUCTURE,
  CORE_PLATFORMS
} from '../../data/migData';
import { downloadXlsx, xlsxFailureMessage } from '../../utils/xlsxExport';
import { buildExportRows, sectionsFromDomTables, type ExportSection } from '../../utils/subsystemExport';
import { DemoDataBanner } from '../common/DemoDataBanner';
import { NPI_DEMO_NOTICE } from '../../utils/rdOrder';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { expandSerialRange } from '../../utils/serials';
import { addMonthsToViDate } from '../../utils/viDate';
import { viLabel } from '../../lib/viLabels';
import { WarrantySerialLookup } from '../erp/WarrantySerialLookup';
import {
  LayoutDashboard,
  Users,
  FileText,
  Cpu,
  Layers,
  ShoppingBag,
  Boxes,
  CalendarClock,
  Factory,
  ShieldCheck,
  Truck,
  Headphones,
  Building2,
  DollarSign,
  UserCheck,
  Wrench,
  Award,
  CheckSquare,
  Sliders,
  Globe,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ExternalLink,
  Plus,
  Filter,
  Download,
  Eye,
  FileSpreadsheet,
  QrCode,
  Lock,
  GitBranch,
  Settings,
  RefreshCw,
  TrendingUp,
  BarChart3,
  Calendar,
  ChevronRight,
  AlertCircle,
  PenTool,
  Banknote,
  Crown,
  KeyRound
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { COMPANY_CONFIG, generateRedSealSvgString } from '../../config/company';
import { getSubsystemTheme } from '../../config/subsystemColors';
import { CRMManager } from '../erp/CRMManager';
import { BusinessLegalManager } from '../erp/BusinessLegalManager';
import { SalesLifecycleManager } from '../erp/SalesLifecycleManager';
import { FinanceManager } from '../erp/FinanceManager';
import { ProjectHRManager } from '../erp/ProjectHRManager';
import { RBACAccessManager } from '../erp/RBACAccessManager';
import { ExecutiveOverview360 } from '../erp/ExecutiveOverview360';
import { selectPendingApprovals } from '../../utils/pendingApprovals';
import { MIG_BLOCKS, approvalInLedBlock, ledBlockOfAccount } from '../../utils/orgStructure';
import { QualityWorkflowPanel } from '../erp/QualityWorkflowPanel';
const ProductIdeaPanel = lazy(() => import('../erp/ProductIdeaPanel'));
const GateReviewPanel = lazy(() => import('../erp/GateReviewPanel'));
const ProductionCostPanel = lazy(() => import('../erp/ProductionCostPanel'));
const PartnerGoodsPanel = lazy(() => import('../erp/PartnerGoodsPanel'));
const ShipmentTrackerPanel = lazy(() => import('../erp/ShipmentTrackerPanel'));
const SupplierDirectoryPanel = lazy(() => import('../erp/SupplierQuotesPanel').then((m) => ({ default: m.SupplierDirectoryPanel })));
const RdOrderDeskPanel = lazy(() => import('../erp/RdOrderDeskPanel'));
const OrderDeptDesk = lazy(() => import('../erp/orderDept/OrderDeptDesk'));
const Branch1Panel = lazy(() => import('../erp/branch1/Branch1Panel'));
const LibraryPanel = lazy(() => import('../erp/vanthu/LibraryPanel'));
const OfficeRegisterPanel = lazy(() => import('../erp/congvan/OfficeRegisterPanel'));
const WorkPlanPanel = lazy(() => import('../erp/workplan/WorkPlanPanel'));
const OfficeAdminPanel = lazy(() => import('../erp/officeAdmin/OfficeAdminPanel'));
const AttendancePanel = lazy(() => import('../erp/attendance/AttendancePanel'));
const HrOfficePanel = lazy(() => import('../erp/hrOffice/HrOfficePanel'));
const OfficeAssetModule = lazy(() => import('../erp/officeAssets/OfficeAssetModule'));
const DocRegisterPage = lazy(() => import('../erp/docControl/DocRegisterPage').then((mod) => ({ default: mod.DocRegisterPage })));
import { RejectReasonDialog } from '../erp/RejectReasonDialog';
import { canDecideApprovalItem, isSalesCoverItem, seesSalesCoverQueue } from '../../utils/dutyRoles';
import { canConfirmPrice, needsPriceConfirm } from '../../utils/priceConfirm';
import { canRecordHeadReview, headReviewBlocksApproval } from '../../utils/rdHeadReview';
import { auth } from '../../lib/firebase';
import { isSalesProcessKind } from '../../utils/salesProcess';
import { ApprovalSalesBody, OverdueBadge, PlanStatusStrip, SalesThresholdBar } from '../erp/SalesProcessPanel';
import { HrEmployeeProfileDialog } from '../erp/HrEmployeeProfileDialog';
import { isHrEmployeeApproval } from '../../utils/hrEmployeeProfile';
import { CAPABILITY_FOLDERS, CAPABILITY_ROOT } from '../../utils/capabilityLibrary';

interface AdminDashboardProps {
  activeSubsystem: SubsystemCode;
  onSelectSubsystem: (code: SubsystemCode) => void;
  selectedEntity: LegalEntityId;
  approvals: ApprovalRequest[];
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onOpenSerialTrace: (serial?: string) => void;
  onShowToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onOpenGoogleLogin?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  activeSubsystem,
  onSelectSubsystem,
  selectedEntity,
  approvals,
  onApprove,
  onReject,
  onOpenSerialTrace,
  onShowToast,
  onOpenGoogleLogin
}) => {
  const {
    contracts: erpContracts,
    quotes: erpQuotes,
    openOnlineSigning,
    openAssetQrVerify,
    assets: erpAssets,
    isFirestoreReady,
    currentUser,
    isSupremeAdmin,
    canAccessSubsystem,
    canApprove,
    canConfirmAccountingCash,
    canCreateEdit,
    canDeleteRecord,
    recordAuditLog,
    cmsPosts,
    upsertCmsPost,
    deleteCmsPost,
    approvals: erpApprovals,
    upsertApproval,
    decideApproval,
    loginWithEmailQuick,
    customers: erpCustomers,
    leads: erpLeads,
    payments: erpPayments,
    expenses: erpExpenses,
    tasks: erpTasks,
    employees: erpEmployees,
    userAccounts: erpUserAccounts,
    deptPermissions: erpDeptPermissions,
    auditLogs: erpAuditLogs,
    salesActivities: erpSalesActivities,
    pricePolicies: erpPricePolicies,
    siteSurveys: erpSiteSurveys,
    deploymentHandovers: erpDeploymentHandovers,
    customerCareRecords: erpCustomerCareRecords,
    salesTargets: erpSalesTargets,
    commissions: erpCommissions,
    warrantyTickets: erpWarrantyTickets,
    maintenanceSchedules: erpMaintenanceSchedules,
    canExportPrint,
    canViewCostAndProfit,
    canViewCommission,
    isProfileLinked
  } = useERP();
  const contentRootRef = React.useRef<HTMLDivElement>(null);
  const currentMeta = SUBSYSTEMS.find(s => s.code === activeSubsystem) || SUBSYSTEMS[0];
  const currentTheme = getSubsystemTheme(activeSubsystem);
  const hasPermissionForCurrentSubsystem = canAccessSubsystem(activeSubsystem);

  const handleToast = (msg: string, type: 'success' | 'info' | 'error' = 'success') => {
    if (onShowToast) {
      onShowToast(msg, type);
    }
  };

  // State for simulated interactions within subsystems
  const [activeNPIPhase, setActiveNPIPhase] = useState<number>(5); // DVT phase
  const [activeStepFilter, setActiveStepFilter] = useState<number>(0);
  const [cmsDraftStatus, setCmsDraftStatus] = useState<string>('Đã xuất bản');
  const [newCmsTitle, setNewCmsTitle] = useState<string>('');
  const [newCmsCat, setNewCmsCat] = useState<string>('Tin Công Nghệ');
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [warrantyLookupOpen, setWarrantyLookupOpen] = useState(false);
  const [cmsToDelete, setCmsToDelete] = useState<string | null>(null);
  const [deletingCms, setDeletingCms] = useState(false);
  const [approvalMineOnly, setApprovalMineOnly] = useState(false);
  const [approvalMyBlockOnly, setApprovalMyBlockOnly] = useState(false);
  const [rejectApprovalId, setRejectApprovalId] = useState<string | null>(null);
  const [approveCommentId, setApproveCommentId] = useState<string | null>(null);
  const [hrProfileApprovalId, setHrProfileApprovalId] = useState<string | null>(null);
  const [scanStepRequest, setScanStepRequest] = useState<string | null>(null);

  // Helper to filter items by entity if needed
  const filterByEntity = <T extends { entity?: string }>(items: T[]): T[] => {
    if (selectedEntity === 'ALL') return items;
    return items.filter(i => !i.entity || i.entity === selectedEntity);
  };

  const pendingApprovalsCount = selectPendingApprovals(erpApprovals).length;
  // Khối do người đang đăng nhập phụ trách (TGĐ / Phó TGĐ). Chỉ để lọc danh sách, không đổi quyền duyệt.
  const myLedBlock = MIG_BLOCKS.find((b) => b.id === ledBlockOfAccount(currentUser));
  const inMyBlock = (ap: (typeof erpApprovals)[number]) =>
    approvalInLedBlock(currentUser, ap, erpUserAccounts);
  const approvalQueue = erpApprovals
    .filter(
      (ap) =>
        !approvalMineOnly ||
        (ap.status === 'Chờ phê duyệt' && canDecideApprovalItem(currentUser, ap, canConfirmAccountingCash)) ||
        canConfirmPrice(currentUser, ap, auth.currentUser?.uid) ||
        canRecordHeadReview(currentUser, ap)
    )
    .filter((ap) => !approvalMyBlockOnly || !myLedBlock || inMyBlock(ap));
  const showCoverQueue = seesSalesCoverQueue(currentUser);
  const coverApprovals = showCoverQueue ? approvalQueue.filter((ap) => isSalesCoverItem(ap)) : [];
  const primaryApprovals = showCoverQueue ? approvalQueue.filter((ap) => !isSalesCoverItem(ap)) : approvalQueue;
  const filteredContracts = erpContracts.length > 0 ? filterByEntity(erpContracts) : filterByEntity(CONTRACTS_LIST);
  const activeProjectsCount = filteredContracts.length;
  const activeCustomerTickets = 6; // Active tickets across B2B partners (Sao Mộc, AVIC, C08, EVN)

  const getExportSections = (code: SubsystemCode): ExportSection[] => {
    const contractsSource = erpContracts.length > 0 ? erpContracts : CONTRACTS_LIST;
    switch (code) {
      case '01_DIEU_HANH':
        return [
          { title: 'Hợp đồng', items: contractsSource },
          { title: 'Phê duyệt', items: erpApprovals },
          { title: 'Công việc', items: erpTasks }
        ];
      case 'KD01':
      case '04_CRM':
        return [
          { title: 'Khách hàng', items: erpCustomers },
          { title: 'Cơ hội & Tiềm năng', items: erpLeads },
          { title: 'Hoạt động bán hàng', items: erpSalesActivities }
        ];
      case 'KD04':
        return [
          { title: 'Chính sách giá', items: erpPricePolicies },
          { title: 'Sản phẩm', items: PRODUCTS_LIST }
        ];
      case 'KD05':
        return [
          { title: 'Khảo sát hiện trường', items: erpSiteSurveys },
          { title: 'Báo giá', items: erpQuotes }
        ];
      case 'KD06':
      case '05_BAO_GIA_HOP_DONG':
        return [{ title: 'Hợp đồng & Đơn hàng', items: contractsSource }];
      case 'KD07':
        return [
          { title: 'Hợp đồng / Dự án', items: contractsSource },
          { title: 'Chi phí', items: erpExpenses },
          { title: 'Công việc dự án', items: erpTasks }
        ];
      case 'KD08':
        return [{ title: 'Thanh toán & Công nợ', items: erpPayments }];
      case 'KD09':
        return [{ title: 'Chăm sóc khách hàng', items: erpCustomerCareRecords }];
      case 'KD10':
        return [
          { title: 'Chỉ tiêu KPI', items: erpSalesTargets },
          ...(canViewCommission ? [{ title: 'Hoa hồng', items: erpCommissions }] : [])
        ];
      case 'KD11':
        return [
          { title: 'Phiếu bảo hành', items: erpWarrantyTickets },
          { title: 'Lịch bảo trì', items: erpMaintenanceSchedules }
        ];
      case '02_CMS':
        return [{ title: 'Bài viết CMS', items: cmsPosts }];
      case '03_TO_CHUC':
        return [{ title: 'Pháp nhân', items: LEGAL_ENTITIES }];
      case '06_RD_NPI':
        return [
          { title: 'Giai đoạn NPI', items: NPI_PHASES },
          { title: 'Thiết bị R&D', items: RD_EQUIPMENT_BY_DEPT }
        ];
      case '07_SAN_PHAM_CAU_HINH':
        return [
          { title: 'Sản phẩm', items: PRODUCTS_LIST },
          { title: 'Nền tảng lõi', items: CORE_PLATFORMS }
        ];
      case '09_KHO_TRUY_XUAT':
        return [{ title: 'Serial truy xuất', items: SAMPLE_SERIAL_DATABASE }];
      case '11_THUC_HIEN_SX':
        return [{ title: '11 công đoạn sản xuất', items: PRODUCTION_11_STEPS }];
      case '13_TRIEN_KHAI_DA':
        return [
          { title: 'Công việc dự án', items: erpTasks },
          { title: 'Biên bản bàn giao', items: erpDeploymentHandovers }
        ];
      case '14_DICH_VU_BAO_HANH':
        return [{ title: 'Phiếu bảo hành', items: erpWarrantyTickets }];
      case '15_TAI_CHINH':
        return [
          { title: 'Phiếu thu', items: erpPayments },
          { title: 'Phiếu chi', items: erpExpenses }
        ];
      case '16_NHAN_SU':
        return [{ title: 'Nhân sự', items: erpEmployees }];
      case '17_TAI_SAN':
        return [{ title: 'Tài sản', items: erpAssets }];
      case '18_HO_SO_NANG_LUC':
        return [{ title: 'Nền tảng & Chứng nhận', items: CORE_PLATFORMS }];
      case '19_CONG_VIEC_PHE_DUYET':
        return [
          { title: 'Phê duyệt', items: erpApprovals },
          { title: 'Công việc', items: erpTasks }
        ];
      case '21_KIEM_SOAT_TAI_LIEU':
      case '22_VAN_THU':
      case '23_KE_HOACH_CV':
      case '27_HANH_CHINH':
      case '24_CHAM_CONG':
      case '26_CONG_VAN':
        return [];
      case '20_QUAN_TRI_HE_THONG':
        return isSupremeAdmin
          ? [
              { title: 'Tài khoản', items: erpUserAccounts },
              { title: 'Quyền phòng ban', items: erpDeptPermissions },
              { title: 'Nhật ký kiểm toán', items: erpAuditLogs }
            ]
          : [];
      default:
        return [];
    }
  };

  // Chỉ cho xuất khi vừa có quyền xuất vừa có quyền xem phân hệ đang mở,
  // để nút Xuất Excel không vượt qua phân quyền phân hệ (RBAC) trên giao diện.
  const canExportCurrentSubsystem = canExportPrint && hasPermissionForCurrentSubsystem;

  const handleExportXlsx = () => {
    if (!canExportCurrentSubsystem) {
      handleToast('Tài khoản của bạn không có quyền xuất dữ liệu của phân hệ này.', 'error');
      return;
    }
    let rows = buildExportRows(getExportSections(activeSubsystem), {
      entity: selectedEntity,
      includeCost: canViewCostAndProfit,
      includeCommission: canViewCommission
    });
    if (rows.length === 0) {
      rows = sectionsFromDomTables(contentRootRef.current);
    }
    if (rows.length === 0) {
      handleToast(`Phân hệ ${currentMeta.number} chưa có dữ liệu dạng bảng để xuất.`, 'info');
      return;
    }
    void downloadXlsx(
      `phan-he-${currentMeta.number}-${new Date().toISOString().slice(0, 10)}.xlsx`,
      rows,
      { sheetName: `Phân hệ ${currentMeta.number}` }
    )
      .then(() => handleToast(`Đã tải file Excel dữ liệu phân hệ ${currentMeta.number}.`, 'success'))
      .catch((error: unknown) => handleToast(xlsxFailureMessage(error), 'error'));
  };

  return (
    <div ref={contentRootRef} className="space-y-6 pb-12">
      {/* High-Level Operational Summary Metrics Row with Mini Telemetry Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Metric 1: Pending Approvals */}
        <button
          onClick={() => onSelectSubsystem('19_CONG_VIEC_PHE_DUYET')}
          className={`p-4 rounded-2xl border text-left transition-colors hover:shadow-md group relative overflow-hidden ${
            activeSubsystem === '19_CONG_VIEC_PHE_DUYET'
              ? 'bg-amber-500/10 border-amber-500/40 ring-2 ring-amber-500/20'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Hồ Sơ Chờ Duyệt (Pending)
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 font-mono">
                {pendingApprovalsCount}
              </span>
              <span className="text-[11px] font-semibold text-amber-600">
                Cần duyệt đa cấp
              </span>
            </div>
            <svg className="w-16 h-7 text-amber-500 shrink-0" viewBox="0 0 64 28" fill="none">
              <path d="M2 22L14 18L26 20L38 11L50 14L62 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M2 22L14 18L26 20L38 11L50 14L62 5V27H2V22Z" fill="currentColor" fillOpacity="0.14" />
            </svg>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5">
            <div className="h-full bg-gradient-to-r from-amber-400 to-orange-500 rounded-full" style={{ width: '78%' }} />
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate">Phân hệ 19: Phê duyệt</span>
            <span className="text-amber-700 font-bold flex items-center whitespace-nowrap shrink-0">
              Xử lý <ChevronRight className="w-3 h-3 ml-0.5" />
            </span>
          </div>
        </button>

        {/* Metric 2: Active Projects */}
        <button
          onClick={() => onSelectSubsystem('KD06')}
          className={`p-4 rounded-2xl border text-left transition-colors hover:shadow-md group relative overflow-hidden ${
            activeSubsystem === 'KD06' || activeSubsystem === '05_BAO_GIA_HOP_DONG' || activeSubsystem === '13_TRIEN_KHAI_DA'
              ? 'bg-blue-500/10 border-blue-500/40 ring-2 ring-blue-500/20'
              : 'bg-white border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Dự Án & Hợp Đồng (Active)
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 font-mono">
                {activeProjectsCount}
              </span>
              <span className="text-[11px] font-semibold text-blue-600">
                Đang triển khai
              </span>
            </div>
            <svg className="w-16 h-7 text-blue-600 shrink-0" viewBox="0 0 64 28" fill="none">
              <path d="M2 24L14 19L26 15L38 16L50 9L62 4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M2 24L14 19L26 15L38 16L50 9L62 4V27H2V24Z" fill="currentColor" fillOpacity="0.14" />
            </svg>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5">
            <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full" style={{ width: '86%' }} />
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate">Phân hệ KD06 & 13: Hợp đồng</span>
            <span className="text-blue-700 font-bold flex items-center whitespace-nowrap shrink-0">
              Xem tiến độ <ChevronRight className="w-3 h-3 ml-0.5" />
            </span>
          </div>
        </button>

        {/* Metric 3: Customer Tickets */}
        <button
          onClick={() => onSelectSubsystem('KD11')}
          className={`p-4 rounded-2xl border text-left transition-colors hover:shadow-md group relative overflow-hidden ${
            activeSubsystem === 'KD11' || activeSubsystem === '14_DICH_VU_BAO_HANH'
              ? 'bg-purple-500/10 border-purple-500/40 ring-2 ring-purple-500/20'
              : 'bg-white border-slate-200 hover:border-purple-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Yêu Cầu CSKH / SLA (Tickets)
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 font-mono">
                {activeCustomerTickets}
              </span>
              <span className="text-[11px] font-semibold text-purple-600">
                100% SLA &le; 2h
              </span>
            </div>
            <svg className="w-16 h-7 text-purple-600 shrink-0" viewBox="0 0 64 28" fill="none">
              <path d="M2 20L14 14L26 17L38 10L50 8L62 4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M2 20L14 14L26 17L38 10L50 8L62 4V27H2V20Z" fill="currentColor" fillOpacity="0.14" />
            </svg>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5">
            <div className="h-full bg-gradient-to-r from-purple-500 to-fuchsia-600 rounded-full" style={{ width: '94%' }} />
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate">Phân hệ 14: Dịch vụ & Bảo hành</span>
            <span className="text-purple-700 font-bold flex items-center whitespace-nowrap shrink-0">
              Hỗ trợ <ChevronRight className="w-3 h-3 ml-0.5" />
            </span>
          </div>
        </button>

        {/* Metric 4: Manufacturing & Quality */}
        <button
          onClick={() => onSelectSubsystem('11_THUC_HIEN_SX')}
          className={`p-4 rounded-2xl border text-left transition-colors hover:shadow-md group relative overflow-hidden ${
            activeSubsystem === '11_THUC_HIEN_SX' || activeSubsystem === '12_CHAT_LUONG'
              ? 'bg-emerald-500/10 border-emerald-500/40 ring-2 ring-emerald-500/20'
              : 'bg-white border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Chất Lượng Xuất Xưởng (FPY)
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-emerald-600 font-mono">
                99,61%
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                23 Line SMT
              </span>
            </div>
            <svg className="w-16 h-7 text-emerald-600 shrink-0" viewBox="0 0 64 28" fill="none">
              <path d="M2 18L14 15L26 12L38 9L50 6L62 4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M2 18L14 15L26 12L38 9L50 6L62 4V27H2V18Z" fill="currentColor" fillOpacity="0.14" />
            </svg>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5">
            <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full" style={{ width: '99.6%' }} />
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate">Phân hệ 11 & 12: MES & QC</span>
            <span className="text-emerald-700 font-bold flex items-center whitespace-nowrap shrink-0">
              Chi tiết <ChevronRight className="w-3 h-3 ml-0.5" />
            </span>
          </div>
        </button>
      </div>

      {/* Dynamic Color-Coded Subsystem Header (Hidden on 01_DIEU_HANH where ExecutiveOverview360 Command Deck is active) */}
      {activeSubsystem !== '01_DIEU_HANH' && (
      <div className={`rounded-2xl border ${currentTheme.headerBorder} ${currentTheme.headerTintBg} shadow-sm overflow-hidden transition-colors`}>
        <div className={`h-1.5 w-full bg-gradient-to-r ${currentTheme.headerBarGradient}`} />
        <div className="p-6 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-3 py-1 rounded-lg ${currentTheme.activeBg} font-mono font-bold text-xs shadow-xs`}>
                PHÂN HỆ {currentMeta.number}
              </span>
              <span className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${currentTheme.softBadge}`}>
                Đầu mối: <strong>{currentMeta.leadDept}</strong>
              </span>
              {selectedEntity !== 'ALL' && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold">
                  Pháp nhân: {selectedEntity}
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {currentMeta.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {currentMeta.description}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {activeSubsystem === '09_KHO_TRUY_XUAT' && (
              <button
                onClick={() => onOpenSerialTrace()}
                className={`px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 transition-colors shadow-xs ${currentTheme.primaryBtn}`}
              >
                <QrCode className="w-4 h-4" />
                <span>Truy Xuất Serial</span>
              </button>
            )}
            {canExportCurrentSubsystem && (
              <button
                onClick={handleExportXlsx}
                className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl font-semibold flex items-center gap-1.5 transition-colors shadow-2xs"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Xuất Excel</span>
              </button>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Tài khoản đăng nhập được nhưng chưa có hồ sơ erp_users: Firestore sẽ từ chối dữ liệu nội bộ */}
      {isProfileLinked === false && (
        <div
          role="alert"
          className="bg-red-50 border-2 border-red-300 p-5 rounded-2xl shadow-sm text-xs space-y-1"
        >
          <div className="font-black text-red-900 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600" />
            Tài khoản chưa được cấp hồ sơ trên hệ thống
          </div>
          <p className="text-red-800 leading-relaxed">
            Email <strong>{currentUser?.email}</strong> đã đăng nhập Firebase nhưng chưa được Quản trị viên liên kết
            hồ sơ nhân sự (erp_users). Dữ liệu nội bộ sẽ không tải được và số liệu đang hiển thị chỉ là dữ liệu mẫu.
            Vui lòng liên hệ Quản trị viên (Phân hệ 20) để được cấp quyền.
          </p>
        </div>
      )}

      {/* RBAC Department Permission Warning Banner */}
      {!hasPermissionForCurrentSubsystem && (
        <div className="bg-amber-50 border-2 border-amber-300 p-5 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-1 max-w-2xl">
            <div className="font-black text-amber-950 text-sm flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700" />
              Phân Hệ {currentMeta.number} ({currentMeta.title}) Chưa Được Cấp Cho {currentUser?.departmentName}
            </div>
            <p className="text-amber-800">
              Bạn đang đăng nhập dưới tài khoản <strong>{currentUser?.fullName}</strong> thuộc <strong>{currentUser?.departmentName}</strong>. Vui lòng liên hệ Ban Tổng Giám Đốc (TS. Hà Trần Minh, ThS. Sử Từ Tân) hoặc Quản trị viên Hệ thống để được cấp thêm quyền truy cập phân hệ này.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onSelectSubsystem('20_QUAN_TRI_HE_THONG')}
              className="px-3.5 py-2 bg-slate-900 text-white rounded-xl font-bold flex items-center gap-1.5"
            >
              <KeyRound className="w-4 h-4 text-amber-400" /> Mở Quản Trị Phân Quyền (Phân Hệ 20)
            </button>
          </div>
        </div>
      )}

      {hasPermissionForCurrentSubsystem && (
      <>
      {/* RENDER DYNAMIC CONTENT BASED ON SELECTED SUBSYSTEM */}

      {/* 01: DIEU HANH TONG QUAN - MULTI-ANGLE 360 ENTERPRISE COMMAND CENTER */}
      {activeSubsystem === '01_DIEU_HANH' && (
        <ExecutiveOverview360
          selectedEntity={selectedEntity}
          onSelectSubsystem={onSelectSubsystem}
          onOpenSerialTrace={onOpenSerialTrace}
          onOpenGoogleLogin={onOpenGoogleLogin}
          onShowToast={onShowToast}
        />
      )}

      {/* 02: CMS QUẢN TRỊ WEBSITE */}
      {activeSubsystem === '02_CMS' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Quản Trị Xuất Bản Nội Dung Website Công Khai (CMS)</h3>
              <p className="text-xs text-slate-500">
                Quy trình nghiêm ngặt: Nháp → Gửi duyệt → Được duyệt → Xuất bản. Tệp nội bộ & bí mật công nghệ không đi theo đường xuất bản mặc định.
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Trạng thái trang chủ:</span>
              <span className="px-3 py-1 bg-emerald-100 text-emerald-800 font-bold rounded-lg">
                {cmsDraftStatus}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                Banner & Thông điệp Hero
              </h4>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Tiêu đề chính:</label>
                <input
                  id="cms-hero-title"
                  type="text"
                  defaultValue="Làm chủ trọn vẹn chuỗi giá trị: Nghiên Cứu • Thiết Kế • Sản Xuất Điện Tử"
                  className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Khẩu hiệu định vị:</label>
                <input
                  type="text"
                  defaultValue="Doanh nghiệp Khoa học & Công nghệ Make in Vietnam"
                  className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  const titleInput = (document.getElementById('cms-hero-title') as HTMLInputElement | null)?.value?.trim();
                  if (!titleInput) {
                    handleToast('Nhập tiêu đề trước khi trình duyệt.', 'error');
                    return;
                  }
                  try {
                    const postId = `cms-hero-${Date.now()}`;
                    await upsertCmsPost({
                      id: postId,
                      title: titleInput,
                      cat: 'Banner trang chủ',
                      status: 'Chờ duyệt',
                      date: new Date().toLocaleDateString('vi-VN'),
                      updatedAt: new Date().toISOString()
                    });
                    await upsertApproval({
                      id: `apr-${postId}`,
                      title: `Trình duyệt banner: ${titleInput}`,
                      dept: currentUser?.departmentName || 'CMS',
                      requester: currentUser?.fullName || 'Biên tập',
                      requesterUid: currentUser?.id,
                      entity: currentUser?.entity === 'MVN' || currentUser?.entity === 'MSG' ? currentUser.entity : 'MIG',
                      status: 'Chờ phê duyệt',
                      createdAt: new Date().toLocaleDateString('vi-VN'),
                      sourceType: 'erp_cms_posts',
                      sourceId: postId,
                      moduleCode: '02_CMS',
                      updatedAt: new Date().toISOString()
                    });
                    setCmsDraftStatus('Chờ duyệt');
                    handleToast('Đã lưu bản nháp và trình duyệt banner.', 'success');
                  } catch (error) {
                    handleToast(error instanceof Error ? error.message : 'Không lưu được bài CMS.', 'error');
                  }
                }}
                className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition-colors"
              >
                Lưu nháp & trình duyệt
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-2">
                <Boxes className="w-4 h-4 text-purple-600" />
                Sản Phẩm Được Phép Công Bố
              </h4>
              <p className="text-slate-600">
                Chỉ các sản phẩm đã hoàn tất chứng nhận hợp chuẩn/hợp quy và được duyệt mới hiển thị trên website công khai.
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {PRODUCTS_LIST.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 p-2 bg-white rounded-lg border border-slate-200 cursor-pointer">
                    <input type="checkbox" defaultChecked={p.publishedOnWebsite} className="rounded text-blue-600" />
                    <span className="font-semibold text-slate-800">{p.code}</span>
                    <span className="text-[10px] text-slate-500 truncate">- {p.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Vùng Dữ Liệu Bảo Vệ Tuyệt Đối
              </h4>
              <div className="p-3 bg-red-50 text-red-800 rounded-lg border border-red-200 space-y-1 text-[11px]">
                <strong className="block">Bị chặn xuất bản website:</strong>
                <ul className="list-disc list-inside space-y-0.5">
                  <li>Bản vẽ Gerber, PCB Layout chi tiết</li>
                  <li>BOM linh kiện & Giá vốn đơn vị</li>
                  <li>Mã nguồn GitLab nội bộ</li>
                  <li>Căn cước, bảng lương nhân sự</li>
                  <li>Chứng từ tài chính thuế định kỳ</li>
                </ul>
              </div>
              <p className="text-slate-500 text-[11px]">
                Hệ thống áp dụng sandbox phân tách tệp nội bộ và tệp công khai.
              </p>
            </div>
          </div>

          {/* Firestore CMS Posts Management */}
          <div className="pt-4 border-t border-slate-200 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="font-bold text-slate-900 text-sm">
                Danh Sách Bài Viết & Thông Cáo Xuất Bản (Đồng bộ Firestore <code>erp_cms_posts</code>)
              </h4>
              {canCreateEdit && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCmsTitle.trim()) return;
                    try {
                      await upsertCmsPost({
                        id: `cms-${Date.now()}`,
                        title: newCmsTitle.trim(),
                        cat: newCmsCat,
                        status: 'Bản nháp',
                        date: new Date().toLocaleDateString('vi-VN'),
                        updatedAt: new Date().toISOString()
                      });
                      setNewCmsTitle('');
                      handleToast('Đã tạo bài viết CMS mới trên Firestore!', 'success');
                    } catch (error) {
                      handleToast(error instanceof Error ? error.message : 'Không lưu được bài CMS.', 'error');
                    }
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={newCmsTitle}
                    onChange={(e) => setNewCmsTitle(e.target.value)}
                    placeholder="Nhập tiêu đề bài viết / thông cáo mới..."
                    className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg w-64"
                  />
                  <select
                    value={newCmsCat}
                    onChange={(e) => setNewCmsCat(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-medium"
                  >
                    <option value="Tin Công Nghệ">Tin Công Nghệ</option>
                    <option value="Dự Án Trọng Điểm">Dự Án Trọng Điểm</option>
                    <option value="Chứng Nhận Pháp Lý">Chứng Nhận Pháp Lý</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tạo Bài Viết
                  </button>
                </form>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {cmsPosts.map((post) => (
                <div
                  key={post.id}
                  className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {post.id}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600">{post.cat}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          post.status === 'Đã xuất bản' || post.status === 'PUBLISHED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : post.status === 'Chờ duyệt'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {viLabel(post.status)}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 mt-1">{post.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Ngày cập nhật: {post.date}</div>
                  </div>
                  {canCreateEdit && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {post.status === 'Bản nháp' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await upsertCmsPost({
                                ...post,
                                status: 'Chờ duyệt',
                                updatedAt: new Date().toISOString()
                              });
                              await upsertApproval({
                                id: `apr-${post.id}`,
                                title: `Trình duyệt bài viết: ${post.title}`,
                                dept: currentUser?.departmentName || 'CMS',
                                requester: currentUser?.fullName || 'Biên tập',
                                requesterUid: currentUser?.id,
                                entity: currentUser?.entity === 'MVN' || currentUser?.entity === 'MSG' ? currentUser.entity : 'MIG',
                                status: 'Chờ phê duyệt',
                                createdAt: new Date().toLocaleDateString('vi-VN'),
                                sourceType: 'erp_cms_posts',
                                sourceId: post.id,
                                moduleCode: '02_CMS',
                                updatedAt: new Date().toISOString()
                              });
                              setCmsDraftStatus('Chờ duyệt');
                              handleToast(`Đã trình duyệt bài ${post.id}.`, 'success');
                            } catch (error) {
                              handleToast(error instanceof Error ? error.message : 'Không trình duyệt được.', 'error');
                            }
                          }}
                          className="px-2.5 py-1 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg font-semibold text-[11px]"
                        >
                          Trình duyệt
                        </button>
                      )}
                      {canApprove && (post.status === 'Chờ duyệt' || post.status === 'Đã xuất bản' || post.status === 'PUBLISHED') && (
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus = post.status === 'Đã xuất bản' || post.status === 'PUBLISHED' ? 'Bản nháp' : 'Đã xuất bản';
                            try {
                              await upsertCmsPost({
                                ...post,
                                status: nextStatus,
                                updatedAt: new Date().toISOString()
                              });
                              setCmsDraftStatus(nextStatus);
                              handleToast(`Đã chuyển bài viết ${post.id} sang "${nextStatus}"!`, 'info');
                            } catch (error) {
                              handleToast(error instanceof Error ? error.message : 'Không cập nhật được bài CMS.', 'error');
                            }
                          }}
                          className="px-2.5 py-1 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg font-semibold text-[11px]"
                        >
                          {post.status === 'Đã xuất bản' || post.status === 'PUBLISHED' ? 'Gỡ nháp' : 'Xuất bản'}
                        </button>
                      )}
                      {canDeleteRecord && (
                      <button
                        type="button"
                        onClick={() => setCmsToDelete(post.id)}
                        className="px-2 py-1 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-lg font-semibold text-[11px]"
                      >
                        Xóa
                      </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 03: TO CHUC & PHAP NHAN */}
      {activeSubsystem === '03_TO_CHUC' && (
        <div className="space-y-6">
          {/* Central Legal Entity Config Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-3xl text-xs">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 font-bold">
                CẤU HÌNH PHÁP NHÂN TRUNG TÂM (src/config/company.ts)
              </div>
              <h3 className="text-lg font-black text-slate-900">{COMPANY_CONFIG.name} ({COMPANY_CONFIG.shortName})</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-slate-600 pt-1">
                <div>• Mã số thuế: <strong className="font-mono text-slate-900">{COMPANY_CONFIG.taxId}</strong></div>
                <div>• Đại diện pháp luật: <strong className="text-slate-900">{COMPANY_CONFIG.representativeName} ({COMPANY_CONFIG.representativeTitle})</strong></div>
                <div>• Trụ sở chính: <strong className="text-slate-900">{COMPANY_CONFIG.address}</strong></div>
                <div>• Tài khoản NH: <strong className="font-mono text-blue-700">{COMPANY_CONFIG.bankAccount}</strong> ({COMPANY_CONFIG.bankName})</div>
                <div>• Điện thoại: <strong className="text-slate-900">{COMPANY_CONFIG.phone}</strong></div>
                <div>• Email / Website: <strong className="text-slate-900">{COMPANY_CONFIG.email} • {COMPANY_CONFIG.website}</strong></div>
              </div>
            </div>
            <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 shrink-0">
              <div
                className="w-24 h-24 flex items-center justify-center"
                dangerouslySetInnerHTML={{ __html: generateRedSealSvgString('MIG') }}
              />
              <div className="text-xs space-y-1">
                <div className="font-bold text-red-700 uppercase">Mẫu Con Dấu Pháp Nhân SVG</div>
                <p className="text-[11px] text-slate-500 max-w-[200px]">
                  Tự động nhúng vào Báo giá, Hợp đồng, Nghiệm thu, Đề nghị thanh toán và Thanh lý khi Đại diện Bên B ký số.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
            <div className="pb-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Mô Hình Tổ Chức Pháp Nhân & Mối Quan Hệ Sở Hữu</h3>
              <p className="text-xs text-slate-500">
                MIG giữ vai trò hạt nhân R&D; mỗi pháp nhân có tài khoản, dữ liệu, quyền truy cập và chứng từ riêng biệt.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {LEGAL_ENTITIES.map((entity) => (
                <div
                  key={entity.id}
                  className="bg-slate-50 p-5 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="px-2.5 py-0.5 rounded text-xs font-mono font-bold bg-blue-100 text-blue-800">
                        {entity.id}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        entity.isOwned ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-100 text-indigo-800'
                      }`}>
                        {entity.isOwned ? 'Đơn vị Trực thuộc / Sở hữu' : 'Đối tác Liên kết'}
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-slate-900">{entity.name}</h4>
                    <div className="text-xs font-semibold text-blue-700 mt-0.5">{entity.role}</div>

                    <div className="mt-3 space-y-1 text-xs text-slate-600">
                      <div>Sở hữu: <strong>{entity.ownership}</strong></div>
                      <div>MST: <span className="font-mono text-slate-800">{entity.taxId}</span></div>
                      <div>Địa chỉ: <span>{entity.address}</span></div>
                      {entity.productionLines && (
                        <div className="pt-1 text-[11px] text-slate-500">
                          Quy mô: <strong>{entity.productionLines}</strong>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200/80 text-[11px] text-slate-500 flex justify-between items-center">
                    <span>Dữ liệu: Cô lập theo Tenant</span>
                    <span className="text-emerald-600 font-semibold">Đã xác minh</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* NHÓM KINH DOANH 11 PHÂN HỆ (KD01 – KD11 & Tương thích ngược 04_CRM / 05_BAO_GIA_HOP_DONG) */}
      {(activeSubsystem.startsWith('KD') ||
        activeSubsystem === '04_CRM' ||
        activeSubsystem === '05_BAO_GIA_HOP_DONG') && (
        <SalesLifecycleManager
          activeModule={
            (activeSubsystem === '04_CRM'
              ? 'KD01'
              : activeSubsystem === '05_BAO_GIA_HOP_DONG'
              ? 'KD06'
              : activeSubsystem) as SalesModuleCode
          }
          onSelectModule={onSelectSubsystem}
          selectedEntity={selectedEntity}
          onOpenSerialTrace={onOpenSerialTrace}
          onShowToast={handleToast}
        />
      )}

      {/* Lưu đồ VIII.2: Chi nhánh 1 bán sản phẩm rộng rãi ra thị trường trong nước */}
      {activeSubsystem === 'CN1' && (
        <Suspense fallback={null}>
          <Branch1Panel onShowToast={handleToast} />
        </Suspense>
      )}

      {/* Danh mục ý tưởng sản phẩm: Kinh doanh ghi nhận (KD04), khối kỹ thuật phối hợp (06) */}
      {(activeSubsystem === 'KD04' || activeSubsystem === '06_RD_NPI') && (
        <Suspense fallback={null}>
          <ProductIdeaPanel onShowToast={handleToast} />
        </Suspense>
      )}

      {/* Bước I lưu đồ đơn hàng: Ban Công nghệ đánh giá khả thi và chi phí đầu vào trước khi trình duyệt dự án */}
      {activeSubsystem === '06_RD_NPI' && (
        <Suspense fallback={null}>
          <ProductionCostPanel source="CONG_NGHE" onShowToast={handleToast} />
        </Suspense>
      )}

      {/* Biên bản duyệt chuyển giai đoạn (go/no-go) của Ban Công nghệ */}
      {activeSubsystem === '06_RD_NPI' && (
        <Suspense fallback={null}>
          <GateReviewPanel onShowToast={handleToast} />
        </Suspense>
      )}

      {/* Đơn hàng cần phối hợp (phần KD06 của Ban Công nghệ, QA, Sản xuất) */}
      {(activeSubsystem === '06_RD_NPI' || activeSubsystem === '11_THUC_HIEN_SX' || activeSubsystem === '12_CHAT_LUONG') && (
        <Suspense fallback={null}>
          <RdOrderDeskPanel subsystem={activeSubsystem} onShowToast={handleToast} />
        </Suspense>
      )}

      {/* 06: R&D VA NPI (QUY TRINH 8 GIAI DOAN) */}
      {activeSubsystem === '06_RD_NPI' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <DemoDataBanner message={NPI_DEMO_NOTICE} />
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Quy Trình Nghiên Cứu & Phát Triển NPI (8 Giai Đoạn Đưa SP Mới Ra Thị Trường)</h3>
              <p className="text-xs text-slate-500">
                Phối hợp đồng bộ 6 khối: Hardware • Firmware • Cơ khí • Software • Solution • Công nghệ sản xuất.
              </p>
            </div>
            <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full font-mono text-xs font-bold">
              Kế hoạch Ngân sách R&D 2026: ~15 Tỷ VNĐ
            </span>
          </div>

          {/* 8 Phases Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {NPI_PHASES.map((p) => {
              const isSelected = activeNPIPhase === p.phaseIndex;
              return (
                <button
                  key={p.phaseIndex}
                  onClick={() => setActiveNPIPhase(p.phaseIndex)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-md'
                      : p.status === 'COMPLETED'
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                      : p.status === 'IN_PROGRESS'
                      ? 'bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100'
                      : 'bg-slate-50 text-slate-600 border-slate-200 opacity-60'
                  }`}
                >
                  <div className="font-mono text-[10px] font-bold opacity-80">Phase 0{p.phaseIndex}</div>
                  <div className="font-bold text-xs truncate mt-0.5">{p.code}</div>
                  <div className="text-[10px] truncate mt-1">
                    {p.status === 'COMPLETED' ? 'Đã hoàn thành' : p.status === 'IN_PROGRESS' ? 'Đang thực hiện' : 'Kế hoạch'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Phase Details */}
          {(() => {
            const phase = NPI_PHASES.find(p => p.phaseIndex === activeNPIPhase) || NPI_PHASES[0];
            return (
              <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">{phase.name}</h4>
                    <span className="text-xs text-blue-700 font-medium">{phase.englishName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Tiến độ cổng kiểm soát:</span>
                    <span className="font-mono font-bold text-blue-600 text-sm">{phase.progress}%</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="text-slate-500 font-semibold block">Mục tiêu giai đoạn:</span>
                    <p className="text-slate-800 leading-relaxed">{phase.goal}</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="text-slate-500 font-semibold block">Sản phẩm đầu ra / Hồ sơ ghi nhận:</span>
                    <p className="text-slate-800 leading-relaxed">{phase.deliverables}</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="text-slate-500 font-semibold block">Tiêu chuẩn chuyển giai đoạn (Gate Decision):</span>
                    <p className="text-emerald-700 font-bold leading-relaxed">{phase.gateCriteria}</p>
                    <div className="text-[11px] text-slate-500 pt-1">Đơn vị chủ trì: <strong>{phase.leadDept}</strong></div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 6 R&D Divisions Grid */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase text-slate-500 tracking-wider">
              Phân Công Công Việc 6 Khối Chuyên Môn R&D
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-blue-700 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4" /> 1. Khối Phần Cứng (Hardware)
                </div>
                <p className="text-slate-600 text-[11px]">
                  Schematic, PCB Layout nhiều lớp, tính toán linh kiện, đo kiểm điện áp/dòng, kiểm tra chống thấm.
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-indigo-700 flex items-center gap-1.5">
                  <GitBranch className="w-4 h-4" /> 2. Khối Firmware & Nhúng
                </div>
                <p className="text-slate-600 text-[11px]">
                  Viết firmware điều khiển vi xử lý Cortex-M, nạp OTP, nâng cấp OTA bảo mật, tối ưu tiêu thụ năng lượng.
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-amber-700 flex items-center gap-1.5">
                  <Wrench className="w-4 h-4" /> 3. Khối Cơ Khí (ID/MD)
                </div>
                <p className="text-slate-600 text-[11px]">
                  Thiết kế kết cấu vỏ 3D trên Solidworks, tạo khuôn ép nhựa, thử độ bền va đập, tản nhiệt và kín nước IP67/68.
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-cyan-700 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> 4. Khối Phần Mềm Nền Tảng
                </div>
                <p className="text-slate-600 text-[11px]">
                  Phát triển nền tảng đám mây MIG Smartcar, MIG Network Controller, API Gateway, máy chủ đặt tại Việt Nam.
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-emerald-700 flex items-center gap-1.5">
                  <CheckSquare className="w-4 h-4" /> 5. Khối Tích Hợp Giải Pháp (Solution)
                </div>
                <p className="text-slate-600 text-[11px]">
                  Kiểm thử tích hợp hệ thống hiện trường, bản đồ GIS số nội bộ, kịch bản thử nghiệm cho ngành Công an & EVN.
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-purple-700 flex items-center gap-1.5">
                  <Factory className="w-4 h-4" /> 6. Khối Công Nghệ Sản Xuất (PE)
                </div>
                <p className="text-slate-600 text-[11px]">
                  Thiết kế Jig test FCT, stencil in kem hàn, thermal profile lò Reflow, chuyển giao quy trình cho nhà máy.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubsystem === '23_KE_HOACH_CV' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở kế hoạch công việc…</div>}>
          <WorkPlanPanel onShowToast={handleToast} />
        </Suspense>
      )}

      {activeSubsystem === '24_CHAM_CONG' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở chấm công và nghỉ phép…</div>}>
          <AttendancePanel selectedEntity={selectedEntity} onShowToast={handleToast} />
        </Suspense>
      )}

      {activeSubsystem === '25_TUYEN_DUNG_KPI' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở tuyển dụng và nhân sự…</div>}>
          <HrOfficePanel selectedEntity={selectedEntity} onShowToast={handleToast} />
        </Suspense>
      )}

      {activeSubsystem === '22_VAN_THU' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở thư viện tài liệu…</div>}>
          <LibraryPanel onShowToast={handleToast} />
        </Suspense>
      )}

      {activeSubsystem === '27_HANH_CHINH' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở lịch họp và công tác…</div>}>
          <OfficeAdminPanel selectedEntity={selectedEntity} onShowToast={handleToast} onOpenWorkPlan={() => onSelectSubsystem('23_KE_HOACH_CV')} />
        </Suspense>
      )}

      {/* Lưu đồ đơn hàng: việc theo đơn của P. Văn phòng (Mục 26) và đề xuất đầu tư (Mục 19) */}
      {(activeSubsystem === '26_CONG_VAN' || activeSubsystem === '19_CONG_VIEC_PHE_DUYET') && (
        <Suspense fallback={null}>
          <OrderDeptDesk scope={activeSubsystem === '26_CONG_VAN' ? 'OFFICE' : 'INVEST'} onShowToast={handleToast} />
        </Suspense>
      )}

      {activeSubsystem === '26_CONG_VAN' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở sổ công văn…</div>}>
          <OfficeRegisterPanel onShowToast={handleToast} />
        </Suspense>
      )}

      {activeSubsystem === '21_KIEM_SOAT_TAI_LIEU' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở sổ tài liệu…</div>}>
          <DocRegisterPage selectedEntity={selectedEntity} onShowToast={handleToast} />
        </Suspense>
      )}

      {/* 07: SAN PHAM & CAU HINH (BOM, PCB, FIRMWARE GITLAB) */}
      {activeSubsystem === '07_SAN_PHAM_CAU_HINH' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Quản Lý Cấu Hình Sản Phẩm (BOM Nhiều Cấp & Phiên Bản)</h3>
              <p className="text-xs text-slate-500">
                Hồ sơ sản phẩm bắt buộc liên kết: BOM nhiều cấp, bản vẽ PCB, phiên bản Firmware tham chiếu GitLab commit nội bộ.
              </p>
            </div>
          </div>
          <QualityWorkflowPanel kind="ecn" onShowToast={handleToast} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {PRODUCTS_LIST.map((prod) => (
              <div key={prod.id} className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded font-mono font-bold bg-blue-600 text-white text-xs">
                    {prod.code}
                  </span>
                  <span className="font-mono text-xs text-slate-500">{prod.gitlabRef}</span>
                </div>

                <h4 className="text-sm font-bold text-slate-900">{prod.name}</h4>
                <p className="text-slate-600 leading-relaxed">{prod.description}</p>

                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1 font-mono text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Firmware phát hành:</span>
                    <span className="font-bold text-blue-700">{prod.firmwareLatest}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Mức độ tự chủ Make in Vietnam:</span>
                    <span className="font-bold text-emerald-700">100% Thiết kế & Sản xuất</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500 text-[11px]">BOM: Cấu trúc 4 cấp (SMT, DIP, Cơ khí, Đóng gói)</span>
                  <button
                    onClick={() => {
                      void downloadXlsx(`BOM-${prod.code}.xlsx`, [
                        ['Mã', 'Tên', 'Thông số', 'Giá trị'],
                        ...Object.entries(prod.specs || {}).map(([key, value]) => [prod.code, prod.name, key, String(value)])
                      ], { sheetName: prod.code })
                        .then(() => handleToast(`Đã tải cây BOM của ${prod.code}.`, 'success'))
                        .catch((error: unknown) => handleToast(xlsxFailureMessage(error), 'error'));
                    }}
                    className="text-blue-600 hover:underline font-semibold"
                  >
                    Xem Cây BOM Đầy Đủ →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 08: MUA HANG VA GIA CONG */}
      {/* Hàng đối tác cấp cho hợp đồng hợp tác làm sản phẩm: Mua hàng xác nhận đã nhận */}
      {activeSubsystem === '08_MUA_HANG_GIA_CONG' && (
        <Suspense fallback={null}>
          <ShipmentTrackerPanel onShowToast={handleToast} />
          <PartnerGoodsPanel onShowToast={handleToast} />
          <SupplierDirectoryPanel onToast={handleToast} />
        </Suspense>
      )}

      {activeSubsystem === '08_MUA_HANG_GIA_CONG' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <DemoDataBanner />
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Mua Hàng, Báo Giá Nhà Cung Cấp & Quản Lý Gia Công Ngoài</h3>
              <p className="text-xs text-slate-500">
                Luồng chuẩn: Yêu cầu mua → Duyệt → Hỏi giá RFQ → So sánh → PO Đơn mua → Nhận hàng → IQC → Nhập kho dùng được.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-blue-600" />
                Đơn Mua Hàng Nguyên Vật Liệu (PO) Đang Chờ Về
              </h4>
              <div className="space-y-2">
                <div className="p-3 bg-white rounded-lg border border-slate-200 flex justify-between items-center">
                  <div>
                    <div className="font-mono font-bold text-blue-700">PO-2026-041 (DigiKey)</div>
                    <div className="text-slate-600">5.000 IC Vi điều khiển STM32 Cortex-M4</div>
                  </div>
                  <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded font-semibold text-[10px]">
                    Dự kiến về: 22/09/2026
                  </span>
                </div>
                <div className="p-3 bg-white rounded-lg border border-slate-200 flex justify-between items-center">
                  <div>
                    <div className="font-mono font-bold text-blue-700">PO-2026-043 (Quectel)</div>
                    <div className="text-slate-600">3.000 Module 4G LTE Cat-1 EC200U</div>
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-semibold text-[10px]">
                    Đã cập cảng Hải Phòng
                  </span>
                </div>
              </div>
            </div>

            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600" />
                Hợp Đồng Gia Công Ngoài (Sunhouse Tech & Hòa An)
              </h4>
              <div className="space-y-2">
                <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                  <div className="flex justify-between">
                    <strong className="text-slate-900">Gia công bo mạch SMT IoT (Sunhouse Tech)</strong>
                    <span className="font-mono text-emerald-600 font-bold">14 Line huy động</span>
                  </div>
                  <p className="text-slate-500 text-[11px]">
                    Quản lý hao hụt định mức &lt; 0.3%, phí gia công tính theo bo mạch hoàn thiện.
                  </p>
                </div>
                <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                  <div className="flex justify-between">
                    <strong className="text-slate-900">Gia công đúc ép vỏ nhựa & khuôn (Hòa An)</strong>
                    <span className="font-mono text-blue-600 font-bold">Khuôn 8 Cavity</span>
                  </div>
                  <p className="text-slate-500 text-[11px]">
                    Đúc ép 30.000 chi tiết giảm chấn SoftShox V3 và vỏ hộp thiết bị C8i/M8i chống cháy.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 09: KHO VA TRUY XUAT */}
      {activeSubsystem === '09_KHO_TRUY_XUAT' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <DemoDataBanner />
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Hệ Thống Kho & Truy Xuất Nguồn Gốc Serial / Lot / Date Code</h3>
              <p className="text-xs text-slate-500">
                Quản lý kho đa địa điểm: Kho Hà Nội, Kho Nhà máy Đồng Nai. Phân tách tồn dùng được, hàng giữ riêng theo lệnh, cách ly lỗi.
              </p>
            </div>
            <button
              onClick={() => onOpenSerialTrace()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <QrCode className="w-4 h-4" /> Mở Máy Quét Mã & Tra Cứu Serial
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
              <span className="text-slate-500 font-medium">Kho Thành Phẩm C8i / M8i (Hà Nội)</span>
              <div className="text-xl font-bold text-slate-900 font-mono">1.850 Bộ</div>
              <span className="text-[11px] text-emerald-600">Đã kiểm OQC, sẵn sàng xuất kho</span>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
              <span className="text-slate-500 font-medium">Kho NVL & Linh Kiện SMT (Đồng Nai)</span>
              <div className="text-xl font-bold text-slate-900 font-mono">104,05 Tỷ đ</div>
              <span className="text-[11px] text-blue-600">Đang giữ theo các Lệnh MO Quý 3</span>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
              <span className="text-slate-500 font-medium">Khu Vực Cách Ly Chất Lượng (IQC/NC)</span>
              <div className="text-xl font-bold text-amber-600 font-mono">24 Reel</div>
              <span className="text-[11px] text-amber-700">Chờ kết luận trả lại nhà cung ứng</span>
            </div>
          </div>

          {/* Sample Serial Traceable Records Table */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase text-slate-500 tracking-wider">
              Danh Sách Thiết Bị Có Mã Serial Được Liên Thông Dữ Liệu
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-semibold uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Số Serial Duy Nhất</th>
                    <th className="p-3">Dòng Sản Phẩm</th>
                    <th className="p-3">Lệnh Sản Xuất (MO)</th>
                    <th className="p-3">Firmware & Git Commit</th>
                    <th className="p-3">Khách Hàng Đã Bàn Giao</th>
                    <th className="p-3">Hạn Bảo Hành</th>
                    <th className="p-3 text-right">Chi Tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    ...SAMPLE_SERIAL_DATABASE.map((item) => ({
                      serialNumber: item.serialNumber,
                      productName: item.productName,
                      manufacturingOrder: item.manufacturingOrder,
                      firmwareVersion: item.firmwareVersion,
                      customerName: item.customerName,
                      warrantyExpireDate: item.warrantyExpireDate
                    })),
                    ...erpContracts.flatMap((contract) =>
                      (contract.acceptances || []).flatMap((acceptance) =>
                        acceptance.items.flatMap((item) =>
                          expandSerialRange(item.serialRange).map((serialNumber) => ({
                            serialNumber,
                            productName: item.name,
                            manufacturingOrder: acceptance.code,
                            firmwareVersion: contract.code,
                            customerName: contract.partnerName,
                            warrantyExpireDate: (() => {
                              const start = (acceptance.date || '').trim();
                              if (!start) return 'Chưa có ngày';
                              const rawMonths = Number(contract.warrantyMonths);
                              const assumed = !Number.isFinite(rawMonths) || rawMonths <= 0;
                              const end = addMonthsToViDate(start, assumed ? 12 : rawMonths);
                              if (!end) return 'Chưa có ngày';
                              return assumed ? `${end} (đã tạm tính 12 tháng)` : end;
                            })()
                          }))
                        )
                      )
                    )
                  ].map((item) => (
                    <tr key={item.serialNumber} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-700">{item.serialNumber}</td>
                      <td className="p-3 font-medium text-slate-800">{item.productName}</td>
                      <td className="p-3 font-mono text-slate-600">{item.manufacturingOrder}</td>
                      <td className="p-3 font-mono text-slate-500 text-[11px]">{item.firmwareVersion}</td>
                      <td className="p-3 text-slate-700">{item.customerName}</td>
                      <td className="p-3 font-semibold text-emerald-700">{item.warrantyExpireDate}</td>
                      <td className="p-3 text-right">
                        <button
                          onClick={() => onOpenSerialTrace(item.serialNumber)}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-medium text-[11px]"
                        >
                          Truy xuất
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Báo giá sản xuất: Quản lý sản xuất gửi Kinh doanh (không bắt buộc) */}
      {activeSubsystem === '10_KE_HOACH_SX' && (
        <Suspense fallback={null}>
          <ProductionCostPanel source="SAN_XUAT" onShowToast={handleToast} />
        </Suspense>
      )}

      {/* 10: KE HOACH SAN XUAT (MRP & 23 LINES) */}
      {activeSubsystem === '10_KE_HOACH_SX' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Hoạch Định Nhu Cầu Vật Tư (MRP) & Lịch Trình 23 Dây Chuyền</h3>
              <p className="text-xs text-slate-500">
                Công thức tính: Lượng cần bổ sung = Nhu cầu BOM + Tồn an toàn - Tồn khả dụng chưa giữ - Hàng về trước hạn.
              </p>
            </div>
            <span className="px-3 py-1 bg-indigo-100 text-indigo-800 rounded-full font-mono text-xs font-bold">
              Công suất: 23 Dây chuyền (9 Đồng Nai + 14 Sunhouse)
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-blue-600" />
                Lịch Dây Chuyền & Lệnh Sản Xuất Đang Chạy
              </h4>
              <div className="space-y-2">
                <div className="p-3 bg-white rounded-lg border border-slate-200">
                  <div className="flex justify-between items-center mb-1">
                    <strong className="text-slate-900">MO-2026-0814: Lô 5.000 bộ MIG 4G C8i</strong>
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">Đang SMT Line 01-02</span>
                  </div>
                  <div className="text-slate-500 text-[11px]">Nhà máy Trảng Bom Đồng Nai • Ca ngày 8h • Vật tư đã cấp đủ 100%</div>
                </div>

                <div className="p-3 bg-white rounded-lg border border-slate-200">
                  <div className="flex justify-between items-center mb-1">
                    <strong className="text-slate-900">MO-2026-0820: Lô 30.000 chi tiết SoftShox V3</strong>
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded font-bold text-[10px]">Đang đúc khuôn Hòa An</span>
                  </div>
                  <div className="text-slate-500 text-[11px]">KCN Thuận Thành Bắc Ninh • Hoàn thành 18.500 / 30.000 chiếc</div>
                </div>
              </div>
            </div>

            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Cảnh Báo Thiếu Hàng & Vật Tư Chậm Tiến Độ
              </h4>
              <div className="p-3 bg-amber-50 text-amber-900 rounded-lg border border-amber-200 space-y-1 text-[11px]">
                <strong>Đơn hàng AVIC-MIG (Trạm biến áp):</strong>
                <p>
                  Thiếu 120 biến dòng KDE16080SLC dự kiến cập kho ngày 20/09/2026. Lịch lắp ráp tủ trung tâm lùi 2 ngày, không ảnh hưởng mốc giao hàng cuối.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 11: THUC HIEN SAN XUAT (11 CONG DOAN CHUAN) */}
      {activeSubsystem === '11_THUC_HIEN_SX' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Hệ Thống Thực Hiện Sản Xuất (MES) - 11 Công Đoạn Chuẩn MIG</h3>
              <p className="text-xs text-slate-500">
                Ghi nhận từng công đoạn, quét mã barcode/QR, nạp firmware bảo mật, kết quả FCT và kiểm tra xuất xưởng OQC.
              </p>
              <div className="mt-3">
                <PlanStatusStrip entity={selectedEntity} heading="Kế hoạch sản xuất / thực hiện trước khi vào chuyền" />
              </div>
            </div>
            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full font-mono text-xs font-bold">
              Tỷ lệ đạt lần đầu (FPY): 99,61%
            </span>
          </div>

          <div className="space-y-3">
            <QualityWorkflowPanel
              kind="scan"
              onShowToast={handleToast}
              requestStep={scanStepRequest}
              onRequestHandled={() => setScanStepRequest(null)}
            />
            {PRODUCTION_11_STEPS.map((step) => (
              <div
                key={step.step}
                className="p-4 bg-slate-50 hover:bg-white rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-blue-600 text-white font-mono font-bold flex items-center justify-center shrink-0 text-sm">
                    {step.step}
                  </span>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{step.name}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">{step.controlPoint}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 font-bold rounded-lg flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Chuẩn SOP
                  </span>
                  <button
                    onClick={() => setScanStepRequest(step.name)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
                  >
                    Quét Mã
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 12: CHAT LUONG (QA/QC) */}
      {activeSubsystem === '12_CHAT_LUONG' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Quản Lý Chất Lượng & Xử Lý Sản Phẩm Không Phù Hợp (QA/QC)</h3>
              <p className="text-xs text-slate-500">
                Kiểm tra IQC, IPQC và OQC. Quy trình xử lý lỗi: Ghi lỗi → Cách ly → Duyệt sửa/trả/bỏ → Kiểm lại → Giải phóng chất lượng.
              </p>
            </div>
          </div>
          <QualityWorkflowPanel kind="ncr" onShowToast={handleToast} />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
              <span className="text-slate-500 font-semibold block">Tỷ lệ lỗi (NG Rate)</span>
              <div className="text-2xl font-black text-emerald-600 font-mono">0,39%</div>
              <p className="text-[11px] text-slate-500">Giảm 7,48 lần từ mức 2,88% nhờ chuẩn hóa SMT</p>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
              <span className="text-slate-500 font-semibold block">Tỷ lệ thành phẩm đạt</span>
              <div className="text-2xl font-black text-blue-600 font-mono">99,61%</div>
              <p className="text-[11px] text-slate-500">Tăng từ 97,12% giai đoạn đầu 2025</p>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
              <span className="text-slate-500 font-semibold block">Hồ sơ giải phóng OQC đã ký</span>
              <div className="text-2xl font-black text-indigo-600 font-mono">148 Lô</div>
              <p className="text-[11px] text-slate-500">Mọi lần test được lưu vết bất biến</p>
            </div>
          </div>
        </div>
      )}

      {/* 13: TRIEN KHAI DU AN & GIAO VIEC (FIRESTORE SYNCED) */}
      {activeSubsystem === '13_TRIEN_KHAI_DA' && (
        <ProjectHRManager
          mode="projects"
          selectedEntity={selectedEntity}
          onShowToast={handleToast}
        />
      )}

      {/* 14: DICH VU SAU BAN HANG & BAO HANH */}
      {activeSubsystem === '14_DICH_VU_BAO_HANH' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Dịch Vụ Sau Bán Hàng, Bảo Hành & Cam Kết SLA</h3>
              <p className="text-xs text-slate-500">
                Phiếu bảo hành liên kết chặt chẽ với số Serial, bằng chứng giao hàng, lịch sử đổi thiết bị (serial cũ ↔ serial mới).
              </p>
            </div>
            <button
              onClick={() => setWarrantyLookupOpen(true)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <QrCode className="w-4 h-4" /> Tra Cứu Bảo Hành Theo Serial
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Headphones className="w-4 h-4 text-blue-600" />
                Chính Sách & Thời Hạn Bảo Hành
              </h4>
              <ul className="space-y-1.5 text-slate-600 list-disc list-inside text-[11px] leading-relaxed">
                <li>Thời hạn bảo hành mặc định: 24 tháng kể từ ngày ký biên bản nghiệm thu (theo hợp đồng).</li>
                <li>Hỗ trợ nâng cấp Firmware từ xa qua giao thức OTA không cần thu hồi thiết bị.</li>
                <li>Đổi thiết bị lỗi trong vòng 48h nếu xảy ra lỗi phần cứng nguyên nhân từ sản xuất.</li>
              </ul>
            </div>

            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600" />
                Cam Kết SLA Theo Hợp Đồng
              </h4>
              <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Thời gian tiếp nhận & phản hồi ban đầu:</span>
                  <strong className="text-blue-700">&le; 02 giờ làm việc</strong>
                </div>
                <div className="flex justify-between">
                  <span>Khắc phục sự cố phần mềm từ xa:</span>
                  <strong className="text-emerald-700">&le; 04 giờ làm việc</strong>
                </div>
                <div className="flex justify-between">
                  <span>Kỹ sư có mặt hiện trường (Nội thành):</span>
                  <strong className="text-indigo-700">&le; 24 giờ</strong>
                </div>
              </div>
            </div>
          </div>
          <WarrantySerialLookup open={warrantyLookupOpen} onClose={() => setWarrantyLookupOpen(false)} />
        </div>
      )}

      {/* 15: TAI CHINH QUAN TRI, PHIEU THU - PHIEU CHI & CONG NO (FIRESTORE SYNCED) */}
      {activeSubsystem === '15_TAI_CHINH' && (
        <FinanceManager
          selectedEntity={selectedEntity}
          onShowToast={handleToast}
        />
      )}

      {/* 16: NHAN SU & NANG LUC (FIRESTORE SYNCED) */}
      {activeSubsystem === '16_NHAN_SU' && (
        <ProjectHRManager
          mode="hr"
          selectedEntity={selectedEntity}
          onShowToast={handleToast}
        />
      )}

      {/* 17: TAI SAN QR, VONG DOI VAN PHONG, BIEN BAN A4 */}
      {activeSubsystem === '17_TAI_SAN' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở tài sản…</div>}>
          <OfficeAssetModule
            selectedEntity={selectedEntity}
            onShowToast={handleToast}
          />
        </Suspense>
      )}

      {/* 18: HO SO NANG LUC & CHUNG NHAN */}
      {activeSubsystem === '18_HO_SO_NANG_LUC' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Hồ Sơ Năng Lực, Bản Quyền & Chứng Nhận Hợp Chuẩn - Hợp Quy</h3>
              <p className="text-xs text-slate-500">
                Xuất bộ hồ sơ thầu tự động theo từng pháp nhân, khách hàng mục tiêu và thời điểm chốt.
              </p>
            </div>
            <button
              onClick={() => {
                void downloadXlsx('ho-so-thau.xlsx', [
                  ['Hạng mục', 'Chi tiết'],
                  ...CORE_PLATFORMS.map((item) => [item.name, item.certNumber])
                ], { sheetName: 'Hồ sơ thầu' })
                  .then(() => handleToast('Đã tải hồ sơ thầu dạng Excel.', 'success'))
                  .catch((error: unknown) => handleToast(xlsxFailureMessage(error), 'error'));
              }}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4" /> Xuất Hồ Sơ Thầu (Excel)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Award className="w-4 h-4 text-purple-600" />
                Văn Bằng Bảo Hộ Quyền Tác Giả Phần Mềm
              </h4>
              <div className="space-y-2">
                {CORE_PLATFORMS.map((cp, i) => (
                  <div key={i} className="p-3 bg-white rounded-lg border border-slate-200 space-y-0.5">
                    <div className="flex justify-between items-center">
                      <strong className="text-slate-900">{cp.name}</strong>
                      <span className="font-mono text-blue-700 font-bold">{cp.certNumber}</span>
                    </div>
                    <div className="text-slate-500 text-[11px]">Cấp năm {cp.certYear} bởi Cục Bản Quyền Tác Giả</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Chứng Nhận Hợp Chuẩn & Hợp Quy Thiết Bị
              </h4>
              <div className="space-y-2">
                <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-0.5">
                  <div className="flex justify-between items-center">
                    <strong className="text-slate-900">Hợp quy QCVN 31:2014/BGTVT (MIG 4G C8i)</strong>
                    <span className="font-mono text-emerald-700 font-bold">05/SXLR/2023/CĐBVN</span>
                  </div>
                  <div className="text-slate-500 text-[11px]">Cục Đường bộ Việt Nam cấp ngày 20/04/2023</div>
                </div>

                <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-0.5">
                  <div className="flex justify-between items-center">
                    <strong className="text-slate-900">Hợp quy QCVN 12:2015/BTTTT (C8i, C6i, M8i, M6i)</strong>
                    <span className="font-mono text-blue-700 font-bold">Bộ TTTT</span>
                  </div>
                  <div className="text-slate-500 text-[11px]">Chứng nhận thiết bị đầu cuối vô tuyến và di động</div>
                </div>

                <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-0.5">
                  <div className="flex justify-between items-center">
                    <strong className="text-slate-900">Chứng nhận ISO 9001:2015 & ISO 14001:2015</strong>
                    <span className="font-mono text-indigo-700 font-bold">Meritronics VN</span>
                  </div>
                  <div className="text-slate-500 text-[11px]">Sản xuất bảng mạch điện tử bo mạch PCB</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubsystem === '18_HO_SO_NANG_LUC' && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở tệp hồ sơ năng lực…</div>}>
          <LibraryPanel
            onShowToast={handleToast}
            root={CAPABILITY_ROOT}
            rootFolders={CAPABILITY_FOLDERS}
            moduleCode="18_HO_SO_NANG_LUC"
            title="Tệp hồ sơ năng lực"
            description="Bản scan chứng nhận ISO, hợp chuẩn hợp quy, văn bằng bản quyền, hồ sơ dự thầu. Tệp lưu chung kho Thư viện (Mục 22), thư mục Hồ sơ năng lực."
          />
        </Suspense>
      )}

      {/* 19: CONG VIEC VA PHE DUYET (APPROVAL WORKFLOW ENGINE) */}
      {activeSubsystem === '19_CONG_VIEC_PHE_DUYET' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Trung Tâm Phê Duyệt & Quản Lý Công Việc Đa Cấp</h3>
              <p className="text-xs text-slate-500">
                Quy trình chuẩn: Đề nghị → Trưởng bộ phận → Chuyên môn/Tài chính → Người có thẩm quyền → Thực hiện. Tách bạch trách nhiệm, không im lặng coi là đồng ý.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  const firstContract = erpContracts[0];
                  if (firstContract) {
                    openOnlineSigning('contract', firstContract.id);
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl font-bold bg-red-600 hover:bg-red-700 text-white text-xs shadow-xs transition-colors flex items-center gap-1.5"
              >
                <PenTool className="w-3.5 h-3.5" /> Cổng Ký Số 2 Bên (6 Văn Bản)
              </button>
              {myLedBlock && (
                <button
                  type="button"
                  title={myLedBlock.scope}
                  onClick={() => setApprovalMyBlockOnly((value) => !value)}
                  className={`px-3 py-1 rounded-full font-mono text-xs font-bold ${approvalMyBlockOnly ? 'bg-emerald-700 text-white' : 'bg-emerald-100 text-emerald-800'}`}
                >
                  Khối tôi phụ trách ({erpApprovals.filter((a) => a.status === 'Chờ phê duyệt' && inMyBlock(a)).length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setApprovalMineOnly((value) => !value)}
                className={`px-3 py-1 rounded-full font-mono text-xs font-bold ${approvalMineOnly ? 'bg-amber-600 text-white' : 'bg-amber-100 text-amber-800'}`}
              >
                Chờ tôi duyệt ({erpApprovals.filter((a) => a.status === 'Chờ phê duyệt' && canDecideApprovalItem(currentUser, a, canConfirmAccountingCash)).length})
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {erpApprovals.length < 0 && approvals.map((req) => (
              <div
                key={req.id}
                className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {req.id}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-800">
                        {req.subsystem}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        req.priority === 'HIGH' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        Ưu tiên: {req.priority}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900">{req.title}</h4>
                    <p className="text-slate-500 text-[11px]">
                      Người đề xuất: <strong>{req.submittedBy}</strong> • Ngày gửi: {req.submittedDate} • Pháp nhân: <strong>{req.entity}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    {req.amount && (
                      <div className="font-mono font-bold text-base text-slate-900">
                        {req.amount.toLocaleString('vi-VN')} đ
                      </div>
                    )}
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-block mt-1 ${
                      req.status === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : req.status === 'REJECTED'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {req.status === 'APPROVED' ? 'Đã Phê Duyệt' : req.status === 'REJECTED' ? 'Từ Chối' : 'Chờ Phê Duyệt'}
                    </span>
                  </div>
                </div>

                {/* Approver chain steps */}
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    Tuyến Phê Duyệt Trực Tuyến:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {req.approverChain.map((step, idx) => (
                      <div key={idx} className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-[11px]">
                        <div className="font-semibold text-slate-700">{step.level}</div>
                        <div className="text-slate-900 font-bold">{step.officer}</div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            step.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : step.status === 'PENDING'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}>
                            {step.status === 'APPROVED' ? 'Đã duyệt' : step.status === 'PENDING' ? 'Đang duyệt' : 'Chờ lượt'}
                          </span>
                          {step.date && <span className="text-slate-400 font-mono text-[10px]">{step.date.split(' ')[1]}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions for Pending Requests */}
                {req.status === 'PENDING' && canApprove && (
                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      onClick={() => onReject(req.id)}
                      className="px-4 py-2 bg-slate-200 hover:bg-red-100 text-slate-700 hover:text-red-700 font-semibold rounded-lg transition-colors"
                    >
                      Từ Chối / Trả Lại
                    </button>
                    <button
                      onClick={() => onApprove(req.id)}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Phê Duyệt Hồ Sơ
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <SalesThresholdBar entity={selectedEntity} />

          {/* Real-time Firestore Approval Queue (erp_approvals) */}
          {true && (
            <div className="pt-4 border-t border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm">
                Tờ Trình Nội Bộ Đồng Bộ Thời Gian Thực (<code>erp_approvals</code>)
              </h4>
              {erpApprovals.length === 0 && (
                <p className="text-slate-500">Chưa có tờ trình nào trên Firestore. Tạo báo giá, biên bản nghiệm thu hoặc bài CMS sẽ sinh tờ trình tại đây.</p>
              )}
              {[
                { key: 'primary', items: primaryApprovals },
                { key: 'cover', items: coverApprovals },
              ].map((group) =>
                group.key === 'cover' && group.items.length === 0 ? null : (
              <div key={group.key} className="space-y-2">
                {group.key === 'cover' && (
                  <div>
                    <h4 className="font-bold text-slate-900">Duyệt thay</h4>
                    <p className="text-[11px] text-slate-500">
                      Phiếu trình Trưởng phòng KD. Ban Tổng Giám đốc được duyệt thay khi phòng chưa có trưởng phòng.
                    </p>
                  </div>
                )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {group.items.map((ap) => {
                  const hrProfile = isHrEmployeeApproval(ap);
                  return (
                  <div
                    key={ap.id}
                    onClick={hrProfile ? () => setHrProfileApprovalId(ap.id) : undefined}
                    className={`p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3${hrProfile ? ' cursor-pointer hover:border-blue-300' : ''}`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                          {ap.id}
                        </span>
                        <span className="text-slate-600 font-semibold">{ap.dept}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            ap.status === 'Đã phê duyệt'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ap.status === 'Từ chối'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {viLabel(ap.status)}
                        </span>
                        <OverdueBadge item={ap} />
                      </div>
                      {hrProfile ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setHrProfileApprovalId(ap.id);
                          }}
                          className="font-bold text-slate-900 mt-1 text-left hover:text-blue-800"
                        >
                          {ap.title}
                        </button>
                      ) : (
                        <div className="font-bold text-slate-900 mt-1">{ap.title}</div>
                      )}
                      {ap.brief && ap.sourceType === 'erp_asset_office' && (
                        <p className="mt-1 text-[11px] text-slate-600 whitespace-pre-wrap">{ap.brief}</p>
                      )}
                      <ApprovalSalesBody item={ap} />
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Người trình: <strong>{ap.requester}</strong> • Ngày: {ap.createdAt}
                        {!hrProfile && ap.sourceId ? ` • Hồ sơ ${ap.moduleCode || ''} ${ap.sourceType || ''} ${ap.sourceId}` : ''}
                      </div>
                    </div>
                    {(hrProfile || ap.status === 'Chờ phê duyệt') && (
                      <div className="flex flex-col items-end gap-2" onClick={(event) => event.stopPropagation()}>
                        {hrProfile && (
                          <button
                            type="button"
                            onClick={() => setHrProfileApprovalId(ap.id)}
                            className="px-3 py-1.5 bg-white border border-slate-300 hover:border-blue-400 text-slate-800 rounded-lg font-semibold"
                          >
                            Xem hồ sơ
                          </button>
                        )}
                        {ap.status === 'Chờ phê duyệt' && canDecideApprovalItem(currentUser, ap, canConfirmAccountingCash) && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setRejectApprovalId(ap.id)}
                              className="px-3 py-1.5 bg-slate-200 hover:bg-red-100 text-slate-700 hover:text-red-700 rounded-lg font-semibold"
                            >
                              Từ chối
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (needsPriceConfirm(ap)) {
                                  handleToast('Chờ TCKT xác nhận giá rồi mới duyệt giá bán.', 'error');
                                  return;
                                }
                                if (headReviewBlocksApproval(ap)) {
                                  handleToast('Đơn R&D: chờ Trưởng phòng KD đồng ý rồi mới duyệt.', 'error');
                                  return;
                                }
                                if (isSalesProcessKind(ap.kind)) {
                                  setApproveCommentId(ap.id);
                                  return;
                                }
                                try {
                                  await decideApproval(ap.id, 'Đã phê duyệt');
                                  handleToast(`Đã phê duyệt tờ trình ${ap.id} trên Firestore!`, 'success');
                                } catch (err) {
                                  handleToast(err instanceof Error ? err.message : 'Không phê duyệt được.', 'error');
                                }
                              }}
                              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold"
                            >
                              Phê duyệt
                            </button>
                          </div>
                        )}
                        {ap.status === 'Chờ phê duyệt' && !canDecideApprovalItem(currentUser, ap, canConfirmAccountingCash) && (
                          <span className="text-[10px] font-semibold text-slate-500">
                            {ap.requesterUid && ap.requesterUid === currentUser?.id
                              ? 'Không tự duyệt hồ sơ do mình lập.'
                              : ap.sourceType === 'erp_finance_entries' || ap.moduleCode === '15_TAI_CHINH'
                                ? 'Phiếu chi cần Kế toán trưởng hoặc Ban Giám đốc.'
                                : 'Chờ đúng vai trò duyệt.'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
              </div>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* 20: QUAN TRI HE THONG, CAP QUYEN PHONG BAN & DANH SACH DANG NHAP GOOGLE */}
      {activeSubsystem === '20_QUAN_TRI_HE_THONG' && (
        <div className="space-y-6">
          <RBACAccessManager
            onShowToast={handleToast}
            onOpenLoginModal={() => onOpenGoogleLogin && onOpenGoogleLogin()}
          />

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Hạ Tầng Tích Hợp Nội Bộ & Quy Tắc Bảo Mật Nguyên Tắc MIG</h3>
                <p className="text-xs text-slate-500">
                  Kiểm soát truy cập theo vai trò kết hợp pháp nhân. Nhật ký lưu vết ai làm gì, khi nào, dữ liệu trước và sau thay đổi.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
                <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Lock className="w-4 h-4 text-blue-600" />
                  Ma Trận Phân Quyền Vai Trò Theo Tài Liệu Thiết Kế
                </h4>
                <div className="space-y-2 text-[11px]">
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                    <strong className="text-slate-900">Ban Quản Trị Hệ Thống & Ban Tổng Giám Đốc (TS. Hà Trần Minh • ThS. Sử Từ Tân):</strong> Toàn quyền {SUBSYSTEMS.length}/{SUBSYSTEMS.length} phân hệ, quản lý danh sách đăng nhập Google, cấp quyền phòng ban và ký số pháp nhân.
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                    <strong className="text-slate-900">Kinh Doanh:</strong> Quản lý CRM, báo giá, hợp đồng. Bị chặn xem chi tiết BOM, lương và mã nguồn.
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                    <strong className="text-slate-900">Khối R&D:</strong> Quyền theo dự án được giao. Quyền phát hành sản xuất tách rời quyền sửa bản vẽ.
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                    <strong className="text-slate-900">Phòng Mua Hàng & Kho:</strong> Kho không tự duyệt thanh toán; mua hàng không tự giải phóng lô lỗi.
                  </div>
                </div>
              </div>

              <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 text-xs">
                <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Settings className="w-4 h-4 text-indigo-600" />
                  Trạng Thái Kết Nối Các Nền Tảng (Integrations)
                </h4>
                <div className="space-y-2 text-[11px]">
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex justify-between items-center">
                    <div>
                      <div className="font-bold text-slate-900">GitLab Nội Bộ (Hà Nội Server)</div>
                      <span className="text-slate-500">Nguồn mã nguồn phần mềm và firmware</span>
                    </div>
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">Trực tuyến</span>
                  </div>

                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex justify-between items-center">
                    <div>
                      <div className="font-bold text-slate-900">VN - Smart Manufacturing Execution (VN-SME)</div>
                      <span className="text-slate-500">Thu thập dữ liệu 23 Line máy SMT/FCT</span>
                    </div>
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">Đã kết nối</span>
                  </div>

                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex justify-between items-center">
                    <div>
                      <div className="font-bold text-slate-900">MIG Smartcar Platform Telematics API</div>
                      <span className="text-slate-500">Giám sát xe C8i, C08 CSGT và PCCC</span>
                    </div>
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">Thời gian thực</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}
      <HrEmployeeProfileDialog
        approvalId={hrProfileApprovalId}
        approvals={erpApprovals}
        employees={erpEmployees}
        onClose={() => setHrProfileApprovalId(null)}
      />
      <RejectReasonDialog
        open={!!approveCommentId}
        title="Phê duyệt tờ trình"
        message="Ý kiến được lưu cùng tờ trình giá, nhận đơn hoặc kế hoạch."
        fieldLabel="Ý kiến phê duyệt"
        confirmLabel="Phê duyệt"
        onClose={() => setApproveCommentId(null)}
        onConfirm={async (reason) => {
          if (!approveCommentId) return;
          try {
            await decideApproval(approveCommentId, 'Đã phê duyệt', reason);
            handleToast(`Đã phê duyệt tờ trình ${approveCommentId}.`, 'success');
            setApproveCommentId(null);
          } catch (err) {
            handleToast(err instanceof Error ? err.message : 'Không phê duyệt được.', 'error');
          }
        }}
      />
      <RejectReasonDialog
        open={!!rejectApprovalId}
        title="Từ chối tờ trình"
        message="Lý do được lưu cùng tờ trình."
        onClose={() => setRejectApprovalId(null)}
        onConfirm={async (reason) => {
          if (!rejectApprovalId) return;
          try {
            await decideApproval(rejectApprovalId, 'Từ chối', reason);
            handleToast(`Đã từ chối tờ trình ${rejectApprovalId}.`, 'info');
            setRejectApprovalId(null);
          } catch (err) {
            handleToast(err instanceof Error && !err.message.startsWith('{') ? err.message : 'Không từ chối được: hệ thống chưa cho phép ghi. Thử lại hoặc báo quản trị.', 'error');
          }
        }}
      />
      <ConfirmDialog
        open={!!cmsToDelete}
        title="Xóa bài viết?"
        message={cmsToDelete ? `Xóa bài viết ${cmsToDelete} khỏi hệ thống?` : ''}
        busy={deletingCms}
        onClose={() => setCmsToDelete(null)}
        onConfirm={async () => {
          if (!cmsToDelete) return;
          setDeletingCms(true);
          try {
            await deleteCmsPost(cmsToDelete);
            handleToast(`Đã xóa bài viết ${cmsToDelete}!`, 'info');
            setCmsToDelete(null);
          } catch (err) {
            handleToast(err instanceof Error ? err.message : 'Không xóa được bài viết.', 'error');
          } finally {
            setDeletingCms(false);
          }
        }}
      />
    </div>
  );
};
