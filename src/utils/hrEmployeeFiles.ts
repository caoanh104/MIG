export const HR_FILE_COLLECTION = 'erp_employee_files';
export const HR_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const HR_FILE_MAX_PER_EMPLOYEE = 30;

export const HR_FILE_KINDS = [
  { id: 'CCCD', label: 'Ảnh CCCD' },
  { id: 'BANG_CAP', label: 'Bằng cấp, chứng chỉ' },
  { id: 'HOP_DONG', label: 'Hợp đồng đã ký' },
  { id: 'ANH_CA_NHAN', label: 'Ảnh cá nhân' },
  { id: 'KHAC', label: 'Giấy tờ khác' },
] as const;

export type HrFileKind = (typeof HR_FILE_KINDS)[number]['id'];

export const HR_FILE_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

const KIND_IDS = new Set<string>(HR_FILE_KINDS.map((item) => item.id));
const TYPES = new Set<string>(HR_FILE_CONTENT_TYPES);
const LEAF = /^[A-Za-z0-9_.-]{8,160}$/;
const EMP_ID = /^[A-Za-z0-9_-]{1,128}$/;
const ENTITIES = new Set(['MIG', 'MVN', 'MSG']);

export interface HrEmployeeFile {
  id: string;
  employeeId: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  kind: HrFileKind;
  name: string;
  storagePath: string;
  contentType: string;
  size: number;
  uploadedAt: string;
  uploadedByUid: string;
}

export function hrFileKindLabel(kind: string): string {
  return HR_FILE_KINDS.find((item) => item.id === kind)?.label || kind;
}

export function hrFileContentType(file: { name?: string; type?: string }): string {
  const type = (file.type || '').toLowerCase();
  if (TYPES.has(type)) return type;
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.heic')) return 'image/heic';
  if (name.endsWith('.heif')) return 'image/heif';
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return '';
}

export function hrFileIssue(file: { name?: string; type?: string; size?: number }): string | null {
  const contentType = hrFileContentType(file);
  if (!contentType) return 'Chỉ nhận ảnh, PDF hoặc tệp Word (.docx).';
  const size = Number(file.size || 0);
  if (!Number.isFinite(size) || size <= 0) return 'Tệp trống.';
  if (size > HR_FILE_MAX_BYTES) return 'Mỗi tệp tối đa 10 MB.';
  return null;
}

export function hrStoragePath(entity: string, employeeId: string, uid: string, leaf: string): string {
  return `mig-hr/${entity}/${employeeId}/${uid}/${leaf}`;
}

export function hrStoragePathOk(entity: string, employeeId: string, storagePath: string): boolean {
  if (!ENTITIES.has(entity) || !EMP_ID.test(employeeId) || storagePath.includes('..')) return false;
  const prefix = `mig-hr/${entity}/${employeeId}/`;
  if (!storagePath.startsWith(prefix)) return false;
  const rest = storagePath.slice(prefix.length).split('/');
  return rest.length === 2 && EMP_ID.test(rest[0]) && LEAF.test(rest[1]);
}

export function coerceHrFile(data: unknown): HrEmployeeFile | null {
  if (!data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const entity = row.entity === 'MVN' || row.entity === 'MSG' ? row.entity : row.entity === 'MIG' ? 'MIG' : '';
  const kind = typeof row.kind === 'string' && KIND_IDS.has(row.kind) ? (row.kind as HrFileKind) : null;
  const employeeId = typeof row.employeeId === 'string' ? row.employeeId : '';
  const id = typeof row.id === 'string' ? row.id : '';
  const storagePath = typeof row.storagePath === 'string' ? row.storagePath : '';
  if (!entity || !kind || !EMP_ID.test(employeeId) || !id || !hrStoragePathOk(entity, employeeId, storagePath)) return null;
  return {
    id,
    employeeId,
    entity,
    kind,
    name: typeof row.name === 'string' ? row.name.slice(0, 200) : '',
    storagePath,
    contentType: typeof row.contentType === 'string' ? row.contentType : '',
    size: typeof row.size === 'number' ? row.size : 0,
    uploadedAt: typeof row.uploadedAt === 'string' ? row.uploadedAt : '',
    uploadedByUid: typeof row.uploadedByUid === 'string' ? row.uploadedByUid : '',
  };
}
