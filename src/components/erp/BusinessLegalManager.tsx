import { Modal } from '../common/Modal';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPQuote, ERPContract, QuoteLineItem, ERPLead } from '../../types/erp';
import { shouldAdvanceLeadStage } from '../../utils/pipeline';
import { auth } from '../../lib/firebase';
import { buildSalesApproval, priceSheetTotals, quotationGate, resolveSalesSettings } from '../../utils/salesProcess';
import { OrderTypeBadge } from './SalesProcessPanel';
import { QuoteIssueBar } from './QuoteIssueBar';
import { customerReleaseBlock, quoteMayPublish, sellingTotals } from '../../utils/quoteIssue';
import { useProductionCosts } from '../../hooks/useProductionCosts';
import { productionCostGate, quoteCostIssue } from '../../utils/productionCost';
import { buildApprovalRequest } from '../../utils/approvals';
import { recordEntityFor } from '../../utils/dutyRoles';
import { LegalEntityId } from '../../types/mig';
import {
  COMPANY_CONFIG,
  getCompanyProfile,
  generateAutoSignatureDataUrl,
  numberToVietnameseWords
} from '../../config/company';
import {
  printQuoteA4,
  exportQuoteToWord,
  printContractA4,
  exportContractToWord
} from '../../utils/wordExportUtils';
import { ContractAnnexModal } from './ContractAnnexModal';
import { ContractAcceptanceModal } from './ContractAcceptanceModal';
import { ContractPaymentRequestModal } from './ContractPaymentRequestModal';
import { ContractLiquidationModal } from './ContractLiquidationModal';
import {
  FileText,
  Plus,
  Printer,
  FileDown,
  Zap,
  FilePlus2,
  ClipboardCheck,
  Banknote,
  FileCheck2,
  PenTool,
  Copy,
  X,
  CheckCircle2
} from 'lucide-react';

interface BusinessLegalManagerProps {
  selectedEntity: LegalEntityId;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  initialTab?: 'contracts' | 'quotes' | 'signing_portal';
  onOpenCustomer360?: (customerId: string) => void;
}

