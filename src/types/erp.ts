import { LegalEntityId, SubsystemCode } from './mig';
import type { BankName } from '../accounting/types';
import type { ProjectBomLine } from '../utils/projectBom';

export interface DigitalSignatureInfo {
  signed: boolean;
  signerName: string;
  signerTitle: string;
  signedAt: string;
  signatureDataUrl: string;
  method: 'draw' | 'auto' | 'upload';
  hasRedSeal?: boolean;
  ipOrDevice?: string;
  /** Khách ký một chứng từ của hợp đồng: chữ ký này thuộc chứng từ đó, không phải hợp đồng (src/utils/customerSignature.ts). */
  signedFor?: { type: 'paymentRequest' | 'liquidation'; id: string };
  /** Chữ ký khách trên chính hợp đồng đã có trước khi ký chứng từ. */
  contractSignature?: DigitalSignatureInfo;
}

export type DecisionRoleType =
  | 'DECISION_MAKER' // Người quyết định chốt mua
  | 'INFLUENCER' // Người ảnh hưởng / Cố vấn
  | 'TECHNICAL_EVALUATOR' // Thẩm định kỹ thuật
  | 'PROCUREMENT' // Mua hàng / Đấu thầu
  | 'END_USER' // Người vận hành trực tiếp
  | 'APPROVER'
  | 'TECHNICAL'
  | 'ACCOUNTING'
  | 'USER';

export interface CustomerContact {
  id: string;
  fullName: string;
  position: string;
  phone: string;
  email: string;
  decisionRole: DecisionRoleType;
  isPrimary: boolean;
  notes?: string;
}

export interface CustomerAssignmentLog {
  id: string;
  date: string;
  fromPerson?: string;
  toPerson?: string;
  fromAssignee?: string;
  toAssignee?: string;
  reason: string;
  actorEmail?: string;
}

/** Đầu mối phía khách. Thiếu trường nghĩa là Người phụ trách. */
export type CustomerPointOfContact = 'ASSIGNEE' | 'PM';

/** Quản lý dự án (PM) phía khách: chỉ họ tên và email công ty. */
export interface CustomerPmContact {
  fullName: string;
  email: string;
}

export interface ERPCustomer {
  id: string;
  code: string;
  name: string;
  taxId: string;
  address: string;
  representative: string;
  position: string;
  phone: string;
  email: string;
  bankAccount?: string;
  category:
    | 'Cơ quan Nhà nước / An ninh'
    | 'Tập đoàn Viễn thông / Điện lực'
    | 'Doanh nghiệp B2B Nội địa'
    | 'Cá nhân'
    | 'Đối tác Quốc tế (FDI / Xuất khẩu)';
  entity: LegalEntityId;
  // Extended KD01 fields (backward compatible)
  customerType?: 'CORPORATE' | 'INDIVIDUAL' | 'PROSPECT';
  status?: string;
  industry?: string;
  leadSource?: string;
  assignedTo?: string;
  tags?: string[];
  viewerEmails?: string[];
  contacts?: CustomerContact[];
  assignmentHistory?: CustomerAssignmentLog[];
  convertedFromLeadId?: string;
  lastContactedAt?: string;
  /** Đầu mối liên hệ. ASSIGNEE = người phụ trách nội bộ. PM = pmContact. */
  pointOfContact?: CustomerPointOfContact;
  /** null khi người dùng bỏ đầu mối PM (merge Firestore không xóa trường nếu bỏ key). */
  pmContact?: CustomerPmContact | null;
  updatedAt: string;
  updatedBy?: string;
}

export type LeadStage =
  | 'NEW'
  | 'QUALIFIED'
  | 'SOLUTION'
  | 'SURVEY'
  | 'DEMO_SAMPLE'
  | 'QUOTING'
  | 'NEGOTIATION'
  | 'WON'
  | 'LOST'
  | 'ON_HOLD';

export interface OpportunityStageLog {
  id: string;
  fromStage: string;
  toStage: string;
  changedAt: string;
  changedBy: string;
  durationDays: number;
  note?: string;
}

export interface ERPLead {
  id: string;
  code: string;
  title: string;
  customerId: string;
  customerName: string;
  contactPerson: string;
  phone: string;
  productInterest: string;
  estimatedValue: number;
  stage: LeadStage;
  assignedTo: string;
  notes: string;
  entity: LegalEntityId;
  // Extended KD01 & KD03 fields
  taxId?: string;
  email?: string;
  address?: string;
  leadSource?: string;
  customerNeed?: string;
  budgetEstimate?: number;
  decisionMaker?: string;
  competitors?: string;
  probability?: number; // 0 - 100
  expectedCloseDate?: string;
  winLossReason?: string;
  stageHistory?: OpportunityStageLog[];
  convertedCustomerId?: string;
  /** Phân loại đơn theo lưu đồ KD. Thiếu trường: cơ hội cũ, chưa phân loại. */
  orderType?: OrderType;
  /** Cổng duyệt nhận làm đơn. Thiếu trường: chưa trình. */
  feasibilityStatus?: FeasibilityStatus;
  feasibilityApprovalId?: string;
  feasibilityComment?: string;
  /** Lưu đồ bước I: hồ sơ dự án có cấu trúc (thay cho một ô chữ). Thiếu trường: cơ hội cũ. */
  projectProfile?: ProjectProfile;
  /** Lưu đồ bước II: báo giá đầu vào của nhà cung cấp cho cơ hội này. */
  inputQuotes?: SupplierInputQuote[];
  /** GY-0012: tài liệu yêu cầu báo giá Kinh doanh gửi sản xuất (ảnh, bản vẽ, file 3D). */
  productionRfqFiles?: import('../utils/productionRfqFile').ProductionRfqAttachment[];
  updatedAt: string;
}

// KD02 — HOẠT ĐỘNG BÁN HÀNG
export type SalesActivityType =
  | 'CALL'
  | 'MEETING'
  | 'CONSULTATION'
  | 'DEMO'
  | 'SITE_SURVEY'
  | 'SURVEY'
  | 'FOLLOW_UP';

export interface ERPSalesActivity {
  id: string;
  code: string;
  type: SalesActivityType;
  title: string;
  customerId: string;
  customerName: string;
  contactPerson?: string;
  opportunityId?: string;
  opportunityCode?: string;
  assignedTo: string;
  teamName?: string;
  dueDate?: string; // YYYY-MM-DD HH:mm or DD/MM/YYYY
  scheduledAt?: string;
  completedAt?: string;
  status: 'PLANNED' | 'IN_PROGRESS' | 'DONE' | 'OVERDUE' | 'CANCELLED';
  outcome?: string;
  customerReaction?: 'POSITIVE' | 'NEUTRAL' | 'NEEDS_INFO' | 'DELAYED';
  nextAction: string;
  nextActionDate?: string;
  nextStepModule?: 'KD02' | 'KD03' | 'KD05' | 'KD06' | 'KD07' | 'KD09';
  nextStepRecordCode?: string;
  attachmentName?: string;
  entity: LegalEntityId;
  updatedAt: string;
}

