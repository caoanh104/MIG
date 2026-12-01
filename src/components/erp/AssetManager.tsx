import { Modal } from '../common/Modal';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { useEffect, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPAsset, AssetAssignmentRecord } from '../../types/erp';
import { LegalEntityId } from '../../types/mig';
import { RD_EQUIPMENT_BY_DEPT } from '../../data/migData';
import { DemoDataBanner } from '../common/DemoDataBanner';
import { COMPANY_CONFIG, generateAutoSignatureDataUrl } from '../../config/company';
import {
  printAssetHandoverA4,
  exportAssetHandoverToWord,
  buildAssetHandoverHtml
} from '../../utils/wordExportUtils';
import { printHtmlDocument } from '../../utils/printUtils';
import { generateQrSvg } from '../../utils/qrCode';
import { buildApprovalRequest } from '../../utils/approvals';
import { recordEntityFor } from '../../utils/dutyRoles';
import {
  QrCode,
  Printer,
  FileDown,
  UserCheck,
  Plus,
  History,
  ExternalLink,
  X,
  Wrench,
  ShieldCheck
} from 'lucide-react';

function ScannableQr({ text, size }: { text: string; size: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let cancelled = false;
    generateQrSvg(text, size)
      .then((markup) => {
        if (!cancelled) setSvg(markup);
      })
      .catch(() => {
        if (!cancelled) setSvg('');
      });
    return () => {
      cancelled = true;
    };
  }, [text, size]);
  if (!svg) {
    return <div style={{ width: size, height: size }} className="bg-slate-100 rounded" />;
  }
  return <div dangerouslySetInnerHTML={{ __html: svg }} />;
}

interface AssetManagerProps {
  selectedEntity: LegalEntityId;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const AssetManager: React.FC<AssetManagerProps> = ({
  selectedEntity,
  onShowToast
}) => {
  const {
    assets,
    userAccounts,
    upsertAsset,
    upsertApproval,
    currentUser,
    canSignSeal,
    openAssetVerification,
    getPublicAssetQrUrl
  } = useERP();

  const [assignModalAsset, setAssignModalAsset] = useState<ERPAsset | null>(null);
  const [historyModalAsset, setHistoryModalAsset] = useState<ERPAsset | null>(null);
  const [isNewAssetOpen, setIsNewAssetOpen] = useState(false);
  const [savingAsset, setSavingAsset] = useState(false);

  // Handover / Assignment Form State
  const handoverStaff = userAccounts.filter((u) => u.status === 'ACTIVE');
  const [toPerson, setToPerson] = useState(handoverStaff[0]?.fullName || '');
  const [toPosition, setToPosition] = useState(handoverStaff[0]?.title || '');
  const [toDepartment, setToDepartment] = useState(handoverStaff[0]?.departmentName || '');
  const [toLocation, setToLocation] = useState('Phòng Lab R&D Tầng 2 - BT2-15 Trung Văn, Đại Mỗ, Hà Nội');
  const [condition, setCondition] = useState('Hoạt động tốt 100%, nguyên tem hiệu chuẩn & tem QR');
  const [purpose, setPurpose] = useState('Cấp phát phục vụ nghiên cứu R&D và kiểm định sản xuất');

  // New Asset Form State
  const [newCode, setNewCode] = useState(`MIG-AST-RD-00${assets.length + 5}`);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ERPAsset['category']>('Thiết bị Đo kiểm R&D');
  const [newModel, setNewModel] = useState('');
  const [newSerial, setNewSerial] = useState('');
  const [newValue, setNewValue] = useState<number>(185000000);
  const [newSpecs, setNewSpecs] = useState('');
  const assetDraft = useDraftAutosave('asset-create', { newCode, newName, newModel, newSerial, newValue, newSpecs });

  const filteredAssets = assets.filter(
    (a) => selectedEntity === 'ALL' || a.entity === selectedEntity
  );

  /**
   * In Tem Nhãn Mã QR (để dán lên thiết bị vật lý)
   */
  const handlePrintQrLabel = async (asset: ERPAsset) => {
    const verifyUrl = getPublicAssetQrUrl(asset.assetCode);
    const qrSvg = await generateQrSvg(verifyUrl, 150);
    const labelHtml = `
      <div style="border:2px solid #0f172a; border-radius:10px; padding:16px; max-width:440px; margin:20px auto; font-family:Arial, sans-serif;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:12px;">
          <div>
            <div style="font-weight:900; font-size:13pt; color:#1e3a8a;">${COMPANY_CONFIG.upperName}</div>
            <div style="font-size:9.5pt; color:#334155;">TEM ĐỊNH DANH & TRUY XUẤT TÀI SẢN MÃ QR</div>
          </div>
          <div style="font-family:monospace; font-weight:bold; font-size:11pt; background:#0f172a; color:#fff; padding:4px 8px; border-radius:4px;">
            ${asset.entity}
          </div>
        </div>
        <table class="no-border" style="width:100%; border:none; margin:0;">
          <tr class="no-border">
            <td class="no-border" style="width:160px; text-align:center; vertical-align:middle; border:none;">
              ${qrSvg}
              <div style="font-family:monospace; font-size:9pt; font-weight:bold; margin-top:4px;">Quét QR Kiểm Tra</div>
            </td>
            <td class="no-border" style="vertical-align:top; padding-left:12px; border:none; font-size:10.5pt;">
              <div style="margin-bottom:6px;">Mã tài sản: <strong style="font-family:monospace; font-size:12pt;">${asset.assetCode}</strong></div>
              <div style="margin-bottom:6px;">Tên thiết bị: <strong>${asset.name}</strong></div>
            </td>
          </tr>
        </table>
      </div>
    `;
    printHtmlDocument(`Tem_QR_${asset.assetCode}`, labelHtml);
  };

  /**
   * Thực hiện Cấp phát / Bàn giao thiết bị cho nhân sự cụ thể & lưu lịch sử luân chuyển
   */
  const handleAssignAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalAsset) return;

