import { callableErrorMessage } from '../chat/callableError';
import { isExecutiveUser } from './dutyRoles';

/**
 * Kế toán có hồ sơ "Mọi công ty" xác nhận tiền qua máy chủ. Người có pháp nhân cụ thể, Ban TGĐ và quản trị
 * vẫn ghi trực tiếp như trước, vì rules đang cho họ ghi.
 */
export function postsReceiptOnServer(user: Parameters<typeof isExecutiveUser>[0]): boolean {
  return Boolean(user) && user?.entity === 'ALL' && !isExecutiveUser(user);
}

/** Hàm chưa phát hành hoặc mất mạng trả mã chung; lỗi nghiệp vụ đã có câu tiếng Việt từ máy chủ. */
export function receiptPostingError(error: unknown): string {
  const code = String((error as { code?: string } | null)?.code || '');
  const message = callableErrorMessage(error);
  // Hàm chưa có trả not-found kèm chữ "NOT_FOUND"/"not-found", không phải câu tiếng Việt của máy chủ.
  const generic = !message || /^[a-z_ -]+$/i.test(message);
  if (/unavailable|internal|deadline-exceeded|unimplemented/.test(code) || generic) {
    return 'Chưa kết nối được dịch vụ xác nhận tiền về. Thử lại sau ít phút, nếu vẫn lỗi thì báo quản trị.';
  }
  return message;
}

export interface SeenReceipt {
  amount: number;
  contractId: string;
  contractCode: string;
  paymentType: string;
  paymentRequestId: string;
}

export function seenReceipt(payment: {
  amount: number;
  contractId?: string;
  contractCode?: string;
  paymentType?: string;
  paymentRequestId?: string;
}): SeenReceipt {
  return {
    amount: payment.amount,
    contractId: payment.contractId || '',
    contractCode: payment.contractCode || '',
    paymentType: payment.paymentType || '',
    paymentRequestId: payment.paymentRequestId || ''
  };
}

/**
 * Hợp đồng của phiếu trên màn hình: theo contractId; phiếu cũ thì theo số hợp đồng trong đúng pháp nhân, và chỉ khi có một.
 * Máy chủ tự tra lại và từ chối nếu khác.
 */
export function contractOfReceipt<T extends { id: string; code: string; entity?: string }>(
  contracts: readonly T[],
  payment: { contractId?: string; contractCode?: string; entity?: string }
): T | undefined {
  if (payment.contractId) return contracts.find((item) => item.id === payment.contractId);
  if (!payment.contractCode) return undefined;
  const own = contracts.filter((item) => item.code === payment.contractCode && (item.entity || 'MIG') === (payment.entity || 'MIG'));
  return own.length === 1 ? own[0] : undefined;
}
