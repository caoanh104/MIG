import React, { useState } from 'react';
import { ViewMode, SubsystemCode, LegalEntityId, ApprovalRequest } from './types/mig';
import { APPROVAL_REQUESTS } from './data/migData';
import { Header } from './components/common/Header';
import { PublicWebsite } from './components/public/PublicWebsite';
import { PartnerPortal } from './components/portal/PartnerPortal';
import { AdminSidebar } from './components/admin/AdminSidebar';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { SerialTraceModal } from './components/modals/SerialTraceModal';
import { QuoteRequestModal } from './components/modals/QuoteRequestModal';
import { ERPProvider, useERP } from './context/ERPContext';
import { OnlineSigningPortal } from './components/erp/OnlineSigningPortal';
import { AssetQRVerificationPortal } from './components/erp/AssetQRVerificationPortal';
import { GoogleLoginModal } from './components/erp/GoogleLoginModal';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

function AppContent() {
  const {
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
    getPublicAssetQrUrl
  } = useERP();

  const [activeView, setActiveView] = useState<ViewMode>('internal_admin');
  const [activeSubsystem, setActiveSubsystem] = useState<SubsystemCode>('01_DIEU_HANH');
  const [selectedEntity, setSelectedEntity] = useState<LegalEntityId>('ALL');
  const [userRole, setUserRole] = useState<string>('Ban Lãnh Đạo (Tất cả Pháp nhân)');

  // Modals
  const [isSerialModalOpen, setIsSerialModalOpen] = useState(false);
  const [initialTraceSerial, setInitialTraceSerial] = useState<string | undefined>(undefined);
  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState(false);
  const [isGoogleLoginOpen, setIsGoogleLoginOpen] = useState(false);

  // Approvals workflow state
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(APPROVAL_REQUESTS);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => {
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
            date: c.date || '16/09/2026 11:30'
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

  const pendingApprovalsCount = approvals.filter(a => a.status === 'PENDING').length;

  // 1. Public Online 2-Party Signing Portal
  if (activeSigningTarget) {
    return (
      <OnlineSigningPortal
        docType={activeSigningTarget.type}
        docId={activeSigningTarget.docId}
        subId={activeSigningTarget.subId}
        quotes={quotes}
        contracts={contracts}
        onUpdateQuote={upsertQuote}
        onUpdateContract={upsertContract}
        onClose={closeOnlineSigning}
        getPublicSigningUrl={getPublicSigningUrl}
      />
    );
  }

  // 2. Public QR Asset Verification Portal
  if (activeAssetVerifyId) {
    return (
      <AssetQRVerificationPortal
        assetIdOrCode={activeAssetVerifyId}
        assets={assets}
        onClose={closeAssetQrVerify}
        getPublicAssetQrUrl={getPublicAssetQrUrl}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md bg-slate-900 text-white p-4 rounded-xl shadow-2xl border border-slate-700 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-5">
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
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        selectedEntity={selectedEntity}
        onEntityChange={setSelectedEntity}
        onOpenSerialTrace={() => handleOpenSerialTrace()}
        onOpenQuoteModal={() => setIsQuoteModalOpen(true)}
        pendingApprovalsCount={pendingApprovalsCount}
        userRole={userRole}
        onRoleChange={setUserRole}
        onOpenGoogleLogin={() => setIsGoogleLoginOpen(true)}
        onOpenRBACSubsystem={() => {
          setActiveView('internal_admin');
          setActiveSubsystem('20_QUAN_TRI_HE_THONG');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Main Views */}
      <main className="flex-1">
        {/* 1. PUBLIC WEBSITE */}
        {activeView === 'public_website' && (
          <PublicWebsite
            onOpenSerialTrace={handleOpenSerialTrace}
            onOpenQuoteRequest={() => setIsQuoteModalOpen(true)}
            onExploreInternal={() => {
              setActiveView('internal_admin');
              setActiveSubsystem('20_QUAN_TRI_HE_THONG');
            }}
            onSelectSubsystem={(code) => {
              setActiveView('internal_admin');
              setActiveSubsystem(code);
            }}
          />
        )}

        {/* 2. PARTNER B2B PORTAL */}
        {activeView === 'partner_portal' && (
          <PartnerPortal
            onOpenSerialTrace={() => handleOpenSerialTrace()}
          />
        )}

        {/* 3. INTERNAL ADMIN (20 SUBSYSTEMS + LIVE ERP & CRM + RBAC) */}
        {activeView === 'internal_admin' && (
          <div className="max-w-[1720px] mx-auto flex">
            {/* Sidebar with 20 Subsystems */}
            <div className="hidden md:block shrink-0">
              <AdminSidebar
                activeSubsystem={activeSubsystem}
                onSelectSubsystem={(code) => {
                  setActiveSubsystem(code);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                pendingApprovalsCount={pendingApprovalsCount}
              />
            </div>

            {/* Subsystem Content Area */}
            <div className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0 overflow-x-hidden">
              <AdminDashboard
                activeSubsystem={activeSubsystem}
                onSelectSubsystem={(code) => {
                  setActiveSubsystem(code);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                selectedEntity={selectedEntity}
                approvals={approvals}
                onApprove={handleApprove}
                onReject={handleReject}
                onOpenSerialTrace={handleOpenSerialTrace}
                onShowToast={showToast}
                onOpenGoogleLogin={() => setIsGoogleLoginOpen(true)}
              />
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <SerialTraceModal
        isOpen={isSerialModalOpen}
        onClose={() => {
          setIsSerialModalOpen(false);
          setInitialTraceSerial(undefined);
        }}
        initialSerial={initialTraceSerial}
      />

      <QuoteRequestModal
        isOpen={isQuoteModalOpen}
        onClose={() => setIsQuoteModalOpen(false)}
        onSuccess={() => {
          showToast('Yêu cầu báo giá kỹ thuật của bạn đã được gửi thành công đến Khối Kinh doanh & R&D MIG!', 'success');
        }}
      />

      <GoogleLoginModal
        isOpen={isGoogleLoginOpen}
        onClose={() => setIsGoogleLoginOpen(false)}
        onShowToast={showToast}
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
