import { Modal } from '../common/Modal';
import React, { useRef, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { vietnamDate } from '../../utils/vietnamYear';
import {
  isCertainlyNotSaved,
  newAttemptId,
  nextPaymentRequestCode,
  paymentRequestCodeOwner,
  receiptErrorMessage
} from '../../utils/receiptCode';
import { copyContractLink, refreshContractLink } from '../../lib/signingSnapshotApi';
import { appendPaymentRequest, paymentRequestIsSaved } from '../../lib/receiptClaim';
import { UnconfirmedSaveNotice } from './UnconfirmedSaveNotice';
import { buildApprovalRequest } from '../../utils/approvals';
import { todayVi } from '../../utils/csv';
import { ERPContract, ContractPaymentRequest, ERPPayment } from '../../types/erp';
import {
  getCompanyProfile,
  numberToVietnameseWords
} from '../../config/company';
import { representativeSignature } from '../../utils/companyRepresentative';
import { remainingToRequest } from '../../utils/paperDefaults';
import { RepresentativeNotice } from './RepresentativeNotice';
import {
  printPaymentRequestA4,
  exportPaymentRequestToWord,
  buildPaymentRequestHtml
} from '../../utils/wordExportUtils';
import {
  X,
  Plus,
  Printer,
  FileDown,
  Banknote,
  Copy,
  ExternalLink,
  CheckCircle2
} from 'lucide-react';

interface ContractPaymentRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  contract: ERPContract;
  onOpenOnlineSigning: (type: 'paymentRequest', contractId: string, subId: string) => void;
  getPublicSigningUrl: (type: 'paymentRequest', contractId: string, subId: string) => string;
}

