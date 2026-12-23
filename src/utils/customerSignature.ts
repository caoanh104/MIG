/**
 * Khách ký đề nghị thanh toán hoặc biên bản thanh lý qua liên kết: rules chỉ cho khách ghi partyASignature của hợp đồng,
 * nên chữ ký được ghi ở đó kèm signedFor. Máy chủ (keepCustomerSignature) cất từng chữ ký vào customerSignatures.
 * placeCustomerSignature đưa chữ ký về đúng chứng từ để hợp đồng không hiện là đã ký.
 * Cùng quy tắc với placeSignature trong functions/src/signingSnapshot.ts. Chữ ký cũ không có signedFor thì giữ như trước.
 */
import type { ContractLiquidation, ContractPaymentRequest, DigitalSignatureInfo } from '../types/erp';

/** Khóa của chữ ký trên chính hợp đồng; khóa khác là id chứng từ. */
const CONTRACT_KEY = '_contract';

interface SignedContract {
  customerSignatures?: Record<string, DigitalSignatureInfo & { keptAt?: string }>;
  partyASignature?: DigitalSignatureInfo;
  paymentRequests?: ContractPaymentRequest[];
  liquidation?: ContractLiquidation;
}

export function placeCustomerSignature<T extends SignedContract>(contract: T): T {
  const kept = contract.customerSignatures;
  const marked = contract.partyASignature?.signedFor;
  if (!marked && !kept) return contract;
  const { contractSignature, ...own } = contract.partyASignature || ({} as DigitalSignatureInfo);
  const saved = (key: string): DigitalSignatureInfo | undefined => {
    if (!kept?.[key]) return undefined;
    const { keptAt: _keptAt, ...signature } = kept[key];
    return signature;
  };
  const put = <R extends { id: string; partyASignature?: DigitalSignatureInfo }>(row: R): R => {
    const found = saved(row.id) || row.partyASignature || (marked?.id === row.id ? own : undefined);
    return found ? { ...row, partyASignature: found } : row;
  };
  const next: T = { ...contract, paymentRequests: (contract.paymentRequests || []).map(put) };
  if (contract.liquidation) next.liquidation = put(contract.liquidation);
  const top = saved(CONTRACT_KEY) || (marked ? contractSignature : contract.partyASignature);
  if (top) next.partyASignature = top;
  else delete next.partyASignature;
  return next;
}

/** Bản ghi hợp đồng gửi lên máy chủ: bỏ chữ ký máy chủ đã cất ở customerSignatures, để không lưu hai lần và không đè. */
export function withoutKeptSignatures<T extends Record<string, unknown>>(record: T): T {
  const contract = record as unknown as SignedContract;
  const kept = contract.customerSignatures;
  if (!kept) return record;
  const strip = <R extends { id: string; partyASignature?: DigitalSignatureInfo }>(row: R): R => {
    if (!kept[row.id]) return row;
    const { partyASignature: _kept, ...rest } = row;
    return rest as R;
  };
  const next: SignedContract = { ...contract };
  if (contract.paymentRequests) next.paymentRequests = contract.paymentRequests.map(strip);
  if (contract.liquidation) next.liquidation = strip(contract.liquidation);
  if (kept[CONTRACT_KEY]) delete next.partyASignature;
  delete next.customerSignatures;
  return next as unknown as T;
}

/** Chữ ký khách ghi lên hợp đồng khi ký một chứng từ của hợp đồng. Giữ kèm chữ ký hợp đồng đã có để không bị ghi đè mất. */
export function signatureFor(
  signature: DigitalSignatureInfo,
  type: 'paymentRequest' | 'liquidation',
  id: string,
  contract: SignedContract
): DigitalSignatureInfo {
  const kept = contract.partyASignature?.signed ? contract.partyASignature : undefined;
  return { ...signature, signedFor: { type, id }, ...(kept ? { contractSignature: kept } : {}) };
}
