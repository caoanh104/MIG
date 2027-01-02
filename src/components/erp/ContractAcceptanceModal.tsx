import { Modal } from '../common/Modal';
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { vietnamDate, vietnamYear } from '../../utils/vietnamYear';
import { acceptanceCodeOwner, nextAcceptanceCode } from '../../utils/seriesCode';
import { buildApprovalRequest } from '../../utils/approvals';
import { ERPContract, ContractAcceptance } from '../../types/erp';
import { getCompanyProfile } from '../../config/company';
import { representativeSignature } from '../../utils/companyRepresentative';
import { acceptedSoFar, remainingToAccept } from '../../utils/paperDefaults';
import { RepresentativeNotice } from './RepresentativeNotice';
import { copyContractLink } from '../../lib/signingSnapshotApi';
import {
  printAcceptanceA4,
  exportAcceptanceToWord,
  buildAcceptanceHtml
} from '../../utils/wordExportUtils';
import {
  X,
  Plus,
  Printer,
  FileDown,
  ClipboardCheck,
  Share2,
  CheckCircle2,
  Copy,
  ExternalLink
} from 'lucide-react';

interface ContractAcceptanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  contract: ERPContract;
  onSaveContract: (updated: ERPContract) => Promise<void>;
  onOpenOnlineSigning: (type: 'acceptance' | 'handover', contractId: string, subId: string) => void;
  getPublicSigningUrl: (type: 'acceptance' | 'handover', contractId: string, subId: string) => string;
}

