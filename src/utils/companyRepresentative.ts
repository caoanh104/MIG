/**
 * Người đại diện Bên B trên giấy tờ, theo pháp nhân của hợp đồng/hồ sơ.
 * Giá trị nằm ở src/config/company.ts; ở đây chỉ có cách dùng.
 */
import {
  escapeHtmlStrict,
  generateAutoSignatureDataUrl,
  getCompanyProfile,
  type CompanyLegalProfile,
} from '../config/company';
import type { DigitalSignatureInfo } from '../types/erp';

type Signature = DigitalSignatureInfo | null | undefined;

/** Bản cũ của phần mềm gán tên này cho cả ba pháp nhân (GY-0018). */
const OLD_DEFAULT_REPRESENTATIVE = 'Sử Từ Tân';

export const BLANK_LINE = '........................................';
export const FILL_BY_HAND_NOTE = '(Người lập điền tay họ tên và chức danh người đại diện)';

function plainName(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/^\s*((Ông|Bà|TS\.|ThS\.)\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function samePerson(a: unknown, b: unknown): boolean {
  const left = plainName(a);
  return left !== '' && left === plainName(b);
}

/** Tên của người đại diện MIG đang được dùng cho MVN hoặc MSG mà chưa ai xác nhận. */
export function isWrongRepresentativeName(entity: string | undefined, name: unknown): boolean {
  const profile = getCompanyProfile(entity);
  if (profile.id === 'MIG' || !samePerson(name, OLD_DEFAULT_REPRESENTATIVE)) return false;
  return !(profile.representativeConfirmed && samePerson(profile.representativeName, name));
}

/** Giấy cũ của MVN/MSG đã lưu sẵn chữ ký của người đại diện MIG. */
export function hasWrongRepresentative(entity: string | undefined, signature: Signature): boolean {
  return Boolean(signature?.signed) && isWrongRepresentativeName(entity, signature?.signerName);
}

/** Câu cảnh báo khi mở giấy cũ; rỗng nếu giấy không có vấn đề. */
export function wrongRepresentativeWarning(entity: string | undefined, signature: Signature): string {
  if (!hasWrongRepresentative(entity, signature)) return '';
  return `Giấy này ghi người đại diện là ${signature?.signerName}, là người đại diện của MIG, không phải của ${getCompanyProfile(entity).name}. Không gửi giấy này đi. Hãy lập lại giấy mới.`;
}

/** Chữ ký Bên B tự gắn khi lập giấy. Chưa xác nhận người đại diện thì không gắn gì. */
export function representativeSignature(entity: string | undefined): DigitalSignatureInfo | undefined {
  const profile = getCompanyProfile(entity);
  if (!profile.representativeConfirmed || !profile.representativeName) return undefined;
  return {
    signed: true,
    signerName: profile.representativeName,
    signerTitle: profile.representativeTitle,
    signedAt: new Date().toLocaleString('vi-VN'),
    signatureDataUrl: generateAutoSignatureDataUrl(
      profile.representativeName,
      profile.representativeTitle,
      true,
      profile.id
    ),
    method: 'auto',
    hasRedSeal: true,
  };
}

/**
 * Khi duyệt, phần mềm có được tự ký bằng tên người duyệt không.
 * MIG giữ như trước. MVN/MSG: chỉ khi người duyệt chính là người đại diện đã xác nhận.
 */
export function mayAutoSignFor(entity: string | undefined, approverName: string | undefined): boolean {
  const profile = getCompanyProfile(entity);
  if (profile.id === 'MIG') return true;
  return profile.representativeConfirmed && samePerson(profile.representativeName, approverName);
}

/** Chữ ký Bên B của hợp đồng dùng thay khi phụ lục, đề nghị thanh toán, thanh lý chưa có chữ ký riêng. */
export function inheritedPartyBSignature(contract: {
  entity?: string;
  partyBSignature?: DigitalSignatureInfo;
}): DigitalSignatureInfo | undefined {
  const profile = getCompanyProfile(contract.entity);
  if (!profile.representativeConfirmed) return undefined;
  return hasWrongRepresentative(profile.id, contract.partyBSignature) ? undefined : contract.partyBSignature;
}

/** Tên và chức danh để hiện trên màn hình. */
export function representativeLabel(profile: CompanyLegalProfile): string {
  return profile.representativeConfirmed
    ? `${profile.representativeName} (${profile.representativeTitle})`
    : 'Chưa xác nhận';
}

export interface PrintedRepresentative {
  /** Đã thoát ký tự HTML, hoặc dòng chấm để điền tay. */
  name: string;
  title: string;
  note: string;
  /** Giá trị thô cho khối chữ ký; rỗng khi phải điền tay. */
  rawName: string;
  rawTitle: string;
}

export function printedRepresentative(profile: CompanyLegalProfile, signature?: Signature): PrintedRepresentative {
  let rawName = profile.representativeName;
  let rawTitle = profile.representativeTitle;
  if (!profile.representativeConfirmed) {
    // Có người đã ký tay trên cổng ký số thì lấy đúng tên người ký.
    const signedByHand = Boolean(signature?.signed && signature.signerName) && !hasWrongRepresentative(profile.id, signature);
    rawName = signedByHand ? signature?.signerName || '' : '';
    rawTitle = signedByHand ? signature?.signerTitle || '' : '';
  }
  return {
    name: rawName ? escapeHtmlStrict(rawName) : BLANK_LINE,
    title: rawTitle ? escapeHtmlStrict(rawTitle) : BLANK_LINE,
    note: rawName ? '' : ` <em style="font-size:10.5pt;">${FILL_BY_HAND_NOTE}</em>`,
    rawName,
    rawTitle,
  };
}

/** Khung cảnh báo đặt đầu giấy cũ, có cả trên màn hình, bản in và bản Word. */
export function wrongRepresentativeBanner(entity: string | undefined, signature: Signature): string {
  const text = wrongRepresentativeWarning(entity, signature);
  if (!text) return '';
  return `<div role="alert" style="border:1.5pt solid #b45309; background:#fffbeb; color:#92400e; padding:8pt; margin-bottom:10pt; font-size:12pt;"><strong>Cảnh báo:</strong> ${escapeHtmlStrict(text)}</div>`;
}
