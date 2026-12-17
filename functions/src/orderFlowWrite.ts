/**
 * Điều phối writeOrderFlow / readOrderFlow: đọc đúng tài liệu cần cho từng thao tác rồi gọi lõi thuần orderFlow.ts.
 * Không phụ thuộc firebase-admin: callable truyền vào hàm đọc tài liệu và hàm truy vấn (trong giao dịch).
 */
import type { Caller, Reader } from './attendanceWrite';
import { isDeptStepDoc } from './orderDept';
import { resolveOrderIdentity } from './orderLotsWrite';
import {
  acceptHandover,
  bomDocId,
  canReadFlow,
  CONTRACT_COLLECTION,
  createHandover,
  ECN_COLLECTION,
  LOT_COLLECTION,
  lockBom,
  ORDER_FLOW_COLLECTION,
  PLAN_COLLECTION,
  rdProgressId,
  receiveHandover,
  reopenBom,
  saveBom,
  setRdStep,
  type Doc,
  type FlowResult,
  type Who,
} from './orderFlow';

/** Truy vấn bằng nhau trên một trường (admin SDK trong giao dịch). */
export type Query = (collection: string, field: string, value: string) => Promise<Doc[]>;

export const FLOW_ACTIONS = ['bomSave', 'bomLock', 'bomReopen', 'handoverCreate', 'handoverReceive', 'handoverAccept', 'rdStep'] as const;
export type FlowAction = (typeof FLOW_ACTIONS)[number];

function idOk(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 160 && !id.includes('/') && id !== '.' && id !== '..';
}

export async function whoFor(caller: Caller, read: Reader): Promise<Who> {
  const ident = await resolveOrderIdentity(caller, read);
  return { uid: caller.uid, admin: ident.admin, actor: ident.actor };
}

const bad = (message: string): FlowResult<never> => ({ ok: false, code: 'invalid-argument', message });

/**
 * Xét một thao tác ghi. Trả { ok, id, data } để callable ghi (set toàn bộ tài liệu), hoặc lỗi tiếng Việt.
 */
