import React, { useEffect, useRef, useState } from 'react';
import {
  SigningDocumentType,
  DigitalSignatureInfo,
  ERPQuote,
  ERPContract,
  ContractAcceptance,
  ContractPaymentRequest,
  ContractLiquidation
} from '../../types/erp';
import {
  COMPANY_CONFIG,
  getCompanyProfile,
  generateAutoSignatureDataUrl,
  generateRedSealSvgString
} from '../../config/company';
import {
  buildQuoteHtml,
  buildContractHtml,
  buildAcceptanceHtml,
  buildPaymentRequestHtml,
  buildLiquidationHtml,
  exportQuoteToWord,
  exportContractToWord,
  exportAcceptanceToWord,
  exportPaymentRequestToWord,
  exportLiquidationToWord
} from '../../utils/wordExportUtils';
import { printHtmlDocument } from '../../utils/printUtils';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  ShieldCheck,
  PenTool,
  Sparkles,
  Upload,
  CheckCircle2,
  Printer,
  FileDown,
  Copy,
  ArrowLeft,
  Eraser,
  Stamp
} from 'lucide-react';

interface OnlineSigningPortalProps {
  docType: SigningDocumentType;
  docId: string;
  subId?: string;
  quotes: ERPQuote[];
  contracts: ERPContract[];
  onUpdateQuote: (quote: ERPQuote) => Promise<void>;
  onUpdateContract: (contract: ERPContract) => Promise<void>;
  onClose: () => void;
  getPublicSigningUrl: (type: SigningDocumentType, docId: string, subId?: string) => string;
}

