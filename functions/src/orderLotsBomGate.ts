/**
 * Lưu đồ V10.03 bước VI: Ban Công nghệ chốt BOM rồi mới sản xuất. Chặn ở máy chủ việc lập lô mới
 * (writeOrderLots) khi BOM của hợp đồng chưa chốt hoặc đang mở phiên bản mới. Sửa lô cũ không bị chặn.
 * BOM nằm ở erp_order_flow/bom-<contractId> (orderFlow.ts). Không phụ thuộc firebase-admin.
 */
import { CONTRACT_COLLECTION } from './orderLotsContractGate';
import { bomDocId, bomLockedGate, ORDER_FLOW_COLLECTION, type Doc } from './orderFlow';

export const BOM_GATE_PATH = (contractId: string) => `${ORDER_FLOW_COLLECTION}/${bomDocId(contractId)}`;

export function lotBomGate(
  contractId: unknown,
  lookup: (path: string) => Doc | null
): { ok: true } | { ok: false; message: string } {
  if (typeof contractId !== 'string' || !contractId) return { ok: false, message: 'Lô thiếu mã hợp đồng.' };
  const contract = lookup(`${CONTRACT_COLLECTION}/${contractId}`);
  const code = contract && typeof contract.code === 'string' ? contract.code : '';
  return bomLockedGate(lookup(BOM_GATE_PATH(contractId)), code);
}
