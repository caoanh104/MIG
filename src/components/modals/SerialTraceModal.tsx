import React, { useState, useMemo } from 'react';
import { Search, X, CheckCircle2, AlertTriangle, ShieldCheck, Factory, Cpu, GitCommit, FileText, MapPin, Calendar, QrCode } from 'lucide-react';
import { SAMPLE_SERIAL_DATABASE } from '../../data/migData';
import { DemoDataBanner } from '../common/DemoDataBanner';
import { SerialTraceInfo } from '../../types/mig';
import { useERP } from '../../context/ERPContext';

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
  const { assets, warrantyTickets } = useERP();

  const mergedDatabase = useMemo<SerialTraceInfo[]>(() => {
    const dynamicFromAssets: SerialTraceInfo[] = assets.map((a) => ({
      serialNumber: a.serialNumber,
      productCode: a.assetCode,
      productName: a.name,
      manufacturingOrder: `MO-${a.purchaseDate.replace(/\D/g, '').slice(0, 6) || '202601'}`,
      factory: a.entity === 'MSG' ? 'Nhà máy Meritronics Sài Gòn (Đồng Nai)' : ' Trung tâm R&D & Sản xuất MIG Hà Nội',
      productionDate: a.purchaseDate,
      firmwareVersion: 'v4.2.0-MIG-Signed',
      gitCommit: '8f91c4e2',
      bomVersion: `BOM-${a.model || 'STD'}`,
      contractCode: 'HĐ-MIG-ASSET',
      customerName: `${a.holderDept} (${a.entity})`,
      installationSite: a.location,
      deliveryDate: a.purchaseDate,
      handoverDate: a.purchaseDate,
      warrantyExpireDate: a.warrantyUntil,
      warrantyStatus: 'ACTIVE',
      supportTicketsCount: 0,
      lotComponents: [
        { partName: a.model || 'Mainboard MCU', lotCode: `LOT-${a.assetCode}`, supplier: 'MIG / Meritronics', origin: 'Tự chủ Thiết kế Việt Nam' }
      ],
      processHistory: [
        {
          stepIndex: 1,
          stepName: 'Kiểm tra xuất xưởng OQC & Cấp mã QR định danh',
          timestamp: a.purchaseDate,
          operator: 'Phòng QA/QC MIG',
          lineName: 'Line 01',
          result: 'PASS',
          notes: a.specsSummary
        }
      ]
    }));

    const dynamicFromTickets: SerialTraceInfo[] = warrantyTickets
      .filter((wt) => !SAMPLE_SERIAL_DATABASE.some((s) => s.serialNumber === wt.serialNumber))
      .map((wt) => ({
        serialNumber: wt.serialNumber,
        productCode: wt.productCode || 'MIG-IOT',
        productName: wt.productName || 'Thiết bị Điện tử Chuyên dụng MIG',
        manufacturingOrder: 'MO-2026-WARRANTY',
        factory: 'Nhà máy Meritronics Sài Gòn (Đồng Nai)',
        productionDate: wt.receivedDate || '01/03/2026',
        firmwareVersion: wt.softwareVersion || 'v4.1.8-OTA',
        gitCommit: 'a42b901c',
        bomVersion: 'BOM-REV3.2',
        contractCode: wt.contractCode,
        customerName: wt.customerName,
        installationSite: wt.installationSite || 'Hiện trường Khách hàng',
        deliveryDate: wt.handoverDate || '15/03/2026',
        handoverDate: wt.handoverDate || '15/03/2026',
        warrantyExpireDate: wt.warrantyExpireDate,
        warrantyStatus: wt.warrantyStatus === 'OUT_OF_WARRANTY' ? 'EXPIRED' : 'ACTIVE',
        supportTicketsCount: 1,
        lotComponents: [
          { partName: 'Bo mạch chính SMT', lotCode: 'LOT-2026-MIG', supplier: 'Meritronics VN', origin: 'Sản xuất tại Việt Nam' }
        ],
        processHistory: [
          {
            stepIndex: 1,
            stepName: `Phiếu bảo hành ${wt.code}: ${wt.issueDescription}`,
            timestamp: wt.receivedDate || '2026',
            operator: wt.assignedEngineer,
            lineName: 'Trung tâm Bảo hành MIG',
            result: 'PASS',
            notes: wt.solution || wt.technicalDiagnosis
          }
        ]
      }));

    return [...SAMPLE_SERIAL_DATABASE, ...dynamicFromAssets, ...dynamicFromTickets];
  }, [assets, warrantyTickets]);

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
      const matched = mergedDatabase.find(
        (s) =>
          s.serialNumber.toLowerCase() === targetSerial.toLowerCase() ||
          (s.imei && s.imei.toLowerCase() === targetSerial.toLowerCase())
      );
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
    const found = mergedDatabase.find(
      s => s.serialNumber.toLowerCase() === term || (s.imei && s.imei.toLowerCase() === term)
    );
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white border-b border-blue-800/40">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600/30 rounded-lg border border-blue-400/30 text-blue-300">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Hệ Thống Truy Xuất Nguồn Gốc Thiết Bị (MIG Traceability Engine)</h3>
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
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> Xuất xưởng Hợp lệ
                      </span>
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
                    <span className="text-slate-500 block">GitLab Commit</span>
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
                  <span className="text-xs text-slate-500 font-mono">VN-SME Execution Log</span>
                </div>

                <div className="space-y-3 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-200">
                  {activeRecord.processHistory.map((item, idx) => (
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
                          <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 font-bold rounded">
                            {item.result}
                          </span>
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
                      {activeRecord.lotComponents.map((comp, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-2.5 font-medium text-slate-900">{comp.partName}</td>
                          <td className="p-2.5 font-mono text-blue-700 font-semibold">{comp.lotCode}</td>
                          <td className="p-2.5 text-slate-600">{comp.supplier}</td>
                          <td className="p-2.5">
                            <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                              comp.origin.includes('Việt Nam')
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
                        {activeRecord.warrantyStatus === 'ACTIVE' ? 'Đang hiệu lực (Active SLA)' : 'Hết hạn'}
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
    </div>
  );
};
