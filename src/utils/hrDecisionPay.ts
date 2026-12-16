/**
 * Ban hành phiếu lương (PAY) đi kèm quyết định nhân sự (DEC) sau khi Tổng Giám đốc phê duyệt (Mục 25 + Mục 19).
 *
 * Chỉ quyết định có `body.hasPay === true` mới có phiếu lương `pay-<id>`. Quyết định không có lương
 * (Tiếp nhận, Điều chuyển, ...) thì KHÔNG đọc phiếu lương: hồ sơ không tồn tại và rules từ chối đọc
 * hồ sơ không tồn tại (`resource != null`), làm tờ trình kẹt ở "Chờ phê duyệt".
 *
 * Hàm không bao giờ ném lỗi, để việc chốt tờ trình không phụ thuộc vào phiếu lương.
 */
import { payDocId, type HrDoc } from './hrOffice';

export type DecisionPayResult = 'none' | 'issued' | 'skipped' | 'failed';

export interface DecisionPayDeps {
  read: (id: string) => Promise<Record<string, unknown> | null>;
  save: (doc: HrDoc) => Promise<void>;
  now?: () => string;
  onError?: (error: unknown) => void;
}

/** Quyết định (đã có trong tay) có mang phiếu lương cần ban hành không. */
export function decisionPayToIssue(officeId: string, office: Record<string, unknown>, nextStatus: string): string | null {
  if (nextStatus !== 'I' || office.kind !== 'DEC') return null;
  const body = office.body as Record<string, unknown> | undefined;
  return body?.hasPay === true ? payDocId(officeId) : null;
}

export async function issueDecisionPay(
  officeId: string,
  office: Record<string, unknown>,
  nextStatus: string,
  deps: DecisionPayDeps
): Promise<DecisionPayResult> {
  const salaryId = decisionPayToIssue(officeId, office, nextStatus);
  if (!salaryId) return 'none';
  try {
    const salary = await deps.read(salaryId);
    if (!salary || salary.kind !== 'PAY' || salary.status === 'I') return 'skipped';
    const next: Record<string, unknown> = { ...salary, id: salaryId, status: 'I', up: (deps.now || (() => new Date().toISOString()))() };
    delete next.updatedAt;
    await deps.save(next as unknown as HrDoc);
    return 'issued';
  } catch (error) {
    deps.onError?.(error);
    return 'failed';
  }
}
