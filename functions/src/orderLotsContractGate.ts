/**
 * Chặn ở máy chủ việc lập lô sản xuất loạt (erp_order_lots) theo loại hình hợp đồng.
 * Giao diện đã chặn bằng contractMassProductionGate (src/utils/contractModel.ts); ở đây chặn lại để
 * không ai gọi thẳng hàm writeOrderLots mà lách được. Không phụ thuộc firebase-admin.
 *
 * - Prototype (PROTO_HANG_MAU) và Giải pháp, đề tài (GIAI_PHAP_DE_TAI): không sản xuất loạt.
 * - Thiết kế theo đặc tả (THIET_KE_THEO_DAC_TA): phải chốt thiết kế (designPhase = SAN_XUAT) rồi mới lập lô.
 * - Hợp tác làm sản phẩm (HOP_TAC_SAN_PHAM): mọi phần "Đối tác cấp" phải có biên nhận do máy chủ ghi
 *   (partnerReceipts[id] có người và giờ nhận, hàm confirmPartnerGoods) rồi mới lập lô. status DA_NHAN trên
 *   collaboration.items không đủ (trình duyệt ghi được). Khớp collaborationMassGate ở src/utils/contractModel.ts.
 *   Hợp đồng chưa khai phần việc nào thì không chặn (như giao diện).
 * - Sản phẩm tự phát triển, phân phối (SAN_PHAM_TU_PHAT_TRIEN): phải có dòng hàng và mọi dòng hàng là sản phẩm đã duyệt
 *   phân phối (phiếu chuyển giao Chi nhánh 1 đã chốt). Xem selfDevProduct.ts. Không truyền danh sách đã duyệt thì coi như rỗng.
 * - Hợp đồng chưa chọn loại hình, loại hình khác, hoặc không tìm thấy hợp đồng: không chặn (giữ như cũ).
 */
import { receiptOf } from './partnerGoods';
import { selfDevLotGate, type ApprovedProduct } from './selfDevProduct';

export const CONTRACT_COLLECTION = 'erp_contracts';

type Doc = Record<string, unknown>;

/** Loại hình kết thúc ở hàng mẫu, không mở sản xuất loạt. Khớp endsAfterSample ở src/utils/contractModel.ts. */
const ENDS_AFTER_SAMPLE: Record<string, string> = {
  PROTO_HANG_MAU: 'Hợp đồng prototype kết thúc khi khách nhận mẫu, không lập lô sản xuất loạt được.',
  GIAI_PHAP_DE_TAI: 'Hợp đồng giải pháp, đề tài không sản xuất loạt. Muốn sản xuất thì lập hợp đồng riêng.',
};

/** Loại hình phải chốt thiết kế trước khi sản xuất loạt. Khớp designGate ở src/utils/contractModel.ts. */
const DESIGN_GATE = new Set(['THIET_KE_THEO_DAC_TA']);

/** Số phần đối tác cấp chưa có biên nhận của máy chủ (partnerReceipts thiếu người hoặc giờ nhận). */
export function pendingPartnerGoods(contract: Doc): number {
  const collab = contract.collaboration;
  const items = collab && typeof collab === 'object' && Array.isArray((collab as Doc).items) ? ((collab as Doc).items as unknown[]) : [];
  return items.filter((raw) => {
    if (!raw || typeof raw !== 'object') return false;
    const item = raw as Doc;
    if (item.owner !== 'DOI_TAC') return false;
    return !receiptOf(contract, typeof item.id === 'string' ? item.id : '');
  }).length;
}

export type ContractLotGate = { ok: true } | { ok: false; message: string };

export function contractLotGate(
  contract: Doc | null | undefined,
  approved: Map<string, ApprovedProduct> = new Map()
): ContractLotGate {
  if (!contract) return { ok: true };
  const model = typeof contract.contractModel === 'string' ? contract.contractModel : '';
  const code = typeof contract.code === 'string' && contract.code ? ` ${contract.code}` : '';
  if (model in ENDS_AFTER_SAMPLE) {
    return { ok: false, message: ENDS_AFTER_SAMPLE[model].replace('Hợp đồng', `Hợp đồng${code}`) };
  }
  if (DESIGN_GATE.has(model) && contract.designPhase !== 'SAN_XUAT') {
    return {
      ok: false,
      message: `Hợp đồng${code} thiết kế theo đặc tả chưa chốt thiết kế. Cần chốt thiết kế (giai đoạn "Đã chốt, được sản xuất") rồi mới lập lô sản xuất.`,
    };
  }
  if (model === 'HOP_TAC_SAN_PHAM') {
    const pending = pendingPartnerGoods(contract);
    if (pending > 0) {
      return {
        ok: false,
        message: `Hợp đồng${code} còn ${pending} phần đối tác cấp chưa nhận. Mua hàng xác nhận đã nhận hàng đối tác rồi mới lập lô sản xuất.`,
      };
    }
  }
  return selfDevLotGate(contract, approved);
}
