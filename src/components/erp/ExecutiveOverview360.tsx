import React, { useState } from 'react';
import { SubsystemCode, LegalEntityId } from '../../types/mig';
import {
  LEGAL_ENTITIES,
  SUBSYSTEMS,
  PRODUCTS_LIST,
  FINANCIAL_DATA,
  PRODUCTION_11_STEPS,
  NPI_PHASES,
  RD_EQUIPMENT_BY_DEPT,
  PERSONNEL_STRUCTURE,
  CORE_PLATFORMS
} from '../../data/migData';
import { useERP } from '../../context/ERPContext';
import { selectPendingApprovals } from '../../utils/pendingApprovals';
import { isBookedExpense, isConfirmedReceipt } from '../../utils/financeReceipt';
import { approvedCredits } from '../../utils/afterSale';
import { pipelineTotals } from '../../utils/leadStageChange';
import { agingReport, vietnamTodayIso } from '../../utils/receivables';
import { DemoDataBanner } from '../common/DemoDataBanner';
import { getSubsystemTheme } from '../../config/subsystemColors';
import {
  UI_BRAND,
  UI_BRAND_SOFT,
  UI_DANGER,
  UI_SERIES,
  UI_SLATE,
  UI_SUCCESS,
  UI_WARNING
} from '../../config/uiPalette';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Building2,
  DollarSign,
  TrendingUp,
  Briefcase,
  FileText,
  PenTool,
  Cpu,
  Factory,
  ShieldCheck,
  Boxes,
  QrCode,
  Users,
  CheckSquare,
  Crown,
  ChevronRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Eye,
  ArrowUpRight,
  Layers,
  Award,
  Headphones,
  Wallet,
  Scale,
  Compass,
  Activity,
  Lock,
  Sparkles,
  Wrench,
  Truck,
  BarChart3,
  PieChart as PieChartIcon
} from 'lucide-react';

interface ExecutiveOverview360Props {
  selectedEntity: LegalEntityId;
  onSelectSubsystem: (code: SubsystemCode) => void;
  onOpenSerialTrace: (serial?: string) => void;
  onOpenGoogleLogin?: () => void;
  onShowToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type ExecutiveAngle =
  | 'ALL_360'
  | 'FINANCE_ENTITIES'
  | 'BUSINESS_LEGAL'
  | 'RD_MANUFACTURING'
  | 'SUPPLY_QR_ASSETS'
  | 'PROJECTS_HR_APPROVALS'
  | 'SUPREME_RBAC';

export const ExecutiveOverview360: React.FC<ExecutiveOverview360Props> = ({
  selectedEntity,
  onSelectSubsystem,
  onOpenSerialTrace,
  onOpenGoogleLogin,
  onShowToast
}) => {
  const {
    customers,
    leads,
    quotes,
    contracts,
    payments,
    expenses,
    tasks,
    employees,
    assets,
    approvals,
    userAccounts,
    deptPermissions,
    loginLogs,
    currentUser,
    isSupremeAdmin,
    openOnlineSigning,
    openAssetQrVerify
  } = useERP();

  const [activeAngle, setActiveAngle] = useState<ExecutiveAngle>('ALL_360');
  const [chartEntityFilter, setChartEntityFilter] = useState<'ALL' | 'MIG' | 'MVN' | 'MSG'>('ALL');
  const [chartsOpen, setChartsOpen] = useState(false);

  const deptCode = currentUser?.departmentCode;
  const seeGroupFinance = Boolean(
    isSupremeAdmin ||
      deptCode === 'BAN_TONG_GIAM_DOC' ||
      deptCode === 'PHONG_TAI_CHINH_KE_TOAN'
  );
  const seeCommercial = seeGroupFinance || deptCode === 'PHONG_KINH_DOANH';
  const scopedEntity =
    seeGroupFinance
      ? selectedEntity
      : currentUser?.entity && currentUser.entity !== 'ALL'
      ? currentUser.entity
      : 'MIG';
  const inScope = <T extends { entity?: string }>(items: T[]) => {
    if (seeGroupFinance && selectedEntity === 'ALL') return items;
    return items.filter((item) => item.entity === scopedEntity);
  };
  const scopedLeads = inScope(leads);
  const scopedQuotes = inScope(quotes);
  const scopedContracts = inScope(contracts);
  const scopedPayments = inScope(payments);

  // --- Computed Real-Time Enterprise Metrics ---
  const totalPipelineValue = seeCommercial ? pipelineTotals(scopedLeads).value : 0;
  const totalQuoteValue = seeCommercial
    ? scopedQuotes.reduce((sum, q) => sum + (q.totalAmount || 0), 0)
    : 0;
  const totalContractValue = seeCommercial
    ? scopedContracts.reduce((sum, c) => sum + (c.value || 0), 0)
    : 0;
  const totalPaidValue = seeCommercial
    ? scopedContracts.reduce((sum, c) => sum + (c.paidAmount || 0), 0)
    : 0;
  // Cùng cách tính với báo cáo công nợ: chỉ hợp đồng đã ký, đã trừ giảm trừ được duyệt.
  const totalReceivableValue = seeCommercial
    ? agingReport({
        asOf: vietnamTodayIso(),
        contracts: scopedContracts,
        credits: approvedCredits(approvals as unknown as Array<Record<string, unknown>>)
      }).totals.outstanding
    : 0;
  const bookedExpenses = inScope(expenses).filter(isBookedExpense);
  const totalExpenseValue = bookedExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);
  const totalReceiptsCount = seeCommercial ? scopedPayments.filter(isConfirmedReceipt).length : 0;

  // Closed-loop legal document counts across the caller's scope
  const totalAnnexes = scopedContracts.reduce((s, c) => s + (c.annexes?.length || 0), 0);
  const totalAcceptances = scopedContracts.reduce((s, c) => s + (c.acceptances?.length || 0), 0);
  const totalPaymentRequests = scopedContracts.reduce((s, c) => s + (c.paymentRequests?.length || 0), 0);
  const totalLiquidations = scopedContracts.reduce((s, c) => s + (c.liquidation ? 1 : 0), 0);
  const fullySignedContracts = scopedContracts.filter(
    c => Boolean(c.partyASignature?.signatureDataUrl) && Boolean(c.partyBSignature?.signatureDataUrl)
  ).length;

  // Financial 2025 consolidated metrics (MIG + MVN + MSG)
  const finMIG2025 = FINANCIAL_DATA.MIG[2];
  const finMVN2025 = FINANCIAL_DATA.MVN[2];
  const finMSG2025 = FINANCIAL_DATA.MSG[2];
  const consolidatedRevenue2025 = finMIG2025.revenue + finMVN2025.revenue + finMSG2025.revenue;
  const consolidatedGrossProfit2025 =
    finMIG2025.grossProfit + finMVN2025.grossProfit + finMSG2025.grossProfit;
  const consolidatedNetProfit2025 =
    finMIG2025.netProfit + finMVN2025.netProfit + finMSG2025.netProfit;
  const consolidatedAssets2025 =
    finMIG2025.totalAssets + finMVN2025.totalAssets + finMSG2025.totalAssets;

