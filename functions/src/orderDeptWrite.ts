/**
 * Điều phối writeOrderDept / readOrderDept: đọc đúng tài liệu cho từng thao tác rồi gọi lõi thuần orderDept.ts.
 * Không phụ thuộc firebase-admin: callable truyền hàm đọc tài liệu và hàm truy vấn.
 */
import type { Caller, Reader } from './attendanceWrite';
import { CONTRACT_COLLECTION, ORDER_FLOW_COLLECTION, PLAN_COLLECTION, entityOk, isActive, isBoard, type Doc, type FlowResult } from './orderFlow';
import { whoFor, type Query } from './orderFlowWrite';
import {
  archiveDocId,
  canReadDeptDoc,
  canReadInvest,
  contractInfo,
  decideInvest,
  financeInvest,
  handoverArchive,
  isDeptStepDoc,
  isFinanceStaff,
  isInvestStaff,
  isOfficeStaff,
  legalDocId,
  progressInvest,
  receiveArchive,
  requestLegalReview,
  reviewLegal,
  saveInvest,
  submitInvest,
} from './orderDept';

export const DEPT_ACTIONS = [
  'legalRequest',
  'legalReview',
  'archiveHandover',
  'archiveReceive',
  'investSave',
  'investSubmit',
  'investFinance',
  'investDecide',
  'investProgress',
] as const;
export type DeptAction = (typeof DEPT_ACTIONS)[number];

function idOk(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 160 && !id.includes('/') && id !== '.' && id !== '..';
}

const bad = (message: string): FlowResult<never> => ({ ok: false, code: 'invalid-argument', message });
const stale = (): FlowResult<never> => ({ ok: false, code: 'aborted', message: 'Hồ sơ vừa được người khác cập nhật. Tải lại rồi thử lại.' });

/** ifMatch là updatedAt đang thấy; bỏ trống thì không so. */
function staleOf(cur: Doc | null, ifMatch: unknown): boolean {
  return typeof ifMatch === 'string' && !!cur && cur.updatedAt !== ifMatch;
}

export async function planOrderDeptWrite(
  caller: Caller,
  raw: unknown,
  read: Reader,
  now: string,
  newId: () => string
): Promise<FlowResult> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const action = input.action as DeptAction;
  if (!(DEPT_ACTIONS as readonly string[]).includes(String(action))) return bad('Thao tác không hợp lệ.');
  const w = await whoFor(caller, read);
  const flow = (id: string) => read(`${ORDER_FLOW_COLLECTION}/${id}`);

  if (action === 'legalRequest' || action === 'legalReview' || action === 'archiveHandover' || action === 'archiveReceive') {
    if (!idOk(input.contractId)) return bad('Thiếu mã hợp đồng.');
    const contractId = input.contractId;
    const legal = action === 'legalRequest' || action === 'legalReview';
    const [contract, cur] = await Promise.all([
      read(`${CONTRACT_COLLECTION}/${contractId}`),
      flow(legal ? legalDocId(contractId) : archiveDocId(contractId)),
    ]);
    if (staleOf(cur, input.ifMatch)) return stale();
    const ct = contractInfo(contractId, contract);
    if (action === 'legalRequest') return requestLegalReview(w, { note: input.note }, ct, cur, now);
    if (action === 'legalReview') return reviewLegal(w, { result: input.result, note: input.note }, cur, now);
    if (action === 'archiveHandover') return handoverArchive(w, { items: input.items, note: input.note }, ct, cur, now);
    return receiveArchive(
      w,
      { decision: input.decision, location: input.location, electronicRef: input.electronicRef, retentionYears: input.retentionYears, reason: input.reason },
      cur,
      now
    );
  }

  if (action === 'investSave') {
    const id = typeof input.id === 'string' && input.id ? input.id : '';
    if (id && (!idOk(id) || !id.startsWith('inv-'))) return bad('Mã đề xuất không hợp lệ.');
    if (id) {
      const cur = await flow(id);
      if (!cur) return { ok: false, code: 'not-found', message: 'Không tìm thấy đề xuất đầu tư.' };
      if (staleOf(cur, input.ifMatch)) return stale();
      return saveInvest(w, input, { contract: null, cur, plan: null }, now, id);
    }
    if (!idOk(input.contractId)) return bad('Thiếu mã hợp đồng.');
    const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
    if (planId && !idOk(planId)) return bad('Mã kế hoạch không hợp lệ.');
    const [contract, plan] = await Promise.all([
      read(`${CONTRACT_COLLECTION}/${input.contractId}`),
      planId ? read(`${PLAN_COLLECTION}/${planId}`) : Promise.resolve(null),
    ]);
    return saveInvest(w, input, { contract: contractInfo(input.contractId, contract), cur: null, plan }, now, newId());
  }

  if (!idOk(input.id) || !String(input.id).startsWith('inv-')) return bad('Mã đề xuất không hợp lệ.');
  const cur = await flow(input.id);
  if (staleOf(cur, input.ifMatch)) return stale();
  if (action === 'investSubmit') return submitInvest(w, cur, now);
  if (action === 'investFinance') return financeInvest(w, { verdict: input.verdict, note: input.note }, cur, now);
  if (action === 'investDecide') return decideInvest(w, { decision: input.decision, note: input.note }, cur, now);
  return progressInvest(w, { status: input.status, note: input.note, spent: input.spent }, cur, now);
}