// KD04 — SẢN PHẨM, DỊCH VỤ, TÍNH NĂNG PHẦN CỨNG/PHẦN MỀM, HÌNH ẢNH & CHÍNH SÁCH GIÁ + LIÊN KẾT HỆ THỐNG THÔNG MINH
export interface ERPSmartSystemLink {
  id: string;
  systemCode: string;
  systemName: string;
  category: 'CUSTOMER_SMART_SYSTEM' | 'IOT_CLOUD' | 'GOV_GATEWAY' | 'INTERNAL_ERP';
  protocol: string;
  endpointOrTopic: string;
  syncStatus: 'ACTIVE' | 'CONFIGURING' | 'PAUSED';
  subsystemTarget?: SubsystemCode;
  dataFlowSummary?: string;
}

export interface ERPPricePolicy {
  id: string;
  code: string;
  productId?: string;
  productCode: string; // Links directly to ProductItem.code in migData.ts (Phân hệ 07)
  productName: string;
  description?: string;
  imageUrl?: string;
  hardwareFeatures?: string[];
  softwareFeatures?: string[];
  smartSystemLinks?: ERPSmartSystemLink[];
  firmwareVersion?: string;
  bomCode?: string;
  warrantyMonths?: number;
  serviceType?: 'HARDWARE' | 'SOFTWARE_LICENSE' | 'DEPLOYMENT' | 'SUBSCRIPTION' | 'MAINTENANCE' | 'BUNDLE';
  productType?: string;
  billingCycle?: 'ONE_TIME' | 'MONTHLY' | 'ANNUAL';
  unit: string;
  customerCategory: string;
  listPrice?: number;
  basePrice?: number;
  costPrice: number; // Protected by canViewCostAndProfit
  vatRate?: number;
  minQuantity?: number;
  maxAutoDiscountPercent?: number; // Above this requires Manager/Director approval
  maxDiscountPercentWithoutApproval?: number;
  bundleItems?: string[];
  validFrom?: string;
  validTo?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  approvalStatus?: 'ACTIVE' | 'PENDING_DISCOUNT_APPROVAL' | 'EXPIRED';
  status?: string;
  priceHistory?: {
    date: string;
    actor: string;
    oldPrice: number;
    newPrice: number;
    note: string;
  }[];
  entity: LegalEntityId;
  updatedAt: string;
}

// KD05 — PHIẾU KHẢO SÁT & GIẢI PHÁP KỸ THUẬT
export interface ERPSiteSurvey {
  id: string;
  code: string;
  title?: string;
  customerId: string;
  customerName: string;
  opportunityId?: string;
  opportunityCode?: string;
  surveyDate: string;
  location?: string;
  siteAddress?: string;
  surveyTeam?: string;
  currentStatusSummary?: string;
  currentCondition?: string;
  technicalRequirements?: string;
  proposedSolution?: string;
  proposedArchitecture?: string;
  hardwareBomSummary?: string;
  bomSummary?: string;
  salesOwner?: string;
  technicalEngineer?: string;
  attachmentDocs?: string;
  status: 'DRAFT' | 'SURVEYING' | 'SOLUTION_APPROVED' | 'QUOTED' | 'PROPOSED';
  entity: LegalEntityId;
  updatedAt: string;
}

export interface QuoteLineItem {
  id: string;
  itemCode: string;
  description: string;
  category:
    | 'Thiết bị phần cứng'
    | 'Phí R&D / NRE'
    | 'Khuôn mẫu / Jig'
    | 'Bản quyền Phần mềm'
    | 'Triển khai & Lắp đặt'
    | 'Thuê bao định kỳ'
    | 'Bảo trì & SLA';
  unit: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  taxRate?: number;
  billingCycle?: 'ONE_TIME' | 'MONTHLY' | 'ANNUAL';
  amount: number;
  warrantyMonths: number;
}

export interface ERPQuote {
  id: string;
  code: string;
  date: string;
  validUntil: string;
  customerId: string;
  customerName: string;
  customerTaxId: string;
  customerAddress: string;
  customerRep: string;
  customerPosition: string;
  customerPhone: string;
  subject: string;
  items: QuoteLineItem[];
  subtotal: number;
  totalDiscount?: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  deliveryTerms: string;
  paymentTerms: string;
  warrantyTerms: string;
  maintenanceTerms?: string;
  status:
    | 'DRAFT'
    | 'PENDING_APPROVAL'
    | 'APPROVED'
    | 'SENT'
    | 'ACCEPTED'
    | 'REJECTED'
    | 'EXPIRED'
    | 'CONVERTED'
    /** Lưu đồ bước III: khách đề nghị chỉnh giá, Kinh doanh sửa giá và trình lại tờ trình. */
    | 'NEGOTIATING';
  /** Các vòng thương lượng giá với khách (mới nhất ở cuối). */
  negotiationRounds?: QuoteNegotiationRound[];
  convertedContractId?: string;
  opportunityId?: string;
  orderType?: OrderType;
  /** Loại báo giá. Thiếu trường: báo giá cũ, đọc là báo giá kỹ thuật. */
  quoteType?: 'KY_THUAT' | 'GIA_CONG' | 'FTK';
  /** Giá vốn / giá mua đầu vào trên tờ trình giá gộp. */
  costLines?: PriceCostLine[];
  costTotal?: number;
  marginPercent?: number;
  surveyId?: string;
  version?: number;
  versionHistory?: {
    version: number;
    date: string;
    actor: string;
    totalAmount: number;
    note: string;
  }[];
  entity: 'MIG' | 'MVN' | 'MSG';
  signToken?: string;
  partyASignature?: DigitalSignatureInfo;
  partyBSignature?: DigitalSignatureInfo;
  updatedAt: string;
}

export interface ContractAnnex {
  id: string;
  code: string;
  signDate: string;
  title: string;
  contentSummary: string;
  adjustmentAmount: number; // + hoặc - giá trị điều chỉnh
  newDeliveryDate?: string;
  items: QuoteLineItem[];
  status: 'DRAFT' | 'SIGNED';
  partyASignature?: DigitalSignatureInfo;
  partyBSignature?: DigitalSignatureInfo;
}

export interface ContractAcceptance {
  id: string;
  code: string;
  type: 'ACCEPTANCE' | 'HANDOVER'; // Nghiệm thu hoặc Bàn giao
  batchNumber: number;
  date: string;
  title: string;
  location: string;
  items: {
    id: string;
    name: string;
    unit: string;
    contractQty: number;
    acceptedQty: number;
    serialRange: string;
    qualityResult: string;
  }[];
  acceptedValue: number;
  notes: string;
  status: 'PENDING' | 'SIGNED';
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  partyASignature?: DigitalSignatureInfo;
  partyBSignature?: DigitalSignatureInfo;
}

