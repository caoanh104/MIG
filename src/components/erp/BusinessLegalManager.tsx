import { copyContractLink, copyQuoteLink } from '../../lib/signingSnapshotApi';
import { Modal } from '../common/Modal';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPQuote, ERPContract, QuoteLineItem, ERPLead } from '../../types/erp';
import { defaultContractPeriod, vietnamDate, vietnamYear } from '../../utils/vietnamYear';
import { withLeadStage } from '../../utils/leadStageChange';
import { approvedCredits } from '../../utils/afterSale';
import { saveErrorText } from '../../utils/saveErrorText';
import { agingReport, isReceivableContract, vietnamTodayIso } from '../../utils/receivables';
import { shouldAdvanceLeadStage } from '../../utils/pipeline';
import { auth } from '../../lib/firebase';
import { buildSalesApproval, priceSheetTotals, resolveSalesSettings } from '../../utils/salesProcess';
import { gateApprovalFromRead, readFeasibilityApproval } from '../../utils/feasibilityTicket';
import { feasibilityIdForQuote, quoteCandidateLeads, quoteOpportunityGate } from '../../utils/quoteOpportunity';
import { FEASIBILITY_LABELS } from '../../utils/salesProcess';
import { OrderTypeBadge } from './SalesProcessPanel';
import { QuoteIssueBar } from './QuoteIssueBar';
import { customerReleaseBlock, quoteMayPublish, sellingTotals } from '../../utils/quoteIssue';
import { useProductionCosts } from '../../hooks/useProductionCosts';
import { productionCostGate, quoteCostIssue } from '../../utils/productionCost';
import { defaultQuoteType, QUOTE_TYPE_LABELS, QUOTE_TYPES, quoteTypeLabel, type QuoteType } from '../../utils/quoteType';
import { buildApprovalRequest } from '../../utils/approvals';
import { recordEntityFor } from '../../utils/dutyRoles';
import { contractCodeForEntity, suggestedContractCode } from '../../utils/contractNumber';
import { nextSeriesCode } from '../../utils/seriesCode';
import {
  CONTRACT_SIGNED_LOCK_NOTE,
  DUPLICATE_CONTRACT_CODE_MESSAGE,
  applyContractForm,
  contractCodeTaken,
  contractEditLocked,
  contractSignDateValue,
  isContractSignDate
} from '../../utils/contractEdit';
import { CONTRACT_REAPPROVAL_DONE, CONTRACT_REAPPROVAL_NOTE, needsReapproval } from '../../utils/contractApprovalLock';
import { LegalEntityId } from '../../types/mig';
import {
  getCompanyProfile,
  numberToVietnameseWords
} from '../../config/company';
import { representativeLabel } from '../../utils/companyRepresentative';
import {
  printQuoteA4,
  exportQuoteToWord,
  printContractA4,
  exportContractToWord
} from '../../utils/wordExportUtils';
import { contractPaperSaveError } from '../../utils/installmentWrite';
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

const NEW_CONTRACT_DESC =
  'Cung cấp Hệ thống Thiết bị Điện tử Chuyên dụng & Bản quyền Phần mềm Điều hành';
