import { callableErrorMessage } from '../chat/callableError';
import { isExecutiveUser } from './dutyRoles';
import { isPaperSource } from '../../functions/src/contractPaperDecision';
import { sameCodeContracts } from '../../functions/src/receiptPosting';

/**
 * Kế toán có hồ sơ "Mọi công ty" xác nhận tiền qua máy chủ. Người có pháp nhân cụ thể, Ban TGĐ và quản trị
 * vẫn ghi trực tiếp như trước, vì rules đang cho họ ghi.
 */
export function postsReceiptOnServer(user: Parameters<typeof isExecutiveUser>[0]): boolean {
  return Boolean(user) && user?.entity === 'ALL' && !isExecutiveUser(user);
}

/** Duyệt đề nghị thanh toán, biên bản nghiệm thu: hồ sơ "Mọi công ty" đi qua máy chủ vì không ghi được hợp đồng. */
export function decidesPaperOnServer(
  user: Parameters<typeof isExecutiveUser>[0],
  item: { sourceType?: string }
): boolean {
  return isPaperSource(item.sourceType) && postsReceiptOnServer(user);
}

/** Hàm chưa phát hành hoặc mất mạng trả mã chung; lỗi nghiệp vụ đã có câu tiếng Việt từ máy chủ. */
export function receiptPostingError(error: unknown, service = 'xác nhận tiền về'): string {
  const code = String((error as { code?: string } | null)?.code || '');
  const message = callableErrorMessage(error);
  // Hàm chưa có trả not-found kèm chữ "NOT_FOUND"/"not-found", không phải câu tiếng Việt của máy chủ.
  const generic = !message || /^[a-z_ -]+$/i.test(message);
  if (/unavailable|internal|deadline-exceeded|unimplemented/.test(code) || generic) {
    return `Chưa kết nối được dịch vụ ${service}. Thử lại sau ít phút, nếu vẫn lỗi thì báo quản trị.`;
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
  const own = sameCodeContracts(contracts, payment);
  return own.length === 1 ? own[0] : undefined;
}