export async function planOrderFlowWrite(
  caller: Caller,
  raw: unknown,
  read: Reader,
  query: Query,
  now: string,
  newId: () => string
): Promise<FlowResult> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const action = input.action as FlowAction;
  if (!(FLOW_ACTIONS as readonly string[]).includes(String(action))) return bad('Thao tác không hợp lệ.');
  const w = await whoFor(caller, read);
  const flow = (id: string) => read(`${ORDER_FLOW_COLLECTION}/${id}`);

  if (action === 'bomSave' || action === 'bomLock' || action === 'bomReopen') {
    if (!idOk(input.contractId)) return bad('Thiếu mã hợp đồng.');
    const contractId = input.contractId;
    const [contract, bom] = await Promise.all([read(`${CONTRACT_COLLECTION}/${contractId}`), flow(bomDocId(contractId))]);
    if (action === 'bomSave') {
      return saveBom(w, { contractId, lines: input.lines, orderQuantity: input.orderQuantity, expectVersion: input.expectVersion }, { contract, bom }, now);
    }
    if (action === 'bomLock') {
      return lockBom(w, { contractId, expectVersion: input.expectVersion, note: input.note }, { contract, bom }, now);
    }
    const ecnId = typeof input.ecnId === 'string' ? input.ecnId.trim() : '';
    if (ecnId && !idOk(ecnId)) return bad('Mã ECN không hợp lệ.');
    const ecn = ecnId ? await read(`${ECN_COLLECTION}/${ecnId}`) : null;
    return reopenBom(w, { contractId, reason: input.reason, ecnId, expectVersion: input.expectVersion }, { contract, bom, ecn }, now);
  }

  if (action === 'handoverCreate') {
    if (!idOk(input.contractId) || !idOk(input.planId)) return bad('Thiếu mã hợp đồng hoặc kế hoạch.');
    const contractId = input.contractId;
    const [contract, plan, lots, flows] = await Promise.all([
      read(`${CONTRACT_COLLECTION}/${contractId}`),
      read(`${PLAN_COLLECTION}/${input.planId}`),
      query(LOT_COLLECTION, 'contractId', contractId),
      query(ORDER_FLOW_COLLECTION, 'contractId', contractId),
    ]);
    const handovers = flows.filter((d) => d.kind === 'HANDOVER');
    return createHandover(
      w,
      {
        type: input.type,
        contractId,
        planId: input.planId,
        product: input.product,
        documents: input.documents,
        lotIds: input.lotIds,
        quantityPassed: input.quantityPassed,
        quantityFailed: input.quantityFailed,
        designVersion: input.designVersion,
        toDept: input.toDept,
        note: input.note,
      },
      { contract, plan, lots, handovers },
      now,
      newId()
    );
  }

  if (action === 'handoverReceive' || action === 'handoverAccept') {
    if (!idOk(input.handoverId) || !String(input.handoverId).startsWith('ho-')) return bad('Mã phiếu không hợp lệ.');
    const h = await flow(input.handoverId);
    if (h && h.updatedAt !== input.ifMatch && typeof input.ifMatch === 'string') {
      return { ok: false, code: 'aborted', message: 'Phiếu vừa được người khác cập nhật. Tải lại rồi thử lại.' };
    }
    return action === 'handoverReceive'
      ? receiveHandover(w, { decision: input.decision, reason: input.reason }, h, now)
      : acceptHandover(w, { side: input.side, note: input.note }, h, now);
  }

  // rdStep
  if (!idOk(input.planId)) return bad('Thiếu mã kế hoạch.');
  const plan = await read(`${PLAN_COLLECTION}/${input.planId}`);
  const contractId = plan && typeof plan.contractId === 'string' ? plan.contractId : '';
  const [progress, flows] = await Promise.all([
    flow(rdProgressId(input.planId)),
    idOk(contractId) ? query(ORDER_FLOW_COLLECTION, 'contractId', contractId) : Promise.resolve([] as Doc[]),
  ]);
  return setRdStep(
    w,
    { planId: input.planId, milestoneId: input.milestoneId, status: input.status, note: input.note },
    { plan: plan ? { ...plan, id: plan.id ?? input.planId } : null, progress, handovers: flows.filter((d) => d.kind === 'HANDOVER') },
    now
  );
}

export interface FlowReadResult {
  ok: boolean;
  message?: string;
  docs: Doc[];
}

/**
 * readOrderFlow: { contractId } trả BOM, phiếu bàn giao, tiến độ R&D của hợp đồng;
 * { contractCode } chỉ trả BOM (Tài chính xét phiếu chi mua NVL). Mỗi tài liệu lọc theo pháp nhân người đọc.
 */
export async function readOrderFlowDocs(caller: Caller, raw: unknown, read: Reader, query: Query): Promise<FlowReadResult> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const w = await whoFor(caller, read);
  let docs: Doc[];
  if (idOk(input.contractId)) {
    docs = await query(ORDER_FLOW_COLLECTION, 'contractId', input.contractId);
  } else if (typeof input.contractCode === 'string' && input.contractCode.trim() && input.contractCode.length <= 64) {
    docs = (await query(ORDER_FLOW_COLLECTION, 'contractCode', input.contractCode.trim())).filter((d) => d.kind === 'BOM');
  } else {
    return { ok: false, message: 'Thiếu mã hợp đồng.', docs: [] };
  }
  // Việc của P. Văn phòng / P. Đầu tư đọc qua readOrderDept (đề xuất đầu tư có lọc người xem).
  docs = docs.filter((d) => !isDeptStepDoc(d));
  const visible = docs.filter((d) => canReadFlow(w, d.entity));
  if (docs.length > 0 && visible.length === 0) return { ok: false, message: 'Không có quyền xem hồ sơ của hợp đồng này.', docs: [] };
  if (docs.length === 0 && !canReadFlow(w, (w.actor || {}).entity ?? 'MIG')) {
    return { ok: false, message: 'Không có quyền xem.', docs: [] };
  }
  return { ok: true, docs: visible };
}