export interface ContractPaymentRequest {
  id: string;
  code: string;
  batchNumber: number;
  date: string;
  dueDate: string;
  milestoneName: string;
  requestedAmount: number;
  amountInWords: string;
  supportingDocs: string;
  bankAccountInfo: string;
  status: 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED';
  invoiceRequested?: boolean;
  invoiceNumber?: string;
  partyASignature?: DigitalSignatureInfo;
  partyBSignature?: DigitalSignatureInfo;
}

export interface ContractLiquidation {
  id: string;
  code: string;
  date: string;
  totalContractValue: number;
  totalAnnexAdjustment: number;
  finalContractValue: number;
  paidAmount: number;
  remainingAmount: number;
  paymentTerms: string;
  qualityEvaluation: string;
  warrantyCommitment: string;
  status: 'DRAFT' | 'LIQUIDATED';
  partyASignature?: DigitalSignatureInfo;
  partyBSignature?: DigitalSignatureInfo;
}

export interface ERPContract {
  id: string;
  code: string;
  contractModel?: ContractModel;
  /** Đơn vị thực hiện, có thể khác `entity` là đơn vị ký. Không mở thêm quyền đọc. */
  executingEntities?: Array<'MIG' | 'MVN' | 'MSG'>;
  developmentFeeVnd?: number;
  designPhase?: ContractDesignPhase;
  designFrozenAt?: string;
  designFrozenByUid?: string;
  /** Phòng phụ trách hợp đồng theo cơ cấu mới (id trong orgStructure), ví dụ Kinh doanh hoặc Chi nhánh 1. */
  ownerUnitId?: string;
  callOffs?: ContractCallOff[];
  collaboration?: ContractCollaboration;
  /** Đã nhận hàng đối tác cấp, theo id phần việc. Chỉ máy chủ ghi. */
  partnerReceipts?: Record<string, ContractPartnerReceipt>;
  researchMilestones?: ContractResearchMilestone[];
  signDate: string;
  quoteId?: string;
  convertedFromQuoteId?: string;
  opportunityId?: string;
  orderType?: OrderType;
  customerId?: string;
  customerEmail?: string;
  viewerEmails?: string[];
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  partnerName: string;
  partnerTaxId: string;
  partnerAddress: string;
  partnerRep: string;
  partnerPosition: string;
  partnerPhone: string;
  partnerBank: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  description: string;
  subtotalValue?: number;
  taxAmount?: number;
  value: number;
  paidAmount: number;
  period: string;
  status: 'active' | 'completed' | 'pending' | 'liquidated' | 'extended' | 'terminated';
  itemsSummary: string;
  revenueRecognized?: number;
  paymentTerms: string;
  deliveryLocation: string;
  warrantyMonths: number;
  signedCopyAttachment?: string;
  versionHistory?: {
    version: number;
    date: string;
    actor: string;
    action: string;
    note: string;
  }[];
  items: QuoteLineItem[];
  annexes: ContractAnnex[];
  acceptances: ContractAcceptance[];
  paymentRequests: ContractPaymentRequest[];
  liquidation?: ContractLiquidation;
  signToken?: string;
  partyASignature?: DigitalSignatureInfo;
  partyBSignature?: DigitalSignatureInfo;
  /** Chữ ký khách theo từng chứng từ, chỉ máy chủ ghi (functions/src/signingSnapshot.ts). */
  customerSignatures?: Record<string, DigitalSignatureInfo & { keptAt?: string }>;
  /** Lưu đồ V10.03 bước IV: yêu cầu đặt cọc do Kinh doanh ghi. Xem src/utils/contractGates.ts. */
  depositRequirement?: ContractDepositRequirement | null;
  /** Ban TGĐ cho phép bắt đầu sản xuất / mua NVL khi chưa nhận đủ cọc. */
  depositWaiver?: ContractGateStamp | null;
  /** PO của khách và bản hợp đồng đã ký (Storage mig-orders/<pháp nhân>/<id hợp đồng>/...). */
  contractFiles?: ContractFile[];
  updatedAt: string;
}

export interface ContractDepositRequirement {
  /** AMOUNT: số tiền cố định; PERCENT: % giá trị hợp đồng. */
  mode: 'AMOUNT' | 'PERCENT';
  value: number;
  /** Số tiền cọc đã quy ra đồng tại lúc ghi. */
  amountVnd: number;
  /** Hạn nộp cọc YYYY-MM-DD. */
  dueDate: string;
  /** true: chưa nhận cọc thì chưa cho bắt đầu sản xuất / mua NVL (chặn mềm, Ban TGĐ cho phép được). */
  blockStart: boolean;
  note: string;
  by: string;
  byUid: string;
  at: string;
}

export interface ContractGateStamp {
  by: string;
  byUid: string;
  at: string;
  note: string;
}

export interface ContractFile {
  kind: 'PO' | 'SIGNED';
  name: string;
  storagePath: string;
  contentType: string;
  size: number;
  at: string;
  byUid: string;
}

// KD07 — QUẢN LÝ DỰ ÁN, THEO DÕI LỢI NHUẬN, PHÂN CÔNG VAI TRÒ & NHIỆM VỤ THEO HỢP ĐỒNG GẮN VỚI KPI
export type ERPProjectRoleTitle =
  | 'PROJECT_DIRECTOR'
  | 'PROJECT_MANAGER'
  | 'SALES_OWNER'
  | 'SOLUTION_ARCHITECT'
  | 'HARDWARE_ENGINEER'
  | 'DEPLOYMENT_LEAD'
  | 'QA_ACCEPTANCE'
  | 'FINANCE_CONTROLLER';

export interface ERPProjectFinancials {
  contractValue: number; // Giá trị hợp đồng (VNĐ)
  collectedAmount: number; // Tiền thực thu đã về (VNĐ)
  hardwareBomCost: number; // Giá vốn thiết bị phần cứng & BOM
  softwareCloudCost: number; // Chi phí bản quyền phần mềm, Cloud & SIM M2M
  deploymentLaborCost: number; // Chi phí khảo sát, lắp đặt hiện trường & vận chuyển
  commissionAndBonusCost: number; // Chi phí thưởng KPI dự án & hoa hồng kinh doanh
  warrantyReserveCost: number; // Chi phí dự phòng bảo hành & SLA
  targetMarginPercent?: number; // Định mức biên lợi nhuận mục tiêu (%)
}

export interface ERPProjectRoleMember {
  id: string;
  personName: string;
  department: string;
  roleTitle: ERPProjectRoleTitle;
  roleLabel: string;
  responsibility: string;
  allocationPercent: number; // Tỷ lệ thời gian tham gia dự án (%)
  bonusWeightPercent: number; // Tỷ trọng thưởng KPI dự án (%)
}

