/**
 * Thuế suất GTGT theo NGÀY LẬP chứng từ. Giao diện và hàm máy chủ dùng chung tệp này.
 *
 * Mức 8% (giảm từ 10% theo Nghị quyết 204/2025/QH15, Nghị định 174/2025/NĐ-CP) chỉ dùng cho chứng từ lập đến hết
 * 31/12/2026. Nếu sau này có văn bản gia hạn thì chỉ cần đổi REDUCED_VAT_LAST_DAY rồi phát hành lại web và hàm writeStock.
 *
 * Lõi thuần, không phụ thuộc firebase-admin.
 */
export const REDUCED_VAT_PERCENT = 8;
export const STANDARD_VAT_PERCENT = 10;
/** YYYY-MM-DD: ngày cuối cùng được lập chứng từ với thuế suất 8%. */
export const REDUCED_VAT_LAST_DAY = '2026-12-31';
const VAT_PERCENTS: readonly number[] = [0, 5, REDUCED_VAT_PERCENT, STANDARD_VAT_PERCENT];

export const REDUCED_VAT_ENDED = 'Thuế GTGT 8% chỉ dùng cho chứng từ lập đến hết ngày 31/12/2026. Từ 01/01/2027 chọn 10%.';

/** Ngày lập (YYYY-MM-DD) còn được dùng 8% không. Ngày trống hoặc sai dạng thì không. */
export function reducedVatAllowed(isoDate: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && isoDate <= REDUCED_VAT_LAST_DAY;
}

/** Thuế suất dùng cho chứng từ lập ngày này: 8% đã hết hiệu lực thì về 10%, mức khác giữ nguyên. */
export function vatPercentOn(percent: number, isoDate: string): number {
  return percent === REDUCED_VAT_PERCENT && !reducedVatAllowed(isoDate) ? STANDARD_VAT_PERCENT : percent;
}

/** Các mức được chọn cho chứng từ lập ngày này. */
export function vatPercentChoices(isoDate: string): number[] {
  return VAT_PERCENTS.filter((percent) => vatPercentOn(percent, isoDate) === percent);
}

/** Ngày theo giờ Việt Nam (YYYY-MM-DD) của một mốc thời gian ISO. */
export function vietnamIsoDay(at: string | number): string {
  const ms = typeof at === 'number' ? at : Date.parse(at);
  return Number.isFinite(ms) ? new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10) : '';
}
