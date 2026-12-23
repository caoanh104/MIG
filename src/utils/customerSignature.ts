/**
 * Khách ký đề nghị thanh toán hoặc biên bản thanh lý qua liên kết: rules chỉ cho khách ghi partyASignature của hợp đồng,
 * nên chữ ký được ghi ở đó kèm signedFor. Hàm này đưa chữ ký về đúng chứng từ để hợp đồng không hiện là đã ký.
 * Cùng quy tắc với placeSignature trong functions/src/signingSnapshot.ts. Chữ ký cũ không có signedFor thì giữ như trước.
 */
import type { ContractLiquidation, ContractPaymentRequest, DigitalSignatureInfo } from '../types/erp';

interface SignedContract {
  partyASignature?: DigitalSignatureInfo;
  paymentRequests?: ContractPaymentRequest[];
  liquidation?: ContractLiquidation;
}

export function placeCustomerSignature<T extends SignedContract>(contract: T): T {
  const signature = contract.partyASignature;
  if (!signature?.signedFor) return contract;
  const { contractSignature, ...own } = signature;
  const target = signature.signedFor.id;
  const put = <R extends { id: string; partyASignature?: DigitalSignatureInfo }>(row: R): R =>
    row.id === target && !row.partyASignature?.signed ? { ...row, partyASignature: own } : row;
  const next: T = { ...contract, paymentRequests: (contract.paymentRequests || []).map(put) };
  if (contract.liquidation) next.liquidation = put(contract.liquidation);
  if (contractSignature) next.partyASignature = contractSignature;
  else delete next.partyASignature;
  return next;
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
