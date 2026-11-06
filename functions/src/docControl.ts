/**
 * Quyết định kiểm soát tài liệu kỹ thuật. Hàm thuần, không đọc Firestore.
 * Thông báo lỗi bằng tiếng Việt.
 */

export type DocRevStatus = 'DRAFT' | 'TRIAL' | 'RELEASED' | 'OBSOLETE';
export type DocApprovalState = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
export type TrialApproverMode = 'SAME' | 'DEPT_HEAD_ONLY' | 'NONE';

export type DocCode =
  | 'unauthenticated'
  | 'permission-denied'
  | 'not-found'
  | 'invalid-argument'
  | 'failed-precondition';

export interface DocFail {
  ok: false;
  code: DocCode;
  message: string;
}

export interface ActorInput {
  signedIn: boolean;
  emailVerified: boolean;
  lockedClaim: boolean;
  uid: string;
  profileId: string;
  profileStatus: string | null;
  role: string;
  departmentCode: string;
  entity: string;
  adminClaim: boolean;
  tokenRole: string;
  accountKind: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function deny(code: DocCode, message: string): DocFail {
  return { ok: false, code, message };
}

export function hoChiMinhToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addMonthsIso(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + months, day));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isBoardActor(actor: ActorInput): boolean {
  return actor.role === 'SUPREME_ADMIN' ||
    actor.departmentCode === 'BAN_TONG_GIAM_DOC';
}