export const OnlineSigningPortal: React.FC<OnlineSigningPortalProps> = ({
  docType,
  docId,
  subId,
  quotes,
  contracts,
  onUpdateQuote,
  onUpdateContract,
  onClose,
  getPublicSigningUrl
}) => {
  // Resolve target document from local state or directly from Firestore for external public links
  const [fetchedQuote, setFetchedQuote] = useState<ERPQuote | null>(null);
  const [fetchedContract, setFetchedContract] = useState<ERPContract | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);

  const targetQuote =
    docType === 'quote'
      ? quotes.find((q) => q.id === docId || q.code === docId) || fetchedQuote
      : null;

  const targetContract =
    docType !== 'quote'
      ? contracts.find((c) => c.id === docId || c.code === docId) || fetchedContract
      : null;

  useEffect(() => {
    const loadFromFirestoreIfNeeded = async () => {
      if (docType === 'quote' && !targetQuote) {
        setLoadingRemote(true);
        try {
          const snap = await getDoc(doc(db, 'erp_quotes', docId));
          if (snap.exists()) {
            setFetchedQuote(snap.data() as ERPQuote);
          }
        } catch (err) {
          console.warn('Error loading quote from Firestore:', err);
        } finally {
          setLoadingRemote(false);
        }
      } else if (docType !== 'quote' && !targetContract) {
        setLoadingRemote(true);
        try {
          const snap = await getDoc(doc(db, 'erp_contracts', docId));
          if (snap.exists()) {
            setFetchedContract(snap.data() as ERPContract);
          }
        } catch (err) {
          console.warn('Error loading contract from Firestore:', err);
        } finally {
          setLoadingRemote(false);
        }
      }
    };
    loadFromFirestoreIfNeeded();
  }, [docType, docId, targetQuote, targetContract]);

  const entityCode = targetQuote?.entity || targetContract?.entity || 'MIG';
  const company = getCompanyProfile(entityCode);

  // Signing Role ('PARTY_A' = Khách hàng, 'PARTY_B' = Công ty MIG)
  const [signingParty, setSigningParty] = useState<'PARTY_A' | 'PARTY_B'>('PARTY_A');
  const [signMethod, setSignMethod] = useState<'draw' | 'auto' | 'upload'>('draw');
  const [includeRedSeal, setIncludeRedSeal] = useState<boolean>(true);

  const defaultPartyAName =
    targetQuote?.customerRep || targetContract?.partnerRep || 'Đại diện Khách hàng (Bên A)';
  const defaultPartyATitle =
    targetQuote?.customerPosition || targetContract?.partnerPosition || 'Giám đốc';

  const [signerName, setSignerName] = useState<string>(defaultPartyAName);
  const [signerTitle, setSignerTitle] = useState<string>(defaultPartyATitle);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [hasDrawnOnCanvas, setHasDrawnOnCanvas] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signSuccessBanner, setSignSuccessBanner] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync default signer name & title when switching between Bên A and Bên B
  useEffect(() => {
    if (signingParty === 'PARTY_B') {
      setSignerName(company.representativeName);
      setSignerTitle(company.representativeTitle);
      setIncludeRedSeal(true);
    } else {
      setSignerName(
        targetQuote?.customerRep || targetContract?.partnerRep || 'Đại diện Pháp luật Bên A'
      );
      setSignerTitle(
        targetQuote?.customerPosition || targetContract?.partnerPosition || 'Giám đốc'
      );
      setIncludeRedSeal(false);
    }
  }, [signingParty, targetQuote, targetContract, company]);

  // Canvas drawing handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
    setIsDrawing(true);
    setHasDrawnOnCanvas(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnOnCanvas(false);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  /**
   * LƯU Ý KỸ THUẬT BẮT BUỘC:
   * Khi người dùng (đặc biệt là Đại diện Bên B) bấm "Xác nhận ký duyệt" mà chưa vẽ lên khung Canvas,
   * hệ thống tự động sinh chữ ký số từ họ tên kết hợp đóng dấu đỏ mà KHÔNG báo lỗi chặn;
   * đồng thời lưu trực tiếp vào Firestore (`setDoc(..., { merge: true })`) để link gửi bên ngoài luôn xác nhận thành công 100%.
   */
  const handleConfirmSignature = async () => {
    setSubmitting(true);
    setSignSuccessBanner(null);

    try {
      const effectiveName =
        signerName.trim() ||
        (signingParty === 'PARTY_B' ? company.representativeName : defaultPartyAName);
      const effectiveTitle =
        signerTitle.trim() ||
        (signingParty === 'PARTY_B' ? company.representativeTitle : defaultPartyATitle);
      const useRedSeal = signingParty === 'PARTY_B' ? includeRedSeal : false;

      let finalSignatureDataUrl = '';
      let usedMethod: 'draw' | 'auto' | 'upload' = signMethod;

      if (signMethod === 'upload' && uploadedImage) {
        finalSignatureDataUrl = uploadedImage;
      } else if (signMethod === 'draw' && hasDrawnOnCanvas && canvasRef.current) {
        // Nếu người dùng có vẽ trên Canvas và không bật đóng dấu đỏ tự động ghép, lấy ảnh Canvas
        // Nếu là Bên B có bật đóng dấu đỏ, ghép cả nét vẽ Canvas và Con dấu đỏ MIG + Họ tên
        const drawnPng = canvasRef.current.toDataURL('image/png');
        if (useRedSeal) {
          const timestamp = new Date().toLocaleString('vi-VN');
          const compositeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="170" viewBox="0 0 380 170">
            <g transform="translate(10, 5) scale(0.72)" opacity="0.88">
              <circle cx="110" cy="110" r="100" fill="none" stroke="#dc2626" stroke-width="5" />
              <circle cx="110" cy="110" r="92" fill="none" stroke="#dc2626" stroke-width="1.8" />
              <text x="110" y="42" text-anchor="middle" fill="#dc2626" font-family="Arial" font-size="11" font-weight="bold">${company.sealTextTop}</text>
              <polygon points="110,64 114,74 124,74 116,80 119,90 110,84 101,90 104,80 96,74 106,74" fill="#dc2626" />
              <text x="110" y="112" text-anchor="middle" fill="#dc2626" font-family="Arial" font-size="13" font-weight="900">${company.sealTextCenter}</text>
              <text x="110" y="130" text-anchor="middle" fill="#dc2626" font-family="Arial" font-size="9.5" font-weight="bold">MST: ${company.taxId}</text>
            </g>
            <image href="${drawnPng}" x="120" y="10" width="240" height="95" />
            <text x="240" y="122" text-anchor="middle" fill="#0f172a" font-family="Arial" font-weight="bold" font-size="12.5">${effectiveName}</text>
            <text x="240" y="138" text-anchor="middle" fill="#475569" font-family="Arial" font-size="10.5">${effectiveTitle}</text>
            <text x="240" y="156" text-anchor="middle" fill="#047857" font-family="monospace" font-weight="bold" font-size="9.5">✓ Ký số: ${timestamp}</text>
          </svg>`;
          finalSignatureDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(compositeSvg)}`;
        } else {
          finalSignatureDataUrl = drawnPng;
        }
      } else {
        // Tự động sinh chữ ký số từ Họ tên kết hợp đóng dấu đỏ mà KHÔNG báo lỗi chặn!
        usedMethod = 'auto';
        finalSignatureDataUrl = generateAutoSignatureDataUrl(
          effectiveName,
          effectiveTitle,
          useRedSeal,
          entityCode
        );
      }

      const signatureRecord: DigitalSignatureInfo = {
        signed: true,
        signerName: effectiveName,
        signerTitle: effectiveTitle,
        signedAt: new Date().toLocaleString('vi-VN'),
        signatureDataUrl: finalSignatureDataUrl,
        method: usedMethod,
        hasRedSeal: useRedSeal
      };

      // Lưu trực tiếp vào Firestore bằng setDoc(..., { merge: true })
      if (docType === 'quote' && targetQuote) {
        const updatedQuote: ERPQuote = {
          ...targetQuote,
          status: 'APPROVED',
          partyASignature: signingParty === 'PARTY_A' ? signatureRecord : targetQuote.partyASignature,
          partyBSignature: signingParty === 'PARTY_B' ? signatureRecord : targetQuote.partyBSignature,
          updatedAt: new Date().toISOString()
        };
        const cleanQuoteId = String(updatedQuote.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        await setDoc(
          doc(db, 'erp_quotes', cleanQuoteId),
          JSON.parse(JSON.stringify(updatedQuote)),
          { merge: true }
        );
        await onUpdateQuote(updatedQuote);
        setFetchedQuote(updatedQuote);
      } else if (targetContract) {
        let updatedContract: ERPContract = { ...targetContract };

        if (docType === 'contract') {
          updatedContract = {
            ...targetContract,
            partyASignature: signingParty === 'PARTY_A' ? signatureRecord : targetContract.partyASignature,
            partyBSignature: signingParty === 'PARTY_B' ? signatureRecord : targetContract.partyBSignature,
            updatedAt: new Date().toISOString()
          };
        } else if (docType === 'acceptance' || docType === 'handover') {
          const updatedAccList = (targetContract.acceptances || []).map((acc, idx) => {
            if ((subId && acc.id === subId) || (!subId && idx === 0)) {
              return {
                ...acc,
                status: 'SIGNED' as const,
                partyASignature: signingParty === 'PARTY_A' ? signatureRecord : acc.partyASignature,
                partyBSignature: signingParty === 'PARTY_B' ? signatureRecord : acc.partyBSignature
              };
            }
            return acc;
          });
          updatedContract = {
            ...targetContract,
            acceptances: updatedAccList,
            updatedAt: new Date().toISOString()
          };
        } else if (docType === 'paymentRequest') {
          const updatedPRList = (targetContract.paymentRequests || []).map((pr, idx) => {
            if ((subId && pr.id === subId) || (!subId && idx === 0)) {
              return {
                ...pr,
                status: 'APPROVED' as const,
                partyASignature: signingParty === 'PARTY_A' ? signatureRecord : pr.partyASignature,
                partyBSignature: signingParty === 'PARTY_B' ? signatureRecord : pr.partyBSignature
              };
            }
            return pr;
          });
          updatedContract = {
            ...targetContract,
            paymentRequests: updatedPRList,
            updatedAt: new Date().toISOString()
          };
        } else if (docType === 'liquidation' && targetContract.liquidation) {
          updatedContract = {
            ...targetContract,
            status: 'liquidated',
            liquidation: {
              ...targetContract.liquidation,
              status: 'LIQUIDATED',
              partyASignature:
                signingParty === 'PARTY_A' ? signatureRecord : targetContract.liquidation.partyASignature,
              partyBSignature:
                signingParty === 'PARTY_B' ? signatureRecord : targetContract.liquidation.partyBSignature
            },
            updatedAt: new Date().toISOString()
          };
        }

        const cleanContractId = String(updatedContract.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        await setDoc(
          doc(db, 'erp_contracts', cleanContractId),
          JSON.parse(JSON.stringify(updatedContract)),
          { merge: true }
        );
        await onUpdateContract(updatedContract);
        setFetchedContract(updatedContract);
      }

      setSignSuccessBanner(
        `Đã ký số xác thực thành công với tư cách ${
          signingParty === 'PARTY_B'
            ? `Đại diện Bên B (${company.name})`
            : 'Đại diện Bên A (Khách hàng)'
        } (${effectiveName}) và đồng bộ thời gian thực lên Firestore!`
      );
    } catch (error) {
      console.error('Online signing error:', error);
    } finally {
      setSubmitting(false);
    }
  };

  // Resolve HTML preview and actions for the 6 document types
  const getDocRenderedInfo = (): {
    label: string;
    code: string;
    html: string;
    partyASigned: boolean;
    partyBSigned: boolean;
    onPrint: () => void;
    onWord: () => void;
  } => {
    if (docType === 'quote' && targetQuote) {
      const html = buildQuoteHtml(targetQuote);
      return {
        label: 'BẢNG BÁO GIÁ KỸ THUẬT & THƯƠNG MẠI',
        code: targetQuote.code,
        html,
        partyASigned: !!targetQuote.partyASignature?.signed,
        partyBSigned: !!targetQuote.partyBSignature?.signed,
        onPrint: () => printHtmlDocument(`Báo giá ${targetQuote.code}`, html),
        onWord: () => exportQuoteToWord(targetQuote)
      };
    }

    if (targetContract) {
      if (docType === 'acceptance' || docType === 'handover') {
        const acc: ContractAcceptance =
          (targetContract.acceptances || []).find((a) => a.id === subId) ||
          targetContract.acceptances?.[0] || {
            id: 'acc-default',
            code: `BBNT-01/${targetContract.code}`,
            type: docType === 'handover' ? 'HANDOVER' : 'ACCEPTANCE',
            batchNumber: 1,
            date: new Date().toLocaleDateString('vi-VN'),
            title: 'Biên bản Nghiệm thu & Bàn giao Thiết bị',
            location: targetContract.deliveryLocation || targetContract.partnerAddress,
            items: [
              {
                id: '1',
                name: targetContract.description,
                unit: 'Gói',
                contractQty: 1,
                acceptedQty: 1,
                serialRange: 'LOT-MIG-2026',
                qualityResult: 'Đạt 100% OQC'
              }
            ],
            acceptedValue: targetContract.value,
            notes: 'Đạt tiêu chuẩn kỹ thuật',
            status: 'SIGNED',
            partyBSignature: targetContract.partyBSignature
          };
        const html = buildAcceptanceHtml(targetContract, acc);
        return {
          label:
            acc.type === 'HANDOVER'
              ? 'BIÊN BẢN BÀN GIAO THIẾT BỊ & HỒ SƠ'
              : 'BIÊN BẢN NGHIỆM THU KỸ THUẬT',
          code: acc.code,
          html,
          partyASigned: !!acc.partyASignature?.signed,
          partyBSigned: !!(acc.partyBSignature?.signed || targetContract.partyBSignature?.signed),
          onPrint: () => printHtmlDocument(`Biên bản ${acc.code}`, html),
          onWord: () => exportAcceptanceToWord(targetContract, acc)
        };
      }

      if (docType === 'paymentRequest') {
        const pr: ContractPaymentRequest =
          (targetContract.paymentRequests || []).find((p) => p.id === subId) ||
          targetContract.paymentRequests?.[0] || {
            id: 'pr-default',
            code: `ĐNTT-01/${targetContract.code}`,
            batchNumber: 1,
            date: new Date().toLocaleDateString('vi-VN'),
            dueDate: '30/10/2026',
            milestoneName: `Đề nghị thanh toán Hợp đồng ${targetContract.code}`,
            requestedAmount: targetContract.value - (targetContract.paidAmount || 0),
            amountInWords: '',
            supportingDocs: `Hợp đồng số ${targetContract.code}`,
            bankAccountInfo: `${company.bankAccount} - ${company.bankName}`,
            status: 'PENDING',
            partyBSignature: targetContract.partyBSignature
          };
        const html = buildPaymentRequestHtml(targetContract, pr);
        return {
          label: 'GIẤY ĐỀ NGHỊ THANH TOÁN',
          code: pr.code,
          html,
          partyASigned: !!pr.partyASignature?.signed,
          partyBSigned: !!(pr.partyBSignature?.signed || targetContract.partyBSignature?.signed),
          onPrint: () => printHtmlDocument(`Đề nghị thanh toán ${pr.code}`, html),
          onWord: () => exportPaymentRequestToWord(targetContract, pr)
        };
      }

      if (docType === 'liquidation') {
        const liq: ContractLiquidation = targetContract.liquidation || {
          id: `liq-${targetContract.id}`,
          code: `BBTL-2026/${targetContract.code}`,
          date: new Date().toLocaleDateString('vi-VN'),
          totalContractValue: targetContract.value,
          totalAnnexAdjustment: 0,
          finalContractValue: targetContract.value,
          paidAmount: targetContract.paidAmount || 0,
          remainingAmount: Math.max(0, targetContract.value - (targetContract.paidAmount || 0)),
          paymentTerms: targetContract.paymentTerms,
          qualityEvaluation: 'Hai bên đã hoàn thành đầy đủ nghĩa vụ theo hợp đồng.',
          warrantyCommitment: 'Bảo hành 24 tháng theo mã Serial thiết bị.',
          status: 'LIQUIDATED',
          partyBSignature: targetContract.partyBSignature
        };
        const html = buildLiquidationHtml(targetContract, liq);
        return {
          label: 'BIÊN BẢN THANH LÝ HỢP ĐỒNG',
          code: liq.code,
          html,
          partyASigned: !!liq.partyASignature?.signed,
          partyBSigned: !!(liq.partyBSignature?.signed || targetContract.partyBSignature?.signed),
          onPrint: () => printHtmlDocument(`Thanh lý ${liq.code}`, html),
          onWord: () => exportLiquidationToWord(targetContract, liq)
        };
      }

      const html = buildContractHtml(targetContract);
      return {
        label: 'HỢP ĐỒNG KINH TẾ',
        code: targetContract.code,
        html,
        partyASigned: !!targetContract.partyASignature?.signed,
        partyBSigned: !!targetContract.partyBSignature?.signed,
        onPrint: () => printHtmlDocument(`Hợp đồng ${targetContract.code}`, html),
        onWord: () => exportContractToWord(targetContract)
      };
    }

    return {
      label: 'VĂN BẢN PHÁP LÝ ĐIỆN TỬ MIG',
      code: docId,
      html: '<div style="padding:20px;text-align:center;">Đang tải văn bản từ Firestore...</div>',
      partyASigned: false,
      partyBSigned: false,
      onPrint: () => {},
      onWord: () => {}
    };
  };

  const rendered = getDocRenderedInfo();
  const publicUrl = getPublicSigningUrl(docType, docId, subId);

  const handleCopyPublicUrl = () => {
    navigator.clipboard.writeText(publicUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 3000);
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-16">
      {/* Top Bar */}
      <div className="sticky top-0 z-40 bg-slate-900 text-white border-b border-slate-800 px-4 py-3 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" /> Quay lại Hệ thống Quản trị
            </button>
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="font-bold text-sm">
                  CỔNG PHÊ DUYỆT & KÝ SỐ TRỰC TUYẾN 2 BÊN • {COMPANY_CONFIG.shortName}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Loại văn bản: <strong className="text-blue-300">{rendered.label}</strong> • Số hiệu:{' '}
                <span className="font-mono text-white">{rendered.code}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyPublicUrl}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-blue-300 border border-blue-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedUrl ? 'Đã sao chép Link gửi Đối tác!' : 'Copy Link Ký Công Khai'}
            </button>
            <button
              onClick={rendered.onPrint}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> In Chuẩn A4
            </button>
            <button
              onClick={rendered.onWord}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              <FileDown className="w-3.5 h-3.5" /> Xuất Word (.doc)
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: A4 Document Preview */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* Status Strip */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <CheckCircle2
                  className={`w-4 h-4 ${
                    rendered.partyASigned ? 'text-emerald-600' : 'text-slate-300'
                  }`}
                />
                <span>
                  Đại diện Bên A (Khách hàng):{' '}
                  <strong className={rendered.partyASigned ? 'text-emerald-700' : 'text-amber-600'}>
                    {rendered.partyASigned ? 'Đã ký số xác thực' : 'Chờ ký duyệt'}
                  </strong>
                </span>
              </div>

              <span className="text-slate-300">|</span>

              <div className="flex items-center gap-1.5">
                <CheckCircle2
                  className={`w-4 h-4 ${
                    rendered.partyBSigned ? 'text-emerald-600' : 'text-slate-300'
                  }`}
                />
                <span>
                  Đại diện Bên B ({company.shortName}):{' '}
                  <strong className={rendered.partyBSigned ? 'text-emerald-700' : 'text-amber-600'}>
                    {rendered.partyBSigned ? 'Đã ký & đóng dấu đỏ' : 'Chờ ký duyệt'}
                  </strong>
                </span>
              </div>
            </div>

            <span className="font-mono text-[11px] text-slate-500">
              Đồng bộ Firestore Realtime
            </span>
          </div>

          {signSuccessBanner && (
            <div className="p-4 bg-emerald-900 text-white rounded-xl border border-emerald-600 flex items-center gap-3 text-xs font-medium shadow-md">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{signSuccessBanner}</span>
            </div>
          )}

          {loadingRemote ? (
            <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
              Đang tải dữ liệu văn bản từ đám mây Firestore...
            </div>
          ) : (
            <div className="bg-white p-6 sm:p-10 rounded-xl border border-slate-300 shadow-sm overflow-x-auto text-slate-900">
              <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
            </div>
          )}
        </div>

        {/* Right: 2-Party Interactive Signing Console */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-5 sticky top-20">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Bảng Điều Khiển Ký Số Pháp Lý 2 Bên
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chọn tư cách ký (Bên A hoặc Bên B) và phương thức chữ ký số.
              </p>
            </div>

            {/* Step 1: Select Signing Role (Party A vs Party B) */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                1. Chọn Tư Cách Đại Diện Ký Duyệt:
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSigningParty('PARTY_A')}
                  className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all text-left ${
                    signingParty === 'PARTY_A'
                      ? 'bg-white text-blue-700 shadow-xs border border-blue-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <div>Đại diện Bên A</div>
                  <div className="text-[10px] font-normal text-slate-500 truncate">
                    Khách hàng / Đối tác
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSigningParty('PARTY_B')}
                  className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all text-left ${
                    signingParty === 'PARTY_B'
                      ? 'bg-white text-red-700 shadow-xs border border-red-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <div>Đại diện Bên B</div>
                  <div className="text-[10px] font-normal text-slate-500 truncate">
                    {company.name}
                  </div>
                </button>
              </div>
            </div>

            {/* Step 2: Signer Full Name & Position */}
            <div className="grid grid-cols-1 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Họ và tên người ký ({signingParty === 'PARTY_B' ? 'Bên B - MIG' : 'Bên A'}):
                </label>
                <input
                  type="text"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="Nhập họ và tên người đại diện..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Chức vụ pháp lý:
                </label>
                <input
                  type="text"
                  value={signerTitle}
                  onChange={(e) => setSignerTitle(e.target.value)}
                  placeholder="Tổng Giám đốc / Giám đốc..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-800"
                />
              </div>
            </div>

            {/* Red Seal Option for Party B (MIG) */}
            {signingParty === 'PARTY_B' && (
              <div className="p-3.5 bg-red-50/80 rounded-xl border border-red-200 space-y-2 text-xs">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-bold text-red-900 flex items-center gap-1.5">
                    <Stamp className="w-4 h-4 text-red-600" />
                    Đóng dấu đỏ pháp nhân {company.shortName} (SVG)
                  </span>
                  <input
                    type="checkbox"
                    checked={includeRedSeal}
                    onChange={(e) => setIncludeRedSeal(e.target.checked)}
                    className="rounded text-red-600 w-4 h-4"
                  />
                </label>
                {includeRedSeal && (
                  <div className="flex items-center gap-3 pt-1">
                    <div
                      className="w-16 h-16 shrink-0"
                      dangerouslySetInnerHTML={{ __html: generateRedSealSvgString(entityCode) }}
                    />
                    <div className="text-[11px] text-red-800 leading-relaxed">
                      Tự động đóng dấu tròn pháp nhân <strong>{company.upperName}</strong> (MST:{' '}
                      <strong>{company.taxId}</strong>) lên chữ ký của <strong>{signerName}</strong>.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Step 3: 3 Signing Methods */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                2. Chọn Phương Thức Chữ Ký Số:
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setSignMethod('draw')}
                  className={`py-2 px-2 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all ${
                    signMethod === 'draw'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" /> Vẽ tay
                </button>
                <button
                  type="button"
                  onClick={() => setSignMethod('auto')}
                  className={`py-2 px-2 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all ${
                    signMethod === 'auto'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" /> Ký tự động
                </button>
                <button
                  type="button"
                  onClick={() => setSignMethod('upload')}
                  className={`py-2 px-2 rounded-lg font-semibold flex items-center justify-center gap-1 transition-all ${
                    signMethod === 'upload'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" /> Tải ảnh
                </button>
              </div>
            </div>

            {/* Method Area */}
            {signMethod === 'draw' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Ký trực tiếp vào khung bên dưới (hoặc bấm Xác nhận ngay để tự sinh chữ ký):</span>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="text-slate-600 hover:text-red-600 font-semibold flex items-center gap-1"
                  >
                    <Eraser className="w-3 h-3" /> Xóa khung
                  </button>
                </div>
                <div className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 overflow-hidden">
                  <canvas
                    ref={canvasRef}
                    width={340}
                    height={140}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                    className="w-full h-[140px] cursor-crosshair touch-none"
                  />
                </div>
              </div>
            )}

            {signMethod === 'auto' && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center space-y-2">
                <span className="text-[11px] text-slate-500 block">
                  Xem trước chữ ký số tự động & con dấu pháp nhân:
                </span>
                <img
                  src={generateAutoSignatureDataUrl(
                    signerName,
                    signerTitle,
                    signingParty === 'PARTY_B' ? includeRedSeal : false,
                    entityCode
                  )}
                  alt="Preview chữ ký số tự động"
                  className="mx-auto max-h-32 border border-slate-200 bg-white rounded-lg p-1"
                />
              </div>
            )}

            {signMethod === 'upload' && (
              <div className="space-y-2 text-xs">
                <label className="block p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center cursor-pointer hover:bg-slate-100">
                  <Upload className="w-5 h-5 text-blue-600 mx-auto mb-1" />
                  <span className="font-semibold text-slate-700 block">
                    Chọn file ảnh chữ ký / con dấu (PNG, JPG)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Nếu chưa chọn ảnh, hệ thống sẽ tự động sinh chữ ký số theo họ tên
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                {uploadedImage && (
                  <img
                    src={uploadedImage}
                    alt="Uploaded signature"
                    className="mx-auto max-h-28 rounded border border-slate-200 bg-white p-1"
                  />
                )}
              </div>
            )}

            {/* Confirm Button */}
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmSignature}
              className={`w-full py-3 px-4 rounded-xl text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 ${
                signingParty === 'PARTY_B'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting
                ? 'Đang ký số & Lưu Firestore...'
                : signingParty === 'PARTY_B'
                ? `Xác Nhận Ký Duyệt & Đóng Dấu Bên B (${company.shortName})`
                : 'Xác Nhận Ký Duyệt Đại Diện Bên A (Khách Hàng)'}
            </button>

            <div className="text-[11px] text-slate-500 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
              <strong>Cơ chế Không Chặn (Zero-Block Signing):</strong> Nếu bạn bấm{' '}
              <em>"Xác nhận ký duyệt"</em> ngay mà chưa vẽ trên khung Canvas, hệ thống sẽ tự động khởi tạo
              chữ ký số hợp lệ từ họ tên <strong>{signerName}</strong>{' '}
              {signingParty === 'PARTY_B' && includeRedSeal ? 'kèm Con dấu đỏ pháp nhân MIG ' : ''}và lưu
              trực tiếp lên Firestore (<code>merge: true</code>).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
