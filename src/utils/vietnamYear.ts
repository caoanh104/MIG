/**
 * Năm của số giấy và ngày điền sẵn, theo giờ Việt Nam.
 * Không viết cứng năm trong mã: sang năm mới số giấy tự đổi, ngày điền sẵn không bị lùi về quá khứ.
 */
const VIETNAM_OFFSET_MS = 7 * 3600_000;
const DAY_MS = 24 * 3600_000;

function vietnamParts(now: Date): { day: number; month: number; year: number } {
  const shifted = new Date(now.getTime() + VIETNAM_OFFSET_MS);
  return { day: shifted.getUTCDate(), month: shifted.getUTCMonth() + 1, year: shifted.getUTCFullYear() };
}

export function vietnamYear(now: Date = new Date()): number {
  return vietnamParts(now).year;
}

/**
 * Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD.
 * `new Date().toISOString()` là giờ quốc tế: từ 0 giờ đến 7 giờ sáng ở Việt Nam nó vẫn ra ngày hôm trước,
 * sáng 01/01 thì ra cả năm trước.
 */
export function vietnamIso(now: Date = new Date()): string {
  const { day, month, year } = vietnamParts(now);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Hôm nay cộng thêm số ngày, dạng DD/MM/YYYY. */
export function vietnamDate(addDays = 0, now: Date = new Date()): string {
  const { day, month, year } = vietnamParts(new Date(now.getTime() + addDays * DAY_MS));
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

export function startOfYear(now: Date = new Date()): string {
  return `01/01/${vietnamYear(now)}`;
}

export function endOfYear(now: Date = new Date()): string {
  return `31/12/${vietnamYear(now)}`;
}

/** Ví dụ "Quý 4/2026". */
export function quarterLabel(now: Date = new Date()): string {
  const { month, year } = vietnamParts(now);
  return `Quý ${Math.ceil(month / 3)}/${year}`;
}

/** Thời hạn hợp đồng điền sẵn: từ ngày ký đến hết năm, không bao giờ kết thúc trước ngày ký hoặc trước hôm nay. */
export function defaultContractPeriod(signDate: string, now: Date = new Date()): string {
  const signYear = Number(/(\d{4})\s*$/.exec(signDate)?.[1]) || 0;
  return `${signDate} - 31/12/${Math.max(vietnamYear(now), signYear)}`;
}