export function actorGate(actor: ActorInput): DocFail | null {
  if (!actor.signedIn || !actor.uid) return deny('unauthenticated', 'Cần đăng nhập.');
  if (actor.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!actor.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  if (actor.accountKind === 'CUSTOMER') return deny('permission-denied', 'Tài khoản khách không dùng phân hệ này.');
  const status = actor.profileStatus ?? '';
  if (status !== '' && status !== 'ACTIVE') {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  if (!actor.profileId || !actor.role) {
    return deny('permission-denied', 'Hồ sơ chưa có vai trò.');
  }
  return null;
}

export function entityCovers(actor: ActorInput, recordEntity: string): boolean {
  return isBoardActor(actor) || actor.entity === 'ALL' || actor.entity === recordEntity;
}

export function isController(actor: ActorInput, controllerProfileIds: string[]): boolean {
  return controllerProfileIds.includes(actor.profileId) ||
    (actor.profileId !== actor.uid && controllerProfileIds.includes(actor.uid)) ||
    controllerProfileIds.includes(actor.uid);
}

export function isGroupApprover(
  actor: ActorInput,
  approverProfileIds: string[],
  approverDeptHeads: string[]
): boolean {
  if (approverProfileIds.includes(actor.profileId) || approverProfileIds.includes(actor.uid)) return true;
  return actor.role === 'DEPT_HEAD' && approverDeptHeads.includes(actor.departmentCode);
}

function authoringAllowed(actor: ActorInput, controllerProfileIds: string[], authorDepartments: string[], settingsExists: boolean): DocFail | null {
  const board = isBoardActor(actor);
  if (!settingsExists && !board) {
    return deny('permission-denied', 'Chưa cấu hình phân quyền tài liệu – liên hệ Ban Giám đốc.');
  }
  const allowed = board ||
    isController(actor, controllerProfileIds) ||
    authorDepartments.includes(actor.departmentCode);
  if (!allowed) return deny('permission-denied', 'Phòng ban này không được lập phiên bản cho nhóm tài liệu này.');
  return null;
}

export interface CreateInput extends ActorInput {
  settingsExists: boolean;
  controllerProfileIds: string[];
  authorDepartments: string[];
  registerExists: boolean;
  archived: boolean;
  recordEntity: string;
  otherOpen: boolean;
}

/** T1: tạo phiên bản nháp. */
export function decideCreate(input: CreateInput): { ok: true } | DocFail {
  const gate = actorGate(input);
  if (gate) return gate;
  if (!input.registerExists) return deny('not-found', 'Không thấy tài liệu trong sổ đăng ký.');
  if (input.archived) return deny('failed-precondition', 'Tài liệu đã lưu trữ.');
  if (!entityCovers(input, input.recordEntity)) return deny('permission-denied', 'Không lập phiên bản cho pháp nhân khác.');
  if (input.otherOpen) return deny('failed-precondition', 'Đã có phiên bản nháp hoặc đang chờ duyệt thử nghiệm.');
  const authoring = authoringAllowed(input, input.controllerProfileIds, input.authorDepartments, input.settingsExists);
  if (authoring) return authoring;
  return { ok: true };
}

export interface DraftEditInput extends ActorInput {
  settingsExists: boolean;
  controllerProfileIds: string[];
  revisionExists: boolean;
  recordEntity: string;
  status: DocRevStatus;
  approvalState: DocApprovalState;
  authorUid: string;
}

/** T2: sửa nháp khi chưa trình hoặc đã bị trả lại. */
export function decideDraftEdit(input: DraftEditInput): { ok: true } | DocFail {
  const gate = actorGate(input);
  if (gate) return gate;
  if (!input.revisionExists) return deny('not-found', 'Không thấy phiên bản.');
  if (!entityCovers(input, input.recordEntity)) return deny('permission-denied', 'Không sửa phiên bản của pháp nhân khác.');
  if (input.status !== 'DRAFT' || (input.approvalState !== 'NONE' && input.approvalState !== 'REJECTED')) {
    return deny('failed-precondition', 'Chỉ sửa được phiên bản nháp chưa trình hoặc đã bị trả lại.');
  }
  const board = isBoardActor(input);
  const author = input.authorUid === input.uid || input.authorUid === input.profileId;
  if (!board && !author && !(input.settingsExists && isController(input, input.controllerProfileIds))) {
    return deny('permission-denied', 'Chỉ người lập hoặc thư ký tài liệu được sửa phiên bản này.');
  }
  return { ok: true };
}

export interface SubmitInput extends ActorInput {
  settingsExists: boolean;
  controllerProfileIds: string[];
  authorDepartments: string[];
  trialApproverMode: TrialApproverMode;
  revisionExists: boolean;
  recordEntity: string;
  archived: boolean;
  status: DocRevStatus;
  approvalState: DocApprovalState;
  authorUid: string;
  changeSummary: string;
  effectiveFrom: string;
  trialScope: string;
  fileCount: number;
  externalRef: string;
  otherOpen: boolean;
  target: 'TRIAL' | 'RELEASED';
  today: string;
}

/** T3, T3b, T4. */
export function decideSubmit(input: SubmitInput): { ok: true; directTrial: boolean } | DocFail {
  const gate = actorGate(input);
  if (gate) return gate;
  if (!input.revisionExists) return deny('not-found', 'Không thấy phiên bản.');
  if (input.archived) return deny('failed-precondition', 'Tài liệu đã lưu trữ.');
  if (!entityCovers(input, input.recordEntity)) return deny('permission-denied', 'Không trình phiên bản của pháp nhân khác.');
  if (input.approvalState === 'PENDING') return deny('failed-precondition', 'Phiên bản đang chờ duyệt.');
  if (input.otherOpen) return deny('failed-precondition', 'Đã có phiên bản nháp hoặc đang chờ duyệt thử nghiệm.');
  const board = isBoardActor(input);
  if (!input.settingsExists && !board) {
    return deny('permission-denied', 'Chưa cấu hình phân quyền tài liệu – liên hệ Ban Giám đốc.');
  }
  const author = input.authorUid === input.uid || input.authorUid === input.profileId;
  const controller = input.settingsExists && isController(input, input.controllerProfileIds);
  if (!board && !author && !controller) {
    return deny('permission-denied', 'Chỉ người lập hoặc thư ký tài liệu được trình phiên bản.');
  }
  const summary = (input.changeSummary || '').trim();
  if (summary.length < 1 || summary.length > 2000) {
    return deny('invalid-argument', 'Cần ghi lý do / nội dung thay đổi (tối đa 2000 ký tự).');
  }
  const external = (input.externalRef || '').trim();
  if (input.fileCount < 1 && !external) {
    return deny('invalid-argument', 'Cần đính kèm ít nhất một tệp hoặc ghi nơi lưu tài liệu.');
  }
  if (input.target === 'TRIAL') {
    if (input.status !== 'DRAFT') return deny('failed-precondition', 'Chỉ gửi thử nghiệm từ bản nháp.');
    const scope = (input.trialScope || '').trim();
    if (scope.length < 1 || scope.length > 500) {
      return deny('invalid-argument', 'Cần ghi phạm vi thử nghiệm (tối đa 500 ký tự).');
    }
    return { ok: true, directTrial: input.trialApproverMode === 'NONE' };
  }
  if (input.target !== 'RELEASED') return deny('invalid-argument', 'Trạng thái đích không hợp lệ.');
  if (input.status !== 'DRAFT' && input.status !== 'TRIAL') {
    return deny('failed-precondition', 'Chỉ gửi ban hành từ bản nháp hoặc bản thử nghiệm.');
  }
  if (!DATE.test(input.effectiveFrom || '')) return deny('invalid-argument', 'Cần chọn ngày hiệu lực.');
  if (input.effectiveFrom < input.today) return deny('invalid-argument', 'Ngày hiệu lực không được trước hôm nay.');
  return { ok: true, directTrial: false };
}

export interface ApprovalInput extends ActorInput {
  recordEntity: string;
  revisionStatus: DocRevStatus;
  approvalExists: boolean;
  approvalStatus: string;
  approverUids: string[];
  requesterUid: string;
  authorUid: string;
  submittedByUid: string;
  revisionExists: boolean;
  approvalState: DocApprovalState;
  targetStatus: '' | 'TRIAL' | 'RELEASED';
  decision: 'approve' | 'reject';
  reason: string;
}

/** T5, T6. Không tự duyệt. */
export function decideApproval(input: ApprovalInput): { ok: true } | DocFail {
  const gate = actorGate(input);
  if (gate) return gate;
  if (!input.approvalExists || !input.revisionExists) return deny('not-found', 'Không thấy phiếu duyệt.');
  if (!entityCovers(input, input.recordEntity)) return deny('permission-denied', 'Không duyệt tài liệu của pháp nhân khác.');
  if ((input.targetStatus === 'TRIAL' && input.revisionStatus !== 'DRAFT') ||
      (input.targetStatus === 'RELEASED' && !['DRAFT', 'TRIAL'].includes(input.revisionStatus))) {
    return deny('failed-precondition', 'Phiên bản không còn ở trạng thái được phép duyệt.');
  }
  if (input.approvalStatus !== 'Chờ phê duyệt' || input.approvalState !== 'PENDING') {
    return deny('failed-precondition', 'Phiếu này không còn chờ duyệt.');
  }
  if (input.targetStatus !== 'TRIAL' && input.targetStatus !== 'RELEASED') {
    return deny('failed-precondition', 'Phiếu duyệt thiếu trạng thái đích.');
  }
  const selfIds = new Set([input.authorUid, input.submittedByUid, input.requesterUid].filter(Boolean));
  if (selfIds.has(input.uid) || (input.profileId && selfIds.has(input.profileId))) {
    return deny('permission-denied', 'Bạn không được tự duyệt phiên bản do mình lập.');
  }
  const board = isBoardActor(input);
  const listed = input.approverUids.includes(input.uid) ||
    (input.profileId !== '' && input.approverUids.includes(input.profileId));
  if (!board && !listed) return deny('permission-denied', 'Bạn không có quyền duyệt phiên bản này.');
  if (input.decision === 'reject') {
    const reason = (input.reason || '').trim();
    if (reason.length < 1 || reason.length > 2000) {
      return deny('invalid-argument', 'Cần nhập lý do từ chối (tối đa 2000 ký tự).');
    }
  } else if (input.decision !== 'approve') {
    return deny('invalid-argument', 'Quyết định không hợp lệ.');
  }
  return { ok: true };
}

export interface ObsoleteInput extends ActorInput {
  settingsExists: boolean;
  controllerProfileIds: string[];
  approverProfileIds: string[];
  approverDeptHeads: string[];
  revisionExists: boolean;
  recordEntity: string;
  status: DocRevStatus;
  reason: string;
}

/** T8: thu hồi bản thử nghiệm hoặc bản ban hành. */
export function decideObsolete(input: ObsoleteInput): { ok: true } | DocFail {
  const gate = actorGate(input);
  if (gate) return gate;
  if (!input.revisionExists) return deny('not-found', 'Không thấy phiên bản.');
  if (!entityCovers(input, input.recordEntity)) return deny('permission-denied', 'Không thu hồi phiên bản của pháp nhân khác.');
  if (input.status !== 'RELEASED' && input.status !== 'TRIAL') {
    return deny('failed-precondition', 'Chỉ thu hồi được bản thử nghiệm hoặc bản đang ban hành.');
  }
  const reason = (input.reason || '').trim();
  if (reason.length < 1 || reason.length > 2000) {
    return deny('invalid-argument', 'Cần ghi lý do thu hồi (tối đa 2000 ký tự).');
  }
  const board = isBoardActor(input);
  if (!input.settingsExists && !board) {
    return deny('permission-denied', 'Chưa cấu hình phân quyền tài liệu – liên hệ Ban Giám đốc.');
  }
  const allowed = board ||
    isController(input, input.controllerProfileIds) ||
    isGroupApprover(input, input.approverProfileIds, input.approverDeptHeads);
  if (!allowed) return deny('permission-denied', 'Bạn không được thu hồi phiên bản này.');
  return { ok: true };
}

export interface DeleteInput extends ActorInput {
  settingsExists: boolean;
  controllerProfileIds: string[];
  revisionExists: boolean;
  status: DocRevStatus;
  approvalState: DocApprovalState;
  authorUid: string;
  fileCount: number;
}

/** T9: xóa nháp chưa có tệp và không đang chờ duyệt. Quản trị luôn được xóa. */
export function decideDelete(input: DeleteInput): { ok: true } | DocFail {
  const gate = actorGate(input);
  if (gate) return gate;
  if (!input.revisionExists) return deny('not-found', 'Không thấy phiên bản.');
  if (isBoardActor(input)) return { ok: true };
  if (input.status !== 'DRAFT' || input.approvalState === 'PENDING' || input.fileCount > 0) {
    return deny('failed-precondition', 'Chỉ xóa được bản nháp chưa có tệp và không đang chờ duyệt.');
  }
  const author = input.authorUid === input.uid || input.authorUid === input.profileId;
  const controller = input.settingsExists && isController(input, input.controllerProfileIds);
  if (!author && !controller) return deny('permission-denied', 'Chỉ người lập hoặc thư ký tài liệu được xóa bản nháp này.');
  return { ok: true };
}

export interface ActivationRevision {
  id: string;
  status: DocRevStatus;
  effectiveFrom: string;
  releasedAt: string;
}

export interface ActivationPlan {
  ok: true;
  currentId: string;
  obsoleteIds: string[];
}

/**
 * Bản RELEASED có ngày hiệu lực đã tới thì một bản trở thành hiện hành,
 * các bản RELEASED đã tới hạn còn lại chuyển hết hiệu lực.
 * Bản có ngày hiệu lực tương lai giữ nguyên. Gọi lại không đổi kết quả.
 */
export function planActivation(revisions: ActivationRevision[], today: string): ActivationPlan | DocFail {
  if (!DATE.test(today)) return deny('invalid-argument', 'Ngày hiệu lực không được trước hôm nay.');
  const due = revisions.filter((rev) =>
    rev.status === 'RELEASED' && DATE.test(rev.effectiveFrom || '') && rev.effectiveFrom <= today
  );
  if (due.length === 0) return { ok: true, currentId: '', obsoleteIds: [] };
  const ranked = [...due].sort((left, right) => {
    if (left.effectiveFrom !== right.effectiveFrom) return right.effectiveFrom.localeCompare(left.effectiveFrom);
    if ((left.releasedAt || '') !== (right.releasedAt || '')) return (right.releasedAt || '').localeCompare(left.releasedAt || '');
    return right.id.localeCompare(left.id);
  });
  const current = ranked[0];
  return {
    ok: true,
    currentId: current.id,
    obsoleteIds: ranked.slice(1).map((rev) => rev.id),
  };
}

export interface StatusEvent {
  at: string;
  by: string;
  byUid: string;
  from: string;
  to: string;
  comment: string;
}

export function appendHistory(history: StatusEvent[] | undefined, event: StatusEvent): StatusEvent[] {
  return [...(history || []), event].slice(-40);
}