export interface ERPProjectContractTaskKpi {
  id: string;
  taskCode: string;
  title: string;
  assigneeName: string;
  roleLabel: string;
  dueDate: string;
  progressPercent: number;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';
  kpiMetricName: string; // Tên chỉ số KPI gắn với nhiệm vụ
  kpiTargetValue: string; // Chỉ tiêu KPI cam kết
  kpiActualValue: string; // Kết quả KPI thực tế
  kpiWeightPercent: number; // Trọng số KPI (%)
  kpiScorePercent: number; // Điểm hoàn thành KPI (0 - 120%)
  deliverableNote?: string;
}

export interface ERPDeploymentHandover {
  id: string;
  code: string;
  projectName?: string;
  contractId: string;
  contractCode: string;
  customerId: string;
  customerName: string;
  projectCode?: string; // Links to ERPTask.projectCode in Phân hệ 13
  handoverDate: string;
  deadlineDate?: string;
  salesOwner: string;
  techLead?: string;
  techManager?: string;
  siteContact?: string;
  committedFeatures: string;
  hardwareConfig?: string;
  scopeIncluded?: string;
  includedScope?: string;
  scopeExcluded?: string;
  excludedScope?: string;
  acceptanceCriteria?: string;
  financials?: ERPProjectFinancials;
  bomLines?: ProjectBomLine[];
  roleAssignments?: ERPProjectRoleMember[];
  contractTasks?: ERPProjectContractTaskKpi[];
  milestones: {
    id: string;
    name: string;
    owner: string;
    dueDate: string;
    status: 'TODO' | 'PENDING' | 'IN_PROGRESS' | 'ISSUE_BLOCKED' | 'DONE';
    issueNote?: string;
  }[];
  customerConfirmed?: boolean;
  customerConfirmedAt?: string;
  warrantyActivated: boolean;
  warrantyRecordCode?: string;
  status: 'DRAFT' | 'HANDED_OVER' | 'DEPLOYING' | 'IN_DEPLOYMENT' | 'ACCEPTED' | 'WARRANTY_ACTIVE';
  entity: LegalEntityId;
  updatedAt: string;
}

// KD08 — THANH TOÁN & CÔNG NỢ BÁN HÀNG
export interface ERPPayment {
  id: string;
  code: string;
  date: string;
  dueDate?: string;
  contractId: string;
  contractCode: string;
  customerId?: string;
  partnerName: string;
  amount: number;
  method: 'Chuyển khoản Ngân hàng' | 'Tiền mặt' | 'Bù trừ công nợ';
  bankRef?: string;
  milestone?: string;
  paymentRequestId?: string;
  paymentRequestCode?: string;
  note: string;
  collector?: string;
  paymentType?: 'DEPOSIT' | 'INSTALLMENT' | 'FINAL_SETTLEMENT' | 'REFUND' | 'ADJUSTMENT';
  accountingStatus?: 'PENDING_ACCOUNTING' | 'CONFIRMED_BY_ACCOUNTING' | 'REJECTED';
  rejectReason?: string;
  status?: string;
  confirmedByAccountant?: string;
  confirmedByAccounting?: string;
  confirmedAt?: string;
  invoiceRequested?: boolean;
  invoiceNumber?: string;
  invoiceDate?: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  /** Trùng id tài liệu. Rules tạo phiếu thu bắt receiptCode == docId. */
  receiptCode?: string;
  /** Mã của lần lập, để bấm lại sau lỗi mạng không sinh phiếu thứ hai. */
  createKey?: string;
  updatedAt: string;
}

// KD09 — CHĂM SÓC, TÁI KÝ & PHÁT TRIỂN KHÁCH HÀNG
export interface ERPCustomerCareRecord {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  contractId?: string;
  contractCode?: string;
  careType?:
    | 'CARE_PLAN'
    | 'CSAT_SURVEY'
    | 'COMPLAINT'
    | 'RENEWAL_ALERT'
    | 'UPSELL_CROSS_SELL'
    | 'REFERRAL'
    | string;
  type?: string;
  title: string;
  careDate: string;
  expiryOrRenewalDate?: string;
  renewalDate?: string;
  csatScore?: number; // 1 to 5
  feedbackSummary?: string;
  feedback?: string;
  actionPlan?: string;
  linkedSupportTicketCode?: string;
  createdOpportunityCode?: string;
  upsellOpportunityId?: string;
  expansionValue?: number;
  assignedTo: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'RENEWED_CONVERTED';
  entity: LegalEntityId;
  updatedAt: string;
}

// KD10 — ĐIỀU HÀNH KINH DOANH, KPI & HOA HỒNG
export interface ERPSalesTarget {
  id: string;
  code: string;
  periodLabel?: string; // e.g. 'Quý 3/2026', 'Năm 2026'
  period?: string;
  assigneeName: string;
  teamName?: string;
  entity: LegalEntityId;
  targetNewCustomers?: number;
  targetOpportunityValue?: number;
  targetSignedContractValue?: number;
  targetCollectedCash?: number;
  targetRevenue?: number;
  signedRevenue?: number;
  collectedCash?: number;
  updatedAt: string;
}

export interface ERPCommissionRecord {
  id: string;
  code: string;
  periodLabel?: string;
  contractId?: string;
  contractCode: string;
  paymentId?: string; // Unique link to ERPPayment to prevent duplicate calculation
  paymentCode?: string;
  customerName: string;
  productLine?: string;
  contractValue?: number;
  collectedCashAmount?: number;
  collectedCashBasis?: number;
  commissionRatePercent?: number;
  commissionRate?: number;
  commissionAmount: number;
  beneficiaryName?: string;
  /** Id hồ sơ erp_users (usr-…), không phải uid Auth. */
  beneficiaryUid?: string;
  salesRepName?: string;
  roleInDeal: string;
  status: 'PROVISIONAL' | 'PENDING_APPROVAL' | 'APPROVED' | 'PERIOD_LOCKED' | 'CLAWBACK_REFUND' | 'PAID' | 'ELIGIBLE';
  clawbackReason?: string;
  approvedBy?: string;
  entity: LegalEntityId;
  updatedAt: string;
}

// KD11 — BẢO HÀNH, BẢO TRÌ & HỖ TRỢ KỸ THUẬT
export type SupportTicketStatus =
  | 'NEW'
  | 'RECEIVED'
  | 'CLASSIFIED'
  | 'QUOTED'
  | 'PROCESSING'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'WAITING_PART_OR_CUSTOMER'
  | 'COMPLETED'
  | 'DELIVERED'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REOPENED';

export type WarrantyTicketStep =
  | 'RECEIVED'
  | 'CLASSIFIED'
  | 'QUOTED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'DELIVERED'
  | 'CLOSED';