    const handoverCode = `BBBG-TS-2026-0${(assignModalAsset.assignmentHistory?.length || 0) + 1}`;
    const newRecord: AssetAssignmentRecord = {
      id: `ah-${Date.now()}`,
      handoverCode,
      date: new Date().toLocaleDateString('vi-VN'),
      fromPerson: `Phòng Quản trị Thiết bị (${ assignModalAsset.holderName })`,
      toPerson,
      toPosition,
      toDepartment,
      location: toLocation,
      condition,
      purpose,
      approvalStatus: 'PENDING',
      giverSignature: canSignSeal
        ? {
            signed: true,
            signerName: COMPANY_CONFIG.representativeName,
            signerTitle: COMPANY_CONFIG.representativeTitle,
            signedAt: new Date().toLocaleString('vi-VN'),
            signatureDataUrl: generateAutoSignatureDataUrl(
              COMPANY_CONFIG.representativeName,
              COMPANY_CONFIG.representativeTitle,
              true,
              assignModalAsset.entity
            ),
            method: 'auto',
            hasRedSeal: true
          }
        : undefined,
      receiverSignature: {
        signed: true,
        signerName: toPerson,
        signerTitle: toPosition,
        signedAt: new Date().toLocaleString('vi-VN'),
        signatureDataUrl: generateAutoSignatureDataUrl(
          toPerson,
          toPosition,
          false,
          assignModalAsset.entity
        ),
        method: 'auto',
        hasRedSeal: false
      }
    };

    const updatedAsset: ERPAsset = {
      ...assignModalAsset,
      holderName: toPerson,
      holderPosition: toPosition,
      holderDept: toDepartment,
      location: toLocation,
      status: 'IN_USE',
      assignmentHistory: [newRecord, ...(assignModalAsset.assignmentHistory || [])],
      updatedAt: new Date().toISOString()
    };

