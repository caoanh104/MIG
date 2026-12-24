/**
 * Lưu mốc đề tài (erp_contracts.researchMilestones) trong một giao dịch: đọc bản mới nhất trên máy chủ,
 * áp đúng thay đổi của mốc đang chỉnh rồi mới ghi. Người khác vừa thêm hoặc nghiệm thu mốc khác thì không bị ghi đè;
 * nếu hai người ghi cùng lúc, Firestore tự chạy lại giao dịch trên bản mới.
 * Không đổi rules: vẫn là một lệnh cập nhật hợp đồng như trước.
 */
import { doc, runTransaction } from 'firebase/firestore';
import type { ContractResearchMilestone } from '../types/erp';
import { db, sanitizeDocId, sanitizeErpPayload } from './firebase';

type Gate<T> = { ok: true; value: T } | { ok: false; message: string };

class MilestoneRefused extends Error {}

export async function saveResearchMilestones(
  contractId: string,
  change: (latest: ContractResearchMilestone[]) => Gate<ContractResearchMilestone[]>
): Promise<Gate<ContractResearchMilestone[]>> {
  const ref = doc(db, 'erp_contracts', sanitizeDocId(contractId));
  try {
    const saved = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new MilestoneRefused('Không tìm thấy hợp đồng. Tải lại trang rồi thử lại.');
      const raw = (snap.data() as { researchMilestones?: unknown }).researchMilestones;
      const latest = Array.isArray(raw) ? (raw as ContractResearchMilestone[]) : [];
      const result = change(latest);
      if (!result.ok) throw new MilestoneRefused(result.message);
      const clean = JSON.parse(JSON.stringify(sanitizeErpPayload(result.value))) as ContractResearchMilestone[];
      tx.update(ref, { researchMilestones: clean });
      return clean;
    });
    return { ok: true, value: saved };
  } catch (error) {
    if (error instanceof MilestoneRefused) return { ok: false, message: error.message };
    console.warn('Không lưu được mốc đề tài:', error);
    return { ok: false, message: 'Không lưu được. Kiểm tra quyền của tài khoản hoặc kết nối mạng.' };
  }
}
