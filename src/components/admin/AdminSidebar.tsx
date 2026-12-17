import React, { useState } from 'react';
import { SubsystemCode } from '../../types/mig';
import { SUBSYSTEMS as ALL_SUBSYSTEMS } from '../../data/migData';
import { visibleSubsystems } from '../../config/heldSubsystems';

const SUBSYSTEMS = visibleSubsystems(ALL_SUBSYSTEMS);
import { getSubsystemTheme, GROUP_ACCENT_COLORS } from '../../config/subsystemColors';
import { useERP } from '../../context/ERPContext';
import { SupportSidebarButton } from '../support/SupportDesk';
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
  ChevronRight,
  ChevronDown,
  Briefcase,
  Lock,
  Crown,
  X
} from 'lucide-react';

interface AdminSidebarProps {
  activeSubsystem: SubsystemCode;
  onSelectSubsystem: (code: SubsystemCode) => void;
  pendingApprovalsCount: number;
  isMobileDrawer?: boolean;
  onCloseMobileDrawer?: () => void;
}

const ICON_MAP: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="w-4 h-4" />,
  Users: <Users className="w-4 h-4" />,
  FileText: <FileText className="w-4 h-4" />,
  Cpu: <Cpu className="w-4 h-4" />,
  Layers: <Layers className="w-4 h-4" />,
  ShoppingBag: <ShoppingBag className="w-4 h-4" />,
  Boxes: <Boxes className="w-4 h-4" />,
  CalendarClock: <CalendarClock className="w-4 h-4" />,
  Factory: <Factory className="w-4 h-4" />,
  ShieldCheck: <ShieldCheck className="w-4 h-4" />,
  Truck: <Truck className="w-4 h-4" />,
  Headphones: <Headphones className="w-4 h-4" />,
  Building2: <Building2 className="w-4 h-4" />,
  DollarSign: <DollarSign className="w-4 h-4" />,
  UserCheck: <UserCheck className="w-4 h-4" />,
  Wrench: <Wrench className="w-4 h-4" />,
  Award: <Award className="w-4 h-4" />,
  CheckSquare: <CheckSquare className="w-4 h-4" />,
  Sliders: <Sliders className="w-4 h-4" />,
  Globe: <Globe className="w-4 h-4" />
};

