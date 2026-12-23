/**
 * Làm mới bản chụp hợp đồng mà liên kết ký gửi khách đang đọc (erp_signing_tokens). Lõi thuần, không phụ thuộc firebase-admin.
 *
 * - Chỉ chép PUBLIC_KEYS từ hợp đồng trên máy chủ. Trường khác giữ đúng như bản chụp cũ, nên không lộ thêm thông tin nội bộ.
 * - Phần nào trong bản chụp đã có chữ ký khách thì giữ nguyên phần đó.
 * - Rules cho mọi nhân sự tạo token với mã hợp đồng bất kỳ, nên token không chứng minh được nguồn thì không được chép dữ liệu vào.
 */
import { isActive, isBoard, type Doc, type Who } from './orderFlow';
import { entityOf } from './receiptPosting';

export const TOKEN_COLLECTION = 'erp_signing_tokens';
export const SECRET_COLLECTION = 'erp_signing_secrets';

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

/** Bản chụp có cùng một dòng (mã và số tiền) với hợp đồng: người tạo token đã đọc được hợp đồng này. */
function sharesRow(payload: Doc, contract: Doc): boolean {
  return [['items', 'unitPrice'], ['paymentRequests', 'requestedAmount'], ['acceptances', 'acceptedValue']].some(([list, money]) => {
    const known = rows(contract[list]);
    return rows(payload[list]).some((a) =>
      typeof a[money] === 'number' && (a[money] as number) > 0 && known.some((b) => b.id === a.id && b[money] === a[money]));
  });
}

/** Token do người có quyền với hợp đồng lập: hoặc là mã ký hiện hành của người đó, hoặc bản chụp khớp hợp đồng. */
export function isTrusted(tokenId: string, payload: unknown, contract: Doc, secret: Doc | null, secretAuthor: Doc | null): boolean {
  if (secret?.token === tokenId && secretAuthor && canRefresh({ uid: '', admin: false, actor: secretAuthor }, contract)) return true;
  return isDoc(payload) && sharesRow(payload, contract);
}

/** Chứng từ con khách đã ký trên bản chụp: chỉ theo hợp đồng về trạng thái và chữ ký Bên B. */
function mergeSigned(old: Doc | undefined, next: Doc | undefined): Doc | undefined {
  if (!old || !signed(old.partyASignature)) return next;
  if (!next) return old;
  const merged: Doc = { ...old };
  for (const key of ['status', 'partyBSignature']) if (next[key] !== undefined) merged[key] = next[key];
  return merged;
}

export function refreshedPayload(oldPayload: unknown, contract: Doc): Doc {
  const old = isDoc(oldPayload) ? oldPayload : {};
  const next: Doc = { ...old, id: contract.id, entity: entityOf(contract) };
  const keepTerms = signed(old.partyASignature);
  for (const key of PUBLIC_KEYS) {
    if (keepTerms && (key === 'partyASignature' || TERM_KEYS.includes(key))) continue;
    if (LIST_KEYS.includes(key)) {
      const before = rows(old[key]);
      const now = rows(contract[key]);
      next[key] = [
        ...now.map((row) => mergeSigned(before.find((b) => b.id === row.id), row)),
        ...before.filter((b) => signed(b.partyASignature) && !now.some((row) => row.id === b.id))
      ];
    } else {
      const value = key === 'liquidation'
        ? mergeSigned(isDoc(old[key]) ? old[key] as Doc : undefined, isDoc(contract[key]) ? contract[key] as Doc : undefined)
        : contract[key];
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
  }
  delete next.signToken;
  delete next.verifyToken;
  return next;
}

/** Chỉ liên kết hợp đồng còn hiệu lực. Đã ký xong, thu hồi, hết hạn thì không đụng tới. */
export function isLive(token: Doc | null | undefined, contractId: string): token is Doc {
  return !!token && token.docType === 'contract' && token.status === 'ACTIVE' && token.docId === contractId;
}