export const ContractPaymentRequestModal: React.FC<ContractPaymentRequestModalProps> = ({
  isOpen,
  onClose,
  contract,
  onOpenOnlineSigning,
  getPublicSigningUrl
}) => {
  const list = contract.paymentRequests || [];
  const [selectedPR, setSelectedPR] = useState<ContractPaymentRequest | null>(list[0] || null);
  const [isCreating, setIsCreating] = useState(list.length === 0);
  const [copiedLink, setCopiedLink] = useState(false);

  const company = getCompanyProfile(contract.entity);
  const nextBatch = list.length + 1;
  const remainingDebt = Math.max(0, contract.value - (contract.paidAmount || 0));

  const { upsertPayment, upsertApproval, currentUser, contracts, payments } = useERP();
  // null = chưa ai sửa: luôn là số trống tiếp theo, kể cả khi người khác vừa lập đề nghị.
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const code = typedCode ?? nextPaymentRequestCode(company.id, nextBatch, contracts, payments);
  const savingRef = useRef(false);
  // id của lần lập, giữ tới khi lưu xong: lần gửi trước có tới máy chủ muộn thì vẫn là cùng một đề nghị.
  const attemptIdRef = useRef<string | null>(null);
  const [savedNotice, setSavedNotice] = useState('');
  const [formError, setFormError] = useState('');
  // Lần lập báo lỗi mà chưa chắc đã lưu: form khóa, gửi lại đúng đề nghị này hoặc đọc máy chủ để biết kết quả.
  const [unconfirmed, setUnconfirmed] = useState<{ pr: ContractPaymentRequest; message: string } | null>(null);
  const [date, setDate] = useState(vietnamDate());
  const [dueDate, setDueDate] = useState(todayVi());
  const [milestoneName, setMilestoneName] = useState(
    `Đề nghị thanh toán Đợt ${nextBatch} theo tiến độ Hợp đồng số ${contract.code}`
  );
  // null = chưa ai sửa: gợi ý phần còn nợ trừ các đề nghị đang chờ thu.
  const [typedAmount, setTypedAmount] = useState<number | null>(null);
  const requestedAmount = typedAmount ?? remainingToRequest(contract);
  const [supportingDocs, setSupportingDocs] = useState(
    `Hợp đồng kinh tế số ${contract.code}; Biên bản nghiệm thu bàn giao thiết bị; Hóa đơn GTGT điện tử.`
  );
  const [saving, setSaving] = useState(false);
  const locked = saving || Boolean(unconfirmed);

  if (!isOpen) return null;

  const autoWords = numberToVietnameseWords(requestedAmount);

  /**
   * Phiếu thu chờ xác nhận và tờ trình duyệt của một đề nghị đã lưu. Chạy lại không sinh phiếu thứ hai.
   * Đề nghị đã có phiếu được xác nhận thì trả về câu báo và không trình duyệt nữa.
   */
  const finishRequest = async (pr: ContractPaymentRequest): Promise<string> => {
    const linkedReceipt: ERPPayment = {
      id: `pay-${pr.id}`,
      code: `PT-${pr.code}`.slice(0, 64),
      date: pr.date,
      dueDate: pr.dueDate,
      contractId: contract.id,
      contractCode: contract.code,
      customerId: contract.customerId,
      partnerName: contract.partnerName,
      amount: pr.requestedAmount,
      method: 'Chuyển khoản Ngân hàng',
      milestone: pr.milestoneName,
      paymentRequestId: pr.id,
      paymentRequestCode: pr.code,
      note: `Phiếu thu gắn đề nghị ${pr.code} (Chờ Kế toán xác nhận thực thu)`,
      entity: contract.entity,
      status: 'REQUESTED',
      accountingStatus: 'PENDING_ACCOUNTING',
      updatedAt: new Date().toISOString()
    };
    const { warning } = await upsertPayment(linkedReceipt);
    if (warning) return warning;
    await upsertApproval(
      buildApprovalRequest({
        id: `apr-pr-${pr.id}`,
        title: `Trình duyệt đề nghị thanh toán ${pr.code} — ${contract.partnerName}`,
        dept: currentUser?.departmentName || 'Phòng Kinh doanh',
        requester: currentUser?.fullName || 'Kinh doanh MIG',
        requesterUid: currentUser?.id,
        entity: contract.entity,
        sourceType: 'payment_request',
        sourceId: `${contract.id}/${pr.id}`,
        moduleCode: 'KD06'
      })
    );
    return '';
  };

  const whileSaving = async (work: () => Promise<void>) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await work();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  /** Thêm đề nghị vào hợp đồng trên máy chủ (đã có thì dùng bản đó) rồi lập phiếu thu và trình duyệt. Chạy lại không sinh bản thứ hai. */
  const saveRequest = async (draft: ContractPaymentRequest, retry: boolean) => {
    let pr = draft;
    let onContract = false;
    try {
      const appended = await appendPaymentRequest(contract.id, draft);
      pr = appended.request;
      onContract = true;
      const warning = await finishRequest(pr);
      // Cổng ký công khai đọc bản chụp hợp đồng, nên phải chụp lại sau khi thêm đề nghị.
      const refreshed = await refreshContractLink(contract.id);
      const replaced =
        pr.code !== draft.code || pr.requestedAmount !== draft.requestedAmount || pr.dueDate !== draft.dueDate || pr.milestoneName !== draft.milestoneName;
      setSavedNotice(
        [
          replaced
            ? `Lần trước đã lưu đề nghị ${pr.code}, ${pr.requestedAmount.toLocaleString('vi-VN')} đ. Nội dung vừa sửa chưa được lưu. Hãy kiểm tra đề nghị đang mở bên dưới.`
            : '',
          warning,
          refreshed ? '' : 'Liên kết ký gửi khách chưa có đề nghị này. Chưa gửi liên kết, hãy gửi bản in.'
        ].filter(Boolean).join(' ')
      );
      attemptIdRef.current = null;
      setUnconfirmed(null);
      setTypedCode(null);
      setTypedAmount(null);
      setSelectedPR(pr);
      setIsCreating(false);
    } catch (error) {
      const message = receiptErrorMessage(error);
      // Chỉ mở khóa khi chắc chắn chưa có gì được ghi: đề nghị đã nằm trên hợp đồng thì phải làm nốt.
      if (!retry && !onContract && isCertainlyNotSaved(error)) setFormError(message);
      else setUnconfirmed({ pr, message: onContract ? `Đề nghị ${pr.code} đã lưu, phiếu thu hoặc tờ trình chưa xong. ${message}` : message });
    }
  };

  const checkRequest = async (pr: ContractPaymentRequest) => {
    let onContract: boolean;
    try {
      onContract = await paymentRequestIsSaved(contract.id, pr.id);
    } catch {
      setUnconfirmed({ pr, message: 'Chưa đọc được máy chủ để kiểm tra.' });
      return;
    }
    if (onContract) return saveRequest(pr, true);
    setUnconfirmed(null);
    setTypedCode(pr.code);
    setFormError('Máy chủ chưa lưu đề nghị này. Có thể sửa rồi lập lại.');
  };

  const handleCreatePR = async (e: React.FormEvent) => {
    e.preventDefault();
    if (locked) return;
    setFormError('');
    if (!(Number(requestedAmount) > 0)) {
      setFormError('Nhập số tiền đề nghị thanh toán lớn hơn 0.');
      return;
    }
    const requestCode = code.trim();
    const owner = paymentRequestCodeOwner(requestCode, '', contracts, payments);
    if (owner) {
      setFormError(`Số ${requestCode} đã dùng ở hợp đồng ${owner}. Hãy chọn số khác.`);
      return;
    }
    const newPR: ContractPaymentRequest = {
      id: (attemptIdRef.current ??= newAttemptId('pr')),
      code: requestCode,
      batchNumber: nextBatch,
      date,
      dueDate,
      milestoneName,
      requestedAmount: Number(requestedAmount) || 0,
      amountInWords: numberToVietnameseWords(Number(requestedAmount) || 0),
      supportingDocs,
      bankAccountInfo: `${company.bankAccount} - ${company.bankName} (${company.bankBranch})`,
      status: 'PENDING',
      partyBSignature: representativeSignature(contract.entity)
    };
    // Giữ số vừa gửi trên form: hợp đồng đang mở có thể nhận ngay đề nghị này và đổi số gợi ý.
    setTypedAmount(newPR.requestedAmount);
    await whileSaving(() => saveRequest(newPR, false));
  };

  const handleCopyLink = async (pr: ContractPaymentRequest) => {
    if (!(await copyContractLink(contract, getPublicSigningUrl('paymentRequest', contract.id, pr.id)))) return;
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 3000);
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                Giấy Đề Nghị Thanh Toán • {contract.code}
              </h3>
              <p className="text-xs text-slate-400">
                Đối tác: {contract.partnerName} • Đã lập {list.length} đợt đề nghị thanh toán
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const n = list.length + 1;
                setTypedCode(null);
                setTypedAmount(null);
                setFormError('');
                setSavedNotice('');
                setMilestoneName(`Đề nghị thanh toán Đợt ${n} theo Hợp đồng số ${contract.code}`);
                setIsCreating(true);
              }}
              disabled={locked}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> + Tạo Đợt Đề Nghị Thanh Toán Mới
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left list */}
          <div className="lg:col-span-4 space-y-3 border-r border-slate-200 pr-0 lg:pr-4">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Giá trị Hợp đồng:</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {contract.value.toLocaleString('vi-VN')} đ
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Đã thu thực tế:</span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {(contract.paidAmount || 0).toLocaleString('vi-VN')} đ
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-700 font-semibold">Còn phải thu:</span>
                <span className="font-mono font-bold text-red-600 tabular-nums">
                  {remainingDebt.toLocaleString('vi-VN')} đ
                </span>
              </div>
            </div>

            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider pt-2">
              Danh sách Đợt Đề nghị ({list.length})
            </div>

            {list.length === 0 ? (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                Chưa có giấy đề nghị thanh toán nào.
              </div>
            ) : (
              <div className="space-y-2.5">
                {list.map((pr) => (
                  <div
                    key={pr.id}
                    onClick={() => {
                      if (locked) return;
                      setSavedNotice('');
                      setSelectedPR(pr);
                      setIsCreating(false);
                    }}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-colors text-xs ${
                      !isCreating && selectedPR?.id === pr.id
                        ? 'bg-amber-50/90 border-amber-500 shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-blue-700">{pr.code}</span>
                      <span className="text-[11px] font-semibold text-slate-600">
                        Đợt {pr.batchNumber} • Hạn: {pr.dueDate}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 mt-1 line-clamp-2">{pr.milestoneName}</div>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-amber-700 tabular-nums">
                        {pr.requestedAmount.toLocaleString('vi-VN')} đ
                      </span>
                      <span className="text-slate-600 font-medium">
                        {pr.status === 'PAID' ? '✓ Đã thanh toán' : 'Chờ thanh toán'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Form or Preview */}
          <div className="lg:col-span-8">
            {isCreating ? (
              <form onSubmit={handleCreatePR} className="space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200 text-xs">
                <fieldset disabled={locked} className="space-y-4">
                <h4 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">
                  Lập Giấy Đề Nghị Thanh Toán Đợt {unconfirmed?.pr.batchNumber ?? nextBatch}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số chứng từ ĐNTT:</label>
                    <input
                      type="text"
                      required
                      value={unconfirmed?.pr.code ?? code}
                      onChange={(e) => setTypedCode(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ngày lập:</label>
                    <input
                      type="text"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Hạn thanh toán:</label>
                    <input
                      type="text"
                      required
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nội dung đợt đề nghị thanh toán:</label>
                  <input
                    type="text"
                    required
                    value={milestoneName}
                    onChange={(e) => setMilestoneName(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="p-4 bg-white rounded-xl border border-amber-300 space-y-2">
                  <label className="block font-bold text-slate-900">
                    Số tiền đề nghị thanh toán (VNĐ):
                  </label>
                  <input
                    type="number"
                    required
                    value={requestedAmount}
                    onChange={(e) => setTypedAmount(Number(e.target.value))}
                    className="w-full p-2.5 bg-amber-50/50 border border-amber-400 rounded-lg font-mono font-black text-base text-slate-900"
                  />
                  <div className="text-xs text-emerald-800 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200">
                    <strong>Tự động đọc thành chữ tiếng Việt:</strong> <em>{autoWords}</em>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hồ sơ chứng từ kèm theo:</label>
                  <textarea
                    rows={2}
                    value={supportingDocs}
                    onChange={(e) => setSupportingDocs(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 text-[11px] text-blue-900">
                  <strong>Tài khoản thụ hưởng tự động từ Cấu hình Pháp nhân ({company.id}):</strong> {company.upperName} • STK: <strong>{company.bankAccount}</strong> tại {company.bankName} ({company.bankBranch})
                </div>

                <RepresentativeNotice entity={contract.entity} />
                {formError && (
                  <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-800">{formError}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                  {list.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsCreating(false)}
                      className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-semibold"
                    >
                      Hủy
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold shadow-xs"
                  >
                    {saving ? 'Đang lưu...' : 'Phát Hành Giấy Đề Nghị Thanh Toán'}
                  </button>
                </div>
                </fieldset>
                {unconfirmed && (
                  <UnconfirmedSaveNotice
                    message={unconfirmed.message}
                    busy={saving}
                    onRetry={() => void whileSaving(() => saveRequest(unconfirmed.pr, true))}
                    onCheck={() => void whileSaving(() => checkRequest(unconfirmed.pr))}
                  />
                )}
              </form>
            ) : selectedPR ? (
              <div className="space-y-4">
                {savedNotice && (
                  <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">{savedNotice}</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-3 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onOpenOnlineSigning('paymentRequest', contract.id, selectedPR.id)}
                      className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Mở Cổng Ký Số 2 Bên
                    </button>
                    <button
                      onClick={() => handleCopyLink(selectedPR)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5 text-blue-600" />
                      {copiedLink ? 'Đã sao chép liên kết!' : 'Sao chép liên kết ký trực tuyến'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => printPaymentRequestA4(contract, selectedPR)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" /> In A4
                    </button>
                    <button
                      onClick={() => exportPaymentRequestToWord(contract, selectedPR)}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <FileDown className="w-3.5 h-3.5" /> Xuất Word (.doc)
                    </button>
                  </div>
                </div>

                <div
                  className="bg-white p-6 rounded-xl border border-slate-300 shadow-inner overflow-x-auto text-slate-900"
                  dangerouslySetInnerHTML={{ __html: buildPaymentRequestHtml(contract, selectedPR) }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
};
