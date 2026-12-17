/**
 * Khóa nội dung hợp đồng sau khi Ban TGĐ duyệt / sau khi ký. Khớp contractEditOk trong firestore.rules (match erp_contracts).
 *
 * - Hợp đồng đã duyệt (approvalStatus APPROVED): sửa trường nội dung thì hợp đồng tự về "chờ duyệt" (PENDING),
 *   Kinh doanh trình lại Ban TGĐ. Rules từ chối ghi nếu vẫn giữ APPROVED.
 * - Hợp đồng đã ký (contractIsExecuted của rules: trạng thái SIGNED/signed/ACTIVE/completed hoặc Bên B đã ký):
 *   không sửa nội dung được nữa, làm phụ lục hợp đồng.
 * - Trường vận hành (ghi chú, tệp đính kèm, tiến độ thực tế, trạng thái thực hiện, nghiệm thu, đề nghị thanh toán,
 *   đợt đặt hàng, mốc đề tài, giai đoạn thiết kế, cọc...) vẫn sửa bình thường.
 * - Ban TGĐ duyệt (chuyển sang APPROVED): bản ghi chỉ đổi trạng thái duyệt, không kèm sửa nội dung.
 * - partnerReceipts (đã nhận hàng đối tác cấp) chỉ máy chủ ghi (confirmPartnerGoods), trình duyệt không gửi trường này.
 */

/** Trường nội dung: đã duyệt mà sửa thì về chờ duyệt; đã ký thì không sửa. Giữ đúng danh sách `terms` trong rules. */
export const CONTRACT_TERM_KEYS = [
  'code', 'value', 'totalValue', 'subtotal', 'subtotalValue', 'taxAmount', 'items',
  'itemsSummary', 'description', 'paymentTerms', 'deliveryLocation', 'warrantyMonths', 'orderType',
  'customerId', 'customerName', 'partnerName', 'partnerTaxId', 'partnerAddress', 'partnerRep',
  'partnerPosition', 'partnerPhone', 'partnerBank'
] as const;

/** Thêm vào danh sách khóa khi đã ký (ngày ký, thời hạn). Sửa ngày ký khi mới duyệt, chưa ký thì không phải trình lại. */
export const CONTRACT_SIGNED_EXTRA_KEYS = ['signDate', 'period'] as const;

/** Thêm vào danh sách phải trình lại khi đã duyệt (loại hình, phần hợp tác, phí phát triển, đơn vị thực hiện). */
export const CONTRACT_APPROVAL_EXTRA_KEYS = ['contractModel', 'collaboration', 'developmentFeeVnd', 'executingEntities'] as const;

/** Trường chỉ máy chủ ghi. */
export const SERVER_ONLY_CONTRACT_KEYS = ['partnerReceipts'] as const;

export const CONTRACT_REAPPROVAL_NOTE = 'Hợp đồng đã được Ban TGĐ duyệt. Sửa nội dung sẽ phải trình duyệt lại.';
export const CONTRACT_REAPPROVAL_DONE = 'Hợp đồng đã chuyển về chờ duyệt. Trình lại Ban TGĐ ở mục "Duyệt hợp đồng, đặt cọc, PO".';
export const CONTRACT_TERMS_SIGNED_NOTE = 'Hợp đồng đã ký, không sửa nội dung được. Làm phụ lục hợp đồng.';

const APPROVAL_KEYS: readonly string[] = [...CONTRACT_TERM_KEYS, ...CONTRACT_APPROVAL_EXTRA_KEYS];
const SIGNED_KEYS: readonly string[] = [...CONTRACT_TERM_KEYS, ...CONTRACT_SIGNED_EXTRA_KEYS];
const EXECUTED_STATUS = new Set(['SIGNED', 'signed', 'ACTIVE', 'completed']);

/** Trường phản chiếu do upsertContract tính lại từ trường gốc. */
const MIRRORS: Record<string, string[]> = {
  subtotal: ['subtotalValue', 'value'],
  totalValue: ['value'],
  customerName: ['partnerName']
};

type Rec = Record<string, unknown>;

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Rec;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === '' || value === 0) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value as Rec).length === 0;
  return false;
}

/** Ghi gộp (merge): trường không gửi thì giữ nguyên; trường chưa có mà gửi giá trị rỗng coi như không đổi. */
function same(prev: Rec, next: Rec, key: string): boolean {
  if (!(key in next) || next[key] === undefined) return true;
  if (!(key in prev) || prev[key] === undefined) return isEmpty(next[key]);
  return stable(prev[key]) === stable(next[key]);
}