  const pendingApprovals = selectPendingApprovals(approvals);
  const supremeAdmins = userAccounts.filter(
    u =>
      u.email.toLowerCase() !== 'caoanh104@gmail.com' &&
      (u.departmentCode === 'BAN_TONG_GIAM_DOC' || u.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN')
  ).slice(0, 3);

  const formatBillion = (val?: number | null) =>
    `${((Number(val) || 0) / 1_000_000_000).toFixed(2).replace('.', ',')} Tỷ`;
  const formatCurrency = (val?: number | null) =>
    `${(Number(val) || 0).toLocaleString('vi-VN')} đ`;

  // --- Executive Chart Data Series (Audited 2023-2025 + 2026 Plan) ---
  const financialChartData = [
    {
      year: 'Năm 2023',
      MIG: Number((FINANCIAL_DATA.MIG[0].revenue / 1e9).toFixed(2)),
      MVN: Number((FINANCIAL_DATA.MVN[0].revenue / 1e9).toFixed(2)),
      MSG: Number((FINANCIAL_DATA.MSG[0].revenue / 1e9).toFixed(2)),
      totalRevenue: Number(
        (
          (FINANCIAL_DATA.MIG[0].revenue +
            FINANCIAL_DATA.MVN[0].revenue +
            FINANCIAL_DATA.MSG[0].revenue) /
          1e9
        ).toFixed(2)
      ),
      grossProfit: Number(
        (
          (FINANCIAL_DATA.MIG[0].grossProfit +
            FINANCIAL_DATA.MVN[0].grossProfit +
            FINANCIAL_DATA.MSG[0].grossProfit) /
          1e9
        ).toFixed(2)
      ),
      netProfit: Number(
        (
          (FINANCIAL_DATA.MIG[0].netProfit +
            FINANCIAL_DATA.MVN[0].netProfit +
            FINANCIAL_DATA.MSG[0].netProfit) /
          1e9
        ).toFixed(2)
      )
    },
    {
      year: 'Năm 2024',
      MIG: Number((FINANCIAL_DATA.MIG[1].revenue / 1e9).toFixed(2)),
      MVN: Number((FINANCIAL_DATA.MVN[1].revenue / 1e9).toFixed(2)),
      MSG: Number((FINANCIAL_DATA.MSG[1].revenue / 1e9).toFixed(2)),
      totalRevenue: Number(
        (
          (FINANCIAL_DATA.MIG[1].revenue +
            FINANCIAL_DATA.MVN[1].revenue +
            FINANCIAL_DATA.MSG[1].revenue) /
          1e9
        ).toFixed(2)
      ),
      grossProfit: Number(
        (
          (FINANCIAL_DATA.MIG[1].grossProfit +
            FINANCIAL_DATA.MVN[1].grossProfit +
            FINANCIAL_DATA.MSG[1].grossProfit) /
          1e9
        ).toFixed(2)
      ),
      netProfit: Number(
        (
          (FINANCIAL_DATA.MIG[1].netProfit +
            FINANCIAL_DATA.MVN[1].netProfit +
            FINANCIAL_DATA.MSG[1].netProfit) /
          1e9
        ).toFixed(2)
      )
    },
    {
      year: 'Năm 2025',
      MIG: Number((FINANCIAL_DATA.MIG[2].revenue / 1e9).toFixed(2)),
      MVN: Number((FINANCIAL_DATA.MVN[2].revenue / 1e9).toFixed(2)),
      MSG: Number((FINANCIAL_DATA.MSG[2].revenue / 1e9).toFixed(2)),
      totalRevenue: Number(
        (
          (FINANCIAL_DATA.MIG[2].revenue +
            FINANCIAL_DATA.MVN[2].revenue +
            FINANCIAL_DATA.MSG[2].revenue) /
          1e9
        ).toFixed(2)
      ),
      grossProfit: Number(
        (
          (FINANCIAL_DATA.MIG[2].grossProfit +
            FINANCIAL_DATA.MVN[2].grossProfit +
            FINANCIAL_DATA.MSG[2].grossProfit) /
          1e9
        ).toFixed(2)
      ),
      netProfit: Number(
        (
          (FINANCIAL_DATA.MIG[2].netProfit +
            FINANCIAL_DATA.MVN[2].netProfit +
            FINANCIAL_DATA.MSG[2].netProfit) /
          1e9
        ).toFixed(2)
      )
    },
    {
      year: 'KH 2026F',
      MIG: 28.5,
      MVN: 298.0,
      MSG: 39.0,
      totalRevenue: 365.5,
      grossProfit: 74.2,
      netProfit: 42.8
    }
  ];

  // Cashflow & Commercial Pipeline Trend across Quarters (in Billion VND)
  const cashflowTrendData = [
    { quarter: 'Q1/2025', kyMoi: 52.4, thucThu: 44.8, chiPhi: 36.2, luyKeLN: 6.1 },
    { quarter: 'Q2/2025', kyMoi: 68.2, thucThu: 59.5, chiPhi: 47.1, luyKeLN: 13.4 },
    { quarter: 'Q3/2025', kyMoi: 79.8, thucThu: 71.2, chiPhi: 55.8, luyKeLN: 21.2 },
    { quarter: 'Q4/2025', kyMoi: 90.5, thucThu: 84.6, chiPhi: 64.9, luyKeLN: 29.35 },
    { quarter: 'Q1/2026', kyMoi: 86.0, thucThu: 78.4, chiPhi: 58.2, luyKeLN: 34.8 },
    {
      quarter: 'Quý 2/2026 (đang chạy)',
      // Số minh họa như các quý trước. Không trộn số hợp đồng thật vào đây.
      kyMoi: 94.5,
      thucThu: 85.2,
      chiPhi: 62.4,
      luyKeLN: 41.6
    }
  ];

  // 11-Step MES Electronic Production Output & First Pass Yield (FPY %)
  const mesStepChartData = [
    { step: '1.IQC', sanLuong: 126.4, fpy: 99.82 },
    { step: '2.SPI', sanLuong: 125.9, fpy: 99.74 },
    { step: '3.SMT', sanLuong: 125.5, fpy: 99.65 },
    { step: '4.Reflow', sanLuong: 125.2, fpy: 99.78 },
    { step: '5.AOI', sanLuong: 124.9, fpy: 99.48 },
    { step: '6.DIP', sanLuong: 124.7, fpy: 99.62 },
    { step: '7.FW', sanLuong: 124.6, fpy: 99.88 },
    { step: '8.FCT', sanLuong: 124.5, fpy: 99.52 },
    { step: '9.Potting', sanLuong: 124.4, fpy: 99.79 },
    { step: '10.OQC', sanLuong: 124.3, fpy: 99.91 },
    { step: '11.Pack', sanLuong: 124.28, fpy: 99.96 }
  ];

  // R&D 6 Specialized Divisions Investment & Equipment Distribution
  const rdPieColors = [...UI_SERIES];
  const rdEquipmentChartData = RD_EQUIPMENT_BY_DEPT.map((item, idx) => ({
    name: item.dept.split(' (')[0],
    fullName: item.dept,
    count: item.count,
    valueBillion: Number((item.value / 1e9).toFixed(2)),
    color: rdPieColors[idx % rdPieColors.length]
  }));

  const ANGLES: {
    id: ExecutiveAngle;
    label: string;
    shortDesc: string;
    badge: string;
    colorClass: string;
    activeClass: string;
    icon: React.ReactNode | null;
  }[] = [
    {
      id: 'ALL_360',
      label: 'Toàn Cảnh 360° (Đa Góc Độ)',
      shortDesc: 'Nhìn tổng thể 6 trụ cột chiến lược trên 1 màn hình',
      badge: `${SUBSYSTEMS.length} Phân hệ`,
      colorClass: 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50',
      activeClass: 'bg-blue-700 text-white border-transparent',
      icon: null
    },
    {
      id: 'FINANCE_ENTITIES',
      label: '1. Tài Chính & 3 Pháp Nhân',
      shortDesc: 'Doanh thu, dòng tiền, công nợ & MIG-MVN-MSG',
      badge: '290,88 Tỷ',
      colorClass: 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50',
      activeClass: 'bg-blue-700 text-white border-transparent',
      icon: null
    },
    {
      id: 'BUSINESS_LEGAL',
      label: '2. Kinh Doanh & Pháp Lý Ký Số',
      shortDesc: 'Phễu CRM → Báo giá → Hợp đồng → Nghiệm thu → Thanh lý',
      badge: `${contracts.length} HĐKT`,
      colorClass: 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50',
      activeClass: 'bg-blue-700 text-white border-transparent',
      icon: null
    },
    {
      id: 'RD_MANUFACTURING',
      label: '3. R&D, NPI & Sản Xuất MES',
      shortDesc: '6 Khối R&D, 8 bước NPI, 23 Line SMT & FPY 99,61%',
      badge: '99,61% FPY',
      colorClass: 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50',
      activeClass: 'bg-blue-700 text-white border-transparent',
      icon: null
    },
    {
      id: 'SUPPLY_QR_ASSETS',
      label: '4. Chuỗi Cung Ứng & Tài Sản QR',
      shortDesc: 'Mua hàng, Kho 124.282 Serial & Thiết bị định danh QR',
      badge: `${assets.length} Mã QR`,
      colorClass: 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50',
      activeClass: 'bg-blue-700 text-white border-transparent',
      icon: null
    },
    {
      id: 'PROJECTS_HR_APPROVALS',
      label: '5. Dự Án, Nhân Sự & Phê Duyệt',
      shortDesc: '109 Nhân sự, tiến độ dự án, SLA bảo hành & Duyệt đa cấp',
      badge: `${pendingApprovals.length} Chờ duyệt`,
      colorClass: 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50',
      activeClass: 'bg-blue-700 text-white border-transparent',
      icon: null
    },
    {
      id: 'SUPREME_RBAC',
      label: '6. Quản Trị Tối Cao & RBAC',
      shortDesc: '3 Admin Tối Cao, 9 Phòng ban & Nhật ký Google OAuth',
      badge: `${userAccounts.length} Tài khoản`,
      colorClass: 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50',
      activeClass: 'bg-blue-700 text-white border-transparent',
      icon: null
    }
  ];

  const showSection = (angle: ExecutiveAngle) => activeAngle === angle;
  const [matrixOpen, setMatrixOpen] = useState(false);

  return (
    <div className="space-y-6">
      <DemoDataBanner />
      {/* 1. 6-PILLAR PULSE STRIP WITH REAL-TIME TELEMETRY SPARKLINES */}
      <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-slate-800/90 bg-slate-900/60">
          {/* Pillar 1: Consolidated Finance */}
          <div
            onClick={() => setActiveAngle('FINANCE_ENTITIES')}
            className="p-4 hover:bg-slate-800/60 cursor-pointer transition-colors group"
          >
            <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              1. Tài chính
            </div>
            <div className="text-xl font-black font-mono text-white">
              {seeGroupFinance ? formatBillion(consolidatedRevenue2025) : '—'}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>{seeGroupFinance ? `LN Ròng: ${formatBillion(consolidatedNetProfit2025)}` : 'Ngoài phạm vi phòng ban'}</span>
              <span className="text-slate-200 font-bold">+77,7%</span>
            </div>
          </div>

          {/* Pillar 2: Business & Legal Contracts */}
          <div
            onClick={() => setActiveAngle('BUSINESS_LEGAL')}
            className="p-4 hover:bg-slate-800/60 cursor-pointer transition-colors group"
          >
            <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              2. Kinh doanh
            </div>
            <div className="text-xl font-black font-mono text-white">
              {seeCommercial ? formatBillion(totalContractValue) : '—'}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>{seeCommercial ? `${scopedContracts.length} HĐ • ${scopedQuotes.length} Báo giá` : 'Không hiện doanh số'}</span>
              <span className="text-slate-200 font-bold">{seeCommercial ? `${scopedLeads.length} Cơ hội` : ''}</span>
            </div>
          </div>

          {/* Pillar 3: R&D & NPI */}
          <div
            onClick={() => setActiveAngle('RD_MANUFACTURING')}
            className="p-4 hover:bg-slate-800/60 cursor-pointer transition-colors group"
          >
            <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              3. Sản xuất
            </div>
            <div className="text-xl font-black font-mono text-white">
              99,61% <span className="text-xs font-bold text-slate-300">FPY</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>23 Line SMT • 8 Sản phẩm</span>
              <span className="text-slate-200 font-bold">124.282 SP</span>
            </div>
          </div>

          {/* Pillar 4: Supply Chain & QR Assets */}
          <div
            onClick={() => setActiveAngle('SUPPLY_QR_ASSETS')}
            className="p-4 hover:bg-slate-800/60 cursor-pointer transition-colors group"
          >
            <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              4. Kho & QR
            </div>
            <div className="text-xl font-black font-mono text-white">
              2.376 <span className="text-xs font-bold text-slate-300">Tài sản</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>159 Thiết bị Lab R&D</span>
              <span className="text-slate-200 font-bold">{assets.length} Tem QR</span>
            </div>
          </div>

          {/* Pillar 5: HR, Projects & Approvals */}
          <div
            onClick={() => setActiveAngle('PROJECTS_HR_APPROVALS')}
            className="p-4 hover:bg-slate-800/60 cursor-pointer transition-colors group"
          >
            <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              5. Nhân sự
            </div>
            <div className="text-xl font-black font-mono text-white">
              {PERSONNEL_STRUCTURE.total} <span className="text-xs font-bold text-slate-300">Nhân sự</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>{tasks.length} Công việc dự án</span>
              <span className="text-amber-300 font-bold">{pendingApprovals.length} Chờ duyệt</span>
            </div>
          </div>

          {/* Pillar 6: Supreme Admin & RBAC Security */}
          <div
            onClick={() => setActiveAngle('SUPREME_RBAC')}
            className="p-4 hover:bg-slate-800/60 cursor-pointer transition-colors group"
          >
            <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              6. Phân quyền
            </div>
            <div className="text-xl font-black font-mono text-white">
              {supremeAdmins.length} <span className="text-xs font-bold text-slate-300">Tối Cao</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>{deptPermissions.length} Phòng ban</span>
              <span className="text-slate-200 font-bold">{userAccounts.length} Email Google</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. MULTI-ANGLE PERSPECTIVE SWITCHER BAR */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-2 px-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            Góc nhìn quản trị
          </span>
          {activeAngle !== 'ALL_360' && (
            <button
              onClick={() => setActiveAngle('ALL_360')}
              className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
            >
              Về tổng quan <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {ANGLES.map(angle => {
            const isActive = activeAngle === angle.id;
            return (
              <button
                key={angle.id}
                onClick={() => setActiveAngle(angle.id)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors flex items-center gap-2 ${
                  isActive ? angle.activeClass : angle.colorClass
                }`}
              >
                <span>{angle.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-extrabold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-white/80 text-slate-700'
                  }`}
                >
                  {angle.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          2.5 TRUNG TÂM BIỂU ĐỒ & ĐỒ THỊ PHÂN TÍCH ĐIỀU HÀNH THỜI GIAN THỰC (BI CHARTS DECK)
         ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">Biểu đồ phân tích điều hành</h3>
            <p className="text-[11px] text-slate-400">Hợp nhất 3 pháp nhân: MIG, MVN, MSG</p>
          </div>
          <button
            type="button"
            onClick={() => setChartsOpen((open) => !open)}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold"
          >
            {chartsOpen ? 'Thu gọn biểu đồ' : 'Hiện biểu đồ'}
          </button>

          {chartsOpen && (
          <div className="flex items-center gap-1.5 bg-slate-800/90 p-1 rounded-xl border border-slate-700 text-xs">
            {(['ALL', 'MIG', 'MVN', 'MSG'] as const).map(ent => (
              <button
                key={ent}
                onClick={() => setChartEntityFilter(ent)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                  chartEntityFilter === ent
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                }`}
              >
                {ent === 'ALL' ? 'Hợp nhất (3 Pháp nhân)' : ent}
              </button>
            ))}
          </div>
          )}
        </div>

        {/* 4 Interactive Charts Grid */}
        {chartsOpen && (
        <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 bg-slate-50/50">
          <DemoDataBanner className="xl:col-span-12" message="Bốn biểu đồ dưới đây là số minh họa. Số hợp đồng, thực thu, phải thu và phễu ghi cạnh biểu đồ 02 lấy từ dữ liệu đang có." />
          {/* CHART 1: 3-ENTITY REVENUE & PROFIT GROWTH (2023 - 2026F) */}
          <div className="xl:col-span-6 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Biểu Đồ 01 • Tăng Trưởng Tài Chính Hợp Nhất (Tỷ VNĐ)
                </span>
                <h4 className="text-sm font-black text-slate-900 mt-1">
                  Đồ Thị Doanh Thu 3 Pháp Nhân (MIG • MVN • MSG) & Lợi Nhuận Sau Thuế
                </h4>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono font-black text-emerald-600">
                  290,88 Tỷ (2025) → 365,50 Tỷ (2026F)
                </div>
                <div className="text-[10px] text-slate-500">CAGR Doanh thu: +121,4%/năm</div>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={financialChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="grossProfitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={UI_SUCCESS} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={UI_SUCCESS} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fontWeight: 700, fill: '#334155' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit=" Tỷ" />
                  <Tooltip isAnimationActive={false}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px'
                    }}
                    formatter={(value: unknown) => [`${Number(value ?? 0).toLocaleString('vi-VN')} Tỷ VNĐ`, '']}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                  {(chartEntityFilter === 'ALL' || chartEntityFilter === 'MVN') && (
                    <Bar isAnimationActive={false} dataKey="MVN" name="Meritronics VN (MVN)" stackId="rev" fill={UI_BRAND} radius={[0, 0, 0, 0]} barSize={32} />
                  )}
                  {(chartEntityFilter === 'ALL' || chartEntityFilter === 'MSG') && (
                    <Bar isAnimationActive={false} dataKey="MSG" name="Meritronics SG (MSG)" stackId="rev" fill={UI_SLATE} radius={[0, 0, 0, 0]} barSize={32} />
                  )}
                  {(chartEntityFilter === 'ALL' || chartEntityFilter === 'MIG') && (
                    <Bar isAnimationActive={false} dataKey="MIG" name="MIG Solutions (Mẹ)" stackId="rev" fill={UI_BRAND_SOFT} radius={[6, 6, 0, 0]} barSize={32} />
                  )}
                  <Area isAnimationActive={false}
                    type="monotone"
                    dataKey="grossProfit"
                    name="Lợi nhuận gộp Hợp nhất"
                    fill="url(#grossProfitGrad)"
                    stroke={UI_SUCCESS}
                    strokeWidth={2.5}
                  />
                  <Line isAnimationActive={false}
                    type="monotone"
                    dataKey="netProfit"
                    name="LN Sau thuế (Ròng)"
                    stroke={UI_WARNING}
                    strokeWidth={3}
                    dot={{ r: 4, fill: UI_WARNING, strokeWidth: 2, stroke: '#fff' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px]">
              <div className="px-2.5 py-1.5 rounded-lg bg-blue-50/70 border border-blue-100 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">MVN (2025):</span>
                <span className="font-mono font-bold text-blue-700">249,49 Tỷ</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-teal-50/70 border border-teal-100 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">MSG (2025):</span>
                <span className="font-mono font-bold text-teal-700">26,19 Tỷ</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-indigo-50/70 border border-indigo-100 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">MIG (2025):</span>
                <span className="font-mono font-bold text-indigo-700">15,20 Tỷ</span>
              </div>
            </div>
          </div>

          {/* CHART 2: QUARTERLY CASHFLOW INFLOW VS OPERATING EXPENSE & CRM FUNNEL */}
          <div className="xl:col-span-6 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                  Biểu Đồ 02 • Dòng Tiền Thực Thu & Giá Trị Ký Kết Theo Quý
                </span>
                <h4 className="text-sm font-black text-slate-900 mt-1">
                  Đồ Thị Doanh Số Ký Hợp Đồng, Thực Thu & Chi Phí Vận Hành (Q1/2025 – Q2/2026)
                </h4>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono font-black text-indigo-600">
                  HĐ ERP: {formatBillion(totalContractValue)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Thực thu: {formatBillion(totalPaidValue)} • Phải thu: {formatBillion(totalReceivableValue)}
                </div>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cashflowTrendData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorKyMoi" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={UI_BRAND} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={UI_BRAND} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="colorThucThu" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={UI_SUCCESS} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={UI_SUCCESS} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="colorChiPhi" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={UI_DANGER} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={UI_DANGER} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="quarter" tick={{ fontSize: 11, fontWeight: 700, fill: '#334155' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit=" Tỷ" />
                  <Tooltip isAnimationActive={false}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px'
                    }}
                    formatter={(value: unknown) => [`${Number(value ?? 0).toLocaleString('vi-VN')} Tỷ VNĐ`, '']}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                  <Area isAnimationActive={false}
                    type="monotone"
                    dataKey="kyMoi"
                    name="Giá trị HĐ Ký mới"
                    stroke={UI_BRAND}
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#colorKyMoi)"
                  />
                  <Area isAnimationActive={false}
                    type="monotone"
                    dataKey="thucThu"
                    name="Dòng tiền Thực thu"
                    stroke={UI_SUCCESS}
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#colorThucThu)"
                  />
                  <Area isAnimationActive={false}
                    type="monotone"
                    dataKey="chiPhi"
                    name="Chi phí Vận hành & Giá vốn"
                    stroke={UI_DANGER}
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorChiPhi)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px]">
              <div className="px-2.5 py-1.5 rounded-lg bg-indigo-50/70 border border-indigo-100 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">Phễu CRM:</span>
                <span className="font-mono font-bold text-indigo-700">{formatBillion(totalPipelineValue)}</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-100 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">Thực thu HĐ:</span>
                <span className="font-mono font-bold text-emerald-700">{formatBillion(totalPaidValue)}</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/70 border border-amber-100 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">Đã ký số 2 bên:</span>
                <span className="font-mono font-bold text-amber-800">{fullySignedContracts}/{scopedContracts.length} HĐ</span>
              </div>
            </div>
          </div>

          {/* CHART 3: 11-STAGE MES MANUFACTURING THROUGHPUT & FPY QUALITY CURVE */}
          <div className="xl:col-span-7 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-800 bg-cyan-50 px-2 py-0.5 rounded border border-cyan-200">
                  Biểu Đồ 03 • Sản Xuất MES 23 Line SMT & Chất Lượng FPY 11 Công Đoạn
                </span>
                <h4 className="text-sm font-black text-slate-900 mt-1">
                  Đồ Thị Sản Lượng Bo Mạch Qua 11 Trạm Kiểm Soát (Nghìn SP) & Tỷ Lệ Đạt Lần Đầu (FPY %)
                </h4>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono font-black text-cyan-700">
                  FPY Trung bình: 99,61% (NG: 0,39%)
                </div>
                <div className="text-[10px] text-slate-500">09 Line MSG Đồng Nai + 14 Line Sunhouse</div>
              </div>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={mesStepChartData} margin={{ top: 10, right: 5, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fontWeight: 700, fill: '#334155' }} />
                  <YAxis
                    yAxisId="left"
                    domain={[120, 128]}
                    tick={{ fontSize: 10, fill: UI_BRAND }}
                    unit="k"
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[99.0, 100]}
                    tick={{ fontSize: 10, fill: UI_SUCCESS }}
                    unit="%"
                  />
                  <Tooltip isAnimationActive={false}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px'
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                  <Bar isAnimationActive={false}
                    yAxisId="left"
                    dataKey="sanLuong"
                    name="Sản lượng qua trạm (Nghìn SP)"
                    fill={UI_BRAND}
                    radius={[5, 5, 0, 0]}
                    barSize={24}
                  />
                  <Line isAnimationActive={false}
                    yAxisId="right"
                    type="monotone"
                    dataKey="fpy"
                    name="Tỷ lệ đạt lần đầu FPY (%)"
                    stroke={UI_SUCCESS}
                    strokeWidth={3}
                    dot={{ r: 3.5, fill: UI_SUCCESS, stroke: '#fff', strokeWidth: 1.5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span>
                Chuẩn kết nối máy móc công nghiệp: <strong>OPC UA • Hermes • SECS/GEM (VN-SME 8380/2023/QTG)</strong>
              </span>
              <span className="font-mono font-bold text-emerald-700">Tổng xuất xưởng: 124.282 Thiết bị</span>
            </div>
          </div>

          {/* CHART 4: R&D 6-DIVISION INVESTMENT DONUT & 109 PERSONNEL ALLOCATION */}
          <div className="xl:col-span-5 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-purple-800 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                  Biểu Đồ 04 • Cơ Cấu Đầu Tư 6 Khối R&D & Nguồn Lực
                </span>
                <h4 className="text-sm font-black text-slate-900 mt-1">
                  Phân Bổ 159 Thiết Bị Lab R&D (5,17 Tỷ) & 109 Nhân Sự
                </h4>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono font-black text-purple-700">2.376 Tài sản</div>
                <div className="text-[10px] text-slate-500">48 Kỹ sư R&D • 51 SX</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center my-auto">
              <div className="sm:col-span-5 h-48 w-full relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie isAnimationActive={false}
                      data={rdEquipmentChartData}
                      dataKey="valueBillion"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {rdEquipmentChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip isAnimationActive={false}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        color: '#f8fafc',
                        fontSize: '11px'
                      }}
                      formatter={(val: unknown, _name: unknown, props: any) => [
                        `${Number(val ?? 0)} Tỷ VNĐ (${props?.payload?.count ?? 0} TB)`,
                        props?.payload?.name ?? ''
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xs font-black font-mono text-slate-900">5,17 Tỷ</span>
                  <span className="text-[9px] font-bold text-slate-500">159 TB R&D</span>
                </div>
              </div>

              <div className="sm:col-span-7 space-y-1.5 text-[11px]">
                {rdEquipmentChartData.map(item => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-bold text-slate-800 truncate">{item.name}</span>
                    </div>
                    <div className="font-mono text-right shrink-0">
                      <span className="font-bold text-slate-900">{item.valueBillion} Tỷ</span>
                      <span className="text-slate-500 text-[10px] ml-1">({item.count} TB)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-[10px]">
              <div className="px-2 py-1 rounded bg-rose-50 text-rose-900 font-bold text-center">
                Lãnh đạo: 10 người (1 TS, 3 ThS)
              </div>
              <div className="px-2 py-1 rounded bg-cyan-50 text-cyan-900 font-bold text-center">
                Khối R&D: 48 Kỹ sư (6 Phòng)
              </div>
              <div className="px-2 py-1 rounded bg-emerald-50 text-emerald-900 font-bold text-center">
                Nhà máy: 51 Nhân sự vận hành
              </div>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* =====================================================================
          ANGLE 1 & ANGLE 2 SIDE-BY-SIDE (OR FULL WIDTH WHEN SELECTED)
         ===================================================================== */}
      {(showSection('FINANCE_ENTITIES') || showSection('BUSINESS_LEGAL')) && (
        <div
          className={`grid grid-cols-1 ${
            activeAngle === 'ALL_360' ? 'xl:grid-cols-12' : 'xl:grid-cols-1'
          } gap-6`}
        >
          {/* GÓC ĐỘ 1: TÀI CHÍNH, DÒNG TIỀN & HỆ SINH THÁI 3 PHÁP NHÂN (MIG - MVN - MSG) */}
          {seeGroupFinance && showSection('FINANCE_ENTITIES') && (
            <div
              className={`${
                activeAngle === 'ALL_360' ? 'xl:col-span-6' : ''
              } bg-white rounded-2xl border border-emerald-200/90 shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="h-1 w-full bg-blue-700" />
              <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-emerald-50/40">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                    Góc Độ 01 • Tài Chính & Cấu Trúc Pháp Nhân
                  </span>
                  <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    Sức Khỏe Tài Chính, Dòng Tiền Thực Tế & 3 Pháp Nhân (MIG • MVN • MSG)
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onSelectSubsystem('03_TO_CHUC')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                  >
                    03. Pháp nhân
                  </button>
                  <button
                    onClick={() => onSelectSubsystem('15_TAI_CHINH')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                  >
                    15. Quản trị Tài chính <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5 flex-1">
                {/* Real-time ERP Cashflow & Receivables Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                    <div className="text-[10px] font-bold text-emerald-800 uppercase">Giá Trị HĐ ERP</div>
                    <div className="text-sm font-black font-mono text-emerald-950 mt-0.5">
                      {formatBillion(totalContractValue)}
                    </div>
                    <div className="text-[10px] text-emerald-700 mt-0.5">{scopedContracts.length} hợp đồng kinh tế</div>
                  </div>
                  <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200/80">
                    <div className="text-[10px] font-bold text-teal-800 uppercase">Thực Thu ({totalReceiptsCount} đợt)</div>
                    <div className="text-sm font-black font-mono text-teal-950 mt-0.5">
                      {formatBillion(totalPaidValue)}
                    </div>
                    <div className="text-[10px] text-teal-700 mt-0.5">
                      Đạt {totalContractValue > 0 ? Math.round((totalPaidValue / totalContractValue) * 100) : 0}% giá trị HĐ
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <div className="text-[10px] font-bold text-amber-800 uppercase">Công Nợ Phải Thu</div>
                    <div className="text-sm font-black font-mono text-amber-950 mt-0.5">
                      {formatBillion(totalReceivableValue)}
                    </div>
                    <div className="text-[10px] text-amber-700 mt-0.5">
                      {totalPaymentRequests} Giấy đề nghị TT
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80">
                    <div className="text-[10px] font-bold text-rose-800 uppercase">Chi Phí Vận Hành</div>
                    <div className="text-sm font-black font-mono text-rose-950 mt-0.5">
                      {formatCurrency(totalExpenseValue)}
                    </div>
                    <div className="text-[10px] text-rose-700 mt-0.5">{bookedExpenses.length} phiếu chi đã duyệt</div>
                  </div>
                </div>

                {/* 3 Core Legal Entities Financial Comparison Table (2025 Audited Data) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                      Báo Cáo Hợp Nhất 3 Pháp Nhân Hạt Nhân (Số liệu kiểm toán 2025)
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-700">
                      Tổng Tài Sản: {formatBillion(consolidatedAssets2025)}
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px]">
                          <th className="py-2.5 px-3 font-bold">Pháp Nhân & Vai Trò</th>
                          <th className="py-2.5 px-3 font-bold text-right">Doanh Thu 2025</th>
                          <th className="py-2.5 px-3 font-bold text-right">Lợi Nhuận Gộp</th>
                          <th className="py-2.5 px-3 font-bold text-right">LN Sau Thuế</th>
                          <th className="py-2.5 px-3 font-bold text-right">ROS / ROE</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-blue-900">MIG Solutions (Mẹ - R&D & Tích hợp)</div>
                            <div className="text-[10px] text-slate-500">MST: 0109685908 • Vốn CSH: {formatBillion(finMIG2025.equity)}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {formatBillion(finMIG2025.revenue)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold">
                            {formatBillion(finMIG2025.grossProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                            {formatBillion(finMIG2025.netProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                              {finMIG2025.ros}% / {finMIG2025.roe}%
                            </span>
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-indigo-900">Meritronics VN - MVN (PCBA Quốc tế)</div>
                            <div className="text-[10px] text-slate-500">MIG sở hữu 48,52% • Tồn kho: {formatBillion(finMVN2025.inventory)}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {formatBillion(finMVN2025.revenue)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold">
                            {formatBillion(finMVN2025.grossProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                            {formatBillion(finMVN2025.netProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                              {finMVN2025.ros}% / {finMVN2025.roe}%
                            </span>
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-teal-900">Meritronics Sài Gòn - MSG (Nhà máy 5.400m²)</div>
                            <div className="text-[10px] text-slate-500">MVN sở hữu 100% • 09 Line SMT/DIP/FA Trảng Bom</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {formatBillion(finMSG2025.revenue)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold">
                            {formatBillion(finMSG2025.grossProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                            {formatBillion(finMSG2025.netProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                              {finMSG2025.ros}% / {finMSG2025.roe}%
                            </span>
                          </td>
                        </tr>
                      </tbody>
                      <tfoot>
                        <tr className="bg-emerald-950 text-white font-bold text-xs">
                          <td className="py-2.5 px-3">TỔNG HỢP NHẤT TOÀN HỆ SINH THÁI (2025)</td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                            {formatBillion(consolidatedRevenue2025)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                            {formatBillion(consolidatedGrossProfit2025)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                            {formatBillion(consolidatedNetProfit2025)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[11px] text-emerald-300">
                            +77,7% so với cùng kỳ
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Strategic Partners Footnote */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    <strong>2 Đối tác Liên kết Sản xuất Chiến lược:</strong> Sunhouse Tech (14 Line SMT/MI/FA phía Bắc) & XNK Hòa An (Khuôn vỏ nhựa chính xác Bắc Ninh).
                  </span>
                  <span className="text-emerald-700 font-bold">Tổng năng lực: 23 Dây chuyền</span>
                </div>
              </div>
            </div>
          )}

          {/* GÓC ĐỘ 2: KINH DOANH, CRM PIPELINE & CHU TRÌNH PHÁP LÝ HỢP ĐỒNG KHÉP KÍN */}
          {showSection('BUSINESS_LEGAL') && (
            <div
              className={`${
                activeAngle === 'ALL_360' ? 'xl:col-span-6' : ''
              } bg-white rounded-2xl border border-indigo-200/90 shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="h-1 w-full bg-blue-700" />
              <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-indigo-50/40">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200">
                    Góc Độ 02 • Kinh Doanh & Pháp Lý Khép Kín
                  </span>
                  <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-2">
                    <Scale className="w-4 h-4 text-indigo-600" />
                    Phễu CRM, hợp đồng kinh tế và ký số đóng dấu đỏ hai bên
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onSelectSubsystem('04_CRM')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                  >
                    04. CRM ({leads.length})
                  </button>
                  <button
                    onClick={() => onSelectSubsystem('05_BAO_GIA_HOP_DONG')}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1"
                  >
                    05. Báo giá & HĐ ({contracts.length}) <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5 flex-1">
                {/* 6-Stage Closed Loop Legal Pipeline */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  <div
                    onClick={() => onSelectSubsystem('04_CRM')}
                    className="p-2.5 rounded-xl bg-indigo-50/80 border border-indigo-200/80 cursor-pointer hover:bg-indigo-100/70 transition-colors text-center"
                  >
                    <div className="text-[10px] font-bold text-indigo-700 uppercase">1. Cơ Hội</div>
                    <div className="text-lg font-black font-mono text-indigo-950">{leads.length}</div>
                    <div className="text-[10px] text-indigo-600 truncate">{formatBillion(totalPipelineValue)}</div>
                  </div>
                  <div
                    onClick={() => onSelectSubsystem('05_BAO_GIA_HOP_DONG')}
                    className="p-2.5 rounded-xl bg-blue-50/80 border border-blue-200/80 cursor-pointer hover:bg-blue-100/70 transition-colors text-center"
                  >
                    <div className="text-[10px] font-bold text-blue-700 uppercase">2. Báo Giá</div>
                    <div className="text-lg font-black font-mono text-blue-950">{quotes.length}</div>
                    <div className="text-[10px] text-blue-600 truncate">{formatBillion(totalQuoteValue)}</div>
                  </div>
                  <div
                    onClick={() => onSelectSubsystem('05_BAO_GIA_HOP_DONG')}
                    className="p-2.5 rounded-xl bg-violet-50/80 border border-violet-200/80 cursor-pointer hover:bg-violet-100/70 transition-colors text-center"
                  >
                    <div className="text-[10px] font-bold text-violet-700 uppercase">3. Hợp Đồng</div>
                    <div className="text-lg font-black font-mono text-violet-950">{contracts.length}</div>
                    <div className="text-[10px] text-violet-600 truncate">+{totalAnnexes} Phụ lục</div>
                  </div>
                  <div
                    onClick={() => onSelectSubsystem('05_BAO_GIA_HOP_DONG')}
                    className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80 cursor-pointer hover:bg-emerald-100/70 transition-colors text-center"
                  >
                    <div className="text-[10px] font-bold text-emerald-700 uppercase">4. Nghiệm Thu</div>
                    <div className="text-lg font-black font-mono text-emerald-950">{totalAcceptances}</div>
                    <div className="text-[10px] text-emerald-600 truncate">BB Bàn giao</div>
                  </div>
                  <div
                    onClick={() => onSelectSubsystem('05_BAO_GIA_HOP_DONG')}
                    className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 cursor-pointer hover:bg-amber-100/70 transition-colors text-center"
                  >
                    <div className="text-[10px] font-bold text-amber-800 uppercase">5. Đề Nghị TT</div>
                    <div className="text-lg font-black font-mono text-amber-950">{totalPaymentRequests}</div>
                    <div className="text-[10px] text-amber-700 truncate">Đợt thu tiền</div>
                  </div>
                  <div
                    onClick={() => onSelectSubsystem('05_BAO_GIA_HOP_DONG')}
                    className="p-2.5 rounded-xl bg-rose-50/80 border border-rose-200/80 cursor-pointer hover:bg-rose-100/70 transition-colors text-center"
                  >
                    <div className="text-[10px] font-bold text-rose-700 uppercase">6. Thanh Lý</div>
                    <div className="text-lg font-black font-mono text-rose-950">{totalLiquidations}</div>
                    <div className="text-[10px] text-rose-600 truncate">{fullySignedContracts} Đã ký 2 bên</div>
                  </div>
                </div>

                {/* Live Contracts & Signing Status List */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-indigo-600" />
                      Hợp Đồng Kinh Tế Trọng Điểm & Trạng Thái Ký Số Pháp Nhân
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Khách hàng B2B: <strong>{customers.length} đối tác</strong>
                    </span>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {contracts.slice(0, 5).map(ct => {
                      const signedA = Boolean(ct.partyASignature?.signatureDataUrl);
                      const signedB = Boolean(ct.partyBSignature?.signatureDataUrl);
                      return (
                        <div
                          key={ct.id}
                          className="p-3 rounded-xl bg-slate-50 hover:bg-indigo-50/40 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <div className="space-y-0.5 max-w-md">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-indigo-700">{ct.code}</span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">
                                Nghiệm thu: {ct.acceptances?.length || 0}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-amber-700">
                                Đề nghị TT: {ct.paymentRequests?.length || 0}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-rose-700">
                                Thanh lý: {ct.liquidation ? 1 : 0}
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 truncate">{ct.partnerName}</div>
                            <div className="text-[11px] text-slate-500 truncate">{ct.description}</div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <div className="text-right">
                              <div className="font-mono font-black text-slate-900">
                                {formatCurrency(ct.value)}
                              </div>
                              <div className="flex items-center justify-end gap-1 mt-0.5 text-[10px]">
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold ${
                                    signedA
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  Bên A: {signedA ? 'Đã ký' : 'Chờ ký'}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold ${
                                    signedB
                                      ? 'bg-red-100 text-red-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  Bên B ({ct.entity || 'MIG'}): {signedB ? 'Đã đóng dấu' : 'Chờ ký'}
                                </span>
                              </div>
                            </div>

                            <button
                              onClick={() => openOnlineSigning('contract', ct.id)}
                              className="px-2.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center gap-1 shrink-0 shadow-2xs"
                              title="Mở Cổng Ký Số Trực Tuyến 2 Bên"
                            >
                              <PenTool className="w-3.5 h-3.5" /> Ký số
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          ANGLE 3 & ANGLE 4 SIDE-BY-SIDE (R&D / MES / SUPPLY CHAIN / QR ASSETS)
         ===================================================================== */}
      {(showSection('RD_MANUFACTURING') || showSection('SUPPLY_QR_ASSETS')) && (
        <div
          className={`grid grid-cols-1 ${
            activeAngle === 'ALL_360' ? 'xl:grid-cols-12' : 'xl:grid-cols-1'
          } gap-6`}
        >
          {/* GÓC ĐỘ 3: R&D CÔNG NGHỆ, NPI 8 GIAI ĐOẠN & SẢN XUẤT ĐIỆN TỬ (MES 23 LINE) */}
          {showSection('RD_MANUFACTURING') && (
            <div
              className={`${
                activeAngle === 'ALL_360' ? 'xl:col-span-7' : ''
              } bg-white rounded-2xl border border-cyan-200/90 shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="h-1 w-full bg-blue-700" />
              <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-cyan-50/40">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-100 text-cyan-900 border border-cyan-200">
                    Góc Độ 03 • Nghiên Cứu R&D, NPI & Sản Xuất MES
                  </span>
                  <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-cyan-600" />
                    Năng Lực R&D Make in Vietnam, Tiến Độ NPI 8 Bước & 23 Dây Chuyền Sản Xuất
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onSelectSubsystem('06_RD_NPI')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                  >
                    06. R&D & NPI
                  </button>
                  <button
                    onClick={() => onSelectSubsystem('11_THUC_HIEN_SX')}
                    className="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold flex items-center gap-1"
                  >
                    11. Nhà máy MES <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5 flex-1">
                {/* 3 Core Copyrighted Software Platforms + R&D Lab Stats */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {CORE_PLATFORMS.map(plat => (
                    <div
                      key={plat.certNumber}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-900 font-mono font-bold text-[10px]">
                          QTG: {plat.certNumber}
                        </span>
                        <Award className="w-3.5 h-3.5 text-amber-500" />
                      </div>
                      <div className="font-bold text-slate-900 text-xs">{plat.name}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-2">{plat.role}</div>
                    </div>
                  ))}
                </div>

                {/* 8-Stage NPI Progress Bar */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">
                      Chu Trình Phát Triển Sản Phẩm Mới (8 Bước NPI: SRS → EVT → DVT → PVT → MP)
                    </span>
                    <span className="text-[11px] font-bold text-cyan-700">
                      48 Kỹ sư R&D (6 Khối chuyên môn)
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                    {NPI_PHASES.map(phase => (
                      <div
                        key={phase.code}
                        onClick={() => onSelectSubsystem('06_RD_NPI')}
                        className={`p-2 rounded-xl border text-center cursor-pointer transition-colors ${
                          phase.status === 'COMPLETED'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : phase.status === 'IN_PROGRESS'
                            ? 'bg-cyan-600 text-white border-cyan-700 shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <div className="text-[10px] font-mono font-extrabold">{phase.code}</div>
                        <div className="text-[10px] font-bold mt-0.5">{phase.progress}%</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 11-Step Electronic Manufacturing Workflow & FPY Quality */}
                <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Factory className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                        Dây Chuyền Sản Xuất Điện Tử 11 Công Đoạn Chuẩn MIG (23 Line SMT/DIP/FA)
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-mono font-bold">
                        FPY: 99,61% (NG: 0,39%)
                      </span>
                      <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-400/30 font-mono font-bold">
                        124.282 Thiết bị
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {PRODUCTION_11_STEPS.map(st => (
                      <span
                        key={st.step}
                        onClick={() => onSelectSubsystem('11_THUC_HIEN_SX')}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/80 border border-slate-700 text-[10px] font-medium text-slate-200 cursor-pointer transition-colors"
                      >
                        <strong className="text-cyan-400 font-mono">{st.step}. {st.code}:</strong> {st.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GÓC ĐỘ 4: CHUỖI CUNG ỨNG, KHO TRUY XUẤT SERIAL & TÀI SẢN MÃ QR */}
          {showSection('SUPPLY_QR_ASSETS') && (
            <div
              className={`${
                activeAngle === 'ALL_360' ? 'xl:col-span-5' : ''
              } bg-white rounded-2xl border border-purple-200/90 shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="h-1 w-full bg-blue-700" />
              <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-purple-50/40">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200">
                    Góc Độ 04 • Chuỗi Cung Ứng, Kho Serial & Tài Sản QR
                  </span>
                  <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-purple-600" />
                    Vật Tư Linh Kiện, Truy Xuất Serial & Thiết Bị Định Danh QR
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onSelectSubsystem('09_KHO_TRUY_XUAT')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                  >
                    09. Kho Serial
                  </button>
                  <button
                    onClick={() => onSelectSubsystem('17_TAI_SAN')}
                    className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1"
                  >
                    17. Tài sản QR ({assets.length}) <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-4 flex-1">
                {/* Summary Strip */}
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-200/80">
                    <div className="text-[10px] font-bold text-purple-800 uppercase">Tổng Tài Sản</div>
                    <div className="text-base font-black font-mono text-purple-950">2.376</div>
                    <div className="text-[10px] text-purple-700">Toàn hệ thống</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-fuchsia-50/70 border border-fuchsia-200/80">
                    <div className="text-[10px] font-bold text-fuchsia-800 uppercase">Thiết Bị Lab R&D</div>
                    <div className="text-base font-black font-mono text-fuchsia-950">159</div>
                    <div className="text-[10px] text-fuchsia-700">5,17 Tỷ VNĐ</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <div className="text-[10px] font-bold text-amber-800 uppercase">Tồn Kho Chiến Lược</div>
                    <div className="text-base font-black font-mono text-amber-950">116,25 Tỷ</div>
                    <div className="text-[10px] text-amber-700">Linh kiện & Bán TP</div>
                  </div>
                </div>

                {/* Live QR Assets List */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">
                      Thiết Bị & Tài Sản Định Danh Mã QR (Cấp phát & Kiểm định)
                    </span>
                    <button
                      onClick={() => onSelectSubsystem('17_TAI_SAN')}
                      className="text-[11px] font-bold text-purple-700 hover:underline"
                    >
                      In tem QR & Bàn giao →
                    </button>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {assets.slice(0, 4).map(ast => (
                      <div
                        key={ast.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-purple-700">{ast.assetCode}</span>
                            <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 text-[10px] font-semibold">
                              {ast.department}
                            </span>
                          </div>
                          <div className="font-bold text-slate-900 truncate">{ast.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Người giữ: <strong>{ast.holderName}</strong>
                          </div>
                        </div>
                        <button
                          onClick={() => openAssetQrVerify(ast.assetCode)}
                          className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] flex items-center gap-1 shrink-0"
                        >
                          <QrCode className="w-3.5 h-3.5" /> Quét QR
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* R&D Equipment Breakdown by 6 Blocks */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">
                    Phân bổ 159 Thiết bị Đo kiểm & R&D (5,17 Tỷ VNĐ):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {RD_EQUIPMENT_BY_DEPT.slice(0, 5).map(eq => (
                      <span
                        key={eq.dept}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-700"
                      >
                        <strong>{eq.dept.split(' ')[0]}:</strong> {eq.count} TB ({formatBillion(eq.value)})
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          ANGLE 5 & ANGLE 6 SIDE-BY-SIDE (PROJECTS / HR / APPROVALS & SUPREME RBAC)
         ===================================================================== */}
      {(showSection('PROJECTS_HR_APPROVALS') || showSection('SUPREME_RBAC')) && (
        <div
          className={`grid grid-cols-1 ${
            activeAngle === 'ALL_360' ? 'xl:grid-cols-12' : 'xl:grid-cols-1'
          } gap-6`}
        >
          {/* GÓC ĐỘ 5: DỰ ÁN TRIỂN KHAI, NHÂN SỰ 9 PHÒNG BAN & PHÊ DUYỆT ĐA CẤP */}
          {showSection('PROJECTS_HR_APPROVALS') && (
            <div
              className={`${
                activeAngle === 'ALL_360' ? 'xl:col-span-6' : ''
              } bg-white rounded-2xl border border-rose-200/90 shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="h-1 w-full bg-blue-700" />
              <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-rose-50/40">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-200">
                    Góc Độ 05 • Dự Án, Nhân Sự & Phê Duyệt Đa Cấp
                  </span>
                  <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-2">
                    <CheckSquare className="w-4 h-4 text-rose-600" />
                    Cơ Cấu 109 Nhân Sự, Giao Việc Dự Án & Phê Duyệt Tức Thì ({pendingApprovals.length})
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onSelectSubsystem('16_NHAN_SU')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                  >
                    16. Nhân sự ({employees.length})
                  </button>
                  <button
                    onClick={() => onSelectSubsystem('19_CONG_VIEC_PHE_DUYET')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1"
                  >
                    19. Phê duyệt ({pendingApprovals.length}) <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-4 flex-1">
                {/* 109 Personnel Structure Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200/80">
                    <div className="text-[10px] font-bold text-rose-800 uppercase">Lãnh Đạo & Cấp Cao</div>
                    <div className="text-base font-black font-mono text-rose-950">
                      {PERSONNEL_STRUCTURE.seniorStaff.total} người
                    </div>
                    <div className="text-[10px] text-rose-700">01 Tiến sĩ • 03 Thạc sĩ</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-orange-50/70 border border-orange-200/80">
                    <div className="text-[10px] font-bold text-orange-800 uppercase">Khối Kỹ Sư R&D</div>
                    <div className="text-base font-black font-mono text-orange-950">
                      {PERSONNEL_STRUCTURE.rdDivision.total} kỹ sư
                    </div>
                    <div className="text-[10px] text-orange-700">HW • FW • Cơ khí • SW</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <div className="text-[10px] font-bold text-amber-800 uppercase">Vận Hành Nhà Máy</div>
                    <div className="text-base font-black font-mono text-amber-950">
                      {PERSONNEL_STRUCTURE.productionWorkers.total} nhân sự
                    </div>
                    <div className="text-[10px] text-amber-700">24 SMT • 22 FA • 14 QC</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                    <div className="text-[10px] font-bold text-emerald-800 uppercase">CSKH & Bảo Hành</div>
                    <div className="text-base font-black font-mono text-emerald-950">100% SLA</div>
                    <div className="text-[10px] text-emerald-700">Phản hồi &le; 2 giờ</div>
                  </div>
                </div>

                {/* Direct 1-Click Executive Approvals Queue */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      Tờ Trình & Hồ Sơ Chờ Ban Điều Hành Phê Duyệt ({pendingApprovals.length})
                    </span>
                    <span className="text-[11px] text-slate-500">Xử lý tại phân hệ 19</span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {pendingApprovals.length === 0 && (
                      <p className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500">
                        Không có tờ trình nào đang chờ duyệt.
                      </p>
                    )}
                    {pendingApprovals.slice(0, 4).map(apr => (
                      <div
                        key={apr.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 max-w-md">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-rose-700">{apr.id}</span>
                            {apr.entity && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                                {apr.entity}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                              CHỜ DUYỆT
                            </span>
                          </div>
                          <div className="font-bold text-slate-900 line-clamp-1">{apr.title}</div>
                          <div className="text-[11px] text-slate-500">
                            Người trình: {apr.requester}
                            {apr.amountVnd ? ` • Giá trị: ${formatCurrency(apr.amountVnd)}` : ''}
                          </div>
                        </div>

                        <button
                          onClick={() => onSelectSubsystem('19_CONG_VIEC_PHE_DUYET')}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                        >
                          Xử lý
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GÓC ĐỘ 6: QUẢN TRỊ TỐI CAO, PHÂN QUYỀN 9 PHÒNG BAN & AN NINH ĐĂNG NHẬP GOOGLE */}
          {showSection('SUPREME_RBAC') && (
            <div
              className={`${
                activeAngle === 'ALL_360' ? 'xl:col-span-6' : ''
              } bg-white rounded-2xl border border-amber-300/90 shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="h-1 w-full bg-blue-700" />
              <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-amber-50/50">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-200/80 text-amber-950 border border-amber-300">
                    Góc Độ 06 • Ban Tổng Giám Đốc & Phân Quyền Hệ Thống
                  </span>
                  <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-2">
                    <Crown className="w-4 h-4 text-amber-600" />
                    Ban Giám Đốc Điều Hành, Phân Quyền 9 Phòng Ban & Nhật Ký Đăng Nhập
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  {onOpenGoogleLogin && (
                    <button
                      onClick={onOpenGoogleLogin}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-50 text-amber-900 text-xs font-bold"
                    >
                      Tài Khoản Quản Trị
                    </button>
                  )}
                  <button
                    onClick={() => onSelectSubsystem('20_QUAN_TRI_HE_THONG')}
                    className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 text-xs font-extrabold flex items-center gap-1 shadow-2xs"
                  >
                    20. Quản lý Phân quyền <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-4 flex-1">
                {/* Executive Directors Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {supremeAdmins.map(adm => {
                    const isMe = currentUser?.id === adm.id;
                    return (
                      <div
                        key={adm.id}
                        className={`p-3 rounded-xl border text-xs transition-colors ${
                          isMe
                            ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-400/30'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-extrabold text-[9px] uppercase">
                            BAN GIÁM ĐỐC MIG
                          </span>
                          {isMe && (
                            <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Đang phiên
                            </span>
                          )}
                        </div>
                        <div className="font-black text-slate-900 truncate">{adm.fullName}</div>
                        <div className="text-[10px] font-mono text-amber-800 truncate">{adm.email}</div>
                        <div className="text-[10px] text-slate-500 truncate mt-0.5">{adm.title}</div>
                      </div>
                    );
                  })}
                </div>

                {/* 9 Department Access Coverage */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">
                      Phân Quyền Truy Cập Theo 9 Khối / Phòng Ban MIG:
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Đang đăng nhập:{' '}
                      <strong className="text-slate-900">
                        {currentUser?.email.toLowerCase() === 'caoanh104@gmail.com'
                          ? 'Quản Trị Viên Hệ Thống'
                          : currentUser?.fullName}
                      </strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {deptPermissions.map(dp => (
                      <div
                        key={dp.id}
                        onClick={() => onSelectSubsystem('20_QUAN_TRI_HE_THONG')}
                        className="p-2 rounded-lg bg-slate-50 hover:bg-amber-50/60 border border-slate-200/80 cursor-pointer flex items-center justify-between text-[11px]"
                      >
                        <span className="font-semibold text-slate-800 truncate pr-1">
                          {dp.deptName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono font-bold text-[10px] shrink-0">
                          {(dp.allowedSubsystems || []).length}/{SUBSYSTEMS.length}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent Google Login Audit Feed */}
                <div className="p-3 rounded-xl bg-slate-900 text-white space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" /> Nhật Ký Đăng Nhập Google Làm Việc Gần Nhất
                    </span>
                    <span className="text-slate-400">{loginLogs.length} lượt ghi nhận</span>
                  </div>
                  <div className="space-y-1.5 max-h-24 overflow-y-auto">
                    {loginLogs.slice(0, 3).map(log => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between text-[11px] text-slate-300 bg-slate-800/80 px-2.5 py-1.5 rounded-lg"
                      >
                        <div className="truncate">
                          <strong className="text-white">{log.fullName}</strong>{' '}
                          <span className="font-mono text-amber-300">({log.email})</span> • {log.departmentName}
                        </div>
                        <span className="font-mono text-[10px] text-emerald-400 shrink-0 ml-2">
                          {log.timestamp}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Command matrix of every subsystem */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {SUBSYSTEMS.length} phân hệ nghiệp vụ
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">Mở khi cần đi tới từng phân hệ. Sidebar vẫn dùng được.</p>
          </div>
          <button
            type="button"
            onClick={() => setMatrixOpen((open) => !open)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {matrixOpen ? 'Thu gọn danh sách' : 'Hiện danh sách phân hệ'}
          </button>
        </div>

        {matrixOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-3">
          {SUBSYSTEMS.map(sub => {
            const theme = getSubsystemTheme(sub.code);
            return (
              <button
                key={sub.code}
                onClick={() => onSelectSubsystem(sub.code)}
                className={`p-3.5 rounded-2xl border text-left transition-colors hover:shadow-md group flex flex-col justify-between ${theme.headerTintBg} ${theme.headerBorder}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className={`px-2 py-0.5 rounded-md font-mono font-extrabold text-[11px] ${theme.activeBg}`}
                    >
                      PHÂN HỆ {sub.number}
                    </span>
                  </div>
                  <div className="font-black text-slate-900 text-xs sm:text-sm leading-snug">
                    {sub.title}
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2 mt-1 leading-relaxed">
                    {sub.description}
                  </p>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-slate-500 truncate">
                    Đầu mối: <strong className="text-slate-700">{sub.leadDept}</strong>
                  </span>
                  <span className="text-slate-500">Mở</span>
                </div>
              </button>
            );
          })}
        </div>
        )}
      </div>
    </div>
  );
};