    await upsertAsset(updatedAsset);
    await upsertApproval(
      buildApprovalRequest({
        id: `apr-asset-${newRecord.id}`,
        title: `Trình duyệt bàn giao ${updatedAsset.assetCode} cho ${toPerson}`,
        dept: currentUser?.departmentName || 'Quản lý tài sản',
        requester: currentUser?.fullName || 'Quản trị thiết bị',
        requesterUid: currentUser?.id,
        entity: updatedAsset.entity,
        sourceType: 'asset_handover',
        sourceId: `${updatedAsset.id}/${newRecord.id}`,
        moduleCode: '17_TAI_SAN'
      })
    );
    setAssignModalAsset(null);
    setHistoryModalAsset(updatedAsset);
    onShowToast(
      `Đã cấp phát tài sản ${updatedAsset.assetCode} cho ${toPerson} và lập Biên bản bàn giao ${handoverCode}!`,
      'success'
    );
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const entity = recordEntityFor(currentUser, selectedEntity);
    const created: ERPAsset = {
      id: `ast-${Date.now()}`,
      assetCode: newCode,
      name: newName,
      category: newCategory,
      department: 'Trung tâm R&D MIG',
      entity,
      serialNumber: newSerial || `SN-${Date.now().toString().slice(-6)}`,
      model: newModel || 'MIG Industrial Spec',
      value: Number(newValue) || 0,
      purchaseDate: new Date().toLocaleDateString('vi-VN'),
      warrantyUntil: '31/12/2028',
      calibrationDate: new Date().toLocaleDateString('vi-VN'),
      status: 'IN_USE',
      holderName: handoverStaff[0]?.fullName || 'Chưa bàn giao',
      holderPosition: handoverStaff[0]?.title || '',
      holderDept: 'Khối Phần cứng (Hardware R&D)',
      location: 'Phòng Lab R&D Trung Văn, Hà Nội',
      specsSummary: newSpecs || 'Thiết bị tiêu chuẩn đo kiểm phòng Lab R&D MIG',
      assignmentHistory: [],
      updatedAt: new Date().toISOString()
    };

    setSavingAsset(true);
    try {
      await upsertAsset(created);
      setIsNewAssetOpen(false);
      setNewName('');
      assetDraft.clearSavedDraft();
      onShowToast(`Đã thêm thiết bị ${created.assetCode} và tự động sinh Mã QR định danh!`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không lưu được thiết bị.', 'error');
    } finally {
      setSavingAsset(false);
    }
  };

  return (
    <div className="space-y-6">
      <DemoDataBanner />
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Phân Hệ 17: Quản Lý Tài Sản, Thiết Bị R&D Mã QR, Cấp Phát & Biên Bản Bàn Giao Chuẩn A4
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tổng cộng 2.376 tài sản (159 danh mục thiết bị R&D trị giá 5,17 tỷ VNĐ). Mỗi thiết bị tự động sinh Mã QR định danh phục vụ quét kiểm tra và bàn giao.
            </p>
          </div>

          <button
            onClick={() => {
              setNewCode(`MIG-AST-RD-00${assets.length + 5}`);
              setIsNewAssetOpen(true);
            }}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> + Thêm Thiết Bị & Sinh Mã QR
          </button>
        </div>

        {/* Asset Cards with QR Code, Handover & Print Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredAssets.map((asset) => {
            const verifyUrl = getPublicAssetQrUrl(asset.assetCode);

            return (
              <div
                key={asset.id}
                className="p-5 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col justify-between gap-4 text-xs"
              >
                <div className="flex items-start gap-4">
                  {/* QR Code Box */}
                  <div
                    onClick={() => openAssetVerification(asset.assetCode)}
                    title="Click để mở Cổng Tra cứu QR Thiết bị trên điện thoại"
                    className="p-2 bg-white rounded-xl border border-slate-200 shadow-xs shrink-0 cursor-pointer hover:border-blue-500 transition-colors text-center"
                  >
                    <ScannableQr text={verifyUrl} size={112} />
                    <span className="text-[10px] font-mono font-bold text-blue-700 block mt-1">
                      Quét / Xem QR
                    </span>
                  </div>

                  {/* Asset Details */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-blue-700 bg-white px-2.5 py-0.5 rounded border border-slate-200">
                        {asset.assetCode}
                      </span>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        {asset.value.toLocaleString('vi-VN')} đ
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-slate-900 leading-snug">
                      {asset.name}
                    </h4>

                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {asset.specsSummary}
                    </p>

                    <div className="pt-1 text-[11px] text-slate-600 space-y-0.5">
                      <div>
                        Model: <strong>{asset.model}</strong> • S/N:{' '}
                        <code className="font-mono text-slate-800">{asset.serialNumber}</code>
                      </div>
                      <div>
                        Người đang giữ:{' '}
                        <strong className="text-blue-800">{asset.holderName}</strong> (
                        {asset.holderPosition})
                      </div>
                      <div>
                        Vị trí: <span>{asset.location}</span> • Bảo hành đến:{' '}
                        <strong className="text-emerald-700">{asset.warrantyUntil}</strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => handlePrintQrLabel(asset)}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <QrCode className="w-3.5 h-3.5" /> In Tem Nhãn QR
                    </button>

                    <button
                      onClick={() => {
                        setAssignModalAsset(asset);
                        setToLocation(asset.location);
                      }}
                      className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <UserCheck className="w-3.5 h-3.5" /> Cấp Phát / Bàn Giao
                    </button>

                    <button
                      onClick={() => setHistoryModalAsset(asset)}
                      className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5 text-purple-600" /> Lịch Sử & Biên Bản A4 (
                      {asset.assignmentHistory?.length || 1})
                    </button>
                  </div>

