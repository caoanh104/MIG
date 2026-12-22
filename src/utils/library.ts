/**
 * Văn thư & Lưu trữ, đợt 1: thư viện tài liệu chung (erp_library_files).
 * Quyền ở đây chỉ để hiển thị; quyền thật nằm ở firestore.rules và hàm grantLibraryFile
 * (functions/src/libraryFiles.ts). Ba nơi phải khớp nhau.
 */
export const LIBRARY_COLLECTION = 'erp_library_files';
export const LIBRARY_KIND = 'LIBRARY_FILE';
export const LIBRARY_MAX_BYTES = 25 * 1024 * 1024;
export const LIBRARY_MAX_VERSIONS = 50;
export const LIBRARY_WRITER_DEPTS = ['BAN_TONG_GIAM_DOC', 'PHONG_HANH_CHINH_NHAN_SU'];

export type LibraryEntity = 'MIG' | 'MVN' | 'MSG';
export type LibraryViewLevel = 'NOI_BO' | 'PHONG_BAN' | 'MAT';
export type LibraryStatus = 'ACTIVE' | 'ARCHIVED';

export const VIEW_LEVEL_LABELS: Record<LibraryViewLevel, string> = {
  NOI_BO: 'Công khai nội bộ',
  PHONG_BAN: 'Theo phòng ban',
  MAT: 'Mật',
};

export const VIEW_LEVEL_HINTS: Record<LibraryViewLevel, string> = {
  NOI_BO: 'Mọi nhân sự cùng pháp nhân xem được.',
  PHONG_BAN: 'Phòng quản lý, các phòng được chọn và văn thư xem được.',
  MAT: 'Chỉ Ban Tổng Giám đốc, người tải lên và người được chọn xem được.',
};

/** Thư mục gợi ý. Người dùng gõ được thư mục mới, phân cấp bằng " / ". */
export const DEFAULT_FOLDERS = [
  'Hành chính tổng hợp / Biểu mẫu',
  'Hành chính tổng hợp / Quy chế, quy định',
  'Hồ sơ pháp lý công ty',
  'Tài liệu họp',
];

export interface LibraryVersion {
  rev: number;
  path: string;
  name: string;
  size: number;
  contentType: string;
  note: string;
  by: string;
  byUid: string;
  at: string;
}

export interface LibraryFile {
  id: string;
  kind: typeof LIBRARY_KIND;
  entity: LibraryEntity;
  ownerDept: string;
  folder: string;
  title: string;
  note: string;
  viewLevel: LibraryViewLevel;
  deptCodes: string[];
  viewerUids: string[];
  viewerNames: string[];
  versions: LibraryVersion[];
  currentRev: number;
  status: LibraryStatus;
  createdBy: string;
  createdByUid: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  /** Màn hình đã tải tệp lên, nếu cần phân biệt (phân hệ 18: CAPABILITY_FORM). */
  uploadSource?: string;
}

export interface LibraryUser {
  role?: string;
  departmentCode?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
}

function active(user: LibraryUser | null | undefined): user is LibraryUser {
  return !!user && user.status === 'ACTIVE' && (!user.accountKind || user.accountKind === 'STAFF');
}

export function isLibraryBoard(user: LibraryUser | null | undefined): boolean {
  return active(user) && (user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC');
}

function entityOk(user: LibraryUser, entity: string): boolean {
  return isLibraryBoard(user) || user.entity === 'ALL' || (user.entity || 'MIG') === entity;
}

export function canWriteLibrary(user: LibraryUser | null | undefined, entity: string, ownerDept: string): boolean {
  if (!active(user)) return false;
  if (user.role === 'SUPREME_ADMIN') return true;
  if (!entityOk(user, entity)) return false;
  if (LIBRARY_WRITER_DEPTS.includes(user.departmentCode || '')) return true;
  return user.role === 'DEPT_HEAD' && !!user.departmentCode && user.departmentCode === ownerDept;
}

/** Có tải được tài liệu mới vào ít nhất một mục không (để hiện nút). */
export function canUploadAnything(user: LibraryUser | null | undefined): boolean {
  if (!active(user)) return false;
  return user.role === 'SUPREME_ADMIN' || LIBRARY_WRITER_DEPTS.includes(user.departmentCode || '') || user.role === 'DEPT_HEAD';
}

export function canViewLibrary(user: LibraryUser | null | undefined, uid: string, file: Pick<LibraryFile, 'entity' | 'ownerDept' | 'viewLevel' | 'deptCodes' | 'viewerUids' | 'createdByUid'>): boolean {
  if (!active(user)) return false;
  if (isLibraryBoard(user)) return true;
  if (file.viewerUids.includes(uid) || file.createdByUid === uid) return true;
  if (!entityOk(user, file.entity)) return false;
  if (file.viewLevel === 'NOI_BO') return true;
  if (file.viewLevel === 'PHONG_BAN') {
    const dept = user.departmentCode || '';
    return dept !== '' && (file.deptCodes.includes(dept) || dept === file.ownerDept || dept === 'PHONG_HANH_CHINH_NHAN_SU');
  }
  return false;
}

/**
 * Các truy vấn mà rules chứng minh được, gộp lại theo id ở client.
 * Ban TGĐ / quản trị: một truy vấn không lọc. Còn lại: theo pháp nhân và mức xem.
 */
export function libraryQueries(user: LibraryUser | null | undefined, uid: string): Array<{ equals: Array<{ field: string; value: string }>; arrayContains?: { field: string; value: string } }> {
  if (!active(user) || !uid) return [];
  const kind = { field: 'kind', value: LIBRARY_KIND };
  if (isLibraryBoard(user)) return [{ equals: [kind] }];
  const ent = user.entity === 'ALL' ? [] : [{ field: 'entity', value: user.entity || 'MIG' }];
  const dept = user.departmentCode || '';
  const out: Array<{ equals: Array<{ field: string; value: string }>; arrayContains?: { field: string; value: string } }> = [
    { equals: [...ent, { field: 'viewLevel', value: 'NOI_BO' }] },
    { equals: [{ field: 'createdByUid', value: uid }] },
    { equals: [kind], arrayContains: { field: 'viewerUids', value: uid } },
  ];
  if (dept === 'PHONG_HANH_CHINH_NHAN_SU') {
    out.push({ equals: [...ent, { field: 'viewLevel', value: 'PHONG_BAN' }] });
  } else if (dept) {
    out.push({ equals: [...ent, { field: 'viewLevel', value: 'PHONG_BAN' }, { field: 'ownerDept', value: dept }] });
    out.push({ equals: [...ent, { field: 'viewLevel', value: 'PHONG_BAN' }], arrayContains: { field: 'deptCodes', value: dept } });
  }
  return out;
}

export function normalizeFolder(input: string): string {
  return input
    .split('/')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 5)
    .join(' / ')
    .slice(0, 200);
}

