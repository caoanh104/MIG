import { Modal } from '../common/Modal';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPPayment, ERPExpense } from '../../types/erp';
import { LegalEntityId } from '../../types/mig';
import { FINANCIAL_DATA, LEGAL_ENTITIES } from '../../data/migData';
import { DemoDataBanner } from '../common/DemoDataBanner';
import { COMPANY_CONFIG, numberToVietnameseWords } from '../../config/company';
import { buildApprovalRequest } from '../../utils/approvals';
import { isBookedExpense, isConfirmedReceipt, isPendingAccountingReceipt } from '../../utils/financeReceipt';
import { canPrepareFinance, recordEntityFor } from '../../utils/dutyRoles';
import { canReadEmployeeHrData } from '../../utils/hrAccess';
import { LabourReviewDialog } from './labour/LabourReviewDialog';
import { viLabel } from '../../lib/viLabels';
import {
  DollarSign,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  Banknote,
  FileSpreadsheet,
  X,
  CheckCircle2
} from 'lucide-react';

interface FinanceManagerProps {
  selectedEntity: LegalEntityId;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const FinanceManager: React.FC<FinanceManagerProps> = ({
  selectedEntity,
  onShowToast
}) => {
  const { contracts, payments, expenses, addPayment, addExpense, canConfirmAccountingCash, currentUser, upsertApproval } = useERP();
  const mayPrepareFinance = canPrepareFinance(currentUser);
  const [activeTab, setActiveTab] = useState<'cashflow' | 'debts' | 'audited'>('cashflow');
  const [labourOpen, setLabourOpen] = useState(false);

  // Modals for Phiếu thu & Phiếu chi
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);

  // Receipt Form
  const [rContractId, setRContractId] = useState(contracts[0]?.id || '');
  const [rAmount, setRAmount] = useState<number>(500000000);
  const [rMethod, setRMethod] = useState<ERPPayment['method']>('Chuyển khoản Ngân hàng');
  const [rBankRef, setRBankRef] = useState(`TCB-FT${Math.floor(100000 + Math.random() * 900000)}`);
  const [rNote, setRNote] = useState('Thu tiền thanh toán theo đợt nghiệm thu hợp đồng');
  const receiptDraft = useDraftAutosave('finance-receipt', { rContractId, rAmount, rMethod, rNote });

  // Expense Form
  const [eCategory, setECategory] = useState<ERPExpense['category']>('Mua linh kiện & BOM');
  const [eRecipient, setERecipient] = useState('Nhà cung cấp Linh kiện / Đối tác gia công');
  const [eContractCode, setEContractCode] = useState('');
  const [eAmount, setEAmount] = useState<number>(250000000);
  const [eNote, setENote] = useState('Thanh toán chi phí mua vật tư phục vụ sản xuất');
  const expenseDraft = useDraftAutosave('finance-expense', { eCategory, eRecipient, eContractCode, eAmount, eNote });

  const filteredPayments = payments.filter(
    (p) => selectedEntity === 'ALL' || p.entity === selectedEntity
  );
  const filteredExpenses = expenses.filter(
    (e) => selectedEntity === 'ALL' || e.entity === selectedEntity
  );
  const filteredContracts = contracts.filter(
    (c) => selectedEntity === 'ALL' || c.entity === selectedEntity
  );

  const confirmedReceipts = filteredPayments.filter(isConfirmedReceipt);
  const pendingReceipts = filteredPayments.filter(isPendingAccountingReceipt);
  const totalReceipts = confirmedReceipts.reduce((s, p) => s + (p.amount || 0), 0);
  const pendingReceiptTotal = pendingReceipts.reduce((s, p) => s + (p.amount || 0), 0);
  const bookedExpenses = filteredExpenses.filter(isBookedExpense);
  const totalOutflows = bookedExpenses.reduce((s, e) => s + (e.amount || 0), 0);
  const netCashflow = totalReceipts - totalOutflows;
  const totalReceivable = filteredContracts.reduce(
    (s, c) => s + Math.max(0, c.value - (c.paidAmount || 0)),
    0
  );

