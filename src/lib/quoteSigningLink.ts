/**
 * Liên kết ký gửi khách của báo giá. Cùng nguyên tắc với hợp đồng (signingSnapshotApi.ts):
 * - Mỗi báo giá có một liên kết hiện hành, mã ghi ở erp_signing_secrets. Khách chỉ ký được bằng đúng mã đó,
 *   nên đổi mã là liên kết đã gửi khách không ký được nữa.
 * - Trước đây lưu báo giá, mở trang ký hay sao chép liên kết đều ghi lại mã bằng mã tạm của phiên làm việc.
 *   Người không đọc được mã đang lưu (không phải người lập liên kết, không phải trưởng phòng) vì thế âm thầm đổi mã.
 * - Nay chỉ lập liên kết khi báo giá chưa có, hoặc khi người dùng đồng ý lập mới. Lưu báo giá chỉ chép nội dung mới
 *   vào liên kết đang có.
 * Tệp này chỉ có phần đọc ghi Firestore, nhận sẵn `db` để thử được trên emulator.
 */
import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import { publicPayload } from '../../functions/src/publicPayload';

/** 'locked': đã có liên kết nhưng người này không được xem mã (rules). 'dead': đã có nhưng không còn dùng được. */
export type QuoteLink = { token: string; created: boolean } | 'locked' | 'dead' | 'failed';
/** 'none': báo giá chưa có liên kết. 'unknown': có thể có nhưng người này không đọc được mã, không cập nhật được. */
export type QuoteLinkRefresh = 'fresh' | 'none' | 'unknown';

const isDenied = (error: unknown) => (error as { code?: string } | null)?.code === 'permission-denied';

/** Các trường rules so giữa bản khách xem và báo giá. Lệch một trường là khách không mở được liên kết. */
const LINK_TERMS = ['totalAmount', 'items', 'customerName', 'code', 'subtotal', 'paymentTerms'] as const;

export function quoteLinkTermsChanged(before: object | null | undefined, after: object): boolean {
  if (!before) return false;
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  return LINK_TERMS.some((key) => JSON.stringify(a[key] ?? null) !== JSON.stringify(b[key] ?? null));
}

/** Bản khách xem: chỉ các trường được gửi khách (functions/src/publicPayload.ts). */
function snapshotOf(data: Record<string, unknown>, id: string): Record<string, unknown> {
  return { ...publicPayload('quote', data), id };
}

function activeToken(secret: Record<string, unknown> | undefined): string {
  const token = String(secret?.token || '');
  return secret?.status === 'ACTIVE' && token.length >= 16 ? token : '';
}

function isLinkOf(link: Record<string, unknown> | undefined, quoteId: string): boolean {
  return link?.status === 'ACTIVE' && link?.docId === quoteId && link?.docType === 'quote';
}

/**
 * Lấy liên kết hiện hành của báo giá và chép nội dung mới nhất vào; chưa có thì lập.
 * `replace`: bỏ qua liên kết đang có và lập mã mới (liên kết cũ không ký được nữa).
 */
export async function claimQuoteLink(
  db: Firestore,
  uid: string,
  quoteId: string,
  newToken: () => string,
  replace = false
): Promise<QuoteLink> {
  const secretRef = doc(db, 'erp_signing_secrets', quoteId);
  let reading = true;
  try {
    return await runTransaction(db, async (tx) => {
      reading = true;
      const quote = await tx.get(doc(db, 'erp_quotes', quoteId));
      if (!quote.exists()) return 'failed';
      const payload = snapshotOf(quote.data(), quoteId);
      const updatedAt = new Date().toISOString();
      if (!replace) {
        const secret = await tx.get(secretRef);
        const token = activeToken(secret.data());
        if (token) {
          const linkRef = doc(db, 'erp_signing_tokens', token);
          if (isLinkOf((await tx.get(linkRef)).data(), quoteId)) {
            reading = false;
            tx.update(linkRef, { payload, updatedAt });
            return { token, created: false };
          }
        }
        if (secret.exists()) return 'dead';
      }
      reading = false;
      const token = newToken();
      const base = { docId: quoteId, docType: 'quote', token, status: 'ACTIVE', updatedAt };
      tx.set(doc(db, 'erp_signing_tokens', token), { ...base, id: token, payload });
      tx.set(secretRef, { ...base, id: quoteId, createdByUid: uid });
      return { token, created: true };
    });
  } catch (error) {
    console.warn('Could not open quote signing link:', error);
    return reading && !replace && isDenied(error) ? 'locked' : 'failed';
  }
}

/** Sau khi lưu báo giá: chép nội dung mới vào liên kết đang có. Không lập liên kết, không đổi mã. */
export async function refreshQuoteLink(db: Firestore, quoteId: string): Promise<QuoteLinkRefresh> {
  try {
    return await runTransaction(db, async (tx) => {
      const token = activeToken((await tx.get(doc(db, 'erp_signing_secrets', quoteId))).data());
      if (!token) return 'none';
      const quote = await tx.get(doc(db, 'erp_quotes', quoteId));
      const linkRef = doc(db, 'erp_signing_tokens', token);
      if (!quote.exists() || !isLinkOf((await tx.get(linkRef)).data(), quoteId)) return 'none';
      tx.update(linkRef, { payload: snapshotOf(quote.data(), quoteId), updatedAt: new Date().toISOString() });
      return 'fresh';
    });
  } catch (error) {
    console.warn('Could not refresh quote signing link:', error);
    return 'unknown';
  }
}
