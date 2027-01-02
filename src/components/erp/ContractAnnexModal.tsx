import { Modal } from '../common/Modal';
import React, { useState } from 'react';
import { ERPContract, ContractAnnex } from '../../types/erp';
import { endOfYear, vietnamDate } from '../../utils/vietnamYear';
import { CONTRACT_REAPPROVAL_NOTE, contractTermsLocked } from '../../utils/contractApprovalLock';
import { representativeSignature } from '../../utils/companyRepresentative';
import { RepresentativeNotice } from './RepresentativeNotice';
import { printAnnexA4, exportAnnexToWord, buildAnnexHtml } from '../../utils/wordExportUtils';
import {
  X,
  Plus,
  Printer,
  FileDown,
  FilePlus2,
  CheckCircle2,
  Calendar,
  Eye
} from 'lucide-react';

interface ContractAnnexModalProps {
  isOpen: boolean;
  onClose: () => void;
  contract: ERPContract;
  onSaveContract: (updated: ERPContract) => Promise<void>;
}

export const ContractAnnexModal: React.FC<ContractAnnexModalProps> = ({
  isOpen,
  onClose,
  contract,
  onSaveContract
}) => {
  const [selectedAnnex, setSelectedAnnex] = useState<ContractAnnex | null>(
    contract.annexes[0] || null
  );
  const [isCreating, setIsCreating] = useState(contract.annexes.length === 0);

  const nextNum = contract.annexes.length + 1;
  const [code, setCode] = useState(`PL0${nextNum}/${contract.code}`);
  const [signDate, setSignDate] = useState(vietnamDate());
  const [title, setTitle] = useState('Bổ sung khối lượng thiết bị & hiệu chỉnh tiến độ bàn giao');
  const [contentSummary, setContentSummary] = useState(
    'Hai bên thống nhất bổ sung cấu hình kỹ thuật và điều chỉnh tiến độ bàn giao lô thiết bị theo thực tế triển khai hiện trường.'
  );
  const [adjustmentAmount, setAdjustmentAmount] = useState<number>(0);
  const [newDeliveryDate, setNewDeliveryDate] = useState(() => endOfYear());
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleCreateAnnex = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const partyBSignature = representativeSignature(contract.entity);
      const newAnnex: ContractAnnex = {
        id: `anx-${Date.now()}`,
        code,
        signDate,
        title,
        contentSummary,
        adjustmentAmount: Number(adjustmentAmount) || 0,
        newDeliveryDate,
        items: [],
        status: partyBSignature ? 'SIGNED' : 'DRAFT',
        partyBSignature
      };

      const updatedContract: ERPContract = {
        ...contract,
        value: contract.value + newAnnex.adjustmentAmount,
        annexes: [...(contract.annexes || []), newAnnex],
        updatedAt: new Date().toISOString()
      };

      await onSaveContract(updatedContract);
      setSelectedAnnex(newAnnex);
      setIsCreating(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <FilePlus2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                Quản Lý Phụ Lục Hợp Đồng • {contract.code}
              </h3>
              <p className="text-xs text-slate-400">
                Đối tác: {contract.partnerName} ({contract.annexes.length} phụ lục đã lập)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const n = contract.annexes.length + 1;
                setCode(`PL0${n}/${contract.code}`);
                setIsCreating(true);
              }}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Lập Phụ Lục Mới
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
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Danh sách Phụ lục ({contract.annexes.length})
            </div>

            {contract.annexes.length === 0 ? (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                Chưa có phụ lục nào cho hợp đồng này. Hãy nhấn "Lập Phụ Lục Mới".
              </div>
            ) : (
              <div className="space-y-2">
                {contract.annexes.map((anx) => (
                  <div
                    key={anx.id}
                    onClick={() => {
                      setSelectedAnnex(anx);
                      setIsCreating(false);
                    }}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-colors text-xs ${
                      !isCreating && selectedAnnex?.id === anx.id
                        ? 'bg-blue-50/90 border-blue-500 shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono font-bold text-blue-700">
                      <span>{anx.code}</span>
                      <span className="text-[11px] text-slate-500">{anx.signDate}</span>
                    </div>
                    <div className="font-semibold text-slate-900 mt-1 line-clamp-2">{anx.title}</div>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold text-slate-700">
                        Đ/c: {anx.adjustmentAmount >= 0 ? '+' : ''}
                        {anx.adjustmentAmount.toLocaleString('vi-VN')} đ
                      </span>
                      {anx.status === 'DRAFT' ? (
                        <span className="text-amber-700 font-semibold">Chưa ký</span>
                      ) : (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Đã ký
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Form or Preview */}
          <div className="lg:col-span-8">
            {isCreating ? (
              <form onSubmit={handleCreateAnnex} className="space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200 text-xs">
                <h4 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">
                  Soạn Thảo Phụ Lục Hợp Đồng Mới
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số Phụ lục:</label>
                    <input
                      type="text"
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ngày ký Phụ lục:</label>
                    <input
                      type="text"
                      required
                      value={signDate}
                      onChange={(e) => setSignDate(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tiêu đề Phụ lục:</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nội dung điều chỉnh / bổ sung chi tiết:</label>
                  <textarea
                    rows={4}
                    required
                    value={contentSummary}
                    onChange={(e) => setContentSummary(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Giá trị điều chỉnh (+ tăng / - giảm VNĐ):
                    </label>
                    <input
                      type="number"
                      value={adjustmentAmount}
                      onChange={(e) => setAdjustmentAmount(Number(e.target.value))}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                    />
                    {contractTermsLocked(contract) && adjustmentAmount !== 0 && (
                      <p role="alert" className="mt-1 text-[11px] font-semibold text-rose-700">
                        Hợp đồng đã ký nên phần mềm chưa lưu được phụ lục có tăng, giảm giá trị. Để 0 nếu chỉ ghi nội dung, tiến độ; phần tiền báo quản trị xử lý.
                      </p>
                    )}
                    {!contractTermsLocked(contract) && contract.approvalStatus === 'APPROVED' && adjustmentAmount !== 0 && (
                      <p role="alert" className="mt-1 text-[11px] font-semibold text-amber-800">{CONTRACT_REAPPROVAL_NOTE}</p>
                    )}
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Mốc thời gian bàn giao mới (nếu có):
                    </label>
                    <input
                      type="text"
                      value={newDeliveryDate}
                      onChange={(e) => setNewDeliveryDate(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <RepresentativeNotice entity={contract.entity} />

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                  {contract.annexes.length > 0 && (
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
                    disabled={saving || (contractTermsLocked(contract) && adjustmentAmount !== 0)}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-xs disabled:opacity-60"
                  >
                    {saving ? 'Đang lưu...' : 'Lưu & Phát Hành Phụ Lục'}
                  </button>
                </div>
              </form>
            ) : selectedAnnex ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-3 rounded-xl border border-slate-200">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-blue-600" /> Bản xem trước chuẩn A4 ({selectedAnnex.code})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => printAnnexA4(contract, selectedAnnex)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" /> In A4 Sạch
                    </button>
                    <button
                      onClick={() => exportAnnexToWord(contract, selectedAnnex)}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <FileDown className="w-3.5 h-3.5" /> Xuất Word (.doc)
                    </button>
                  </div>
                </div>

                <div
                  className="bg-white p-6 rounded-xl border border-slate-300 shadow-inner overflow-x-auto text-slate-900"
                  dangerouslySetInnerHTML={{ __html: buildAnnexHtml(contract, selectedAnnex) }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
};
