import { Modal } from '../common/Modal';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPPayment, ERPExpense } from '../../types/erp';
import { LegalEntityId } from '../../types/mig';
import { getCompanyProfile, numberToVietnameseWords } from '../../config/company';
import { buildApprovalRequest } from '../../utils/approvals';
import { isConfirmedReceipt, isPendingAccountingReceipt } from '../../utils/financeReceipt';
import { cashTotals } from '../../utils/cashTotals';
import { approvedCredits } from '../../utils/afterSale';
import { agingReport, vietnamTodayIso } from '../../utils/receivables';
import { pickReceiptContract, receiptContractChoices } from '../../utils/receiptContracts';
import { canEditChart, canPrepareFinance, listEntityScope, recordEntityFor } from '../../utils/dutyRoles';
import { canReadEmployeeHrData } from '../../utils/hrAccess';
import { LabourReviewDialog } from './labour/LabourReviewDialog';
import { viLabel } from '../../lib/viLabels';
import { cataloguePayload, resolveCatalogueId, vietnamToday } from '../../accounting/bankCatalogue';
import { findBankSource } from '../../accounting/bankSide';
import { collectBankSources } from '../../accounting/bankSources';
import { chartCataloguePayload, chartDocId, effectiveChartFor } from '../../accounting/chartCatalogue';
import { chartLabel } from '../../accounting/chartOfAccounts';
import { annotateReceiptJournals, entryDateIso } from '../../accounting/bankLedger';
import {
  asCompanyEntity,
  createPostingDraft,
  defaultAccounts,
  draftFromEntry,
  findReceiptJournal,
  moneySnapshot,
  canRevisePostedLines,
  isOperatingExpense,
  postingFields,
  receiptJournalId,
  resolvePosting
} from '../../accounting/posting';
import { regimeOfDay, type Regime } from '../../accounting/regime';
import type { ChartAccount, CompanyEntity, PayMethod, PostingDraft } from '../../accounting/types';
import { cashVoucherForExpense, cashVoucherForReceipt, receiptStatusText } from '../../accounting/cashVoucher';
import { BankBooksPanel } from './finance/BankBooksPanel';
const ChartOfAccountsPanel = lazy(() => import('./finance/ChartOfAccountsPanel'));
const ReceivablesPanel = lazy(() => import('./finance/ReceivablesPanel'));
const FinancialReportsPanel = lazy(() => import('./finance/FinancialReportsPanel'));
import { CashVoucherDialog } from './finance/CashVoucherDialog';
import { AdvancePanel } from './finance/AdvancePanel';
import { PostingDialog, PostingFields, type BankSetupTarget } from './finance/PostingFields';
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
import { purchaseBomBlock } from '../../lib/orderFlowApi';
import { saveErrorText } from '../../utils/saveErrorText';
import { CONTEXT_LIST_CAP, LEDGER_LIST_CAP, listCapWarning } from '../../utils/listCap';

