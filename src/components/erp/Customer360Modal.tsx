import { Modal } from '../common/Modal';
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { viLabel } from '../../lib/viLabels';
import { ERPCustomer, CustomerContact, DecisionRoleType } from '../../types/erp';
import {
  assignmentHistoryParty,
  customerAssigneeLabel,
  customerPlainField,
  customerPointOfContactSummary
} from '../../utils/customerProfile';
import { CustomerB2BEditModal } from './CustomerB2BEditModal';
import { SalesModuleCode } from '../../types/mig';
import { SAMPLE_SERIAL_DATABASE } from '../../data/migData';
import { DemoDataBanner } from '../common/DemoDataBanner';
import {
  X,
  Building2,
  Users,
  CalendarClock,
  Layers,
  FileText,
  CheckSquare,
  Truck,
  DollarSign,
  Cpu,
  Headphones,
  HeartHandshake,
  Plus,
  Phone,
  Mail,
  ExternalLink,
  CheckCircle2,
  ShieldCheck
} from 'lucide-react';

interface Customer360ModalProps {
  isOpen?: boolean;
  customer: ERPCustomer | null;
  onClose: () => void;
  onNavigateModule: (moduleCode: SalesModuleCode) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type Tab360Key =
  | 'info'
  | 'contacts'
  | 'activities'
  | 'opportunities'
  | 'quotes'
  | 'contracts'
  | 'deployments'
  | 'payments'
  | 'devices_software'
  | 'warranty_maint'
  | 'care';

const ROLE_LABELS: Record<DecisionRoleType, { label: string; badge: string }> = {
  DECISION_MAKER: { label: 'Người quyết định chốt mua', badge: 'bg-red-100 text-red-800' },
  APPROVER: { label: 'Người phê duyệt ngân sách', badge: 'bg-orange-100 text-orange-800' },
  INFLUENCER: { label: 'Người ảnh hưởng / Cố vấn', badge: 'bg-amber-100 text-amber-800' },
  TECHNICAL_EVALUATOR: { label: 'Thẩm định Kỹ thuật / R&D', badge: 'bg-blue-100 text-blue-800' },
  TECHNICAL: { label: 'Đầu mối Kỹ thuật / R&D', badge: 'bg-blue-100 text-blue-800' },
  PROCUREMENT: { label: 'Mua hàng / Đấu thầu', badge: 'bg-purple-100 text-purple-800' },
  ACCOUNTING: { label: 'Kế toán thanh toán', badge: 'bg-emerald-100 text-emerald-800' },
  END_USER: { label: 'Người vận hành trực tiếp', badge: 'bg-slate-100 text-slate-700' },
  USER: { label: 'Người sử dụng', badge: 'bg-slate-100 text-slate-700' }
};

export const Customer360Modal: React.FC<Customer360ModalProps> = ({
  customer,
  onClose,
  onNavigateModule,
  onShowToast
}) => {
  const {
    customers,
    leads,
    quotes,
    contracts,
    payments,
    salesActivities,
    deploymentHandovers,
    warrantyTickets,
    maintenanceSchedules,
    customerCareRecords,
    upsertCustomer,
    canAccessSubsystem,
    canCreateEdit,
    currentUser
  } = useERP();

  const [activeTab, setActiveTab] = useState<Tab360Key>('info');
  const [editingProfile, setEditingProfile] = useState(false);

  // Add Contact Form State
  const [newContactName, setNewContactName] = useState('');
  const [newContactPos, setNewContactPos] = useState('Trưởng phòng Mua hàng');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactRole, setNewContactRole] = useState<DecisionRoleType>('DECISION_MAKER');

  if (!customer) return null;

  const matchCust = (cId?: string, cName?: string, taxId?: string) => {
    if (cId && cId === customer.id) return true;
    if (taxId && customer.taxId && taxId.trim().toLowerCase() === customer.taxId.trim().toLowerCase()) return true;
    if (cName && customer.name && cName.toLowerCase().includes(customer.name.toLowerCase().slice(0, 14))) return true;
    return false;
  };

