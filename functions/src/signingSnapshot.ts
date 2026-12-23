/**
 * Làm mới bản chụp hợp đồng mà liên kết ký gửi khách đang đọc (erp_signing_tokens). Lõi thuần, không phụ thuộc firebase-admin.
 *
 * - Chỉ chép PUBLIC_KEYS từ hợp đồng trên máy chủ. Trường khác giữ đúng như bản chụp cũ, nên không lộ thêm thông tin nội bộ.
 * - Phần khách đã ký giữ nguyên nội dung lúc ký.
 * - Chỉ chép vào liên kết hiện hành, do người có quyền với hợp đồng lập (isCurrentLink).
 */
import { isActive, isBoard, type Doc, type Who } from './orderFlow';
import { entityOf } from './receiptPosting';

export const TOKEN_COLLECTION = 'erp_signing_tokens';
export const SECRET_COLLECTION = 'erp_signing_secrets';
export const PROOF_COLLECTION = 'erp_party_a_proofs';
export const ACCEPTANCE_COLLECTION = 'erp_acceptances';

/** Nội dung hợp đồng khách ký. */
const TERM_KEYS = [
  'code', 'signDate', 'period', 'partnerName', 'customerName', 'partnerTaxId', 'partnerAddress', 'partnerRep', 'partnerPosition',
  'partnerPhone', 'partnerBank', 'description', 'items', 'itemsSummary', 'subtotalValue', 'subtotal', 'taxAmount', 'value',
  'totalValue', 'paymentTerms', 'deliveryLocation', 'warrantyMonths'
];
/** Danh sách chứng từ con có chữ ký khách riêng. */
const LIST_KEYS = ['annexes', 'acceptances', 'paymentRequests'];
/** Các trường trang ký và bản in của trang ký đọc. */
export const PUBLIC_KEYS: readonly string[] = [
  ...TERM_KEYS, ...LIST_KEYS, 'liquidation', 'partyASignature', 'partyBSignature', 'status', 'paidAmount', 'remainingAmount', 'updatedAt'
];

const isDoc = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (v: unknown): Doc[] => (Array.isArray(v) ? v.filter(isDoc) : []);
const signed = (v: unknown) => isDoc(v) && v.signed === true;

/** Đúng quyền sửa hợp đồng của rules (commercialQuoteContractWrite): nhân sự đang làm việc, cùng pháp nhân, hoặc Ban TGĐ / quản trị. */
export function canRefresh(w: Who, contract: Doc): boolean {
  const p = w.actor || {};
  const entity = entityOf(contract);
  return isActive(w) && ['', 'STAFF'].includes(String(p.accountKind ?? '')) &&
    ['MIG', 'MVN', 'MSG'].includes(entity) && (isBoard(w) || entityOf(p) === entity);
}

/**
 * Liên kết hiện hành: đúng mã ký đang ghi ở erp_signing_secrets/{contractId}, và do người có quyền với hợp đồng lập
 * (rules bắt createdByUid là chính người ghi). Token không ghi người lập nên không tin gì khác trên token.
 */
export function isCurrentLink(token: Doc | null, secret: Doc | null, author: Doc | null, contract: Doc): boolean {
  return !!token && !!secret && token.docType === 'contract' && token.status === 'ACTIVE' && token.docId === contract.id &&
    secret.docType === 'contract' && !!author && canRefresh({ uid: '', admin: false, actor: author }, contract);
}

/** Mã liên kết đang còn dùng để ký, '' khi hợp đồng chưa có hoặc đã thu hồi. */
export function currentToken(secret: Doc | null): string {
  return secret?.status === 'ACTIVE' && typeof secret.token === 'string' && /^[^/]{16,256}$/.test(secret.token) ? secret.token : '';
}

/**
 * Khách ký đề nghị thanh toán, biên bản thanh lý thì trang ký vẫn phải ghi vào partyASignature của hợp đồng (rules), kèm signedFor.
 * Đưa chữ ký về đúng chứng từ. Cùng quy tắc với src/utils/customerSignature.ts.
 */
