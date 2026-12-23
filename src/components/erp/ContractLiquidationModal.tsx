import { Modal } from '../common/Modal';
import React, { useState } from 'react';
import { ERPContract, ContractLiquidation } from '../../types/erp';
import {
  getCompanyProfile,
  numberToVietnameseWords
} from '../../config/company';
import { vietnamDate, vietnamYear } from '../../utils/vietnamYear';
import { hasWrongRepresentative, representativeSignature } from '../../utils/companyRepresentative';
import { RepresentativeNotice } from './RepresentativeNotice';
import { copyContractLink } from '../../lib/signingSnapshotApi';
import {
  printLiquidationA4,
  exportLiquidationToWord,
  buildLiquidationHtml
} from '../../utils/wordExportUtils';
import {
  X,
  Printer,
  FileDown,
  FileCheck2,
  Copy,
  ExternalLink,
  Save,
  Edit3
} from 'lucide-react';

interface ContractLiquidationModalProps {
  isOpen: boolean;
  onClose: () => void;
  contract: ERPContract;
  onSaveContract: (updated: ERPContract) => Promise<void>;
  onOpenOnlineSigning: (type: 'liquidation', contractId: string, subId?: string) => void;
  getPublicSigningUrl: (type: 'liquidation', contractId: string, subId?: string) => string;
}