export const ContractAcceptanceModal: React.FC<ContractAcceptanceModalProps> = ({
  isOpen,
  onClose,
  contract,
  onSaveContract,
  onOpenOnlineSigning,
  getPublicSigningUrl
}) => {
  const company = getCompanyProfile(contract.entity);
  const list = contract.acceptances || [];
  const [selectedDoc, setSelectedDoc] = useState<ContractAcceptance | null>(list[0] || null);
  const [isCreating, setIsCreating] = useState(list.length === 0);
  const [copiedLink, setCopiedLink] = useState(false);

  const nextBatch = list.length + 1;
  const [docType, setDocType] = useState<'ACCEPTANCE' | 'HANDOVER'>('ACCEPTANCE');
  // null = chưa ai sửa: luôn là số trống tiếp theo của pháp nhân, tính trên mọi hợp đồng.
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const [codeError, setCodeError] = useState('');
  const [date, setDate] = useState(vietnamDate());
  const [title, setTitle] = useState(`Biên bản Nghiệm thu Kỹ thuật & Bàn giao Đợt ${nextBatch}`);
  const [location, setLocation] = useState(contract.deliveryLocation || contract.partnerAddress);
  const [itemName, setItemName] = useState(contract.description);
  const [contractQty, setContractQty] = useState<number>(contract.items[0]?.quantity || 100);
  const [acceptedQty, setAcceptedQty] = useState<number>(contract.items[0]?.quantity || 100);
  // Để trống: dải serial điền sẵn giống nhau ở mọi hợp đồng từng làm phiếu bảo hành tra ra khách khác.
  const [serialRange, setSerialRange] = useState('');
  // null = chưa ai sửa: gợi ý phần chưa nghiệm thu của hợp đồng.
  const [typedValue, setTypedValue] = useState<number | null>(null);
  const acceptedValue = typedValue ?? remainingToAccept(contract, docType);
  const overAccepted = acceptedSoFar(contract, docType) + acceptedValue > contract.value;
  const [notes, setNotes] = useState(
    `Thiết bị mới 100%, đã vượt qua 11 công đoạn kiểm định FCT/OQC của ${company.id} và kích hoạt bảo hành điện tử theo mã Serial.`
  );
  const [saving, setSaving] = useState(false);
  const { canSignSeal, currentUser, upsertApproval, contracts } = useERP();
  // Hợp đồng đang mở có thể mới hơn bản trong danh sách chung.
  const knownContracts = [...contracts.filter((item) => item.id !== contract.id), contract];
  const code = typedCode ?? nextAcceptanceCode(docType, company.id, knownContracts);

  if (!isOpen) return null;

  const signLabel = (acc: ContractAcceptance) => {
    const partyA = Boolean(acc.partyASignature?.signed);
    const partyB = Boolean(acc.partyBSignature?.signed);
    if (partyA && partyB) return 'Đã hoàn tất 2 bên';
    if (partyB && !partyA) return 'Bên B đã ký — chờ khách hàng ký';
    if (partyA && !partyB) return 'Khách hàng đã ký — chờ TGĐ ký';
    return 'Chưa ký — đã trình ký';
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const docCode = code.trim();
    const owner = acceptanceCodeOwner(docCode, '', knownContracts);
    if (owner) {
      setCodeError(`Số ${docCode} đã dùng ở hợp đồng ${owner}. Hãy chọn số khác.`);
      return;
    }
    setCodeError('');
    setSaving(true);
    try {
      const newAcc: ContractAcceptance = {
        id: `acc-${Date.now()}`,
        code: docCode,
        type: docType,
        batchNumber: nextBatch,
        date,
        title,
        location,
        items: [
          {
            id: `item-${Date.now()}`,
            name: itemName,
            unit: contract.items[0]?.unit || 'Bộ',
            contractQty: Number(contractQty) || 1,
            acceptedQty: Number(acceptedQty) || 1,
            serialRange,
            qualityResult: 'Đạt 100% chuẩn OQC & QCVN'
          }
        ],
        acceptedValue: Number(acceptedValue) || 0,
        notes,
        status: 'PENDING',
        approvalStatus: 'PENDING',
        partyBSignature: canSignSeal ? representativeSignature(contract.entity) : undefined
      };

      const updatedContract: ERPContract = {
        ...contract,
        acceptances: [...list, newAcc],
        updatedAt: new Date().toISOString()
      };

      await onSaveContract(updatedContract);
      await upsertApproval(
        buildApprovalRequest({
          id: `apr-acc-${newAcc.id}`,
          title: `Trình ký ${newAcc.code} — ${contract.partnerName}`,
          dept: currentUser?.departmentName || 'Phòng Kinh doanh',
          requester: currentUser?.fullName || 'Kinh doanh MIG',
          requesterUid: currentUser?.id,
          entity: contract.entity,
          sourceType: 'acceptance',
          sourceId: `${contract.id}/${newAcc.id}`,
          moduleCode: 'KD06'
        })
      );
      setSelectedDoc(newAcc);
      setIsCreating(false);
      setTypedCode(null);
      setTypedValue(null);
      setSerialRange('');
    } finally {
      setSaving(false);
    }
  };

  const handleCopySigningLink = async (doc: ContractAcceptance) => {
    const typeKey = doc.type === 'HANDOVER' ? 'handover' : 'acceptance';
    if (!(await copyContractLink(contract, getPublicSigningUrl(typeKey, contract.id, doc.id), doc))) return;
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 3000);
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                Biên Bản Nghiệm Thu & Bàn Giao Thiết Bị • {contract.code}
              </h3>
              <p className="text-xs text-slate-400">
                Đối tác: {contract.partnerName} • Đã lập {list.length} đợt biên bản
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const n = list.length + 1;
                setDocType('ACCEPTANCE');
                setTypedCode(null);
                setCodeError('');
                setTitle(`Biên bản Nghiệm thu Kỹ thuật & Khối lượng Đợt ${n}`);
                setIsCreating(true);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> + Tạo Đợt Nghiệm Thu / Bàn Giao Mới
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
          {/* Left column: Batch list */}
          <div className="lg:col-span-4 space-y-3 border-r border-slate-200 pr-0 lg:pr-4">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Danh sách các đợt đã lập ({list.length})
            </div>

            {list.length === 0 ? (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                Chưa có biên bản nghiệm thu hoặc bàn giao nào. Hãy bấm "+ Tạo Đợt Nghiệm Thu / Bàn Giao Mới".
              </div>
            ) : (
              <div className="space-y-2.5">
                {list.map((acc) => (
                  <div
                    key={acc.id}
                    onClick={() => {
                      setSelectedDoc(acc);
                      setIsCreating(false);
                    }}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-colors text-xs ${
                      !isCreating && selectedDoc?.id === acc.id
                        ? 'bg-emerald-50/90 border-emerald-500 shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-blue-700">{acc.code}</span>
                      <span className="text-[11px] font-semibold text-slate-600">
                        {acc.type === 'HANDOVER' ? 'Bàn giao' : 'Nghiệm thu'} • Đợt {acc.batchNumber}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 mt-1 line-clamp-2">{acc.title}</div>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        {acc.acceptedValue.toLocaleString('vi-VN')} đ
                      </span>
                      <span className="text-slate-500">{signLabel(acc)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right column: Create form or Document preview */}
          <div className="lg:col-span-8">
            {isCreating ? (
              <form onSubmit={handleCreateBatch} className="space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200 text-xs">
                <h4 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">
                  Lập Biên Bản Nghiệm Thu / Biên Bản Bàn Giao Đợt {nextBatch}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Loại Biên bản:</label>
                    <select
                      value={docType}
                      onChange={(e) => {
                        const val = e.target.value as 'ACCEPTANCE' | 'HANDOVER';
                        setDocType(val);
                        setTypedCode(null);
                        setCodeError('');
                        setTitle(
                          val === 'HANDOVER'
                            ? `Biên bản Bàn giao Thiết bị & Hồ sơ Bảo hành Đợt ${nextBatch}`
                            : `Biên bản Nghiệm thu Kỹ thuật & Khối lượng Đợt ${nextBatch}`
                        );
                      }}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-bold"
                    >
                      <option value="ACCEPTANCE">Biên bản Nghiệm thu (BBNT)</option>
                      <option value="HANDOVER">Biên bản Bàn giao (BBBG)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số hiệu Biên bản:</label>
                    <input
                      type="text"
                      required
                      value={code}
                      onChange={(e) => {
                        setTypedCode(e.target.value);
                        setCodeError('');
                      }}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                    />
                    {codeError && <p role="alert" className="mt-1 font-semibold text-rose-700">{codeError}</p>}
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Tiêu đề Biên bản:</label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Địa điểm nghiệm thu / bàn giao:</label>
                    <input
                      type="text"
                      required
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-3">
                  <div className="font-bold text-slate-800">Chi tiết Hạng mục & Dải Serial Thiết bị Đợt này</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-slate-600 mb-1">Tên thiết bị / hạng mục:</label>
                      <input
                        type="text"
                        required
                        value={itemName}
                        onChange={(e) => setItemName(e.target.value)}
                        className="w-full p-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Dải số Serial / Mã lô:</label>
                      <input
                        type="text"
                        required
                        value={serialRange}
                        onChange={(e) => setSerialRange(e.target.value)}
                        placeholder={`VD: MIG-SN-${vietnamYear()}-0001 → MIG-SN-${vietnamYear()}-0050, hoặc ghi: không có serial`}
                        className="w-full p-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-600 mb-1">SL theo Hợp đồng:</label>
                      <input
                        type="number"
                        value={contractQty}
                        onChange={(e) => setContractQty(Number(e.target.value))}
                        className="w-full p-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">SL Nghiệm thu / Bàn giao đợt này:</label>
                      <input
                        type="number"
                        value={acceptedQty}
                        onChange={(e) => setAcceptedQty(Number(e.target.value))}
                        className="w-full p-2 border border-slate-300 rounded-lg font-mono font-bold text-emerald-700"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Giá trị nghiệm thu đợt này (VNĐ):</label>
                      <input
                        type="number"
                        value={acceptedValue}
                        onChange={(e) => setTypedValue(Number(e.target.value))}
                        className="w-full p-2 border border-slate-300 rounded-lg font-mono font-bold text-blue-700"
                      />
                      {overAccepted && (
                        <p role="alert" className="mt-1 font-semibold text-amber-800">
                          Cộng các đợt đã lập thì vượt giá trị hợp đồng. Kiểm tra lại số tiền đợt này.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ghi chú kết luận kỹ thuật:</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <RepresentativeNotice entity={contract.entity} />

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
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold shadow-xs"
                  >
                    {saving
                      ? 'Đang lưu...'
                      : canSignSeal && !company.representativeConfirmed
                      ? 'Lưu, chưa ký Bên B'
                      : canSignSeal
                      ? 'Phát hành và ký số Bên B (TGĐ)'
                      : 'Lưu chưa ký và trình TGĐ ký'}
                  </button>
                </div>
              </form>
            ) : selectedDoc ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-3 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        onOpenOnlineSigning(
                          selectedDoc.type === 'HANDOVER' ? 'handover' : 'acceptance',
                          contract.id,
                          selectedDoc.id
                        )
                      }
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Mở Cổng Ký Số 2 Bên
                    </button>
                    <button
                      onClick={() => handleCopySigningLink(selectedDoc)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5 text-blue-600" />
                      {copiedLink ? 'Đã sao chép liên kết ký!' : 'Sao chép liên kết ký trực tuyến'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => printAcceptanceA4(contract, selectedDoc)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" /> In A4
                    </button>
                    <button
                      onClick={() => exportAcceptanceToWord(contract, selectedDoc)}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <FileDown className="w-3.5 h-3.5" /> Xuất Word (.doc)
                    </button>
                  </div>
                </div>

                <div
                  className="bg-white p-6 rounded-xl border border-slate-300 shadow-inner overflow-x-auto text-slate-900"
                  dangerouslySetInnerHTML={{ __html: buildAcceptanceHtml(contract, selectedDoc) }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
};