/** Cây thư mục: mỗi đường dẫn và mọi thư mục cha của nó, sắp theo thứ tự chữ. */
export function folderTree(folders: string[]): Array<{ path: string; depth: number; name: string }> {
  const all = new Set<string>();
  for (const raw of folders) {
    const parts = normalizeFolder(raw).split(' / ').filter(Boolean);
    for (let i = 1; i <= parts.length; i += 1) all.add(parts.slice(0, i).join(' / '));
  }
  return Array.from(all)
    .sort((a, b) => a.localeCompare(b, 'vi'))
    .map((path) => {
      const parts = path.split(' / ');
      return { path, depth: parts.length - 1, name: parts[parts.length - 1] };
    });
}

/** Tệp nằm trong thư mục (kể cả thư mục con). Rỗng = tất cả. */
export function inFolder(file: Pick<LibraryFile, 'folder'>, folder: string): boolean {
  if (!folder) return true;
  return file.folder === folder || file.folder.startsWith(`${folder} / `);
}

export function libraryFileId(random: () => number = Math.random): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 12; i += 1) s += chars[Math.floor(random() * chars.length)];
  return `lib-${s}`;
}

export interface NewLibraryInput {
  id: string;
  entity: LibraryEntity;
  ownerDept: string;
  folder: string;
  title: string;
  note?: string;
  viewLevel: LibraryViewLevel;
  deptCodes?: string[];
  viewers?: Array<{ uid: string; name: string }>;
}

export function newLibraryIssue(input: NewLibraryInput, file: { name: string; size: number } | null): string {
  if (!input.title.trim()) return 'Nhập tên tài liệu.';
  if (!normalizeFolder(input.folder)) return 'Chọn hoặc gõ thư mục.';
  if (!input.ownerDept) return 'Chọn phòng quản lý.';
  if (!file) return 'Chọn tệp cần tải lên.';
  if (file.size <= 0) return 'Tệp đang trống.';
  if (file.size > LIBRARY_MAX_BYTES) return 'Tệp vượt quá 25 MB.';
  return '';
}

export function buildLibraryFile(
  input: NewLibraryInput,
  version: Omit<LibraryVersion, 'rev' | 'by' | 'byUid' | 'at'>,
  by: string,
  byUid: string,
  nowIso: string,
): LibraryFile {
  const viewers = (input.viewers || []).slice(0, 50);
  return {
    id: input.id,
    kind: LIBRARY_KIND,
    entity: input.entity,
    ownerDept: input.ownerDept,
    folder: normalizeFolder(input.folder),
    title: input.title.trim().slice(0, 300),
    note: (input.note || '').trim().slice(0, 2000),
    viewLevel: input.viewLevel,
    deptCodes: input.viewLevel === 'PHONG_BAN' ? Array.from(new Set(input.deptCodes || [])).slice(0, 20) : [],
    viewerUids: viewers.map((v) => v.uid),
    viewerNames: viewers.map((v) => v.name.slice(0, 120)),
    versions: [{ ...version, rev: 1, by, byUid, at: nowIso }],
    currentRev: 1,
    status: 'ACTIVE',
    createdBy: by,
    createdByUid: byUid,
    createdAt: nowIso,
    updatedBy: by,
    updatedAt: nowIso,
  };
}

export function addLibraryVersion(
  file: LibraryFile,
  version: Omit<LibraryVersion, 'rev' | 'by' | 'byUid' | 'at'>,
  by: string,
  byUid: string,
  nowIso: string,
): LibraryFile {
  const rev = file.currentRev + 1;
  return {
    ...file,
    versions: [...file.versions, { ...version, rev, by, byUid, at: nowIso }].slice(-LIBRARY_MAX_VERSIONS),
    currentRev: rev,
    updatedBy: by,
    updatedAt: nowIso,
  };
}

export function currentVersion(file: Pick<LibraryFile, 'versions' | 'currentRev'>): LibraryVersion | undefined {
  return file.versions.find((v) => v.rev === file.currentRev) || file.versions[file.versions.length - 1];
}

export function formatBytes(size: number): string {
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}