export interface DeptReadResult {
  ok: boolean;
  message?: string;
  docs: Doc[];
}

export const DESK_SCOPES = ['INVEST', 'OFFICE'] as const;

/**
 * readOrderDept:
 * - { contractId }: rà soát pháp chế, lưu trữ, đề xuất đầu tư của hợp đồng (đề xuất đầu tư lọc theo người xem).
 * - { scope: 'INVEST' }: mọi đề xuất đầu tư người xem được (Ban TGĐ, P. Đầu tư, Tài chính – Kế toán).
 * - { scope: 'OFFICE' }: đề nghị rà soát và phiếu lưu trữ (P. Văn phòng, Ban TGĐ).
 */
export async function readOrderDeptDocs(caller: Caller, raw: unknown, read: Reader, query: Query, now: string): Promise<DeptReadResult> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const w = await whoFor(caller, read);
  const nowMs = Date.parse(now);
  if (!isActive(w)) return { ok: false, message: 'Không có quyền xem.', docs: [] };
  if (idOk(input.contractId)) {
    const docs = (await query(ORDER_FLOW_COLLECTION, 'contractId', input.contractId)).filter(isDeptStepDoc);
    return { ok: true, docs: docs.filter((d) => canReadDeptDoc(w, d, nowMs)) };
  }
  if (input.scope === 'INVEST') {
    if (!isInvestStaff(w) && !isFinanceStaff(w, nowMs)) return { ok: false, message: 'Chỉ Ban TGĐ, P. Đầu tư và Tài chính – Kế toán xem danh sách đề xuất đầu tư.', docs: [] };
    const docs = await query(ORDER_FLOW_COLLECTION, 'kind', 'INVEST');
    return { ok: true, docs: docs.filter((d) => canReadInvest(w, d, nowMs)) };
  }
  if (input.scope === 'OFFICE') {
    if (!isOfficeStaff(w, nowMs) && !isBoard(w)) return { ok: false, message: 'Chỉ P. Văn phòng và Ban TGĐ xem danh sách này.', docs: [] };
    const [legal, archive] = await Promise.all([
      query(ORDER_FLOW_COLLECTION, 'kind', 'LEGAL_REVIEW'),
      query(ORDER_FLOW_COLLECTION, 'kind', 'ARCHIVE'),
    ]);
    return { ok: true, docs: [...legal, ...archive].filter((d) => entityOk(w, d.entity)) };
  }
  return { ok: false, message: 'Thiếu mã hợp đồng.', docs: [] };
}