export const ContractLiquidationModal: React.FC<ContractLiquidationModalProps> = ({
  isOpen,
  onClose,
  contract,
  onSaveContract,
  onOpenOnlineSigning,
  getPublicSigningUrl
}) => {
  const company = getCompanyProfile(contract.entity);
  const existing = contract.liquidation;
  const annexAdj = (contract.annexes || []).reduce((sum, a) => sum + (a.adjustmentAmount || 0), 0);
  const finalVal = contract.value;
  const paidVal = contract.paidAmount || 0;
  const remainVal = Math.max(0, finalVal - paidVal);

  const [isEditing, setIsEditing] = useState(!existing);
  const [copiedLink, setCopiedLink] = useState(false);

  const [code, setCode] = useState(existing?.code || `BBTL-${vietnamYear()}/${contract.code.split('/').pop() || company.id}`);
  const [date, setDate] = useState(existing?.date || vietnamDate());
  const [paidAmount, setPaidAmount] = useState<number>(existing?.paidAmount ?? paidVal);
  const [paymentTerms, setPaymentTerms] = useState(
    existing?.paymentTerms ||
      (remainVal > 0
        ? `Bên A (${contract.partnerName}) cam kết thanh toán dứt điểm số tiền công nợ còn lại là ${remainVal.toLocaleString('vi-VN')} VNĐ vào tài khoản của Bên B (${company.upperName}) trong vòng 10 ngày làm việc kể từ ngày ký Biên bản thanh lý hợp đồng này.`
        : `Bên A (${contract.partnerName}) đã thanh toán đầy đủ 100% giá trị hợp đồng cho Bên B (${company.upperName}). Công nợ còn lại bằng 0 VNĐ.`)
  );
  const [qualityEvaluation, setQualityEvaluation] = useState(
    existing?.qualityEvaluation ||
      `Hai bên xác nhận Bên B (${company.name}) đã hoàn thành bàn giao đầy đủ 100% khối lượng thiết bị và dịch vụ kỹ thuật theo đúng Hợp đồng số ${contract.code}, đạt tiêu chuẩn chất lượng OQC và quy chuẩn QCVN.`
  );
  const [warrantyCommitment, setWarrantyCommitment] = useState(
    existing?.warrantyCommitment ||
      `Bên B tiếp tục thực hiện đầy đủ nghĩa vụ bảo hành kỹ thuật ${contract.warrantyMonths || 24} tháng theo số Serial điện tử và cam kết SLA phản hồi <= 02 giờ.`
  );
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const computedRemaining = Math.max(0, finalVal - (Number(paidAmount) || 0));

  const currentLiquidation: ContractLiquidation = {
    id: existing?.id || `liq-${contract.id}`,
    code,
    date,
    totalContractValue: finalVal - annexAdj,
    totalAnnexAdjustment: annexAdj,
    finalContractValue: finalVal,
    paidAmount: Number(paidAmount) || 0,
    remainingAmount: computedRemaining,
    paymentTerms,
    qualityEvaluation,
    warrantyCommitment,
    status: computedRemaining === 0 ? 'LIQUIDATED' : 'DRAFT',
    partyASignature: existing?.partyASignature,
    partyBSignature: existing?.partyBSignature || representativeSignature(contract.entity)
  };

  const handleSaveLiquidation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updatedContract: ERPContract = {
        ...contract,
        paidAmount: Number(paidAmount) || 0,
        status: computedRemaining === 0 ? 'liquidated' : contract.status,
        // Lưu lại = lập lại: bỏ chữ ký ghi nhầm người đại diện của MIG trên giấy MVN/MSG.
        liquidation: hasWrongRepresentative(contract.entity, currentLiquidation.partyBSignature)
          ? {
              ...currentLiquidation,
              // Hợp đồng được ghi gộp nên phải ghi null; bỏ trống thì chữ ký cũ vẫn còn trên máy chủ.
              partyBSignature: representativeSignature(contract.entity) ?? (null as unknown as undefined)
            }
          : currentLiquidation,
        updatedAt: new Date().toISOString()
      };
      await onSaveContract(updatedContract);
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopySigningLink = async () => {
    if (!(await copyContractLink(contract, getPublicSigningUrl('liquidation', contract.id, currentLiquidation.id)))) return;
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 3000);
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                Biên Bản Thanh Lý Hợp Đồng Kinh Tế • {contract.code}
              </h3>
              <p className="text-xs text-slate-400">
                Đối soát Giá trị hợp đồng - Đã thu - Công nợ còn lại & Điều khoản thanh toán
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsEditing(!isEditing)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {isEditing ? 'Xem Bản In A4' : 'Chỉnh Sửa Điều Khoản'}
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
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Reconciliation Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
              <div className="text-[11px] font-bold text-slate-500 uppercase">1. Tổng Giá Trị Quyết Toán</div>
              <div className="text-xl font-black text-slate-900 font-mono mt-1 tabular-nums">
                {finalVal.toLocaleString('vi-VN')} đ
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Hợp đồng {contract.code}</div>
            </div>
            <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200">
              <div className="text-[11px] font-bold text-emerald-700 uppercase">2. Số Tiền Đã Thu (Paid)</div>
              <div className="text-xl font-black text-emerald-700 font-mono mt-1 tabular-nums">
                {(Number(paidAmount) || 0).toLocaleString('vi-VN')} đ
              </div>
              <div className="text-[11px] text-emerald-600 mt-0.5">Đã đối chiếu phiếu thu</div>
            </div>
            <div className="p-4 bg-red-50/70 rounded-xl border border-red-200">
              <div className="text-[11px] font-bold text-red-700 uppercase">3. Công Nợ Còn Phải Thanh Toán</div>
              <div className="text-xl font-black text-red-600 font-mono mt-1 tabular-nums">
                {computedRemaining.toLocaleString('vi-VN')} đ
              </div>
              <div className="text-[11px] text-red-600 mt-0.5 truncate">
                {numberToVietnameseWords(computedRemaining)}
              </div>
            </div>
          </div>

          {isEditing ? (
            <form onSubmit={handleSaveLiquidation} className="space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số Biên bản Thanh lý:</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày lập Thanh lý:</label>
                  <input
                    type="text"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số tiền Bên A đã thanh toán (VNĐ):</label>
                  <input
                    type="number"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(Number(e.target.value))}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Điều khoản thanh toán công nợ còn lại (Payment Terms):
                </label>
                <textarea
                  rows={3}
                  required
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Đánh giá kết quả thực hiện khối lượng & chất lượng:
                </label>
                <textarea
                  rows={2}
                  required
                  value={qualityEvaluation}
                  onChange={(e) => setQualityEvaluation(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Cam kết bảo hành kỹ thuật sau thanh lý:
                </label>
                <textarea
                  rows={2}
                  required
                  value={warrantyCommitment}
                  onChange={(e) => setWarrantyCommitment(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <RepresentativeNotice entity={contract.entity} />

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Đang lưu Firestore...' : 'Lưu Biên Bản Thanh Lý & Xem Bản In A4'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-3 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onOpenOnlineSigning('liquidation', contract.id, currentLiquidation.id)}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Mở Cổng Ký Số 2 Bên
                  </button>
                  <button
                    onClick={handleCopySigningLink}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5 text-blue-600" />
                    {copiedLink ? 'Đã sao chép Link ký!' : 'Copy Link Ký Thanh Lý Online'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => printLiquidationA4(contract, currentLiquidation)}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> In A4
                  </button>
                  <button
                    onClick={() => exportLiquidationToWord(contract, currentLiquidation)}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Xuất Word (.doc)
                  </button>
                </div>
              </div>

              <div
                className="bg-white p-6 rounded-xl border border-slate-300 shadow-inner overflow-x-auto text-slate-900"
                dangerouslySetInnerHTML={{ __html: buildLiquidationHtml(contract, currentLiquidation) }}
              />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