export interface ERPWarrantyTicket {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  contractCode: string;
  customerEmail?: string;
  viewerEmails?: string[];
  assetType?: 'HARDWARE_DEVICE' | 'SOFTWARE_SYSTEM';
  serialNumber: string; // Links to SAMPLE_SERIAL_DATABASE or contract serials
  productCode?: string;
  productName?: string;
  modelOrSoftwareName?: string;
  softwareVersion?: string;
  installationSite?: string;
  handoverDate?: string;
  receivedDate?: string;
  completedDate?: string;
  warrantyExpireDate: string;
  issueCategory?: string;
  issueDescription: string;
  technicalDiagnosis?: string;
  solution?: string;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  assignedEngineer: string;
  appointmentDate?: string;
  mediaAttachmentNote?: string;
  status?: SupportTicketStatus;
  step?: WarrantyTicketStep;
  reopenReason?: string;
  warrantyCoverage?: 'FREE_WARRANTY' | 'PAID_SERVICE' | 'PENDING_VERIFICATION';
  warrantyStatus?: 'IN_WARRANTY' | 'OUT_OF_WARRANTY';
  repairMethod?: 'REPAIR_BOARD' | 'SWAP_NEW_SERIAL' | 'LOAN_DEVICE' | 'REMOTE_FIRMWARE_FIX';
  replacementSerial?: string;
  loanDeviceSerial?: string;
  temporaryLoanSerial?: string;
  sparePartsUsed?: string;
  serviceFeeAmount?: number;
  repairFee?: number;
  /** Đơn vị phụ trách phiếu (id trong orgStructure): Kinh doanh hoặc Chi nhánh 1 theo sản phẩm. */
  ownerUnitId?: string;
  /** Đơn vị phối hợp, mặc định Ban Công nghệ. */
  coopUnitIds?: string[];
  feeQuoteApproved?: boolean;
  slaResponseHoursLimit?: number;
  slaResolveHoursLimit?: number;
  slaTargetHours?: number;
  slaActualHours?: number;
  actualResolutionHours?: number;
  slaPaused?: boolean;
  slaPauseReason?: string;
  slaBreached?: boolean;
  resolutionResult?: string;
  evidenceNote?: string;
  customerConfirmedClose?: boolean;
  closeReasonNote?: string;
  csatRating?: number;
  activityLogs?: {
    time: string;
    actor: string;
    action: string;
  }[];
  entity: LegalEntityId;
  updatedAt: string;
}

export interface ERPMaintenanceSchedule {
  id: string;
  code: string;
  title?: string;
  customerId: string;
  customerName: string;
  contractCode: string;
  scheduleType?: 'PERIODIC_MAINTENANCE' | 'MAINTENANCE_CONTRACT';
  scopeDescription?: string;
  cycleLabel?: string;
  cycle?: string;
  contractFee?: number;
  startDate?: string;
  endDate?: string;
  nextMaintenanceDate?: string;
  scheduledDate?: string;
  technician?: string;
  checklistSummary?: string;
  checklist?: {
    item: string;
    done: boolean;
  }[];
  reportAttachmentNote?: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE' | 'RENEWAL_NEEDED';
  entity: LegalEntityId;
  updatedAt: string;
}

// NHẬT KÝ THAO TÁC QUAN TRỌNG (AUDIT LOG)
export interface ERPAuditLog {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  departmentName: string;
  entity: LegalEntityId;
  moduleCode?: string;
  subsystem?: string;
  actionType?:
    | 'CHANGE_ASSIGNEE'
    | 'PRICE_OR_DISCOUNT_CHANGE'
    | 'APPROVAL_DECISION'
    | 'CONTRACT_STATUS_CHANGE'
    | 'ACCOUNTING_CASH_CONFIRM'
    | 'COMMISSION_UPDATE'
    | 'TICKET_CLOSE_OR_REOPEN'
    | 'DATA_IMPORT_OR_CONVERT'
    | string;
  action?: string;
  targetId?: string;
  targetCode: string;
  summary: string;
}

export interface ERPExpense {
  id: string;
  code: string;
  date: string;
  category:
    | 'Mua linh kiện & BOM'
    | 'Chi phí R&D / Khuôn mẫu'
    | 'Gia công ngoài (Sunhouse/Hòa An)'
    | 'Lương & Phúc lợi'
    | 'Vận hành & Triển khai';
  recipient: string;
  contractCode?: string;
  amount: number;
  method: 'Chuyển khoản Ngân hàng' | 'Tiền mặt';
  note: string;
  approvedBy: string;
  status: 'APPROVED' | 'PAID' | 'PENDING' | 'REJECTED';
  rejectReason?: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  updatedAt: string;
  /** Định khoản Nợ/Có theo Thông tư 200. Phiếu thu cùng nằm ở erp_finance_entries. */
  entryCode?: string;
  debitAccount?: string;
  creditAccount?: string;
  bankAccountId?: string;
  currency?: 'VND' | 'USD';
  exchangeRate?: number;
  originalAmount?: number;
  /** Ngày chứng từ YYYY-MM-DD để lọc sổ theo kỳ. */
  entryDate?: string;
  voucherKind?: 'PHIEU_THU' | 'PHIEU_CHI' | 'BANK_CATALOGUE';
  kind?: string;
  bankAccounts?: Array<{
    id: string;
    bank: BankName;
    accountNumber: string;
    currency: 'VND' | 'USD';
    ledgerAccount: '1121' | '1122';
    openingBalance: number;
    openingDate: string;
    entity: 'MIG' | 'MVN' | 'MSG';
  }>;
}

export interface ERPTask {
  id: string;
  code: string;
  title: string;
  projectCode: string;
  projectName: string;
  assignee: string;
  department: string;
  dueDate: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
  progress: number;
  updatedAt: string;
}

export interface ERPEmployee {
  id: string;
  code: string;
  fullName: string;
  degree: 'Tiến sĩ' | 'Thạc sĩ' | 'Kỹ sư' | 'Cử nhân' | 'Chuyên viên / KTV';
  position: string;
  department: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  phone: string;
  email: string;
  joinDate: string;
  skills: string[];
  status: 'ACTIVE' | 'ON_LEAVE' | 'PENDING_APPROVAL' | 'REJECTED';
  updatedAt: string;
  /** Mã erp_users. Chỉ Phòng Nhân sự hoặc quản trị tối cao được đổi. */
  profileId?: string;
  /** Nam / Nữ / Khác. Người lao động được tự sửa. */
  gender?: '' | 'Nam' | 'Nữ' | 'Khác';
  /** Mặc định "Việt Nam" khi tạo mới. */
  nationality?: string;
  /** Trình độ chuyên môn kỹ thuật (văn bản tự do trên sổ). */
  qualification?: string;
  /** Bậc trình độ kỹ năng nghề. */
  skillLevel?: string;
  /**
   * Kiêm nhiệm / điều chuyển / biệt phái sang đơn vị khác (utils/personnelSecondment.ts).
   * Không đổi hợp đồng lao động hay lương. Chỉ Hành chính – Nhân sự, Ban TGĐ, quản trị được sửa.
   */
  secondments?: Array<Record<string, unknown>>;
}

