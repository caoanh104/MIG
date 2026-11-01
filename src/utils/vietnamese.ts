/** Fold Vietnamese text to ASCII letters. "Sao Việt" → "SAOVIET", "đ" → "D". */
export function stripVietnameseDiacritics(input: string): string {
  const folded = input.replace(/đ/g, 'd').replace(/Đ/g, 'D');
  return folded.normalize('NFD').replace(/\p{M}+/gu, '');
}

export function asciiLettersAndDigits(input: string): string {
  return stripVietnameseDiacritics(input).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Contract-code slug: last two words of the customer name, diacritics removed. */
export function customerCodeSlug(customerName: string): string {
  const words = customerName.trim().split(/\s+/).filter(Boolean).slice(-2);
  return asciiLettersAndDigits(words.join('')) || 'KH';
}