const SALES_CODES: SubsystemCode[] = [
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
  'CN1'
];

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeSubsystem,
  onSelectSubsystem,
  pendingApprovalsCount,
  isMobileDrawer = false,
  onCloseMobileDrawer
}) => {
  const { currentUser, isSupremeAdmin, allowedSubsystems, canAccessSubsystem } = useERP();
  const [searchFilter, setSearchFilter] = useState('');
  const isSalesActive = SALES_CODES.includes(activeSubsystem);
  const [isBusinessExpanded, setIsBusinessExpanded] = useState<boolean>(isSalesActive);

  React.useEffect(() => {
    if (SALES_CODES.includes(activeSubsystem)) {
      setIsBusinessExpanded(true);
    }
  }, [activeSubsystem]);

  const groups = [
    { key: 'executive', title: 'Ban Điều Hành', codes: ['01_DIEU_HANH'] },
    {
      key: 'business',
      title: 'Nhóm Kinh Doanh',
      codes: SALES_CODES
    },
    { key: 'rd_product', title: 'Nhóm Phát Triển Sản Phẩm', codes: ['06_RD_NPI', '07_SAN_PHAM_CAU_HINH', '21_KIEM_SOAT_TAI_LIEU'] },
    { key: 'supply_chain', title: 'Nhóm Chuỗi Cung Ứng', codes: ['08_MUA_HANG_GIA_CONG', '09_KHO_TRUY_XUAT', '10_KE_HOACH_SX'] },
    { key: 'manufacturing', title: 'Nhóm Sản Xuất & Chất Lượng', codes: ['11_THUC_HIEN_SX', '12_CHAT_LUONG'] },
    { key: 'deployment', title: 'Nhóm Triển Khai & Dịch Vụ', codes: ['13_TRIEN_KHAI_DA', '14_DICH_VU_BAO_HANH'] },
    { key: 'finance_hr', title: 'Nhóm Tài Chính & Tổ Chức', codes: ['03_TO_CHUC', '15_TAI_CHINH', '16_NHAN_SU', '24_CHAM_CONG', '25_TUYEN_DUNG_KPI', '17_TAI_SAN', '18_HO_SO_NANG_LUC', '22_VAN_THU', '26_CONG_VAN', '27_HANH_CHINH'] },
    { key: 'operations', title: 'Nhóm Vận Hành & Hệ Thống', codes: ['23_KE_HOACH_CV', '19_CONG_VIEC_PHE_DUYET', '20_QUAN_TRI_HE_THONG', '02_CMS'] }
  ];

  const filteredSubsystems = SUBSYSTEMS.filter(s =>
    s.title.toLowerCase().includes(searchFilter.toLowerCase()) ||
    s.number.toLowerCase().includes(searchFilter.toLowerCase()) ||
    s.leadDept.toLowerCase().includes(searchFilter.toLowerCase())
  );

  const handleSelect = (code: SubsystemCode) => {
    onSelectSubsystem(code);
    if (onCloseMobileDrawer) {
      onCloseMobileDrawer();
    }
  };

  return (
    <aside
      className={
        isMobileDrawer
          ? 'w-full h-full bg-white flex flex-col overflow-hidden'
          : 'w-72 bg-white border-r border-slate-200 flex flex-col h-[calc(100vh-85px)] sticky top-[85px] shadow-xs'
      }
    >
      {/* Current User RBAC Mini Card */}
      <div className="p-3 border-b border-slate-200 bg-slate-900 text-white space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-1">
            {isSupremeAdmin && <Crown className="w-3 h-3" />}
            {isSupremeAdmin ? 'QUẢN TRỊ HỆ THỐNG' : 'PHÂN QUYỀN PHÒNG BAN'}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold tabular-nums">
              {SUBSYSTEMS.filter((s) => allowedSubsystems.includes(s.code)).length}/{SUBSYSTEMS.length} Phân hệ
            </span>
            {isMobileDrawer && onCloseMobileDrawer && (
              <button
                type="button"
                onClick={onCloseMobileDrawer}
                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Đóng danh sách phân hệ"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        <div className="text-xs font-bold truncate">
          {currentUser?.email.toLowerCase() === 'caoanh104@gmail.com'
            ? 'Quản Trị Viên Hệ Thống'
            : currentUser?.fullName}
        </div>
        <div className="text-[10px] text-slate-400 font-mono truncate">
          {currentUser?.email.toLowerCase() === 'caoanh104@gmail.com'
            ? 'Ban Quản Trị Hệ Thống MIG'
            : currentUser?.email}
        </div>
      </div>

      {/* Sidebar search */}
      <div className="p-2.5 border-b border-slate-200 bg-slate-50/90">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Tìm phân hệ nghiệp vụ (VD: KD01, 06)..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 font-medium"
          />
        </div>
      </div>

      {/* Nav List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3.5 text-xs">
        {searchFilter ? (
          <div className="space-y-1.5">
            <div className="px-2 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Kết quả tìm kiếm ({filteredSubsystems.length})
            </div>
            {filteredSubsystems.map((s) => {
              const theme = getSubsystemTheme(s.code);
              const isActive = activeSubsystem === s.code;
              const hasAccess = canAccessSubsystem(s.code);
              return (
                <button
                  key={s.code}
                  onClick={() => handleSelect(s.code)}
                  className={`group w-full flex items-center justify-between p-2 rounded-xl text-left transition-colors ${
                    isActive
                      ? `${theme.activeBg} font-bold shadow-md ${theme.activeShadow}`
                      : hasAccess
                      ? 'text-slate-700 hover:bg-slate-50 font-medium'
                      : 'text-slate-400 hover:bg-slate-50 opacity-65'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        isActive ? 'bg-white/20 text-white' : `${theme.iconBoxBg} ${theme.iconText}`
                      }`}
                    >
                      {ICON_MAP[s.iconName] || <LayoutDashboard className="w-4 h-4" />}
                    </span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded border font-bold shrink-0 ${
                        isActive ? 'bg-white/20 text-white border-white/30' : theme.numBadge
                      }`}
                    >
                      {s.number}
                    </span>
                    <span className="truncate">{s.title}</span>
                  </div>
                  {!hasAccess ? (
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          groups.map((grp) => {
            const groupSubsystems = SUBSYSTEMS.filter(s => grp.codes.includes(s.code));
            const grpAccent = GROUP_ACCENT_COLORS[grp.key] || GROUP_ACCENT_COLORS.executive;

            // Special Collapsible Dropdown Menu for "Nhóm Kinh Doanh"
            if (grp.key === 'business') {
              const normalizedActiveCode = (activeSubsystem === 'KD02' || activeSubsystem === 'KD03') ? 'KD01' : activeSubsystem;
              const activeSalesItem = groupSubsystems.find(s => s.code === normalizedActiveCode);
              return (
                <div key={grp.key} className="space-y-1">
                  <div className="px-2 py-0.5 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className={`w-1.5 h-3 rounded-full ${grpAccent.dot}`} />
                      <span className={`text-[10px] font-extrabold uppercase tracking-wider ${grpAccent.text}`}>
                        {grp.title}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200/70">
                      {groupSubsystems.length} Mục
                    </span>
                  </div>

                  {/* Main Dropdown Trigger Button */}
                  <button
                    type="button"
                    onClick={() => setIsBusinessExpanded(prev => !prev)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-colors border ${
                      isSalesActive
                        ? 'bg-indigo-600 text-white border-indigo-500 font-bold shadow-sm'
                        : isBusinessExpanded
                        ? 'bg-indigo-50/90 text-indigo-950 border-indigo-200 font-bold'
                        : 'bg-slate-50/80 hover:bg-slate-100 text-slate-800 border-slate-200/80 font-semibold'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isSalesActive
                            ? 'bg-white/20 text-white'
                            : 'bg-indigo-100 text-indigo-600'
                        }`}
                      >
                        <Briefcase className="w-4 h-4" />
                      </span>
                      <div className="truncate">
                        <div className="text-xs truncate">
                          {activeSalesItem ? `${activeSalesItem.number} — ${activeSalesItem.title}` : 'Khối Kinh Doanh & Dự Án'}
                        </div>
                        <div
                          className={`text-[10px] truncate ${
                            isSalesActive ? 'text-indigo-100 font-medium' : 'text-slate-500 font-normal'
                          }`}
                        >
                          {isBusinessExpanded ? 'Bấm để thu gọn danh sách' : `Bấm để sổ ra ${groupSubsystems.length} mục KD & Dự án`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-mono text-[10px] px-1.5 py-0.5 rounded font-bold tabular-nums ${
                          isSalesActive
                            ? 'bg-white/20 text-white'
                            : 'bg-white text-indigo-700 border border-indigo-200'
                        }`}
                      >
                        {groupSubsystems.length}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 ${
                          isBusinessExpanded ? 'rotate-180' : ''
                        } ${isSalesActive ? 'text-white' : 'text-slate-500'}`}
                      />
                    </div>
                  </button>

                  {/* Collapsible Subsystem List */}
                  {isBusinessExpanded && (
                    <div className="ml-3 pl-2.5 border-l-2 border-indigo-200/80 space-y-1 py-1">
                      {groupSubsystems.map((s) => {
                        const isActive = normalizedActiveCode === s.code;
                        const theme = getSubsystemTheme(s.code);
                        const hasAccess = canAccessSubsystem(s.code);
                        return (
                          <button
                            key={s.code}
                            onClick={() => handleSelect(s.code)}
                            className={`group w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left transition-colors ${
                              isActive
                                ? `${theme.activeBg} font-bold shadow-xs`
                                : hasAccess
                                ? 'text-slate-700 hover:bg-indigo-50/60 hover:text-indigo-950 font-medium'
                                : 'text-slate-400 hover:bg-slate-100/60 opacity-65'
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              <span
                                className={`font-mono text-[10px] px-1.5 py-0.5 rounded border font-bold shrink-0 tabular-nums ${
                                  isActive
                                    ? 'bg-white/20 text-white border-white/30'
                                    : theme.numBadge
                                }`}
                              >
                                {s.number}
                              </span>
                              <span className="truncate text-[11px]">{s.title}</span>
                            </div>
                            {!hasAccess && <Lock className="w-3 h-3 shrink-0 opacity-75" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={grp.key} className="space-y-1">
                <div className="px-2 py-1 flex items-center gap-1.5">
                  <span className={`w-1.5 h-3 rounded-full ${grpAccent.dot}`} />
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider ${grpAccent.text}`}>
                    {grp.title}
                  </span>
                </div>
                {groupSubsystems.map((s) => {
                  const isActive = activeSubsystem === s.code;
                  const isApproval = s.code === '19_CONG_VIEC_PHE_DUYET';
                  const theme = getSubsystemTheme(s.code);
                  const hasAccess = canAccessSubsystem(s.code);
                  return (
                    <button
                      key={s.code}
                      onClick={() => handleSelect(s.code)}
                      className={`group w-full flex items-center justify-between px-2 py-1.5 rounded-xl text-left transition-colors ${
                        isActive
                          ? `${theme.activeBg} font-bold shadow-md ${theme.activeShadow}`
                          : hasAccess
                          ? 'text-slate-700 hover:bg-slate-100/90 hover:text-slate-950 font-medium'
                          : 'text-slate-400 hover:bg-slate-100/60 opacity-65'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white shadow-xs'
                              : `${theme.iconBoxBg} ${theme.iconText}`
                          }`}
                        >
                          {ICON_MAP[s.iconName] || <LayoutDashboard className="w-4 h-4" />}
                        </span>
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded border font-bold shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white border-white/30'
                              : theme.numBadge
                          }`}
                        >
                          {s.number}
                        </span>
                        <span className="truncate text-xs">{s.title}</span>
                      </div>

                      {!hasAccess ? (
                        <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      ) : (
                        isApproval &&
                        pendingApprovalsCount > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              isActive ? 'bg-white text-red-600' : 'bg-red-600 text-white'
                            }`}
                          >
                            {pendingApprovalsCount}
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })
        )}
      </div>

      <SupportSidebarButton />
      {/* Footer Info */}
      <div className="p-3 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-500 space-y-1">
        <div className="flex justify-between items-center">
          <span>Phòng ban:</span>
          <span className="font-bold text-slate-800 truncate max-w-[150px]">
            {currentUser?.departmentName}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span>Xác thực Google:</span>
          <span className="font-semibold text-emerald-600 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Đã xác minh
          </span>
        </div>
      </div>
    </aside>
  );
};
