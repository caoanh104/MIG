import { SubsystemCode } from '../types/mig';

export interface SubsystemColorTheme {
  name: string;
  activeBg: string;
  activeBorder: string;
  activeShadow: string;
  iconBoxBg: string;
  iconText: string;
  numBadge: string;
  headerBarGradient: string;
  headerTintBg: string;
  headerBorder: string;
  primaryBtn: string;
  softBadge: string;
}

/** GY-0001: mọi phân hệ dùng chung một màu nhận diện và nền xám. */
const BRAND_THEME: SubsystemColorTheme = {
  name: 'MIG Brand',
  activeBg: 'bg-blue-700 text-white',
  activeBorder: 'border-blue-700',
  activeShadow: 'shadow-blue-700/15',
  iconBoxBg: 'bg-slate-100 group-hover:bg-slate-200',
  iconText: 'text-blue-700',
  numBadge: 'text-blue-800 bg-blue-50 border-blue-200',
  headerBarGradient: 'from-blue-700 via-blue-700 to-blue-800',
  headerTintBg: 'bg-white',
  headerBorder: 'border-slate-200',
  primaryBtn: 'bg-blue-700 hover:bg-blue-800 text-white',
  softBadge: 'bg-slate-100 text-slate-800 border-slate-200'
};

const SUBSYSTEM_CODES: SubsystemCode[] = [
  '01_DIEU_HANH',
  '02_CMS',
  '03_TO_CHUC',
  '04_CRM',
  '05_BAO_GIA_HOP_DONG',
  'KD01',
  'KD02',
  'KD03',
  'KD04',
  'KD05',
  'KD06',
  'KD07',
  'KD08',
  'CN1',
  'KD09',
  'KD10',
  'KD11',
  '06_RD_NPI',
  '07_SAN_PHAM_CAU_HINH',
  '08_MUA_HANG_GIA_CONG',
  '09_KHO_TRUY_XUAT',
  '10_KE_HOACH_SX',
  '11_THUC_HIEN_SX',
  '12_CHAT_LUONG',
  '13_TRIEN_KHAI_DA',
  '14_DICH_VU_BAO_HANH',
  '15_TAI_CHINH',
  '16_NHAN_SU',
  '17_TAI_SAN',
  '18_HO_SO_NANG_LUC',
  '19_CONG_VIEC_PHE_DUYET',
  '21_KIEM_SOAT_TAI_LIEU',
  '22_VAN_THU',
  '27_HANH_CHINH',
  '24_CHAM_CONG',
  '25_TUYEN_DUNG_KPI',
  '26_CONG_VAN',
  '23_KE_HOACH_CV',
  '20_QUAN_TRI_HE_THONG'
];

export const SUBSYSTEM_THEMES: Record<SubsystemCode, SubsystemColorTheme> = Object.fromEntries(
  SUBSYSTEM_CODES.map((code) => [code, BRAND_THEME])
) as Record<SubsystemCode, SubsystemColorTheme>;

const GROUP_ACCENT = { dot: 'bg-blue-700', text: 'text-slate-700', bg: 'bg-slate-50' };

export const GROUP_ACCENT_COLORS: Record<string, { dot: string; text: string; bg: string }> = {
  executive: GROUP_ACCENT,
  business: GROUP_ACCENT,
  rd_product: GROUP_ACCENT,
  supply_chain: GROUP_ACCENT,
  manufacturing: GROUP_ACCENT,
  deployment: GROUP_ACCENT,
  finance_hr: GROUP_ACCENT,
  operations: GROUP_ACCENT
};

export function getSubsystemTheme(code: SubsystemCode): SubsystemColorTheme {
  return SUBSYSTEM_THEMES[code] || BRAND_THEME;
}
