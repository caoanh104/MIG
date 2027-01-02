/**
 * Tài liệu yêu cầu báo giá do Kinh doanh gửi sản xuất, gắn trên cơ hội (erp_leads).
 * Khác tệp Excel giá thành (GY-0008, mig-pcost): đây là ảnh, bản vẽ, file 3D gửi TRƯỚC khi nhập giá.
 */

export const RFQ_MAX_FILES = 10;
export const RFQ_MAX_BYTES = 50 * 1024 * 1024;
export const RFQ_ACCEPT =
  '.png,.jpg,.jpeg,.pdf,.dwg,.dxf,.step,.stp,.xlsx,.xls,.zip,image/png,image/jpeg,application/pdf';

export const RFQ_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  pdf: 'application/pdf',
  dwg: 'application/acad',
  dxf: 'image/vnd.dxf',
  step: 'model/step',
  stp: 'model/step',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  zip: 'application/zip',
};

const EXT = Object.keys(RFQ_TYPES).join('|');
const LEAF = new RegExp(`^[A-Za-z0-9_-]{8,80}[.](${EXT})$`);
const PATH = new RegExp(
  `^mig-rfq/(MIG|MVN|MSG)/([A-Za-z0-9_-]{1,128})/([A-Za-z0-9_-]{1,128})/([A-Za-z0-9_-]{8,80}[.](${EXT}))$`
);

export interface ProductionRfqAttachment {
  name: string;
  storagePath: string;
  contentType: string;
  size: number;
  uploaderUid: string;
}

export function productionRfqExt(name: string): string {
  const base = (String(name || '').split(/[/\\]/).pop() || '').toLowerCase();
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot + 1) : '';
}

export function productionRfqContentType(name: string): string {
  return RFQ_TYPES[productionRfqExt(name)] || '';
}

const RFQ_TYPE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  png: ['image/png'],
  jpg: ['image/jpeg', 'image/jpg'],
  jpeg: ['image/jpeg', 'image/jpg'],
  pdf: ['application/pdf'],
  dwg: ['application/acad', 'image/vnd.dwg', 'application/dwg', 'application/x-dwg', 'application/acad'],
  dxf: ['image/vnd.dxf', 'application/dxf', 'application/x-dxf'],
  step: ['model/step', 'application/step', 'application/x-step'],
  stp: ['model/step', 'application/step', 'application/x-step'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  xls: ['application/vnd.ms-excel', 'application/excel'],
  zip: ['application/zip', 'application/x-zip-compressed'],
};

export function productionRfqFileIssue(file: { name?: string; type?: string; size?: number }): string {
  const name = String(file.name || '').trim();
  const base = name.split(/[/\\]/).pop() || '';
  const ext = productionRfqExt(base);
  if (!RFQ_TYPES[ext] || name.includes('..') || base.length > 180) {
    return 'Chỉ nhận png, jpg, jpeg, pdf, dwg, dxf, step, stp, xlsx, xls, zip.';
  }
  const type = String(file.type || '').toLowerCase();
  const allowed = RFQ_TYPE_ALIASES[ext] || [];
  if (type !== '' && type !== 'application/octet-stream' && !allowed.includes(type)) {
    return 'Loại tệp không khớp đuôi tệp.';
  }
  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0 || size > RFQ_MAX_BYTES) {
    return 'Mỗi tệp tối đa 50 MB và không được trống.';
  }
  return '';
}

export function productionRfqFileName(raw: string): string {
  const base = (raw.split(/[/\\]/).pop() || 'tai-lieu').replace(/[\u0000-\u001f]/g, '').trim();
  return (base || 'tai-lieu').slice(0, 180);
}

export function productionRfqLeaf(name: string): string {
  const ext = productionRfqExt(name);
  if (!RFQ_TYPES[ext]) throw new Error('Tên tệp không hợp lệ.');
  const raw = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.replace(/[^A-Za-z0-9_-]/g, '');
  const leaf = `${raw.padEnd(8, 'x').slice(0, 40)}.${ext}`;
  if (!LEAF.test(leaf)) throw new Error('Tên tệp không hợp lệ.');
  return leaf;
}

export function productionRfqPathOk(leadId: string, path: string): boolean {
  const match = PATH.exec(path);
  return Boolean(match && match[2] === leadId);
}

/** Danh sách tệp hợp lệ của đúng cơ hội. Tệp hỏng bị bỏ. */
export function productionRfqFiles(
  lead: { id?: string; productionRfqFiles?: unknown } | null | undefined
): ProductionRfqAttachment[] {
  const list = lead?.productionRfqFiles;
  if (!Array.isArray(list)) return [];
  const out: ProductionRfqAttachment[] = [];
  for (const item of list.slice(0, RFQ_MAX_FILES)) {
    if (!item || typeof item !== 'object') continue;
    const file = item as Partial<ProductionRfqAttachment>;
    if (typeof file.name !== 'string' || file.name.length < 1 || file.name.length > 180) continue;
    if (typeof file.storagePath !== 'string' || !lead?.id || !productionRfqPathOk(lead.id, file.storagePath)) continue;
    const ext = productionRfqExt(file.storagePath);
    if (file.contentType !== RFQ_TYPES[ext]) continue;
    if (typeof file.size !== 'number' || file.size <= 0 || file.size > RFQ_MAX_BYTES) continue;
    if (typeof file.uploaderUid !== 'string' || file.uploaderUid.length < 1) continue;
    const uid = file.storagePath.split('/')[3];
    if (uid !== file.uploaderUid) continue;
    out.push({
      name: file.name,
      storagePath: file.storagePath,
      contentType: file.contentType,
      size: file.size,
      uploaderUid: file.uploaderUid,
    });
  }
  return out;
}

export function productionRfqOpensInline(contentType: string): boolean {
  return contentType === 'image/png' || contentType === 'image/jpeg' || contentType === 'application/pdf';
}

export interface RfqFileChange {
  add?: readonly ProductionRfqAttachment[];
  removePath?: string;
}

/** Áp thay đổi lên danh sách mới nhất của cơ hội: giữ tệp người khác vừa đính, không thêm trùng, không quá giới hạn. */
export function changeRfqFiles(
  lead: { id?: string; productionRfqFiles?: unknown },
  change: RfqFileChange
): ProductionRfqAttachment[] {
  const kept = productionRfqFiles(lead).filter((file) => file.storagePath !== change.removePath);
  const added = (change.add || []).filter((file) => !kept.some((item) => item.storagePath === file.storagePath));
  if (added.length > 0 && kept.length + added.length > RFQ_MAX_FILES) {
    throw new Error(`Mỗi yêu cầu tối đa ${RFQ_MAX_FILES} tệp. Người khác vừa đính thêm tệp, hãy gỡ bớt rồi gửi lại.`);
  }
  return [...kept, ...added];
}