export interface AssetAssignmentRecord {
  id: string;
  handoverCode: string;
  date: string;
  fromPerson: string;
  toPerson: string;
  toPosition: string;
  toDepartment: string;
  /** Phòng đang giữ trước khi thu hồi hoặc điều chuyển. */
  fromDepartment?: string;
  location: string;
  /** Phòng hoặc chỗ đặt sau khi bàn giao. */
  room?: string;
  condition: string;
  purpose: string;
  /** Thiếu trường: biên bản cấp phát / bàn giao cũ. */
  movementKind?: 'CAP_PHAT' | 'THU_HOI' | 'DIEU_CHUYEN';
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  giverSignature?: DigitalSignatureInfo;
  receiverSignature?: DigitalSignatureInfo;
}

export interface ERPAsset {
  id: string;
  assetCode: string;
  name: string;
  category:
    | 'Thiết bị Đo kiểm R&D'
    | 'Dây chuyền Máy SMT / FA'
    | 'Khuôn mẫu & Đồ gá Jig'
    | 'Máy trạm & Hạ tầng CNTT'
    | 'Đồ dùng văn phòng'
    | 'Nội thất'
    | 'Thiết bị CNTT'
    | 'Phương tiện'
    | 'Công cụ dụng cụ';
  department: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  serialNumber: string;
  model: string;
  value: number;
  purchaseDate: string;
  warrantyUntil: string;
  calibrationDate?: string;
  status: 'IN_USE' | 'AVAILABLE' | 'MAINTENANCE' | 'CALIBRATING' | 'BROKEN' | 'LIQUIDATED';
  holderName: string;
  holderPosition: string;
  holderDept: string;
  location: string;
  /** Nhà cung cấp. Thẻ kỹ thuật cũ có thể không có. */
  supplier?: string;
  /** Phòng sử dụng, hẹp hơn vị trí đặt. */
  room?: string;
  /** Tình trạng mô tả ngắn, ngoài mã status. */
  conditionNote?: string;
  /** Xe, máy chiếu và tài sản dùng chung thì ghi nhật ký sử dụng. */
  shared?: boolean;
  /** Đề xuất mua sắm đã sinh ra thẻ này. */
  purchaseRequestId?: string;
  specsSummary: string;
  verifyToken?: string;
  assignmentHistory: AssetAssignmentRecord[];
  updatedAt: string;
}

export type SigningDocumentType =
  | 'quote'
  | 'contract'
  | 'acceptance'
  | 'handover'
  | 'paymentRequest'
  | 'liquidation';

export type ERPUserRole = 'SUPREME_ADMIN' | 'DEPT_HEAD' | 'STAFF';

export type ERPDepartmentCode =
  | 'BAN_TONG_GIAM_DOC'
  | 'PHONG_KINH_DOANH'
  | 'KHOI_RD_CONG_NGHE'
  | 'PHONG_TAI_CHINH_KE_TOAN'
  | 'KHOI_SAN_XUAT_MES'
  | 'PHONG_MUA_HANG_KHO'
  | 'PHONG_QA_QC'
  | 'PHONG_HANH_CHINH_NHAN_SU'
  | 'PHONG_CSKH_BAO_HANH'
  /** Trung tâm Nghiên cứu phát triển sản phẩm (MIG, khối Phó TGĐ 3). */
  | 'TT_NC_PTSP';

export interface ERPUserAccount {
  id: string;
  email: string;
  username?: string;
  alternateEmails?: string[];
  fullName: string;
  title: string;
  phone?: string;
  departmentCode: ERPDepartmentCode;
  departmentName: string;
  role: ERPUserRole;
  /** Chức danh trong phòng tài chính. Thiếu trường = Kế toán viên. */
  financeDuty?: 'KE_TOAN_VIEN' | 'KE_TOAN_TRUONG';
  entity: 'ALL' | 'MIG' | 'MVN' | 'MSG';
  status: 'ACTIVE' | 'PENDING' | 'LOCKED' | 'DELETED';
  customSubsystems?: string[];
  avatarUrl?: string;
  lastLoginAt?: string;
  loginCount?: number;
  notes?: string;
  accountKind?: 'STAFF' | 'CUSTOMER';
  /** true: chặn ứng dụng cho đến khi nhân sự tự đổi mật khẩu và tắt cờ này. */
  mustChangePassword?: boolean;
  /**
   * Phòng kiêm nhiệm có quyền thao tác: { mã phòng: hạn (ms) }. Chỉ máy chủ ghi (functions/src/extraDepartments.ts),
   * rules chặn mọi lần ghi từ ứng dụng. Xem src/utils/extraDepartments.ts.
   */
  extraDeptUntil?: Record<string, number>;
  /** Phòng kiêm nhiệm có quyền trưởng phòng: { mã phòng: hạn (ms) }. Chỉ máy chủ ghi. */
  extraDeptHeadUntil?: Record<string, number>;
  updatedAt: string;
}

export interface ERPDepartmentPermission {
  id: string;
  deptCode: ERPDepartmentCode;
  deptName: string;
  leadName: string;
  description: string;
  allowedSubsystems: string[];
  canView: boolean;
  canCreateEdit: boolean;
  canApprove: boolean;
  canSignSeal: boolean;
  canExportPrint: boolean;
  updatedAt: string;
}

export interface ERPLoginLog {
  id: string;
  email: string;
  fullName: string;
  role: ERPUserRole;
  departmentName: string;
  authMethod: string;
  timestamp: string;
  status: 'SUCCESS' | 'PENDING_APPROVAL' | 'BLOCKED';
  /** Có khi khách cổng tự ghi nhật ký: phải trùng auth.uid. Nhân sự cũng ghi uid để đọc lại dòng của mình. */
  uid?: string;
  /** Pháp nhân. Thiếu trường: get coi là MIG; list theo entity không trả bản ghi này. */
  entity?: 'MIG' | 'MVN' | 'MSG';
  /** Hồ sơ erp_customers mà email khách được xem. */
  customerId?: string;
}

export type OrderType =
  | 'SAN_PHAM_CU'
  | 'SAN_PHAM_MOI'
  | 'NGHIEN_CUU_PHAT_TRIEN'
  | 'GIA_CONG_MOI'
  | 'GIA_CONG_CU'
  | 'DON_PHAT_TRIEN';

