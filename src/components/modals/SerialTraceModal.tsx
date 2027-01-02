import { Modal } from '../common/Modal';
import React, { useState, useMemo } from 'react';
import { Search, X, CheckCircle2, AlertTriangle, ShieldCheck, Factory, Cpu, GitCommit, FileText, MapPin, Calendar, QrCode } from 'lucide-react';
import { SAMPLE_SERIAL_DATABASE } from '../../data/migData';
import { DemoDataBanner } from '../common/DemoDataBanner';
import { SerialTraceInfo } from '../../types/mig';
import { useERP } from '../../context/ERPContext';
import { safeText, traceRecordFromAsset, traceRecordFromOwner, traceRecordFromWarranty } from '../../utils/serialTraceSafe';
import { viLabel } from '../../lib/viLabels';
import { findSerialOwner } from '../../utils/serialOwner';
interface SerialTraceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSerial?: string;
}

export const SerialTraceModal: React.FC<SerialTraceModalProps> = ({
  isOpen,
  onClose,
  initialSerial = ''
}) => {
  const { assets, warrantyTickets, contracts, customers } = useERP();

  const mergedDatabase = useMemo<SerialTraceInfo[]>(() => {
    const dynamicFromAssets = assets
      .map((asset) => traceRecordFromAsset(asset))
      .filter((item): item is SerialTraceInfo => item != null);
    const knownSerials = new Set(
      [...SAMPLE_SERIAL_DATABASE, ...dynamicFromAssets].map((item) => safeText(item.serialNumber).toLowerCase())
    );
    const dynamicFromTickets = warrantyTickets
      .map((ticket) => traceRecordFromWarranty(ticket))
      .filter(
        (item): item is SerialTraceInfo =>
          item != null &&
          Boolean(safeText(item.serialNumber)) &&
          !knownSerials.has(safeText(item.serialNumber).toLowerCase())
      );
    return [...SAMPLE_SERIAL_DATABASE, ...dynamicFromAssets, ...dynamicFromTickets]
      .filter((item) => safeText(item.serialNumber))
      .map((item) => {
        const owner = findSerialOwner(safeText(item.serialNumber), { contracts, assets, customers });
        if (!owner) return item;
        return {
          ...item,
          customerName: owner.customerName || item.customerName,
          contractCode: owner.contractCode || item.contractCode,
          deliveryDate: owner.handoverDate || item.deliveryDate,
          warrantyExpireDate: owner.warrantyExpireDate || item.warrantyExpireDate,
          warrantyStatus: owner.source === 'contract' && owner.warrantyExpireDate ? (owner.warrantyActive ? 'ACTIVE' as const : 'EXPIRED' as const) : item.warrantyStatus,
          installationSite: owner.installationSite || item.installationSite
        };
      });
  }, [assets, warrantyTickets, contracts, customers]);

  // Serial nằm trong dải của biên bản nghiệm thu: bảng ở phân hệ 09 có nút Truy xuất nên phải tra ra, không báo "không tìm thấy".
  const lookup = (raw: string): SerialTraceInfo | null => {
    const key = raw.trim().toLowerCase();
    const known = mergedDatabase.find(
      (s) => safeText(s.serialNumber).toLowerCase() === key || (s.imei && safeText(s.imei).toLowerCase() === key)
    );
    if (known) return known;
    const owner =
      findSerialOwner(raw.trim(), { contracts, customers }) || findSerialOwner(raw.trim().toUpperCase(), { contracts, customers });
    return owner ? traceRecordFromOwner(owner) : null;
  };

  const [searchTerm, setSearchTerm] = useState(initialSerial || 'MIG-C8I-2025-0892');
  const [activeRecord, setActiveRecord] = useState<SerialTraceInfo | null>(
    mergedDatabase.find(s => s.serialNumber === initialSerial) || mergedDatabase[0]
  );
  const [errorMessage, setErrorMessage] = useState('');

  React.useEffect(() => {
    if (!isOpen) return;
    const targetSerial = (initialSerial || '').trim();
    if (targetSerial) {
      setSearchTerm(targetSerial);
      const matched = lookup(targetSerial);
      if (matched) {
        setActiveRecord(matched);
        setErrorMessage('');
      } else {
        setActiveRecord(null);
        setErrorMessage(`Không tìm thấy dữ liệu truy xuất cho mã "${targetSerial}".`);
      }
    } else if (!activeRecord && !errorMessage && mergedDatabase.length > 0) {
      // Không tự chọn lại bản ghi mẫu khi người dùng vừa tra một mã không tồn tại
      // (effect chạy lại mỗi khi snapshot assets/warranty làm mới mergedDatabase)
      setActiveRecord(mergedDatabase[0]);
    }
  }, [initialSerial, isOpen, mergedDatabase]);

  if (!isOpen) return null;

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const term = searchTerm.trim().toLowerCase();
    if (!term) {
      setActiveRecord(null);
      setErrorMessage('Vui lòng nhập số Serial hoặc IMEI cần tra cứu.');
      return;
    }
    const found = lookup(searchTerm);
    if (found) {
      setActiveRecord(found);
      setErrorMessage('');
    } else {
      // Xóa kết quả cũ để không hiển thị nhầm thiết bị của lần tra trước
      setActiveRecord(null);
      setErrorMessage(`Không tìm thấy dữ liệu truy xuất cho mã "${searchTerm.trim()}". Thử mã mẫu: MIG-C8I-2025-0892 hoặc MIG-SEC-2025-0019`);
    }
  };

  const handleSelectPreset = (serial: string) => {
    setSearchTerm(serial);
    const found = mergedDatabase.find(s => s.serialNumber === serial);
    if (found) {
      setActiveRecord(found);
      setErrorMessage('');
    }
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white border-b border-blue-800/40">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600/30 rounded-lg border border-blue-400/30 text-blue-300">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Hệ thống truy xuất nguồn gốc thiết bị MIG</h3>
              <p className="text-xs text-blue-200">Liên thông dữ liệu: Lô linh kiện → 11 Công đoạn sản xuất → Firmware OTP → Hợp đồng → Bảo hành</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          <DemoDataBanner />
          {/* Search Box & Presets */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Nhập số Serial hoặc IMEI thiết bị (VD: MIG-C8I-2025-0892)..."
                  className="w-full pl-9 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors shadow-sm flex items-center gap-1.5"
              >
                <Search className="w-4 h-4" /> Tra cứu
              </button>
            </form>

            <div className="flex items-center gap-2 mt-2.5 text-xs text-slate-600">
              <span className="font-medium text-slate-500">Mã mẫu tra cứu nhanh:</span>
              <button
                type="button"
                onClick={() => handleSelectPreset('MIG-C8I-2025-0892')}
                className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-300 rounded text-blue-700 font-mono text-[11px] transition-colors"
              >
                MIG-C8I-2025-0892 (Giám sát ô tô)
              </button>
              <button
                type="button"
                onClick={() => handleSelectPreset('MIG-SEC-2025-0019')}
                className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-300 rounded text-blue-700 font-mono text-[11px] transition-colors"
              >
                MIG-SEC-2025-0019 (An ninh giám sát phạm nhân)
              </button>
            </div>

            {errorMessage && (
              <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {activeRecord && (
            <div className="space-y-6">
              {/* Product Overview Card */}
              <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                        {activeRecord.productCode}
                      </span>
                      {(activeRecord.processHistory || []).some((step) => step.result === 'PASS') && (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> Xuất xưởng Hợp lệ
                      </span>
                      )}
                    </div>
                    <h4 className="text-lg font-bold text-slate-900 mt-1">{activeRecord.productName}</h4>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <Factory className="w-3.5 h-3.5 text-slate-400" />
                      {activeRecord.factory} • Lệnh SX: <span className="font-mono font-semibold text-slate-700">{activeRecord.manufacturingOrder}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Số Serial duy nhất</div>
                    <div className="font-mono text-base font-bold text-slate-900 bg-slate-100 px-3 py-1 rounded-md border border-slate-200">
                      {activeRecord.serialNumber}
                    </div>
                    {activeRecord.imei && (
                      <div className="text-[11px] text-slate-500 mt-1 font-mono">
                        IMEI: {activeRecord.imei}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 text-xs">
                  <div className="p-2.5 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 block">Ngày xuất xưởng</span>
                    <span className="font-semibold text-slate-800">{activeRecord.productionDate}</span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 block">Phiên bản Firmware</span>
                    <span className="font-mono font-semibold text-blue-700">{activeRecord.firmwareVersion}</span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 block">Mã GitLab</span>
                    <span className="font-mono font-semibold text-slate-700">{activeRecord.gitCommit}</span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 block">Phiên bản BOM</span>
                    <span className="font-mono font-semibold text-slate-700">{activeRecord.bomVersion}</span>
                  </div>
                </div>
              </div>

              {/* 11 Steps Manufacturing Timeline */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h5 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Factory className="w-4 h-4 text-blue-600" />
                    Lịch Sử Thực Hiện 11 Công Đoạn Sản Xuất & Kiểm Tra
                  </h5>
                  <span className="text-xs text-slate-500 font-mono">Nhật ký thực hiện VN-SME</span>
                </div>

                <div className="space-y-3 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-200">
                  {!(activeRecord.processHistory || []).length && (
                    <p className="pl-8 text-xs text-slate-500">Chưa có dữ liệu sản xuất của serial này.</p>
                  )}
                  {(activeRecord.processHistory || []).map((item, idx) => (
                    <div key={idx} className="relative flex items-start gap-4 pl-8">
                      <div className="absolute left-2 top-1 -translate-x-1/2 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center text-white">
                        <CheckCircle2 className="w-3 h-3" />
                      </div>
                      <div className="flex-1 bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-800">{item.stepName}</span>
                          <span className="font-mono text-slate-500 text-[11px]">{item.timestamp}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 mt-1 text-slate-600 text-[11px]">
                          <span>Kỹ thuật viên: <strong className="text-slate-700">{item.operator}</strong></span>
                          <span>Trạm máy: <strong className="text-slate-700">{item.lineName}</strong></span>
                          {item.result && (
                            <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 font-bold rounded">
                              {viLabel(item.result)}
                            </span>
                          )}
                        </div>
                        {item.notes && (
                          <div className="mt-1 text-[11px] text-slate-600 italic bg-white/70 p-1.5 rounded border border-slate-200/50">
                            {item.notes}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bill of Materials & Lot Traceability */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <h5 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
                  <Cpu className="w-4 h-4 text-purple-600" />
                  Truy Xuất Lô Linh Kiện Thành Phần (BOM Traceability)
                </h5>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 text-slate-700 uppercase font-semibold">
                      <tr>
                        <th className="p-2.5">Linh kiện / Mô-đun</th>
                        <th className="p-2.5">Mã Lô (Lot Code)</th>
                        <th className="p-2.5">Nhà cung ứng / Xuất xứ</th>
                        <th className="p-2.5">Mức độ tự chủ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {!(activeRecord.lotComponents || []).length && (
                        <tr><td colSpan={4} className="p-2.5 text-slate-500">Chưa có dữ liệu lô linh kiện của serial này.</td></tr>
                      )}
                      {(activeRecord.lotComponents || []).map((comp, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-2.5 font-medium text-slate-900">{comp.partName}</td>
                          <td className="p-2.5 font-mono text-blue-700 font-semibold">{comp.lotCode}</td>
                          <td className="p-2.5 text-slate-600">{comp.supplier}</td>
                          <td className="p-2.5">
                            <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                              String(comp.origin || '').includes('Việt Nam')
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}>
                              {comp.origin}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Customer Deployment & Warranty Status */}
              <div className="p-5 bg-gradient-to-br from-blue-50 to-indigo-50/40 rounded-xl border border-blue-200/70 text-xs">
                <h5 className="text-sm font-bold text-blue-950 flex items-center gap-2 mb-3">
                  <MapPin className="w-4 h-4 text-blue-700" />
                  Hồ Sơ Thương Mại, Lắp Đặt & Bảo Hành Dịch Vụ
                </h5>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="text-slate-600">Khách hàng: <strong className="text-slate-900">{activeRecord.customerName}</strong></div>
                    <div className="text-slate-600">Hợp đồng: <strong className="font-mono text-blue-800">{activeRecord.contractCode}</strong></div>
                    <div className="text-slate-600">Ngày bàn giao: <span className="text-slate-900 font-semibold">{activeRecord.deliveryDate}</span></div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-slate-600">Địa điểm vận hành: <span className="text-slate-900 font-semibold">{activeRecord.installationSite}</span></div>
                    <div className="text-slate-600">Hạn bảo hành: <span className="text-slate-900 font-semibold">{activeRecord.warrantyExpireDate}</span></div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600">Trạng thái bảo hành:</span>
                      <span className="px-2 py-0.5 bg-emerald-600 text-white font-bold rounded text-[11px]">
                        {activeRecord.warrantyStatus === 'ACTIVE' ? 'Đang hiệu lực' : activeRecord.warrantyStatus === 'UNKNOWN' ? 'Chưa rõ hạn' : 'Hết hạn'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 bg-slate-100 border-t border-slate-200 text-xs text-slate-500">
          <span>Dữ liệu xác thực theo chuỗi mã hóa số của hệ thống MIG & VN-SME</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-medium transition-colors"
          >
            Đóng cửa sổ
          </button>
        </div>
      </div>
    </Modal>
  );
};