  const custContacts: CustomerContact[] =
    customer.contacts && customer.contacts.length > 0
      ? customer.contacts
      : [
          {
            id: `cnt-primary-${customer.id}`,
            fullName: customer.representative,
            position: customer.position,
            phone: customer.phone,
            email: customer.email,
            decisionRole: 'DECISION_MAKER',
            isPrimary: true
          }
        ];

  const custActivities = salesActivities.filter((a) => matchCust(a.customerId, a.customerName));
  const custLeads = leads.filter((l) => matchCust(l.customerId, l.customerName, l.taxId));
  const custQuotes = quotes.filter((q) => matchCust(q.customerId, q.customerName, q.customerTaxId));
  const custContracts = contracts.filter((c) => matchCust(c.customerId, c.partnerName, c.partnerTaxId));
  const custHandovers = deploymentHandovers.filter((h) => matchCust(h.customerId, h.customerName));
  const custPayments = payments.filter(
    (p) =>
      matchCust(p.customerId, p.partnerName) ||
      custContracts.some((c) => c.id === p.contractId || c.code === p.contractCode)
  );
  const custSerials = SAMPLE_SERIAL_DATABASE.filter((s) => matchCust(undefined, s.customerName));
  const custTickets = warrantyTickets.filter((t) => matchCust(t.customerId, t.customerName));
  const custMaint = maintenanceSchedules.filter((m) => matchCust(m.customerId, m.customerName));
  const custCare = customerCareRecords.filter((cr) => matchCust(cr.customerId, cr.customerName));

