import React from 'react';
import { ViewMode, LegalEntityId } from '../../types/mig';
import { useERP } from '../../context/ERPContext';
import { pinnedOperatingEntity } from '../../utils/dutyRoles';
import { homeViewFor, isStaffSession } from '../../utils/sessionView';
import { ChatLauncher } from '../chat/ChatLauncher';
import {
  Building2,
  Users,
  Handshake,
  Lock,
  LogOut,
  IdCard
} from 'lucide-react';
import { useState } from 'react';
import { isFinanceDepartment } from '../../utils/hrAccess';
import { MyLabourProfile } from '../erp/labour/MyLabourProfile';
import { LabourReviewDialog } from '../erp/labour/LabourReviewDialog';

const ENTITY_OPTION_LABEL = {
  MIG: 'MIG JSC',
  MVN: 'Meritronics Việt Nam',
  MSG: 'Meritronics Sài Gòn'
} as const;

interface HeaderProps {
  currentView: ViewMode;
  onViewChange: (view: ViewMode) => void;
  selectedEntity?: LegalEntityId;
  onEntityChange?: (entity: LegalEntityId) => void;
  onOpenSerialTrace?: () => void;
  onOpenQuoteModal?: () => void;
  pendingApprovalsCount?: number;
  userRole?: string;
  onRoleChange?: (role: string) => void;
  onOpenGoogleLogin: () => void;
  onOpenRBACSubsystem?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onViewChange,
  selectedEntity = 'ALL',
  onEntityChange,
  onOpenGoogleLogin
}) => {
  const { currentUser, logoutUser, canSelectAllEntities } = useERP();
  const pinnedEntity = pinnedOperatingEntity(currentUser);
  const [profileOpen, setProfileOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  // Khách hàng/đối tác đăng nhập cổng: không hiện nút Quản trị, ô chọn pháp nhân hay tên hệ thống nội bộ.
  const staffSession = isStaffSession(currentUser);

  return (
    <>
    {/* Trên điện thoại thanh này cao gần 200px nên không ghim: ghim sẽ che một phần tư màn hình và che thanh chọn phân hệ. */}
    <header className="relative md:sticky top-0 z-40 bg-white/95 backdrop-blur-xl text-slate-900 border-b border-blue-100 shadow-[0_8px_30px_rgb(37,99,235,0.08)]">
      {/* Top Luminous Accent Line */}
      <div className="h-1 w-full bg-gradient-to-r from-blue-600 via-cyan-400 to-indigo-600" />

      <div className="max-w-[1600px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-4 relative z-10">
        {/* Brand Identity: Ở ngoài chỉ hiển thị thương hiệu Website MIG, khi đăng nhập mới hiển thị MIG PLATFORM */}
        <div
          onClick={() => onViewChange(homeViewFor(currentUser))}
          className="flex items-center space-x-3.5 cursor-pointer"
        >
          <div className="relative w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 via-sky-500 to-indigo-700 flex items-center justify-center shadow-lg shadow-blue-500/30 overflow-hidden">
            <span className="font-black text-lg tracking-tighter text-white relative z-10">MIG</span>
          </div>
          {staffSession ? (
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-black text-lg tracking-tight bg-gradient-to-r from-slate-950 via-blue-700 to-indigo-700 bg-clip-text text-transparent">
                  MIG PLATFORM
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-600 text-white font-bold shadow-xs">
                  ERP & CRM
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium">
                Hệ thống Quản trị Điều hành & Kinh doanh Khép kín
              </p>
            </div>
          ) : (
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-black text-base sm:text-lg tracking-tight bg-gradient-to-r from-blue-900 via-blue-600 to-cyan-600 bg-clip-text text-transparent">
                  CÔNG TY CỔ PHẦN GIẢI PHÁP MIG
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium">
                Nghiên cứu • Thiết kế • Sản xuất Điện tử & Giải pháp IoT Chuyên dụng
              </p>
            </div>
          )}
        </div>

        {/* Navigation: min-w-0 để dải nút tự cuộn ngang trong khung, không đẩy cả trang rộng hơn màn hình điện thoại */}
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
          <div className="flex items-center bg-slate-100/90 p-1 rounded-xl border border-slate-200/80 overflow-x-auto max-w-full shadow-inner">
            {/* Nút Quản trị chỉ dành cho nhân sự đã đăng nhập */}
            {staffSession && (
              <button
                onClick={() => onViewChange('internal_admin')}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  currentView === 'internal_admin'
                    ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md shadow-indigo-500/25'
                    : 'text-slate-700 hover:text-blue-700 hover:bg-white'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>Quản trị</span>
              </button>
            )}
            {staffSession && onEntityChange && (
              pinnedEntity ? (
                <span
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white text-slate-700 border border-slate-200"
                  title="Pháp nhân điều hành"
                >
                  {ENTITY_OPTION_LABEL[pinnedEntity]}
                </span>
              ) : (
                <select
                  value={selectedEntity}
                  onChange={(e) => onEntityChange(e.target.value as LegalEntityId)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white text-slate-700 border border-slate-200 focus:outline-none cursor-pointer"
                  title="Chọn pháp nhân điều hành"
                >
                  {canSelectAllEntities && <option value="ALL">Toàn Tập Đoàn (ALL)</option>}
                  <option value="MIG">MIG JSC</option>
                  <option value="MVN">Meritronics Việt Nam</option>
                  <option value="MSG">Meritronics Sài Gòn</option>
                </select>
              )
            )}

            <button
              onClick={() => onViewChange('customer_portal')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                currentView === 'customer_portal'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-md shadow-blue-500/25'
                  : 'text-slate-700 hover:text-blue-700 hover:bg-white'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Cổng khách hàng</span>
            </button>

            <button
              onClick={() => onViewChange('partner_portal')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                currentView === 'partner_portal'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/25'
                  : 'text-slate-700 hover:text-emerald-700 hover:bg-white'
              }`}
            >
              <Handshake className="w-4 h-4" />
              <span>Đối tác</span>
            </button>
          </div>

          {!currentUser && (
          <button
            onClick={onOpenGoogleLogin}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-blue-500/25 transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-amber-300" />
            <span>Đăng nhập</span>
          </button>
          )}

          {staffSession && currentView === 'internal_admin' && <ChatLauncher />}
          {staffSession && (
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="px-3 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-bold flex items-center gap-1.5"
            >
              <IdCard className="w-3.5 h-3.5" />
              <span>Hồ sơ của tôi</span>
            </button>
          )}
          {staffSession && isFinanceDepartment(currentUser) && (
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="px-3 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-bold"
            >
              Sổ lao động
            </button>
          )}
          {currentUser && (
            <button
              onClick={async () => {
                await logoutUser();
                onViewChange('public_website');
              }}
              className="px-3 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Đăng xuất và quay về Website bên ngoài"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Thoát</span>
            </button>
          )}
        </div>
      </div>
    </header>
    {staffSession && <MyLabourProfile open={profileOpen} onClose={() => setProfileOpen(false)} />}
    {staffSession && <LabourReviewDialog open={reviewOpen} onClose={() => setReviewOpen(false)} />}
    </>
  );
};



