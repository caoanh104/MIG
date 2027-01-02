/**
 * MIG Enterprise Platform - Type Definitions
 * Dựa trên Hồ sơ năng lực & Mô hình Quản trị Doanh nghiệp MIG
 */

export type ViewMode = 'public_website' | 'internal_admin' | 'customer_portal' | 'partner_portal';

export type LegalEntityId = 'ALL' | 'MIG' | 'MVN' | 'MSG' | 'SUNHOUSE' | 'HOAAN';

export interface LegalEntity {
  id: LegalEntityId;
  name: string;
  shortName: string;
  role: string;
  ownership: string;
  taxId?: string;
  address: string;
  factoryArea?: string;
  productionLines?: string;
  isOwned: boolean;
}

export type SalesModuleCode =
  | 'KD01'
  | 'KD02'
  | 'KD03'
  | 'KD04'
  | 'KD05'
  | 'KD06'
  | 'KD07'
  | 'KD08'
  | 'KD09'
  | 'KD10'
  | 'KD11';

export type SubsystemCode =
  | '01_DIEU_HANH'
  | '02_CMS'
  | '03_TO_CHUC'
  | '04_CRM'
  | '05_BAO_GIA_HOP_DONG'
  | 'KD01'
  | 'KD02'
  | 'KD03'
  | 'KD04'
  | 'KD05'
  | 'KD06'
  | 'KD07'
  | 'KD08'
  | 'KD09'
  | 'KD10'
  | 'KD11'
  | 'CN1'
  | '06_RD_NPI'
  | '07_SAN_PHAM_CAU_HINH'
  | '08_MUA_HANG_GIA_CONG'
  | '09_KHO_TRUY_XUAT'
  | '10_KE_HOACH_SX'
  | '11_THUC_HIEN_SX'
  | '12_CHAT_LUONG'
  | '13_TRIEN_KHAI_DA'
  | '14_DICH_VU_BAO_HANH'
  | '15_TAI_CHINH'
  | '16_NHAN_SU'
  | '17_TAI_SAN'
  | '18_HO_SO_NANG_LUC'
  | '19_CONG_VIEC_PHE_DUYET'
  | '20_QUAN_TRI_HE_THONG'
  | '21_KIEM_SOAT_TAI_LIEU'
  | '22_VAN_THU'
  | '23_KE_HOACH_CV'
  | '24_CHAM_CONG'
  | '25_TUYEN_DUNG_KPI'
  | '26_CONG_VAN'
  | '27_HANH_CHINH';

export interface SubsystemMeta {
  code: SubsystemCode;
  number: string;
  title: string;
  leadDept: string;
  group: 'executive' | 'business' | 'rd_product' | 'supply_chain' | 'manufacturing' | 'deployment' | 'finance_hr' | 'operations';
  description: string;
  iconName: string;
}

export interface FinancialMetricYear {
  year: number;
  revenue: number; // VNĐ
  cogs: number; // Giá vốn
  grossProfit: number;
  netProfit: number;
  ros: number; // %
  roa: number; // %
  roe: number; // %
  totalAssets: number;
  shortTermAssets: number;
  equity: number;
  totalDebt: number;
  inventory: number;
  cashAndEquivalents: number;
}

export interface ContractRecord {
  id: string;
  code: string;
  signDate: string;
  partnerName: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  description: string;
  value: number; // VNĐ
  period: string;
  status: 'active' | 'completed' | 'pending';
  itemsSummary: string;
  revenueRecognized?: number;
}

export interface ProductItem {
  id: string;
  code: string;
  name: string;
  category: 'IoT Giám Sát' | 'Thiết Bị Mạng' | 'Chuyên Dụng An Ninh' | 'Trạm Biến Áp' | 'Gia Công Phụ Trợ';
  entity: 'MIG' | 'MVN' | 'MSG';
  description: string;
  standards: string[];
  specs: Record<string, string>;
  isMakeInVietnam: boolean;
  publishedOnWebsite: boolean;
  firmwareLatest: string;
  gitlabRef?: string;
}

export interface SerialTraceInfo {
  serialNumber: string;
  imei?: string;
  productCode: string;
  productName: string;
  manufacturingOrder: string;
  factory: string;
  productionDate: string;
  firmwareVersion: string;
  gitCommit: string;
  bomVersion: string;
  lotComponents: {
    partName: string;
    lotCode: string;
    supplier: string;
    origin: string;
  }[];
  processHistory: {
    stepIndex: number;
    stepName: string;
    timestamp: string;
    operator: string;
    lineName: string;
    result?: 'PASS' | 'FAIL' | 'REWORK';
    notes?: string;
  }[];
  contractCode: string;
  customerName: string;
  deliveryDate: string;
  installationSite: string;
  warrantyExpireDate: string;
  /** UNKNOWN: chưa ghi hạn bảo hành. */
  warrantyStatus: 'ACTIVE' | 'EXPIRED' | 'UNDER_REPAIR' | 'UNKNOWN';
  supportTicketsCount: number;
}

export interface NPIPhase {
  phaseIndex: number;
  code: string;
  name: string;
  englishName: string;
  goal: string;
  deliverables: string;
  gateCriteria: string;
  leadDept: string;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'UPCOMING';
  progress: number;
}

export interface ApprovalRequest {
  id: string;
  title: string;
  subsystem: SubsystemCode;
  submittedBy: string;
  submittedDate: string;
  amount?: number;
  entity: LegalEntityId;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED';
  approverChain: {
    level: string;
    officer: string;
    status: 'APPROVED' | 'PENDING' | 'WAITING';
    date?: string;
  }[];
}