/** Loại hình hợp đồng theo mô hình kinh doanh. Khác `OrderType` (đơn cũ, mới, gia công). */
export type ContractModel =
  | 'SAN_XUAT_ON_DINH'
  | 'PROTO_HANG_MAU'
  | 'THIET_KE_THEO_DAC_TA'
  | 'SAN_PHAM_TU_PHAT_TRIEN'
  | 'HOP_TAC_SAN_PHAM'
  | 'GIAI_PHAP_DE_TAI';

export type ContractDesignPhase = 'PHAT_TRIEN' | 'CHOT_THIET_KE' | 'SAN_XUAT';

/** Một đợt đặt hàng trong hợp đồng khung. */
export interface ContractCallOff {
  id: string;
  poCode: string;
  description: string;
  quantity: number;
  unitPriceVnd: number;
  deliveryDate: string;
  createdAt: string;
  createdByUid: string;
  /** Hợp đồng sản phẩm tự phát triển: mã sản phẩm đã duyệt phân phối (trùng mã thành phẩm trong kho). */
  productCode?: string;
  /** Phiếu chuyển giao sản phẩm sang Chi nhánh 1 đã chốt (erp_ecn). */
  handoverId?: string;
  /** Giá sàn lúc thêm đợt và nơi lấy giá (kế hoạch kinh doanh đã duyệt hoặc bảng giá KD04). */
  floorPriceVnd?: number;
  floorSource?: string;
  /** Bắt buộc khi đơn giá thấp hơn giá sàn. */
  priceReason?: string;
}

/** Hợp đồng hợp tác làm sản phẩm: bên nào làm phần nào và tiền chia ra sao. */
export interface ContractCollabItem {
  id: string;
  owner: 'CONG_TY' | 'DOI_TAC';
  scope: string;
  status: 'CHO_GIAO' | 'DA_NHAN';
  createdAt: string;
  createdByUid: string;
  receivedAt?: string;
  receivedByUid?: string;
  /** Bản hiển thị do máy chủ ghi cùng partnerReceipts; cổng lập lô chỉ tin partnerReceipts. */
  receivedQty?: number;
}

/** Biên nhận hàng đối tác cấp, chỉ hàm máy chủ confirmPartnerGoods ghi (rules chặn trình duyệt). */
export interface ContractPartnerReceipt {
  itemId: string;
  scope: string;
  qty: number;
  unit: string;
  note: string;
  by: string;
  byUid: string;
  at: string;
  /** Phiếu nhập kho (erp_stock) đã lập ở phân hệ Kho, nếu có. */
  stockVoucherId: string;
  stockVoucherCode: string;
}

export interface ContractCollaboration {
  sharingMethod: 'MOI_BEN_BAN_PHAN_MINH' | 'CHIA_LOI_NHUAN';
  /** Phần lợi nhuận của công ty, tính theo %. Chỉ dùng với CHIA_LOI_NHUAN. */
  companySharePercent: number;
  items: ContractCollabItem[];
}

/** Mốc của hợp đồng giải pháp, đề tài khoa học. */
export interface ContractResearchMilestone {
  id: string;
  title: string;
  deliverable: string;
  budgetVnd: number;
  dueDate: string;
  status: 'DANG_LAM' | 'DA_NGHIEM_THU';
  createdAt: string;
  createdByUid: string;
  acceptedAt?: string;
  acceptedByUid?: string;
  /** Nhận xét tiến độ / kết quả của mốc (Ban Công nghệ, Kinh doanh). */
  reviewNote?: string;
  /** Bằng chứng: đường link tài liệu, ảnh, biên bản (Drive, tài liệu kỹ thuật...). */
  evidenceLinks?: string[];
  reviewedAt?: string;
  reviewedByUid?: string;
}

export type FeasibilityStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export type SalesApprovalKind = 'FEASIBILITY' | 'PRICE_SHEET' | 'EXECUTION_PLAN';

export type SalesApprovalRoute = 'TRUONG_PHONG_KD' | 'BAN_TONG_GIAM_DOC';

export type ExecutionPlanStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';

export interface PriceCostLine {
  id: string;
  description: string;
  quantity: number;
  costUnit: number;
  sellUnit: number;
  /** Giá vốn lấy từ báo giá đầu vào này (SupplierInputQuote.id). Không có: gõ tay. */
  supplierQuoteId?: string;
  /** Tên nhà cung cấp lúc chọn, để tờ trình đọc được mà không cần mở cơ hội. */
  supplierName?: string;
}

/** Mô hình hợp tác trao đổi với khách ở bước I (thiết kế theo yêu cầu, sản phẩm có sẵn, ...). */
export type CooperationModel =
  | 'SAN_PHAM_CO_SAN'
  | 'SAN_XUAT_THEO_THIET_KE_KHACH'
  | 'LAM_MAU'
  | 'THIET_KE_THEO_YEU_CAU'
  | 'HOP_TAC_PHAT_TRIEN'
  | 'DE_TAI_GIAI_PHAP';