function uniqueVoucherCode(prefix: 'PT' | 'PC'): string {
  const year = vietnamToday().iso.slice(0, 4);
  const tail = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}-${year}-${tail}`.slice(0, 64);
}

function PostingLine({
  entry,
  accounts
}: {
  entry?: { debitAccount?: string; creditAccount?: string; currency?: string };
  accounts?: readonly ChartAccount[];
}) {
  if (!entry?.debitAccount && !entry?.creditAccount) {
    return <div className="text-[10px] text-amber-700">Chưa định khoản</div>;
  }
  return (
    <div className="text-[10px] font-mono text-slate-600">
      Nợ {chartLabel(entry.debitAccount, accounts)} / Có {chartLabel(entry.creditAccount, accounts)}
      {entry.currency === 'USD' ? ' · USD' : ''}
    </div>
  );
}

interface FinanceManagerProps {
  selectedEntity: LegalEntityId;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const FinanceManager: React.FC<FinanceManagerProps> = ({
  selectedEntity,
  onShowToast
}) => {
  const { contracts, payments, expenses, approvals, financeEntries, financeLedgerReady, financeLedgerFailed, addPayment, addExpense, upsertFinanceEntry, canConfirmAccountingCash, currentUser, upsertApproval } = useERP();
  const mayPrepareFinance = canPrepareFinance(currentUser);
  const mayEditChart = canEditChart(currentUser);
  const [activeTab, setActiveTab] = useState<'cashflow' | 'debts' | 'advances' | 'banks' | 'chart' | 'audited'>('cashflow');
  // Mở tab khai tài khoản từ một phiếu. `at` đổi mỗi lần bấm để tab mở lại đúng pháp nhân của phiếu.
  const [bankSetup, setBankSetup] = useState<{ entity: CompanyEntity; at: number } | null>(null);
  const [labourOpen, setLabourOpen] = useState(false);

  // Modals for Phiếu thu & Phiếu chi
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);

  // Receipt Form
  const [rContractId, setRContractId] = useState('');
  // Hợp đồng của bản nháp vừa khôi phục, giữ trong danh sách dù khác pháp nhân đang xem.
  const [rDraftContractId, setRDraftContractId] = useState('');
  const receiptContracts = receiptContractChoices(contracts, selectedEntity, rDraftContractId);
  const receiptContract = pickReceiptContract(receiptContracts, rContractId);
  const [rAmount, setRAmount] = useState<number>(0);
  const [rMethod, setRMethod] = useState<ERPPayment['method']>('Chuyển khoản Ngân hàng');
  // Số tham chiếu giao dịch do người lập phiếu nhập theo sao kê. Không tự sinh số.
  const [rBankRef, setRBankRef] = useState('');
  const [rNote, setRNote] = useState('Thu tiền thanh toán theo đợt nghiệm thu hợp đồng');
  const receiptDraft = useDraftAutosave('finance-receipt', { rContractId: receiptContract?.id || '', rAmount, rMethod, rNote });

  // Expense Form
  const [eCategory, setECategory] = useState<ERPExpense['category']>('Mua linh kiện & BOM');
  const [eRecipient, setERecipient] = useState('');
  const [eContractCode, setEContractCode] = useState('');
  const [eAmount, setEAmount] = useState<number>(0);
  const [eMethod, setEMethod] = useState<ERPExpense['method']>('Chuyển khoản Ngân hàng');
  const [eNote, setENote] = useState('Thanh toán chi phí mua vật tư phục vụ sản xuất');
  const expenseDraft = useDraftAutosave('finance-expense', { eCategory, eRecipient, eContractCode, eAmount, eNote });
  const [receiptPosting, setReceiptPosting] = useState<PostingDraft>(() =>
    createPostingDraft({ voucherKind: 'PHIEU_THU', method: 'Chuyển khoản Ngân hàng', currency: 'VND' })
  );
  const [expensePosting, setExpensePosting] = useState<PostingDraft>(() =>
    createPostingDraft({
      voucherKind: 'PHIEU_CHI',
      method: 'Chuyển khoản Ngân hàng',
      currency: 'VND',
      category: 'Mua linh kiện & BOM'
    })
  );
  const [postingEdit, setPostingEdit] = useState<
    | { kind: 'PHIEU_THU'; payment: ERPPayment; draft: PostingDraft }
    | { kind: 'PHIEU_CHI'; expense: ERPExpense; draft: PostingDraft }
    | null
  >(null);
  const [savingPosting, setSavingPosting] = useState(false);
  const [openVoucher, setOpenVoucher] = useState<
    { kind: 'PHIEU_THU'; id: string } | { kind: 'PHIEU_CHI'; id: string } | null
  >(null);

  const filteredPayments = payments.filter(
    (p) => selectedEntity === 'ALL' || p.entity === selectedEntity
  );
  // Sổ chưa tải xong hoặc tải lỗi thì danh sách trong bộ nhớ còn là dữ liệu mẫu: không hiện như số thật.
  const ledgerEntries = financeLedgerReady ? financeEntries : [];
  const filteredExpenses = (financeLedgerReady ? expenses : []).filter(
    (e) => (selectedEntity === 'ALL' || e.entity === selectedEntity) && isOperatingExpense(e)
  );
  const receiptEntity = asCompanyEntity(receiptContract ? receiptContract.entity : selectedEntity);
  const expenseEntity = recordEntityFor(currentUser, selectedEntity);
  const receiptBanks = useMemo(() => collectBankSources(financeEntries, receiptEntity), [financeEntries, receiptEntity]);
  const expenseBanks = useMemo(() => collectBankSources(financeEntries, expenseEntity), [financeEntries, expenseEntity]);
  const charts = useMemo(
    () => {
      const of = (regime: Regime) => ({
        MIG: effectiveChartFor(financeEntries, 'MIG', regime),
        MVN: effectiveChartFor(financeEntries, 'MVN', regime),
        MSG: effectiveChartFor(financeEntries, 'MSG', regime)
      });
      return { TT200: of('TT200'), TT99: of('TT99') };
    },
    [financeEntries]
  );
  /** `day`: ngày hạch toán, quyết định tài khoản theo Thông tư 200 hay Thông tư 99. Trống là hiện hành. */
  const chartFor = (entity: string | undefined, day?: string | null) => charts[regimeOfDay(day)][asCompanyEntity(entity)];
  const viewing = useMemo(() => {
    if (!openVoucher) return null;
    if (openVoucher.kind === 'PHIEU_THU') {
      const payment = payments.find((item) => item.id === openVoucher.id);
      return payment ? cashVoucherForReceipt(payment, financeEntries, contracts) : null;
    }
    const expense = expenses.find((item) => item.id === openVoucher.id);
    return expense ? cashVoucherForExpense(expense, financeEntries) : null;
  }, [openVoucher, payments, expenses, financeEntries, contracts]);
  const pendingReceipts = filteredPayments.filter(isPendingAccountingReceipt);
  const pendingReceiptTotal = pendingReceipts.reduce((s, p) => s + (p.amount || 0), 0);
  // Chỉ cộng tiền thật ra vào: quyết toán tạm ứng, chuyển nội bộ, bù trừ không phải tiền (utils/cashTotals.ts).
  const cash = cashTotals(
    filteredPayments,
    ledgerEntries.filter((e) => selectedEntity === 'ALL' || asCompanyEntity(e.entity) === selectedEntity)
  );
  // Cùng cách tính với bảng tuổi nợ bên dưới: bỏ hợp đồng chưa ký / bị từ chối, trừ giảm trừ công nợ đã duyệt.
  const debts = useMemo(
    () =>
      agingReport({
        asOf: vietnamTodayIso(),
        contracts: contracts.filter((c) => selectedEntity === 'ALL' || c.entity === selectedEntity),
        credits: approvedCredits(approvals as unknown as Array<Record<string, unknown>>),
        includeSettled: true
      }),
    [contracts, approvals, selectedEntity]
  );
  const totalReceivable = debts.totals.outstanding;

  const ledgerState = financeLedgerFailed ? 'failed' : financeLedgerReady ? 'ready' : 'loading';
  const capWarning = [
    listCapWarning(
      [
        { label: 'Sổ chứng từ kế toán', count: financeEntries.length },
        { label: 'Sổ phiếu thu', count: payments.length }
      ],
      LEDGER_LIST_CAP
    ),
    listCapWarning([{ label: 'Danh sách hợp đồng', count: contracts.length }], CONTEXT_LIST_CAP)
  ]
    .filter(Boolean)
    .join(' ');
  const openBankSetup = (target: BankSetupTarget, entity: CompanyEntity) => {
    setIsReceiptOpen(false);
    setIsExpenseOpen(false);
    setPostingEdit(null);
    setBankSetup({ entity, at: Date.now() });
    setActiveTab(target);
  };
  useEffect(() => {
    setRDraftContractId('');
    setBankSetup(null);
  }, [selectedEntity]);

  const alignDraft = (
    draft: PostingDraft,
    patch: Partial<PostingDraft>,
    ctx: { voucherKind: 'PHIEU_THU' | 'PHIEU_CHI'; method: PayMethod; category?: string; banks: ReturnType<typeof collectBankSources> }
  ): PostingDraft => {
    const next: PostingDraft = { ...draft, ...patch };
    if (ctx.method !== 'Chuyển khoản Ngân hàng') next.bankAccountId = '';
    if ((patch.debitAccount !== undefined || patch.creditAccount !== undefined) && patch.manualAccounts !== false) {
      next.manualAccounts = true;
    }
    if (!next.manualAccounts) {
      const bank = findBankSource(ctx.banks, next.bankAccountId);
      return {
        ...next,
        ...defaultAccounts({
          voucherKind: ctx.voucherKind,
          method: ctx.method,
          currency: next.currency,
          category: ctx.category,
          bankLedgerAccount: bank?.ledgerAccount
        })
      };
    }
    return next;
  };

  const handleCreateReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    const ct = receiptContract;
    if (!ct) {
      onShowToast(
        selectedEntity === 'ALL'
          ? 'Chưa có hợp đồng nào trên hệ thống để lập phiếu thu!'
          : `${selectedEntity} chưa có hợp đồng nào để lập phiếu thu. Đổi pháp nhân đang xem nếu hợp đồng thuộc công ty khác.`,
        'error'
      );
      return;
    }
    const resolved = resolvePosting({
      draft: receiptPosting,
      method: rMethod,
      vndAmount: Number(rAmount) || 0,
      amountLocked: false,
      banks: receiptBanks,
      voucherKind: 'PHIEU_THU',
      accounts: chartFor(receiptEntity, receiptPosting.entryDate)
    });
    if (!resolved.ok) {
      onShowToast(resolved.error, 'error');
      return;
    }
    const today = vietnamToday();
    const newPayment: ERPPayment = {
      id: `pay-${Date.now()}`,
      code: uniqueVoucherCode('PT'),
      date: today.vi,
      contractId: ct.id,
      contractCode: ct.code,
      partnerName: ct.partnerName,
      amount: resolved.posting.amountVnd,
      method: rMethod,
      bankRef: rMethod === 'Chuyển khoản Ngân hàng' && rBankRef.trim() ? rBankRef.trim().slice(0, 64) : undefined,
      note: rNote,
      collector: getCompanyProfile(ct.entity).chiefAccountant,
      entity: asCompanyEntity(ct.entity),
      updatedAt: new Date().toISOString()
    };

    setSavingReceipt(true);
    try {
      const saved = await addPayment(newPayment);
      newPayment.code = saved.code;
      const waiting = saved.warning || '';
      try {
        await upsertFinanceEntry({
          id: receiptJournalId(newPayment.code),
          code: newPayment.code,
          entryCode: newPayment.code,
          date: today.vi,
          amount: resolved.posting.amountVnd,
          status: 'PENDING',
          voucherKind: 'PHIEU_THU',
          method: rMethod,
          note: rNote,
          partnerName: ct.partnerName,
          contractCode: ct.code,
          entity: newPayment.entity,
          ...postingFields(resolved.posting, receiptPosting.entryDate || today.iso)
        });
      } catch (journalError) {
        const unbooked = `Phiếu thu đã lưu nhưng chưa ghi sổ tiền gửi. ${saveErrorText(journalError, 'Mở lại phiếu và bấm Định khoản để ghi sổ.')}`;
        onShowToast([waiting, unbooked].filter(Boolean).join(' '), 'error');
        setIsReceiptOpen(false);
        return;
      }
      setIsReceiptOpen(false);
      receiptDraft.clearSavedDraft();
      setRAmount(0);
      setRBankRef('');
      if (waiting) {
        onShowToast(waiting, 'error');
      } else if (canConfirmAccountingCash) {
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
      onShowToast(saveErrorText(err, 'Không lưu được phiếu thu.'), 'error');
    } finally {
      setSavingReceipt(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const entity = recordEntityFor(currentUser, selectedEntity);
    const resolved = resolvePosting({
      draft: expensePosting,
      method: eMethod,
      vndAmount: Number(eAmount) || 0,
      amountLocked: false,
      banks: expenseBanks,
      voucherKind: 'PHIEU_CHI',
      accounts: chartFor(entity, expensePosting.entryDate)
    });
    if (!resolved.ok) {
      onShowToast(resolved.error, 'error');
      return;
    }
    const today = vietnamToday();
    const newExpense: ERPExpense = {
      id: `exp-${Date.now()}`,
      code: uniqueVoucherCode('PC'),
      date: today.vi,
      category: eCategory,
      recipient: eRecipient,
      contractCode: eContractCode || undefined,
      amount: resolved.posting.amountVnd,
      method: eMethod,
      note: eNote,
      approvedBy: '',
      status: 'PENDING',
      entity,
      voucherKind: 'PHIEU_CHI',
      updatedAt: new Date().toISOString(),
      ...postingFields(resolved.posting, expensePosting.entryDate || today.iso)
    };

    // Lưu đồ VI: chưa chốt BOM thì không mua nguyên vật liệu cho hợp đồng.
    if (eCategory === 'Mua linh kiện & BOM' && eContractCode) {
      const bomBlock = await purchaseBomBlock(eContractCode);
      if (bomBlock) {
        onShowToast(bomBlock, 'error');
        return;
      }
      if (bomBlock === null) onShowToast('Chưa kiểm tra được BOM của hợp đồng. Kiểm tra lại BOM đã chốt trước khi mua.', 'info');
    }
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
      setEAmount(0);
      onShowToast(
        `Đã lập Phiếu chi ${newExpense.code} và trình duyệt (-${newExpense.amount.toLocaleString('vi-VN')} đ).`,
        'success'
      );
    } catch (err) {
      onShowToast(saveErrorText(err, 'Không lưu được phiếu chi.'), 'error');
    } finally {
      setSavingExpense(false);
    }
  };

  const savePostingEdit = async () => {
    if (!postingEdit) return;
    if (postingEdit.kind === 'PHIEU_CHI') {
      const expense = postingEdit.expense;
      const posted = expense.status === 'APPROVED' || expense.status === 'PAID';
      if (!canRevisePostedLines(posted, canConfirmAccountingCash)) {
        onShowToast('Phiếu chi đã vào sổ. Chỉ Kế toán trưởng hoặc Ban Giám đốc được sửa định khoản.', 'error');
        return;
      }
      const banks = collectBankSources(financeEntries, asCompanyEntity(expense.entity));
      const resolved = resolvePosting({
        draft: postingEdit.draft,
        method: expense.method,
        vndAmount: expense.amount,
        amountLocked: true,
        lockedMoney: moneySnapshot(expense, expense.amount),
        banks,
        voucherKind: 'PHIEU_CHI',
        accounts: chartFor(expense.entity, postingEdit.draft.entryDate || entryDateIso({ date: expense.date }))
      });
      if (!resolved.ok) {
        onShowToast(resolved.error, 'error');
        return;
      }
      const entryDate = postingEdit.draft.entryDate || entryDateIso({ date: expense.date }) || expense.entryDate || vietnamToday().iso;
      setSavingPosting(true);
      try {
        await upsertFinanceEntry({
          ...expense,
          ...postingFields(resolved.posting, entryDate),
          amount: expense.amount,
          status: expense.status,
          entryCode: expense.code,
          voucherKind: 'PHIEU_CHI'
        });
        setPostingEdit(null);
        onShowToast(`Đã định khoản phiếu chi ${expense.code}.`, 'success');
      } catch (error) {
        onShowToast(saveErrorText(error, 'Không lưu được định khoản.'), 'error');
      } finally {
        setSavingPosting(false);
      }
      return;
    }
    const payment = postingEdit.payment;
    if (!canRevisePostedLines(isConfirmedReceipt(payment), canConfirmAccountingCash)) {
      onShowToast('Phiếu thu đã xác nhận tiền. Chỉ Kế toán trưởng hoặc Ban Giám đốc được sửa định khoản.', 'error');
      return;
    }
    const banks = collectBankSources(financeEntries, asCompanyEntity(payment.entity));
    const existing = findReceiptJournal(financeEntries, payment.code);
    const resolved = resolvePosting({
      draft: postingEdit.draft,
      method: payment.method,
      vndAmount: payment.amount,
      amountLocked: true,
      ...(existing ? { lockedMoney: moneySnapshot(existing, payment.amount) } : {}),
      banks,
      voucherKind: 'PHIEU_THU',
      accounts: chartFor(payment.entity, postingEdit.draft.entryDate || entryDateIso({ date: existing?.date || payment.date }))
    });
    if (!resolved.ok) {
      onShowToast(resolved.error, 'error');
      return;
    }
    const entryDate = postingEdit.draft.entryDate || entryDateIso({ date: existing?.date || payment.date }) || existing?.entryDate || vietnamToday().iso;
    const journalStatus =
      existing?.status === 'APPROVED' || existing?.status === 'PAID' || existing?.status === 'REJECTED' || existing?.status === 'PENDING'
        ? existing.status
        : 'PENDING';
    setSavingPosting(true);
    try {
      await upsertFinanceEntry({
        id: existing?.id || receiptJournalId(payment.code),
        code: payment.code,
        entryCode: payment.code,
        date: existing?.date || payment.date,
        amount: payment.amount,
        status: journalStatus,
        ...(journalStatus === 'REJECTED'
          ? { rejectReason: payment.rejectReason || existing?.rejectReason || 'Từ chối phiếu thu' }
          : {}),
        voucherKind: 'PHIEU_THU',
        method: payment.method,
        note: payment.note,
        partnerName: payment.partnerName,
        contractCode: payment.contractCode,
        entity: asCompanyEntity(payment.entity),
        ...postingFields(resolved.posting, entryDate)
      });
      setPostingEdit(null);
      onShowToast(`Đã định khoản phiếu thu ${payment.code}.`, 'success');
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không lưu được định khoản.'), 'error');
    } finally {
      setSavingPosting(false);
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
              Phiếu thu được Kế toán trưởng xác nhận thì hệ thống tự cộng vào số tiền đã thu và giảm công nợ của hợp đồng.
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
            <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl">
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
                onClick={() => setActiveTab('advances')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'advances'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tạm ứng &amp; quyết toán
              </button>
              <button
                onClick={() => {
                  setBankSetup(null);
                  setActiveTab('banks');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'banks'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sổ tiền gửi
              </button>
              <button
                onClick={() => {
                  setBankSetup(null);
                  setActiveTab('chart');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'chart'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hệ thống tài khoản
              </button>
              <button
                onClick={() => setActiveTab('audited')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'audited'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Báo cáo tài chính
              </button>
            </div>

            <button
              disabled={!mayPrepareFinance}
              title={mayPrepareFinance ? '' : 'Chỉ nhân sự Tài chính - Kế toán được lập phiếu thu/chi'}
              onClick={() => {
                setReceiptPosting(createPostingDraft({ voucherKind: 'PHIEU_THU', method: rMethod, currency: 'VND' }));
                setIsReceiptOpen(true);
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Lập Phiếu Thu
            </button>
            <button
              disabled={!mayPrepareFinance}
              title={mayPrepareFinance ? '' : 'Chỉ nhân sự Tài chính - Kế toán được lập phiếu thu/chi'}
              onClick={() => {
                setExpensePosting(
                  createPostingDraft({
                    voucherKind: 'PHIEU_CHI',
                    method: eMethod,
                    currency: 'VND',
                    category: eCategory
                  })
                );
                setIsExpenseOpen(true);
              }}
              className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Lập Phiếu Chi
            </button>
          </div>
        </div>

        {capWarning && (
          <div role="alert" className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900">
            {capWarning}
          </div>
        )}

        {!financeLedgerReady && (
          <div role="alert" className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900">
            {financeLedgerFailed
              ? 'Không tải được sổ kế toán. Tổng chi và sổ phiếu chi chưa có số liệu. Tải lại trang rồi thử lại.'
              : 'Đang tải sổ kế toán. Tổng chi và sổ phiếu chi chưa có số liệu.'}
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
            <span className="text-[11px] font-bold text-emerald-800 uppercase flex items-center justify-between">
              Tổng Thu Thực Tế (Phiếu Thu)
              <ArrowUpRight className="w-4 h-4 text-emerald-600" />
            </span>
            <div className="text-xl font-black text-emerald-700 font-mono mt-1 tabular-nums">
              {cash.cashIn.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-emerald-600">
              {cash.cashInCount} phiếu đã xác nhận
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
              {cash.cashOut.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-red-600">{cash.cashOutCount} phiếu chi đã ghi nhận</span>
            {cash.nonCash > 0 && (
              <div className="mt-1 text-[11px] text-slate-600">
                Không tính {cash.nonCash.toLocaleString('vi-VN')} đ quyết toán tạm ứng, chuyển nội bộ, bù trừ (không phải tiền ra)
              </div>
            )}
          </div>

          <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200">
            <span className="text-[11px] font-bold text-blue-800 uppercase">
              Thặng Dư Dòng Tiền Ròng
            </span>
            <div className="text-xl font-black text-blue-700 font-mono mt-1 tabular-nums">
              {cash.net.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-blue-600">STK: {getCompanyProfile(selectedEntity).bankAccount}</span>
          </div>

          <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200">
            <span className="text-[11px] font-bold text-amber-800 uppercase">
              Công Nợ Phải Thu Khách Hàng
            </span>
            <div className="text-xl font-black text-amber-700 font-mono mt-1 tabular-nums">
              {totalReceivable.toLocaleString('vi-VN')} đ
            </div>
            <span className="text-[11px] text-amber-700">Giá trị hợp đồng đã ký, trừ đã thu và giảm trừ</span>
          </div>
        </div>

        {/* TAB 1: CASHFLOW (RECEIPTS & EXPENSES) */}
        {activeTab === 'cashflow' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Incoming Receipts */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase text-emerald-800 tracking-wider">
                Sổ Phiếu Thu Tiền Hợp Đồng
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
                          <div className={`text-[10px] font-semibold ${isConfirmedReceipt(p) ? 'text-emerald-700' : 'text-amber-700'}`}>{receiptStatusText(p)}</div>
                          <PostingLine entry={findReceiptJournal(financeEntries, p.code)} accounts={chartFor(p.entity, entryDateIso(p))} />
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap">
                          <div className={`font-mono font-bold tabular-nums ${isConfirmedReceipt(p) ? (p.paymentType === 'REFUND' ? 'text-red-600' : 'text-emerald-700') : 'text-slate-500'}`}>
                            {isConfirmedReceipt(p) ? (p.paymentType === 'REFUND' ? '-' : '+') : ''}
                            {(p.amount || 0).toLocaleString('vi-VN')} đ
                          </div>
                          <div className="mt-1 flex flex-col items-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => setOpenVoucher({ kind: 'PHIEU_THU', id: p.id })}
                              className="text-[10px] font-bold text-slate-800"
                            >
                              Xem phiếu
                            </button>
                            <button
                              type="button"
                              disabled={!mayPrepareFinance}
                              title={mayPrepareFinance ? '' : 'Chỉ nhân sự Tài chính - Kế toán được định khoản'}
                              onClick={() =>
                                setPostingEdit({
                                  kind: 'PHIEU_THU',
                                  payment: p,
                                  draft: draftFromEntry(findReceiptJournal(financeEntries, p.code), {
                                    voucherKind: 'PHIEU_THU',
                                    method: p.method
                                  })
                                })
                              }
                              className="text-[10px] font-bold text-blue-700 disabled:text-slate-400"
                            >
                              Định khoản
                            </button>
                          </div>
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
                Sổ Phiếu Chi Mua Hàng, R&D & Vận Hành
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
                          <PostingLine entry={ex} accounts={chartFor(ex.entity, entryDateIso(ex))} />
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap">
                          <div className="font-mono font-bold text-red-600 tabular-nums">
                            -{(ex.amount || 0).toLocaleString('vi-VN')} đ
                          </div>
                          <div className="mt-1 flex flex-col items-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => setOpenVoucher({ kind: 'PHIEU_CHI', id: ex.id })}
                              className="text-[10px] font-bold text-slate-800"
                            >
                              Xem phiếu
                            </button>
                            <button
                              type="button"
                              disabled={!mayPrepareFinance}
                              title={mayPrepareFinance ? '' : 'Chỉ nhân sự Tài chính - Kế toán được định khoản'}
                              onClick={() =>
                                setPostingEdit({
                                  kind: 'PHIEU_CHI',
                                  expense: ex,
                                  draft: draftFromEntry(ex, {
                                    voucherKind: 'PHIEU_CHI',
                                    method: ex.method,
                                    category: ex.category
                                  })
                                })
                              }
                              className="text-[10px] font-bold text-blue-700 disabled:text-slate-400"
                            >
                              Định khoản
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'chart' && (
          <Suspense fallback={<div className="text-xs text-slate-500">Đang tải hệ thống tài khoản...</div>}>
            <ChartOfAccountsPanel
              key={bankSetup?.at || 'chart'}
              startEntity={bankSetup?.entity}
              selectedEntity={selectedEntity}
              entries={financeEntries}
              ledgerReady={financeLedgerReady}
              ledgerFailed={financeLedgerFailed}
              canEdit={mayEditChart}
              actorName={currentUser?.fullName || ''}
              onShowToast={onShowToast}
              onSave={async (entity, rows, expectedUpdatedAt) => {
                await upsertFinanceEntry(chartCataloguePayload(entity, rows, chartDocId(entity)), expectedUpdatedAt);
              }}
            />
          </Suspense>
        )}

        {activeTab === 'banks' && (
          <BankBooksPanel
            key={bankSetup?.at || 'books'}
            openCatalogueFor={bankSetup?.entity}
            selectedEntity={bankSetup && selectedEntity !== 'ALL' ? bankSetup.entity : selectedEntity}
            ledgerReady={financeLedgerReady}
            ledgerFailed={financeLedgerFailed}
            entries={annotateReceiptJournals(financeEntries, payments)}
            mayPrepare={mayPrepareFinance}
            onShowToast={onShowToast}
            onSaveCatalogue={async (entity, accounts) => {
              const id = resolveCatalogueId(financeEntries, entity, {
                seesEveryEntity: listEntityScope(currentUser) === null
              });
              await upsertFinanceEntry(cataloguePayload(entity, accounts, id));
            }}
          />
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
                {debts.contracts.map((c) => {
                  const collected = c.paid + c.credits;
                  const ratio = c.contractValue > 0 ? Math.min(100, Math.floor((collected / c.contractValue) * 100)) : 100;
                  return (
                    <tr key={c.contractId} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-700">{c.contractCode}</td>
                      <td className="p-3 font-bold text-slate-900">{c.customerName}</td>
                      <td className="p-3 text-right font-mono font-bold tabular-nums">
                        {c.contractValue.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        {c.paid.toLocaleString('vi-VN')} đ
                        {c.credits > 0 && (
                          <div className="font-sans text-[11px] font-normal text-amber-700">Giảm trừ {c.credits.toLocaleString('vi-VN')} đ</div>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-red-600 tabular-nums">
                        {c.outstanding.toLocaleString('vi-VN')} đ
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
        {activeTab === 'debts' && (
          <Suspense fallback={<div className="p-4 text-xs text-slate-500">Đang tải tuổi nợ…</div>}>
            <div className="mt-4">
              <ReceivablesPanel selectedEntity={selectedEntity} onToast={onShowToast} />
            </div>
          </Suspense>
        )}
        {activeTab === 'advances' && <AdvancePanel entity={selectedEntity} onToast={onShowToast} />}

        {/* Báo cáo tài chính B01/B02/B03 từ sổ cái thật (thay bảng BCTC kiểm toán minh họa) */}
        {activeTab === 'audited' && (
          <Suspense fallback={<div className="p-4 text-xs text-slate-500">Đang tải báo cáo…</div>}>
            <FinancialReportsPanel
              selectedEntity={selectedEntity}
              entries={annotateReceiptJournals(financeEntries, payments)}
              payments={payments}
              ledgerReady={financeLedgerReady}
              ledgerFailed={financeLedgerFailed}
              mayPrepare={mayPrepareFinance}
              mayApprove={canConfirmAccountingCash}
              actorName={currentUser?.fullName || ''}
              onSave={(entry) => upsertFinanceEntry(entry)}
              onShowToast={onShowToast}
            />
          </Suspense>
        )}
      </div>

      {/* Modal: Create Receipt (Phiếu thu) */}
      {isReceiptOpen && (
        <Modal open onClose={() => setIsReceiptOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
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
                  if (typeof saved.rContractId === 'string') {
                    setRContractId(saved.rContractId);
                    setRDraftContractId(saved.rContractId);
                  }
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
                  value={receiptContract?.id || ''}
                  onChange={(e) => {
                    const next = contracts.find((c) => c.id === e.target.value);
                    setRContractId(e.target.value);
                    if (asCompanyEntity(next?.entity) !== receiptEntity) {
                      setReceiptPosting({ ...createPostingDraft({ voucherKind: 'PHIEU_THU', method: rMethod, currency: receiptPosting.currency }), entryDate: receiptPosting.entryDate });
                    }
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  {receiptContracts.length === 0 && <option value="">{selectedEntity} chưa có hợp đồng</option>}
                  {receiptContracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {selectedEntity !== 'ALL' && asCompanyEntity(c.entity) !== selectedEntity ? `[${asCompanyEntity(c.entity)}] ` : ''}
                      {c.code} - {c.partnerName} (Còn nợ:{' '}
                      {Math.max(0, c.value - (c.paidAmount || 0)).toLocaleString('vi-VN')} đ)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hình thức thu:</label>
                <select
                  value={rMethod}
                  onChange={(e) => {
                    const method = e.target.value as ERPPayment['method'];
                    setRMethod(method);
                    setReceiptPosting((prev) => alignDraft(prev, {}, { voucherKind: 'PHIEU_THU', method, banks: receiptBanks }));
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                >
                  <option value="Chuyển khoản Ngân hàng">Chuyển khoản Ngân hàng</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                  <option value="Bù trừ công nợ">Bù trừ công nợ</option>
                </select>
              </div>
              <p className="text-[11px] text-slate-500">Pháp nhân ghi sổ: {receiptEntity}</p>
              <PostingFields
                voucherKind="PHIEU_THU"
                method={rMethod}
                banks={receiptBanks}
                accounts={chartFor(receiptEntity, receiptPosting.entryDate)}
                entity={receiptEntity}
                ledger={ledgerState}
                onOpenBankSetup={(target) => openBankSetup(target, receiptEntity)}
                draft={receiptPosting}
                onChange={(patch) =>
                  setReceiptPosting((prev) => alignDraft(prev, patch, { voucherKind: 'PHIEU_THU', method: rMethod, banks: receiptBanks }))
                }
                vndAmount={rAmount}
                onVndAmount={setRAmount}
                amountLocked={false}
              />
              <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-900">
                Bằng chữ: <em>{numberToVietnameseWords(rAmount)}</em>
              </div>
              {rMethod === 'Chuyển khoản Ngân hàng' && (
                <div>
                  <label htmlFor="receipt-bank-ref" className="block font-semibold text-slate-700 mb-1">
                    Số tham chiếu giao dịch ngân hàng (theo sao kê, nếu có):
                  </label>
                  <input
                    id="receipt-bank-ref"
                    type="text"
                    maxLength={64}
                    value={rBankRef}
                    onChange={(e) => setRBankRef(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              )}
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
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Lập Phiếu Chi</h4>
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
                  onChange={(e) => {
                    const category = e.target.value as ERPExpense['category'];
                    setECategory(category);
                    setExpensePosting((prev) =>
                      alignDraft(prev, {}, { voucherKind: 'PHIEU_CHI', method: eMethod, category, banks: expenseBanks })
                    );
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  <option value="Mua linh kiện & BOM">Mua linh kiện & BOM</option>
                  <option value="Chi phí R&D / Khuôn mẫu">Chi phí R&D / Khuôn mẫu</option>
                  <option value="Gia công ngoài (Sunhouse/Hòa An)">Gia công ngoài (Sunhouse/Hòa An)</option>
                  <option value="Lương & Phúc lợi">Lương & Phúc lợi</option>
                  <option value="Vận hành & Triển khai">Vận hành & Triển khai</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hình thức chi:</label>
                <select
                  value={eMethod}
                  onChange={(e) => {
                    const method = e.target.value as ERPExpense['method'];
                    setEMethod(method);
                    setExpensePosting((prev) =>
                      alignDraft(prev, {}, { voucherKind: 'PHIEU_CHI', method, category: eCategory, banks: expenseBanks })
                    );
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                >
                  <option value="Chuyển khoản Ngân hàng">Chuyển khoản Ngân hàng</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Đơn vị / Người nhận:</label>
                <input
                  type="text"
                  required
                  value={eRecipient}
                  placeholder="Tên nhà cung cấp hoặc người nhận tiền"
                  onChange={(e) => setERecipient(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <p className="text-[11px] text-slate-500">Pháp nhân ghi sổ: {expenseEntity}</p>
              <PostingFields
                voucherKind="PHIEU_CHI"
                method={eMethod}
                category={eCategory}
                banks={expenseBanks}
                accounts={chartFor(expenseEntity, expensePosting.entryDate)}
                entity={expenseEntity}
                ledger={ledgerState}
                onOpenBankSetup={(target) => openBankSetup(target, expenseEntity)}
                draft={expensePosting}
                onChange={(patch) =>
                  setExpensePosting((prev) =>
                    alignDraft(prev, patch, { voucherKind: 'PHIEU_CHI', method: eMethod, category: eCategory, banks: expenseBanks })
                  )
                }
                vndAmount={eAmount}
                onVndAmount={setEAmount}
                amountLocked={false}
              />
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

      {postingEdit && (
        <PostingDialog
          title={
            postingEdit.kind === 'PHIEU_THU'
              ? `Định khoản phiếu thu ${postingEdit.payment.code}`
              : `Định khoản phiếu chi ${postingEdit.expense.code}`
          }
          voucherKind={postingEdit.kind}
          method={postingEdit.kind === 'PHIEU_THU' ? postingEdit.payment.method : postingEdit.expense.method}
          category={postingEdit.kind === 'PHIEU_CHI' ? postingEdit.expense.category : undefined}
          banks={collectBankSources(
            financeEntries,
            asCompanyEntity(postingEdit.kind === 'PHIEU_THU' ? postingEdit.payment.entity : postingEdit.expense.entity)
          )}
          accounts={chartFor(
            postingEdit.kind === 'PHIEU_THU' ? postingEdit.payment.entity : postingEdit.expense.entity,
            postingEdit.draft.entryDate || entryDateIso({ date: (postingEdit.kind === 'PHIEU_THU' ? postingEdit.payment : postingEdit.expense).date })
          )}
          entity={asCompanyEntity(postingEdit.kind === 'PHIEU_THU' ? postingEdit.payment.entity : postingEdit.expense.entity)}
          ledger={ledgerState}
          onOpenBankSetup={(target) =>
            openBankSetup(target, asCompanyEntity(postingEdit.kind === 'PHIEU_THU' ? postingEdit.payment.entity : postingEdit.expense.entity))
          }
          draft={postingEdit.draft}
          onChange={(patch) =>
            setPostingEdit((current) => {
              if (!current) return current;
              const method = current.kind === 'PHIEU_THU' ? current.payment.method : current.expense.method;
              const category = current.kind === 'PHIEU_CHI' ? current.expense.category : undefined;
              const banks = collectBankSources(
                financeEntries,
                asCompanyEntity(current.kind === 'PHIEU_THU' ? current.payment.entity : current.expense.entity)
              );
              return { ...current, draft: alignDraft(current.draft, patch, { voucherKind: current.kind, method, category, banks }) };
            })
          }
          vndAmount={postingEdit.kind === 'PHIEU_THU' ? postingEdit.payment.amount : postingEdit.expense.amount}
          amountLocked
          currencyLocked={
            postingEdit.kind === 'PHIEU_CHI' ||
            Boolean(findReceiptJournal(financeEntries, postingEdit.payment.code))
          }
          saving={savingPosting}
          onClose={() => setPostingEdit(null)}
          onSubmit={savePostingEdit}
        />
      )}

      {viewing && (
        <CashVoucherDialog
          voucher={viewing}
          ledger={ledgerState}
          onClose={() => setOpenVoucher(null)}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );
};

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
