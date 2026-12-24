import React, { useEffect, useState } from 'react';
import {
  QrCode,
  Printer,
  ArrowLeft,
  Cpu,
  UserCheck,
  Calendar,
  MapPin,
  Wrench,
  CheckCircle2,
  History,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { getCompanyProfile } from '../../config/company';
import { printAssetHandoverA4, exportAssetHandoverToWord } from '../../utils/wordExportUtils';
import { fetchErpDocumentById, fetchSigningCapabilityToken } from '../../lib/firebase';
import { ERPAsset } from '../../types/erp';

interface AssetQRVerificationPortalProps {
  assetIdOrCode: string;
  assets?: ERPAsset[];
  onClose?: () => void;
  getPublicAssetQrUrl?: (assetIdOrCode: string) => string;
}

export const AssetQRVerificationPortal: React.FC<AssetQRVerificationPortalProps> = ({
  assetIdOrCode,
  assets: propAssets,
  onClose,
}) => {
  const erp = useERP();
  const assets = propAssets || erp.assets;
  const { currentUser, canExportPrint } = erp;

  const [fetchedAsset, setFetchedAsset] = useState<ERPAsset | null>(null);
  const [tokenVerified, setTokenVerified] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const effectiveToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('token') || undefined
      : undefined;

  const localAsset = assets.find(
    (a) =>
      a.id === assetIdOrCode ||
      a.assetCode === assetIdOrCode ||
      a.serialNumber === assetIdOrCode
  );

  useEffect(() => {
    let cancelled = false;
    const loadAsset = async () => {
      setIsLoading(true);
      try {
        if (effectiveToken) {
          const cap = await fetchSigningCapabilityToken<ERPAsset>(effectiveToken);
          if (!cancelled && cap && cap.status === 'ACTIVE' && cap.payload) {
            const p = cap.payload;
            if (
              cap.docId === assetIdOrCode ||
              p.id === assetIdOrCode ||
              p.assetCode === assetIdOrCode ||
              p.serialNumber === assetIdOrCode
            ) {
              setFetchedAsset(p);
              setTokenVerified(true);
              setIsLoading(false);
              return;
            }
          }
        }
        if (currentUser && !localAsset && assetIdOrCode) {
          const remote = await fetchErpDocumentById<ERPAsset>('erp_assets', assetIdOrCode);
          if (!cancelled) {
            setFetchedAsset(remote);
          }
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };
    loadAsset();
    return () => {
      cancelled = true;
    };
  }, [assetIdOrCode, effectiveToken, currentUser, localAsset]);

  // Never fall back to assets[0] (Finding #6)
  const candidateAsset = fetchedAsset || localAsset || undefined;
  const isInternalUser = Boolean(currentUser);
  const isQrAuthorized = Boolean(
    isInternalUser ||
      tokenVerified ||
      (candidateAsset &&
        candidateAsset.verifyToken &&
        effectiveToken &&
        candidateAsset.verifyToken === effectiveToken)
  );
  const asset = isQrAuthorized ? candidateAsset : undefined;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <h2 className="text-lg font-bold mb-1">Đang truy xuất dữ liệu QR thiết bị...</h2>
          <p className="text-xs text-slate-400">Đang xác thực mã định danh tài sản và Token bảo mật trên hệ thống.</p>
        </div>
      </div>
    );
  }

  if (!asset) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-rose-500/40 rounded-2xl p-8 text-center">
          <AlertTriangle className="w-14 h-14 text-amber-400 mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">Mã QR không tồn tại hoặc thiếu Token xác thực</h2>
          <p className="text-sm text-slate-400 mb-6">
            Không tìm thấy thiết bị hợp lệ cho mã định danh{' '}
            <span className="text-white font-mono">{assetIdOrCode}</span> hoặc liên kết QR thiếu Token bảo mật. Vui lòng quét trực tiếp từ tem QR chính hãng trên thiết bị.
          </p>
          {onClose && currentUser && (
            <button
              onClick={onClose}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm"
            >
              Quay lại ERP
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center gap-3">
            {onClose && currentUser && (
              <button
                onClick={onClose}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
              >
                <ArrowLeft className="w-4 h-4" /> Quay lại ERP
              </button>
            )}
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm font-extrabold text-white uppercase">
                    XÁC THỰC QR TÀI SẢN & THIẾT BỊ CHÍNH HÃNG
                  </h1>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                    VERIFIED
                  </span>
                </div>
                <p className="text-xs text-slate-400">{getCompanyProfile(asset.entity).name}</p>
              </div>
            </div>
          </div>

          {isInternalUser && canExportPrint && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => exportAssetHandoverToWord(asset)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-xs font-semibold text-indigo-300"
              >
                <FileText className="w-3.5 h-3.5" /> Tải Word (.doc)
              </button>
              <button
                onClick={() => printAssetHandoverA4(asset)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-lg shadow-blue-600/25"
              >
                <Printer className="w-3.5 h-3.5" /> In Biên Bản Bàn Giao / Tem QR
              </button>
            </div>
          )}
        </div>

        {/* Main Asset Verification Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
          <div className="bg-gradient-to-r from-blue-900/60 via-slate-900 to-emerald-900/40 p-6 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="px-2.5 py-1 rounded-lg bg-blue-500/20 border border-blue-500/30 text-blue-300 text-xs font-mono font-bold">
                Mã Tài Sản: {asset.assetCode}
              </span>
              <h2 className="text-xl font-extrabold text-white mt-2">{asset.name}</h2>
              <p className="text-xs text-slate-300 mt-1">
                Phân loại: <strong>{asset.category}</strong> • Model:{' '}
                <strong>{asset.model}</strong> • Số Serial:{' '}
                <span className="font-mono text-emerald-400 font-bold">{asset.serialNumber}</span>
              </p>
            </div>
            <div className="flex flex-col items-start sm:items-end">
              <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                {asset.status === 'IN_USE'
                  ? 'Đang vận hành tốt'
                  : asset.status === 'AVAILABLE'
                  ? 'Sẵn sàng trong kho'
                  : asset.status === 'LIQUIDATED'
                  ? 'Đã thanh lý'
                  : asset.status === 'BROKEN'
                  ? 'Hỏng'
                  : asset.status}
              </span>
              {isInternalUser && (
                <span className="text-xs text-slate-400 mt-2">
                  Nguyên giá:{' '}
                  <strong className="text-white">
                    {Number(asset.value || 0).toLocaleString('vi-VN')} VNĐ
                  </strong>
                </span>
              )}
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-blue-400 font-bold uppercase">
                <UserCheck className="w-4 h-4" />
                <span>Đơn vị quản lý & vận hành</span>
              </div>
              {isInternalUser ? (
                <>
                  <p className="text-sm font-bold text-white">{asset.holderName}</p>
                  <p className="text-slate-400">
                    Chức vụ: {asset.holderPosition || 'Cán bộ chuyên trách'}
                  </p>
                  <p className="text-slate-400">Phòng ban: {asset.holderDept || asset.department}</p>
                  <p className="text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" /> Vị trí:{' '}
                    {asset.location || getCompanyProfile(asset.entity).address}
                  </p>
                </>
              ) : (
                <p className="text-sm font-bold text-white">
                  Thiết bị chính hãng do {getCompanyProfile(asset.entity).shortName} xác thực
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-emerald-400 font-bold uppercase">
                <Cpu className="w-4 h-4" />
                <span>Thông số kỹ thuật & Bảo hành</span>
              </div>
              <p className="text-slate-200 font-medium">{asset.specsSummary}</p>
              <p className="text-slate-400 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" /> Ngày mua / trang bị:{' '}
                {asset.purchaseDate}
              </p>
              <p className="text-slate-400 flex items-center gap-1">
                <Wrench className="w-3.5 h-3.5 text-slate-500" /> Hạn bảo hành:{' '}
                <strong className="text-emerald-400">
                  {asset.warrantyUntil || '36 tháng chính hãng'}
                </strong>
              </p>
            </div>
          </div>

          {/* Assignment History visible only to authenticated internal staff */}
          {isInternalUser && asset.assignmentHistory && asset.assignmentHistory.length > 0 && (
            <div className="px-6 pb-6">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                <div className="flex items-center gap-2 text-xs font-bold uppercase text-slate-300 mb-3">
                  <History className="w-4 h-4 text-indigo-400" />
                  <span>Nhật ký cấp phát & luân chuyển tài sản nội bộ</span>
                </div>
                <div className="space-y-2">
                  {asset.assignmentHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-slate-900 border border-slate-800"
                    >
                      <div>
                        <span className="font-bold text-white">{h.handoverCode}</span> • Người nhận:{' '}
                        <strong className="text-blue-400">{h.toPerson}</strong> ({h.toDepartment})
                        <p className="text-[11px] text-slate-400 mt-0.5">{h.purpose}</p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">{h.date}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
