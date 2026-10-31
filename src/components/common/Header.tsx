import React from 'react';
import { ViewMode, LegalEntityId } from '../../types/mig';
import { useERP } from '../../context/ERPContext';
import {
  Globe,
  Building2,
  Users2,
  Bell,
  ChevronDown,
  ShieldCheck,
  QrCode,
  Crown,
  Mail,
  KeyRound
} from 'lucide-react';

interface HeaderProps {
  currentView: ViewMode;
  onViewChange: (view: ViewMode) => void;
  selectedEntity: LegalEntityId;
  onEntityChange: (entity: LegalEntityId) => void;
  onOpenSerialTrace: () => void;
  onOpenQuoteModal: () => void;
  pendingApprovalsCount: number;
  userRole: string;
  onRoleChange: (role: string) => void;
  onOpenGoogleLogin?: () => void;
  onOpenRBACSubsystem?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onViewChange,
  selectedEntity,
  onEntityChange,
  onOpenSerialTrace,
  onOpenQuoteModal,
  pendingApprovalsCount,
  onOpenGoogleLogin,
  onOpenRBACSubsystem
}) => {
  const {
    currentUser,
    userAccounts,
    isSupremeAdmin,
    allowedSubsystems,
    loginWithEmailQuick
  } = useERP();

  return (
    <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-800 text-white shadow-md">
      {/* Row 1: Top Utility & Identity Bar */}
      <div className="bg-slate-950/95 px-4 lg:px-6 py-1.5 text-[11px] border-b border-slate-800/80">
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          {/* Left: Legal Entity Info */}
          <div className="flex items-center gap-2.5 text-slate-400 min-w-0">
            <span className="flex items-center gap-1.5 text-blue-400 font-semibold whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Công ty Cổ phần Giải pháp MIG • MST: 0109685908</span>
            </span>
            <span className="hidden xl:inline text-slate-700">|</span>
            <span className="hidden xl:inline text-slate-400 truncate">
              Đại diện Pháp luật: <strong className="text-slate-200">Ông Sử Từ Tân (Tổng Giám đốc)</strong>
            </span>
          </div>

          {/* Right: Active Account, Google Auth & RBAC Controls */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 shrink-0 ml-auto">
            {isSupremeAdmin ? (
              <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-[10px] flex items-center gap-1 whitespace-nowrap shadow-2xs">
                <Crown className="w-3 h-3 shrink-0" /> ADMIN TỐI CAO (20/20)
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 font-bold text-[10px] whitespace-nowrap">
                {currentUser?.departmentName || 'Nhân sự'} ({allowedSubsystems.length}/20 Phân hệ)
              </span>
            )}

            <div className="relative">
              <select
                value={currentUser?.email || 'caoanh104@gmail.com'}
                onChange={(e) => loginWithEmailQuick(e.target.value)}
                aria-label="Chọn tài khoản Google đang làm việc"
                className="bg-slate-900 text-amber-200 border border-slate-700/90 hover:border-slate-600 rounded-md pl-2.5 pr-6 py-0.5 text-[11px] focus:outline-none focus:ring-1 focus:ring-amber-400 font-semibold cursor-pointer max-w-[240px] xl:max-w-[310px] truncate appearance-none"
              >
                <optgroup label="★ 3 TÀI KHOẢN QUYỀN ADMIN TỐI CAO (TOÀN QUYỀN)">
                  {userAccounts
                    .filter((u) => u.role === 'SUPREME_ADMIN')
                    .map((u) => (
                      <option key={u.id} value={u.email}>
                        👑 {u.fullName} ({u.email})
                      </option>
                    ))}
                </optgroup>
                <optgroup label="🏢 TÀI KHOẢN THEO PHÒNG BAN MIG">
                  {userAccounts
                    .filter((u) => u.role !== 'SUPREME_ADMIN')
                    .map((u) => (
                      <option key={u.id} value={u.email}>
                        • {u.fullName} — {u.departmentName} ({u.email})
                      </option>
                    ))}
                </optgroup>
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {onOpenGoogleLogin && (
              <button
                onClick={onOpenGoogleLogin}
                className="px-2.5 py-0.5 rounded-md bg-white hover:bg-slate-100 text-slate-900 font-extrabold text-[11px] flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap"
              >
                <Mail className="w-3 h-3 text-red-600 shrink-0" />
                <span>Đăng nhập Google</span>
              </button>
            )}

            {onOpenRBACSubsystem && (
              <button
                onClick={onOpenRBACSubsystem}
                className="px-2.5 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 font-bold text-[11px] flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Cấp Quyền & DS Đăng Nhập</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Main Navigation Bar */}
      <div className="px-4 lg:px-6 py-2.5">
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-4">
          {/* Left: Brand Identity */}
          <div
            onClick={() => onViewChange('public_website')}
            className="flex items-center gap-3 cursor-pointer group shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 p-0.5 shadow-md shadow-blue-500/20 group-hover:scale-105 transition-transform flex items-center justify-center shrink-0">
              <div className="w-full h-full bg-slate-900 rounded-[10px] flex items-center justify-center">
                <span className="font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-sky-300 to-indigo-300 tracking-wider text-xs">
                  MIG
                </span>
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base tracking-tight text-white group-hover:text-blue-400 transition-colors whitespace-nowrap">
                  MIG PLATFORM
                </span>
                <span className="px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-400/30 text-blue-300 text-[10px] font-bold font-mono whitespace-nowrap">
                  ERP & CRM
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-normal leading-tight whitespace-nowrap">
                Hệ thống Quản trị Điều hành & Kinh doanh Khép kín
              </p>
            </div>
          </div>

          {/* Center: 3 Main View Switcher Tabs */}
          <div className="flex items-center bg-slate-800/90 p-1 rounded-xl border border-slate-700/80 shadow-inner overflow-x-auto max-w-full">
            <button
              onClick={() => onViewChange('public_website')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                currentView === 'public_website'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Website Công Khai</span>
            </button>

            <button
              onClick={() => onViewChange('internal_admin')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                currentView === 'internal_admin'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>Cổng Điều Hành (20 Phân hệ)</span>
            </button>

            <button
              onClick={() => onViewChange('partner_portal')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                currentView === 'partner_portal'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
              }`}
            >
              <Users2 className="w-3.5 h-3.5 shrink-0" />
              <span>Cổng Khách Hàng & Đối Tác</span>
            </button>
          </div>

          {/* Right: Entity Scope Selector & Notification Bell */}
          <div className="flex items-center justify-end gap-2.5 shrink-0 ml-auto lg:ml-0">
            {currentView === 'internal_admin' && (
              <div className="relative">
                <select
                  value={selectedEntity}
                  onChange={(e) => onEntityChange(e.target.value as LegalEntityId)}
                  aria-label="Phạm vi pháp nhân"
                  className="bg-slate-800/90 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs rounded-xl pl-3 pr-8 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none appearance-none cursor-pointer font-medium whitespace-nowrap"
                >
                  <option value="ALL">🏢 Toàn hệ thống (MIG + MVN + MSG)</option>
                  <option value="MIG">Công ty Cổ phần Giải pháp MIG</option>
                  <option value="MVN">CTCP Meritronics Việt Nam (48.5%)</option>
                  <option value="MSG">CTCP Meritronics Sài Gòn (Nhà máy)</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            {currentView === 'public_website' && (
              <button
                onClick={onOpenQuoteModal}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm whitespace-nowrap"
              >
                <span>Yêu Cầu Báo Giá</span>
              </button>
            )}

            <button
              onClick={() => onViewChange('internal_admin')}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-slate-300 transition-colors relative shrink-0"
              title="Thông báo công việc & phê duyệt chờ xử lý"
            >
              <Bell className="w-4 h-4" />
              {pendingApprovalsCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
