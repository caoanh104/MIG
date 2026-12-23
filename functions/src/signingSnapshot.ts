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

/** Khóa của chữ ký trên chính hợp đồng trong customerSignatures; khóa khác là id đề nghị thanh toán, biên bản thanh lý. */
export const CONTRACT_KEY = '_contract';
const SIGNATURE_FIELDS = ['signed', 'signerName', 'signerTitle', 'signedAt', 'signatureDataUrl', 'method', 'hasRedSeal', 'ipOrDevice'];
/** Trang ký chỉ nhận ảnh dưới 100 KB (khoảng 137.000 ký tự). */
const MAX_SIGNATURE = 200_000;

/**
 * Rules chỉ cho khách ghi một ô partyASignature trên hợp đồng, ký chứng từ sau sẽ đè chứng từ trước.
 * Máy chủ lấy từng chữ ký từ bằng chứng đã lưu (erp_party_a_proofs) và cất vào customerSignatures theo chứng từ.
 * null: mã không phải liên kết hiện hành, chứng từ không có trên hợp đồng, hoặc chữ ký không hợp lệ.
 */
export function signatureToKeep(proof: Doc | null, secret: Doc | null, contract: Doc | null): { key: string; signature: Doc } | null {
  const raw = proof?.partyASignature;
  const token = currentToken(secret);
  if (!proof || !contract || !isDoc(raw) || !signed(raw) || !token || proof.token !== token || secret?.docType !== 'contract') return null;
  const signature: Doc = {};
  for (const field of SIGNATURE_FIELDS) if (raw[field] !== undefined) signature[field] = raw[field];
  if (JSON.stringify(signature).length > MAX_SIGNATURE) return null;
  if (raw.signedFor === undefined) return { key: CONTRACT_KEY, signature };
  const target = isDoc(raw.signedFor) ? raw.signedFor : {};
  const papers = target.type === 'paymentRequest' ? rows(contract.paymentRequests)
    : target.type === 'liquidation' && isDoc(contract.liquidation) ? [contract.liquidation] : [];
  return typeof target.id === 'string' && target.id && papers.some((row) => row.id === target.id) ? { key: target.id, signature } : null;
}

/** Khách ký lại cùng chứng từ: sự kiện có thể tới lộn thứ tự, chỉ giữ lần ghi sau cùng (`at` là giờ máy chủ của sự kiện). */
export function isNewerSignature(contract: Doc, key: string, at: string): boolean {
  const had = isDoc(contract.customerSignatures) ? contract.customerSignatures[key] : null;
  return !isDoc(had) || typeof had.keptAt !== 'string' || Date.parse(had.keptAt) < Date.parse(at);
}

/**
 * Đưa chữ ký khách về đúng chứng từ, từ customerSignatures (máy chủ cất) hoặc từ signedFor của chữ ký vừa ghi.
 * Cùng quy tắc với src/utils/customerSignature.ts.
 */
function placeSignature(contract: Doc): Doc {
  const sig = isDoc(contract.partyASignature) ? contract.partyASignature : {};
  const kept = isDoc(contract.customerSignatures) ? contract.customerSignatures : {};
  const marked = isDoc(sig.signedFor) ? sig.signedFor : null;
  if (!marked && !isDoc(contract.customerSignatures)) return contract;
  const { contractSignature, ...own } = sig;
  const saved = (key: string): Doc | undefined => {
    if (!isDoc(kept[key])) return undefined;
    const { keptAt: _keptAt, ...signature } = kept[key] as Doc;
    return signature;
  };
  const put = (row: Doc): Doc => {
    const found = saved(String(row.id)) || row.partyASignature || (marked?.id === row.id ? own : undefined);
    return found ? { ...row, partyASignature: found } : row;
  };
  const next: Doc = { ...contract, paymentRequests: rows(contract.paymentRequests).map(put) };
  if (isDoc(contract.liquidation)) next.liquidation = put(contract.liquidation);
  const top = saved(CONTRACT_KEY) || (marked ? contractSignature : contract.partyASignature);
  if (top) next.partyASignature = top;
  else delete next.partyASignature;
  return next;
}

/** Phần khách đã ký giữ nội dung lúc ký (bản chụp là thứ khách đã thấy); chỉ theo hợp đồng về trạng thái và chữ ký Bên B. */
function mergeSigned(old: Doc | undefined, next: Doc | undefined, signature?: unknown): Doc | undefined {
  const sig = [next?.partyASignature, signature, old?.partyASignature].find(signed);
  if (!sig) return next;
  if (!old || !next) return { ...(next || old), partyASignature: sig };
  const merged: Doc = { ...old, partyASignature: sig };
  for (const key of ['status', 'approvalStatus', 'partyBSignature']) if (next[key] !== undefined) merged[key] = next[key];
  return merged;
}

export interface SignedSource {
  /** erp_party_a_proofs/{contractId}: lần khách ký gần nhất qua liên kết. */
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
  const kept = isDoc(contract.customerSignatures) ? contract.customerSignatures : {};
  const signedHere = isDoc(sig) && signed(sig) &&
    [kept[CONTRACT_KEY], proofSig, isDoc(proofSig.contractSignature) ? proofSig.contractSignature : {}].some((p) =>
      isDoc(p) && !isDoc(p.signedFor) && signed(p) && p.signedAt === sig.signedAt && p.signatureDataUrl === sig.signatureDataUrl);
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