function placeSignature(contract: Doc): Doc {
  const sig = contract.partyASignature;
  if (!isDoc(sig) || !isDoc(sig.signedFor)) return contract;
  const { contractSignature, ...own } = sig;
  const target = sig.signedFor.id;
  const put = (row: Doc): Doc => (row.id === target && !signed(row.partyASignature) ? { ...row, partyASignature: own } : row);
  const next: Doc = { ...contract, paymentRequests: rows(contract.paymentRequests).map(put) };
  if (isDoc(contract.liquidation)) next.liquidation = put(contract.liquidation);
  if (isDoc(contractSignature)) next.partyASignature = contractSignature;
  else delete next.partyASignature;
  return next;
}

/** Phần khách đã ký giữ nội dung lúc ký (bản chụp là thứ khách đã thấy); chỉ theo hợp đồng về trạng thái và chữ ký Bên B. */
function mergeSigned(old: Doc | undefined, next: Doc | undefined, signature?: unknown): Doc | undefined {
  const sig = [old?.partyASignature, next?.partyASignature, signature].find(signed);
  if (!sig) return next;
  if (!old || !next) return { ...(next || old), partyASignature: sig };
  const merged: Doc = { ...old, partyASignature: sig };
  for (const key of ['status', 'approvalStatus', 'partyBSignature']) if (next[key] !== undefined) merged[key] = next[key];
  return merged;
}

export interface SignedSource {
  /** erp_party_a_proofs/{contractId}: khách đã ký qua liên kết. */
  proof: Doc | null;
  /** erp_acceptances của hợp đồng: chữ ký khách trên biên bản nằm ở đây, không nằm trên hợp đồng. */
  acceptances: Doc[];
}

export function refreshedPayload(oldPayload: unknown, stored: Doc, source: SignedSource): Doc {
  const old = isDoc(oldPayload) ? oldPayload : {};
  const contract = placeSignature(stored);
  const next: Doc = { ...old, id: contract.id, entity: entityOf(contract) };
  // Hợp đồng lập từ báo giá mang sẵn chữ ký trên báo giá; chỉ khóa nội dung khi khách đã ký chính hợp đồng này qua liên kết.
  const proofSig = isDoc(source.proof?.partyASignature) ? source.proof?.partyASignature as Doc : {};
  const sig = contract.partyASignature;
  const signedHere = isDoc(sig) && signed(sig) &&
    [proofSig, isDoc(proofSig.contractSignature) ? proofSig.contractSignature : {}].some((p) =>
      !isDoc(p.signedFor) && signed(p) && p.signedAt === sig.signedAt && p.signatureDataUrl === sig.signatureDataUrl);
  // Chữ ký chỉ còn trên bản chụp (đã bị ghi đè trên hợp đồng) thì cũng giữ nguyên.
  const keepTerms = Array.isArray(old.items) && (signedHere || (!signed(sig) && signed(old.partyASignature)));
  for (const key of PUBLIC_KEYS) {
    if (keepTerms && TERM_KEYS.includes(key)) continue;
    if (LIST_KEYS.includes(key)) {
      const before = rows(old[key]);
      const now = rows(contract[key]);
      const outside = (id: unknown) => (key === 'acceptances'
        ? source.acceptances.find((a) => a.id === id && a.contractId === contract.id)?.partyASignature : undefined);
      next[key] = [
        ...now.map((row) => mergeSigned(before.find((b) => b.id === row.id), row, outside(row.id))),
        ...before.filter((b) => signed(b.partyASignature) && !now.some((row) => row.id === b.id))
      ];
      continue;
    }
    const value = key === 'liquidation'
      ? mergeSigned(isDoc(old[key]) ? old[key] as Doc : undefined, isDoc(contract[key]) ? contract[key] as Doc : undefined)
      : key === 'partyASignature' && !signed(sig) && signed(old[key]) ? old[key] : contract[key];
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  delete next.signToken;
  delete next.verifyToken;
  return next;
}
