/**
 * Chế độ kế toán theo ngày: năm tài chính bắt đầu từ 01/01/2026 theo Thông tư 99/2025/TT-BTC, trước đó theo
 * Thông tư 200/2014/TT-BTC. Báo cáo xét ngày đầu năm tài chính, chứng từ xét ngày trên chứng từ.
 * Tệp này không nhập tệp kế toán nào khác để mọi nơi dùng được.
 */
export type Regime = 'TT200' | 'TT99';

export const TT99_FROM = '2026-01-01';

/** Ngày trống hoặc sai dạng: coi là chứng từ hiện hành. */
export function regimeOfDay(iso: string | null | undefined): Regime {
  return iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso < TT99_FROM ? 'TT200' : 'TT99';
}

export const REGIME_NAMES: Readonly<Record<Regime, string>> = {
  TT200: 'Thông tư 200/2014/TT-BTC',
  TT99: 'Thông tư 99/2025/TT-BTC'
};

/** Dòng căn cứ in dưới số hiệu mẫu của báo cáo và phiếu thu, phiếu chi. */
export const FORM_CITATIONS: Readonly<Record<Regime, string>> = {
  TT200: '(Ban hành theo Thông tư số 200/2014/TT-BTC ngày 22/12/2014 của Bộ Tài chính)',
  TT99: '(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)'
};

/** Nhắc ở màn báo cáo: Thông tư 133 (doanh nghiệp nhỏ và vừa) dùng mẫu khác. */
export const TT133_REMINDER = 'Công ty áp dụng Thông tư 133 thì hỏi Kế toán trưởng trước khi dùng mẫu này.';
