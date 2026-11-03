/** Tách "MIG-E08-2025-0001 → MIG-E08-2025-0050" thành từng serial nếu dải không quá dài. */
export function expandSerialRange(range: string, maxCount = 200): string[] {
  const text = String(range ?? '').trim();
  const parts = text.split(/\s*(?:→|->|đến)\s*/i);
  if (parts.length !== 2) return text ? [text] : [];
  const startMatch = parts[0].match(/^(.*?)(\d+)$/);
  const endMatch = parts[1].match(/^(.*?)(\d+)$/);
  if (!startMatch || !endMatch || startMatch[1] !== endMatch[1]) return [text];
  const prefix = startMatch[1];
  const start = Number(startMatch[2]);
  const end = Number(endMatch[2]);
  const width = startMatch[2].length;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [text];
  const count = end - start + 1;
  if (count > maxCount) return [text];
  const serials: string[] = [];
  for (let n = start; n <= end; n += 1) {
    serials.push(`${prefix}${String(n).padStart(width, '0')}`);
  }
  return serials;
}
