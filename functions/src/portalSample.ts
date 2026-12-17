/**
 * Khách hàng tự xác nhận hàng mẫu trên cổng khách hàng (PartnerPortal). Lưu đồ V10.03 bước VI–VII:
 * QA/KCS đạt → Ban TGĐ duyệt chất lượng mẫu → khách xác nhận → (đồng ý) nghiệm thu hàng loạt,
 * (không đồng ý) mẫu "không đạt", QA/KCS chuyển làm lại mẫu như luồng sẵn có.
 *
 * Khách không có quyền ghi erp_order_acceptance. Hàm máy chủ confirmPortalSample kiểm:
 * - email đã xác minh nằm trong viewerEmails của hợp đồng (như portalOwns / getPortalOrderProgress);
 * - hồ sơ nghiệm thu thuộc đúng hợp đồng đó, cần hàng mẫu, QA/KCS đạt, Ban TGĐ đã duyệt chất lượng;
 * - chưa có ý khách (chỉ một lần cho mỗi lượt mẫu);
 * rồi ghi đúng các trường như khi Trưởng phòng KD ghi thay, kèm customerConfirm (mode CUSTOMER).
 *
 * Không phụ thuộc firebase-admin để test thuần được.
 */
import { portalMayView } from './portalProgress';

type Doc = Record<string, unknown>;

export const SAMPLE_NOTE_MAX = 2000;
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export type SampleDecision = 'APPROVED' | 'REJECTED';

export interface PortalSampleRequest {
  contractId: string;
  sampleId: string;
  decision: SampleDecision;
  note: string;
}

export type ParseResult = { ok: true; value: PortalSampleRequest } | { ok: false; message: string };

/** Kiểm dữ liệu khách gửi lên. Không đồng ý thì bắt buộc lý do. */
export function parsePortalSampleRequest(raw: unknown): ParseResult {
  const data = raw && typeof raw === 'object' ? (raw as Doc) : {};
  const contractId = data.contractId;
  const sampleId = data.sampleId;
  if (typeof contractId !== 'string' || !ID_RE.test(contractId)) return { ok: false, message: 'Mã hợp đồng không hợp lệ.' };
  if (typeof sampleId !== 'string' || !ID_RE.test(sampleId)) return { ok: false, message: 'Mã hàng mẫu không hợp lệ.' };
  const decision = data.decision;
  if (decision !== 'APPROVED' && decision !== 'REJECTED') return { ok: false, message: 'Chọn đồng ý hoặc không đồng ý.' };
  const note = typeof data.note === 'string' ? data.note.trim() : '';
  if (note.length > SAMPLE_NOTE_MAX) return { ok: false, message: `Ý kiến tối đa ${SAMPLE_NOTE_MAX} ký tự.` };
  if (decision === 'REJECTED' && !note) return { ok: false, message: 'Không đồng ý thì ghi lý do để bên sản xuất làm lại mẫu.' };
  return { ok: true, value: { contractId, sampleId, decision, note } };
}

export type ConfirmPlan =
  | { ok: true; update: Doc }
  | { ok: false; code: 'permission-denied' | 'failed-precondition' | 'not-found'; message: string };

/**
 * Quyết định có cho khách xác nhận không, và các trường sẽ ghi. Đọc trong giao dịch để không ghi hai lần.
 */
export function planPortalSampleConfirm(input: {
  request: PortalSampleRequest;
  contract: Doc | null;
  acceptance: Doc | null;
  email: string;
  emailVerified: boolean;
  uid: string;
  name: string;
  now: string;
}): ConfirmPlan {
  const { request, contract, acceptance } = input;
  const view = portalMayView(contract, input.email, input.emailVerified);
  if (!view.ok) return view;
  const entity = typeof contract!.entity === 'string' ? contract!.entity : '';
  // Không phân biệt "không có" với "không thuộc hợp đồng này" để khách không dò được mã.
  if (!acceptance || acceptance.contractId !== request.contractId || (entity && acceptance.entity !== entity)) {
    return { ok: false, code: 'not-found', message: 'Không tìm thấy hàng mẫu của hợp đồng này.' };
  }
  if (acceptance.sampleRequired !== true) {
    return { ok: false, code: 'failed-precondition', message: 'Đơn này không làm hàng mẫu.' };
  }
  if (typeof acceptance.customerDecision === 'string' && acceptance.customerDecision !== '') {
    return { ok: false, code: 'failed-precondition', message: 'Hàng mẫu này đã được xác nhận. Mỗi lượt mẫu chỉ xác nhận một lần.' };
  }
  if (acceptance.sampleStatus !== 'QA_PASS') {
    return { ok: false, code: 'failed-precondition', message: 'Hàng mẫu chưa sẵn sàng để khách xác nhận.' };
  }
  const bq = acceptance.boardQuality;
  if (!bq || typeof bq !== 'object') {
    return { ok: false, code: 'failed-precondition', message: 'Hàng mẫu đang chờ Ban Tổng Giám đốc duyệt chất lượng.' };
  }
  const passed = request.decision === 'APPROVED';
  const note = request.note || (passed ? 'Khách đồng ý mẫu trên cổng khách hàng.' : '');
  return {
    ok: true,
    update: {
      sampleStatus: passed ? 'PASSED' : 'FAILED',
      customerDecision: request.decision,
      customerNote: note,
      massOpen: passed,
      customerConfirm: {
        mode: 'CUSTOMER',
        by: (input.name || input.email).slice(0, 120),
        byUid: input.uid,
        email: input.email,
        at: input.now,
        decision: request.decision,
        note
      },
      updatedAt: input.now,
      updatedByUid: input.uid
    }
  };
}
