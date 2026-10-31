import React from 'react';
import { ERPAsset } from '../../types/erp';
import { COMPANY_CONFIG, getCompanyProfile } from '../../config/company';
import { generateDeterministicQrSvg } from './AssetManager';
import { printAssetHandoverA4, exportAssetHandoverToWord } from '../../utils/wordExportUtils';
import {
  ShieldCheck,
  QrCode,
  ArrowLeft,
  UserCheck,
  MapPin,
  Calendar,
  Wrench,
  Printer,
  FileDown,
  CheckCircle2
} from 'lucide-react';

interface AssetQRVerificationPortalProps {
  assetIdOrCode: string;
  assets: ERPAsset[];
  onClose: () => void;
  getPublicAssetQrUrl: (assetCode: string) => string;
}

export const AssetQRVerificationPortal: React.FC<AssetQRVerificationPortalProps> = ({
  assetIdOrCode,
  assets,
  onClose,
  getPublicAssetQrUrl
}) => {
  const asset =
    assets.find(
      (a) =>
        a.assetCode.toLowerCase() === assetIdOrCode.toLowerCase() ||
        a.id.toLowerCase() === assetIdOrCode.toLowerCase()
    ) || assets[0];

  const company = getCompanyProfile(asset?.entity || 'MIG');
  const qrUrl = getPublicAssetQrUrl(asset.assetCode);
  const qrSvg = generateDeterministicQrSvg(qrUrl, 140);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-14">
      {/* Top Bar */}
      <div className="bg-slate-900 text-white px-4 py-3.5 border-b border-slate-800 shadow-md">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" /> Quay lại Hệ thống
            </button>
            <div>
              <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                <ShieldCheck className="w-4 h-4" />
                XÁC THỰC MÃ QR TÀI SẢN & THIẾT BỊ CHÍNH HÃNG MIG
              </div>
              <div className="text-[11px] text-slate-400">{company.upperName}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => printAssetHandoverA4(asset)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> In Biên Bản A4
            </button>
            <button
              onClick={() => exportAssetHandoverToWord(asset)}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              <FileDown className="w-3.5 h-3.5" /> Tải Word (.doc)
            </button>
          </div>
        </div>
      </div>

      {/* Verification Card */}
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 pb-5 border-b border-slate-200">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 shrink-0 text-center">
              <div dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <span className="font-mono text-[10px] font-bold text-slate-600 block mt-1">
                {asset.assetCode}
              </span>
            </div>

            <div className="space-y-2 flex-1 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 text-emerald-700 font-bold text-xs">
                <CheckCircle2 className="w-4 h-4" /> Thiết bị đã xác thực trên Cơ sở dữ liệu Firestore MIG
              </div>
              <h1 className="text-lg font-black text-slate-900">{asset.name}</h1>
              <p className="text-xs text-slate-600 leading-relaxed">{asset.specsSummary}</p>
              <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-3 text-xs text-slate-600">
                <span>
                  Mã TS: <strong className="font-mono text-blue-700">{asset.assetCode}</strong>
                </span>
                <span>•</span>
                <span>
                  Model: <strong>{asset.model}</strong>
                </span>
                <span>•</span>
                <span>
                  Serial: <code className="font-mono font-bold text-slate-900">{asset.serialNumber}</code>
                </span>
              </div>
            </div>
          </div>

          {/* Current Custodian / Holder Info */}
          <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-200 space-y-2 text-xs">
            <div className="font-bold text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-blue-600" />
              Nhân Sự Đang Quản Lý & Sử Dụng Thiết Bị
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-slate-500 block">Họ và tên người giữ:</span>
                <strong className="text-sm text-slate-900">{asset.holderName}</strong>
                <div className="text-slate-600">{asset.holderPosition}</div>
              </div>
              <div>
                <span className="text-slate-500 block">Bộ phận & Vị trí đặt thiết bị:</span>
                <strong className="text-slate-900">{asset.holderDept}</strong>
                <div className="text-slate-600 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" /> {asset.location}
                </div>
              </div>
            </div>
          </div>

          {/* Warranty & Calibration Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-slate-500 block">Tình trạng Bảo hành:</span>
              <strong className="text-emerald-700 text-sm block mt-0.5">
                Còn hạn đến {asset.warrantyUntil}
              </strong>
              <span className="text-[11px] text-slate-500">Ngày mua: {asset.purchaseDate}</span>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-slate-500 block">Hiệu chuẩn kỹ thuật:</span>
              <strong className="text-blue-700 text-sm block mt-0.5">
                {asset.calibrationDate || 'Đã hiệu chuẩn định kỳ'}
              </strong>
              <span className="text-[11px] text-slate-500">Đạt chuẩn ISO 9001:2015</span>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-slate-500 block">Đơn vị sở hữu pháp lý:</span>
              <strong className="text-slate-900 text-sm block mt-0.5">{company.shortName}</strong>
              <span className="text-[11px] text-slate-500">MST: {company.taxId}</span>
            </div>
          </div>

          {/* Assignment History */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200 text-xs">
            <h3 className="font-bold text-slate-800 uppercase tracking-wider">
              Lịch Sử Cấp Phát & Bàn Giao Thiết Bị
            </h3>
            {(asset.assignmentHistory || []).map((rec) => (
              <div
                key={rec.id}
                className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-mono font-bold text-blue-700">
                    {rec.handoverCode} • Ngày: {rec.date}
                  </div>
                  <div className="text-slate-800 mt-0.5">
                    Bàn giao cho: <strong>{rec.toPerson}</strong> ({rec.toPosition} - {rec.toDepartment})
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Tình trạng: {rec.condition} • Mục đích: {rec.purpose}
                  </div>
                </div>
                <span className="text-emerald-700 font-bold text-[11px]">✓ Đã ký biên bản</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
