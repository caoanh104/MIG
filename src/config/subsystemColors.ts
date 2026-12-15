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

const INDIGO_SALES_THEME: SubsystemColorTheme = {
  name: 'Indigo Sales Suite',
  activeBg: 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white',
  activeBorder: 'border-indigo-600',
  activeShadow: 'shadow-indigo-600/25',
  iconBoxBg: 'bg-indigo-100 group-hover:bg-indigo-200',
  iconText: 'text-indigo-600',
  numBadge: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  headerBarGradient: 'from-indigo-600 via-violet-600 to-blue-600',
  headerTintBg: 'bg-gradient-to-br from-white via-white to-indigo-50/70',
  headerBorder: 'border-indigo-200/80',
  primaryBtn: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  softBadge: 'bg-indigo-100 text-indigo-800 border-indigo-200'
};

const ROYAL_LEGAL_THEME: SubsystemColorTheme = {
  name: 'Royal Blue Legal',
  activeBg: 'bg-gradient-to-r from-blue-600 to-indigo-700 text-white',
  activeBorder: 'border-blue-600',
  activeShadow: 'shadow-blue-600/25',
  iconBoxBg: 'bg-blue-100 group-hover:bg-blue-200',
  iconText: 'text-blue-600',
  numBadge: 'text-blue-700 bg-blue-50 border-blue-200',
  headerBarGradient: 'from-blue-600 via-blue-700 to-indigo-700',
  headerTintBg: 'bg-gradient-to-br from-white via-white to-blue-50/70',
  headerBorder: 'border-blue-200/80',
  primaryBtn: 'bg-blue-600 hover:bg-blue-700 text-white',
  softBadge: 'bg-blue-100 text-blue-800 border-blue-200'
};