  const handleCreateReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    const ct = contracts.find((c) => c.id === rContractId) || contracts[0];
    if (!ct) {
      onShowToast('Chưa có hợp đồng nào trên hệ thống để lập phiếu thu!', 'error');
      return;
    }
    const newPayment: ERPPayment = {
      id: `pay-${Date.now()}`,
      code: `PT-2026-${payments.length + 160}`,
      date: new Date().toLocaleDateString('vi-VN'),
      contractId: ct.id,
      contractCode: ct.code,
      partnerName: ct.partnerName,
      amount: Number(rAmount) || 0,
      method: rMethod,
      bankRef: rBankRef,
      note: rNote,
      collector: COMPANY_CONFIG.chiefAccountant,
      entity: ct.entity || 'MIG',
      updatedAt: new Date().toISOString()
    };

    setSavingReceipt(true);
    try {
      await addPayment(newPayment);
      setIsReceiptOpen(false);
      receiptDraft.clearSavedDraft();
      if (canConfirmAccountingCash) {
        onShowToast(
          `Đã lập và xác nhận Phiếu thu ${newPayment.code} (+${newPayment.amount.toLocaleString('vi-VN')} đ), tự động trừ công nợ Hợp đồng ${ct.code}!`,
          'success'
        );
      } else {
        onShowToast(
          `Đã lập Đề nghị / Phiếu thu ${newPayment.code} (+${newPayment.amount.toLocaleString('vi-VN')} đ) ở trạng thái chờ Kế toán đối soát sao kê ngân hàng!`,
          'info'
        );
      }
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không lưu được phiếu thu.', 'error');
    } finally {
      setSavingReceipt(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const entity = recordEntityFor(currentUser, selectedEntity);
    const newExpense: ERPExpense = {
      id: `exp-${Date.now()}`,
      code: `PC-2026-${expenses.length + 60}`,
      date: new Date().toLocaleDateString('vi-VN'),
      category: eCategory,
      recipient: eRecipient,
      contractCode: eContractCode || undefined,
      amount: Number(eAmount) || 0,
      method: 'Chuyển khoản Ngân hàng',
      note: eNote,
      approvedBy: '',
      status: 'PENDING',
      entity,
      updatedAt: new Date().toISOString()
    };

    setSavingExpense(true);
    try {
      await addExpense(newExpense);
      await upsertApproval(
        buildApprovalRequest({
          id: `apr-exp-${newExpense.id}`,
          title: `Trình duyệt phiếu chi ${newExpense.code} — ${newExpense.recipient}`,
          dept: currentUser?.departmentName || 'Tài chính',
          requester: currentUser?.fullName || 'Kế toán',
          requesterUid: currentUser?.id,
          entity,
          sourceType: 'erp_finance_entries',
          sourceId: newExpense.id,
          moduleCode: '15_TAI_CHINH'
        })
      );
      setIsExpenseOpen(false);
      expenseDraft.clearSavedDraft();
      onShowToast(
        `Đã lập Phiếu chi ${newExpense.code} và trình duyệt (-${newExpense.amount.toLocaleString('vi-VN')} đ).`,
        'success'
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không lưu được phiếu chi.', 'error');
    } finally {
      setSavingExpense(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Phân Hệ 15: Tài Chính Quản Trị, Phiếu Thu - Phiếu Chi & Đối Soát Công Nợ Tự Động
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Khi lập Phiếu thu (<code>erp_payments</code>), hệ thống tự động cộng dồn vào số tiền đã thu và giảm công nợ trên Hợp đồng kinh tế (<code>erp_contracts</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canReadEmployeeHrData(currentUser) && (
            <button
              type="button"
              onClick={() => setLabourOpen(true)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              Sổ lao động
            </button>
            )}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab('cashflow')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'cashflow'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Phiếu Thu & Phiếu Chi
              </button>
              <button
                onClick={() => setActiveTab('debts')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'debts'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sổ Công Nợ Hợp Đồng
              </button>
              <button
                onClick={() => setActiveTab('audited')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'audited'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                BCTC Kiểm Toán (2023-2025)
              </button>
            </div>

            <button
              disabled={!mayPrepareFinance}
              title={mayPrepareFinance ? '' : 'Chỉ nhân sự Tài chính - Kế toán được lập phiếu thu/chi'}
              onClick={() => setIsReceiptOpen(true)}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> + Lập Phiếu Thu
            </button>
            <button
              disabled={!mayPrepareFinance}
              title={mayPrepareFinance ? '' : 'Chỉ nhân sự Tài chính - Kế toán được lập phiếu thu/chi'}
              onClick={() => setIsExpenseOpen(true)}
              className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> + Lập Phiếu Chi
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
            <span className="text-[11px] font-bold text-emerald-800 uppercase flex items-center justify-between">
              Tổng Thu Thực Tế (Phiếu Thu)
              <ArrowUpRight className="w-4 h-4 text-emerald-600" />
            </span>
            <div className="text-xl font-black text-emerald-700 font-mono mt-1 tabular-nums">
              {totalReceipts.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-emerald-600">
              {confirmedReceipts.length} phiếu đã xác nhận
            </span>
            {pendingReceipts.length > 0 && (
              <div className="mt-1 text-[11px] font-semibold text-amber-700">
                Chờ kế toán: {pendingReceiptTotal.toLocaleString('vi-VN')} đ ({pendingReceipts.length} đề nghị)
              </div>
            )}
          </div>

          <div className="p-4 bg-red-50/70 rounded-xl border border-red-200">
            <span className="text-[11px] font-bold text-red-800 uppercase flex items-center justify-between">
              Tổng Chi Vận Hành (Phiếu Chi)
              <ArrowDownRight className="w-4 h-4 text-red-600" />
            </span>
            <div className="text-xl font-black text-red-600 font-mono mt-1 tabular-nums">
              {totalOutflows.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-red-600">{bookedExpenses.length} phiếu chi đã ghi nhận</span>
          </div>

          <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200">
            <span className="text-[11px] font-bold text-blue-800 uppercase">
              Thặng Dư Dòng Tiền Ròng
            </span>
            <div className="text-xl font-black text-blue-700 font-mono mt-1 tabular-nums">
              {netCashflow.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-blue-600">STK: {COMPANY_CONFIG.bankAccount}</span>
          </div>

          <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200">
            <span className="text-[11px] font-bold text-amber-800 uppercase">
              Công Nợ Phải Thu Khách Hàng
            </span>
            <div className="text-xl font-black text-amber-700 font-mono mt-1 tabular-nums">
              {totalReceivable.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-amber-700">Theo tiến độ nghiệm thu HĐ</span>
          </div>
        </div>

        {/* TAB 1: CASHFLOW (RECEIPTS & EXPENSES) */}
        {activeTab === 'cashflow' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Incoming Receipts */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase text-emerald-800 tracking-wider">
                Sổ Phiếu Thu Tiền Hợp Đồng (erp_payments)
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Số PT / Ngày</th>
                      <th className="p-2.5">Hợp Đồng & Khách Hàng</th>
                      <th className="p-2.5 text-right">Số Tiền Thu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="p-2.5 whitespace-nowrap">
                          <div className="font-mono font-bold text-emerald-700">{p.code}</div>
                          <div className="text-[10px] text-slate-500">{p.date}</div>
                        </td>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{p.partnerName}</div>
                          <div className="text-[11px] text-blue-700 font-mono">{p.contractCode}</div>
                          <div className="text-[10px] text-slate-500 line-clamp-1">{p.note}</div>
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                          +{p.amount.toLocaleString('vi-VN')} đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Outgoing Expenses */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase text-red-800 tracking-wider">
                Sổ Phiếu Chi Mua Hàng, R&D & Vận Hành (erp_expenses)
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Số PC / Ngày</th>
                      <th className="p-2.5">Đơn Vị Nhận & Hạng Mục Chi</th>
                      <th className="p-2.5 text-right">Số Tiền Chi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredExpenses.map((ex) => (
                      <tr key={ex.id} className="hover:bg-slate-50">
                        <td className="p-2.5 whitespace-nowrap">
                          <div className="font-mono font-bold text-red-600">{ex.code}</div>
                          <div className="text-[10px] text-slate-500">{ex.date}</div>
                        </td>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{ex.recipient}</div>
                          <div className="text-[11px] text-slate-600 font-semibold">{ex.category}</div>
                          <div className="text-[10px] text-slate-500 line-clamp-1">{ex.note}</div>
                          <div className="text-[10px] font-semibold text-slate-600">{viLabel(ex.status)}{ex.rejectReason ? ` — ${ex.rejectReason}` : ''}</div>
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-red-600 tabular-nums whitespace-nowrap">
                          -{ex.amount.toLocaleString('vi-VN')} đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CONTRACT DEBT LEDGER */}
        {activeTab === 'debts' && (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
                <tr>
                  <th className="p-3">Mã Hợp Đồng</th>
                  <th className="p-3">Khách Hàng / Chủ Đầu Tư</th>
                  <th className="p-3 text-right">Giá Trị Hợp Đồng</th>
                  <th className="p-3 text-right">Đã Thu</th>
                  <th className="p-3 text-right">Công Nợ Còn Lại</th>
                  <th className="p-3 text-center">Tỷ Lệ Thu Hồi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredContracts.map((c) => {
                  const paid = c.paidAmount || 0;
                  const remain = Math.max(0, c.value - paid);
                  const ratio = c.value > 0 ? Math.min(100, Math.round((paid / c.value) * 100)) : 100;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-700">{c.code}</td>
                      <td className="p-3 font-bold text-slate-900">{c.partnerName}</td>
                      <td className="p-3 text-right font-mono font-bold tabular-nums">
                        {c.value.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        {paid.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-red-600 tabular-nums">
                        {remain.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="p-3 text-center font-mono font-bold">
                        <span className={ratio === 100 ? 'text-emerald-700' : 'text-blue-700'}>
                          {ratio}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: AUDITED FINANCIAL STATEMENTS 2023-2025 */}
        {activeTab === 'audited' && (
          <div className="space-y-5">
            <DemoDataBanner />
            {(['MIG', 'MVN', 'MSG'] as const).map((entityKey) => {
              const data = FINANCIAL_DATA[entityKey];
              const entityObj = LEGAL_ENTITIES.find((e) => e.id === entityKey);
              return (
                <div key={entityKey} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase text-slate-700 tracking-wider">
                      {entityObj?.name} ({entityKey})
                    </h4>
                    <span className="text-[11px] text-slate-500">Đơn vị tính: VNĐ</span>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                        <tr>
                          <th className="p-2.5">Năm</th>
                          <th className="p-2.5 text-right">Doanh Thu Thuần</th>
                          <th className="p-2.5 text-right">Lợi Nhuận Gộp</th>
                          <th className="p-2.5 text-right">Lợi Nhuận Sau Thuế</th>
                          <th className="p-2.5 text-right">Tỷ Suất ROS</th>
                          <th className="p-2.5 text-right">Tổng Tài Sản</th>
                          <th className="p-2.5 text-right">Vốn Chủ Sở Hữu</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {data.map((row) => (
                          <tr key={row.year} className="hover:bg-slate-50">
                            <td className="p-2.5 font-bold text-slate-900">{row.year}</td>
                            <td className="p-2.5 text-right font-bold text-blue-700">
                              {row.revenue.toLocaleString('vi-VN')}
                            </td>
                            <td className="p-2.5 text-right">
                              {row.grossProfit.toLocaleString('vi-VN')}
                            </td>
                            <td
                              className={`p-2.5 text-right font-bold ${
                                row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {row.netProfit.toLocaleString('vi-VN')}
                            </td>
                            <td
                              className={`p-2.5 text-right ${
                                row.ros >= 0 ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {row.ros}%
                            </td>
                            <td className="p-2.5 text-right text-slate-600">
                              {row.totalAssets.toLocaleString('vi-VN')}
                            </td>
                            <td className="p-2.5 text-right text-slate-600">
                              {row.equity.toLocaleString('vi-VN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Create Receipt (Phiếu thu) */}
      {isReceiptOpen && (
        <Modal open onClose={() => setIsReceiptOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Lập Phiếu Thu Hợp Đồng (Tự động trừ công nợ)</h4>
              <button onClick={() => setIsReceiptOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateReceipt} className="p-5 space-y-3.5 text-xs">
              <DraftRestoreNotice
                visible={!!receiptDraft.savedDraft}
                onDismiss={receiptDraft.dismissDraft}
                onRestore={() => {
                  const saved = receiptDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.rContractId === 'string') setRContractId(saved.rContractId);
                  if (typeof saved.rAmount === 'number') setRAmount(saved.rAmount);
                  if (saved.rMethod === 'Chuyển khoản Ngân hàng' || saved.rMethod === 'Tiền mặt' || saved.rMethod === 'Bù trừ công nợ') setRMethod(saved.rMethod);
                  if (typeof saved.rNote === 'string') setRNote(saved.rNote);
                  receiptDraft.dismissDraft();
                }}
              />
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Chọn Hợp đồng thu tiền:
                </label>
                <select
                  value={rContractId}
                  onChange={(e) => setRContractId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  {contracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.partnerName} (Còn nợ:{' '}
                      {Math.max(0, c.value - (c.paidAmount || 0)).toLocaleString('vi-VN')} đ)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số tiền thu (VNĐ):</label>
                  <input
                    type="number"
                    required
                    value={rAmount}
                    onChange={(e) => setRAmount(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-emerald-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hình thức thu:</label>
                  <select
                    value={rMethod}
                    onChange={(e) => setRMethod(e.target.value as ERPPayment['method'])}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="Chuyển khoản Ngân hàng">Chuyển khoản Ngân hàng</option>
                    <option value="Tiền mặt">Tiền mặt</option>
                    <option value="Bù trừ công nợ">Bù trừ công nợ</option>
                  </select>
                </div>
              </div>
              <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-900">
                Bằng chữ: <em>{numberToVietnameseWords(rAmount)}</em>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nội dung phiếu thu:</label>
                <input
                  type="text"
                  required
                  value={rNote}
                  onChange={(e) => setRNote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsReceiptOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingReceipt}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg font-bold"
                >
                  {savingReceipt ? 'Đang lưu...' : 'Lưu Phiếu Thu & Cập Nhật HĐ'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Modal: Create Expense (Phiếu chi) */}
      {isExpenseOpen && (
        <Modal open onClose={() => setIsExpenseOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Lập Phiếu Chi Ngân Sách (erp_expenses)</h4>
              <button onClick={() => setIsExpenseOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateExpense} className="p-5 space-y-3.5 text-xs">
              <DraftRestoreNotice
                visible={!!expenseDraft.savedDraft}
                onDismiss={expenseDraft.dismissDraft}
                onRestore={() => {
                  const saved = expenseDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.eRecipient === 'string') setERecipient(saved.eRecipient);
                  if (typeof saved.eContractCode === 'string') setEContractCode(saved.eContractCode);
                  if (typeof saved.eAmount === 'number') setEAmount(saved.eAmount);
                  if (typeof saved.eNote === 'string') setENote(saved.eNote);
                  expenseDraft.dismissDraft();
                }}
              />
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hợp đồng / dự án ghi nhận chi phí:</label>
                <select
                  value={eContractCode}
                  onChange={(e) => setEContractCode(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  <option value="">Không gắn hợp đồng</option>
                  {contracts.map((contract) => (
                    <option key={contract.id} value={contract.code}>
                      {contract.code} — {contract.partnerName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Khoản mục chi:</label>
                <select
                  value={eCategory}
                  onChange={(e) => setECategory(e.target.value as ERPExpense['category'])}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  <option value="Mua linh kiện & BOM">Mua linh kiện & BOM</option>
                  <option value="Chi phí R&D / Khuôn mẫu">Chi phí R&D / Khuôn mẫu</option>
                  <option value="Gia công ngoài (Sunhouse/Hòa An)">Gia công ngoài (Sunhouse/Hòa An)</option>
                  <option value="Lương & Phúc lợi">Lương & Phúc lợi</option>
                  <option value="Vận hành & Triển khai">Vận hành & Triển khai</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Đơn vị / Người nhận:</label>
                  <input
                    type="text"
                    required
                    value={eRecipient}
                    onChange={(e) => setERecipient(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số tiền chi (VNĐ):</label>
                  <input
                    type="number"
                    required
                    value={eAmount}
                    onChange={(e) => setEAmount(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-red-600"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Diễn giải chi tiết:</label>
                <input
                  type="text"
                  required
                  value={eNote}
                  onChange={(e) => setENote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsExpenseOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white rounded-lg font-bold"
                >
                  {savingExpense ? 'Đang lưu...' : 'Lưu Phiếu Chi'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
      <LabourReviewDialog open={labourOpen} onClose={() => setLabourOpen(false)} />
    </div>
  );
};
