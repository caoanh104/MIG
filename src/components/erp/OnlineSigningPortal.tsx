import React, { useState, useRef, useEffect } from 'react';
import {
  FileSignature,
  CheckCircle2,
  ShieldCheck,
  Printer,
  Copy,
  ArrowLeft,
  Building2,
  UserCheck,
  PenTool,
  FileText,
  Sparkles,
  RotateCcw,
  Check,
  Stamp,
  Upload,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import {
  getCompanyProfile,
  numberToVietnameseWords,
  generateRedSealSvgString,
  generateAutoSignatureDataUrl,
  escapeHtmlStrict,
} from '../../config/company';
import { isWrongRepresentativeName, wrongRepresentativeWarning } from '../../utils/companyRepresentative';
import { RepresentativeNotice } from './RepresentativeNotice';
import {
  printQuoteA4,
  exportQuoteToWord,
  printContractA4,
  exportContractToWord,
  printAcceptanceA4,
  exportAcceptanceToWord,
  printPaymentRequestA4,
  exportPaymentRequestToWord,
  printLiquidationA4,
  exportLiquidationToWord,
} from '../../utils/wordExportUtils';
import {
  fetchErpDocumentById,
  fetchSigningCapabilityToken,
  saveErpDocument,
  submitPartyAProof,
  updateErpDocumentFields,
} from '../../lib/firebase';
import {
  ERPQuote,
  ERPContract,
  SigningDocumentType,
  DigitalSignatureInfo,
} from '../../types/erp';
import { customerReleaseBlock, quoteMayPublish } from '../../utils/quoteIssue';
import { friendlyError } from '../../utils/friendlyError';
import { copyContractLink, copyQuoteLink } from '../../lib/signingSnapshotApi';
import { placeCustomerSignature, signatureFor } from '../../utils/customerSignature';

interface OnlineSigningPortalProps {
  docType: SigningDocumentType;
  docId: string;
  subId?: string;
  token?: string;
  quotes?: ERPQuote[];
  contracts?: ERPContract[];
  onUpdateQuote?: (quote: ERPQuote) => Promise<void>;
  onUpdateContract?: (contract: ERPContract) => Promise<void>;
  onClose?: () => void;
  getPublicSigningUrl?: (type: SigningDocumentType, docId: string, subId?: string) => string;
  onShowToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const OnlineSigningPortal: React.FC<OnlineSigningPortalProps> = ({
  docType,
  docId,
  subId,
  token,
  quotes: propQuotes,
  contracts: propContracts,
  onUpdateQuote,
  onUpdateContract,
  onClose,
  getPublicSigningUrl: propGetPublicSigningUrl,
  onShowToast,
}) => {
  const erp = useERP();
  const quotes = propQuotes || erp.quotes;
  const contracts = propContracts || erp.contracts;
  const upsertQuote = onUpdateQuote || erp.upsertQuote;
  const upsertContract = onUpdateContract || erp.upsertContract;
  const getPublicSigningUrl = propGetPublicSigningUrl || erp.getPublicSigningUrl;
  const { currentUser, canSignSeal } = erp;

  const [fetchedQuote, setFetchedQuote] = useState<ERPQuote | null>(null);
  const [fetchedContract, setFetchedContract] = useState<ERPContract | null>(null);
  /** Hợp đồng đọc thẳng từ máy chủ khi nhân sự mở trang ký. */
  const [liveContract, setLiveContract] = useState<ERPContract | null>(null);
  /** Báo giá thật khi nhân sự mở trang ký mà danh sách trong máy chưa có. */
  const [liveQuote, setLiveQuote] = useState<ERPQuote | null>(null);
  const [tokenVerifiedFromFirestore, setTokenVerifiedFromFirestore] = useState(false);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);

  const effectiveToken =
    token ||
    (typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('token') || undefined
      : undefined);

  const isQuoteDoc = docType === 'quote';
  const isStaff = Boolean(currentUser && currentUser.accountKind !== 'CUSTOMER');
  const localQuote = isQuoteDoc ? quotes.find((q) => q.id === docId || q.code === docId) : undefined;
  const localContract = !isQuoteDoc ? contracts.find((c) => c.id === docId || c.code === docId) : undefined;

  useEffect(() => {
    let cancelled = false;
    const loadTargetDoc = async () => {
      setIsLoadingDoc(true);
      try {
        // Nhân sự ký trên hợp đồng thật: bản chụp có thể cũ, lưu lại sẽ ghi đè hợp đồng.
        if (isStaff && !isQuoteDoc) {
          const remote = await fetchErpDocumentById<ERPContract>('erp_contracts', localContract?.id || docId);
          if (remote) {
            if (!cancelled) setLiveContract(placeCustomerSignature({ ...remote, id: localContract?.id || docId }));
            return;
          }
        }
        // Bản trên liên kết không có phần nội bộ của báo giá: nhân sự luôn dùng báo giá thật.
        if (isStaff && isQuoteDoc) {
          if (localQuote) return;
          const remote = await fetchErpDocumentById<ERPQuote>('erp_quotes', docId);
          if (remote) {
            if (!cancelled) setLiveQuote(remote);
            return;
          }
        }
        if (effectiveToken) {
          const cap = await fetchSigningCapabilityToken<ERPQuote | ERPContract>(effectiveToken);
          if (!cancelled && cap && cap.status === 'ACTIVE' && cap.payload) {
            if (isQuoteDoc && cap.docType === 'quote' && (cap.docId === docId || (cap.payload as ERPQuote).code === docId)) {
              setFetchedQuote(cap.payload as ERPQuote);
              setTokenVerifiedFromFirestore(true);
              setIsLoadingDoc(false);
              return;
            }
            if (!isQuoteDoc && (cap.docId === docId || (cap.payload as ERPContract).code === docId)) {
              setFetchedContract(cap.payload as ERPContract);
              setTokenVerifiedFromFirestore(true);
              setIsLoadingDoc(false);
              return;
            }
          }
        }

        if (currentUser) {
          if (isQuoteDoc && !localQuote && docId) {
            const remote = await fetchErpDocumentById<ERPQuote>('erp_quotes', docId);
            if (!cancelled) setFetchedQuote(remote);
          } else if (!isQuoteDoc && !localContract && docId) {
            const remote = await fetchErpDocumentById<ERPContract>('erp_contracts', docId);
            if (!cancelled) setFetchedContract(remote);
          }
        }
      } finally {
        if (!cancelled) {
          setIsLoadingDoc(false);
        }
      }
    };
    loadTargetDoc();
    return () => {
      cancelled = true;
    };
  }, [isQuoteDoc, isStaff, docId, effectiveToken, currentUser, localQuote, localContract]);

  const staffQuote = isStaff ? localQuote || liveQuote : null;
  const quote = staffQuote || fetchedQuote || localQuote || undefined;
  const contract = (isStaff && liveContract) || fetchedContract || localContract || undefined;
  const rootDoc = isQuoteDoc ? quote : contract;

  const entity = (rootDoc?.entity || 'MIG') as 'MIG' | 'MVN' | 'MSG';
  const company = getCompanyProfile(entity);

  const acceptanceSubDoc =
    (docType === 'acceptance' || docType === 'handover') && contract
      ? contract.acceptances.find((a) => a.id === subId) ||
        (!subId ? contract.acceptances[0] : undefined)
      : undefined;
  const paymentReqSubDoc =
    docType === 'paymentRequest' && contract
      ? (contract.paymentRequests || []).find((p) => p.id === subId) ||
        (!subId ? contract.paymentRequests?.[0] : undefined)
      : undefined;
  const liquidationSubDoc =
    docType === 'liquidation' && contract ? contract.liquidation : undefined;

  // Liên kết trỏ tới một chứng từ chưa có trên bản khách đang xem: báo rõ, không hiện chứng từ khác thay vào.
  const missingSubDoc =
    !contract
      ? ''
      : docType === 'paymentRequest' && !paymentReqSubDoc
      ? 'đề nghị thanh toán'
      : docType === 'acceptance' && !acceptanceSubDoc
      ? 'biên bản nghiệm thu'
      : docType === 'handover' && !acceptanceSubDoc
      ? 'biên bản bàn giao'
      : docType === 'liquidation' && !liquidationSubDoc
      ? 'biên bản thanh lý'
      : '';

  // Khách đăng nhập cổng không phải nhân sự: rules chỉ nhận chữ ký Bên A từ liên kết MIG gửi, mở khi chưa đăng nhập.
  const isPortalCustomer = Boolean(currentUser) && !isStaff;
  const portalSignNote = isPortalCustomer
    ? `Tài khoản cổng khách chỉ xem được chứng từ, chưa ký được. Để ký, hãy bấm Thoát rồi mở liên kết ký mà ${company.shortName} đã gửi cho anh/chị.`
    : '';
  const isInternalAuthorized = isStaff;
  const isTokenValid = Boolean(
    isInternalAuthorized ||
      isPortalCustomer ||
      tokenVerifiedFromFirestore ||
      (rootDoc && rootDoc.signToken && effectiveToken && rootDoc.signToken === effectiveToken)
  );

  // External visitors are strictly locked to PARTY_A; PARTY_B requires authenticated internal user with canSignSeal
  const isInternalStaffUser = isStaff;
  const canSignAsPartyA = !isInternalStaffUser;
  const canSignAsPartyB = Boolean(isInternalStaffUser && canSignSeal && (isQuoteDoc ? staffQuote : liveContract));

  const [selectedParty, setSelectedParty] = useState<'PARTY_A' | 'PARTY_B'>('PARTY_A');
  const [signerName, setSignerName] = useState('');
  const [signerTitle, setSignerTitle] = useState('');
  const [signMethod, setSignMethod] = useState<'draw' | 'auto' | 'upload'>('draw');
  const [includeRedSeal, setIncludeRedSeal] = useState(true);
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawnOnCanvas, setHasDrawnOnCanvas] = useState(false);
  const [uploadedSigDataUrl, setUploadedSigDataUrl] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [justSigned, setJustSigned] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const customerName = isQuoteDoc
    ? quote?.customerName || 'Khách hàng'
    : contract?.partnerName || 'Khách hàng';
  const customerTaxId = isQuoteDoc
    ? quote?.customerTaxId || 'Đang cập nhật'
    : contract?.partnerTaxId || 'Đang cập nhật';
  const customerAddress = isQuoteDoc
    ? quote?.customerAddress || 'Việt Nam'
    : contract?.partnerAddress || 'Việt Nam';
  const customerRep = isQuoteDoc
    ? quote?.customerRep || customerName
    : contract?.partnerRep || customerName;
  const customerPosition = isQuoteDoc
    ? quote?.customerPosition || 'Giám đốc'
    : contract?.partnerPosition || 'Giám đốc';

  useEffect(() => {
    if (!canSignAsPartyB && selectedParty === 'PARTY_B') {
      setSelectedParty('PARTY_A');
    }
    if (!canSignAsPartyA && selectedParty === 'PARTY_A' && canSignAsPartyB) {
      setSelectedParty('PARTY_B');
    }
  }, [canSignAsPartyA, canSignAsPartyB, selectedParty]);

  useEffect(() => {
    if (!rootDoc) return;
    if (selectedParty === 'PARTY_A') {
      setSignerName(customerRep);
      setSignerTitle(customerPosition);
      setIncludeRedSeal(false);
      if (!canSignAsPartyB && signMethod === 'auto') {
        setSignMethod('draw');
      }
    } else {
      setSignerName(company.representativeName);
      setSignerTitle(company.representativeTitle);
      setIncludeRedSeal(company.representativeConfirmed);
      if (!company.representativeConfirmed && signMethod === 'auto') setSignMethod('draw');
    }
  }, [selectedParty, rootDoc?.id, customerRep, customerPosition, company.representativeName, company.representativeTitle, company.representativeConfirmed, canSignAsPartyB]);

  // Synchronize canvas internal pixel dimensions with clientWidth to prevent pointer offset (Finding #18)
  const initOrClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width || 340));
    const height = 140;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = selectedParty === 'PARTY_B' ? '#dc2626' : '#1d4ed8';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasDrawnOnCanvas(false);
  };

  useEffect(() => {
    initOrClearCanvas();
    const handleResize = () => initOrClearCanvas();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [signMethod, selectedParty]);

  const handleUploadSignatureFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSignError(null);
    const allowedMime = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedMime.includes(file.type)) {
      const msg = 'Chỉ chấp nhận ảnh chữ ký định dạng PNG, JPG hoặc WEBP.';
      setSignError(msg);
      if (onShowToast) onShowToast(msg, 'error');
      return;
    }
    if (file.size > 100 * 1024) {
      const msg = 'Dung lượng ảnh chữ ký phải nhỏ hơn 100KB để đảm bảo an toàn lưu trữ.';
      setSignError(msg);
      if (onShowToast) onShowToast(msg, 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedSigDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const getCoordinates = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (rect.width || 1);
    const scaleY = canvas.height / (rect.height || 1);
    if ('touches' in e) {
      const touch = e.touches[0] || e.changedTouches[0];
      return {
        x: (touch.clientX - rect.left) * scaleX,
        y: (touch.clientY - rect.top) * scaleY,
      };
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoordinates(e, canvas);
    ctx.strokeStyle = selectedParty === 'PARTY_B' ? '#dc2626' : '#1d4ed8';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasDrawnOnCanvas(true);
    setSignError(null);
  };

  const draw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if ('touches' in e) {
      e.preventDefault();
    }
    const { x, y } = getCoordinates(e, canvas);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  if (isLoadingDoc) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <h2 className="text-lg font-bold mb-1">Đang tải hồ sơ ký số...</h2>
          <p className="text-xs text-slate-400">Đang xác thực mã chứng từ và chữ ký bảo mật.</p>
        </div>
      </div>
    );
  }

  if (!rootDoc) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center">
          <FileSignature className="w-14 h-14 text-amber-400 mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">Không tìm thấy hồ sơ ký số</h2>
          <p className="text-sm text-slate-400 mb-6">
            Mã chứng từ <span className="text-white font-mono">{docId}</span> không tồn tại hoặc đã bị thu hồi.
          </p>
          {onClose && erp.currentUser && (
            <button
              onClick={onClose}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm"
            >
              {isStaff ? 'Quay lại ERP' : 'Quay lại'}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!isTokenValid) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-rose-500/40 rounded-2xl p-8 text-center">
          <Lock className="w-14 h-14 text-rose-400 mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">Liên kết ký số không hợp lệ hoặc thiếu Token bảo mật</h2>
          <p className="text-sm text-slate-400 mb-6">
            Để đảm bảo an toàn pháp lý, cổng ký số bên ngoài yêu cầu đường dẫn có đính kèm mã xác thực hợp lệ do hệ thống cấp.
          </p>
          {onClose && (
            <button
              onClick={onClose}
              className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-semibold text-sm"
            >
              Đóng cửa sổ
            </button>
          )}
        </div>
      </div>
    );
  }

  if (missingSubDoc) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center">
          <FileSignature className="w-14 h-14 text-amber-400 mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">Liên kết chưa có {missingSubDoc} này</h2>
          <p className="text-sm text-slate-400 mb-6">
            Hợp đồng <span className="text-white font-mono">{contract?.code}</span> trên liên kết này chưa được cập nhật hoặc chứng từ đã bị
            hủy. {isInternalAuthorized ? 'Hãy mở lại hợp đồng để kiểm tra.' : `Vui lòng liên hệ ${company.shortName} để nhận bản mới.`}
          </p>
          {onClose && currentUser && (
            <button
              onClick={onClose}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm"
            >
              {isStaff ? 'Quay lại ERP' : 'Quay lại'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const getActiveSignatures = (): {
    partyA?: DigitalSignatureInfo;
    partyB?: DigitalSignatureInfo;
  } => {
    if (isQuoteDoc && quote) {
      return { partyA: quote.partyASignature, partyB: quote.partyBSignature };
    }
    if ((docType === 'acceptance' || docType === 'handover') && acceptanceSubDoc) {
      return { partyA: acceptanceSubDoc.partyASignature, partyB: acceptanceSubDoc.partyBSignature };
    }
    if (docType === 'paymentRequest' && paymentReqSubDoc) {
      return { partyA: paymentReqSubDoc.partyASignature, partyB: paymentReqSubDoc.partyBSignature };
    }
    if (docType === 'liquidation' && liquidationSubDoc) {
      return { partyA: liquidationSubDoc.partyASignature, partyB: liquidationSubDoc.partyBSignature };
    }
    return { partyA: contract?.partyASignature, partyB: contract?.partyBSignature };
  };

  const { partyA: partyASig, partyB: partyBSig } = getActiveSignatures();
  const wrongRepresentative = wrongRepresentativeWarning(entity, partyBSig);
  const partyADone = Boolean(partyASig?.signed);
  const partyBDone = Boolean(partyBSig?.signed);
  const isFullySigned = partyADone && partyBDone;
  const signingStatusLabel = isFullySigned
    ? 'Đã hoàn tất chữ ký của cả 2 bên'
    : partyBDone && !partyADone
    ? 'Bên B đã ký — khách hàng (Bên A) chưa ký'
    : partyADone && !partyBDone
    ? 'Khách hàng đã ký — chờ Ban Giám đốc (Bên B) ký'
    : 'Chưa có chữ ký của hai bên';

  const handleConfirmSign = async () => {
    setSignError(null);

    if (!agreedTerms) {
      const msg = 'Vui lòng tích xác nhận đồng ý giá trị pháp lý của chữ ký điện tử trước khi ký.';
      setSignError(msg);
      if (onShowToast) onShowToast(msg, 'error');
      return;
    }

    if (selectedParty === 'PARTY_A' && !canSignAsPartyA) {
      const msg = 'Nhân viên nội bộ không được ký thay khách hàng (Bên A). Chỉ khách hàng mới ký tư cách Bên A.';
      setSignError(msg);
      if (onShowToast) onShowToast(msg, 'error');
      return;
    }
    if (portalSignNote) {
      setSignError(portalSignNote);
      return;
    }
    if (selectedParty === 'PARTY_B' && !canSignAsPartyB) {
      const msg = 'Chỉ người dùng nội bộ có thẩm quyền ký đóng dấu mới được ký đại diện Bên B.';
      setSignError(msg);
      if (onShowToast) onShowToast(msg, 'error');
      return;
    }

    const effectiveName =
      signerName.trim() ||
      (selectedParty === 'PARTY_B' ? company.representativeName : customerRep);
    const effectiveTitle =
      signerTitle.trim() ||
      (selectedParty === 'PARTY_B' ? company.representativeTitle : customerPosition);

    // Chưa xác nhận người đại diện: người ký tự ghi tên, tự ký tay, không có con dấu tự động.
    if (selectedParty === 'PARTY_B' && !company.representativeConfirmed) {
      const issue = !effectiveName || !effectiveTitle
        ? 'Hãy ghi họ tên và chức danh người ký.'
        : isWrongRepresentativeName(entity, effectiveName)
        ? `${effectiveName} là người đại diện của MIG, chưa được xác nhận là người đại diện của ${company.name}.`
        : signMethod === 'auto' || includeRedSeal
        ? 'Chưa xác nhận người đại diện nên chỉ ký tay hoặc tải ảnh chữ ký, không đóng dấu tự động.'
        : '';
      if (issue) {
        setSignError(issue);
        if (onShowToast) onShowToast(issue, 'error');
        return;
      }
    }

    let finalSignatureUrl = '';

    if (signMethod === 'draw') {
      if (!hasDrawnOnCanvas || !canvasRef.current) {
        const msg = 'Vui lòng ký trực tiếp lên khung vẽ chữ ký trước khi bấm xác nhận.';
        setSignError(msg);
        if (onShowToast) onShowToast(msg, 'error');
        return;
      }
      finalSignatureUrl = canvasRef.current.toDataURL('image/png');
    } else if (signMethod === 'upload') {
      if (!uploadedSigDataUrl) {
        const msg = 'Vui lòng tải lên hình ảnh chữ ký hợp lệ (< 100KB) trước khi bấm xác nhận.';
        setSignError(msg);
        if (onShowToast) onShowToast(msg, 'error');
        return;
      }
      finalSignatureUrl = uploadedSigDataUrl;
    } else if (signMethod === 'auto') {
      if (!canSignAsPartyB && selectedParty === 'PARTY_A') {
        const msg = 'Khách hàng ký đối ngoại (Bên A) bắt buộc ký tay trên màn hình cảm ứng hoặc tải ảnh chữ ký thật.';
        setSignError(msg);
        if (onShowToast) onShowToast(msg, 'error');
        return;
      }
      finalSignatureUrl = generateAutoSignatureDataUrl(
        effectiveName,
        effectiveTitle,
        selectedParty === 'PARTY_B' && includeRedSeal,
        entity
      );
    }

    // If Party B internal authorized user drew/uploaded signature and chose red seal, embed seal safely with strict escaping
    if (selectedParty === 'PARTY_B' && canSignAsPartyB && includeRedSeal && signMethod !== 'auto') {
      const sealSvg = generateRedSealSvgString(entity);
      const safeName = escapeHtmlStrict(effectiveName);
      const safeTitle = escapeHtmlStrict(effectiveTitle);
      const compositeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="150" viewBox="0 0 340 150">
        <g transform="translate(8, 5) scale(0.65)">
          ${sealSvg.replace(/<svg[^>]*>|<\/svg>/g, '')}
        </g>
        <image href="${finalSignatureUrl}" x="105" y="15" width="225" height="95" preserveAspectRatio="xMidYMid meet" />
        <text x="215" y="128" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#b91c1c">${safeName}</text>
        <text x="215" y="142" text-anchor="middle" font-family="Arial, sans-serif" font-size="9" fill="#475569">${safeTitle}</text>
      </svg>`;
      finalSignatureUrl = `data:image/svg+xml;utf8,${encodeURIComponent(compositeSvg)}`;
    }

    const sigObj: DigitalSignatureInfo = {
      signed: true,
      signerName: effectiveName,
      signerTitle: effectiveTitle,
      signedAt: new Date().toLocaleString('vi-VN'),
      signatureDataUrl: finalSignatureUrl,
      method: signMethod,
      hasRedSeal: selectedParty === 'PARTY_B' && includeRedSeal,
      ipOrDevice: isInternalAuthorized ? 'Chữ ký nội bộ MIG' : 'Mã xác minh bên ngoài',
    };

    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      if (isQuoteDoc && quote) {
        const nextStatus =
          selectedParty === 'PARTY_A' && quote.status === 'SENT'
            ? 'ACCEPTED'
            : quote.status === 'DRAFT' && selectedParty === 'PARTY_B'
            ? 'APPROVED'
            : quote.status;
        const updatedQuote: ERPQuote = {
          ...quote,
          partyASignature: selectedParty === 'PARTY_A' ? sigObj : quote.partyASignature,
          partyBSignature: selectedParty === 'PARTY_B' ? sigObj : quote.partyBSignature,
          status: nextStatus,
          updatedAt: nowIso,
        };
        if (!isInternalAuthorized && selectedParty === 'PARTY_A' && effectiveToken) {
          await submitPartyAProof({
            docId: quote.id,
            token: effectiveToken,
            partyASignature: sigObj,
            status: nextStatus,
          });
          await updateErpDocumentFields('erp_quotes', quote.id, {
            partyASignature: sigObj,
            status: nextStatus,
            updatedAt: nowIso,
          });
        } else {
          await upsertQuote(updatedQuote);
        }
        if (liveQuote) setLiveQuote(updatedQuote);
        if (fetchedQuote) setFetchedQuote(updatedQuote);
      } else if (contract) {
        let updatedContract: ERPContract = { ...contract, updatedAt: nowIso };
        if (docType === 'acceptance' || docType === 'handover') {
          updatedContract.acceptances = contract.acceptances.map((a) => {
            if (acceptanceSubDoc && a.id === acceptanceSubDoc.id) {
              const nextA = selectedParty === 'PARTY_A' ? sigObj : a.partyASignature;
              const nextB = selectedParty === 'PARTY_B' ? sigObj : a.partyBSignature;
              return {
                ...a,
                partyASignature: nextA,
                partyBSignature: nextB,
                status: nextA?.signed && nextB?.signed ? 'SIGNED' : 'PENDING',
              };
            }
            return a;
          });
        } else if (docType === 'paymentRequest') {
          updatedContract.paymentRequests = contract.paymentRequests.map((p) => {
            if (paymentReqSubDoc && p.id === paymentReqSubDoc.id) {
              const nextA = selectedParty === 'PARTY_A' ? sigObj : p.partyASignature;
              const nextB = selectedParty === 'PARTY_B' ? sigObj : p.partyBSignature;
              return {
                ...p,
                partyASignature: nextA,
                partyBSignature: nextB,
                status: nextB?.signed && p.status === 'PENDING' ? 'APPROVED' : p.status,
              };
            }
            return p;
          });
        } else if (docType === 'liquidation' && contract.liquidation) {
          const nextA =
            selectedParty === 'PARTY_A' ? sigObj : contract.liquidation.partyASignature;
          const nextB =
            selectedParty === 'PARTY_B' ? sigObj : contract.liquidation.partyBSignature;
          updatedContract.liquidation = {
            ...contract.liquidation,
            partyASignature: nextA,
            partyBSignature: nextB,
            status: nextA?.signed && nextB?.signed ? 'LIQUIDATED' : contract.liquidation.status,
          };
        } else {
          updatedContract.partyASignature =
            selectedParty === 'PARTY_A' ? sigObj : contract.partyASignature;
          updatedContract.partyBSignature =
            selectedParty === 'PARTY_B' ? sigObj : contract.partyBSignature;
        }
        const acceptanceTarget =
          (docType === 'acceptance' || docType === 'handover') && acceptanceSubDoc
            ? updatedContract.acceptances.find((item) => item.id === acceptanceSubDoc.id)
            : undefined;
        if (!isInternalAuthorized && selectedParty === 'PARTY_A' && effectiveToken && acceptanceTarget) {
          await submitPartyAProof({
            docId: acceptanceTarget.id,
            token: effectiveToken,
            partyASignature: sigObj,
            status: acceptanceTarget.status,
          });
          await updateErpDocumentFields('erp_acceptances', acceptanceTarget.id, {
            partyASignature: sigObj,
            status: acceptanceTarget.status,
            updatedAt: nowIso,
          });
        } else if (!isInternalAuthorized && selectedParty === 'PARTY_A' && effectiveToken) {
          // Ký đề nghị hoặc thanh lý thì ghi rõ chứng từ, để hợp đồng không hiện là đã ký.
          const subDoc = paymentReqSubDoc || liquidationSubDoc;
          const signature =
            subDoc && (docType === 'paymentRequest' || docType === 'liquidation')
              ? signatureFor(sigObj, docType, subDoc.id, contract)
              : sigObj;
          await submitPartyAProof({
            docId: contract.id,
            token: effectiveToken,
            partyASignature: signature,
            status: String(updatedContract.status || 'pending'),
          });
          await updateErpDocumentFields('erp_contracts', contract.id, {
            partyASignature: signature,
            status: updatedContract.status,
            updatedAt: nowIso,
          });
        } else {
          await upsertContract(updatedContract);
          if (acceptanceTarget) {
            await saveErpDocument('erp_acceptances', {
              ...acceptanceTarget,
              id: acceptanceTarget.id,
              contractId: contract.id,
              customerName: contract.partnerName,
              customerEmail: contract.customerEmail,
              viewerEmails: contract.viewerEmails || [],
              updatedAt: nowIso
            });
          }
        }
        if (liveContract) setLiveContract(updatedContract);
        if (fetchedContract) setFetchedContract(updatedContract);
      }

      setJustSigned(true);
      if (onShowToast) {
        onShowToast(
          `Đã ký số thành công (${selectedParty === 'PARTY_A' ? 'Đại diện Bên A - Khách hàng' : 'Đại diện Bên B - ' + company.shortName})!`,
          'success'
        );
      }
    } catch (err: any) {
      const msg =
        !isInternalAuthorized && /permission/i.test(`${err?.code} ${err?.message}`)
          ? `Liên kết này đã được thay bằng liên kết khác hoặc đã bị thu hồi. Vui lòng liên hệ ${company.shortName} để nhận liên kết mới.`
          : friendlyError(err, 'Chưa lưu được chữ ký. Kiểm tra mạng rồi thử lại.');
      setSignError(msg);
      if (onShowToast) onShowToast(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const publicUrl = getPublicSigningUrl(docType, rootDoc.id, subId);

  const quoteReleaseBlock = isQuoteDoc && quote
    ? (!quoteMayPublish(quote)
      ? 'Gửi báo giá cho khách trước khi in, xuất Word hoặc sao chép link ký.'
      : customerReleaseBlock(quote, erp.approvals || []))
    : '';
  const blockQuoteRelease = () => {
    if (!quoteReleaseBlock) return false;
    if (onShowToast) onShowToast(quoteReleaseBlock, 'error');
    return true;
  };

  const handleCopyPublicLink = async () => {
    if (isQuoteDoc && blockQuoteRelease()) return;
    if (!isQuoteDoc && contract) {
      if (!(await copyContractLink(contract, publicUrl, acceptanceSubDoc))) return;
    } else if (isQuoteDoc && isStaff) {
      if (!(await copyQuoteLink(rootDoc.id, publicUrl))) return;
    } else navigator.clipboard.writeText(publicUrl);
    setCopiedLink(true);
    if (onShowToast) {
      onShowToast('Đã sao chép đường link Ký số Online bảo mật để gửi cho Khách hàng!', 'info');
    }
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handlePrintCurrentDoc = () => {
    if (isQuoteDoc && quote) {
      if (blockQuoteRelease()) return;
      return printQuoteA4(quote);
    }
    if (!contract) return;
    if ((docType === 'acceptance' || docType === 'handover') && acceptanceSubDoc) {
      return printAcceptanceA4(contract, acceptanceSubDoc);
    }
    if (docType === 'paymentRequest' && paymentReqSubDoc) {
      return printPaymentRequestA4(contract, paymentReqSubDoc);
    }
    if (docType === 'liquidation' && liquidationSubDoc) {
      return printLiquidationA4(contract, liquidationSubDoc);
    }
    return printContractA4(contract);
  };

  const handleExportWordCurrentDoc = () => {
    if (isQuoteDoc && quote) {
      if (blockQuoteRelease()) return;
      return exportQuoteToWord(quote);
    }
    if (!contract) return;
    if ((docType === 'acceptance' || docType === 'handover') && acceptanceSubDoc) {
      return exportAcceptanceToWord(contract, acceptanceSubDoc);
    }
    if (docType === 'paymentRequest' && paymentReqSubDoc) {
      return exportPaymentRequestToWord(contract, paymentReqSubDoc);
    }
    if (docType === 'liquidation' && liquidationSubDoc) {
      return exportLiquidationToWord(contract, liquidationSubDoc);
    }
    return exportContractToWord(contract);
  };

  const totalAmountDisplay = isQuoteDoc
    ? quote?.totalAmount || 0
    : docType === 'acceptance' || docType === 'handover'
    ? acceptanceSubDoc?.acceptedValue || contract?.value || 0
    : docType === 'paymentRequest'
    ? paymentReqSubDoc?.requestedAmount || contract?.value || 0
    : docType === 'liquidation'
    ? liquidationSubDoc?.finalContractValue || contract?.value || 0
    : contract?.value || 0;

  const acceptanceItems =
    (docType === 'acceptance' || docType === 'handover') && acceptanceSubDoc
      ? acceptanceSubDoc.items
      : [];
  const acceptanceQtyTotal = acceptanceItems.reduce((sum, it) => sum + (Number(it.acceptedQty) || 0), 0) || 1;
  const displayItems = isQuoteDoc
    ? quote?.items || []
    : acceptanceSubDoc
    ? acceptanceItems.map((it) => {
        const qty = Number(it.acceptedQty) || 0;
        const amount = Math.round(((acceptanceSubDoc.acceptedValue || 0) * qty) / acceptanceQtyTotal);
        return {
          id: it.id,
          itemCode: it.serialRange || 'ĐỢT',
          description: `${it.name} (SL hợp đồng ${it.contractQty}, nghiệm thu đợt này ${it.acceptedQty})`,
          category: 'Thiết bị phần cứng' as const,
          unit: it.unit,
          quantity: qty,
          unitPrice: qty > 0 ? Math.round(amount / qty) : 0,
          amount,
          warrantyMonths: 0
        };
      })
    : contract?.items || [];
  const displayDocCode =
    acceptanceSubDoc?.code ||
    (docType === 'paymentRequest' ? paymentReqSubDoc?.code : undefined) ||
    rootDoc.code;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-16">
      {/* Top Action Bar */}
      <div className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 lg:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onClose && erp.currentUser && (
              <button
                onClick={onClose}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
              >
                <ArrowLeft className="w-4 h-4" />
                {isStaff ? 'Quay lại ERP' : 'Quay lại'}
              </button>
            )}
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-600/20">
                <FileSignature className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white">
                    CỔNG KÝ SỐ ĐIỆN TỬ & ĐÓNG DẤU PHÁP LÝ ONLINE
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    Chữ ký điện tử đã xác minh
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {company.name} • Mã hồ sơ:{' '}
                  <span className="text-blue-400 font-mono font-semibold">{rootDoc.code}</span>
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isInternalAuthorized && (
              <button
                onClick={handleCopyPublicLink}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Đã chép Link gửi Khách</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-blue-400" />
                    <span>Sao chép Link gửi Khách ký</span>
                  </>
                )}
              </button>
            )}

            <button
              onClick={handleExportWordCurrentDoc}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-xs font-semibold text-indigo-300 transition"
            >
              <FileText className="w-3.5 h-3.5" />
              Tải bản Word (.doc)
            </button>

            <button
              onClick={handlePrintCurrentDoc}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              In / Xuất PDF Ký Số
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 lg:px-8 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Real-time A4 Legal Document Preview (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-6 sm:p-10 font-serif">
            {/* National Motto & Company Header */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pb-4 border-b-2 border-slate-900">
              <div className="sm:col-span-6 text-xs space-y-0.5 font-sans">
                <p className="font-extrabold text-blue-900 text-sm uppercase">{company.upperName}</p>
                <p className="text-slate-600">MST: {company.taxId}</p>
                <p className="text-slate-600">Đ/c: {company.address}</p>
                <p className="text-slate-600">
                  Hotline: {company.hotline} | Web: {company.website}
                </p>
              </div>
              <div className="sm:col-span-6 text-center sm:text-right text-xs space-y-0.5">
                <p className="font-bold uppercase tracking-tight">
                  CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                </p>
                <p className="font-bold underline">Độc lập - Tự do - Hạnh phúc</p>
                <p className="italic text-slate-600 pt-1">
                  Hà Nội, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm{' '}
                  {new Date().getFullYear()}
                </p>
              </div>
            </div>

            {/* Document Title */}
            <div className="text-center my-6">
              <h1 className="text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-blue-950">
                {docType === 'quote'
                  ? 'BẢNG BÁO GIÁ KIÊM XÁC NHẬN ĐẶT HÀNG ĐIỆN TỬ'
                  : docType === 'acceptance'
                  ? acceptanceSubDoc?.title || 'BIÊN BẢN NGHIỆM THU KỸ THUẬT'
                  : docType === 'handover'
                  ? acceptanceSubDoc?.title || 'BIÊN BẢN BÀN GIAO THIẾT BỊ'
                  : docType === 'paymentRequest'
                  ? 'GIẤY ĐỀ NGHỊ THANH TOÁN'
                  : docType === 'liquidation'
                  ? 'BIÊN BẢN THANH LÝ HỢP ĐỒNG KINH TẾ'
                  : contract?.description || 'HỢP ĐỒNG KINH TẾ CUNG CẤP THIẾT BỊ & GIẢI PHÁP'}
              </h1>
              <p className="text-xs font-sans font-bold text-slate-600 mt-1">
                Số chứng từ: <span className="text-red-700">{displayDocCode}</span> • Trạng thái ký:{' '}
                <span className="text-emerald-700">{signingStatusLabel}</span>
              </p>
            </div>

            {wrongRepresentative && (
              <p role="alert" className="mb-4 rounded-lg border border-amber-500 bg-amber-50 p-3 text-xs font-semibold leading-relaxed text-amber-900 font-sans">
                {wrongRepresentative}
              </p>
            )}
            {/* Parties Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs font-sans mb-6">
              <div className="space-y-1">
                <p className="font-extrabold text-blue-900 uppercase">
                  BÊN A (BÊN MUA / KHÁCH HÀNG):
                </p>
                <p className="font-bold text-slate-900">{customerName}</p>
                <p className="text-slate-600">Mã số thuế: {customerTaxId}</p>
                <p className="text-slate-600">Địa chỉ: {customerAddress}</p>
                <p className="text-slate-700">
                  Đại diện:{' '}
                  <strong>{partyASig?.signerName || customerRep}</strong> (
                  {partyASig?.signerTitle || customerPosition})
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-extrabold text-red-800 uppercase">
                  BÊN B (ĐƠN VỊ CUNG CẤP - {company.shortName}):
                </p>
                <p className="font-bold text-slate-900">{company.name}</p>
                <p className="text-slate-600">Mã số thuế: {company.taxId}</p>
                <p className="text-slate-600">
                  Tài khoản: {company.bankAccount} - {company.bankName}
                </p>
                <p className="text-slate-700">
                  Đại diện: <strong>{partyBSig?.signerName || company.representativeName || 'Chưa xác nhận'}</strong>
                  {(partyBSig?.signerTitle || company.representativeTitle) && ` (${partyBSig?.signerTitle || company.representativeTitle})`}
                </p>
              </div>
            </div>

            {/* Items Table */}
            {displayItems.length > 0 && (
              <div className="overflow-x-auto mb-5 font-sans">
                <table className="w-full text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="border border-slate-300 px-2.5 py-2 text-center w-10">STT</th>
                      <th className="border border-slate-300 px-3 py-2 text-left">
                        Hạng mục Thiết bị / Giải pháp kỹ thuật
                      </th>
                      <th className="border border-slate-300 px-2.5 py-2 text-center w-16">ĐVT</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-center w-16">SL</th>
                      <th className="border border-slate-300 px-3 py-2 text-right w-28">Đơn giá</th>
                      <th className="border border-slate-300 px-3 py-2 text-right w-32">
                        Thành tiền
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayItems.map((item, idx) => (
                      <tr key={item.id || idx} className="border-b border-slate-200">
                        <td className="border border-slate-300 px-2.5 py-2 text-center font-semibold">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 px-3 py-2">
                          <div className="font-bold text-slate-900">{item.description}</div>
                          <div className="text-[11px] text-slate-600">
                            Mã: {item.itemCode} | {item.category}
                            {item.warrantyMonths ? ` | BH: ${item.warrantyMonths} tháng` : ''}
                          </div>
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-center">
                          {item.unit}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-center font-bold">
                          {item.quantity}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right">
                          {Number(item.unitPrice || 0).toLocaleString('vi-VN')} đ
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-bold text-slate-900">
                          {Number(item.amount || 0).toLocaleString('vi-VN')} đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Financial Summary */}
            <div className="bg-slate-100 rounded-xl p-4 border border-slate-300 font-sans text-xs space-y-1.5 mb-6">
              {isQuoteDoc && quote && (
                <>
                  <div className="flex justify-between text-slate-700">
                    <span>Cộng tiền hàng (trước thuế):</span>
                    <span className="font-semibold">
                      {Number(quote.subtotal || 0).toLocaleString('vi-VN')} đ
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Thuế GTGT (VAT {quote.vatRate}%):</span>
                    <span className="font-semibold">
                      {Number(quote.vatAmount || 0).toLocaleString('vi-VN')} đ
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-sm font-extrabold text-blue-950 pt-1.5 border-t border-slate-300">
                <span>TỔNG GIÁ TRỊ CHỨNG TỪ:</span>
                <span className="text-red-700">
                  {Number(totalAmountDisplay || 0).toLocaleString('vi-VN')} VNĐ
                </span>
              </div>
              <p className="italic text-slate-700 pt-1">
                Bằng chữ: <strong>{numberToVietnameseWords(totalAmountDisplay)}</strong>
              </p>
            </div>

            {/* Dual Electronic Signature Box on Document */}
            <div className="grid grid-cols-2 gap-6 pt-4 border-t-2 border-slate-800 font-sans text-center">
              {/* Party A Box */}
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex flex-col justify-between min-h-[220px]">
                <div>
                  <p className="text-xs font-extrabold uppercase text-blue-950">
                    ĐẠI DIỆN BÊN A (KHÁCH HÀNG)
                  </p>
                  <p className="text-[11px] text-slate-500 italic">
                    (Xác nhận đồng ý đặt hàng & điều khoản)
                  </p>
                </div>

                {partyASig?.signed ? (
                  <div className="my-2 flex flex-col items-center">
                    <div className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold mb-1 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> ĐÃ KÝ SỐ XÁC THỰC (BÊN A)
                    </div>
                    <img
                      src={partyASig.signatureDataUrl}
                      alt="Chữ ký Bên A"
                      className="max-h-24 object-contain my-1"
                    />
                    <p className="text-xs font-bold text-blue-950 mt-1">{partyASig.signerName}</p>
                    <p className="text-[11px] text-slate-600">{partyASig.signerTitle}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Ký lúc: {partyASig.signedAt}
                    </p>
                  </div>
                ) : (
                  <div className="my-6 text-slate-400 text-xs italic">
                    Chưa có chữ ký điện tử Bên A
                    <br />
                    <span className="text-[11px] text-blue-600 font-semibold not-italic">
                      → Chọn "Ký đại diện Bên A" ở cột phải
                    </span>
                  </div>
                )}
              </div>

              {/* Party B Box */}
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex flex-col justify-between min-h-[220px]">
                <div>
                  <p className="text-xs font-extrabold uppercase text-red-800">
                    ĐẠI DIỆN BÊN B ({company.shortName})
                  </p>
                  <p className="text-[11px] text-slate-500 italic">
                    (Ký số pháp nhân & đóng dấu đỏ công ty)
                  </p>
                </div>

                {partyBSig?.signed ? (
                  <div className="my-2 flex flex-col items-center">
                    <div className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[10px] font-bold mb-1 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> {partyBSig.hasRedSeal === false ? 'ĐÃ KÝ (BÊN B)' : 'ĐÃ KÝ SỐ & ĐÓNG DẤU ĐỎ (BÊN B)'}
                    </div>
                    <img
                      src={partyBSig.signatureDataUrl}
                      alt="Chữ ký & Dấu đỏ Bên B"
                      className="max-h-28 object-contain my-1"
                    />
                    <p className="text-xs font-bold text-red-800 mt-1">{partyBSig.signerName}</p>
                    <p className="text-[11px] text-slate-600">{partyBSig.signerTitle}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Ký lúc: {partyBSig.signedAt}
                    </p>
                  </div>
                ) : (
                  <div className="my-6 text-slate-400 text-xs italic">
                    Chưa đóng dấu ký số Bên B
                    <br />
                    <span className="text-[11px] text-red-600 font-semibold not-italic">
                      {canSignAsPartyB
                        ? '→ Chọn "Ký & Đóng dấu Bên B" ở cột phải'
                        : '(Chờ Ban Giám đốc ký duyệt nội bộ)'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Interactive Signing Pad & Controls (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Status Banner */}
          <div
            className={`p-4 rounded-2xl border ${
              isFullySigned
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                : 'bg-blue-950/40 border-blue-500/30 text-blue-200'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isFullySigned ? 'bg-emerald-500/20 text-emerald-400' : 'bg-blue-500/20 text-blue-400'
                }`}
              >
                {isFullySigned ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <ShieldCheck className="w-6 h-6" />
                )}
              </div>
              <div className="text-xs space-y-1">
                <p className="font-bold text-sm text-white">
                  {isFullySigned
                    ? 'Hồ sơ đã hoàn tất chữ ký điện tử của cả 2 bên (Bên A & Bên B)'
                    : signingStatusLabel}
                </p>
                <p className="text-slate-300 leading-relaxed">
                  {isFullySigned
                    ? 'Chứng từ đã có đầy đủ chữ ký số song phương. Bạn có thể bấm "In / Xuất PDF Ký Số" hoặc "Tải bản Word (.doc)" ngay phía trên.'
                    : canSignAsPartyB
                    ? 'Tài khoản nội bộ chỉ được ký Bên B (đóng dấu pháp nhân). Không ký thay khách hàng.'
                    : 'Cổng ký số dành cho Khách hàng (Bên A): Vui lòng kiểm tra nội dung chứng từ, vẽ chữ ký tay hoặc tải ảnh chữ ký và bấm xác nhận.'}
                </p>
              </div>
            </div>
          </div>

          {(signError || portalSignNote) && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{signError || portalSignNote}</span>
            </div>
          )}

          {/* Signing Box */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-xl">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                1. Chọn tư cách pháp nhân ký duyệt
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!canSignAsPartyA}
                  onClick={() => canSignAsPartyA && setSelectedParty('PARTY_A')}
                  className={`p-3.5 rounded-xl border text-left transition flex flex-col gap-1 ${
                    !canSignAsPartyA
                      ? 'bg-slate-900/40 border-slate-800 text-slate-600 cursor-not-allowed opacity-60'
                      : selectedParty === 'PARTY_A'
                      ? 'bg-blue-600/20 border-blue-500 text-white shadow-lg shadow-blue-600/10'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-blue-400">
                      BÊN A (KHÁCH HÀNG)
                    </span>
                    {partyASig?.signed && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                  </div>
                  <span className="text-xs font-semibold truncate">{customerName}</span>
                  <span className="text-[10px] text-slate-400">
                    {partyASig?.signed ? 'Đã ký (Có thể ký cập nhật lại)' : 'Chưa ký xác nhận'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!canSignAsPartyB}
                  onClick={() => canSignAsPartyB && setSelectedParty('PARTY_B')}
                  className={`p-3.5 rounded-xl border text-left transition flex flex-col gap-1 ${
                    !canSignAsPartyB
                      ? 'bg-slate-900/40 border-slate-800 text-slate-600 cursor-not-allowed opacity-60'
                      : selectedParty === 'PARTY_B'
                      ? 'bg-red-600/20 border-red-500 text-white shadow-lg shadow-red-600/10'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-red-400">
                      BÊN B ({company.shortName})
                    </span>
                    {partyBSig?.signed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      !canSignAsPartyB && <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </div>
                  <span className="text-xs font-semibold truncate">
                    {company.representativeName || 'Chưa xác nhận người đại diện'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {!canSignAsPartyB
                      ? 'Yêu cầu quyền ký nội bộ'
                      : partyBSig?.signed
                      ? 'Đã đóng dấu đỏ (Ký lại)'
                      : `Ký & Đóng dấu đỏ ${company.id}`}
                  </span>
                </button>
              </div>
            </div>

            {/* Signer Full Name & Title */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Họ và tên người ký <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Nhập họ tên người đại diện..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Chức vụ pháp lý
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={signerTitle}
                    onChange={(e) => setSignerTitle(e.target.value)}
                    placeholder="VD: Tổng Giám đốc / Giám đốc..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Signature Mode Selector */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  2. Phương thức tạo chữ ký số
                </label>
                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSignMethod('draw')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      signMethod === 'draw'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <PenTool className="w-3 h-3" />
                    Vẽ chữ ký tay
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignMethod('upload')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      signMethod === 'upload'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    Tải ảnh chữ ký
                  </button>
                  {canSignAsPartyB && (selectedParty === 'PARTY_A' || company.representativeConfirmed) && (
                    <button
                      type="button"
                      onClick={() => setSignMethod('auto')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                        signMethod === 'auto'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Chữ ký số PKI
                    </button>
                  )}
                </div>
              </div>

              {signMethod === 'draw' ? (
                <div className="space-y-2">
                  <div className="relative bg-white rounded-xl border-2 border-slate-700 overflow-hidden">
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
                    {!hasDrawnOnCanvas && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-slate-400 text-xs italic">
                        Ký trực tiếp vào vùng trắng này (hỗ trợ chuột & màn hình cảm ứng điện thoại)
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={initOrClearCanvas}
                      className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white text-[11px] font-semibold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Ký lại
                    </button>
                  </div>
                </div>
              ) : signMethod === 'upload' ? (
                <div className="bg-white rounded-xl p-4 border-2 border-slate-700 flex flex-col items-center justify-center min-h-[140px] space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadSignatureFile}
                    className="hidden"
                  />
                  {uploadedSigDataUrl ? (
                    <>
                      <img
                        src={uploadedSigDataUrl}
                        alt="Uploaded Signature"
                        className="max-h-24 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold"
                      >
                        Đổi ảnh chữ ký khác
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex flex-col items-center gap-1.5 text-slate-600 hover:text-blue-600 transition"
                    >
                      <Upload className="w-7 h-7 text-blue-600" />
                      <span className="text-xs font-bold">
                        Bấm để chọn ảnh chữ ký nền trong suốt (PNG/JPG &lt; 100KB)
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-white rounded-xl p-4 border-2 border-slate-700 flex flex-col items-center justify-center min-h-[140px]">
                  <img
                    src={generateAutoSignatureDataUrl(
                      signerName || company.representativeName,
                      signerTitle || company.representativeTitle,
                      selectedParty === 'PARTY_B' && includeRedSeal,
                      entity
                    )}
                    alt="Auto Signature Preview"
                    className="max-h-28 object-contain"
                  />
                  <span className="text-[11px] text-slate-500 mt-1">
                    Xem trước chữ ký điện tử tự động (Chuẩn e-Sign PKI)
                  </span>
                </div>
              )}
            </div>

            {/* Option to include Red Corporate Seal for Party B */}
            {selectedParty === 'PARTY_B' && canSignAsPartyB && <RepresentativeNotice entity={entity} />}
            {selectedParty === 'PARTY_B' && canSignAsPartyB && company.representativeConfirmed && (
              <label className="flex items-center justify-between p-3 rounded-xl bg-red-950/30 border border-red-500/30 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Stamp className="w-5 h-5 text-red-400" />
                  <div>
                    <p className="text-xs font-bold text-red-200">
                      Đóng dấu đỏ pháp nhân {company.shortName}
                    </p>
                    <p className="text-[11px] text-red-300/80">
                      Tự động đóng dấu tròn công ty (MST: {company.taxId}) đè lên chữ ký
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={includeRedSeal}
                  onChange={(e) => setIncludeRedSeal(e.target.checked)}
                  className="w-4 h-4 accent-red-600 rounded"
                />
              </label>
            )}

            {/* Legal Consent Checkbox */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-blue-600 rounded"
              />
              <span className="text-[11px] text-slate-300 leading-relaxed">
                Tôi xác nhận đã đọc, kiểm tra đầy đủ nội dung chứng từ{' '}
                <strong className="text-white">{rootDoc.code}</strong> và đồng ý rằng chữ ký điện
                tử này có đầy đủ giá trị pháp lý tương đương chữ ký tươi và con dấu theo Luật Giao
                dịch Điện tử Việt Nam.
              </span>
            </label>

            {/* Primary Sign Button */}
            <button
              type="button"
              onClick={handleConfirmSign}
              disabled={isSubmitting || Boolean(portalSignNote)}
              className={`w-full disabled:opacity-50 py-3.5 px-5 rounded-xl font-extrabold text-sm text-white shadow-xl transition flex items-center justify-center gap-2 ${
                selectedParty === 'PARTY_B'
                  ? 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 shadow-red-600/25'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/25'
              }`}
            >
              <FileSignature className="w-5 h-5" />
              {isSubmitting
                ? 'ĐANG MÃ HÓA & ĐÓNG DẤU CHỮ KÝ SỐ...'
                : selectedParty === 'PARTY_B' && !company.representativeConfirmed
                ? `KÝ ĐẠI DIỆN BÊN B (${company.shortName})`
                : selectedParty === 'PARTY_B'
                ? `KÝ SỐ & ĐÓNG DẤU ĐỎ ĐẠI DIỆN BÊN B (${company.shortName})`
                : 'XÁC NHẬN KÝ SỐ ĐẠI DIỆN BÊN A (KHÁCH HÀNG)'}
            </button>

            {justSigned && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Đã cập nhật chữ ký trực tiếp lên chứng từ bên trái!</span>
                </div>
                <button
                  type="button"
                  onClick={handlePrintCurrentDoc}
                  className="underline font-bold text-white hover:text-emerald-200"
                >
                  In PDF ngay
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
