import { numberToVietnameseWords } from '../config/company';
import { roundMoney } from './posting';
import type { LedgerCurrency } from './types';

function integerWords(amount: number): string {
  return numberToVietnameseWords(amount)
    .replace(/ đồng chẵn\.$/u, '')
    .replace(/ đồng\.$/u, '')
    .toLowerCase();
}

function sentence(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function usdParts(amount: number): { negative: boolean; dollars: number; cents: number } {
  const negative = amount < 0;
  const centsTotal = Math.round(roundMoney(Math.abs(amount), 'USD') * 100);
  return {
    negative,
    dollars: Math.floor(centsTotal / 100),
    cents: centsTotal % 100
  };
}

function usdInWords(amount: number): string {
  const { negative, dollars, cents } = usdParts(amount);
  const dollarWords = integerWords(dollars);
  const body =
    cents === 0
      ? `${dollarWords} đô la Mỹ chẵn.`
      : `${dollarWords} đô la Mỹ và ${integerWords(cents)} xu.`;
  return sentence(`${negative ? 'âm ' : ''}${body}`);
}

/**
 * Số tiền bằng chữ trên phiếu thu / phiếu chi.
 * VND dùng cách đọc đã có trên chứng từ pháp lý. USD đọc đô la và xu.
 */
export function voucherAmountInWords(amount: number, currency: LedgerCurrency = 'VND'): string {
  if (currency === 'USD') {
    if (!Number.isFinite(amount)) return 'Không đô la Mỹ.';
    return usdInWords(amount);
  }
  return numberToVietnameseWords(amount);
}