  const totalContractVal = custContracts.reduce((s, c) => s + (c.value || 0), 0);
  const totalPaidVal = custContracts.reduce((s, c) => s + (c.paidAmount || 0), 0);
  const totalDebtVal = Math.max(0, totalContractVal - totalPaidVal);

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactName.trim()) return;
    const added: CustomerContact = {
      id: `cnt-${Date.now()}`,
      fullName: newContactName.trim(),
      position: newContactPos.trim() || 'Đại diện liên hệ',
      phone: newContactPhone.trim(),
      email: newContactEmail.trim(),
      decisionRole: newContactRole,
      isPrimary: false
    };
    const updatedCustomer: ERPCustomer = {
      ...customer,
      contacts: [...custContacts, added],
      updatedAt: new Date().toISOString()
    };
    await upsertCustomer(updatedCustomer);
    setNewContactName('');
    setNewContactPhone('');
    setNewContactEmail('');
    onShowToast(`Đã thêm người liên hệ "${added.fullName}" vào hồ sơ ${customer.name}!`, 'success');
  };

  const tabs: {
    key: Tab360Key;
    label: string;
    count?: number;
    icon: React.ReactNode;
    moduleCode: SalesModuleCode;
  }[] = [
    { key: 'info', label: '1. Thông tin', icon: <Building2 className="w-3.5 h-3.5" />, moduleCode: 'KD01' },
    { key: 'contacts', label: '2. Người liên hệ', count: custContacts.length, icon: <Users className="w-3.5 h-3.5" />, moduleCode: 'KD01' },
    { key: 'activities', label: '3. Hoạt động', count: custActivities.length, icon: <CalendarClock className="w-3.5 h-3.5" />, moduleCode: 'KD02' },
    { key: 'opportunities', label: '4. Cơ hội', count: custLeads.length, icon: <Layers className="w-3.5 h-3.5" />, moduleCode: 'KD03' },
    { key: 'quotes', label: '5. Báo giá', count: custQuotes.length, icon: <FileText className="w-3.5 h-3.5" />, moduleCode: 'KD05' },
    { key: 'contracts', label: '6. Hợp đồng', count: custContracts.length, icon: <CheckSquare className="w-3.5 h-3.5" />, moduleCode: 'KD06' },
    { key: 'deployments', label: '7. Triển khai', count: custHandovers.length, icon: <Truck className="w-3.5 h-3.5" />, moduleCode: 'KD07' },
    { key: 'payments', label: '8. Thanh toán', count: custPayments.length, icon: <DollarSign className="w-3.5 h-3.5" />, moduleCode: 'KD08' },
    { key: 'devices_software', label: '9. Thiết bị/PM', count: custSerials.length + custContracts.length, icon: <Cpu className="w-3.5 h-3.5" />, moduleCode: 'KD11' },
    { key: 'warranty_maint', label: '10. Bảo hành/BT', count: custTickets.length + custMaint.length, icon: <Headphones className="w-3.5 h-3.5" />, moduleCode: 'KD11' },
    { key: 'care', label: '11. Chăm sóc', count: custCare.length, icon: <HeartHandshake className="w-3.5 h-3.5" />, moduleCode: 'KD09' }
  ];

  const visibleTabs = tabs.filter((t) => canAccessSubsystem(t.moduleCode));

  return (
    <>
    <Modal open onClose={onClose} className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Customer Identity Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
              <span className="font-mono font-bold text-indigo-400">{customer.code}</span>
              <span>•</span>
              <span>MST: <strong className="font-mono text-white">{customer.taxId}</strong></span>
              <span>•</span>
              <span>{customer.category}</span>
              <span>•</span>
              <span>Pháp nhân: <strong className="text-amber-300">{customer.entity}</strong></span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-indigo-400 shrink-0" />
              Hồ Sơ Khách Hàng Tổng Hợp 360°: {customer.name}
            </h3>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-4 bg-slate-800/90 border border-slate-700 px-3.5 py-2 rounded-xl text-xs">
              <div>
                <div className="text-[10px] text-slate-400">Tổng Giá Trị HĐ</div>
                <div className="font-mono font-bold text-white">{totalContractVal.toLocaleString('vi-VN')} đ</div>
              </div>
              <div className="h-6 w-px bg-slate-700" />
              <div>
                <div className="text-[10px] text-slate-400">Đã Thực Thu</div>
                <div className="font-mono font-bold text-emerald-400">{totalPaidVal.toLocaleString('vi-VN')} đ</div>
              </div>
              <div className="h-6 w-px bg-slate-700" />
              <div>
                <div className="text-[10px] text-slate-400">Còn Phải Thu</div>
                <div className="font-mono font-bold text-amber-400">{totalDebtVal.toLocaleString('vi-VN')} đ</div>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 11-Tab Navigation Bar */}
        <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {visibleTabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === t.key
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-indigo-50 border border-slate-200/80'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                    activeTab === t.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Tab Content Body */}
        <div className="p-6 overflow-y-auto flex-1 text-xs space-y-4">
          {/* TAB 1: THÔNG TIN CHUNG */}
          {activeTab === 'info' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-900 text-sm">Thông Tin Pháp Lý & Định Danh</h4>
                  {canCreateEdit && (
                    <button
                      type="button"
                      onClick={() => setEditingProfile(true)}
                      className="px-2.5 py-1 bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-lg font-bold"
                    >
                      Sửa hồ sơ
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-600">
                  <div>Mã khách hàng: <strong className="font-mono text-slate-900">{customer.code}</strong></div>
                  <div>Mã số thuế: <strong className="font-mono text-slate-900">{customer.taxId}</strong></div>
                  <div>Loại hình: <strong className="text-slate-900">{customer.customerType === 'INDIVIDUAL' ? 'Cá nhân' : 'Doanh nghiệp B2B'}</strong></div>
                  <div>Phân nhóm: <strong className="text-slate-900">{customer.category}</strong></div>
                  <div>Ngành nghề: <strong className="text-slate-900">{customerPlainField(customer.industry)}</strong></div>
                  <div>Nguồn khách: <strong className="text-slate-900">{customerPlainField(customer.leadSource)}</strong></div>
                </div>
                <div className="pt-2 border-t border-slate-200 text-slate-600">
                  Địa chỉ trụ sở: <strong className="text-slate-900">{customer.address}</strong>
                </div>
                <div className="text-slate-600">
                  Tài khoản ngân hàng: <strong className="font-mono text-blue-700">{customer.bankAccount || 'Chưa cập nhật'}</strong>
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <h4 className="font-bold text-slate-900 text-sm">Phụ Trách Kinh Doanh & Lịch Sử Chuyển Giao</h4>
                <div className="text-slate-600">
                  Người phụ trách hiện tại: <strong className="text-indigo-700">{customerAssigneeLabel(customer.assignedTo)}</strong>
                </div>
                <div className="text-slate-600">
                  Đầu mối: <strong className="text-slate-900">{customerPointOfContactSummary(customer)}</strong>
                </div>
                {customer.updatedBy && (
                  <div className="text-slate-500">Cập nhật bởi {customer.updatedBy}</div>
                )}
                <div className="text-slate-600">
                  Đại diện pháp luật: <strong className="text-slate-900">{customer.representative}</strong> ({customer.position})
                </div>
                <div className="flex items-center gap-4 text-slate-600">
                  <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-blue-600" /> {customer.phone}</span>
                  <span className="flex items-center gap-1"><Mail className="w-3.5 h-3.5 text-slate-500" /> {customer.email}</span>
                </div>
                {customer.assignmentHistory && customer.assignmentHistory.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 space-y-1">
                    <div className="font-bold text-slate-700">Lịch sử bàn giao phụ trách:</div>
                    {customer.assignmentHistory.map((h) => (
                      <div key={h.id} className="text-[11px] text-slate-600">
                        • {h.date}: {assignmentHistoryParty(h, 'from')} → <strong>{assignmentHistoryParty(h, 'to')}</strong> ({h.reason})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: NGƯỜI LIÊN HỆ & VAI TRÒ QUYẾT ĐỊNH MUA */}
          {activeTab === 'contacts' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {custContacts.map((cnt) => (
                  <div key={cnt.id} className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <strong className="text-sm text-slate-900">{cnt.fullName}</strong>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${ROLE_LABELS[cnt.decisionRole]?.badge}`}>
                          {ROLE_LABELS[cnt.decisionRole]?.label}
                        </span>
                      </div>
                      <div className="text-slate-600">Chức vụ: <strong>{cnt.position}</strong></div>
                      <div className="flex items-center gap-3 text-slate-600 pt-1">
                        <span>SĐT: <strong className="font-mono">{cnt.phone}</strong></span>
                        <span>•</span>
                        <span>Email: <strong>{cnt.email}</strong></span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddContact} className="p-4 bg-indigo-50/60 rounded-xl border border-indigo-200 space-y-3">
                <h5 className="font-bold text-indigo-950">Thêm Người Liên Hệ & Vai Trò Quyết Định Mua</h5>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    placeholder="Họ và tên (*)"
                    className="p-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={newContactPos}
                    onChange={(e) => setNewContactPos(e.target.value)}
                    placeholder="Chức vụ"
                    className="p-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <select
                    value={newContactRole}
                    onChange={(e) => setNewContactRole(e.target.value as DecisionRoleType)}
                    className="p-2 bg-white border border-slate-300 rounded-lg font-semibold"
                  >
                    {(Object.keys(ROLE_LABELS) as DecisionRoleType[]).map((rk) => (
                      <option key={rk} value={rk}>{ROLE_LABELS[rk].label}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newContactPhone}
                    onChange={(e) => setNewContactPhone(e.target.value)}
                    placeholder="Số điện thoại"
                    className="p-2 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={newContactEmail}
                      onChange={(e) => setNewContactEmail(e.target.value)}
                      placeholder="Email"
                      className="flex-1 p-2 bg-white border border-slate-300 rounded-lg"
                    />
                    <button type="submit" className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold shrink-0">
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: HOẠT ĐỘNG BÁN HÀNG */}
          {activeTab === 'activities' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Nhật Ký Cuộc Gọi, Cuộc Hẹn, Tư Vấn & Demo ({custActivities.length})</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD02');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD02 Hoạt động bán hàng <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custActivities.map((act) => (
                <div key={act.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-start gap-4">
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900">{act.code} — {act.title}</div>
                    <div className="text-slate-600">Kết quả: {act.outcome}</div>
                    <div className="text-indigo-700 font-medium">Bước tiếp theo: {act.nextAction}</div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-mono text-slate-500">{act.dueDate}</div>
                    <div className="font-semibold text-slate-800">{act.assignedTo}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: CƠ HỘI KINH DOANH */}
          {activeTab === 'opportunities' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Danh Sách Cơ Hội Kinh Doanh ({custLeads.length})</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD03');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD03 phễu cơ hội <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custLeads.map((l) => (
                <div key={l.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{l.code}: {l.title}</div>
                    <div className="text-slate-600 mt-0.5">Giải pháp: {l.productInterest} • Phụ trách: {l.assignedTo}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-black text-indigo-700">{l.estimatedValue.toLocaleString('vi-VN')} đ</div>
                    <div className="text-[11px] text-slate-500">Giai đoạn: <strong>{viLabel(l.stage)}</strong></div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: BÁO GIÁ */}
          {activeTab === 'quotes' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Hồ Sơ Báo Giá Kỹ Thuật & Thương Mại ({custQuotes.length})</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD05');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD05 Khảo sát & Báo giá <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custQuotes.map((q) => (
                <div key={q.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{q.code} — {q.subject}</div>
                    <div className="text-slate-600 mt-0.5">Ngày lập: {q.date} • Hiệu lực: {q.validUntil} • Trạng thái: <strong>{q.status}</strong></div>
                  </div>
                  <div className="font-mono font-black text-blue-700 shrink-0">{q.totalAmount.toLocaleString('vi-VN')} đ</div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 6: HỢP ĐỒNG */}
          {activeTab === 'contracts' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Hợp Đồng Kinh Tế & Đơn Hàng ({custContracts.length})</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD06');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD06 Hợp đồng & Đơn hàng <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custContracts.map((c) => (
                <div key={c.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{c.code} — {c.description}</div>
                    <div className="text-slate-600 mt-0.5">Hiệu lực: {c.period} • Bảo hành: {c.warrantyMonths} tháng • Sản phẩm: {c.itemsSummary}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-black text-slate-900">{c.value.toLocaleString('vi-VN')} đ</div>
                    <div className="text-emerald-700 font-mono text-[11px]">Đã thu: {(c.paidAmount || 0).toLocaleString('vi-VN')} đ</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 7: TRIỂN KHAI */}
          {activeTab === 'deployments' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Phiếu Bàn Giao & Mốc Triển Khai Kỹ Thuật ({custHandovers.length})</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD07');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD07 Bàn giao & Triển khai <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custHandovers.map((h) => (
                <div key={h.id} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <div className="font-bold text-slate-900">{h.code} (HĐ: {h.contractCode} • Dự án: {h.projectCode})</div>
                    <span className="font-bold text-indigo-700">{viLabel(h.status)}</span>
                  </div>
                  <div className="text-slate-600">Cấu hình bàn giao: <strong>{h.hardwareConfig}</strong></div>
                  <div className="text-slate-600">Cam kết tính năng: {h.committedFeatures}</div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 8: THANH TOÁN & CÔNG NỢ */}
          {activeTab === 'payments' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Lịch Sử Thanh Toán & Đối Chiếu Kế Toán ({custPayments.length})</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD08');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD08 Thanh toán & Công nợ <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custPayments.map((p) => (
                <div key={p.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{p.code} (HĐ: {p.contractCode})</div>
                    <div className="text-slate-600">{p.note} • Ngày: {p.date}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-black text-emerald-700">{p.amount.toLocaleString('vi-VN')} đ</div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      {p.accountingStatus === 'PENDING_ACCOUNTING' ? 'Chờ Kế toán xác nhận' : 'Đã xác nhận thực thu'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 9: THIẾT BỊ & PHẦN MỀM ĐÃ BÀN GIAO */}
          {activeTab === 'devices_software' && (
            <div className="space-y-3">
              <DemoDataBanner />
              <h4 className="font-bold text-slate-900">Danh Mục Thiết Bị Theo Serial & Hệ Thống Phần Mềm Đang Vận Hành</h4>
              {custSerials.map((sr) => (
                <div key={sr.serialNumber} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-4">
                  <div>
                    <div className="font-mono font-bold text-blue-700">{sr.serialNumber} — {sr.productName}</div>
                    <div className="text-slate-600">Firmware: {sr.firmwareVersion} • Vị trí lắp: {sr.installationSite}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-emerald-700 font-bold flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Bảo hành đến {sr.warrantyExpireDate}</div>
                    <div className="text-[11px] text-slate-500">HĐ: {sr.contractCode}</div>
                  </div>
                </div>
              ))}
              {custContracts.map((c) => (
                <div key={c.id} className="p-3.5 bg-indigo-50/40 rounded-xl border border-indigo-100 flex justify-between items-center gap-4">
                  <div>
                    <div className="font-bold text-slate-900">Lô bàn giao theo Hợp đồng {c.code}</div>
                    <div className="text-slate-600">{c.itemsSummary} • Địa điểm: {c.deliveryLocation}</div>
                  </div>
                  <div className="text-right font-semibold text-indigo-700">Bảo hành {c.warrantyMonths} tháng</div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 10: BẢO HÀNH & BẢO TRÌ */}
          {activeTab === 'warranty_maint' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Phiếu Hỗ Trợ Kỹ Thuật SLA & Lịch Bảo Trì Định Kỳ</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD11');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD11 Bảo hành & Bảo trì <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custTickets.map((tk) => (
                <div key={tk.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-start gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{tk.code} — Serial: {tk.serialNumber} ({tk.issueCategory})</div>
                    <div className="text-slate-600">{tk.issueDescription}</div>
                    {tk.resolutionResult && <div className="text-emerald-700 font-medium mt-0.5">Xử lý: {tk.resolutionResult}</div>}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-bold text-indigo-700">{viLabel(tk.status)}</span>
                    <div className="text-[11px] text-slate-500">{tk.warrantyCoverage === 'FREE_WARRANTY' ? 'Bảo hành miễn phí' : `Có phí: ${(tk.serviceFeeAmount ?? 0).toLocaleString('vi-VN')} đ`}</div>
                  </div>
                </div>
              ))}
              {custMaint.map((m) => (
                <div key={m.id} className="p-3.5 bg-purple-50/40 rounded-xl border border-purple-200 flex justify-between items-center gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{m.code}: {m.scopeDescription}</div>
                    <div className="text-slate-600">Chu kỳ: {m.cycleLabel} • Lần kế tiếp: <strong>{m.nextMaintenanceDate}</strong></div>
                  </div>
                  <span className="font-bold text-purple-800">{viLabel(m.status)}</span>
                </div>
              ))}
            </div>
          )}

          {/* TAB 11: CHĂM SÓC & TÁI KÝ */}
          {activeTab === 'care' && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-900">Chăm Sóc Khách Hàng, Khảo Sát CSAT & Cơ Hội Gia Hạn / Bán Thêm</h4>
                <button
                  onClick={() => {
                    onClose();
                    onNavigateModule('KD09');
                  }}
                  className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                >
                  Mở KD09 Chăm sóc & Tái ký <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              {custCare.map((cr) => (
                <div key={cr.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-start gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{cr.code} — {cr.title}</div>
                    <div className="text-slate-600 mt-0.5">{cr.feedbackSummary}</div>
                  </div>
                  <div className="text-right shrink-0">
                    {cr.csatScore && <div className="font-bold text-amber-600">CSAT: {cr.csatScore}/5 ★</div>}
                    {cr.expansionValue && <div className="font-mono font-bold text-emerald-700">+{cr.expansionValue.toLocaleString('vi-VN')} đ</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex items-center justify-between text-xs shrink-0">
          <span className="text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Dữ liệu liên thông trực tiếp qua khóa <code>customerId = {customer.id}</code> trên Firestore
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-bold"
          >
            Đóng Hồ Sơ 360°
          </button>
        </div>
      </div>
    </Modal>
    {editingProfile && canCreateEdit && (
      <CustomerB2BEditModal
        customer={customer}
        customers={customers}
        updatedBy={currentUser?.fullName || currentUser?.email || ''}
        onClose={() => setEditingProfile(false)}
        onSave={upsertCustomer}
        onShowToast={onShowToast}
      />
    )}
    </>
  );
};
