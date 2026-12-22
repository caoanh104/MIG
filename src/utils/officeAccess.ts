/**
 * Phân hệ 27: người đang đăng nhập được tải phần nào của erp_office_admin, và câu báo khi một phần không tải được.
 * Logic thuần, không gọi Firebase. Phải khớp oa() / listOk() trong firestore.rules và functions/src/officeAdminWrite.ts:
 * hồ sơ ghi SUPREME_ADMIN chỉ là quản trị khi token đăng nhập cũng có quyền quản trị; không có thì xét theo phòng ban.
 */
import type { OfficeActor, OfficeDoc, OfficeEntity } from './officeAdmin';

export interface OfficeAccess {
  /** Quản trị thật: hồ sơ SUPREME_ADMIN và token có quyền quản trị. */
  admin: boolean;
  /** Văn phòng (HC-NS), Ban TGĐ hoặc quản trị: thêm xe, phòng; xem hồ sơ chung không mật. */
  manager: boolean;
  /** Xem cả hồ sơ mật của pháp nhân. */
  board: boolean;
  accountant: boolean;
  /** Mã phòng nếu là trưởng phòng. */
  claimDepartment: string;
}

type AccessUser = Pick<OfficeActor, 'role' | 'departmentCode' | 'status' | 'accountKind'>;

const NO_ACCESS: OfficeAccess = { admin: false, manager: false, board: false, accountant: false, claimDepartment: '' };

export function tokenIsAdmin(claims: Record<string, unknown> | null | undefined): boolean {
  return claims?.email_verified === true && (claims.admin === true || claims.role === 'SUPREME_ADMIN');
}

export function officeAccess(user: AccessUser | null | undefined, tokenAdmin: boolean): OfficeAccess {
  if (!user || user.status === 'LOCKED' || user.status === 'DELETED') return NO_ACCESS;
  if (user.accountKind && user.accountKind !== 'STAFF') return NO_ACCESS;
  const admin = user.role === 'SUPREME_ADMIN' && tokenAdmin;
  const office = user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU';
  const executive = user.departmentCode === 'BAN_TONG_GIAM_DOC';
  const head = user.role === 'DEPT_HEAD';
  return {
    admin,
    manager: admin || office || executive,
    board: admin || executive || (head && office),
    accountant: user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN',
    claimDepartment: head ? user.departmentCode || '' : '',
  };
}

/** Vai dùng khi duyệt công tác phí: máy chủ không coi hồ sơ SUPREME_ADMIN thiếu quyền trong token là cấp Ban Giám đốc. */
export function claimActorFor<T extends OfficeActor | null>(actor: T, access: OfficeAccess): T {
  return actor?.role === 'SUPREME_ADMIN' && !access.admin ? { ...actor, role: 'STAFF' } : actor;
}

export interface OfficeFilter {
  field: string;
  op: '==' | 'array-contains';
  value: string | boolean;
}

export interface OfficeQueryPlan {
  key: string;
  label: string;
  filters: OfficeFilter[];
  /** Dùng khi truy vấn chính bị từ chối quyền (hồ sơ và token lệch nhau). */
  fallback?: OfficeFilter[];
}

const eq = (field: string, value: string | boolean): OfficeFilter => ({ field, op: '==', value });

/** Mọi truy vấn trang đầu của phân hệ. Tất cả đều kèm orderBy('updatedAt', 'desc'). */
export function officeQueryPlans(
  uid: string,
  entities: readonly OfficeEntity[],
  scope: Pick<OfficeAccess, 'manager' | 'board' | 'accountant' | 'claimDepartment'>,
): OfficeQueryPlan[] {
  const plans: OfficeQueryPlan[] = [
    { key: 'own', label: 'hồ sơ của bạn', filters: [eq('ownerUid', uid)] },
    { key: 'invited', label: 'cuộc họp bạn được mời', filters: [{ field: 'participantUids', op: 'array-contains', value: uid }] },
  ];
  entities.forEach((entity) => {
    const add = (key: string, label: string, filters: OfficeFilter[], fallback?: OfficeFilter[]) => {
      plans.push({ key: `${key}:${entity}`, label: `${label} (${entity})`, filters, ...(fallback ? { fallback } : {}) });
    };
    add('threshold', 'ngưỡng duyệt công tác phí', [eq('kind', 'THRESHOLD'), eq('entity', entity)]);
    add('rooms', 'danh mục phòng họp', [eq('kind', 'ROOM'), eq('entity', entity)]);
    add('vehicles', 'danh mục xe', [eq('kind', 'VEHICLE'), eq('entity', entity)]);
    const open = [eq('entity', entity), eq('confidential', false)];
    if (scope.board) add('all', 'hồ sơ chung của đơn vị', [eq('entity', entity)], scope.manager ? open : undefined);
    else if (scope.manager) add('all', 'hồ sơ chung của đơn vị', open);
    if (scope.accountant) add('payable', 'công tác phí chuyển Kế toán', [eq('entity', entity), eq('status', 'CHUYEN_KE_TOAN')]);
    if (scope.claimDepartment && !scope.manager && !scope.board) {
      add('claims', 'công tác phí của phòng', [eq('kind', 'TRIP_CLAIM'), eq('departmentCode', scope.claimDepartment), eq('entity', entity)]);
    }
  });
  return plans;
}

