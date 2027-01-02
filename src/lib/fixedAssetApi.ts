/**
 * Ghi thẻ tài sản và chứng từ trích, ghi giảm. Khác lớp ghi chung (saveErpDocument): đọc lại bản trên máy chủ trong cùng
 * giao dịch rồi mới ghi, để hai người cùng bấm không ghi đè chứng từ đã duyệt hay thẻ người khác vừa sửa.
 */
import { doc, runTransaction } from 'firebase/firestore';
import { journalConflict, type JournalDraft } from '../accounting/assetJournals';
import { assetCardPayload, type AssetCard } from '../accounting/depreciation';
import { db, handleFirestoreError, OperationType, sanitizeDocId, sanitizeErpPayload } from './firebase';

const COLLECTION = 'erp_finance_entries';

class ConflictError extends Error {}

async function saveChecked(data: { id: string } & Record<string, unknown>, conflict: (stored: Record<string, unknown> | null) => string): Promise<void> {
  const id = sanitizeDocId(data.id);
  const clean = JSON.parse(JSON.stringify(sanitizeErpPayload({ ...data, id, updatedAt: new Date().toISOString() }))) as Record<string, unknown>;
  const ref = doc(db, COLLECTION, id);
  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);
      const message = conflict(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
      if (message) throw new ConflictError(message);
      transaction.set(ref, clean, { merge: true });
    });
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION}/${id}`);
  }
}

/** `seenUpdatedAt`: bản thẻ đang mở trên màn hình; undefined là thẻ mới. */
export function saveAssetCard(card: AssetCard, seenUpdatedAt?: string): Promise<void> {
  return saveChecked(assetCardPayload(card), (stored) => {
    if (seenUpdatedAt === undefined) return stored && stored.voided !== true ? `Mã ${card.assetCode} đã có thẻ kế toán.` : '';
    return String(stored?.updatedAt || '') === seenUpdatedAt ? '' : 'Thẻ này vừa được người khác sửa. Đóng rồi mở lại để lấy bản mới.';
  });
}

export function saveAssetJournal(journal: JournalDraft): Promise<void> {
  return saveChecked(journal, (stored) => journalConflict(stored, journal));
}