export const SUBSYSTEM_THEMES: Record<SubsystemCode, SubsystemColorTheme> = {
  '01_DIEU_HANH': {
    name: 'Navy Executive',
    activeBg: 'bg-gradient-to-r from-slate-900 to-blue-900 text-white',
    activeBorder: 'border-blue-800',
    activeShadow: 'shadow-blue-900/20',
    iconBoxBg: 'bg-blue-100/90 group-hover:bg-blue-200',
    iconText: 'text-blue-800',
    numBadge: 'text-blue-700 bg-blue-50 border-blue-200',
    headerBarGradient: 'from-slate-900 via-blue-800 to-indigo-700',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-blue-50/60',
    headerBorder: 'border-blue-200/80',
    primaryBtn: 'bg-blue-700 hover:bg-blue-800 text-white',
    softBadge: 'bg-blue-100 text-blue-800 border-blue-200'
  },
  '02_CMS': {
    name: 'Sky Media',
    activeBg: 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white',
    activeBorder: 'border-sky-600',
    activeShadow: 'shadow-sky-600/25',
    iconBoxBg: 'bg-sky-100 group-hover:bg-sky-200',
    iconText: 'text-sky-600',
    numBadge: 'text-sky-700 bg-sky-50 border-sky-200',
    headerBarGradient: 'from-sky-600 via-cyan-500 to-blue-500',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-sky-50/70',
    headerBorder: 'border-sky-200/80',
    primaryBtn: 'bg-sky-600 hover:bg-sky-700 text-white',
    softBadge: 'bg-sky-100 text-sky-800 border-sky-200'
  },
  '03_TO_CHUC': {
    name: 'Slate Governance',
    activeBg: 'bg-gradient-to-r from-slate-700 to-slate-900 text-white',
    activeBorder: 'border-slate-700',
    activeShadow: 'shadow-slate-700/25',
    iconBoxBg: 'bg-slate-200/80 group-hover:bg-slate-300',
    iconText: 'text-slate-700',
    numBadge: 'text-slate-700 bg-slate-100 border-slate-300',
    headerBarGradient: 'from-slate-700 via-slate-800 to-blue-900',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-slate-100/80',
    headerBorder: 'border-slate-300/80',
    primaryBtn: 'bg-slate-800 hover:bg-slate-900 text-white',
    softBadge: 'bg-slate-200 text-slate-800 border-slate-300'
  },
  '04_CRM': INDIGO_SALES_THEME,
  '05_BAO_GIA_HOP_DONG': ROYAL_LEGAL_THEME,
  'KD01': INDIGO_SALES_THEME,
  'KD02': INDIGO_SALES_THEME,
  'KD03': INDIGO_SALES_THEME,
  'KD04': INDIGO_SALES_THEME,
  'KD05': ROYAL_LEGAL_THEME,
  'KD06': ROYAL_LEGAL_THEME,
  'KD07': ROYAL_LEGAL_THEME,
  'KD08': {
    name: 'Emerald AR & Billing',
    activeBg: 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white',
    activeBorder: 'border-emerald-600',
    activeShadow: 'shadow-emerald-600/25',
    iconBoxBg: 'bg-emerald-100 group-hover:bg-emerald-200',
    iconText: 'text-emerald-700',
    numBadge: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    headerBarGradient: 'from-emerald-600 via-teal-600 to-green-700',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-emerald-50/70',
    headerBorder: 'border-emerald-200/80',
    primaryBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    softBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200'
  },
  'KD09': INDIGO_SALES_THEME,
  'KD10': ROYAL_LEGAL_THEME,
  'KD11': {
    name: 'Purple SLA Care',
    activeBg: 'bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white',
    activeBorder: 'border-purple-600',
    activeShadow: 'shadow-purple-600/25',
    iconBoxBg: 'bg-purple-100 group-hover:bg-purple-200',
    iconText: 'text-purple-600',
    numBadge: 'text-purple-700 bg-purple-50 border-purple-200',
    headerBarGradient: 'from-purple-600 via-fuchsia-600 to-indigo-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-purple-50/70',
    headerBorder: 'border-purple-200/80',
    primaryBtn: 'bg-purple-600 hover:bg-purple-700 text-white',
    softBadge: 'bg-purple-100 text-purple-800 border-purple-200'
  },
  '06_RD_NPI': {
    name: 'Violet Innovation',
    activeBg: 'bg-gradient-to-r from-violet-600 to-purple-700 text-white',
    activeBorder: 'border-violet-600',
    activeShadow: 'shadow-violet-600/25',
    iconBoxBg: 'bg-violet-100 group-hover:bg-violet-200',
    iconText: 'text-violet-600',
    numBadge: 'text-violet-700 bg-violet-50 border-violet-200',
    headerBarGradient: 'from-violet-600 via-purple-600 to-fuchsia-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-violet-50/70',
    headerBorder: 'border-violet-200/80',
    primaryBtn: 'bg-violet-600 hover:bg-violet-700 text-white',
    softBadge: 'bg-violet-100 text-violet-800 border-violet-200'
  },
  '07_SAN_PHAM_CAU_HINH': {
    name: 'Cyan Engineering',
    activeBg: 'bg-gradient-to-r from-cyan-600 to-teal-600 text-white',
    activeBorder: 'border-cyan-600',
    activeShadow: 'shadow-cyan-600/25',
    iconBoxBg: 'bg-cyan-100 group-hover:bg-cyan-200',
    iconText: 'text-cyan-700',
    numBadge: 'text-cyan-800 bg-cyan-50 border-cyan-200',
    headerBarGradient: 'from-cyan-600 via-teal-600 to-emerald-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-cyan-50/70',
    headerBorder: 'border-cyan-200/80',
    primaryBtn: 'bg-cyan-600 hover:bg-cyan-700 text-white',
    softBadge: 'bg-cyan-100 text-cyan-800 border-cyan-200'
  },
  '08_MUA_HANG_GIA_CONG': {
    name: 'Amber Supply',
    activeBg: 'bg-gradient-to-r from-amber-600 to-orange-600 text-white',
    activeBorder: 'border-amber-600',
    activeShadow: 'shadow-amber-600/25',
    iconBoxBg: 'bg-amber-100 group-hover:bg-amber-200',
    iconText: 'text-amber-700',
    numBadge: 'text-amber-800 bg-amber-50 border-amber-200',
    headerBarGradient: 'from-amber-500 via-orange-500 to-red-500',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-amber-50/70',
    headerBorder: 'border-amber-200/80',
    primaryBtn: 'bg-amber-600 hover:bg-amber-700 text-white',
    softBadge: 'bg-amber-100 text-amber-800 border-amber-200'
  },
  '09_KHO_TRUY_XUAT': {
    name: 'Teal Logistics',
    activeBg: 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white',
    activeBorder: 'border-teal-600',
    activeShadow: 'shadow-teal-600/25',
    iconBoxBg: 'bg-teal-100 group-hover:bg-teal-200',
    iconText: 'text-teal-700',
    numBadge: 'text-teal-800 bg-teal-50 border-teal-200',
    headerBarGradient: 'from-teal-600 via-emerald-600 to-cyan-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-teal-50/70',
    headerBorder: 'border-teal-200/80',
    primaryBtn: 'bg-teal-600 hover:bg-teal-700 text-white',
    softBadge: 'bg-teal-100 text-teal-800 border-teal-200'
  },
  '10_KE_HOACH_SX': {
    name: 'Sky Planning',
    activeBg: 'bg-gradient-to-r from-sky-600 to-blue-600 text-white',
    activeBorder: 'border-sky-600',
    activeShadow: 'shadow-sky-600/25',
    iconBoxBg: 'bg-sky-100 group-hover:bg-sky-200',
    iconText: 'text-sky-700',
    numBadge: 'text-sky-800 bg-sky-50 border-sky-200',
    headerBarGradient: 'from-sky-600 via-blue-600 to-indigo-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-sky-50/70',
    headerBorder: 'border-sky-200/80',
    primaryBtn: 'bg-sky-600 hover:bg-sky-700 text-white',
    softBadge: 'bg-sky-100 text-sky-800 border-sky-200'
  },
  '11_THUC_HIEN_SX': {
    name: 'Orange Industrial MES',
    activeBg: 'bg-gradient-to-r from-orange-600 to-red-600 text-white',
    activeBorder: 'border-orange-600',
    activeShadow: 'shadow-orange-600/25',
    iconBoxBg: 'bg-orange-100 group-hover:bg-orange-200',
    iconText: 'text-orange-700',
    numBadge: 'text-orange-800 bg-orange-50 border-orange-200',
    headerBarGradient: 'from-orange-600 via-red-500 to-amber-500',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-orange-50/70',
    headerBorder: 'border-orange-200/80',
    primaryBtn: 'bg-orange-600 hover:bg-orange-700 text-white',
    softBadge: 'bg-orange-100 text-orange-800 border-orange-200'
  },
  '12_CHAT_LUONG': {
    name: 'Emerald Quality',
    activeBg: 'bg-gradient-to-r from-emerald-600 to-green-600 text-white',
    activeBorder: 'border-emerald-600',
    activeShadow: 'shadow-emerald-600/25',
    iconBoxBg: 'bg-emerald-100 group-hover:bg-emerald-200',
    iconText: 'text-emerald-700',
    numBadge: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    headerBarGradient: 'from-emerald-600 via-green-600 to-teal-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-emerald-50/70',
    headerBorder: 'border-emerald-200/80',
    primaryBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    softBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200'
  },
  '13_TRIEN_KHAI_DA': {
    name: 'Rose Field Operations',
    activeBg: 'bg-gradient-to-r from-rose-600 to-pink-600 text-white',
    activeBorder: 'border-rose-600',
    activeShadow: 'shadow-rose-600/25',
    iconBoxBg: 'bg-rose-100 group-hover:bg-rose-200',
    iconText: 'text-rose-600',
    numBadge: 'text-rose-700 bg-rose-50 border-rose-200',
    headerBarGradient: 'from-rose-600 via-pink-600 to-red-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-rose-50/70',
    headerBorder: 'border-rose-200/80',
    primaryBtn: 'bg-rose-600 hover:bg-rose-700 text-white',
    softBadge: 'bg-rose-100 text-rose-800 border-rose-200'
  },
  '14_DICH_VU_BAO_HANH': {
    name: 'Purple SLA Care',
    activeBg: 'bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white',
    activeBorder: 'border-purple-600',
    activeShadow: 'shadow-purple-600/25',
    iconBoxBg: 'bg-purple-100 group-hover:bg-purple-200',
    iconText: 'text-purple-600',
    numBadge: 'text-purple-700 bg-purple-50 border-purple-200',
    headerBarGradient: 'from-purple-600 via-fuchsia-600 to-indigo-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-purple-50/70',
    headerBorder: 'border-purple-200/80',
    primaryBtn: 'bg-purple-600 hover:bg-purple-700 text-white',
    softBadge: 'bg-purple-100 text-purple-800 border-purple-200'
  },
  '15_TAI_CHINH': {
    name: 'Emerald Finance',
    activeBg: 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white',
    activeBorder: 'border-emerald-600',
    activeShadow: 'shadow-emerald-600/25',
    iconBoxBg: 'bg-emerald-100 group-hover:bg-emerald-200',
    iconText: 'text-emerald-700',
    numBadge: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    headerBarGradient: 'from-emerald-600 via-teal-600 to-green-700',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-emerald-50/70',
    headerBorder: 'border-emerald-200/80',
    primaryBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    softBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200'
  },
  '16_NHAN_SU': {
    name: 'Fuchsia Talent',
    activeBg: 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white',
    activeBorder: 'border-fuchsia-600',
    activeShadow: 'shadow-fuchsia-600/25',
    iconBoxBg: 'bg-fuchsia-100 group-hover:bg-fuchsia-200',
    iconText: 'text-fuchsia-700',
    numBadge: 'text-fuchsia-800 bg-fuchsia-50 border-fuchsia-200',
    headerBarGradient: 'from-fuchsia-600 via-pink-600 to-rose-500',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-fuchsia-50/70',
    headerBorder: 'border-fuchsia-200/80',
    primaryBtn: 'bg-fuchsia-600 hover:bg-fuchsia-700 text-white',
    softBadge: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200'
  },
  '17_TAI_SAN': {
    name: 'Violet QR Assets',
    activeBg: 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white',
    activeBorder: 'border-violet-600',
    activeShadow: 'shadow-violet-600/25',
    iconBoxBg: 'bg-violet-100 group-hover:bg-violet-200',
    iconText: 'text-violet-700',
    numBadge: 'text-violet-800 bg-violet-50 border-violet-200',
    headerBarGradient: 'from-violet-600 via-indigo-600 to-blue-600',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-violet-50/70',
    headerBorder: 'border-violet-200/80',
    primaryBtn: 'bg-violet-600 hover:bg-violet-700 text-white',
    softBadge: 'bg-violet-100 text-violet-800 border-violet-200'
  },
  '18_HO_SO_NANG_LUC': {
    name: 'Amber Credentials',
    activeBg: 'bg-gradient-to-r from-amber-600 to-yellow-600 text-white',
    activeBorder: 'border-amber-600',
    activeShadow: 'shadow-amber-600/25',
    iconBoxBg: 'bg-amber-100 group-hover:bg-amber-200',
    iconText: 'text-amber-700',
    numBadge: 'text-amber-800 bg-amber-50 border-amber-200',
    headerBarGradient: 'from-amber-500 via-yellow-500 to-orange-500',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-amber-50/70',
    headerBorder: 'border-amber-200/80',
    primaryBtn: 'bg-amber-600 hover:bg-amber-700 text-white',
    softBadge: 'bg-amber-100 text-amber-800 border-amber-200'
  },
  '19_CONG_VIEC_PHE_DUYET': {
    name: 'Crimson Approval',
    activeBg: 'bg-gradient-to-r from-red-600 to-rose-600 text-white',
    activeBorder: 'border-red-600',
    activeShadow: 'shadow-red-600/25',
    iconBoxBg: 'bg-red-100 group-hover:bg-red-200',
    iconText: 'text-red-600',
    numBadge: 'text-red-700 bg-red-50 border-red-200',
    headerBarGradient: 'from-red-600 via-rose-600 to-orange-500',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-red-50/70',
    headerBorder: 'border-red-200/80',
    primaryBtn: 'bg-red-600 hover:bg-red-700 text-white',
    softBadge: 'bg-red-100 text-red-800 border-red-200'
  },
  '21_KIEM_SOAT_TAI_LIEU': {
    name: 'Teal Document Control',
    activeBg: 'bg-gradient-to-r from-teal-700 to-cyan-800 text-white',
    activeBorder: 'border-teal-700',
    activeShadow: 'shadow-teal-700/25',
    iconBoxBg: 'bg-teal-100 group-hover:bg-teal-200',
    iconText: 'text-teal-800',
    numBadge: 'text-teal-800 bg-teal-50 border-teal-200',
    headerBarGradient: 'from-teal-700 via-cyan-700 to-slate-800',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-teal-50/70',
    headerBorder: 'border-teal-200/80',
    primaryBtn: 'bg-teal-700 hover:bg-teal-800 text-white',
    softBadge: 'bg-teal-100 text-teal-900 border-teal-200'
  },
  '22_VAN_THU': {
    name: 'Amber Records',
    activeBg: 'bg-gradient-to-r from-amber-600 to-orange-700 text-white',
    activeBorder: 'border-amber-600',
    activeShadow: 'shadow-amber-600/25',
    iconBoxBg: 'bg-amber-100 group-hover:bg-amber-200',
    iconText: 'text-amber-800',
    numBadge: 'text-amber-800 bg-amber-50 border-amber-200',
    headerBarGradient: 'from-amber-600 via-orange-600 to-stone-700',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-amber-50/70',
    headerBorder: 'border-amber-200/80',
    primaryBtn: 'bg-amber-600 hover:bg-amber-700 text-white',
    softBadge: 'bg-amber-100 text-amber-900 border-amber-200'
  },
  '27_HANH_CHINH': {
    name: 'Sky Office',
    activeBg: 'bg-gradient-to-r from-sky-700 to-cyan-800 text-white',
    activeBorder: 'border-sky-700',
    activeShadow: 'shadow-sky-700/25',
    iconBoxBg: 'bg-sky-100 group-hover:bg-sky-200',
    iconText: 'text-sky-800',
    numBadge: 'text-sky-800 bg-sky-50 border-sky-200',
    headerBarGradient: 'from-sky-700 via-cyan-700 to-slate-800',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-sky-50/70',
    headerBorder: 'border-sky-200/80',
    primaryBtn: 'bg-sky-700 hover:bg-sky-800 text-white',
    softBadge: 'bg-sky-100 text-sky-900 border-sky-200'
  },
  '24_CHAM_CONG': {
    name: 'Sky Attendance',
    activeBg: 'bg-gradient-to-r from-sky-700 to-cyan-700 text-white',
    activeBorder: 'border-sky-700',
    activeShadow: 'shadow-sky-700/25',
    iconBoxBg: 'bg-sky-100 group-hover:bg-sky-200',
    iconText: 'text-sky-800',
    numBadge: 'text-sky-800 bg-sky-50 border-sky-200',
    headerBarGradient: 'from-sky-700 via-cyan-700 to-slate-700',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-sky-50/70',
    headerBorder: 'border-sky-200/80',
    primaryBtn: 'bg-sky-700 hover:bg-sky-800 text-white',
    softBadge: 'bg-sky-100 text-sky-900 border-sky-200'
  },
  '25_TUYEN_DUNG_KPI': {
    name: 'Rose People',
    activeBg: 'bg-gradient-to-r from-rose-700 to-pink-700 text-white',
    activeBorder: 'border-rose-700',
    activeShadow: 'shadow-rose-700/25',
    iconBoxBg: 'bg-rose-100 group-hover:bg-rose-200',
    iconText: 'text-rose-800',
    numBadge: 'text-rose-800 bg-rose-50 border-rose-200',
    headerBarGradient: 'from-rose-700 via-pink-700 to-slate-800',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-rose-50/70',
    headerBorder: 'border-rose-200/80',
    primaryBtn: 'bg-rose-700 hover:bg-rose-800 text-white',
    softBadge: 'bg-rose-100 text-rose-900 border-rose-200'
  },
  '26_CONG_VAN': {
    name: 'Amber Dispatch',
    activeBg: 'bg-gradient-to-r from-amber-700 to-stone-700 text-white',
    activeBorder: 'border-amber-700',
    activeShadow: 'shadow-amber-700/25',
    iconBoxBg: 'bg-amber-100 group-hover:bg-amber-200',
    iconText: 'text-amber-900',
    numBadge: 'text-amber-900 bg-amber-50 border-amber-200',
    headerBarGradient: 'from-amber-700 via-orange-700 to-stone-800',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-amber-50/70',
    headerBorder: 'border-amber-200/80',
    primaryBtn: 'bg-amber-700 hover:bg-amber-800 text-white',
    softBadge: 'bg-amber-100 text-amber-950 border-amber-200'
  },
  '23_KE_HOACH_CV': {
    name: 'Indigo Planner',
    activeBg: 'bg-gradient-to-r from-indigo-600 to-blue-700 text-white',
    activeBorder: 'border-indigo-600',
    activeShadow: 'shadow-indigo-600/25',
    iconBoxBg: 'bg-indigo-100 group-hover:bg-indigo-200',
    iconText: 'text-indigo-800',
    numBadge: 'text-indigo-800 bg-indigo-50 border-indigo-200',
    headerBarGradient: 'from-indigo-600 via-blue-600 to-slate-700',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-indigo-50/70',
    headerBorder: 'border-indigo-200/80',
    primaryBtn: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    softBadge: 'bg-indigo-100 text-indigo-900 border-indigo-200'
  },
  '20_QUAN_TRI_HE_THONG': {
    name: 'Dark Slate Security',
    activeBg: 'bg-gradient-to-r from-slate-800 to-zinc-900 text-white',
    activeBorder: 'border-slate-800',
    activeShadow: 'shadow-slate-800/25',
    iconBoxBg: 'bg-slate-200 group-hover:bg-slate-300',
    iconText: 'text-slate-800',
    numBadge: 'text-slate-800 bg-slate-100 border-slate-300',
    headerBarGradient: 'from-slate-800 via-zinc-800 to-slate-900',
    headerTintBg: 'bg-gradient-to-br from-white via-white to-slate-100/80',
    headerBorder: 'border-slate-300/80',
    primaryBtn: 'bg-slate-800 hover:bg-slate-900 text-white',
    softBadge: 'bg-slate-200 text-slate-800 border-slate-300'
  }
};

export const GROUP_ACCENT_COLORS: Record<string, { dot: string; text: string; bg: string }> = {
  executive: { dot: 'bg-blue-700', text: 'text-blue-900', bg: 'bg-blue-50/80' },
  business: { dot: 'bg-indigo-600', text: 'text-indigo-900', bg: 'bg-indigo-50/80' },
  rd_product: { dot: 'bg-violet-600', text: 'text-violet-900', bg: 'bg-violet-50/80' },
  supply_chain: { dot: 'bg-teal-600', text: 'text-teal-900', bg: 'bg-teal-50/80' },
  manufacturing: { dot: 'bg-orange-600', text: 'text-orange-900', bg: 'bg-orange-50/80' },
  deployment: { dot: 'bg-rose-600', text: 'text-rose-900', bg: 'bg-rose-50/80' },
  finance_hr: { dot: 'bg-emerald-600', text: 'text-emerald-900', bg: 'bg-emerald-50/80' },
  operations: { dot: 'bg-red-600', text: 'text-red-900', bg: 'bg-red-50/80' }
};

export function getSubsystemTheme(code: SubsystemCode): SubsystemColorTheme {
  return SUBSYSTEM_THEMES[code] || SUBSYSTEM_THEMES['01_DIEU_HANH'];
}