                  <button
                    onClick={() => openAssetVerification(asset.assetCode)}
                    className="text-blue-600 hover:underline font-bold text-[11px] inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" /> Trang Quét QR
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary Table of 159 R&D Equipment by Dept */}
        <div className="space-y-3 pt-4 border-t border-slate-200">
          <h4 className="text-xs font-bold uppercase text-slate-500 tracking-wider">
            Tổng Hợp 159 Danh Mục Trang Thiết Bị Nghiên Cứu & Phát Triển (R&D) Theo 6 Khối Chuyên Môn
          </h4>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-semibold uppercase text-[11px]">
                <tr>
                  <th className="p-3">Khối Chuyên Môn R&D</th>
                  <th className="p-3 text-right">Số Danh Mục</th>
                  <th className="p-3 text-right">Tổng Nguyên Giá (VNĐ)</th>
                  <th className="p-3">Trang Thiết Bị Tiêu Biểu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {RD_EQUIPMENT_BY_DEPT.map((dept, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="p-3 font-bold text-slate-900">{dept.dept}</td>
                    <td className="p-3 text-right font-mono font-bold text-blue-700 tabular-nums">
                      {dept.count} mục
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      {dept.value.toLocaleString('vi-VN')} đ
                    </td>
                    <td className="p-3 text-slate-600 text-[11px]">{dept.mainEquip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal: Cấp phát / Bàn giao Thiết bị cho Nhân sự */}
      {assignModalAsset && (
        <Modal open onClose={() => setAssignModalAsset(null)} className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold">
                  Cấp Phát & Bàn Giao Thiết Bị • {assignModalAsset.assetCode}
                </h4>
                <p className="text-[11px] text-slate-400">{assignModalAsset.name}</p>
              </div>
              <button onClick={() => setAssignModalAsset(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAssignAsset} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Chọn nhanh nhân sự nhận bàn giao:
                </label>
                <select
                  onChange={(e) => {
                    const emp = handoverStaff.find((x) => x.id === e.target.value);
                    if (emp) {
                      setToPerson(emp.fullName);
                      setToPosition(emp.title);
                      setToDepartment(emp.departmentName);
                    }
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  {handoverStaff.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} — {emp.title} ({emp.departmentName})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Họ tên người nhận thiết bị:
                  </label>
                  <input
                    type="text"
                    required
                    value={toPerson}
                    onChange={(e) => setToPerson(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chức vụ:</label>
                  <input
                    type="text"
                    required
                    value={toPosition}
                    onChange={(e) => setToPosition(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phòng ban / Bộ phận:</label>
                  <input
                    type="text"
                    required
                    value={toDepartment}
                    onChange={(e) => setToDepartment(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vị trí lắp đặt / Sử dụng:</label>
                  <input
                    type="text"
                    required
                    value={toLocation}
                    onChange={(e) => setToLocation(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tình trạng thiết bị khi bàn giao:</label>
                <input
                  type="text"
                  required
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mục đích sử dụng:</label>
                <input
                  type="text"
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAssignModalAsset(null)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold"
                >
                  Xác Nhận Bàn Giao & Tạo Biên Bản A4
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Modal: Lịch sử Luân chuyển & In Biên Bản Bàn Giao Tài Sản Chuẩn A4 */}
      {historyModalAsset && (
        <Modal open onClose={() => setHistoryModalAsset(null)} className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold">
                  Biên Bản Bàn Giao Tài Sản Chuẩn A4 & Lịch Sử Luân Chuyển • {historyModalAsset.assetCode}
                </h4>
                <p className="text-xs text-slate-400">
                  Người đang giữ hiện tại: {historyModalAsset.holderName} ({historyModalAsset.holderPosition})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => printAssetHandoverA4(historyModalAsset)}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> In Biên Bản Bàn Giao A4
                </button>
                <button
                  onClick={() => exportAssetHandoverToWord(historyModalAsset)}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                >
                  <FileDown className="w-3.5 h-3.5" /> Xuất Word (.doc)
                </button>
                <button
                  onClick={() => setHistoryModalAsset(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Assignment History Timeline */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">
                  Nhật ký luân chuyển & cấp phát thiết bị ({historyModalAsset.assignmentHistory?.length || 1} lần)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(historyModalAsset.assignmentHistory || []).map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-mono font-bold text-blue-700">
                        <span>{rec.handoverCode}</span>
                        <span className="text-slate-500">{rec.date}</span>
                      </div>
                      <div>
                        Người nhận: <strong>{rec.toPerson}</strong> ({rec.toPosition})
                      </div>
                      <div className="text-slate-600">Bộ phận: {rec.toDepartment}</div>
                      <div className="text-[11px] text-slate-500">Mục đích: {rec.purpose}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* A4 Preview */}
              <div
                className="bg-white p-6 rounded-xl border border-slate-300 shadow-inner overflow-x-auto text-slate-900"
                dangerouslySetInnerHTML={{ __html: buildAssetHandoverHtml(historyModalAsset) }}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Thêm Thiết bị mới */}
      {isNewAssetOpen && (
        <Modal open onClose={() => setIsNewAssetOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Thêm Tài Sản / Thiết Bị Mới & Sinh Mã QR</h4>
              <button onClick={() => setIsNewAssetOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAsset} className="p-5 space-y-3.5 text-xs">
              <DraftRestoreNotice
                visible={!!assetDraft.savedDraft}
                onDismiss={assetDraft.dismissDraft}
                onRestore={() => {
                  const saved = assetDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.newCode === 'string') setNewCode(saved.newCode);
                  if (typeof saved.newName === 'string') setNewName(saved.newName);
                  if (typeof saved.newModel === 'string') setNewModel(saved.newModel);
                  if (typeof saved.newSerial === 'string') setNewSerial(saved.newSerial);
                  if (typeof saved.newValue === 'number') setNewValue(saved.newValue);
                  if (typeof saved.newSpecs === 'string') setNewSpecs(saved.newSpecs);
                  assetDraft.dismissDraft();
                }}
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã Tài sản (QR ID):</label>
                  <input
                    type="text"
                    required
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nguyên giá (VNĐ):</label>
                  <input
                    type="number"
                    required
                    value={newValue}
                    onChange={(e) => setNewValue(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên thiết bị / máy móc:</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="VD: Máy Phân Tích Phổ R&S / Máy Hàn Sóng..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Model:</label>
                  <input
                    type="text"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số Serial (S/N):</label>
                  <input
                    type="text"
                    value={newSerial}
                    onChange={(e) => setNewSerial(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Thông số kỹ thuật chính:</label>
                <textarea
                  rows={2}
                  value={newSpecs}
                  onChange={(e) => setNewSpecs(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewAssetOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingAsset}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-bold"
                >
                  {savingAsset ? 'Đang lưu...' : 'Lưu Thiết Bị & Tạo QR'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};
