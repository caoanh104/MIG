/** Một tệp Excel đính kèm báo giá sản xuất. Bản cũ không có trường này. */

export const PCOST_XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PCOST_MAX_BYTES = 10 * 1024 * 1024;

const LEAF = /^[A-Za-z0-9_-]{8,80}\.xlsx$/;
const PATH = /^mig-pcost\/(MIG|MVN|MSG)\/(pcost-[A-Za-z0-9_-]{1,114})\/[A-Za-z0-9_-]{1,128}\/([A-Za-z0-9_-]{8,80}\.xlsx)$/;

export interface ProductionCostAttachment {
  name: string;
  storagePath: string;
  contentType: typeof PCOST_XLSX_TYPE;
  size: number;
  uploaderUid: string;
}

export function productionCostFileIssue(file: { name?: string; type?: string; size?: number }): string {
  const name = String(file.name || '').trim();
  const base = name.split(/[/\\]/).pop() || '';
  if (!base.toLowerCase().endsWith('.xlsx') || name.includes('..') || base.length > 180) {
    return 'Chỉ nhận một tệp Excel .xlsx.';
  }
  const type = String(file.type || '');
  if (type !== '' && type !== PCOST_XLSX_TYPE) return 'Chỉ nhận một tệp Excel .xlsx.';
  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0 || size >= PCOST_MAX_BYTES) {
    return 'Tệp Excel phải nhỏ hơn 10 MB và không được trống.';
  }
  return '';
}

export function productionCostFileName(raw: string): string {
  const base = (raw.split(/[/\\]/).pop() || 'bang-tinh.xlsx').replace(/[\u0000-\u001f]/g, '').trim();
  const clipped = base.slice(0, 180);
  return clipped.toLowerCase().endsWith('.xlsx') ? clipped : `${clipped.slice(0, 170)}.xlsx`;
}

export function productionCostLeaf(): string {
  const raw = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.replace(/[^A-Za-z0-9_-]/g, '');
  const leaf = `${raw.padEnd(8, 'x').slice(0, 40)}.xlsx`;
  if (!LEAF.test(leaf)) throw new Error('Tên tệp không hợp lệ.');
  return leaf;
}

/** Tệp hợp lệ của đúng bản ghi. Bản không có tệp, hoặc tệp hỏng, trả về null. */
export function productionCostExcel(
  record: { id?: string; attachments?: unknown } | null | undefined
): ProductionCostAttachment | null {
  const list = record?.attachments;
  if (!Array.isArray(list) || list.length === 0) return null;
  const item = list[0];
  if (!item || typeof item !== 'object') return null;
  const file = item as Partial<ProductionCostAttachment>;
  if (file.contentType !== PCOST_XLSX_TYPE) return null;
  if (typeof file.name !== 'string' || !file.name.toLowerCase().endsWith('.xlsx') || file.name.length > 180) return null;
  if (typeof file.storagePath !== 'string') return null;
  const match = PATH.exec(file.storagePath);
  if (!match) return null;
  const recordId = file.storagePath.split('/')[2];
  if (record?.id && recordId !== record.id) return null;
  if (typeof file.size !== 'number' || file.size <= 0 || file.size >= PCOST_MAX_BYTES) return null;
  if (typeof file.uploaderUid !== 'string' || file.uploaderUid.length < 1) return null;
  return {
    name: file.name,
    storagePath: file.storagePath,
    contentType: PCOST_XLSX_TYPE,
    size: file.size,
    uploaderUid: file.uploaderUid,
  };
}