export interface OfficeLoadIssue {
  key: string;
  label: string;
}

/** Nêu đúng phần chưa tải được, để người dùng biết các phần còn lại vẫn dùng được. */
export function officeLoadMessage(issues: readonly OfficeLoadIssue[]): string {
  if (!issues.length) return '';
  const labels = [...new Set(issues.map((row) => row.label))].join(', ');
  return `Chưa tải được: ${labels}. Các phần khác vẫn dùng bình thường. Thử tải lại trang, nếu vẫn vậy thì gửi Góp ý.`;
}

export interface OfficeLoadState {
  issues: OfficeLoadIssue[];
  /** Khóa mọi phần đang được tải. Rỗng: chưa bắt đầu tải. */
  requested: string[];
  /** Khóa các phần đã có kết quả từ máy chủ. */
  loaded: string[];
}

export const OFFICE_LOADING: OfficeLoadState = { issues: [], requested: [], loaded: [] };

/** other: pháp nhân này không nằm trong phạm vi đang xem nên không có truy vấn nào cho nó. */
export type CatalogState = 'loading' | 'failed' | 'ready' | 'other';

/** Danh mục xe trống chỉ có nghĩa là "chưa có xe" khi đã tải xong. */
export function vehicleCatalogState(state: OfficeLoadState, entities: readonly string[]): CatalogState {
  const keys = entities.map((entity) => `vehicles:${entity}`);
  if (state.issues.some((row) => keys.includes(row.key))) return 'failed';
  if (state.requested.length && keys.some((key) => !state.requested.includes(key))) return 'other';
  return keys.every((key) => state.loaded.includes(key)) ? 'ready' : 'loading';
}

/** Câu hướng dẫn khi form đăng ký xe không có xe nào để chọn. */
export function emptyVehicleHint(manager: boolean, state: CatalogState, entity: string): string {
  if (state === 'loading') return 'Đang tải danh mục xe.';
  if (state === 'other') return `Màn hình đang xem pháp nhân khác nên chưa có danh mục xe của ${entity}. Đóng phiếu rồi đăng ký lại theo pháp nhân đang xem.`;
  if (state === 'failed') return 'Chưa tải được danh mục xe. Thử tải lại trang.';
  return manager
    ? `Danh mục chưa có xe nào của ${entity}. Bấm "Thêm xe", lưu xong sẽ quay lại phiếu này, thông tin đã nhập vẫn giữ nguyên.`
    : `Danh mục chưa có xe nào của ${entity}. Nhờ Văn phòng (Hành chính – Nhân sự) thêm xe, sau đó gửi lại phiếu.`;
}

/** Pháp nhân ghi mới phải nằm trong phạm vi đang tải, nếu không hồ sơ lưu xong không hiện và danh mục không có. */
export function writeEntityWithin(preferred: OfficeEntity, entities: readonly OfficeEntity[]): OfficeEntity {
  return entities.includes(preferred) ? preferred : entities[0] ?? preferred;
}

const isNewer = (saved: OfficeDoc, current: OfficeDoc | undefined) => !current || saved.updatedAt > current.updatedAt;

/** Xe vừa lưu mà máy chủ chưa đẩy về: giữ lại cho tới khi danh sách có bản bằng hoặc mới hơn. */
export function pendingSaved(docs: readonly OfficeDoc[], saved: readonly OfficeDoc[]): OfficeDoc[] {
  return saved.filter((row) => isNewer(row, docs.find((item) => item.id === row.id)));
}

export function withSaved(docs: readonly OfficeDoc[], saved: readonly OfficeDoc[]): OfficeDoc[] {
  const pending = pendingSaved(docs, saved);
  if (!pending.length) return [...docs];
  return [...pending, ...docs.filter((row) => !pending.some((item) => item.id === row.id))];
}
