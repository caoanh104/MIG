/**
 * Lưu đồ V10.03 bước VI–VII: khách hàng xác nhận hàng mẫu sau khi Ban TGĐ duyệt chất lượng mẫu.
 *
 * - Đường chính: khách tự xác nhận trên cổng khách hàng (PartnerPortal) qua hàm máy chủ confirmPortalSample
 *   (functions/src/portalSample.ts). Khách chỉ xác nhận mẫu của hợp đồng mình (viewerEmails), một lần.
 * - Dự phòng: Trưởng phòng KD (hoặc người có quyền như cũ) ghi thay khách ở màn nội bộ, phải ghi lý do.
 *   firestore.rules (onBehalfOk) bắt buộc customerConfirm.mode = ON_BEHALF, đúng người ghi, có lý do.
 *
 * Không đồng ý: mẫu về "không đạt", QA/KCS chuyển làm lại mẫu như luồng sẵn có (reopenSample).
 * Logic thuần, không gọi Firebase.
 */
import { confirmSampleCustomer, type Gate, type OrderAcceptance } from './orderFulfillment';

export type SampleConfirmMode = 'CUSTOMER' | 'ON_BEHALF';

/** Ai xác nhận, lúc nào, ý kiến gì. Lần làm lại mẫu sau ghi đè bản này. */
export interface SampleCustomerConfirm {
  mode: SampleConfirmMode;
  by: string;
  byUid: string;
  at: string;
  decision: 'APPROVED' | 'REJECTED';
  note: string;
  /** Chỉ khi khách tự xác nhận: email đăng nhập cổng. */
  email?: string;
  /** Chỉ khi ghi thay: lý do ghi thay khách. */
  reason?: string;
}

export const SAMPLE_NOTE_MAX = 2000;

/** Mẫu đang chờ khách xác nhận: QA/KCS đạt, Ban TGĐ đã duyệt chất lượng, chưa có ý khách. */
export function sampleAwaitingCustomer(
  acceptance: Pick<OrderAcceptance, 'sampleRequired' | 'sampleStatus' | 'boardQuality' | 'customerDecision'> | null | undefined
): boolean {
  return Boolean(
    acceptance &&
      acceptance.sampleRequired &&
      acceptance.sampleStatus === 'QA_PASS' &&
      acceptance.boardQuality &&
      !acceptance.customerDecision
  );
}

/** Kiểm ý kiến khách trước khi gửi: không đồng ý thì phải có lý do. Trả '' nếu hợp lệ. */
export function customerDecisionIssue(decision: string, note: string): string {
  if (decision !== 'APPROVED' && decision !== 'REJECTED') return 'Chọn đồng ý hoặc không đồng ý.';
  const text = (note || '').trim();
  if (text.length > SAMPLE_NOTE_MAX) return `Ý kiến tối đa ${SAMPLE_NOTE_MAX} ký tự.`;
  if (decision === 'REJECTED' && !text) return 'Không đồng ý thì ghi lý do để bên sản xuất làm lại mẫu.';
  return '';
}

/** Nhân sự ghi thay khách (dự phòng). Cần ý kiến khách và lý do ghi thay. */
export function confirmSampleOnBehalf(
  current: OrderAcceptance,
  decision: 'APPROVED' | 'REJECTED',
  note: string,
  reason: string,
  actor: { name: string; uid: string },
  now?: string
): Gate<OrderAcceptance> {
  const why = (reason || '').trim();
  if (!why) return { ok: false, message: 'Ghi lý do ghi thay khách (ví dụ: khách xác nhận qua email, khách chưa có tài khoản cổng).' };
  if (why.length > SAMPLE_NOTE_MAX) return { ok: false, message: `Lý do tối đa ${SAMPLE_NOTE_MAX} ký tự.` };
  if (!actor.uid) return { ok: false, message: 'Cần đăng nhập lại trước khi ghi thay khách.' };
  const base = confirmSampleCustomer(current, decision, note, actor.uid, now);
  if (!base.ok) return base;
  const confirm: SampleCustomerConfirm = {
    mode: 'ON_BEHALF',
    by: (actor.name || 'Nhân sự').trim().slice(0, 120),
    byUid: actor.uid,
    at: base.value.updatedAt,
    decision,
    note: base.value.customerNote,
    reason: why
  };
  return { ok: true, value: { ...base.value, customerConfirm: confirm } };
}

function viTime(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso || '';
  return new Date(t).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
}

/** Một dòng cho màn nội bộ: ai xác nhận, lúc nào, khách tự xác nhận hay ghi thay. */
export function customerConfirmLine(confirm: SampleCustomerConfirm | null | undefined): string {
  if (!confirm) return '';
  const verdict = confirm.decision === 'APPROVED' ? 'đồng ý' : 'không đồng ý';
  if (confirm.mode === 'CUSTOMER') {
    return `Khách tự xác nhận trên cổng khách hàng (${confirm.email || confirm.by}), ${verdict}, lúc ${viTime(confirm.at)}.`;
  }
  return `Ghi thay khách: ${confirm.by}, ${verdict}, lúc ${viTime(confirm.at)}. Lý do ghi thay: ${confirm.reason || '—'}.`;
}
