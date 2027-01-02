import { Modal } from './components/common/Modal';
import React, { Suspense, lazy, useRef, useState } from 'react';
import { ViewMode, SubsystemCode, LegalEntityId, ApprovalRequest } from './types/mig';
import { APPROVAL_REQUESTS, SUBSYSTEMS } from './data/migData';
import { Header } from './components/common/Header';
import { PublicWebsite } from './components/public/PublicWebsite';
import { AdminSidebar } from './components/admin/AdminSidebar';
import { SerialTraceModal } from './components/modals/SerialTraceModal';
import { QuoteRequestModal } from './components/modals/QuoteRequestModal';
import { ERPProvider, useERP } from './context/ERPContext';
import { GoogleLoginModal } from './components/erp/GoogleLoginModal';
import { MustChangePasswordScreen } from './components/erp/MustChangePasswordScreen';
import { SupportDesk } from './components/support/SupportDesk';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SaveSafetyNet } from './components/common/SaveSafetyNet';
import { setSupportRouteContext } from './support/routeContext';
import { CheckCircle2, AlertCircle, Info, X, LayoutGrid, ChevronDown, ChevronLeft } from 'lucide-react';
import { pinnedOperatingEntity } from './utils/dutyRoles';
import { allowedView, isStaffSession } from './utils/sessionView';

// Tải theo nhu cầu: khách xem website công khai không phải tải mã của khu quản trị / cổng ký số
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const PartnerPortal = lazy(() =>
  import('./components/portal/PartnerPortal').then((m) => ({ default: m.PartnerPortal }))
);
const OnlineSigningPortal = lazy(() =>
  import('./components/erp/OnlineSigningPortal').then((m) => ({ default: m.OnlineSigningPortal }))
);
const AssetQRVerificationPortal = lazy(() =>
  import('./components/erp/AssetQRVerificationPortal').then((m) => ({ default: m.AssetQRVerificationPortal }))
);

function LoadingPanel() {
  return (
    <div className="w-full py-24 flex items-center justify-center text-sm text-slate-500" role="status">
      Đang tải...
    </div>
  );
}

