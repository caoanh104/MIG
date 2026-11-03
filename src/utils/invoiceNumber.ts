/** Old client-generated VAT numbers: HD-VAT- plus exactly four digits. */
export const GENERATED_INVOICE_NUMBER = /^HD-VAT-\d{4}$/;

export function isGeneratedInvoiceNumber(value?: string | null): boolean {
  return GENERATED_INVOICE_NUMBER.test((value || '').trim());
}