/** Đã ký theo cách rules hiểu (contractIsExecuted). */
export function contractTermsLocked(contract: { status?: unknown; partyBSignature?: unknown } | null | undefined): boolean {
  if (!contract) return false;
  if (EXECUTED_STATUS.has(String(contract.status || ''))) return true;
  const sig = contract.partyBSignature;
  return Boolean(sig && typeof sig === 'object' && (sig as Rec).signed === true);
}

/** Các trường nội dung thay đổi so với bản đang lưu. */
export function changedContractTerms(prev: Rec | null | undefined, next: Rec, keys: readonly string[] = APPROVAL_KEYS): string[] {
  if (!prev) return [];
  return keys.filter((key) => !same(prev, next, key));
}

/** Sửa các trường này trên hợp đồng đã duyệt thì phải trình duyệt lại. */
export function needsReapproval(prev: Rec | null | undefined, next: Rec): boolean {
  return Boolean(prev && prev.approvalStatus === 'APPROVED' && changedContractTerms(prev, next).length > 0);
}

export interface PreparedContractWrite {
  payload: Rec;
  /** true: hợp đồng vừa chuyển từ đã duyệt về chờ duyệt. */
  reapproval: boolean;
  /** Trường nội dung bị sửa trên hợp đồng đã ký (rules sẽ từ chối). */
  signedChanges: string[];
}

/**
 * Chuẩn bị bản ghi gộp hợp đồng (upsertContract): bỏ trường chỉ máy chủ ghi, bỏ trường nội dung không thực sự đổi
 * (tránh rỗng → mặc định làm rules hiểu là sửa), giữ trường phản chiếu khi trường gốc không đổi, và chuyển
 * về chờ duyệt nếu sửa nội dung hợp đồng đã duyệt. Không đổi đối tượng truyền vào.
 */
export function prepareContractWrite(prev: Rec | null | undefined, next: Rec): PreparedContractWrite {
  const payload: Rec = { ...next };
  for (const key of SERVER_ONLY_CONTRACT_KEYS) delete payload[key];
  if (!prev) return { payload, reapproval: false, signedChanges: [] };
  for (const key of new Set([...APPROVAL_KEYS, ...SIGNED_KEYS])) {
    if (key in payload && !(key in prev) && isEmpty(payload[key])) delete payload[key];
  }
  for (const [mirror, sources] of Object.entries(MIRRORS)) {
    if (!(mirror in payload) || !sources.every((source) => same(prev, payload, source))) continue;
    if (mirror in prev) payload[mirror] = prev[mirror];
    else delete payload[mirror];
  }
  // Ban TGĐ duyệt: chỉ ghi trạng thái duyệt (rules không cho kèm sửa trường khác khi chuyển sang APPROVED).
  if (prev.approvalStatus !== 'APPROVED' && payload.approvalStatus === 'APPROVED') {
    const only: Rec = { approvalStatus: 'APPROVED' };
    if ('id' in payload) only.id = payload.id;
    if ('updatedAt' in payload) only.updatedAt = payload.updatedAt;
    return { payload: only, reapproval: false, signedChanges: [] };
  }
  const signedChanges = contractTermsLocked(prev) ? changedContractTerms(prev, payload, SIGNED_KEYS) : [];
  let reapproval = false;
  const keepsApproved = payload.approvalStatus === undefined || payload.approvalStatus === 'APPROVED';
  if (keepsApproved && needsReapproval(prev, payload)) {
    payload.approvalStatus = 'PENDING';
    reapproval = true;
  }
  return { payload, reapproval, signedChanges };
}

/** Ghi vài trường (updateDoc) lên hợp đồng: thêm approvalStatus PENDING khi sửa nội dung hợp đồng đã duyệt. */
export function withApprovalReset(contract: Rec | null | undefined, fields: Rec): { fields: Rec; reapproval: boolean } {
  const out: Rec = { ...fields };
  for (const key of SERVER_ONLY_CONTRACT_KEYS) delete out[key];
  if (out.approvalStatus === undefined && needsReapproval(contract, out)) {
    return { fields: { ...out, approvalStatus: 'PENDING' }, reapproval: true };
  }
  return { fields: out, reapproval: false };
}