export interface ProjectProfile {
  /** Yêu cầu, mong muốn của khách: tính năng, yêu cầu kỹ thuật đặc biệt. */
  requirements: string;
  expectedQuantity: number;
  /** Giá mục tiêu (target price) trên một đơn vị, đồng. 0: khách chưa đưa. */
  targetUnitPriceVnd: number;
  /** Thời hạn khách mong muốn, yyyy-mm-dd. */
  desiredDeadline: string;
  cooperationModel: CooperationModel | '';
  /** Mô hình hợp đồng gợi ý theo loại đơn và mô hình hợp tác. */
  suggestedContractModel?: ContractModel | '';
  /** Phân tích thị trường, tiềm năng sản phẩm (không bắt buộc). */
  marketNote?: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** Nhà cung cấp (erp_suppliers). */
export interface ERPSupplier {
  id: string;
  code?: string;
  name: string;
  /** Mặt hàng cung cấp, ghi ngắn. */
  items: string;
  /** Người liên hệ, điện thoại, email. */
  contact: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  createdBy?: string;
  updatedAt: string;
}

export interface SupplierQuoteFile {
  path: string;
  name: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  uploadedByUid: string;
}

/** Một dòng báo giá đầu vào: NCC – mặt hàng – đơn giá – leadtime – tệp báo giá. */
export interface SupplierInputQuote {
  id: string;
  supplierId?: string;
  supplierName: string;
  item: string;
  quantity: number;
  unitPriceVnd: number;
  leadTimeDays: number;
  validUntil?: string;
  note?: string;
  file?: SupplierQuoteFile | null;
  createdAt: string;
  createdBy?: string;
}

/** Một vòng khách đề nghị chỉnh giá. */
export interface QuoteNegotiationRound {
  round: number;
  requestedAt: string;
  requestedBy: string;
  customerRequest: string;
  /** Tổng tiền (gồm VAT) khách đề nghị. 0: khách không nêu số. */
  customerTargetTotal?: number;
  /** Tổng tiền báo giá lúc khách đề nghị. */
  previousTotal: number;
  /** Kết quả: REVISED = sửa giá trình lại, KEPT = khách giữ giá cũ. */
  outcome?: 'REVISED' | 'KEPT';
  revisedTotal?: number;
  closedAt?: string;
  closedBy?: string;
}

export interface PlanMilestone {
  id: string;
  title: string;
  owner: string;
  startDate: string;
  dueDate: string;
  /** Kế hoạch sản xuất (MVN): số lượng cần làm trong mốc. Xem utils/productionPlan.ts. */
  plannedQty?: number;
  /** Công suất chuyền (sản phẩm / ngày làm việc). */
  capacityPerDay?: number;
  /** Số người cần cho mốc. */
  headcount?: number;
  /** Thiết bị, chuyền dùng cho mốc. */
  equipment?: string;
  /** Mẫu kế hoạch đơn R&D: giai đoạn của mốc (THIET_KE, MAU, THU_NGHIEM, HOAN_THIEN, CHUYEN_GIAO). */
  phase?: string;
}

export interface SalesApprovalSettings {
  id: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  kind: 'SALES_APPROVAL';
  amountThresholdVnd: number;
  slaWorkingDays: number;
  updatedAt: string;
  updatedBy?: string;
}

export interface ExecutionPlan {
  id: string;
  code: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  title: string;
  planKind: 'THUC_HIEN' | 'SAN_XUAT';
  /** Kế hoạch sản xuất: số người có thể bố trí cùng lúc (để cảnh báo quá tải nhân lực). */
  availableHeadcount?: number;
  opportunityId?: string;
  contractId?: string;
  contractCode?: string;
  projectCode?: string;
  milestones: PlanMilestone[];
  status: ExecutionPlanStatus;
  approvalId?: string;
  routeTo?: SalesApprovalRoute;
  amountVnd?: number;
  orderType?: OrderType;
  requesterUid?: string;
  createdByUid?: string;
  rejectReason?: string;
  /** Lưu đồ V10.03 bước V: khách đã đồng ý tiến độ (Kinh doanh ghi trước khi trình). */
  customerAgreement?: PlanCustomerAgreement | null;
  /** Tổng dự toán chi phí lấy từ tờ trình giá đã duyệt của hợp đồng. */
  costEstimate?: PlanCostEstimate | null;
  /** Leadtime Kinh doanh thu thập từ Mua hàng, Công nghệ, nhà cung cấp (ngày). */
  leadtimes?: PlanLeadtimes | null;
  updatedAt: string;
}

export interface PlanCustomerAgreement {
  /** Ngày khách đồng ý, YYYY-MM-DD. */
  agreedOn: string;
  /** Cách khách xác nhận, ghi chú. */
  note: string;
  /** Bằng chứng: số email, biên bản, đường link tài liệu. */
  evidence: string;
  by: string;
  byUid: string;
  at: string;
}

export interface PlanCostEstimate {
  costVnd: number;
  sellingVnd: number;
  /** Mã tờ trình giá làm nguồn. */
  sheetId: string;
}

export interface PlanLeadtimes {
  purchaseDays: number;
  techDays: number;
  supplierDays: number;
  note: string;
}

export interface ERPApprovalRequest {
  id: string;
  title: string;
  dept: string;
  requester: string;
  requesterUid?: string;
  createdByUid?: string;
  /** Pháp nhân. Thiếu trường: get coi là MIG; list theo entity không trả bản ghi này. */
  entity?: 'MIG' | 'MVN' | 'MSG';
  status: 'Chờ phê duyệt' | 'Đã phê duyệt' | 'Từ chối';
  rejectReason?: string;
  approvedBy?: string;
  approvedByUid?: string;
  /** Pháp nhân của người duyệt. ALL hoặc Ban TGĐ được duyệt hộ pháp nhân khác. */
  approverEntity?: string;
  approverDept?: string;
  approvedAt?: string;
  createdAt: string;
  sourceType?: string;
  sourceId?: string;
  moduleCode?: string;
  /** PURCHASE hoặc DISPOSAL khi tờ trình thuộc vòng đời tài sản văn phòng. */
  officeKind?: string;
  /** UID người vừa chốt tờ trình. Hồ sơ văn phòng chỉ nhận kết quả từ đúng người này. */
  decidedByUid?: string;
  /** Người được duyệt phiên bản tài liệu. Chỉ phiếu kiểm soát tài liệu. */
  approverUids?: string[];
  kind?: SalesApprovalKind;
  amountVnd?: number;
  orderType?: OrderType;
  routeTo?: SalesApprovalRoute;
  dueAt?: string;
  decisionComment?: string;
  reworkCount?: number;
  brief?: string;
  priceLines?: PriceCostLine[];
  marginPercent?: number;
  costTotal?: number;
  sellingTotal?: number;
  milestones?: PlanMilestone[];
  /** Tờ trình giá: Phòng Tài chính - Kế toán xác nhận giá bán trước khi Ban TGĐ duyệt (lưu đồ V10.03). */
  financeConfirm?: PriceFinanceConfirm | null;
  /** Duyệt nhận làm đơn R&D: Trưởng phòng KD (hoặc Ban TGĐ ghi thay) đánh giá khả thi/rủi ro trước Ban TGĐ. */
  headReview?: FeasibilityHeadReview | null;
  /** Duyệt nhận làm đơn: bản chụp hồ sơ dự án lúc trình (lưu đồ bước I). */
  projectProfile?: ProjectProfile;
  /** Đơn chấm công / nghỉ phép / làm thêm: bước quản lý trực tiếp rồi Hành chính – Nhân sự. */
  attStep?: 'QUAN_LY' | 'HCNS';
  deptCode?: string;
  managerUid?: string;
  /** Dòng hàng khách thấy, khóa cùng phiếu giá khi phát hành báo giá. */
  quoteItems?: QuoteLineItem[];
  updatedAt: string;
}

export interface PriceFinanceConfirm {
  by: string;
  byUid: string;
  at: string;
  note: string;
}

export interface FeasibilityHeadReview {
  by: string;
  byUid: string;
  at: string;
  /** true: đồng ý, phiếu chờ Ban TGĐ duyệt. false: không đồng ý, Kinh doanh sửa và trình lại. */
  agree: boolean;
  /** Nhận xét khả thi và rủi ro. */
  note: string;
  /** Tư cách người ghi: Trưởng phòng KD, hoặc Ban TGĐ ghi thay. */
  role: 'TRUONG_PHONG_KD' | 'BAN_TGD';
}

export interface ERPCmsPost {
  id: string;
  title: string;
  cat: string;
  status: 'Đã xuất bản' | 'Bản nháp' | 'Chờ duyệt' | 'PUBLISHED';
  date: string;
  summary?: string;
  updatedAt: string;
}