const NEW_CONTRACT_VALUE = 3500000000;
const NEW_CONTRACT_PAYMENT_TERMS =
  'Thanh toán chuyển khoản 03 đợt: Tạm ứng 30% khi ký HĐ; 50% khi bàn giao thiết bị; 20% sau khi ký Biên bản nghiệm thu tổng thể.';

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
    canCreateEdit,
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
  // Lưu đồ bước III: báo giá tay cũng phải gắn cơ hội đã được duyệt nhận làm đơn.
  const [qLeadId, setQLeadId] = useState('');
  const [qSubject, setQSubject] = useState(
    'Cung cấp Thiết bị Giám sát Hành trình MIG-4G-C8i & Tích hợp Nền tảng MIG Smartcar'
  );
  const [qQuoteType, setQQuoteType] = useState<QuoteType>('KY_THUAT');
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
  const [editingContractId, setEditingContractId] = useState<string | null>(null);
  const [cCode, setCCode] = useState(() => suggestedContractCode(recordEntityFor(currentUser, selectedEntity)));
  // null = chưa ai sửa: luôn là hôm nay, kể cả khi màn hình mở qua đêm.
  const [cSignDateTyped, setCSignDate] = useState<string | null>(null);
  const cSignDate = cSignDateTyped ?? vietnamDate();
  const [cCustomerId, setCCustomerId] = useState(customers[0]?.id || '');
  const [cDesc, setCDesc] = useState(NEW_CONTRACT_DESC);
  const [cValue, setCValue] = useState<number>(NEW_CONTRACT_VALUE);
  const [cPaymentTerms, setCPaymentTerms] = useState(NEW_CONTRACT_PAYMENT_TERMS);
  const quoteDraft = useDraftAutosave('quote-create', { qCustomerId, qSubject, qQuoteType, quoteLines });
  const contractDraft = useDraftAutosave(
    'contract-create',
    { cCode, cSignDate, cCustomerId, cDesc, cValue, cPaymentTerms },
    isNewContractOpen && !editingContractId
  );

  const filteredContracts = contracts.filter(
    (c) => selectedEntity === 'ALL' || c.entity === selectedEntity
  );
  const filteredQuotes = quotes.filter(
    (q) => selectedEntity === 'ALL' || q.entity === selectedEntity
  );

  // Chỉ hợp đồng đã ký mới là "đã ký" và mới có công nợ; cùng cách tính với báo cáo công nợ (src/utils/receivables.ts).
  const signedContracts = filteredContracts.filter(isReceivableContract);
  const totalContractValue = signedContracts.reduce((s, c) => s + (c.value || 0), 0);
  const totalCollected = filteredContracts.reduce((s, c) => s + (c.paidAmount || 0), 0);
  const totalReceivable = agingReport({
    asOf: vietnamTodayIso(),
    contracts: filteredContracts,
    credits: approvedCredits(approvals as unknown as Array<Record<string, unknown>>)
  }).totals.outstanding;

  const releaseBlocked = (quote: ERPQuote) => {
    const message = !quoteMayPublish(quote)
      ? 'Gửi báo giá cho khách trước khi in, xuất Word hoặc mở ký số.'
      : customerReleaseBlock(quote, approvals);
    if (!message) return false;
    onShowToast(message, 'error');
    return true;
  };

  const handleCopySignLink = async (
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
    const contract = type === 'contract' ? contracts.find((item) => item.id === docId) : undefined;
    if (contract) {
      if (!(await copyContractLink(contract, url))) return;
    } else if (type === 'quote') {
      if (!(await copyQuoteLink(docId, url))) return;
    } else navigator.clipboard.writeText(url);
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
          `Chuyển đổi 1 chạm thành công! Đã khởi tạo Hợp đồng kinh tế số ${contract.code}.`,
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
    const next: ERPLead = withLeadStage(linked, 'QUOTING', currentUser?.fullName || 'Kinh doanh MIG', 'Tự động chuyển bước khi lập báo giá');
    await upsertLead(next);
    return next;
  };

  /** Một lần lưu tại một thời điểm: bấm nhanh hai lần từng sinh hai báo giá, hai hợp đồng cùng số. Lỗi lưu phải báo. */
  const savingFormRef = React.useRef(false);
  const [savingForm, setSavingForm] = useState(false);
  const submitOnce = async (e: React.FormEvent, work: () => Promise<void>) => {
    e.preventDefault();
    if (savingFormRef.current) return;
    savingFormRef.current = true;
    setSavingForm(true);
    try {
      await work();
    } catch (error) {
      onShowToast(saveErrorText(error, 'Chưa lưu được. Kiểm tra mạng rồi thử lại.'), 'error');
    } finally {
      savingFormRef.current = false;
      setSavingForm(false);
    }
  };

  const createQuote = async () => {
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
    const candidates = quoteCandidateLeads(leads, cust.id);
    const linkedLead = candidates.find((item) => item.id === qLeadId) || candidates[0];
    const settings = resolveSalesSettings(salesSettings, entity);
    let productionCostVnd = 0;
    {
      const listed = linkedLead ? approvals.find((item) => item.id === feasibilityIdForQuote(linkedLead)) : undefined;
      const gateApproval = linkedLead
        ? listed ?? gateApprovalFromRead(await readFeasibilityApproval(feasibilityIdForQuote(linkedLead)))
        : null;
      const gate = quoteOpportunityGate(linkedLead, gateApproval);
      if (!gate.ok || !linkedLead) {
        onShowToast(gate.ok ? 'Chọn cơ hội cho báo giá.' : gate.message, 'error');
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
      code: nextSeriesCode(quotes.map((item) => item.code), `BG-${vietnamYear()}-`, { suffix: `/${entity}`, floor: 101 }),
      date: vietnamDate(),
      validUntil: vietnamDate(30),
      customerId: cust.id,
      customerName: cust.name,
      customerTaxId: cust.taxId,
      customerAddress: cust.address,
      customerRep: cust.representative,
      customerPosition: cust.position,
      customerPhone: cust.phone,
      subject: qSubject,
      quoteType: qQuoteType,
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
      opportunityId: linkedLead.id,
      orderType: linkedLead.orderType,
      costLines,
      costTotal: sheet.costTotal,
      marginPercent: sheet.marginPercent,
      updatedAt: new Date().toISOString()
    };

    await upsertQuote(newQuote);
    setIsNewQuoteOpen(false);
    quoteDraft.clearSavedDraft();
    // Báo giá đã lưu: bước sau lỗi thì báo cách làm tiếp, không để người dùng lập báo giá thứ hai.
    try {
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
    } catch {
      onShowToast(
        `Báo giá ${newQuote.code} đã lưu nhưng chưa trình được tờ trình giá. Mở báo giá này, bấm "Sửa giá bán" rồi "Lưu giá và trình lại"; không lập báo giá mới.`,
        'error'
      );
      return;
    }
    await advanceLeadForQuote(cust.id, linkedLead.id);
    onShowToast(`Đã trình tờ trình giá ${newQuote.code} (giá vốn, biên và giá bán trên một phiếu).`, 'success');
  };

  const resetContractForm = () => {
    setEditingContractId(null);
    setCCode(suggestedContractCode(recordEntityFor(currentUser, selectedEntity)));
    setCSignDate(null);
    setCCustomerId(customers[0]?.id || '');
    setCDesc(NEW_CONTRACT_DESC);
    setCValue(NEW_CONTRACT_VALUE);
    setCPaymentTerms(NEW_CONTRACT_PAYMENT_TERMS);
  };

  const closeContractForm = () => {
    setIsNewContractOpen(false);
    if (editingContractId) resetContractForm();
  };

  const openCreateContract = () => {
    if (editingContractId) resetContractForm();
    else setCCode((code) => contractCodeForEntity(code, recordEntityFor(currentUser, selectedEntity)));
    setIsNewContractOpen(true);
  };

  const openEditContract = (ct: ERPContract) => {
    if (!canCreateEdit || contractEditLocked(ct)) return;
    setEditingContractId(ct.id);
    setCCode(ct.code);
    setCSignDate(ct.signDate || vietnamDate());
    setCCustomerId(ct.customerId || customers.find((c) => c.name === ct.partnerName)?.id || '');
    setCDesc(ct.description || '');
    setCValue(ct.value || 0);
    setCPaymentTerms(ct.paymentTerms || '');
    setIsNewContractOpen(true);
  };

  const createContract = async () => {
    if (!canCreateEdit) {
      onShowToast('Bạn không có quyền tạo hoặc sửa hợp đồng kinh tế!', 'error');
      return;
    }
    const signDate = contractSignDateValue(cSignDate);
    const editing = editingContractId
      ? contracts.find((c) => c.id === editingContractId) || null
      : null;
    if (editingContractId && !editing) {
      onShowToast('Không tìm thấy hợp đồng để cập nhật.', 'error');
      return;
    }
    if (editing && contractEditLocked(editing)) {
      onShowToast(CONTRACT_SIGNED_LOCK_NOTE, 'error');
      return;
    }
    if (!isContractSignDate(signDate)) {
      onShowToast('Ngày ký không hợp lệ. Vui lòng nhập theo dạng d/m/yyyy.', 'error');
      return;
    }
    const code = cCode.trim();
    if (contractCodeTaken(contracts, code, editing?.id)) {
      onShowToast(DUPLICATE_CONTRACT_CODE_MESSAGE, 'error');
      return;
    }

    const cust = customers.find((c) => c.id === cCustomerId);
    if (!cust && !editing) {
      onShowToast('Vui lòng tạo hồ sơ Khách hàng trong phân hệ CRM trước khi lập Hợp đồng!', 'error');
      return;
    }
    const customer = cust
      ? {
          id: cust.id,
          name: cust.name,
          taxId: cust.taxId,
          address: cust.address,
          representative: cust.representative,
          position: cust.position,
          phone: cust.phone,
          email: cust.email,
          bankAccount: cust.bankAccount
        }
      : {
          id: editing?.customerId || '',
          name: editing?.partnerName || '',
          taxId: editing?.partnerTaxId || '',
          address: editing?.partnerAddress || '',
          representative: editing?.partnerRep || '',
          position: editing?.partnerPosition || '',
          phone: editing?.partnerPhone || '',
          email: editing?.customerEmail,
          bankAccount: editing?.partnerBank
        };

    if (editing) {
      const next = applyContractForm(editing, {
        code: cCode,
        signDate,
        description: cDesc,
        value: Number(cValue) || 0,
        paymentTerms: cPaymentTerms,
        customer
      });
      // Đã duyệt mà sửa nội dung thì upsertContract chuyển về chờ duyệt (src/utils/contractApprovalLock.ts).
      const reapproval = needsReapproval(editing as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
      try {
        await upsertContract(next);
      } catch (error) {
        onShowToast(error instanceof Error && error.message && !error.message.startsWith('{') ? error.message : 'Không lưu được. Kiểm tra quyền của tài khoản.', 'error');
        return;
      }
      closeContractForm();
      onShowToast(
        `Đã cập nhật Hợp đồng kinh tế ${code || editing.code}.${reapproval ? ` ${CONTRACT_REAPPROVAL_DONE}` : ''}`,
        reapproval ? 'info' : 'success'
      );
      return;
    }

    const entity = recordEntityFor(currentUser, selectedEntity);
    const newContract: ERPContract = {
      id: `ct-${Date.now()}`,
      code,
      signDate,
      partnerName: customer.name,
      partnerTaxId: customer.taxId,
      partnerAddress: customer.address,
      partnerRep: customer.representative,
      partnerPosition: customer.position,
      partnerPhone: customer.phone,
      partnerBank: customer.bankAccount || 'Tài khoản Ngân hàng Bên A',
      customerId: customer.id,
      customerEmail: customer.email,
      approvalStatus: 'PENDING',
      entity,
      description: cDesc,
      value: Number(cValue) || 0,
      paidAmount: 0,
      period: defaultContractPeriod(signDate),
      status: 'pending',
      itemsSummary: cDesc,
      revenueRecognized: 0,
      paymentTerms: cPaymentTerms,
      deliveryLocation: customer.address,
      warrantyMonths: 24,
      items: [],
      annexes: [],
      acceptances: [],
      paymentRequests: [],
      updatedAt: new Date().toISOString()
    };

    await upsertContract(newContract);
    setIsNewContractOpen(false);
    setCSignDate(null);
    contractDraft.clearSavedDraft();
    try {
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
    } catch {
      onShowToast(
        `Hợp đồng ${newContract.code} đã lưu nhưng chưa trình được Ban TGĐ. Trình lại ở mục "Duyệt hợp đồng, đặt cọc, PO" của hợp đồng này; không lập hợp đồng mới.`,
        'error'
      );
      return;
    }
    onShowToast(`Đã khởi tạo Hợp đồng kinh tế ${newContract.code} (Chờ ký số 2 bên)!`, 'success');
  };

  const editingContract = editingContractId
    ? contracts.find((c) => c.id === editingContractId) || null
    : null;
  const editingLocked = Boolean(editingContract && contractEditLocked(editingContract));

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

  // Nghiệm thu, phụ lục, thanh lý: lưu không được thì phải báo, cửa sổ giữ nguyên nội dung đã nhập.
  const saveContractPaper = async (contract: ERPContract) => {
    try {
      await upsertContract(contract);
    } catch (error) {
      onShowToast(contractPaperSaveError(error), 'error');
      throw error;
    }
  };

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
              Tự động lấy thông tin pháp nhân <strong>{getCompanyProfile(selectedEntity).name}</strong> (Đại diện:{' '}
              <strong>{representativeLabel(getCompanyProfile(selectedEntity))}</strong>). Giấy tờ in theo pháp nhân của
              từng hợp đồng, báo giá
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl">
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
                Báo giá ({filteredQuotes.length})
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
              onClick={() => {
                const first = quoteCandidateLeads(leads, qCustomerId || customers[0]?.id || '')[0];
                setQQuoteType(defaultQuoteType(first?.orderType));
                setIsNewQuoteOpen(true);
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> + Lập Báo Giá
            </button>
            {canCreateEdit && (
              <button
                onClick={openCreateContract}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> + Tạo Hợp Đồng
              </button>
            )}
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
              {signedContracts.length} hợp đồng đã ký, {filteredContracts.length - signedContracts.length} chưa ký hoặc bị trả lại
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
              Tự động cập nhật từ phiếu thu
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
                Bấm trực tiếp vào các nút nghiệp vụ trên từng dòng Hợp đồng để{' '}
                <strong>Sửa</strong>, mở <strong>Phụ lục</strong>, <strong>Nghiệm thu & Bàn giao</strong>,{' '}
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
                    const signedLock = contractEditLocked(ct);

                    return (
                      <tr key={ct.id} className="hover:bg-slate-50/90 transition-colors">
                        <td className="p-3 align-top">
                          <div className="font-mono font-bold text-blue-700 whitespace-nowrap">{ct.code}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                            Ký: {ct.signDate} • {ct.entity}
                          </div>
                          {signedLock && (
                            <p className="text-[10px] font-semibold text-amber-800 mt-1 max-w-[16rem]">
                              {CONTRACT_SIGNED_LOCK_NOTE}
                            </p>
                          )}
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
                            {!signedLock && canCreateEdit && (
                              <button
                                type="button"
                                onClick={() => openEditContract(ct)}
                                title="Sửa hợp đồng trước khi ký số"
                                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[11px]"
                              >
                                Sửa
                              </button>
                            )}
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
                        <div className="text-[11px] font-semibold text-indigo-800 mt-0.5">{quoteTypeLabel(qt.quoteType)}</div>
                        <OrderTypeBadge value={qt.orderType} />
                        <QuoteIssueBar quote={qt} onToast={onShowToast} />
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {qt.totalAmount.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="text-[11px]">
                          Bên B ({qt.entity || 'MIG'}):{' '}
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
                            <Zap className="w-3.5 h-3.5" />{' '}
                            {qt.status === 'APPROVED' || qt.status === 'SENT' || qt.status === 'ACCEPTED'
                              ? !qt.partyBSignature?.signed
                                ? 'Chờ MIG ký (Bên B)'
                                : !qt.partyASignature?.signed
                                  ? 'Chờ khách ký (Bên A)'
                                  : 'Chờ khách chấp thuận'
                              : 'Chờ phê duyệt báo giá'}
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
                  Hỗ trợ Đại diện Bên A (Khách hàng) và Đại diện Bên B (pháp nhân ký hợp đồng) ký số trực tuyến, tự động đóng dấu đỏ pháp nhân và cập nhật ngay cho các bên.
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
                      Ký qua liên kết
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">
                      {filteredQuotes.length} văn bản
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">1. Báo giá gửi khách</h4>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Ký xác nhận báo giá trực tuyến giữa Chủ đầu tư (Bên A) và đại diện pháp nhân chào giá (Bên B).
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
                      Ký qua liên kết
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
                      Ký qua liên kết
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
                      Ký qua liên kết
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
                      Ký qua liên kết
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
                      Ký qua liên kết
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
          onSaveContract={saveContractPaper}
        />
      )}

      {currentAcceptanceContract && (
        <ContractAcceptanceModal
          isOpen={!!currentAcceptanceContract}
          onClose={() => setAcceptanceContract(null)}
          contract={currentAcceptanceContract}
          onSaveContract={saveContractPaper}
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
          onSaveContract={saveContractPaper}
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
              <h4 className="text-sm font-bold">Lập Báo Giá Mới</h4>
              <button onClick={() => setIsNewQuoteOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitOnce(e, createQuote)} className="p-5 space-y-3.5 text-xs overflow-y-auto">
              <DraftRestoreNotice
                visible={!!quoteDraft.savedDraft}
                onDismiss={quoteDraft.dismissDraft}
                onRestore={() => {
                  const saved = quoteDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.qCustomerId === 'string') setQCustomerId(saved.qCustomerId);
                  if (typeof saved.qSubject === 'string') setQSubject(saved.qSubject);
                  if (saved.qQuoteType === 'KY_THUAT' || saved.qQuoteType === 'GIA_CONG' || saved.qQuoteType === 'FTK') {
                    setQQuoteType(saved.qQuoteType);
                  }
                  if (Array.isArray(saved.quoteLines)) setQuoteLines(saved.quoteLines as typeof quoteLines);
                  quoteDraft.dismissDraft();
                }}
              />
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Khách hàng (Bên A):</label>
                <select
                  value={qCustomerId}
                  onChange={(e) => {
                    setQCustomerId(e.target.value);
                    setQLeadId('');
                    // Đổi khách thì cơ hội đổi theo: gợi ý lại loại báo giá, không giữ loại của khách trước.
                    setQQuoteType(defaultQuoteType(quoteCandidateLeads(leads, e.target.value)[0]?.orderType));
                  }}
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
                <label className="block font-semibold text-slate-700 mb-1">Cơ hội bán hàng (đã duyệt nhận làm đơn):</label>
                {(() => {
                  const candidates = quoteCandidateLeads(leads, qCustomerId || customers[0]?.id || '');
                  if (candidates.length === 0) {
                    return (
                      <p className="rounded-lg bg-amber-50 p-2 text-amber-900">
                        Khách này chưa có cơ hội đang mở. Tạo cơ hội ở CRM, lập hồ sơ dự án và trình duyệt nhận làm đơn trước khi báo giá.
                      </p>
                    );
                  }
                  return (
                    <select
                      value={candidates.some((item) => item.id === qLeadId) ? qLeadId : candidates[0].id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setQLeadId(nextId);
                        const nextLead = candidates.find((item) => item.id === nextId);
                        setQQuoteType(defaultQuoteType(nextLead?.orderType));
                      }}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                    >
                      {candidates.map((lead) => (
                        <option key={lead.id} value={lead.id}>
                          {lead.code} — {lead.title} ({FEASIBILITY_LABELS[lead.feasibilityStatus || 'NONE'] || FEASIBILITY_LABELS.NONE})
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Loại báo giá:</label>
                <select
                  value={qQuoteType}
                  onChange={(e) => setQQuoteType(e.target.value as QuoteType)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                >
                  {QUOTE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {QUOTE_TYPE_LABELS[type]}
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
                  disabled={savingForm}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold disabled:opacity-60"
                >
                  {savingForm ? 'Đang lưu...' : 'Lưu và trình duyệt giá'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Modal: Create New Contract */}
      {isNewContractOpen && (
        <Modal open onClose={closeContractForm} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">
                {editingContractId ? 'Sửa Hợp Đồng Kinh Tế' : 'Tạo Hợp Đồng Kinh Tế Mới'}
              </h4>
              <button type="button" onClick={closeContractForm} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void submitOnce(e, createContract)} className="p-5 space-y-3.5 text-xs">
              {!editingContractId && (
              <DraftRestoreNotice
                visible={!!contractDraft.savedDraft}
                onDismiss={contractDraft.dismissDraft}
                onRestore={() => {
                  const saved = contractDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.cCode === 'string') setCCode(contractCodeForEntity(saved.cCode, recordEntityFor(currentUser, selectedEntity)));
                  if (typeof saved.cSignDate === 'string') setCSignDate(saved.cSignDate);
                  if (typeof saved.cCustomerId === 'string') setCCustomerId(saved.cCustomerId);
                  if (typeof saved.cDesc === 'string') setCDesc(saved.cDesc);
                  if (typeof saved.cValue === 'number') setCValue(saved.cValue);
                  if (typeof saved.cPaymentTerms === 'string') setCPaymentTerms(saved.cPaymentTerms);
                  contractDraft.dismissDraft();
                }}
              />
              )}
              {editingLocked && (
                <p className="text-[11px] font-semibold text-amber-800">{CONTRACT_SIGNED_LOCK_NOTE}</p>
              )}
              {!editingLocked && editingContract?.approvalStatus === 'APPROVED' && (
                <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                  {CONTRACT_REAPPROVAL_NOTE}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số Hợp đồng:</label>
                  <input
                    type="text"
                    required
                    disabled={editingLocked}
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold disabled:text-slate-400"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Giá trị Hợp đồng (VNĐ):</label>
                  <input
                    type="number"
                    required
                    disabled={editingLocked}
                    value={cValue}
                    onChange={(e) => setCValue(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold disabled:text-slate-400"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ngày ký hợp đồng:</label>
                <input
                  type="text"
                  required
                  disabled={editingLocked}
                  value={cSignDate}
                  onChange={(e) => setCSignDate(e.target.value)}
                  placeholder="d/m/yyyy"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Đối tác / Khách hàng (Bên A):</label>
                <select
                  value={cCustomerId}
                  disabled={editingLocked}
                  onChange={(e) => setCCustomerId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold disabled:text-slate-400"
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
                  disabled={editingLocked}
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Điều khoản thanh toán:</label>
                <textarea
                  rows={2}
                  disabled={editingLocked}
                  value={cPaymentTerms}
                  onChange={(e) => setCPaymentTerms(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg disabled:text-slate-400"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeContractForm}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={editingLocked || savingForm}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold disabled:bg-slate-300 disabled:text-slate-500"
                >
                  {editingContractId
                    ? editingContract?.approvalStatus === 'APPROVED'
                      ? 'Lưu (phải trình duyệt lại)'
                      : 'Lưu thay đổi'
                    : 'Lưu Hợp Đồng'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};
