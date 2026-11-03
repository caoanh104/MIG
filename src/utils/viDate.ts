/** Ngày dạng D/M/YYYY hoặc DD/MM/YYYY dùng trên chứng từ. */

export function parseViDate(value: string): Date | null {
  const match = String(value || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

export function addMonths(date: Date, months: number): Date {
  const day = date.getDate();
  const next = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(day, lastDay));
  return next;
}

/** Cộng tháng và giữ độ rộng chữ số của ngày/tháng trên chuỗi gốc. */
export function addMonthsToViDate(value: string, months: number): string {
  const match = String(value || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const start = parseViDate(value);
  if (!match || !start || !Number.isFinite(months)) return '';
  const next = addMonths(start, months);
  const day = String(next.getDate()).padStart(match[1].length, '0');
  const month = String(next.getMonth() + 1).padStart(match[2].length, '0');
  return `${day}/${month}/${next.getFullYear()}`;
}