export const BusinessLegalManager: React.FC<BusinessLegalManagerProps> = ({
  selectedEntity,
  onShowToast,
  initialTab = 'contracts',
  onOpenCustomer360
}) => {
  const {
    customers,
    leads,
    quotes,
    contracts,
    currentUser,
    upsertQuote,
    upsertLead,
    upsertContract,
    upsertApproval,
    convertQuoteToContract,
    openOnlineSigning,
    getPublicSigningUrl,
    salesSettings,
    approvals
  } = useERP();
  const productionCosts = useProductionCosts(currentUser);

  const [activeTab, setActiveTab] = useState<'contracts' | 'quotes' | 'signing_portal'>(initialTab);

  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Active Contract for the 4 Legal Modals
  const [annexContract, setAnnexContract] = useState<ERPContract | null>(null);
  const [acceptanceContract, setAcceptanceContract] = useState<ERPContract | null>(null);
  const [paymentReqContract, setPaymentReqContract] = useState<ERPContract | null>(null);
  const [liquidationContract, setLiquidationContract] = useState<ERPContract | null>(null);

  // Create Quote Modal
  const [isNewQuoteOpen, setIsNewQuoteOpen] = useState(false);
  const [qCustomerId, setQCustomerId] = useState(customers[0]?.id || '');
  const [qSubject, setQSubject] = useState(
    'Cung cấp Thiết bị Giám sát Hành trình MIG-4G-C8i & Tích hợp Nền tảng MIG Smartcar'
  );
  const [quoteLines, setQuoteLines] = useState<
    Array<{ id: string; itemCode: string; description: string; quantity: number; unitPrice: number; costUnit: number }>
  >([
    {
      id: 'ln-1',
      itemCode: '',
      description: '',
      quantity: 1,
      unitPrice: 0,
      costUnit: 0
    }
  ]);

  // Create Contract Modal
  const [isNewContractOpen, setIsNewContractOpen] = useState(false);
  const [cCode, setCCode] = useState(`09/2026/HĐKT/MIG-B2B`);
  const [cCustomerId, setCCustomerId] = useState(customers[0]?.id || '');
  const [cDesc, setCDesc] = useState(
    'Cung cấp Hệ thống Thiết bị Điện tử Chuyên dụng & Bản quyền Phần mềm Điều hành'
  );
  const [cValue, setCValue] = useState<number>(3500000000);
  const [cPaymentTerms, setCPaymentTerms] = useState(
    'Thanh toán chuyển khoản 03 đợt: Tạm ứng 30% khi ký HĐ; 50% khi bàn giao thiết bị; 20% sau khi ký Biên bản nghiệm thu tổng thể.'
  );
  const quoteDraft = useDraftAutosave('quote-create', { qCustomerId, qSubject, quoteLines });
  const contractDraft = useDraftAutosave('contract-create', { cCode, cCustomerId, cDesc, cValue, cPaymentTerms });

  const filteredContracts = contracts.filter(
    (c) => selectedEntity === 'ALL' || c.entity === selectedEntity
  );
  const filteredQuotes = quotes.filter(
    (q) => selectedEntity === 'ALL' || q.entity === selectedEntity
  );

  const totalContractValue = filteredContracts.reduce((s, c) => s + (c.value || 0), 0);
  const totalCollected = filteredContracts.reduce((s, c) => s + (c.paidAmount || 0), 0);
  const totalReceivable = Math.max(0, totalContractValue - totalCollected);

  const releaseBlocked = (quote: ERPQuote) => {
    const message = !quoteMayPublish(quote)
      ? 'Gửi báo giá cho khách trước khi in, xuất Word hoặc mở ký số.'
      : customerReleaseBlock(quote, approvals);
    if (!message) return false;
    onShowToast(message, 'error');
    return true;
  };

  const handleCopySignLink = (
    type: 'quote' | 'contract',
    docId: string,
    codeLabel: string
  ) => {
    if (type === 'quote') {
      const quote = quotes.find((item) => item.id === docId);
      if (quote && !quoteMayPublish(quote)) {
        onShowToast('Gửi báo giá cho khách trước khi sao chép link ký.', 'error');
        return;
      }
      if (quote && releaseBlocked(quote)) return;
    }
    const url = getPublicSigningUrl(type, docId);
    navigator.clipboard.writeText(url);
    onShowToast(`Đã sao chép đường link Ký số 2 bên của ${codeLabel}!`, 'info');
  };

  const handleOneTouchConvert = async (quote: ERPQuote) => {
    try {
      const { contract, alreadyExisted } = await convertQuoteToContract(quote);
      if (alreadyExisted) {
        onShowToast(
          `Báo giá ${quote.code} đã được chuyển thành Hợp đồng ${contract.code} trước đó (chống tạo trùng hợp đồng).`,
          'info'
        );
      } else {
        onShowToast(
          `Chuyển đổi 1 chạm thành công! Đã khởi tạo Hợp đồng kinh tế số ${contract.code} trên Firestore.`,
          'success'
        );
      }
      setActiveTab('contracts');
    } catch (error) {
      onShowToast(
        error instanceof Error ? error.message : 'Không chuyển được báo giá sang hợp đồng.',
        'error'
      );
    }
  };

  const advanceLeadForQuote = async (customerId: string, opportunityId?: string) => {
    const linked =
      leads.find((l) => l.id === opportunityId) ||
      leads.find(
        (l) => l.customerId === customerId && l.stage !== 'LOST' && l.stage !== 'WON' && l.stage !== 'ON_HOLD'
      );
    if (!linked || !shouldAdvanceLeadStage(linked.stage, 'QUOTING')) return linked;
    const next: ERPLead = {
      ...linked,
      stage: 'QUOTING',
      stageHistory: [
        ...(linked.stageHistory || []),
        {
          id: `stg-${Date.now()}`,
          fromStage: linked.stage,
          toStage: 'QUOTING',
          changedAt: new Date().toLocaleString('vi-VN'),
          changedBy: currentUser?.fullName || 'Kinh doanh MIG',
          durationDays: 0,
          note: 'Tự động chuyển bước khi lập báo giá'
        }
      ],
      updatedAt: new Date().toISOString()
    };
    await upsertLead(next);
    return next;
  };

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = customers.find((c) => c.id === qCustomerId) || customers[0];
    if (!cust) {
      onShowToast('Vui lòng tạo hồ sơ Khách hàng trong phân hệ CRM trước khi lập Báo giá!', 'error');
      return;
    }
    const items = quoteLines
      .filter((line) => line.itemCode.trim() || line.description.trim())
      .map((line) => {
        const quantity = Number(line.quantity) || 0;
        const unitPrice = Number(line.unitPrice) || 0;
        return {
          id: line.id,
          itemCode: line.itemCode.trim() || 'HANG-MUC',
          description: line.description.trim() || line.itemCode.trim(),
          category: 'Thiết bị phần cứng' as const,
          unit: 'Bộ',
          quantity,
          unitPrice,
          amount: quantity * unitPrice,
          warrantyMonths: 24
        };
      });
    if (items.length === 0) {
      onShowToast('Báo giá cần ít nhất một hạng mục.', 'error');
      return;
    }
    const entity = recordEntityFor(currentUser, selectedEntity);
    const linkedLead =
      leads.find((item) => item.customerId === cust.id && item.stage !== 'LOST' && item.stage !== 'WON' && item.stage !== 'ON_HOLD');
    const settings = resolveSalesSettings(salesSettings, entity);
    let productionCostVnd = 0;
    if (linkedLead) {
      const gate = quotationGate(linkedLead, settings.amountThresholdVnd);
      if (!gate.ok) {
        onShowToast(`${gate.message} (${linkedLead.code})`, 'error');
        return;
      }
      const costGate = productionCostGate(linkedLead, productionCosts);
      if (!costGate.ok) {
        onShowToast(`${costGate.message} (${linkedLead.code})`, 'error');
        return;
      }
      productionCostVnd = costGate.costVnd;
    }
    const costLines = quoteLines
      .filter((line) => line.itemCode.trim() || line.description.trim())
      .map((line) => ({
        id: line.id,
        description: line.description.trim() || line.itemCode.trim() || 'Hạng mục',
        quantity: Number(line.quantity) || 0,
        costUnit: Number(line.costUnit) || 0,
        sellUnit: Number(line.unitPrice) || 0
      }));
    const sheet = priceSheetTotals(costLines);
    const money = sellingTotals(costLines, 10);
    // Form này nhập giá vốn theo từng dòng: đã có chi phí đầu vào của Ban Công nghệ thì giá vốn của các dòng
    // được lưu (không tính dòng trống bị bỏ) phải lớn hơn 0.
    if (linkedLead && productionCostVnd > 0) {
      const costIssue = quoteCostIssue(sheet.costTotal, productionCostVnd);
      if (costIssue) {
        onShowToast(`${costIssue} (${linkedLead.code})`, 'error');
        return;
      }
    }

    const newQuote: ERPQuote = {
      id: `qt-${Date.now()}`,
      code: `BG-2026-${quotes.length + 105}/${entity}`,
      date: new Date().toLocaleDateString('vi-VN'),
      validUntil: '30/11/2026',
      customerId: cust.id,
      customerName: cust.name,
      customerTaxId: cust.taxId,
      customerAddress: cust.address,
      customerRep: cust.representative,
      customerPosition: cust.position,
      customerPhone: cust.phone,
      subject: qSubject,
      items,
      subtotal: money.subtotal,
      vatRate: 10,
      vatAmount: money.vatAmount,
      totalAmount: money.totalAmount,
      deliveryTerms: 'Giao hàng từng đợt trong vòng 30 ngày kể từ ngày Hợp đồng có hiệu lực.',
      paymentTerms:
        'Tạm ứng 30% khi ký HĐ; 50% khi bàn giao thiết bị; 20% khi nghiệm thu hoàn tất.',
      warrantyTerms: 'Bảo hành chính hãng 24 tháng theo mã Serial điện tử. SLA <= 2 giờ.',
      status: 'PENDING_APPROVAL',
      entity,
      orderType: linkedLead?.orderType,
      costLines,
      costTotal: sheet.costTotal,
      marginPercent: sheet.marginPercent,
      updatedAt: new Date().toISOString()
    };

    const linked = await advanceLeadForQuote(cust.id);
    if (linked) {
      newQuote.opportunityId = linked.id;
      newQuote.orderType = linked.orderType || newQuote.orderType;
    }
    await upsertQuote(newQuote);
    await upsertApproval(
      buildSalesApproval({
        id: `apr-quote-${newQuote.id}`,
        title: `Tờ trình giá ${newQuote.code} — ${newQuote.customerName}`,
        dept: currentUser?.departmentName || 'Phòng Kinh doanh',
        requester: currentUser?.fullName || 'Kinh doanh MIG',
        requesterUid: currentUser?.id,
        createdByUid: auth.currentUser?.uid || currentUser?.id,
        entity,
        sourceType: 'erp_quotes',
        sourceId: newQuote.id,
        moduleCode: 'KD05',
        kind: 'PRICE_SHEET',
        amountVnd: money.totalAmount,
        orderType: newQuote.orderType,
        thresholdVnd: settings.amountThresholdVnd,
        slaWorkingDays: settings.slaWorkingDays,
        priceLines: costLines,
        quoteItems: items
      })
    );
    setIsNewQuoteOpen(false);
    quoteDraft.clearSavedDraft();
    onShowToast(`Đã trình tờ trình giá ${newQuote.code} (giá vốn, biên và giá bán trên một phiếu).`, 'success');
  };

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = customers.find((c) => c.id === cCustomerId) || customers[0];
    if (!cust) {
      onShowToast('Vui lòng tạo hồ sơ Khách hàng trong phân hệ CRM trước khi lập Hợp đồng!', 'error');
      return;
    }
    const entity = recordEntityFor(currentUser, selectedEntity);

    const newContract: ERPContract = {
      id: `ct-${Date.now()}`,
      code: cCode,
      signDate: new Date().toLocaleDateString('vi-VN'),
      partnerName: cust.name,
      partnerTaxId: cust.taxId,
      partnerAddress: cust.address,
      partnerRep: cust.representative,
      partnerPosition: cust.position,
      partnerPhone: cust.phone,
      partnerBank: cust.bankAccount || 'Tài khoản Ngân hàng Bên A',
      customerId: cust.id,
      customerEmail: cust.email,
      approvalStatus: 'PENDING',
      entity,
      description: cDesc,
      value: Number(cValue) || 0,
      paidAmount: 0,
      period: `${new Date().toLocaleDateString('vi-VN')} - 31/12/2026`,
      status: 'pending',
      itemsSummary: cDesc,
      revenueRecognized: 0,
      paymentTerms: cPaymentTerms,
      deliveryLocation: cust.address,
      warrantyMonths: 24,
      items: [],
      annexes: [],
      acceptances: [],
      paymentRequests: [],
      updatedAt: new Date().toISOString()
    };

    await upsertContract(newContract);
    await upsertApproval(
      buildApprovalRequest({
        id: `apr-contract-${newContract.id}`,
        title: `Trình duyệt hợp đồng ${newContract.code} — ${newContract.partnerName}`,
        dept: currentUser?.departmentName || 'Phòng Kinh doanh',
        requester: currentUser?.fullName || 'Kinh doanh MIG',
        requesterUid: currentUser?.id,
        entity,
        sourceType: 'erp_contracts',
        sourceId: newContract.id,
        moduleCode: 'KD06'
      })
    );
    setIsNewContractOpen(false);
    contractDraft.clearSavedDraft();
    onShowToast(`Đã khởi tạo Hợp đồng kinh tế ${newContract.code} (Chờ ký số 2 bên)!`, 'success');
  };

  // Keep open modal contract synced with real-time updates
  const currentAnnexContract = annexContract
    ? contracts.find((c) => c.id === annexContract.id) || annexContract
    : null;
  const currentAcceptanceContract = acceptanceContract
    ? contracts.find((c) => c.id === acceptanceContract.id) || acceptanceContract
    : null;
  const currentPaymentReqContract = paymentReqContract
    ? contracts.find((c) => c.id === paymentReqContract.id) || paymentReqContract
    : null;
  const currentLiquidationContract = liquidationContract
    ? contracts.find((c) => c.id === liquidationContract.id) || liquidationContract
    : null;

  return (
    <div className="space-y-6">
      {/* Main Container */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
        {/* Header & Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Phân Hệ 05: Quản Trị Báo Giá, Hợp Đồng Kinh Tế & Nghiệp Vụ Pháp Lý Khép Kín
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tự động lấy thông tin pháp nhân <strong>{COMPANY_CONFIG.name}</strong> (Đại diện:{' '}
              <strong>{COMPANY_CONFIG.representativeName}</strong> - {COMPANY_CONFIG.representativeTitle}) từ{' '}
              <code>src/config/company.ts</code>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab('contracts')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'contracts'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hợp Đồng Kinh Tế ({filteredContracts.length})
              </button>
              <button
                onClick={() => setActiveTab('quotes')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'quotes'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Báo Giá Kỹ Thuật ({filteredQuotes.length})
              </button>
              <button
                onClick={() => setActiveTab('signing_portal')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  activeTab === 'signing_portal'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-red-700 hover:bg-red-50'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" /> Cổng Ký Số 2 Bên
              </button>
            </div>

            <button
              onClick={() => setIsNewQuoteOpen(true)}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> + Lập Báo Giá
            </button>
            <button
              onClick={() => setIsNewContractOpen(true)}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> + Tạo Hợp Đồng
            </button>
          </div>
        </div>

        {/* Financial Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-[11px] font-bold text-slate-500 uppercase">
              Tổng Giá Trị Hợp Đồng Đã Ký
            </span>
            <div className="text-xl font-black text-slate-900 font-mono mt-1 tabular-nums">
              {totalContractValue.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-slate-500">
              {filteredContracts.length} Hợp đồng kinh tế B2B
            </span>
          </div>
          <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
            <span className="text-[11px] font-bold text-emerald-700 uppercase">
              Tổng Số Tiền Đã Thu (Paid)
            </span>
            <div className="text-xl font-black text-emerald-700 font-mono mt-1 tabular-nums">
              {totalCollected.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-emerald-600">
              Tự động đồng bộ từ Phiếu thu Firestore
            </span>
          </div>
          <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200">
            <span className="text-[11px] font-bold text-amber-800 uppercase">
              Công Nợ Còn Phải Thu (Receivables)
            </span>
            <div className="text-xl font-black text-amber-700 font-mono mt-1 tabular-nums">
              {totalReceivable.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-amber-700 truncate block">
              {numberToVietnameseWords(totalReceivable)}
            </span>
          </div>
        </div>

        {/* TAB 1: CONTRACT MANAGER WITH ACTION ICONS & BADGES ON EACH ROW */}
        {activeTab === 'contracts' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Bấm trực tiếp vào các nút nghiệp vụ trên từng dòng Hợp đồng để mở{' '}
                <strong>Phụ lục</strong>, <strong>Nghiệm thu & Bàn giao</strong>,{' '}
                <strong>Giấy Đề nghị thanh toán</strong>, <strong>Biên bản Thanh lý</strong> hoặc{' '}
                <strong>Cổng Ký số 2 bên</strong>:
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Số Hợp Đồng</th>
                    <th className="p-3">Đối Tác / Khách Hàng (Bên A)</th>
                    <th className="p-3 text-right">Giá Trị HĐ</th>
                    <th className="p-3 text-right">Đã Thu / Còn Lại</th>
                    <th className="p-3 text-center">Hồ Sơ Pháp Lý & Nghiệp Vụ (Click Mở Modal)</th>
                    <th className="p-3 text-right">Ký Số • In • Word</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredContracts.map((ct) => {
                    const annexCount = (ct.annexes || []).length;
                    const accCount = (ct.acceptances || []).length;
                    const prCount = (ct.paymentRequests || []).length;
                    const hasLiq = !!ct.liquidation;
                    const remain = Math.max(0, ct.value - (ct.paidAmount || 0));

                    return (
                      <tr key={ct.id} className="hover:bg-slate-50/90 transition-colors">
                        <td className="p-3 align-top whitespace-nowrap">
                          <div className="font-mono font-bold text-blue-700">{ct.code}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Ký: {ct.signDate} • {ct.entity}
                          </div>
                        </td>

                        <td className="p-3 align-top max-w-xs">
                          <div className="font-bold text-slate-900">{ct.partnerName}</div>
                          <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                            {ct.description}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            ĐD: {ct.partnerRep} ({ct.partnerPosition}) • MST: {ct.partnerTaxId}
                          </div>
                        </td>

                        <td className="p-3 align-top text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {ct.value.toLocaleString('vi-VN')} đ
                        </td>

                        <td className="p-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="text-emerald-700 font-bold">
                            Thu: {(ct.paidAmount || 0).toLocaleString('vi-VN')} đ
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              remain > 0 ? 'text-red-600' : 'text-slate-400'
                            }`}
                          >
                            Nợ: {remain.toLocaleString('vi-VN')} đ
                          </div>
                        </td>

                        {/* 4 Business Legal Modal Triggers with Counter Badges */}
                        <td className="p-3 align-top">
                          <div className="flex flex-wrap items-center justify-center gap-1.5">
                            {/* 1. Phụ lục hợp đồng */}
                            <button
                              onClick={() => setAnnexContract(ct)}
                              title="Phụ lục hợp đồng (ContractAnnexModal)"
                              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <FilePlus2 className="w-3.5 h-3.5 text-blue-600" />
                              <span>Phụ lục</span>
                              <span className="ml-0.5 px-1.5 py-0.2 bg-blue-600 text-white rounded-md font-mono text-[10px] font-bold">
                                {annexCount}
                              </span>
                            </button>

                            {/* 2. Nghiệm thu & Bàn giao */}
                            <button
                              onClick={() => setAcceptanceContract(ct)}
                              title="Biên bản Nghiệm thu & Bàn giao (ContractAcceptanceModal)"
                              className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Nghiệm thu/BG</span>
                              <span className="ml-0.5 px-1.5 py-0.2 bg-emerald-600 text-white rounded-md font-mono text-[10px] font-bold">
                                {accCount}
                              </span>
                            </button>

                            {/* 3. Giấy Đề nghị thanh toán */}
                            <button
                              onClick={() => setPaymentReqContract(ct)}
                              title="Giấy Đề nghị thanh toán (ContractPaymentRequestModal)"
                              className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <Banknote className="w-3.5 h-3.5 text-amber-600" />
                              <span>Đề nghị TT</span>
                              <span className="ml-0.5 px-1.5 py-0.2 bg-amber-600 text-white rounded-md font-mono text-[10px] font-bold">
                                {prCount}
                              </span>
                            </button>

                            {/* 4. Biên bản Thanh lý hợp đồng */}
                            <button
                              onClick={() => setLiquidationContract(ct)}
                              title="Biên bản Thanh lý hợp đồng (ContractLiquidationModal)"
                              className={`px-2.5 py-1.5 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 border transition-colors whitespace-nowrap ${
                                hasLiq
                                  ? 'bg-purple-50 hover:bg-purple-100 text-purple-900 border-purple-200'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                              }`}
                            >
                              <FileCheck2 className="w-3.5 h-3.5 text-purple-600" />
                              <span>Thanh lý</span>
                              {hasLiq && (
                                <CheckCircle2 className="w-3 h-3 text-purple-600 ml-0.5" />
                              )}
                            </button>
                          </div>
                        </td>

                        {/* Online Signing, Print A4, Word Export */}
                        <td className="p-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => openOnlineSigning('contract', ct.id)}
                              title="Mở Cổng Ký số 2 Bên"
                              className="px-2.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1"
                            >
                              <PenTool className="w-3 h-3" /> Ký số
                            </button>
                            <button
                              onClick={() => handleCopySignLink('contract', ct.id, ct.code)}
                              title="Sao chép Link Ký số Hợp đồng gửi Khách hàng"
                              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => printContractA4(ct)}
                              title="In Hợp đồng chuẩn A4"
                              className="p-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => exportContractToWord(ct)}
                              title="Xuất Hợp đồng ra file Word (.doc)"
                              className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                            >
                              <FileDown className="w-3.5 h-3.5" />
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
        )}

        {/* TAB 2: QUOTES & 1-CLICK CONVERSION TO CONTRACT */}
        {activeTab === 'quotes' && (
          <div className="space-y-4">
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Số Báo Giá</th>
                    <th className="p-3">Khách Hàng & Nội Dung Báo Giá</th>
                    <th className="p-3 text-right">Tổng Tiền (Có VAT)</th>
                    <th className="p-3">Trạng Thái Ký</th>
                    <th className="p-3 text-center">Chuyển Đổi 1 Chạm Sang Hợp Đồng</th>
                    <th className="p-3 text-right">Ký Số • In A4 • Word</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredQuotes.map((qt) => (
                    <tr key={qt.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="p-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                        <div>{qt.code}</div>
                        <div className="text-[11px] text-slate-500 font-normal">
                          Ngày: {qt.date}
                        </div>
                      </td>
                      <td className="p-3 max-w-md">
                        <div className="font-bold text-slate-900">{qt.customerName}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5">{qt.subject}</div>
                        <OrderTypeBadge value={qt.orderType} />
                        <QuoteIssueBar quote={qt} onToast={onShowToast} />
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {qt.totalAmount.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="text-[11px]">
                          Bên B (MIG):{' '}
                          <strong className="text-emerald-700">
                            {qt.partyBSignature?.signed ? '✓ Đã ký & đóng dấu' : 'Chờ ký'}
                          </strong>
                        </div>
                        <div className="text-[11px]">
                          Bên A (KH):{' '}
                          <strong
                            className={
                              qt.partyASignature?.signed ? 'text-emerald-700' : 'text-amber-600'
                            }
                          >
                            {qt.partyASignature?.signed ? '✓ Đã xác nhận' : 'Chờ xác nhận'}
                          </strong>
                        </div>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {qt.status === 'CONVERTED' &&
                        contracts.some(
                          (c) => c.id === qt.convertedContractId || c.quoteId === qt.id
                        ) ? (
                          <span className="text-emerald-700 font-bold text-[11px] inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Đã lên Hợp đồng
                          </span>
                        ) : (qt.status === 'APPROVED' || qt.status === 'ACCEPTED' || qt.status === 'CONVERTED') &&
                          qt.partyASignature?.signed &&
                          qt.partyBSignature?.signed ? (
                          <button
                            onClick={() => handleOneTouchConvert(qt)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1.5 shadow-xs transition-colors"
                          >
                            <Zap className="w-3.5 h-3.5" /> Chuyển Sang Hợp Đồng (1 Chạm)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled
                            title="Chỉ chuyển khi báo giá đã duyệt và cả hai bên đã ký."
                            className="px-3 py-1.5 bg-slate-100 text-slate-400 rounded-lg font-bold text-[11px] inline-flex items-center gap-1.5 cursor-not-allowed"
                          >
                            <Zap className="w-3.5 h-3.5" /> Chờ phê duyệt báo giá
                          </button>
                        )}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => {
                              if (releaseBlocked(qt)) return;
                              openOnlineSigning('quote', qt.id);
                            }}
                            className="px-2.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1"
                          >
                            <PenTool className="w-3 h-3" /> Ký số
                          </button>
                          <button
                            onClick={() => handleCopySignLink('quote', qt.id, qt.code)}
                            title="Copy Link Ký Báo giá Online"
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (releaseBlocked(qt)) return;
                              printQuoteA4(qt);
                            }}
                            title="In Báo giá A4"
                            className="p-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (releaseBlocked(qt)) return;
                              exportQuoteToWord(qt);
                            }}
                            title="Xuất Báo giá ra Word (.doc)"
                            className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: CỔNG PHÊ DUYỆT & KÝ SỐ TRỰC TUYẾN 2 BÊN (6 LOẠI VĂN BẢN) */}
        {activeTab === 'signing_portal' && (
          <div className="space-y-4">
            <div className="p-4 bg-gradient-to-r from-red-50 via-rose-50 to-amber-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <div className="font-black text-red-900 text-sm flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-red-600" />
                  Cổng Phê Duyệt & Ký Số Trực Tuyến 2 Bên (6 Loại Văn Bản Pháp Lý)
                </div>
                <p className="text-slate-600">
                  Hỗ trợ Đại diện Bên A (Khách hàng) và Đại diện Bên B ({COMPANY_CONFIG.shortName} - {COMPANY_CONFIG.representativeName}) ký số trực tuyến, tự động đóng dấu đỏ pháp nhân SVG và đồng bộ thời gian thực lên Firestore.
                </p>
              </div>
              {filteredContracts[0] && (
                <button
                  onClick={() => openOnlineSigning('contract', filteredContracts[0].id)}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  <PenTool className="w-3.5 h-3.5" /> Mở Ngay Cổng Ký Số 2 Bên
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {/* 1. Báo giá */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-mono font-bold text-[10px]">
                      ?quoteSignId=...
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">
                      {filteredQuotes.length} văn bản
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">1. Báo Giá Kỹ Thuật & Thương Mại</h4>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Ký xác nhận báo giá trực tuyến giữa Chủ đầu tư (Bên A) và Đại diện MIG (Bên B).
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => {
                      const quote = filteredQuotes[0];
                      if (!quote || releaseBlocked(quote)) return;
                      openOnlineSigning('quote', quote.id);
                    }}
                    className="flex-1 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <PenTool className="w-3 h-3" /> Mở Ký Số Báo Giá
                  </button>
                  {filteredQuotes[0] && (
                    <button
                      onClick={() => handleCopySignLink('quote', filteredQuotes[0].id, filteredQuotes[0].code)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg font-semibold text-[11px] flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Link
                    </button>
                  )}
                </div>
              </div>

              {/* 2. Hợp đồng kinh tế */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono font-bold text-[10px]">
                      ?contractSignId=...
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">
                      {filteredContracts.length} hợp đồng
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">2. Hợp Đồng Kinh Tế B2B</h4>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Ký số 2 bên và đóng dấu đỏ pháp nhân cho Hợp đồng kinh tế chính thức.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => filteredContracts[0] && openOnlineSigning('contract', filteredContracts[0].id)}
                    className="flex-1 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <PenTool className="w-3 h-3" /> Mở Ký Số Hợp Đồng
                  </button>
                  {filteredContracts[0] && (
                    <button
                      onClick={() => handleCopySignLink('contract', filteredContracts[0].id, filteredContracts[0].code)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg font-semibold text-[11px] flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Link
                    </button>
                  )}
                </div>
              </div>

              {/* 3. Biên bản Nghiệm thu */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-bold text-[10px]">
                      ?acceptanceSignId=...
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">Nghiệm thu kỹ thuật</span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">3. Biên Bản Nghiệm Thu</h4>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Xác nhận khối lượng và chất lượng nghiệm thu từng đợt triển khai hợp đồng.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => {
                      const ct = filteredContracts[0];
                      if (ct) {
                        const subId = ct.acceptances?.[0]?.id;
                        openOnlineSigning('acceptance', ct.id, subId);
                      }
                    }}
                    className="flex-1 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <PenTool className="w-3 h-3" /> Mở Ký Nghiệm Thu
                  </button>
                </div>
              </div>

              {/* 4. Biên bản Bàn giao */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-800 font-mono font-bold text-[10px]">
                      ?handoverSignId=...
                    </span>
                    <span className="text-[11px] font-bold text-teal-700">Bàn giao thiết bị</span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">4. Biên Bản Bàn Giao</h4>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Ký biên bản bàn giao lô thiết bị phần cứng, phụ kiện và kích hoạt bảo hành.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => {
                      const ct = filteredContracts[0];
                      if (ct) {
                        const subId = ct.acceptances?.[0]?.id;
                        openOnlineSigning('handover', ct.id, subId);
                      }
                    }}
                    className="flex-1 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <PenTool className="w-3 h-3" /> Mở Ký Bàn Giao
                  </button>
                </div>
              </div>

              {/* 5. Giấy Đề nghị thanh toán */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-mono font-bold text-[10px]">
                      ?paymentRequestSignId=...
                    </span>
                    <span className="text-[11px] font-bold text-amber-700">Tự động đọc số tiền</span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">5. Giấy Đề Nghị Thanh Toán</h4>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Ký phát hành đề nghị thanh toán theo đợt kèm thông tin tài khoản thụ hưởng MIG.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => {
                      const ct = filteredContracts[0];
                      if (ct) {
                        const subId = ct.paymentRequests?.[0]?.id;
                        openOnlineSigning('paymentRequest', ct.id, subId);
                      }
                    }}
                    className="flex-1 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <PenTool className="w-3 h-3" /> Mở Ký Đề Nghị TT
                  </button>
                </div>
              </div>

              {/* 6. Biên bản Thanh lý hợp đồng */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-mono font-bold text-[10px]">
                      ?liquidationSignId=...
                    </span>
                    <span className="text-[11px] font-bold text-purple-700">Đối soát công nợ</span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">6. Biên Bản Thanh Lý Hợp Đồng</h4>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Đối soát tổng giá trị hợp đồng, đã thanh toán, còn lại và ký số thanh lý 2 bên.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => {
                      const ct = filteredContracts[0];
                      if (ct) {
                        openOnlineSigning('liquidation', ct.id);
                      }
                    }}
                    className="flex-1 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <PenTool className="w-3 h-3" /> Mở Ký Thanh Lý
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4 Contract Business Modals */}
      {currentAnnexContract && (
        <ContractAnnexModal
          isOpen={!!currentAnnexContract}
          onClose={() => setAnnexContract(null)}
          contract={currentAnnexContract}
          onSaveContract={upsertContract}
        />
      )}

      {currentAcceptanceContract && (
        <ContractAcceptanceModal
          isOpen={!!currentAcceptanceContract}
          onClose={() => setAcceptanceContract(null)}
          contract={currentAcceptanceContract}
          onSaveContract={upsertContract}
          onOpenOnlineSigning={(type, cId, sId) => {
            setAcceptanceContract(null);
            openOnlineSigning(type, cId, sId);
          }}
          getPublicSigningUrl={getPublicSigningUrl}
        />
      )}

      {currentPaymentReqContract && (
        <ContractPaymentRequestModal
          isOpen={!!currentPaymentReqContract}
          onClose={() => setPaymentReqContract(null)}
          contract={currentPaymentReqContract}
          onSaveContract={upsertContract}
          onOpenOnlineSigning={(type, cId, sId) => {
            setPaymentReqContract(null);
            openOnlineSigning(type, cId, sId);
          }}
          getPublicSigningUrl={getPublicSigningUrl}
        />
      )}

      {currentLiquidationContract && (
        <ContractLiquidationModal
          isOpen={!!currentLiquidationContract}
          onClose={() => setLiquidationContract(null)}
          contract={currentLiquidationContract}
          onSaveContract={upsertContract}
          onOpenOnlineSigning={(type, cId, sId) => {
            setLiquidationContract(null);
            openOnlineSigning(type, cId, sId);
          }}
          getPublicSigningUrl={getPublicSigningUrl}
        />
      )}

      {/* Modal: Create New Quote */}
      {isNewQuoteOpen && (
        <Modal open onClose={() => setIsNewQuoteOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-bold">Lập Báo Giá Kỹ Thuật & Thương Mại Mới</h4>
              <button onClick={() => setIsNewQuoteOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateQuote} className="p-5 space-y-3.5 text-xs overflow-y-auto">
              <DraftRestoreNotice
                visible={!!quoteDraft.savedDraft}
                onDismiss={quoteDraft.dismissDraft}
                onRestore={() => {
                  const saved = quoteDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.qCustomerId === 'string') setQCustomerId(saved.qCustomerId);
                  if (typeof saved.qSubject === 'string') setQSubject(saved.qSubject);
                  if (Array.isArray(saved.quoteLines)) setQuoteLines(saved.quoteLines as typeof quoteLines);
                  quoteDraft.dismissDraft();
                }}
              />
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Khách hàng (Bên A):</label>
                <select
                  value={qCustomerId}
                  onChange={(e) => setQCustomerId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (MST: {c.taxId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tiêu đề Báo giá:</label>
                <input
                  type="text"
                  required
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-semibold text-slate-700">Hạng mục (mã, mô tả, số lượng, giá vốn, giá bán)</label>
                  <button
                    type="button"
                    onClick={() =>
                      setQuoteLines((lines) => [
                        ...lines,
                        { id: `ln-${Date.now()}`, itemCode: '', description: '', quantity: 1, unitPrice: 0, costUnit: 0 }
                      ])
                    }
                    className="text-blue-700 font-bold"
                  >
                    + Thêm dòng
                  </button>
                </div>
                <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <span className="col-span-2">Mã</span>
                  <span className="col-span-3">Mô tả</span>
                  <span className="col-span-2">Số lượng</span>
                  <span className="col-span-2">Giá vốn</span>
                  <span className="col-span-2">Giá bán</span>
                  <span className="col-span-1 sr-only">Xóa</span>
                </div>
                {quoteLines.map((line) => (
                  <div key={line.id} className="grid grid-cols-12 gap-2">
                    <input
                      className="col-span-2 min-w-0 p-2 bg-slate-50 border border-slate-300 rounded-lg font-mono"
                      placeholder="Mã"
                      aria-label="Mã"
                      value={line.itemCode}
                      onChange={(event) =>
                        setQuoteLines((lines) =>
                          lines.map((item) => (item.id === line.id ? { ...item, itemCode: event.target.value } : item))
                        )
                      }
                    />
                    <input
                      className="col-span-3 min-w-0 p-2 bg-slate-50 border border-slate-300 rounded-lg"
                      placeholder="Mô tả"
                      aria-label="Mô tả"
                      value={line.description}
                      onChange={(event) =>
                        setQuoteLines((lines) =>
                          lines.map((item) =>
                            item.id === line.id ? { ...item, description: event.target.value } : item
                          )
                        )
                      }
                    />
                    <input
                      type="number"
                      min={1}
                      inputMode="numeric"
                      placeholder="SL"
                      aria-label="Số lượng"
                      title="Số lượng"
                      className="col-span-2 min-w-0 p-2 bg-slate-50 border border-slate-300 rounded-lg font-mono [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      value={line.quantity}
                      onChange={(event) =>
                        setQuoteLines((lines) =>
                          lines.map((item) =>
                            item.id === line.id ? { ...item, quantity: Number(event.target.value) } : item
                          )
                        )
                      }
                    />
                    <input
                      type="number"
                      placeholder="Giá vốn"
                      aria-label="Giá vốn"
                      className="col-span-2 min-w-0 p-2 bg-slate-50 border border-slate-300 rounded-lg font-mono [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      title="Giá vốn / giá mua đầu vào"
                      value={line.costUnit || 0}
                      onChange={(event) =>
                        setQuoteLines((lines) =>
                          lines.map((item) =>
                            item.id === line.id ? { ...item, costUnit: Number(event.target.value) } : item
                          )
                        )
                      }
                    />
                    <input
                      type="number"
                      placeholder="Giá bán"
                      aria-label="Giá bán"
                      className="col-span-2 min-w-0 p-2 bg-slate-50 border border-slate-300 rounded-lg font-mono [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      title="Giá bán"
                      value={line.unitPrice}
                      onChange={(event) =>
                        setQuoteLines((lines) =>
                          lines.map((item) =>
                            item.id === line.id ? { ...item, unitPrice: Number(event.target.value) } : item
                          )
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label="Xóa dòng"
                      title="Xóa dòng"
                      className="col-span-1 min-w-0 inline-flex items-center justify-center rounded-lg text-rose-600 font-semibold hover:bg-rose-50 whitespace-nowrap"
                      onClick={() =>
                        setQuoteLines((lines) => (lines.length === 1 ? lines : lines.filter((item) => item.id !== line.id)))
                      }
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>
              <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 text-blue-900">
                Tổng cộng sau thuế VAT 10%:{' '}
                <strong>
                  {Math.round(
                    quoteLines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0) *
                      1.1
                  ).toLocaleString('vi-VN')}{' '}
                  VNĐ
                </strong>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewQuoteOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold"
                >
                  Lưu & Phát Hành Báo Giá
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Modal: Create New Contract */}
      {isNewContractOpen && (
        <Modal open onClose={() => setIsNewContractOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Tạo Hợp Đồng Kinh Tế Mới</h4>
              <button onClick={() => setIsNewContractOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateContract} className="p-5 space-y-3.5 text-xs">
              <DraftRestoreNotice
                visible={!!contractDraft.savedDraft}
                onDismiss={contractDraft.dismissDraft}
                onRestore={() => {
                  const saved = contractDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.cCode === 'string') setCCode(saved.cCode);
                  if (typeof saved.cCustomerId === 'string') setCCustomerId(saved.cCustomerId);
                  if (typeof saved.cDesc === 'string') setCDesc(saved.cDesc);
                  if (typeof saved.cValue === 'number') setCValue(saved.cValue);
                  if (typeof saved.cPaymentTerms === 'string') setCPaymentTerms(saved.cPaymentTerms);
                  contractDraft.dismissDraft();
                }}
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số Hợp đồng:</label>
                  <input
                    type="text"
                    required
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Giá trị Hợp đồng (VNĐ):</label>
                  <input
                    type="number"
                    required
                    value={cValue}
                    onChange={(e) => setCValue(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Đối tác / Khách hàng (Bên A):</label>
                <select
                  value={cCustomerId}
                  onChange={(e) => setCCustomerId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (MST: {c.taxId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hạng mục Hợp đồng:</label>
                <input
                  type="text"
                  required
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Điều khoản thanh toán:</label>
                <textarea
                  rows={2}
                  value={cPaymentTerms}
                  onChange={(e) => setCPaymentTerms(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewContractOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold"
                >
                  Lưu Hợp Đồng
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};