function AppContent() {
  const {
    currentUser,
    quotes,
    contracts,
    assets,
    upsertQuote,
    upsertContract,
    activeSigningTarget,
    closeOnlineSigning,
    getPublicSigningUrl,
    activeAssetVerifyId,
    closeAssetQrVerify,
    getPublicAssetQrUrl,
    approvals: liveApprovals
  } = useERP();

  const [activeView, setActiveView] = useState<ViewMode>(() =>
    currentUser ? 'internal_admin' : 'public_website'
  );
  const [activeSubsystem, setActiveSubsystem] = useState<SubsystemCode>('01_DIEU_HANH');
  const [selectedEntity, setSelectedEntityState] = useState<LegalEntityId>(() => {
    return pinnedOperatingEntity(currentUser) ?? 'ALL';
  });
  const handleEntityChange = (entity: LegalEntityId) => {
    if (pinnedOperatingEntity(currentUser)) return;
    setSelectedEntityState(entity);
  };

  React.useEffect(() => {
    if (!currentUser) {
      setSelectedEntityState('ALL');
      return;
    }
    const scope = pinnedOperatingEntity(currentUser);
    if (scope) setSelectedEntityState(scope);
  }, [currentUser?.id, currentUser?.entity, currentUser?.role, currentUser?.departmentCode, currentUser?.status]);
  const [userRole, setUserRole] = useState<string>('Ban Lãnh Đạo (Tất cả Pháp nhân)');

  React.useEffect(() => {
    if (!currentUser && activeView === 'internal_admin') {
      setActiveView('public_website');
    }
    if (currentUser?.accountKind === 'CUSTOMER' && activeView === 'internal_admin') {
      setActiveView('customer_portal');
    }
  }, [currentUser, activeView]);

  // Modals & Mobile Right-Side Subsystem Drawer
  const [isSerialModalOpen, setIsSerialModalOpen] = useState(false);
  const [initialTraceSerial, setInitialTraceSerial] = useState<string | undefined>(undefined);
  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState(false);
  const [isGoogleLoginOpen, setIsGoogleLoginOpen] = useState(false);
  const [isMobileSubsystemOpen, setIsMobileSubsystemOpen] = useState(false);

  const currentSubsystemMeta =
    SUBSYSTEMS.find((s) => s.code === activeSubsystem) || SUBSYSTEMS[0];

  // Approvals workflow state
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(APPROVAL_REQUESTS);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastMessage({ text, type });
    // Thông báo sau thay thông báo trước thì tính lại 4 giây, không để hẹn giờ cũ tắt mất.
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const handleOpenSerialTrace = (serial?: string) => {
    setInitialTraceSerial(serial);
    setIsSerialModalOpen(true);
  };

  const handleApprove = (id: string) => {
    setApprovals(prev =>
      prev.map(item => {
        if (item.id === id) {
          const updatedChain = item.approverChain.map(c => ({
            ...c,
            status: 'APPROVED' as const,
            date: c.date || new Date().toLocaleString('vi-VN')
          }));
          return {
            ...item,
            status: 'APPROVED' as const,
            approverChain: updatedChain
          };
        }
        return item;
      })
    );
    showToast(`Hồ sơ ${id} đã được phê duyệt thành công! Lệnh tiếp theo đã được chuyển sang bộ phận liên quan.`, 'success');
  };

  const handleReject = (id: string) => {
    setApprovals(prev =>
      prev.map(item => {
        if (item.id === id) {
          return {
            ...item,
            status: 'REJECTED' as const
          };
        }
        return item;
      })
    );
    showToast(`Hồ sơ ${id} đã được trả lại / từ chối phê duyệt.`, 'error');
  };

  const pendingApprovalsCount = liveApprovals.filter((a) => a.status === 'Chờ phê duyệt').length;

  React.useEffect(() => {
    const audience =
      activeView === 'partner_portal' ? 'PARTNER' : activeView === 'customer_portal' ? 'CUSTOMER' : 'STAFF';
    const portalLabel = audience === 'PARTNER' ? 'Cổng đối tác' : audience === 'CUSTOMER' ? 'Cổng khách hàng' : currentSubsystemMeta.title;
    setSupportRouteContext({
      moduleCode: audience === 'STAFF' ? activeSubsystem : audience,
      moduleLabel: portalLabel,
      route: `${activeView}/${audience === 'STAFF' ? activeSubsystem : audience}`,
      audience,
    });
  }, [activeView, activeSubsystem, currentSubsystemMeta.title]);

  // 1. Public Online 2-Party Signing Portal
  if (activeSigningTarget) {
    return (
      <>
      <MustChangePasswordScreen />
      <Suspense fallback={<LoadingPanel />}>
      <ErrorBoundary title="Không mở được cổng ký số">
      <OnlineSigningPortal
        docType={activeSigningTarget.type}
        docId={activeSigningTarget.docId}
        subId={activeSigningTarget.subId}
        token={activeSigningTarget.token}
        quotes={quotes}
        contracts={contracts}
        onUpdateQuote={upsertQuote}
        onUpdateContract={upsertContract}
        onClose={closeOnlineSigning}
        getPublicSigningUrl={getPublicSigningUrl}
        onShowToast={showToast}
      />
      </ErrorBoundary>
      </Suspense>
      </>
    );
  }

  // 2. Public QR Asset Verification Portal
  if (activeAssetVerifyId) {
    return (
      <>
      <MustChangePasswordScreen />
      <Suspense fallback={<LoadingPanel />}>
      <ErrorBoundary title="Không mở được trang quét mã tài sản">
      <AssetQRVerificationPortal
        assetIdOrCode={activeAssetVerifyId}
        assets={assets}
        onClose={closeAssetQrVerify}
        getPublicAssetQrUrl={getPublicAssetQrUrl}
      />
      </ErrorBoundary>
      </Suspense>
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      <MustChangePasswordScreen />
      {isStaffSession(currentUser) && <SaveSafetyNet onShowToast={showToast} />}
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md bg-slate-900 text-white p-4 rounded-xl shadow-2xl border border-slate-700 flex items-start gap-3">
          {toastMessage.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />}
          {toastMessage.type === 'error' && <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />}
          {toastMessage.type === 'info' && <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />}
          <div className="flex-1 text-xs leading-relaxed font-medium">
            {toastMessage.text}
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Global Header */}
      <Header
        currentView={activeView}
        onViewChange={(view) => {
          if (view === 'internal_admin' && !currentUser) {
            setIsGoogleLoginOpen(true);
            return;
          }
          // Tài khoản khách hàng không có khu quản trị: đưa về cổng khách.
          setActiveView(allowedView(currentUser, view));
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
        selectedEntity={selectedEntity}
        onEntityChange={handleEntityChange}
        onOpenSerialTrace={() => handleOpenSerialTrace()}
        onOpenQuoteModal={() => setIsQuoteModalOpen(true)}
        pendingApprovalsCount={pendingApprovalsCount}
        userRole={userRole}
        onRoleChange={setUserRole}
        onOpenGoogleLogin={() => setIsGoogleLoginOpen(true)}
        onOpenRBACSubsystem={() => {
          if (!currentUser) {
            setIsGoogleLoginOpen(true);
            return;
          }
          setActiveView('internal_admin');
          setActiveSubsystem('20_QUAN_TRI_HE_THONG');
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
      />

      {/* Main Views */}
      <main className="flex-1">
        <Suspense fallback={<LoadingPanel />}>
        {/* 1. WEBSITE BÊN NGOÀI (Mặc định khi chưa đăng nhập - Không đưa video lên giao diện website) */}
        {(activeView === 'public_website' || (!currentUser && activeView === 'internal_admin')) && (
          <PublicWebsite onOpenQuoteModal={() => setIsQuoteModalOpen(true)} />
        )}

        {/* 2. CỔNG KHÁCH HÀNG */}
        {activeView === 'customer_portal' && (
          <ErrorBoundary title="Không mở được cổng khách hàng">
          <PartnerPortal
            portalType="customer"
            onOpenSerialTrace={handleOpenSerialTrace}
            onOpenLogin={() => setIsGoogleLoginOpen(true)}
          />
          </ErrorBoundary>
        )}

        {/* 3. ĐỐI TÁC */}
        {activeView === 'partner_portal' && (
          <ErrorBoundary title="Không mở được cổng đối tác">
          <PartnerPortal
            portalType="partner"
            onOpenSerialTrace={handleOpenSerialTrace}
            onOpenLogin={() => setIsGoogleLoginOpen(true)}
          />
          </ErrorBoundary>
        )}

        {/* 4. HỆ THỐNG QUẢN TRỊ PLATFORM BÊN TRONG (Chỉ hiển thị sau khi đã đăng nhập) */}
        {activeView === 'internal_admin' && isStaffSession(currentUser) && (
          <div className="max-w-[1720px] mx-auto flex flex-col md:flex-row relative">
            {/* Thanh Điều Khiển Phân Hệ Trên Điện Thoại (Nút sổ danh sách nằm bên phải để thao tác nhanh) */}
            <div className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-blue-200 px-3.5 py-2.5 shadow-sm flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-mono text-[11px] font-black shrink-0">
                  {currentSubsystemMeta.number}
                </span>
                <span className="text-xs font-extrabold text-slate-900 truncate">
                  {currentSubsystemMeta.title}
                </span>
              </div>

              {/* Nút nằm bên phải để sổ danh sách phân hệ điều hành */}
              <button
                type="button"
                onClick={() => setIsMobileSubsystemOpen((prev) => !prev)}
                className="ml-auto shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md shadow-blue-500/25 transition-colors cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-amber-300" />
                <span>Phân hệ Điều hành</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 ${
                    isMobileSubsystemOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {/* Nút Gạt Nhanh Nằm Sát Cạnh Phải Màn Hình Điện Thoại Khi Đang Cuộn Trang */}
            {!isMobileSubsystemOpen && (
              <button
                type="button"
                onClick={() => setIsMobileSubsystemOpen(true)}
                className="md:hidden fixed right-0 top-1/2 -translate-y-1/2 z-40 bg-gradient-to-b from-blue-600 to-indigo-700 text-white pl-2.5 pr-1.5 py-3.5 rounded-l-2xl shadow-[0_8px_30px_rgba(37,99,235,0.45)] border-y border-l border-cyan-300/50 flex flex-col items-center gap-1.5 transition-colors cursor-pointer"
                title="Mở danh sách Phân hệ Điều hành bên phải"
              >
                <ChevronLeft className="w-4 h-4 text-amber-300" />
                <span className="text-[10px] font-black uppercase tracking-tighter [writing-mode:vertical-rl] rotate-180">
                  PHÂN HỆ ({currentSubsystemMeta.number})
                </span>
              </button>
            )}

            {/* Ngăn Sổ Ra Từ Bên Phải Trên Điện Thoại (Right-Side Slide-Out Subsystem Drawer) */}
            {isMobileSubsystemOpen && (
              <Modal open onClose={() => setIsMobileSubsystemOpen(false)} className="md:hidden fixed inset-0 z-50 flex justify-end">
                {/* Lớp nền mờ bấm để đóng */}
                <div
                  onClick={() => setIsMobileSubsystemOpen(false)}
                  className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
                />
                {/* Khung Phân Hệ Nằm Bên Phải Sổ Ra */}
                <div className="relative z-10 w-[86vw] max-w-[340px] h-full bg-white shadow-2xl border-l-2 border-blue-500 flex flex-col">
                  <AdminSidebar
                    activeSubsystem={activeSubsystem}
                    onSelectSubsystem={(code) => {
                      setActiveSubsystem(code);
                      setIsMobileSubsystemOpen(false);
                      window.scrollTo({ top: 0, behavior: 'auto' });
                    }}
                    pendingApprovalsCount={pendingApprovalsCount}
                    isMobileDrawer
                    onCloseMobileDrawer={() => setIsMobileSubsystemOpen(false)}
                  />
                </div>
              </Modal>
            )}

            {/* Sidebar with the subsystem list on desktop */}
            <div className="hidden md:block shrink-0">
              <AdminSidebar
                activeSubsystem={activeSubsystem}
                onSelectSubsystem={(code) => {
                  setActiveSubsystem(code);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                pendingApprovalsCount={pendingApprovalsCount}
              />
            </div>

            {/* Subsystem Content Area */}
            <div className="flex-1 p-3.5 sm:p-6 lg:p-8 min-w-0 overflow-x-hidden">
              <ErrorBoundary title="Không mở được phân hệ quản trị" resetKey={activeSubsystem}>
              <AdminDashboard
                activeSubsystem={activeSubsystem}
                onSelectSubsystem={(code) => {
                  setActiveSubsystem(code);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                selectedEntity={selectedEntity}
                approvals={approvals}
                onApprove={handleApprove}
                onReject={handleReject}
                onOpenSerialTrace={handleOpenSerialTrace}
                onShowToast={showToast}
                onOpenGoogleLogin={() => setIsGoogleLoginOpen(true)}
              />
              </ErrorBoundary>
            </div>
          </div>
        )}
        </Suspense>
      </main>

      {/* Modals */}
      <ErrorBoundary title="Không mở được tra cứu serial">
      <SerialTraceModal
        isOpen={isSerialModalOpen}
        onClose={() => {
          setIsSerialModalOpen(false);
          setInitialTraceSerial(undefined);
        }}
        initialSerial={initialTraceSerial}
      />
      </ErrorBoundary>

      <QuoteRequestModal
        isOpen={isQuoteModalOpen}
        onClose={() => setIsQuoteModalOpen(false)}
        onSuccess={() => {
          showToast('Yêu cầu báo giá kỹ thuật của bạn đã được gửi thành công đến Khối Kinh doanh & R&D MIG!', 'success');
        }}
      />

      {currentUser && <SupportDesk />}
      <GoogleLoginModal
        isOpen={isGoogleLoginOpen}
        onClose={() => setIsGoogleLoginOpen(false)}
        onShowToast={showToast}
        onLoginSuccess={() => {
          setActiveView('internal_admin');
        }}
        onGoToRBACManage={() => {
          setActiveView('internal_admin');
          setActiveSubsystem('20_QUAN_TRI_HE_THONG');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ERPProvider>
      <AppContent />
    </ERPProvider>
  );
}
