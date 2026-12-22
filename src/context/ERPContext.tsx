import { onIdTokenChanged } from 'firebase/auth';
import { officeAssetExtraSubsystems } from '../utils/officeAssetAccess';
import { extraDeptSubsystems } from '../utils/extraDepartments';
import { projectTasks } from '../utils/assignedTask';
import { branch1ExtraSubsystems } from '../utils/branch1';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { isOperatingExpense } from '../accounting/posting';
import { flushSync } from 'react-dom';
import { doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { postContractReceipt, type ReceiptPostingInput } from '../lib/receiptPostingApi';
import { contractOfReceipt, postsReceiptOnServer, seenReceipt } from '../utils/receiptPosting';
import { canConfirmCash, canDecideApprovalItem, canEditSalesThreshold, canReadAllCommissions, canReadPayroll, listEntityScope, approvalListEquals, auditLogListEquals, loginLogListEquals } from '../utils/dutyRoles';
import { headReviewBlocksApproval } from '../utils/rdHeadReview';
import { commitFromApproval } from '../lib/attendanceApi';
import { kd04PriceEdits } from '../utils/kd04PricePolicy';
import { isSalesProcessKind } from '../utils/salesProcess';
import { quoteMayPublish } from '../utils/quoteIssue';
import { bomLineIssues } from '../utils/projectBom';
import { appendHistory } from '../utils/qualityLifecycle';
import {
  ERPCustomer,
  ERPLead,
  ERPQuote,
  ERPContract,
  ERPPayment,
  ERPExpense,
  ERPTask,
  ERPEmployee,
  ERPAsset,
  SigningDocumentType,
  ERPUserAccount,
  ERPDepartmentPermission,
  ERPLoginLog,
  ERPSalesActivity,
  ERPPricePolicy,
  ERPSiteSurvey,
  ERPDeploymentHandover,
  ERPCustomerCareRecord,
  ERPSalesTarget,
  ERPCommissionRecord,
  ERPWarrantyTicket,
  ERPMaintenanceSchedule,
  ERPAuditLog,
  ERPApprovalRequest,
  ERPCmsPost,
  SalesApprovalSettings,
  ExecutionPlan
} from '../types/erp';
import {
  INITIAL_CUSTOMERS,
  INITIAL_LEADS,
  INITIAL_QUOTES,
  INITIAL_CONTRACTS,
  INITIAL_PAYMENTS,
  INITIAL_EXPENSES,
  INITIAL_TASKS,
  INITIAL_EMPLOYEES,
  INITIAL_ASSETS
} from '../data/erpSeedData';
import {
  INITIAL_SALES_ACTIVITIES,
  INITIAL_PRICE_POLICIES,
  INITIAL_SURVEYS,
  INITIAL_DEPLOYMENT_HANDOVERS,
  INITIAL_CUSTOMER_CARE,
  INITIAL_SALES_TARGETS,
  INITIAL_COMMISSIONS,
  INITIAL_WARRANTY_TICKETS,
  INITIAL_MAINTENANCE_SCHEDULES,
  INITIAL_AUDIT_LOGS
} from '../data/salesLifecycleSeedData';
import {
  INITIAL_USERS,
  INITIAL_DEPT_PERMISSIONS,
  INITIAL_LOGIN_LOGS,
  INITIAL_APPROVALS,
  INITIAL_CMS_POSTS,
  ALL_SUBSYSTEM_CODES
} from '../data/rbacSeedData';
import { defaultContractPeriod, quarterLabel, vietnamDate, vietnamYear } from '../utils/vietnamYear';
import { contractCodeFromQuote } from '../utils/contractNumber';
import { claimReceiptCode } from '../lib/receiptClaim';
import { emulatorLoginEnabled, provisionEmulatorLogin } from '../lib/provisionLogin';
import { buildPortalAccount, findPortalCustomerByEmail } from '../lib/portalCustomer';
import { BLOCKED_STAFF_MESSAGE, messageForDisabledAuth, UNREADABLE_STAFF_MESSAGE } from '../lib/staffProfile';
import { resolveSignedInStaffProfile } from '../lib/staffSession';
import { generateAutoSignatureDataUrl } from '../config/company';
import { hasWrongRepresentative, mayAutoSignFor } from '../utils/companyRepresentative';
import { viewerEmailsForCustomer, viewerEmailsFromSources } from '../utils/portalAccess';
import { buildApprovalRequest, isUnlinkedSeedApproval } from '../utils/approvals';
import { applyHandoverDecision, handoverApprovalIssue } from '../utils/assetHandoverApproval';
import { isHeldSubsystem } from '../config/heldSubsystems';
import { statusAfterApproval, type HrDoc } from '../utils/hrOffice';
import { readHrDoc, saveHrDoc } from '../lib/hrOfficeApi';
import { issueDecisionPay } from '../utils/hrDecisionPay';
import { OFFICE_COLLECTION, officePatchAfterDecision } from '../utils/officeRegister';
import { decideDocApproval as decideDocRevisionApproval } from '../lib/docControlApi';
import { syncOfficeFromApproval } from '../lib/officeAdminApi';
import { writeAssetOfficeDocs } from '../lib/assetOfficeWriteApi';
import { planContractIssue } from '../utils/contractGates';
import { CONTRACT_TERMS_SIGNED_NOTE, prepareContractWrite } from '../utils/contractApprovalLock';
import { sendContractKickoff } from '../lib/contractKickoffSend';
// Office approvals write status back onto erp_office_admin after Mục 19 decides.
import {
  auth,
  db,
  onAuthStateChanged,
  subscribeErpCollection,
  subscribePublishedCmsPosts,
  saveErpDocument,
  saveChartCatalogueDocument,
  updateErpDocumentFields,
  saveAuditLog,
  saveErpDocumentsBatch,
  commitErpWrites,
  deleteErpDocument,
  sanitizeErpPayload,
  sanitizeDocId,
  generateCryptoSignToken,
  saveSigningCapabilityToken,
  saveSigningSecretOnly,
  fetchErpDocumentById,
  SigningSecretRecord,
  signInWithGooglePopup,
  signInWithEmailPassword,
  triggerPasswordResetEmail,
  signOutFirebase
} from '../lib/firebase';

export interface ActiveSigningTarget {
  type: SigningDocumentType;
  docId: string;
  subId?: string;
  token?: string;
}

/** Mã phiếu thu đã lưu, và câu báo khi phiếu còn chờ vì máy chủ chưa cộng được tiền vào hợp đồng. */
export interface SavedPayment {
  code: string;
  warning?: string;
}

interface ERPContextValue {
  customers: ERPCustomer[];
  leads: ERPLead[];
  quotes: ERPQuote[];
  contracts: ERPContract[];
  payments: ERPPayment[];
  /** Phiếu chi vận hành. Không gồm định khoản phiếu thu hay danh mục ngân hàng. */
  expenses: ERPExpense[];
  /** Mọi chứng từ erp_finance_entries, kể cả sổ tiền gửi. */
  financeEntries: ERPExpense[];
  /** Đã nhận snapshot erp_finance_entries. Trước đó danh sách còn là dữ liệu mẫu. */
  financeLedgerReady: boolean;
  /** Snapshot lỗi. Không mở danh mục để tránh ghi đè khi sổ chưa về. */
  financeLedgerFailed: boolean;
  tasks: ERPTask[];
  employees: ERPEmployee[];
  assets: ERPAsset[];
  userAccounts: ERPUserAccount[];
  deptPermissions: ERPDepartmentPermission[];
  loginLogs: ERPLoginLog[];
  approvals: ERPApprovalRequest[];
  salesSettings: SalesApprovalSettings[];
  executionPlans: ExecutionPlan[];
  cmsPosts: ERPCmsPost[];

  // Extended KD01 - KD11 Collections
  salesActivities: ERPSalesActivity[];
  pricePolicies: ERPPricePolicy[];
  siteSurveys: ERPSiteSurvey[];
  surveys: ERPSiteSurvey[];
  deploymentHandovers: ERPDeploymentHandover[];
  customerCareRecords: ERPCustomerCareRecord[];
  salesTargets: ERPSalesTarget[];
  commissions: ERPCommissionRecord[];
  warrantyTickets: ERPWarrantyTicket[];
  maintenanceSchedules: ERPMaintenanceSchedule[];
  auditLogs: ERPAuditLog[];

  isSynced: boolean;
  isFirestoreReady: boolean;
  /**
   * null = chưa kiểm tra; false = đăng nhập Firebase thành công nhưng tài khoản chưa được
   * liên kết hồ sơ erp_users (firestore.rules sẽ từ chối dữ liệu nội bộ)
   */
  isProfileLinked: boolean | null;

  // Auth & RBAC State
  currentUser: ERPUserAccount | null;
  isSupremeAdmin: boolean;
  allowedSubsystems: string[];
  canAccessSubsystem: (code: string) => boolean;
  canCreateEdit: boolean;
  canApprove: boolean;
  canSignSeal: boolean;
  canExportPrint: boolean;
  canDeleteRecord: boolean;
  canConfirmAccountingCash: boolean;
  canApproveDiscountOrContract: boolean;
  canViewCostAndProfit: boolean;
  canEditListPrice: boolean;
  canEditCostPrice: boolean;
  canEditDiscountCap: boolean;
  canViewCommission: boolean;
  canSelectAllEntities: boolean;
  loginWithCredentials: (usernameOrEmail: string, passwordInput: string) => Promise<ERPUserAccount>;
  loginWithGoogle: () => Promise<ERPUserAccount>;
  loginWithEmailQuick: (email: string, passwordInput?: string) => Promise<ERPUserAccount>;
  sendPasswordReset: (email: string) => Promise<void>;
  logoutUser: () => Promise<void>;
  notePasswordChanged: (profileId: string) => void;

  // CRUD & Business Actions
  upsertCustomer: (customer: ERPCustomer) => Promise<void>;
  upsertLead: (lead: ERPLead) => Promise<void>;
  upsertQuote: (quote: ERPQuote) => Promise<void>;
  convertQuoteToContract: (quote: ERPQuote) => Promise<{ contract: ERPContract; alreadyExisted: boolean }>;
  upsertContract: (contract: ERPContract) => Promise<void>;
  addPayment: (payment: ERPPayment) => Promise<SavedPayment>;
  upsertPayment: (payment: ERPPayment) => Promise<SavedPayment>;
  confirmPaymentByAccounting: (
    paymentOrId: string | ERPPayment,
    invoice?: string | { invoiceNumber?: string; invoiceDate?: string }
  ) => Promise<boolean>;
  savePaymentInvoice: (
    paymentOrId: string | ERPPayment,
    invoice: { invoiceNumber?: string; invoiceDate?: string }
  ) => Promise<void>;
  addExpense: (expense: ERPExpense) => Promise<void>;
  upsertFinanceEntry: (entry: { id: string } & Record<string, unknown>, expectedUpdatedAt?: string) => Promise<void>;
  upsertTask: (task: ERPTask) => Promise<void>;
  upsertEmployee: (employee: ERPEmployee) => Promise<void>;
  upsertAsset: (asset: ERPAsset) => Promise<void>;
  upsertUserAccount: (user: ERPUserAccount) => Promise<void>;
  upsertDeptPermission: (perm: ERPDepartmentPermission) => Promise<void>;
  addLoginLog: (log: ERPLoginLog) => Promise<void>;
  upsertApproval: (item: ERPApprovalRequest) => Promise<void>;
  upsertSalesSettings: (item: SalesApprovalSettings) => Promise<void>;
  upsertExecutionPlan: (item: ExecutionPlan) => Promise<void>;
  decideApproval: (id: string, decision: 'Đã phê duyệt' | 'Từ chối', reason?: string) => Promise<void>;
  rejectPaymentByAccounting: (paymentOrId: string | ERPPayment, reason: string) => Promise<void>;
  upsertCmsPost: (post: ERPCmsPost) => Promise<void>;
  deleteCmsPost: (id: string) => Promise<void>;
  deleteDocById: (collectionName: string, id: string) => Promise<void>;

  // Extended KD01 - KD11 Upsert & Audit Helpers
  upsertSalesActivity: (item: ERPSalesActivity) => Promise<void>;
  upsertPricePolicy: (item: ERPPricePolicy) => Promise<void>;
  deletePricePolicy: (id: string) => Promise<void>;
  upsertSiteSurvey: (item: ERPSiteSurvey) => Promise<void>;
  upsertSurvey: (item: ERPSiteSurvey) => Promise<void>;
  upsertDeploymentHandover: (item: ERPDeploymentHandover) => Promise<void>;
  upsertCustomerCareRecord: (item: ERPCustomerCareRecord) => Promise<void>;
  upsertCustomerCare: (item: ERPCustomerCareRecord) => Promise<void>;
  upsertSalesTarget: (item: ERPSalesTarget) => Promise<void>;
  upsertCommissionRecord: (item: ERPCommissionRecord) => Promise<void>;
  upsertCommission: (item: ERPCommissionRecord) => Promise<void>;
  upsertWarrantyTicket: (item: ERPWarrantyTicket) => Promise<void>;
  upsertMaintenanceSchedule: (item: ERPMaintenanceSchedule) => Promise<void>;
  recordAuditLog: (params: {
    moduleCode?: string;
    subsystem?: string;
    actionType?: ERPAuditLog['actionType'];
    action?: string;
    targetId?: string;
    targetCode: string;
    summary: string;
    entity?: ERPAuditLog['entity'];
  }) => Promise<void>;

  // Online Signing Portal & Asset QR Verification Portal Navigation
  activeSigningTarget: ActiveSigningTarget | null;
  openOnlineSigning: (type: SigningDocumentType, docId: string, subId?: string, token?: string) => void;
  closeOnlineSigning: () => void;
  activeAssetVerifyId: string | null;
  openAssetVerification: (assetIdOrCode: string) => void;
  closeAssetVerification: () => void;
  openAssetQrVerify: (assetIdOrCode: string) => void;
  closeAssetQrVerify: () => void;
  getPublicSigningUrl: (type: SigningDocumentType, docId: string, subId?: string) => string;
  getPublicAssetQrUrl: (assetCode: string) => string;
}

const ERPContext = createContext<ERPContextValue | undefined>(undefined);

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 60 * 1000;

const inMemoryTokenByDocId = new Map<string, string>();

export function getOrGenerateDocToken(docId: string): string {
  const cleanId = sanitizeDocId(docId);
  const existing = inMemoryTokenByDocId.get(cleanId);
  if (existing) return existing;
  const fresh = generateCryptoSignToken();
  inMemoryTokenByDocId.set(cleanId, fresh);
  return fresh;
}

function normalizeCollectionItemInMemory<T>(colName: string, item: T): T {
  const raw = item as Record<string, unknown>;
  const copy: Record<string, unknown> = { ...raw };
  // Never keep plaintext password in memory
  delete copy.password;

  if (colName === 'erp_users') {
    const emailStr = typeof copy.email === 'string' ? copy.email.toLowerCase() : '';
    const matchedSeed = INITIAL_USERS.find(
      (su) => su.id === copy.id || su.email.toLowerCase() === emailStr
    );
    if (!copy.username) {
      copy.username = matchedSeed?.username || (emailStr ? emailStr.split('@')[0] : 'user');
    }
    if (!copy.roleCode) {
      copy.roleCode = typeof copy.role === 'string' ? copy.role : 'STAFF';
    }
    if (!copy.fullName && typeof copy.name === 'string') {
      copy.fullName = copy.name;
    }
  }
  if (colName === 'erp_quotes' || colName === 'erp_contracts') {
    if (typeof copy.signToken === 'string' && copy.signToken.length >= 16 && typeof copy.id === 'string') {
      inMemoryTokenByDocId.set(sanitizeDocId(copy.id), copy.signToken);
    }
    if (typeof copy.id === 'string') {
      copy.signToken = getOrGenerateDocToken(copy.id);
    }
  }
  if (colName === 'erp_customers' && !Array.isArray(copy.viewerEmails)) {
    copy.viewerEmails = viewerEmailsForCustomer({
      email: typeof copy.email === 'string' ? copy.email : '',
      contacts: Array.isArray(copy.contacts) ? (copy.contacts as Array<{ email?: string }>) : []
    });
  }
  if (colName === 'erp_contracts' || colName === 'erp_warranty_tickets') {
    const name = String(copy.partnerName || copy.customerName || '');
    const customerId = typeof copy.customerId === 'string' ? copy.customerId : '';
    const customer = INITIAL_CUSTOMERS.find((item) => item.id === customerId || item.name === name);
    const emails = viewerEmailsFromSources(
      Array.isArray(copy.viewerEmails) ? (copy.viewerEmails as unknown[]) : [],
      [copy.customerEmail, customer?.email]
    );
    if (emails.length > 0) {
      copy.viewerEmails = emails;
      if (!copy.customerEmail) copy.customerEmail = emails[0];
    }
  }
  if (colName === 'erp_assets') {
    if (typeof copy.verifyToken === 'string' && copy.verifyToken.length >= 16 && typeof copy.id === 'string') {
      inMemoryTokenByDocId.set(sanitizeDocId(copy.id), copy.verifyToken);
    }
    if (typeof copy.id === 'string') {
      copy.verifyToken = getOrGenerateDocToken(copy.id);
    }
  }
  return copy as T;
}

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [customers, setCustomers] = useState<ERPCustomer[]>(INITIAL_CUSTOMERS);
  const [leads, setLeads] = useState<ERPLead[]>(INITIAL_LEADS);
  const [quotes, setQuotes] = useState<ERPQuote[]>(() =>
    INITIAL_QUOTES.map((q) => normalizeCollectionItemInMemory('erp_quotes', q))
  );
  const [contracts, setContracts] = useState<ERPContract[]>(() =>
    INITIAL_CONTRACTS.map((c) => normalizeCollectionItemInMemory('erp_contracts', c))
  );
  const [payments, setPayments] = useState<ERPPayment[]>(INITIAL_PAYMENTS);
  const [financeEntries, setFinanceEntries] = useState<ERPExpense[]>(INITIAL_EXPENSES);
  const [financeLedgerReady, setFinanceLedgerReady] = useState(false);
  const [financeLedgerFailed, setFinanceLedgerFailed] = useState(false);
  const expenses = useMemo(
    () => financeEntries.filter((entry) => isOperatingExpense(entry)),
    [financeEntries]
  );
  const [tasks, setTasks] = useState<ERPTask[]>(INITIAL_TASKS);
  const [employees, setEmployees] = useState<ERPEmployee[]>(INITIAL_EMPLOYEES);
  const [assets, setAssets] = useState<ERPAsset[]>(() =>
    INITIAL_ASSETS.map((a) => normalizeCollectionItemInMemory('erp_assets', a))
  );
  const [userAccounts, setUserAccounts] = useState<ERPUserAccount[]>(INITIAL_USERS);
  const [deptPermissions, setDeptPermissions] = useState<ERPDepartmentPermission[]>(INITIAL_DEPT_PERMISSIONS);
  const [loginLogs, setLoginLogs] = useState<ERPLoginLog[]>(INITIAL_LOGIN_LOGS);
  const [approvals, setApprovals] = useState<ERPApprovalRequest[]>([]);
  const [salesSettings, setSalesSettings] = useState<SalesApprovalSettings[]>([]);
  const [executionPlans, setExecutionPlans] = useState<ExecutionPlan[]>([]);
  const [cmsPosts, setCmsPosts] = useState<ERPCmsPost[]>(INITIAL_CMS_POSTS);

  // Extended KD01 - KD11 State
  const [salesActivities, setSalesActivities] = useState<ERPSalesActivity[]>(INITIAL_SALES_ACTIVITIES);
  const [pricePolicies, setPricePolicies] = useState<ERPPricePolicy[]>(INITIAL_PRICE_POLICIES);
  const [siteSurveys, setSiteSurveys] = useState<ERPSiteSurvey[]>(INITIAL_SURVEYS);
  const [deploymentHandovers, setDeploymentHandovers] = useState<ERPDeploymentHandover[]>(INITIAL_DEPLOYMENT_HANDOVERS);
  const [customerCareRecords, setCustomerCareRecords] = useState<ERPCustomerCareRecord[]>(INITIAL_CUSTOMER_CARE);
  const [salesTargets, setSalesTargets] = useState<ERPSalesTarget[]>(INITIAL_SALES_TARGETS);
  const [commissions, setCommissions] = useState<ERPCommissionRecord[]>(INITIAL_COMMISSIONS);
  const [warrantyTickets, setWarrantyTickets] = useState<ERPWarrantyTicket[]>(INITIAL_WARRANTY_TICKETS);
  const [maintenanceSchedules, setMaintenanceSchedules] = useState<ERPMaintenanceSchedule[]>(INITIAL_MAINTENANCE_SCHEDULES);
  const [auditLogs, setAuditLogs] = useState<ERPAuditLog[]>(INITIAL_AUDIT_LOGS);
  const [signingSecrets, setSigningSecrets] = useState<SigningSecretRecord[]>([]);

  const [isSynced, setIsSynced] = useState(false);
  const [currentUser, setCurrentUser] = useState<ERPUserAccount | null>(null);

  const loginRateLimitRef = React.useRef<{ failedAttempts: number; lockedUntil: number }>({
    failedAttempts: 0,
    lockedUntil: 0
  });
  const passwordClearedIdsRef = React.useRef<Set<string>>(new Set());
  const withClearedPasswordFlag = (account: ERPUserAccount): ERPUserAccount =>
    passwordClearedIdsRef.current.has(account.id) ? { ...account, mustChangePassword: false } : account;
  const inFlightPaymentIdsRef = React.useRef<Set<string>>(new Set());

  const [activeSigningTarget, setActiveSigningTarget] = useState<ActiveSigningTarget | null>(null);
  const [activeAssetVerifyId, setActiveAssetVerifyId] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const quoteSignId = params.get('quoteSignId');
    const contractSignId = params.get('contractSignId');
    const acceptanceSignId = params.get('acceptanceSignId');
    const handoverSignId = params.get('handoverSignId');
    const paymentRequestSignId = params.get('paymentRequestSignId');
    const liquidationSignId = params.get('liquidationSignId');
    const subId = params.get('subId') || undefined;
    const token = params.get('token') || undefined;
    const assetVerify = params.get('assetVerify');

    if (quoteSignId) {
      setActiveSigningTarget({ type: 'quote', docId: quoteSignId, token });
    } else if (contractSignId) {
      setActiveSigningTarget({ type: 'contract', docId: contractSignId, token });
    } else if (acceptanceSignId) {
      setActiveSigningTarget({ type: 'acceptance', docId: acceptanceSignId, subId, token });
    } else if (handoverSignId) {
      setActiveSigningTarget({ type: 'handover', docId: handoverSignId, subId, token });
    } else if (paymentRequestSignId) {
      setActiveSigningTarget({ type: 'paymentRequest', docId: paymentRequestSignId, subId, token });
    } else if (liquidationSignId) {
      setActiveSigningTarget({ type: 'liquidation', docId: liquidationSignId, subId, token });
    } else if (assetVerify) {
      setActiveAssetVerifyId(assetVerify);
    }
  }, []);

  const resolveAccountByIdentifier = (
    input: string,
    accountsList: ERPUserAccount[] = userAccounts
  ): ERPUserAccount | undefined => {
    const clean = input.trim().toLowerCase();
    if (!clean) return undefined;
    const combined = [...accountsList, ...INITIAL_USERS];
    if (clean === 'admin' || clean === 'admin@mig.com.vn') {
      return (
        combined.find(
          (u) =>
            u.email.toLowerCase() === 'admin@mig.com.vn' ||
            u.role === 'SUPREME_ADMIN' ||
            u.id === 'usr-supreme-admin' ||
            u.id === 'usr-supreme-caoanh'
        ) || INITIAL_USERS[0]
      );
    }
    return combined.find(
      (u) =>
        u.email.toLowerCase() === clean ||
        (u.username && u.username.toLowerCase() === clean) ||
        u.alternateEmails?.some((alt) => alt.toLowerCase() === clean)
    );
  };

  // Real-time session sync with Firebase Auth state (Never write to /admins from client)
  useEffect(() => {
    let cancelled = false;
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser || !fbUser.email) {
        return;
      }
      const email = fbUser.email.trim().toLowerCase();
      try {
        const resolved = await resolveSignedInStaffProfile(fbUser.uid, email);
        if (cancelled || auth.currentUser?.uid !== fbUser.uid) return;
        if (resolved.kind === 'blocked') {
          setCurrentUser(null);
          await signOutFirebase().catch(() => {});
          return;
        }
        if (resolved.kind === 'active') {
          setCurrentUser(withClearedPasswordFlag(resolved.profile));
          return;
        }
      } catch (error) {
        console.warn('Không đối chiếu được hồ sơ nhân sự:', error);
        return;
      }
      if (cancelled || auth.currentUser?.uid !== fbUser.uid) return;
      const matched = resolveAccountByIdentifier(email, userAccounts);
      if (matched && matched.accountKind !== 'CUSTOMER' && matched.status === 'ACTIVE') {
        setCurrentUser(withClearedPasswordFlag(matched));
        return;
      }
      if (matched && (matched.status === 'LOCKED' || matched.status === 'DELETED')) {
        setCurrentUser(null);
        await signOutFirebase().catch(() => {});
        return;
      }
      if (!matched) {
        // Giữ phiên cổng khách hàng/đối tác khi tải lại trang
        const portalCustomer = await findPortalCustomerByEmail(email);
        if (portalCustomer && auth.currentUser?.uid === fbUser.uid) {
          setCurrentUser((prev) => prev ?? buildPortalAccount(portalCustomer, email));
        }
      }
    });
    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, [userAccounts]);

  // Kiểm tra tài khoản đã được cấp hồ sơ trên Firestore chưa (khớp isInternalStaff() trong firestore.rules)
  const [isProfileLinked, setIsProfileLinked] = useState<boolean | null>(null);
  const [tokenCanConfirmCash, setTokenCanConfirmCash] = useState(false);
  // Lần đăng nhập đầu, token còn claim passwordResetRequired nên rules từ chối mọi dữ liệu nội bộ.
  // Sau khi đổi mật khẩu, token mới không còn claim này: phải kiểm tra lại hồ sơ và nạp lại dữ liệu,
  // nếu không người dùng vẫn thấy cảnh báo "chưa được cấp hồ sơ" cho tới khi tải lại trang.
  const [tokenResetRequired, setTokenResetRequired] = useState<boolean | null>(null);
  useEffect(() => onIdTokenChanged(auth, async (fbUser) => {
    if (!fbUser) {
      setTokenResetRequired(null);
      return;
    }
    try {
      setTokenResetRequired((await fbUser.getIdTokenResult()).claims.passwordResetRequired === true);
    } catch {
      setTokenResetRequired(null);
    }
  }), []);
  useEffect(() => {
    let cancelled = false;
    const fbUser = auth.currentUser;
    if (!currentUser || !fbUser || currentUser.accountKind === 'CUSTOMER') {
      setIsProfileLinked(null);
      setTokenCanConfirmCash(false);
      return;
    }
    (async () => {
      try {
        const tokenResult = await fbUser.getIdTokenResult();
        if (!cancelled) {
          setTokenCanConfirmCash(tokenResult.claims.canConfirmAccountingCash === true);
        }
        if (tokenResult.claims.admin === true || tokenResult.claims.role === 'SUPREME_ADMIN') {
          if (!cancelled) setIsProfileLinked(true);
          return;
        }
        const email = (fbUser.email || '').trim().toLowerCase();
        // Chỉ mục lưu theo email thô (xem writeEmailIndex), không qua sanitizeDocId,
        // nên phải đọc trực tiếp thay vì dùng fetchErpDocumentById.
        const indexSnap = email ? await getDoc(doc(db, 'erp_user_by_email', email)) : null;
        const index = indexSnap?.exists() ? (indexSnap.data() as { profileId?: unknown }) : null;
        const profileId = typeof index?.profileId === 'string' ? index.profileId : '';
        if (profileId && (await getDoc(doc(db, 'erp_users', profileId))).exists()) {
          if (!cancelled) setIsProfileLinked(true);
          return;
        }
        const uidProfile = await getDoc(doc(db, 'erp_users', fbUser.uid));
        if (!cancelled) setIsProfileLinked(uidProfile.exists());
      } catch (error) {
        const code = (error as { code?: string }).code || '';
        const message = error instanceof Error ? error.message : String(error);
        const denied = code.includes('permission-denied') || message.toLowerCase().includes('permission');
        // Từ chối đọc erp_users nghĩa là tài khoản chưa được liên kết, không phải lỗi mạng.
        if (!cancelled) setIsProfileLinked(denied ? false : null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, tokenResetRequired]);

  // Revoke session immediately if account is locked remotely
  useEffect(() => {
    if (currentUser) {
      const updated = resolveAccountByIdentifier(currentUser.email, userAccounts);
      if (updated) {
        if (updated.status === 'LOCKED' || updated.status === 'DELETED') {
          setCurrentUser(null);
          signOutFirebase().catch(() => {});
          return;
        }
        setCurrentUser(withClearedPasswordFlag(updated));
      }
    }
  }, [userAccounts]);

  const seededFlagsRef = React.useRef<Record<string, boolean>>({});

  // Public CMS Posts subscription (khách chưa đăng nhập: chỉ bài đã xuất bản).
  // Khi đã đăng nhập, erp_cms_posts được đồng bộ đầy đủ qua syncCollection bên dưới.
  const isSignedInForCms = Boolean(currentUser);
  useEffect(() => {
    if (isSignedInForCms) return;
    const unsubCms = subscribePublishedCmsPosts<ERPCmsPost>((items) => {
      if (items.length > 0) {
        setCmsPosts(items);
      }
    });
    return () => unsubCms();
  }, [isSignedInForCms]);

  // Synchronize tokens from erp_signing_secrets into in-memory quotes/contracts/assets
  useEffect(() => {
    if (signingSecrets.length === 0) return;
    signingSecrets.forEach((sec) => {
      if (sec.docId && sec.token) {
        inMemoryTokenByDocId.set(sanitizeDocId(sec.docId), sec.token);
      }
    });
    setQuotes((prev) =>
      prev.map((q) => {
        const mapped = inMemoryTokenByDocId.get(sanitizeDocId(q.id));
        return mapped && mapped !== q.signToken ? { ...q, signToken: mapped } : q;
      })
    );
    setContracts((prev) =>
      prev.map((c) => {
        const mapped = inMemoryTokenByDocId.get(sanitizeDocId(c.id));
        return mapped && mapped !== c.signToken ? { ...c, signToken: mapped } : c;
      })
    );
    setAssets((prev) =>
      prev.map((a) => {
        const mapped = inMemoryTokenByDocId.get(sanitizeDocId(a.id));
        return mapped && mapped !== a.verifyToken ? { ...a, verifyToken: mapped } : a;
      })
    );
  }, [signingSecrets]);

  // Dynamic module signature: subscribe again only when a department's *effective*
  // grant list changes; using the entire deptPermissions array would loop on snapshots.
  // This also picks up per-user custom grants without restarting unrelated listeners.
  const activeDeptModuleSignature = JSON.stringify(
    deptPermissions.find((p) => p.deptCode === currentUser?.departmentCode)?.allowedSubsystems ?? []
  );
  const activeCustomModuleSignature = JSON.stringify(currentUser?.customSubsystems ?? []);

  // Authenticated ERP Subscriptions: ONLY subscribe to internal collections when currentUser is authenticated
  useEffect(() => {
    if (!currentUser || currentUser.status === 'LOCKED') {
      return;
    }
    // Tài khoản cổng khách hàng/đối tác không đọc được collection nội bộ (rules dùng
    // isInternalStaff); cổng tự truy vấn phần của mình theo viewerEmails trong PartnerPortal.
    // Không đồng bộ ở đây để tránh truy vấn bị từ chối và ghi dữ liệu mẫu vào hệ thống.
    if (currentUser.accountKind === 'CUSTOMER') {
      return;
    }
    setFinanceLedgerReady(false);
    setFinanceLedgerFailed(false);

    const isCurrentAdmin = currentUser.role === 'SUPREME_ADMIN';
    const currentDeptModules = deptPermissions.find((p) => p.deptCode === currentUser.departmentCode)?.allowedSubsystems ?? [];
    const rawModules = new Set([...(currentUser.customSubsystems ?? []), ...currentDeptModules]);
    const permitted = (code: string) => isCurrentAdmin || rawModules.has(code) ||
      (code === 'KD08' && rawModules.has('05_BAO_GIA_HOP_DONG'));

    const hydrateSigningSecrets = async (ids: string[]) => {
      const unique = Array.from(new Set(ids.map((id) => sanitizeDocId(id)).filter(Boolean))).slice(0, 200);
      const found: SigningSecretRecord[] = [];
      await Promise.all(
        unique.map(async (id) => {
          const sec = await fetchErpDocumentById<SigningSecretRecord>('erp_signing_secrets', id);
          if (sec?.token) {
            inMemoryTokenByDocId.set(id, sec.token);
            found.push(sec);
          }
        })
      );
      if (found.length > 0) {
        setSigningSecrets((prev) => {
          const map = new Map(prev.map((item) => [item.docId || item.id, item]));
          found.forEach((item) => map.set(item.docId || item.id, item));
          return Array.from(map.values());
        });
      }
    };

    const entityScope = listEntityScope(currentUser);
    const entityEquals = entityScope ? [{ field: 'entity', value: entityScope }] : [];
    const entityScoped = new Set([
      'erp_customers', 'erp_leads', 'erp_quotes', 'erp_contracts', 'erp_payments',
      'erp_finance_entries', 'erp_commissions', 'erp_employees', 'erp_inventory', 'erp_assets', 'erp_projects',
      'erp_price_policies', 'erp_sales_activities', 'erp_site_surveys',
      'erp_deployment_handovers', 'erp_customer_care', 'erp_sales_targets',
      'erp_warranty_tickets', 'erp_maintenance_schedules',
      'erp_settings', 'erp_execution_plans'
    ]);
    const userEntityAnyOf = entityScope ? [{ field: 'entity', values: [entityScope, 'ALL'] }] : [];

    const syncCollection = <T extends { id: string }>(
      colName: string,
      seedItems: T[],
      setter: (items: T[]) => void,
      adminOnlyCreate = false,
      persistSeed = true,
      equalsOverride?: Array<{ field: string; value: string }>,
      anyOf: Array<{ field: string; values: string[] }> = [],
      onStatus?: (status: 'snapshot' | 'error') => void
    ) => {
      const equals = equalsOverride ?? (entityScoped.has(colName) ? entityEquals : []);
      let sawSnapshot = false;
      return subscribeErpCollection<T>(
        colName,
        async (items) => {
        const firstOfThisListen = !sawSnapshot;
        sawSnapshot = true;
        if (items.length === 0 && !seededFlagsRef.current[colName]) {
          seededFlagsRef.current[colName] = true;
          if ((entityScoped.has(colName) && entityScope) || (equalsOverride && equalsOverride.length > 0) || anyOf.length > 0) {
            setter([]);
            onStatus?.('snapshot');
            return;
          }
          const normalizedSeeds = seedItems.map((it) => normalizeCollectionItemInMemory(colName, it));
          setter(normalizedSeeds);
          onStatus?.('snapshot');
          // Chỉ nhân sự nội bộ mới ghi seed, và chỉ khi chạy emulator.
          // Production không bao giờ nhận dữ liệu mẫu, kể cả khi collection đang trống.
          // Nhật ký không seed lên server: rules bắt actorUid của người đang đăng nhập.
          const staffSession = currentUser.accountKind !== 'CUSTOMER';
          if (persistSeed && staffSession && emulatorLoginEnabled() && (!adminOnlyCreate || isCurrentAdmin)) {
            saveErpDocumentsBatch(colName, normalizedSeeds).catch((err) => {
              console.warn(`Batch seed warning for ${colName}:`, err);
            });
          }
        } else if (items.length > 0) {
          const normalized = items.map((it) => normalizeCollectionItemInMemory(colName, it));
          setter(normalized);
          onStatus?.('snapshot');
          setIsSynced(true);
          if (
            colName === 'erp_quotes' ||
            colName === 'erp_contracts' ||
            colName === 'erp_assets'
          ) {
            hydrateSigningSecrets(normalized.map((it) => it.id)).catch(() => {});
          }
        } else if (firstOfThisListen && onStatus) {
          // Listener mới mà sổ rỗng: xóa danh sách của phiên trước, rồi mới mở danh mục.
          setter([]);
          onStatus('snapshot');
        } else {
          // Snapshot rỗng tiếp theo trên cùng listener: không xóa sổ đang mở.
          onStatus?.('snapshot');
        }
      },
      500,
      () => onStatus?.('error'),
      equals,
      anyOf
      );
    };

    const unsubs = [
      syncCollection('erp_users', INITIAL_USERS, setUserAccounts, true, true, undefined, userEntityAnyOf),
      syncCollection('erp_departments', INITIAL_DEPT_PERMISSIONS, setDeptPermissions, true),
      syncCollection('erp_customers', INITIAL_CUSTOMERS, setCustomers),
      syncCollection('erp_leads', INITIAL_LEADS, setLeads),
      syncCollection('erp_quotes', INITIAL_QUOTES, setQuotes),
      syncCollection('erp_contracts', INITIAL_CONTRACTS, setContracts),
      ...(permitted('KD08') ? [syncCollection('erp_payments', INITIAL_PAYMENTS, setPayments)] : []),
      ...(permitted('15_TAI_CHINH')
        ? [
            syncCollection(
              'erp_finance_entries',
              INITIAL_EXPENSES,
              (items) => {
                setFinanceEntries(items);
                setFinanceLedgerFailed(false);
                setFinanceLedgerReady(true);
              },
              false,
              true,
              undefined,
              [],
              (status) => {
                if (status === 'error') {
                  setFinanceLedgerReady(false);
                  setFinanceLedgerFailed(true);
                  return;
                }
                setFinanceLedgerFailed(false);
                setFinanceLedgerReady(true);
              }
            )
          ]
        : []),
      syncCollection('erp_projects', INITIAL_TASKS, (items) => setTasks(projectTasks(items))),
      syncCollection('erp_assets', INITIAL_ASSETS, setAssets),
      syncCollection('erp_login_logs', INITIAL_LOGIN_LOGS, setLoginLogs, false, true, loginLogListEquals(currentUser, auth.currentUser?.uid)),
      syncCollection('erp_approvals', [], (items) => {
        setApprovals(items.filter((item) => !isUnlinkedSeedApproval(item)));
      }, false, true, approvalListEquals(currentUser)),
      syncCollection('erp_settings', [], setSalesSettings, false, false),
      syncCollection('erp_execution_plans', [], setExecutionPlans, false, false),
      syncCollection('erp_cms_posts', INITIAL_CMS_POSTS, setCmsPosts),
      syncCollection('erp_warranty_tickets', INITIAL_WARRANTY_TICKETS, setWarrantyTickets),
      syncCollection('erp_sales_activities', INITIAL_SALES_ACTIVITIES, setSalesActivities),
      syncCollection('erp_price_policies', INITIAL_PRICE_POLICIES, setPricePolicies),
      syncCollection('erp_site_surveys', INITIAL_SURVEYS, setSiteSurveys),
      syncCollection('erp_deployment_handovers', INITIAL_DEPLOYMENT_HANDOVERS, setDeploymentHandovers),
      syncCollection('erp_customer_care', INITIAL_CUSTOMER_CARE, setCustomerCareRecords),
      syncCollection('erp_sales_targets', INITIAL_SALES_TARGETS, setSalesTargets),
      syncCollection('erp_maintenance_schedules', INITIAL_MAINTENANCE_SCHEDULES, setMaintenanceSchedules),
      syncCollection(
        'erp_audit_logs',
        INITIAL_AUDIT_LOGS,
        setAuditLogs,
        false,
        false,
        auditLogListEquals(currentUser, auth.currentUser?.uid)
      )
    ];

    // Remove sensitive remnants if this session loses a module grant.
    if (!permitted('KD08')) setPayments([]);
    if (!permitted('15_TAI_CHINH')) {
      setFinanceEntries([]);
      setFinanceLedgerReady(true);
      setFinanceLedgerFailed(false);
    }

    if (canReadPayroll(currentUser)) {
      unsubs.push(syncCollection('erp_employees', INITIAL_EMPLOYEES, setEmployees));
    } else {
      setEmployees([]);
    }
    if (canReadAllCommissions(currentUser)) {
      unsubs.push(syncCollection('erp_commissions', INITIAL_COMMISSIONS, setCommissions));
    } else if (currentUser?.id) {
      unsubs.push(
        subscribeErpCollection('erp_commissions', (items) => setCommissions(items as typeof INITIAL_COMMISSIONS), 200, undefined, [
          { field: 'beneficiaryUid', value: currentUser.id }
        ])
      );
    } else {
      setCommissions([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUser?.id, currentUser?.status, currentUser?.entity, currentUser?.departmentCode, currentUser?.role, activeDeptModuleSignature, activeCustomModuleSignature, tokenResetRequired]);

  // Compute RBAC permissions for currentUser
  const isSupremeAdmin = Boolean(currentUser && currentUser.role === 'SUPREME_ADMIN');

  const currentUserDeptPerm = React.useMemo(() => {
    if (!currentUser) return undefined;
    return deptPermissions.find((d) => d.deptCode === currentUser.departmentCode);
  }, [currentUser, deptPermissions]);

  // Strictly compute allowedSubsystems from deptPermissions & customSubsystems without hardcoded PHONG_KINH_DOANH bypass
  const allowedSubsystems: string[] = React.useMemo(() => {
    if (!currentUser) return [];
    if (isSupremeAdmin) {
      return Array.from(new Set([...ALL_SUBSYSTEM_CODES, '04_CRM', '05_BAO_GIA_HOP_DONG'])).filter((c) => !isHeldSubsystem(c));
    }
    const deptSubs = currentUserDeptPerm?.allowedSubsystems || ['01_DIEU_HANH'];
    const customSubs = currentUser.customSubsystems || [];
    // 22, 23, 24, 25 và 27: mọi nhân sự nội bộ; quyền từng hồ sơ ở firestore.rules hoặc hàm máy chủ. 26: chỉ hồ sơ nhân sự, không mở cho khách, đối tác, nhà cung cấp.
    const deskKind = currentUser.accountKind || 'STAFF';
    const baseSet = new Set<string>([
      ...deptSubs,
      ...customSubs,
      ...(currentUser.accountKind === 'CUSTOMER' ? [] : ['22_VAN_THU', '23_KE_HOACH_CV', '24_CHAM_CONG', '25_TUYEN_DUNG_KPI', '27_HANH_CHINH']),
      ...(deskKind === 'STAFF' ? ['26_CONG_VAN'] : []),
      ...officeAssetExtraSubsystems(currentUser),
      ...extraDeptSubsystems(currentUser, deptPermissions),
      ...branch1ExtraSubsystems(currentUser),
    ]);

    if (baseSet.has('04_CRM')) {
      ['KD01', 'KD02', 'KD03'].forEach((c) => baseSet.add(c));
    }
    if (baseSet.has('05_BAO_GIA_HOP_DONG')) {
      ['KD04', 'KD05', 'KD06', 'KD08', 'KD10'].forEach((c) => baseSet.add(c));
    }
    if (baseSet.has('13_TRIEN_KHAI_DA') || baseSet.has('14_DICH_VU_BAO_HANH')) {
      ['KD05', 'KD07', 'KD09', 'KD11'].forEach((c) => baseSet.add(c));
    }
    if (baseSet.has('07_SAN_PHAM_CAU_HINH')) {
      ['KD04', 'KD05'].forEach((c) => baseSet.add(c));
    }
    return Array.from(baseSet).filter((c) => !isHeldSubsystem(c));
  }, [currentUser, isSupremeAdmin, currentUserDeptPerm, deptPermissions]);

  const canAccessSubsystem = (code: string): boolean => {
    if (!currentUser || currentUser.status === 'LOCKED') return false;
    if (isHeldSubsystem(code)) return false;
    if (isSupremeAdmin) return true;
    return allowedSubsystems.includes(code);
  };

  // Granular Action Flags enforced across business actions
  const canCreateEdit = Boolean(
    currentUser && (isSupremeAdmin || currentUserDeptPerm?.canCreateEdit !== false)
  );

  const canApprove = Boolean(
    currentUser &&
      (isSupremeAdmin ||
        currentUser.role === 'DEPT_HEAD' ||
        currentUserDeptPerm?.canApprove === true)
  );

  const canSignSeal = Boolean(
    currentUser &&
      (isSupremeAdmin ||
        currentUser.departmentCode === 'BAN_TONG_GIAM_DOC' ||
        currentUserDeptPerm?.canSignSeal === true)
  );

  const canExportPrint = Boolean(
    currentUser && (isSupremeAdmin || currentUserDeptPerm?.canExportPrint !== false)
  );

  const canDeleteRecord = Boolean(isSupremeAdmin);

  const canConfirmAccountingCash = canConfirmCash(currentUser, tokenCanConfirmCash);

  const canApproveDiscountOrContract = Boolean(
    isSupremeAdmin ||
      currentUser?.role === 'DEPT_HEAD' ||
      currentUser?.departmentCode === 'BAN_TONG_GIAM_DOC'
  );

  const canViewCostAndProfit = Boolean(
    isSupremeAdmin ||
      currentUser?.departmentCode === 'BAN_TONG_GIAM_DOC' ||
      currentUser?.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN' ||
      (currentUser?.departmentCode === 'PHONG_KINH_DOANH' && currentUser?.role === 'DEPT_HEAD')
  );

  const kd04Edits = kd04PriceEdits(currentUser);
  const canEditListPrice = kd04Edits.canEditListPrice;
  const canEditCostPrice = kd04Edits.canEditCostPrice;
  const canEditDiscountCap = kd04Edits.canEditDiscountCap;

  const canViewCommission = Boolean(
    isSupremeAdmin ||
      currentUser?.departmentCode === 'BAN_TONG_GIAM_DOC' ||
      currentUser?.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN' ||
      currentUser?.departmentCode === 'PHONG_KINH_DOANH'
  );

  const canSelectAllEntities = Boolean(
    isSupremeAdmin ||
      currentUser?.entity === 'ALL' ||
      currentUser?.departmentCode === 'BAN_TONG_GIAM_DOC' ||
      currentUser?.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN'
  );

  const recordAuditLog = async (params: {
    moduleCode?: string;
    subsystem?: string;
    actionType?: ERPAuditLog['actionType'];
    action?: string;
    targetId?: string;
    targetCode: string;
    summary: string;
    entity?: ERPAuditLog['entity'];
  }) => {
    const newLog: ERPAuditLog = {
      id: `aud-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      timestamp: new Date().toLocaleString('vi-VN'),
      actorEmail: currentUser?.email || 'system@mig.com.vn',
      actorName: currentUser?.fullName || 'Hệ thống MIG',
      actorRole: currentUser?.role || 'STAFF',
      departmentName: currentUser?.departmentName || 'Phòng Kinh Doanh',
      entity: (params.entity || (currentUser?.entity === 'ALL' ? 'MIG' : currentUser?.entity) || 'MIG') as ERPAuditLog['entity'],
      moduleCode: params.moduleCode || params.subsystem || 'KD01',
      subsystem: params.subsystem || params.moduleCode || 'KD01',
      actionType: params.actionType || params.action || 'DATA_IMPORT_OR_CONVERT',
      action: params.action || params.actionType || 'DATA_IMPORT_OR_CONVERT',
      targetId: params.targetId,
      targetCode: params.targetCode,
      summary: params.summary
    };
    setAuditLogs((prev) => [newLog, ...prev]);
    if (auth.currentUser) {
      saveAuditLog(newLog as unknown as { id: string } & Record<string, unknown>).catch((err) =>
        console.warn('Could not save audit log:', err)
      );
    }
  };

  const addLoginLog = async (log: ERPLoginLog) => {
    const entity =
      log.entity === 'MVN' || log.entity === 'MSG' || log.entity === 'MIG'
        ? log.entity
        : currentUser?.entity === 'MVN' || currentUser?.entity === 'MSG' || currentUser?.entity === 'MIG'
          ? currentUser.entity
          : 'MIG';
    const stored: ERPLoginLog = {
      ...log,
      uid: log.uid || auth.currentUser?.uid,
      entity
    };
    setLoginLogs((prev) => [stored, ...prev.filter((l) => l.id !== stored.id)]);
    try {
      await saveErpDocument('erp_login_logs', {
        ...stored,
        userName: stored.fullName
      });
    } catch (err) {
      console.warn('Could not persist login log:', err);
    }
  };

  const recordPortalLogin = async (
    account: ERPUserAccount,
    customerId: string,
    authMethod: string,
    timestamp: string
  ) => {
    const uid = auth.currentUser?.uid;
    if (!uid || !customerId) return;
    await addLoginLog({
      id: `log-${Date.now()}`,
      uid,
      customerId,
      email: account.email,
      fullName: account.fullName,
      role: account.role,
      departmentName: account.departmentName,
      authMethod,
      timestamp,
      status: 'SUCCESS'
    });
  };

  // Brute-force guard: check lockout first; only increment on failure; only reset on verified success
  const assertNotLockedOut = () => {
    const now = Date.now();
    if (loginRateLimitRef.current.lockedUntil > now) {
      const waitSec = Math.ceil((loginRateLimitRef.current.lockedUntil - now) / 1000);
      throw new Error(
        `Hệ thống tạm khóa đăng nhập trong ${waitSec} giây để chống dò mật khẩu (Brute-Force Protection). Vui lòng thử lại sau!`
      );
    }
  };

  const recordFailedLoginAttempt = () => {
    const now = Date.now();
    loginRateLimitRef.current.failedAttempts += 1;
    if (loginRateLimitRef.current.failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      loginRateLimitRef.current.lockedUntil = now + LOGIN_LOCKOUT_MS;
      loginRateLimitRef.current.failedAttempts = 0;
      throw new Error(
        'Cảnh báo bảo mật: Đăng nhập thất bại quá 5 lần liên tiếp! Cổng đăng nhập tạm khóa 60 giây để bảo vệ hệ thống.'
      );
    }
  };

  const resetBruteForceCounter = () => {
    loginRateLimitRef.current.failedAttempts = 0;
    loginRateLimitRef.current.lockedUntil = 0;
  };

  const upsertUserAccount = async (user: ERPUserAccount) => {
    const isSelfUpdate = currentUser && currentUser.id === user.id;
    if (!currentUser || (!isSupremeAdmin && !isSelfUpdate)) {
      throw new Error('Từ chối truy cập: Chỉ Quản trị viên tối cao mới có quyền cấp phát hoặc sửa đổi tài khoản!');
    }
    const baseUser = !isSupremeAdmin && currentUser
      ? {
          ...user,
          role: currentUser.role,
          departmentCode: currentUser.departmentCode,
          departmentName: currentUser.departmentName,
          entity: currentUser.entity,
          status: currentUser.status,
          customSubsystems: currentUser.customSubsystems
        }
      : user;

    const cleanUser = normalizeCollectionItemInMemory('erp_users', baseUser);
    await saveErpDocument('erp_users', {
      ...cleanUser,
      roleCode: cleanUser.role
    });
    setUserAccounts((prev) => {
      const exists = prev.some((u) => u.id === cleanUser.id);
      return exists ? prev.map((u) => (u.id === cleanUser.id ? cleanUser : u)) : [cleanUser, ...prev];
    });
  };

  const upsertDeptPermission = async (perm: ERPDepartmentPermission) => {
    if (!isSupremeAdmin) {
      throw new Error('Từ chối truy cập: Chỉ Quản trị viên tối cao mới có quyền thay đổi ma trận phân quyền phòng ban!');
    }
    await saveErpDocument('erp_departments', {
      ...perm,
      code: perm.deptCode,
      name: perm.deptName
    });
    setDeptPermissions((prev) => {
      const exists = prev.some((p) => p.id === perm.id);
      return exists ? prev.map((p) => (p.id === perm.id ? perm : p)) : [perm, ...prev];
    });
  };

  const finishStaffLogin = async (
    account: ERPUserAccount,
    authMethod: string,
    nowStr: string,
    avatarUrl?: string
  ): Promise<ERPUserAccount> => {
    resetBruteForceCounter();
    const activeAcc: ERPUserAccount = withClearedPasswordFlag(
      normalizeCollectionItemInMemory('erp_users', {
        ...account,
        accountKind: 'STAFF' as const,
        avatarUrl: avatarUrl || account.avatarUrl,
        lastLoginAt: nowStr,
        loginCount: (account.loginCount || 0) + 1,
        updatedAt: new Date().toISOString()
      })
    );
    setCurrentUser(activeAcc);
    try {
      await updateErpDocumentFields('erp_users', activeAcc.id, {
        lastLoginAt: nowStr,
        loginCount: activeAcc.loginCount || 1
      });
    } catch {
      // Hồ sơ cũ có thể thiếu id hoặc rules từ chối metadata. Không chặn đăng nhập.
    }
    await addLoginLog({
      id: `log-${Date.now()}`,
      email: activeAcc.email,
      fullName: activeAcc.fullName,
      role: activeAcc.role,
      departmentName: activeAcc.departmentName,
      authMethod,
      timestamp: nowStr,
      status: 'SUCCESS'
    });
    return activeAcc;
  };

  const adoptSignedInStaff = async (
    email: string,
    fallback: ERPUserAccount | null,
    authMethod: string,
    nowStr: string,
    avatarUrl?: string
  ): Promise<{ kind: 'staff'; account: ERPUserAccount } | { kind: 'continue'; unreadable: boolean }> => {
    const fbUser = auth.currentUser;
    if (!fbUser) return { kind: 'continue', unreadable: false };
    const resolved = await resolveSignedInStaffProfile(fbUser.uid, email);
    if (resolved.kind === 'blocked') {
      await signOutFirebase().catch(() => {});
      throw new Error(BLOCKED_STAFF_MESSAGE);
    }
    if (resolved.kind === 'active') {
      return {
        kind: 'staff',
        account: await finishStaffLogin(resolved.profile, authMethod, nowStr, avatarUrl)
      };
    }
    if (fallback && fallback.status !== 'LOCKED' && fallback.status !== 'DELETED' && fallback.accountKind !== 'CUSTOMER') {
      return { kind: 'staff', account: await finishStaffLogin(fallback, authMethod, nowStr, avatarUrl) };
    }
    return { kind: 'continue', unreadable: resolved.kind === 'unreadable' };
  };

  const rejectAuthFailure = (error: unknown): never => {
    const code = (error as { code?: string }).code || '';
    const disabled = messageForDisabledAuth(code);
    if (disabled) throw new Error(disabled);
    recordFailedLoginAttempt();
    throw new Error(
      'Thông tin xác thực Firebase Auth (Email / Mật khẩu) không chính xác! Tài khoản chỉ do Quản trị viên cấp phát — vui lòng dùng chức năng Quên mật khẩu nếu cần đặt lại.'
    );
  };

  const loginWithCredentials = async (
    usernameOrEmail: string,
    passwordInput: string
  ): Promise<ERPUserAccount> => {
    assertNotLockedOut();

    const cleanInput = usernameOrEmail.trim().toLowerCase();
    const pass = passwordInput.trim();
    const nowStr = new Date().toLocaleString('vi-VN');

    if (!cleanInput || !pass) {
      throw new Error('Vui lòng nhập đầy đủ Email/Username và Mật khẩu xác thực Firebase Auth!');
    }

    const existing = resolveAccountByIdentifier(cleanInput, userAccounts);
    const directoryHit = existing && existing.accountKind !== 'CUSTOMER' ? existing : null;
    const portalCustomer = customers.find((customer) => {
      const emails = [customer.email, ...(customer.contacts || []).map((contact) => contact.email)]
        .filter(Boolean)
        .map((value) => value.toLowerCase());
      return emails.includes(cleanInput.includes('@') ? cleanInput : '');
    });

    if (directoryHit) {
      if (directoryHit.status === 'LOCKED' || directoryHit.status === 'DELETED') {
        throw new Error(BLOCKED_STAFF_MESSAGE);
      }
      try {
        await signInWithEmailPassword(directoryHit.email, pass);
      } catch (error) {
        rejectAuthFailure(error);
      }
      const adopted = await adoptSignedInStaff(
        directoryHit.email.trim().toLowerCase(),
        directoryHit,
        'Firebase Auth (Email & Password)',
        nowStr
      );
      if (adopted.kind === 'staff') return adopted.account;
    }

    // Chưa có trong danh sách mẫu: đăng nhập Firebase rồi đọc erp_users/{uid}
    // hoặc erp_user_by_email/{email}. Không thấy hồ sơ thì mới xét cổng khách.
    const authEmailForCustomer = cleanInput;
    if (!authEmailForCustomer.includes('@')) {
      recordFailedLoginAttempt();
      throw new Error('Tài khoản chưa được Quản trị viên cấp quyền trong danh mục nhân sự ERP!');
    }
    const seedCustomer = emulatorLoginEnabled() ? portalCustomer : undefined;
    if (!directoryHit) {
      try {
        await signInWithEmailPassword(authEmailForCustomer, pass);
      } catch (error) {
        if (!seedCustomer) {
          const disabled = messageForDisabledAuth((error as { code?: string }).code || '');
          if (disabled) throw new Error(disabled);
          recordFailedLoginAttempt();
          throw new Error('Tài khoản chưa được Quản trị viên cấp quyền hoặc mật khẩu không đúng.');
        }
        await provisionEmulatorLogin({ email: authEmailForCustomer, password: pass });
        await signInWithEmailPassword(authEmailForCustomer, pass);
      }
    }
    const adopted = directoryHit
      ? { kind: 'continue' as const, unreadable: false }
      : await adoptSignedInStaff(authEmailForCustomer, null, 'Firebase Auth (Email & Password)', nowStr);
    if (adopted.kind === 'staff') return adopted.account;

    const matchedCustomer = (await findPortalCustomerByEmail(authEmailForCustomer)) || seedCustomer;
    if (!matchedCustomer) {
      await signOutFirebase().catch(() => {});
      throw new Error(
        adopted.unreadable
          ? UNREADABLE_STAFF_MESSAGE
          : 'Tài khoản chưa được Quản trị viên cấp quyền trong danh mục nhân sự ERP!'
      );
    }
    resetBruteForceCounter();
    const portalAccount = buildPortalAccount(matchedCustomer, authEmailForCustomer);
    setCurrentUser(portalAccount);
    await recordPortalLogin(
      portalAccount,
      matchedCustomer.id,
      'Firebase Auth (Email & Password)',
      nowStr
    );
    return portalAccount;
  };

  const loginWithGoogle = async (): Promise<ERPUserAccount> => {
    assertNotLockedOut();

    const nowStr = new Date().toLocaleString('vi-VN');
    let cred;
    try {
      cred = await signInWithGooglePopup();
    } catch (error) {
      const disabled = messageForDisabledAuth((error as { code?: string }).code || '');
      if (disabled) throw new Error(disabled);
      throw error;
    }
    const email = (cred.user.email || '').trim().toLowerCase();

    if (!email) {
      await signOutFirebase().catch(() => {});
      recordFailedLoginAttempt();
      throw new Error('Không đọc được địa chỉ Email từ phiên xác thực Google OAuth!');
    }

    const matched = resolveAccountByIdentifier(email, userAccounts);
    const fallback = matched && matched.accountKind !== 'CUSTOMER' ? matched : null;
    if (fallback && (fallback.status === 'LOCKED' || fallback.status === 'DELETED')) {
      await signOutFirebase().catch(() => {});
      throw new Error(BLOCKED_STAFF_MESSAGE);
    }

    const adopted = await adoptSignedInStaff(
      email,
      fallback,
      'Firebase Auth (Google OAuth 2.0)',
      nowStr,
      cred.user.photoURL || undefined
    );
    if (adopted.kind === 'staff') return adopted.account;

    const portalCustomer =
      (await findPortalCustomerByEmail(email)) ||
      (emulatorLoginEnabled()
        ? customers.find((customer) => customer.email.trim().toLowerCase() === email)
        : undefined);
    if (portalCustomer) {
      resetBruteForceCounter();
      const portalAccount = buildPortalAccount(portalCustomer, email);
      setCurrentUser(portalAccount);
      await recordPortalLogin(
        portalAccount,
        portalCustomer.id,
        'Firebase Auth (Google OAuth 2.0)',
        nowStr
      );
      return portalAccount;
    }
    await signOutFirebase().catch(() => {});
    throw new Error(
      adopted.unreadable
        ? UNREADABLE_STAFF_MESSAGE
        : `Tài khoản Google (${email}) chưa được cấp quyền trong danh sách nhân sự MIG. Vui lòng liên hệ Quản trị viên để cấp quyền Email!`
    );
  };

  const sendPasswordReset = async (email: string): Promise<void> => {
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      throw new Error('Vui lòng nhập địa chỉ Email hợp lệ để nhận liên kết đặt lại mật khẩu!');
    }
    await triggerPasswordResetEmail(clean);
  };

  const loginWithEmailQuick = async (
    emailInput: string,
    passwordInput?: string
  ): Promise<ERPUserAccount> => {
    if (isSupremeAdmin && !passwordInput) {
      const existing = resolveAccountByIdentifier(emailInput, userAccounts);
      if (!existing) {
        throw new Error('Không tìm thấy tài khoản trong danh sách được cấp quyền!');
      }
      const nowStr = new Date().toLocaleString('vi-VN');
      const activeAcc: ERPUserAccount = normalizeCollectionItemInMemory('erp_users', {
        ...existing,
        lastLoginAt: nowStr,
        loginCount: (existing.loginCount || 0) + 1,
        updatedAt: new Date().toISOString()
      });
      setCurrentUser(activeAcc);
      await addLoginLog({
        id: `log-${Date.now()}`,
        email: activeAcc.email,
        fullName: activeAcc.fullName,
        role: activeAcc.role,
        departmentName: activeAcc.departmentName,
        authMethod: 'Admin Role Switch Inspection',
        timestamp: nowStr,
        status: 'SUCCESS'
      });
      return activeAcc;
    }
    return loginWithCredentials(emailInput, passwordInput || '');
  };

  const logoutUser = async () => {
    try {
      await signOutFirebase();
    } catch {
      // Ignore signOut errors
    }
    setCurrentUser(null);
  };

  const notePasswordChanged = (profileId: string) => {
    passwordClearedIdsRef.current.add(profileId);
    setCurrentUser((prev) => (prev && prev.id === profileId ? { ...prev, mustChangePassword: false } : prev));
    setUserAccounts((prev) =>
      prev.map((user) => (user.id === profileId ? { ...user, mustChangePassword: false } : user))
    );
  };

  const upsertCustomer = async (customer: ERPCustomer) => {
    if (!canCreateEdit) {
      throw new Error('Phòng ban của bạn không có quyền tạo hoặc sửa hồ sơ khách hàng!');
    }
    const withPortal = {
      ...customer,
      viewerEmails: viewerEmailsForCustomer(customer)
    };
    let replaced: ERPCustomer | undefined;
    flushSync(() => {
      setCustomers((prev) => {
        replaced = prev.find((item) => item.id === withPortal.id);
        return replaced
          ? prev.map((item) => (item.id === withPortal.id ? withPortal : item))
          : [withPortal, ...prev];
      });
    });
    try {
      await saveErpDocument('erp_customers', withPortal);
    } catch (error) {
      const confirmed = replaced;
      setCustomers((prev) => {
        const current = prev.find((item) => item.id === withPortal.id);
        if (!confirmed) return prev.filter((item) => item.id !== withPortal.id);
        if (!current || (current !== withPortal && current.updatedAt !== withPortal.updatedAt)) return prev;
        return prev.map((item) => (item.id === withPortal.id ? confirmed : item));
      });
      throw error;
    }
  };

  const upsertLead = async (lead: ERPLead) => {
    const payload = {
      ...lead,
      companyName: lead.customerName || lead.title || 'Khách hàng B2B'
    };
    await saveErpDocument('erp_leads', payload);
    setLeads((prev) => {
      const exists = prev.some((l) => l.id === lead.id);
      return exists ? prev.map((l) => (l.id === lead.id ? lead : l)) : [lead, ...prev];
    });
  };

  const upsertQuote = async (quote: ERPQuote) => {
    const token =
      quote.signToken && quote.signToken.length >= 16
        ? quote.signToken
        : getOrGenerateDocToken(quote.id);
    inMemoryTokenByDocId.set(sanitizeDocId(quote.id), token);

    const withToken: ERPQuote = {
      ...quote,
      signToken: token,
      taxAmount: quote.vatAmount ?? 0
    } as ERPQuote;

    const firestoreDoc: Record<string, unknown> & { id: string } = {
      ...(withToken as unknown as Record<string, unknown>),
      id: withToken.id
    };
    delete firestoreDoc.signToken;

    await saveErpDocument('erp_quotes', firestoreDoc);
    if (quoteMayPublish(withToken)) {
      await saveSigningCapabilityToken({
        token,
        docId: withToken.id,
        docType: 'quote',
        payload: withToken
      });
    }

    setQuotes((prev) => {
      const exists = prev.some((q) => q.id === withToken.id);
      return exists ? prev.map((q) => (q.id === withToken.id ? withToken : q)) : [withToken, ...prev];
    });
  };

  const upsertContract = async (contract: ERPContract) => {
    const token =
      contract.signToken && contract.signToken.length >= 16
        ? contract.signToken
        : getOrGenerateDocToken(contract.id);
    inMemoryTokenByDocId.set(sanitizeDocId(contract.id), token);

    const linkedCustomer =
      customers.find((item) => item.id === contract.customerId) ||
      customers.find((item) => item.name === contract.partnerName) ||
      INITIAL_CUSTOMERS.find((item) => item.id === contract.customerId || item.name === contract.partnerName);
    const portalEmails = viewerEmailsFromSources(
      contract.viewerEmails,
      [contract.customerEmail, linkedCustomer?.email],
      (linkedCustomer?.contacts || []).map((contact) => contact.email)
    );
    const withToken: ERPContract = {
      ...contract,
      signToken: token,
      customerName: contract.partnerName,
      customerEmail: portalEmails[0] || contract.customerEmail,
      viewerEmails: portalEmails,
      subtotal: contract.subtotalValue ?? contract.value,
      totalValue: contract.value,
      remainingAmount: Math.max(0, (contract.value || 0) - (contract.paidAmount || 0))
    } as ERPContract;

    // Khóa nội dung sau duyệt / sau ký, bỏ trường chỉ máy chủ ghi (src/utils/contractApprovalLock.ts).
    const prepared = prepareContractWrite(
      contracts.find((c) => c.id === withToken.id) as unknown as Record<string, unknown> | undefined,
      withToken as unknown as Record<string, unknown>
    );
    if (prepared.signedChanges.length > 0) throw new Error(CONTRACT_TERMS_SIGNED_NOTE);
    if (prepared.reapproval) withToken.approvalStatus = 'PENDING';
    const firestoreDoc: Record<string, unknown> & { id: string } = {
      ...prepared.payload,
      id: withToken.id
    };
    delete firestoreDoc.signToken;

    await saveErpDocument('erp_contracts', firestoreDoc);
    await saveSigningCapabilityToken({
      token,
      docId: withToken.id,
      docType: 'contract',
      payload: withToken
    });

    setContracts((prev) => {
      const exists = prev.some((c) => c.id === withToken.id);
      return exists ? prev.map((c) => (c.id === withToken.id ? withToken : c)) : [withToken, ...prev];
    });
  };

  // Validate required fields & APPROVED status before converting Quote to Contract & never auto-sign Party B without authorization
  const contractApprovalRequest = (contract: ERPContract) =>
    buildApprovalRequest({
      id: `apr-contract-${contract.id}`,
      title: `Trình duyệt hợp đồng ${contract.code} — ${contract.partnerName}`,
      dept: currentUser?.departmentName || 'Phòng Kinh doanh',
      requester: currentUser?.fullName || 'Kinh doanh MIG',
      requesterUid: currentUser?.id,
      entity: contract.entity,
      sourceType: 'erp_contracts',
      sourceId: contract.id,
      moduleCode: 'KD06'
    });

  const convertQuoteToContract = async (
    quote: ERPQuote
  ): Promise<{ contract: ERPContract; alreadyExisted: boolean }> => {
    if (!canCreateEdit) {
      throw new Error('Bạn không có quyền khởi tạo Hợp đồng kinh tế!');
    }
    if (
      quote.status !== 'APPROVED' &&
      quote.status !== 'ACCEPTED' &&
      quote.status !== 'CONVERTED'
    ) {
      throw new Error(
        'Chỉ Báo giá đã được phê duyệt (APPROVED) hoặc Khách hàng chấp thuận (ACCEPTED) mới được phép chuyển thành Hợp đồng kinh tế!'
      );
    }
    if (!quote.partyASignature?.signed || !quote.partyBSignature?.signed) {
      throw new Error('Cần đủ chữ ký Bên A (khách hàng) và Bên B (đóng dấu) trước khi chuyển thành hợp đồng.');
    }
    if (!quote.customerName?.trim() || !quote.customerTaxId?.trim() || !quote.customerAddress?.trim()) {
      throw new Error(
        'Báo giá thiếu thông tin pháp lý bắt buộc của Khách hàng (Tên pháp nhân, Mã số thuế hoặc Địa chỉ trụ sở). Vui lòng bổ sung đầy đủ trước khi chuyển thành Hợp đồng!'
      );
    }
    if (!quote.totalAmount || quote.totalAmount <= 0) {
      throw new Error('Tổng giá trị báo giá phải lớn hơn 0 VNĐ mới được phép chuyển thành Hợp đồng!');
    }

    const safeItems = Array.isArray(quote.items) ? quote.items : [];
    if (safeItems.length === 0) {
      throw new Error('Báo giá chưa có hạng mục hàng hóa / giải pháp nào để lập Hợp đồng!');
    }

    const deterministicContractId = quote.convertedContractId || `ct-from-${quote.id}`;
    const existingContract = contracts.find(
      (c) => c.id === deterministicContractId || c.quoteId === quote.id
    );
    if (existingContract) {
      if (quote.status !== 'CONVERTED' || quote.convertedContractId !== existingContract.id) {
        await upsertQuote({
          ...quote,
          status: 'CONVERTED',
          convertedContractId: existingContract.id,
          updatedAt: new Date().toISOString()
        });
      }
      // Lần trước tạo được hợp đồng nhưng dừng trước khi trình Ban TGĐ: trình bù để hợp đồng không bị kẹt.
      if (existingContract.approvalStatus !== 'APPROVED' && !approvals.some((a) => a.id === `apr-contract-${existingContract.id}`)) {
        await upsertApproval(contractApprovalRequest(existingContract));
      }
      return { contract: existingContract, alreadyExisted: true };
    }

    const today = vietnamDate();
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const contractCode = contractCodeFromQuote(quote.entity, quote.customerName, randomSuffix);

    const copyPartyBSeal = Boolean(canSignSeal && quote.partyBSignature?.signed && !hasWrongRepresentative(quote.entity, quote.partyBSignature));
    const linkedCustomer =
      customers.find((item) => item.id === quote.customerId) ||
      customers.find((item) => item.name === quote.customerName) ||
      INITIAL_CUSTOMERS.find((item) => item.id === quote.customerId || item.name === quote.customerName);
    const portalEmails = viewerEmailsForCustomer(linkedCustomer);
    const newContract: ERPContract = {
      id: deterministicContractId,
      code: contractCode,
      signDate: today,
      quoteId: quote.id,
      opportunityId: quote.opportunityId,
      orderType: quote.orderType,
      customerId: quote.customerId,
      customerEmail: portalEmails[0],
      viewerEmails: portalEmails,
      approvalStatus: 'PENDING',
      partnerName: quote.customerName.trim(),
      partnerTaxId: quote.customerTaxId.trim(),
      partnerAddress: quote.customerAddress.trim(),
      partnerRep: quote.customerRep?.trim() || 'Đại diện Pháp luật Bên A',
      partnerPosition: quote.customerPosition?.trim() || 'Giám đốc',
      partnerPhone: quote.customerPhone?.trim() || '',
      partnerBank: 'Theo thông tin tài khoản doanh nghiệp Bên A',
      entity: quote.entity || 'MIG',
      description: quote.subject,
      subtotalValue: quote.subtotal,
      taxAmount: quote.vatAmount,
      value: quote.totalAmount,
      paidAmount: 0,
      period: defaultContractPeriod(today),
      status: 'pending',
      itemsSummary: safeItems.map((i) => `${i.quantity} ${i.unit} ${i.itemCode}`).join(' + '),
      revenueRecognized: 0,
      paymentTerms: quote.paymentTerms,
      deliveryLocation: quote.customerAddress.trim(),
      warrantyMonths: safeItems[0]?.warrantyMonths || 24,
      signToken: getOrGenerateDocToken(deterministicContractId),
      versionHistory: [
        {
          version: 1,
          date: new Date().toLocaleString('vi-VN'),
          actor: currentUser?.fullName || 'Kinh doanh MIG',
          action: 'Khởi tạo từ Báo giá được chấp thuận (Chờ ký duyệt pháp nhân)',
          note: `Chuyển đổi từ báo giá ${quote.code}`
        }
      ],
      items: safeItems,
      annexes: [],
      acceptances: [],
      paymentRequests: [],
      partyASignature: quote.partyASignature,
      partyBSignature: copyPartyBSeal ? quote.partyBSignature : undefined,
      updatedAt: new Date().toISOString()
    };

    const updatedQuote: ERPQuote = {
      ...quote,
      status: 'CONVERTED',
      convertedContractId: deterministicContractId,
      updatedAt: new Date().toISOString()
    };

    const quoteWrite = {
      ...updatedQuote,
      taxAmount: updatedQuote.vatAmount ?? 0
    };
    const contractWrite = {
      ...newContract,
      customerName: newContract.partnerName,
      subtotal: newContract.subtotalValue ?? newContract.value,
      totalValue: newContract.value,
      remainingAmount: Math.max(0, (newContract.value || 0) - (newContract.paidAmount || 0))
    };
    if (!copyPartyBSeal) {
      delete contractWrite.partyBSignature;
    }

    try {
      // Ghi tách hai lần: gộp một lô thì rules vượt giới hạn 1000 biểu thức mỗi yêu cầu.
      // Hợp đồng trước; nếu bước đánh dấu báo giá lỗi, bấm lại sẽ đi nhánh "đã có hợp đồng" ở trên.
      await commitErpWrites([{ collectionName: 'erp_contracts', data: contractWrite }]);
      await commitErpWrites([{ collectionName: 'erp_quotes', data: quoteWrite }]);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const denied = /permission-denied|permission_denied|insufficient permissions/i.test(detail);
      throw new Error(
        denied
          ? `Báo giá ${quote.code} chưa có tờ trình giá đã duyệt khớp dòng hàng, nên chưa chuyển được sang hợp đồng. Báo giá vẫn giữ nguyên trạng thái.`
          : `Không tạo được hợp đồng nên báo giá ${quote.code} vẫn giữ nguyên trạng thái (chưa đánh dấu đã chuyển). ${detail}`
      );
    }

    const quoteToken = getOrGenerateDocToken(updatedQuote.id);
    const contractToken = getOrGenerateDocToken(newContract.id);
    inMemoryTokenByDocId.set(sanitizeDocId(updatedQuote.id), quoteToken);
    inMemoryTokenByDocId.set(sanitizeDocId(newContract.id), contractToken);
    await saveSigningCapabilityToken({
      token: quoteToken,
      docId: updatedQuote.id,
      docType: 'quote',
      payload: { ...updatedQuote, signToken: quoteToken }
    });
    await saveSigningCapabilityToken({
      token: contractToken,
      docId: newContract.id,
      docType: 'contract',
      payload: { ...newContract, signToken: contractToken }
    });

    setQuotes((prev) => {
      const exists = prev.some((q) => q.id === updatedQuote.id);
      const next = { ...updatedQuote, signToken: quoteToken };
      return exists ? prev.map((q) => (q.id === next.id ? next : q)) : [next, ...prev];
    });
    setContracts((prev) => {
      const exists = prev.some((c) => c.id === newContract.id);
      const next = { ...newContract, signToken: contractToken };
      return exists ? prev.map((c) => (c.id === next.id ? next : c)) : [next, ...prev];
    });
    await recordAuditLog({
      moduleCode: 'KD05',
      actionType: 'CONTRACT_STATUS_CHANGE',
      targetCode: newContract.code,
      summary: `Chuyển đổi Báo giá ${quote.code} thành Hợp đồng kinh tế ${newContract.code} trị giá ${newContract.value.toLocaleString('vi-VN')} đ`
    });
    await upsertApproval(contractApprovalRequest(newContract));
    return { contract: newContract, alreadyExisted: false };
  };

  /** Máy chủ cộng tiền vào hợp đồng; ở đây chỉ chép kết quả vào danh sách đang mở. */
  const postReceiptOnServer = async (input: ReceiptPostingInput) => {
    const result = await postContractReceipt(input);
    if (result.payment) {
      const fields = result.payment as Partial<ERPPayment>;
      setPayments((prev) => prev.map((item) => (item.id === input.paymentId ? { ...item, ...fields } : item)));
    }
    if (result.contract) {
      const fields = result.contract as Partial<ERPContract>;
      setContracts((prev) => prev.map((item) => (item.id === result.contractId ? { ...item, ...fields } : item)));
    }
    return result;
  };

  // Atomic & idempotent payment recording
  const addPayment = async (payment: ERPPayment): Promise<SavedPayment> => {
    if (inFlightPaymentIdsRef.current.has(payment.id)) {
      return { code: payment.code };
    }
    inFlightPaymentIdsRef.current.add(payment.id);
    try {
      const wantedStatus =
        canConfirmAccountingCash
          ? payment.accountingStatus || 'CONFIRMED_BY_ACCOUNTING'
          : 'PENDING_ACCOUNTING';
      // Đề nghị thanh toán ghi sẵn trạng thái chờ thì vẫn chờ, không xác nhận hộ.
      const onServer = wantedStatus === 'CONFIRMED_BY_ACCOUNTING' && postsReceiptOnServer(currentUser);
      const effectiveStatus = onServer ? 'PENDING_ACCOUNTING' : wantedStatus;

      const normalizedPayment: ERPPayment = {
        ...payment,
        createKey: payment.createKey || payment.id,
        accountingStatus: effectiveStatus,
        confirmedByAccountant:
          effectiveStatus === 'CONFIRMED_BY_ACCOUNTING'
            ? payment.confirmedByAccountant || currentUser?.fullName || 'Kế toán MIG'
            : undefined,
        confirmedAt:
          effectiveStatus === 'CONFIRMED_BY_ACCOUNTING'
            ? payment.confirmedAt || new Date().toLocaleString('vi-VN')
            : undefined,
        updatedAt: new Date().toISOString()
      };

      const batch = writeBatch(db);
      // Không đè phiếu của hợp đồng khác (src/lib/receiptClaim.ts). Phiếu chờ xác nhận ghi luôn trong giao dịch giữ mã.
      const receiptPayload = (code: string) =>
        sanitizeErpPayload({ ...normalizedPayment, id: code, code, receiptCode: code }) as Record<string, unknown>;
      const claim = await claimReceiptCode(
        normalizedPayment,
        payments,
        effectiveStatus === 'CONFIRMED_BY_ACCOUNTING' ? null : receiptPayload
      );
      if (claim.warning) return { code: claim.code, warning: claim.warning };
      normalizedPayment.code = claim.code;
      normalizedPayment.id = claim.code;
      const payDocId = claim.code;
      if (!claim.saved) batch.set(doc(db, 'erp_payments', payDocId), receiptPayload(payDocId), { merge: true });

      let updatedContractForState: ERPContract | null = null;
      if (effectiveStatus === 'CONFIRMED_BY_ACCOUNTING' && canConfirmAccountingCash) {
        const targetContract = contracts.find(
          (c) => c.id === normalizedPayment.contractId || c.code === normalizedPayment.contractCode
        );
        if (targetContract) {
          const delta =
            normalizedPayment.paymentType === 'REFUND'
              ? -Math.abs(normalizedPayment.amount)
              : normalizedPayment.amount;
          const newPaidAmount = Math.max(0, (targetContract.paidAmount || 0) + delta);
          updatedContractForState = {
            ...targetContract,
            paidAmount: newPaidAmount,
            status:
              newPaidAmount >= targetContract.value && targetContract.value > 0
                ? 'completed'
                : targetContract.status,
            liquidation: targetContract.liquidation
              ? {
                  ...targetContract.liquidation,
                  paidAmount: newPaidAmount,
                  remainingAmount: Math.max(
                    0,
                    targetContract.liquidation.finalContractValue - newPaidAmount
                  )
                }
              : undefined,
            updatedAt: new Date().toISOString()
          };
          const ctDocId = sanitizeDocId(updatedContractForState.id);
          const ctPayload = {
            ...updatedContractForState,
            id: ctDocId,
            customerName: updatedContractForState.partnerName,
            subtotal: updatedContractForState.subtotalValue ?? updatedContractForState.value,
            totalValue: updatedContractForState.value,
            remainingAmount: Math.max(0, updatedContractForState.value - newPaidAmount)
          } as Record<string, unknown>;
          delete ctPayload.signToken;
          // Phiếu mới không đổi đợt thanh toán: ghi lại danh sách đang mở có thể đè mất đề nghị người khác vừa thêm.
          delete ctPayload.paymentRequests;

          batch.set(doc(db, 'erp_contracts', ctDocId), sanitizeErpPayload(ctPayload), {
            merge: true
          });
        }
      }

      await batch.commit();

      setPayments((prev) => [
        normalizedPayment,
        ...prev.filter((p) => p.id !== normalizedPayment.id)
      ]);
      if (updatedContractForState) {
        const finalCt = updatedContractForState;
        setContracts((prev) => prev.map((c) => (c.id === finalCt.id ? finalCt : c)));
      }
      if (onServer) {
        // Phiếu đã lưu ở trạng thái chờ. Máy chủ lỗi thì không báo hỏng cả phiếu, để người dùng không lập phiếu thứ hai.
        try {
          await postReceiptOnServer({ action: 'CONFIRM', paymentId: payDocId, seen: seenReceipt(normalizedPayment) });
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'Chưa cộng được tiền.';
          return {
            code: payDocId,
            warning: `Phiếu thu ${payDocId} đã lưu nhưng còn chờ xác nhận, chưa cộng vào hợp đồng: ${reason} Không lập lại phiếu; vào Thanh toán & Công nợ bán hàng bấm xác nhận tiền về.`
          };
        }
      }
      return { code: payDocId };
    } finally {
      inFlightPaymentIdsRef.current.delete(payment.id);
    }
  };

  const resolveInvoiceWrite = (
    invoice: string | { invoiceNumber?: string; invoiceDate?: string } | undefined,
    existing: ERPPayment
  ): { invoiceNumber: string; invoiceDate: string } => {
    if (typeof invoice === 'string') {
      return {
        invoiceNumber: invoice.trim(),
        invoiceDate: existing.invoiceDate || ''
      };
    }
    if (invoice) {
      return {
        invoiceNumber: (invoice.invoiceNumber ?? existing.invoiceNumber ?? '').trim(),
        invoiceDate: (invoice.invoiceDate ?? existing.invoiceDate ?? '').trim()
      };
    }
    return {
      invoiceNumber: existing.invoiceNumber || '',
      invoiceDate: existing.invoiceDate || ''
    };
  };

  // Idempotent & atomic Accounting Confirmation (Remediation #8)
  const confirmPaymentByAccounting = async (
    paymentOrId: string | ERPPayment,
    invoice?: string | { invoiceNumber?: string; invoiceDate?: string }
  ): Promise<boolean> => {
    if (!canConfirmAccountingCash) {
      return false;
    }
    const paymentId = typeof paymentOrId === 'string' ? paymentOrId : paymentOrId.id;
    if (inFlightPaymentIdsRef.current.has(paymentId)) {
      return false;
    }
    const targetPayment =
      payments.find((p) => p.id === paymentId) ||
      (typeof paymentOrId === 'object' ? paymentOrId : undefined);
    if (
      !targetPayment ||
      targetPayment.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' ||
      targetPayment.status === 'CONFIRMED'
    ) {
      return false;
    }

    inFlightPaymentIdsRef.current.add(paymentId);
    try {
      const confirmedAt = new Date().toLocaleString('vi-VN');
      const confirmedBy = currentUser?.fullName || 'Kế toán trưởng MIG';
      const resolvedInvoice = resolveInvoiceWrite(invoice, targetPayment);
      let alreadyPosted = false;
      let updatedPayment: ERPPayment = {
        ...targetPayment,
        accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
        status: 'CONFIRMED',
        confirmedByAccountant: confirmedBy,
        confirmedByAccounting: confirmedBy,
        confirmedAt,
        note: `Kế toán đã xác nhận thực thu ${targetPayment.amount.toLocaleString('vi-VN')} đ (${confirmedBy}, ${confirmedAt}).`,
        invoiceNumber: resolvedInvoice.invoiceNumber || undefined,
        invoiceDate: resolvedInvoice.invoiceDate || undefined,
        updatedAt: new Date().toISOString()
      };

      const batch = writeBatch(db);
      const payDocId = sanitizeDocId(updatedPayment.id);
      batch.set(
        doc(db, 'erp_payments', payDocId),
        sanitizeErpPayload({
          ...updatedPayment,
          id: payDocId,
          receiptCode: updatedPayment.code,
          invoiceNumber: resolvedInvoice.invoiceNumber,
          invoiceDate: resolvedInvoice.invoiceDate
        }),
        { merge: true }
      );

      const targetContract = postsReceiptOnServer(currentUser)
        ? contractOfReceipt(contracts, updatedPayment)
        : contracts.find((c) => c.id === updatedPayment.contractId || c.code === updatedPayment.contractCode);
      let updatedContract: ERPContract | null = null;
      if (targetContract) {
        const delta =
          updatedPayment.paymentType === 'REFUND'
            ? -Math.abs(updatedPayment.amount)
            : updatedPayment.amount;
        const newPaidAmount = Math.max(0, (targetContract.paidAmount || 0) + delta);
        const nextContract: ERPContract = {
          ...targetContract,
          paidAmount: newPaidAmount,
          status:
            newPaidAmount >= targetContract.value && targetContract.value > 0
              ? 'completed'
              : targetContract.status,
          paymentRequests: (targetContract.paymentRequests || []).map((pr) =>
            updatedPayment.paymentRequestId && pr.id === updatedPayment.paymentRequestId
              ? {
                  ...pr,
                  status: 'PAID' as const,
                  invoiceNumber: resolvedInvoice.invoiceNumber || undefined
                }
              : pr
          ),
          updatedAt: new Date().toISOString()
        };
        updatedContract = nextContract;
        const ctDocId = sanitizeDocId(nextContract.id);
        const ctPayload = {
          ...nextContract,
          id: ctDocId,
          customerName: nextContract.partnerName,
          subtotal: nextContract.subtotalValue ?? nextContract.value,
          totalValue: nextContract.value,
          remainingAmount: Math.max(0, nextContract.value - newPaidAmount)
        } as Record<string, unknown>;
        delete ctPayload.signToken;

        batch.set(doc(db, 'erp_contracts', ctDocId), sanitizeErpPayload(ctPayload), {
          merge: true
        });
      }

      let commissionStored = false;
      if (postsReceiptOnServer(currentUser)) {
        // Đọc hoa hồng trước khi cộng tiền: đọc lỗi thì phiếu còn chờ và bấm lại được.
        commissionStored = (await getDoc(doc(db, 'erp_commissions', sanitizeDocId(`com-auto-${updatedPayment.id}`)))).exists();
        // Bỏ lô ghi ở trên: máy chủ tự đọc phiếu, hợp đồng và tự cộng.
        const posted = await postReceiptOnServer({
          action: 'CONFIRM',
          paymentId: payDocId,
          seen: seenReceipt(targetPayment),
          contractId: targetContract?.id,
          invoiceNumber: resolvedInvoice.invoiceNumber,
          invoiceDate: resolvedInvoice.invoiceDate
        });
        alreadyPosted = posted.already;
        updatedPayment = { ...targetPayment, ...(posted.payment as Partial<ERPPayment>) };
        updatedContract = null;
      } else {
        await batch.commit();
      }

      setPayments((prev) => prev.map((p) => (p.id === paymentId ? updatedPayment : p)));
      if (updatedContract) {
        const finalCt = updatedContract;
        setContracts((prev) => prev.map((c) => (c.id === finalCt.id ? finalCt : c)));
      }

      // Đã cộng từ trước (ví dụ mất phản hồi lần đầu): chỉ làm nốt phần còn thiếu, không ghi đè hoa hồng đã có.
      const existingComm = commissionStored || commissions.find((cm) => cm.paymentId === updatedPayment.id);
      if (!existingComm && updatedPayment.paymentType !== 'REFUND' && updatedPayment.amount > 0) {
        const rate = 1.5;
        let commBeneficiaryId: string | undefined;
        const commRecord: ERPCommissionRecord = {
          id: `com-auto-${updatedPayment.id}`,
          code: `HH-${vietnamYear()}-${commissions.length + 101}`,
          periodLabel: quarterLabel(),
          contractId: updatedPayment.contractId,
          contractCode: updatedPayment.contractCode,
          paymentId: updatedPayment.id,
          paymentCode: updatedPayment.code,
          customerName: updatedPayment.partnerName,
          productLine: targetContract?.itemsSummary || 'Thiết bị & Giải pháp MIG',
          collectedCashAmount: updatedPayment.amount,
          commissionRatePercent: rate,
          commissionAmount: Math.round((updatedPayment.amount * rate) / 100),
          beneficiaryName: (() => {
            const owner = customers.find(
              (customer) =>
                customer.id === targetContract?.customerId || customer.name === updatedPayment.partnerName
            );
            const project = deploymentHandovers.find(
              (item) =>
                item.contractId === targetContract?.id || item.contractCode === updatedPayment.contractCode
            );
            const personName =
              project?.roleAssignments?.find((role) => role.roleTitle === 'SALES_OWNER')?.personName ||
              project?.salesOwner ||
              owner?.assignedTo ||
              '';
            const named = userAccounts.find(
              (account) => account.fullName && personName && (account.fullName === personName || personName.includes(account.fullName))
            );
            commBeneficiaryId = named?.id || currentUser?.id;
            return personName || currentUser?.fullName || 'Chưa gán account manager';
          })(),
          roleInDeal: 'Chủ trì hợp đồng',
          beneficiaryUid: commBeneficiaryId,
          status: 'PENDING_APPROVAL',
          entity: updatedPayment.entity || 'MIG',
          updatedAt: new Date().toISOString()
        };
        await upsertCommissionRecord(commRecord);
      }

      if (!alreadyPosted) {
        await recordAuditLog({
          moduleCode: 'KD08',
          actionType: 'ACCOUNTING_CASH_CONFIRM',
          targetCode: updatedPayment.code,
          summary: `Kế toán (${currentUser?.fullName}) xác nhận tiền thực thu ${updatedPayment.amount.toLocaleString('vi-VN')} đ theo phiếu ${updatedPayment.code} (HĐ ${updatedPayment.contractCode})`
        });
      }
      try {
        await bookReceiptJournal(updatedPayment.code, 'APPROVED');
      } catch (error) {
        console.warn('Không cập nhật được trạng thái định khoản phiếu thu. Sổ tiền gửi vẫn theo phiếu thu đã xác nhận.', error);
      }

      return !alreadyPosted;
    } finally {
      inFlightPaymentIdsRef.current.delete(paymentId);
    }
  };

  // Invoice-only write. Does not confirm cash or change paidAmount.
  const savePaymentInvoice = async (
    paymentOrId: string | ERPPayment,
    invoice: { invoiceNumber?: string; invoiceDate?: string }
  ): Promise<void> => {
    if (!canConfirmAccountingCash) {
      throw new Error('Chỉ Kế toán trưởng hoặc Ban Giám đốc được nhập số hóa đơn điện tử.');
    }
    const paymentId = typeof paymentOrId === 'string' ? paymentOrId : paymentOrId.id;
    const targetPayment =
      payments.find((p) => p.id === paymentId) ||
      (typeof paymentOrId === 'object' ? paymentOrId : undefined);
    if (!targetPayment) {
      throw new Error('Không tìm thấy phiếu thanh toán.');
    }
    const resolvedInvoice = resolveInvoiceWrite(invoice, targetPayment);
    const updatedAt = new Date().toISOString();
    const updatedPayment: ERPPayment = {
      ...targetPayment,
      invoiceNumber: resolvedInvoice.invoiceNumber || undefined,
      invoiceDate: resolvedInvoice.invoiceDate || undefined,
      updatedAt
    };
    const payDocId = sanitizeDocId(updatedPayment.id);
    const invoicePayload = {
      invoiceNumber: resolvedInvoice.invoiceNumber,
      invoiceDate: resolvedInvoice.invoiceDate,
      updatedAt
    };
    try {
      await updateDoc(doc(db, 'erp_payments', payDocId), invoicePayload);
    } catch (error) {
      const code = (error as { code?: string }).code || '';
      if (!code.includes('not-found')) throw error;
      await setDoc(
        doc(db, 'erp_payments', payDocId),
        sanitizeErpPayload({
          ...updatedPayment,
          id: payDocId,
          receiptCode: updatedPayment.code,
          invoiceNumber: resolvedInvoice.invoiceNumber,
          invoiceDate: resolvedInvoice.invoiceDate
        }),
        { merge: true }
      );
    }
    setPayments((prev) => prev.map((p) => (p.id === paymentId ? updatedPayment : p)));

    if (!updatedPayment.paymentRequestId) return;
    if (postsReceiptOnServer(currentUser)) {
      const shown = contractOfReceipt(contracts, updatedPayment);
      const synced = await postReceiptOnServer({ action: 'INVOICE', paymentId: payDocId, contractId: shown?.id });
      if (synced.warning) throw new Error(synced.warning);
      return;
    }
    const targetContract = contracts.find(
      (c) => c.id === updatedPayment.contractId || c.code === updatedPayment.contractCode
    );
    if (!targetContract) return;
    const nextContract: ERPContract = {
      ...targetContract,
      paymentRequests: (targetContract.paymentRequests || []).map((pr) =>
        pr.id === updatedPayment.paymentRequestId
          ? { ...pr, invoiceNumber: resolvedInvoice.invoiceNumber || undefined }
          : pr
      ),
      updatedAt
    };
    const ctDocId = sanitizeDocId(nextContract.id);
    const ctPayload = {
      ...nextContract,
      id: ctDocId,
      customerName: nextContract.partnerName,
      subtotal: nextContract.subtotalValue ?? nextContract.value,
      totalValue: nextContract.value,
      remainingAmount: Math.max(0, nextContract.value - (nextContract.paidAmount || 0))
    } as Record<string, unknown>;
    delete ctPayload.signToken;
    await setDoc(doc(db, 'erp_contracts', ctDocId), sanitizeErpPayload(ctPayload), { merge: true });
    setContracts((prev) => prev.map((c) => (c.id === nextContract.id ? nextContract : c)));
  };

  const rejectPaymentByAccounting = async (paymentOrId: string | ERPPayment, reason: string) => {
    const text = reason.trim();
    if (!canConfirmAccountingCash) {
      throw new Error('Chỉ Kế toán trưởng hoặc Ban Giám đốc được từ chối phiếu thu.');
    }
    if (!text) throw new Error('Cần nhập lý do từ chối.');
    const paymentId = typeof paymentOrId === 'string' ? paymentOrId : paymentOrId.id;
    const targetPayment =
      payments.find((item) => item.id === paymentId) ||
      (typeof paymentOrId === 'object' ? paymentOrId : undefined);
    if (!targetPayment) throw new Error('Không tìm thấy phiếu thu.');
    if (targetPayment.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' || targetPayment.status === 'CONFIRMED') {
      throw new Error('Phiếu đã xác nhận tiền về, không từ chối được.');
    }
    const updatedPayment: ERPPayment = {
      ...targetPayment,
      accountingStatus: 'REJECTED',
      status: 'REJECTED',
      rejectReason: text,
      confirmedByAccountant: currentUser?.fullName,
      confirmedAt: new Date().toLocaleString('vi-VN'),
      updatedAt: new Date().toISOString()
    };
    const payDocId = sanitizeDocId(updatedPayment.id);
    await setDoc(
      doc(db, 'erp_payments', payDocId),
      sanitizeErpPayload({ ...updatedPayment, id: payDocId, receiptCode: updatedPayment.code }),
      { merge: true }
    );
    setPayments((prev) => prev.map((item) => (item.id === paymentId ? updatedPayment : item)));
    try {
      await bookReceiptJournal(updatedPayment.code, 'REJECTED', text);
    } catch (error) {
      console.warn('Không cập nhật được trạng thái định khoản phiếu thu.', error);
    }
  };

  const addExpense = async (expense: ERPExpense) => {
    const status = canConfirmAccountingCash ? expense.status : 'PENDING';
    const next = { ...expense, status, approvedBy: status === 'APPROVED' ? expense.approvedBy : '' };
    const payload = { ...next, entryCode: next.code };
    await saveErpDocument('erp_finance_entries', payload);
    setFinanceEntries((prev) => [next, ...prev.filter((e) => e.id !== next.id)]);
  };

  const upsertFinanceEntry = async (entry: { id: string } & Record<string, unknown>, expectedUpdatedAt?: string) => {
    const code = typeof entry.code === 'string' ? entry.code : '';
    const entryCode = typeof entry.entryCode === 'string' && entry.entryCode ? entry.entryCode : code;
    const payload = { ...entry, id: entry.id, code, entryCode, updatedAt: new Date().toISOString() };
    if (expectedUpdatedAt !== undefined) {
      await saveChartCatalogueDocument(payload, expectedUpdatedAt);
    } else {
      await saveErpDocument('erp_finance_entries', payload);
    }
    setFinanceEntries((prev) => {
      const next = payload as unknown as ERPExpense;
      const exists = prev.some((item) => item.id === next.id);
      return exists ? prev.map((item) => (item.id === next.id ? { ...item, ...next } : item)) : [next, ...prev];
    });
  };

  const bookReceiptJournal = async (
    paymentCode: string,
    status: 'APPROVED' | 'REJECTED',
    rejectReason?: string
  ) => {
    const journal = financeEntries.find(
      (item) => item.voucherKind === 'PHIEU_THU' && (item.code === paymentCode || item.entryCode === paymentCode)
    );
    if (!journal || journal.status === status) return;
    await upsertFinanceEntry({
      ...journal,
      status,
      amount: journal.amount,
      entryCode: journal.entryCode || journal.code || paymentCode,
      ...(status === 'REJECTED'
        ? { rejectReason: (rejectReason || journal.rejectReason || 'Từ chối phiếu thu').trim() }
        : {})
    });
  };

  const upsertTask = async (task: ERPTask) => {
    const payload = { ...task, name: task.title, budget: 0 };
    await saveErpDocument('erp_projects', payload);
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === task.id);
      return exists ? prev.map((t) => (t.id === task.id ? task : t)) : [task, ...prev];
    });
  };

  const upsertEmployee = async (employee: ERPEmployee) => {
    const payload = { ...employee, baseSalary: 0 };
    await saveErpDocument('erp_employees', payload);
    setEmployees((prev) => {
      const exists = prev.some((e) => e.id === employee.id);
      return exists ? prev.map((e) => (e.id === employee.id ? employee : e)) : [employee, ...prev];
    });
  };

  const upsertAsset = async (asset: ERPAsset) => {
    const token =
      asset.verifyToken && asset.verifyToken.length >= 16
        ? asset.verifyToken
        : getOrGenerateDocToken(asset.id);
    inMemoryTokenByDocId.set(sanitizeDocId(asset.id), token);

    const withToken: ERPAsset = {
      ...asset,
      verifyToken: token
    };
    const payload = {
      ...withToken,
      code: withToken.assetCode,
      purchasePrice: withToken.value,
      currentBookValue: withToken.value
    } as Record<string, unknown>;
    delete payload.verifyToken;

    await saveErpDocument('erp_assets', payload as { id: string });
    await saveSigningCapabilityToken({
      token,
      docId: withToken.id,
      docType: 'asset',
      payload: withToken
    });

    setAssets((prev) => {
      const exists = prev.some((a) => a.id === withToken.id);
      return exists ? prev.map((a) => (a.id === withToken.id ? withToken : a)) : [withToken, ...prev];
    });
  };

  const upsertApproval = async (item: ERPApprovalRequest) => {
    await saveErpDocument('erp_approvals', item);
    setApprovals((prev) => {
      const exists = prev.some((a) => a.id === item.id);
      return exists ? prev.map((a) => (a.id === item.id ? item : a)) : [item, ...prev];
    });
  };

  const upsertSalesSettings = async (item: SalesApprovalSettings) => {
    if (!canEditSalesThreshold(currentUser)) {
      throw new Error('Chỉ Ban Tổng Giám đốc hoặc quản trị mới được sửa ngưỡng duyệt.');
    }
    await saveErpDocument('erp_settings', item);
    setSalesSettings((prev) => {
      const exists = prev.some((row) => row.id === item.id);
      return exists ? prev.map((row) => (row.id === item.id ? item : row)) : [item, ...prev];
    });
  };

  const upsertExecutionPlan = async (item: ExecutionPlan) => {
    await saveErpDocument('erp_execution_plans', item);
    setExecutionPlans((prev) => {
      const exists = prev.some((row) => row.id === item.id);
      return exists ? prev.map((row) => (row.id === item.id ? item : row)) : [item, ...prev];
    });
  };

  const decideApproval = async (id: string, decision: 'Đã phê duyệt' | 'Từ chối', reason?: string) => {
    const target = approvals.find((a) => a.id === id);
    if (!target) return;
    if (target.sourceType === 'erp_doc_revisions' || target.moduleCode === '21_KIEM_SOAT_TAI_LIEU') {
      if (!canDecideApprovalItem(currentUser, target, tokenCanConfirmCash)) {
        throw new Error('Bạn không có quyền phê duyệt hồ sơ này, hoặc không được tự duyệt hồ sơ do mình lập.');
      }
      if (decision === 'Từ chối' && !reason?.trim()) throw new Error('Cần nhập lý do từ chối.');
      await decideDocRevisionApproval(id, decision === 'Từ chối' ? 'reject' : 'approve', reason);
      return;
    }
    if (!canDecideApprovalItem(currentUser, target, tokenCanConfirmCash)) {
      throw new Error('Bạn không có quyền phê duyệt hồ sơ này, hoặc không được tự duyệt hồ sơ do mình lập.');
    }
    if (decision === 'Từ chối' && !reason?.trim()) {
      throw new Error('Cần nhập lý do từ chối.');
    }
    // Hồ sơ năng lực (18): phải xem nội dung tại phân hệ 18 rồi mới quyết định (hàm writeCapability).
    if (target.sourceType === 'erp_capability_docs') throw new Error('Mở phân hệ 18 để xem nội dung rồi duyệt hoặc trả lại.');
    // Đề nghị mua (08): tờ trình apr-stk- do máy chủ sở hữu, duyệt qua writeStock.
    if (target.sourceType === 'erp_stock') {
      await (await import('../lib/stockApi')).decideStockApproval(target, decision, reason);
      return;
    }
    if (isSalesProcessKind(target.kind) && !reason?.trim()) {
      throw new Error('Cần nhập ý kiến khi duyệt hoặc trả lại.');
    }
    if (target.sourceType === 'erp_attendance' && target.sourceId) {
      const uid = auth.currentUser?.uid || '';
      if (!currentUser || !uid) throw new Error('Phiên đăng nhập đã hết. Hãy đăng nhập lại.');
      await commitFromApproval({
        sourceId: target.sourceId,
        decision,
        note: reason?.trim() || '',
        actor: {
          uid,
          profileId: currentUser.id,
          name: currentUser.fullName || '',
          role: currentUser.role,
          departmentCode: currentUser.departmentCode,
          departmentName: currentUser.departmentName,
          entity: currentUser.entity,
          status: currentUser.status
        },
        approval: target
      });
      return;
    }
    if (target.kind === 'PRICE_SHEET' && decision === 'Đã phê duyệt' && !target.financeConfirm) {
      throw new Error('Chờ TCKT xác nhận giá rồi mới duyệt giá bán.');
    }
    if (decision === 'Đã phê duyệt' && headReviewBlocksApproval(target)) {
      throw new Error('Đơn R&D: chờ Trưởng phòng KD đồng ý (đánh giá khả thi, rủi ro) rồi Ban TGĐ mới duyệt.');
    }
    if (
      target.kind === 'PRICE_SHEET' &&
      decision === 'Đã phê duyệt' &&
      target.sourceType === 'erp_quotes' &&
      target.sourceId
    ) {
      const linkedQuote = quotes.find((item) => item.id === target.sourceId);
      if (linkedQuote && Math.round(target.amountVnd || 0) !== Math.round(linkedQuote.totalAmount || 0)) {
        throw new Error('Giá trên báo giá không khớp tờ trình. Kinh doanh sửa giá và trình lại.');
      }
    }
    if (
      (target.sourceType === 'erp_ecn' || target.sourceType === 'erp_ncr' || target.sourceType === 'erp_scan_events') &&
      target.sourceId
    ) {
      const sourceSnap = await getDoc(doc(db, target.sourceType, sanitizeDocId(target.sourceId)));
      if (sourceSnap.exists()) {
        const data = sourceSnap.data() as { status?: string; history?: [] };
        const to =
          decision === 'Từ chối'
            ? 'REJECTED'
            : target.sourceType === 'erp_ecn'
              ? 'APPROVED'
              : target.sourceType === 'erp_ncr'
                ? 'CLOSED'
                : 'CONFIRMED';
        await saveErpDocument(target.sourceType, {
          ...data,
          id: sanitizeDocId(target.sourceId),
          status: to,
          rejectReason: reason?.trim() || '',
          history: appendHistory(data.history, {
            by: currentUser?.fullName || 'Người duyệt',
            byUid: auth.currentUser?.uid || '',
            from: data.status || '',
            to,
            comment: reason?.trim() || decision
          }),
          updatedAt: new Date().toISOString()
        });
      }
    }
    // Lưu đồ V10.03 bước V: kế hoạch chỉ duyệt được khi Ban TGĐ đã duyệt hợp đồng (rules cũng chặn).
    if (target.kind === 'EXECUTION_PLAN' && decision === 'Đã phê duyệt') {
      const planRow = executionPlans.find((item) => item.id === target.sourceId);
      const blocked = planContractIssue(contracts.find((item) => item.id === planRow?.contractId));
      if (blocked) throw new Error(blocked);
    }
    const comment = reason?.trim() || '';
    const updated: ERPApprovalRequest = {
      ...target,
      status: decision,
      rejectReason: decision === 'Từ chối' ? comment || target.rejectReason : target.rejectReason,
      decisionComment: comment || target.decisionComment,
      approvedBy: currentUser?.fullName || 'Ban Giám Đốc MIG',
      approvedByUid: auth.currentUser?.uid || '',
      approverEntity: currentUser?.entity || '',
      approverDept: currentUser?.departmentCode || '',
      approvedAt: new Date().toLocaleString('vi-VN'),
      decidedByUid: auth.currentUser?.uid || '',
      updatedAt: new Date().toISOString()
    };
    const approved = decision === 'Đã phê duyệt';
    const sourceId = target.sourceId || '';
    // Cập nhật hồ sơ trước khi chốt tờ trình. Nếu ghi hồ sơ lỗi, tờ trình vẫn chờ để duyệt lại.
    if ((target.sourceType === 'erp_hr_office' || target.moduleCode === '25_TUYEN_DUNG_KPI') && sourceId) {
      const officeId = sanitizeDocId(sourceId);
      const officeSnap = await getDoc(doc(db, 'erp_hr_office', officeId));
      if (officeSnap.exists()) {
        const officeData = officeSnap.data() as Record<string, unknown>;
        const nextStatus = statusAfterApproval(String(officeData.kind || ''), approved);
        if (nextStatus) {
          const next: Record<string, unknown> = { ...officeData, id: officeId, status: nextStatus, up: new Date().toISOString() };
          delete next.updatedAt;
          await saveHrDoc(next as unknown as HrDoc);
          // Chỉ quyết định có lương (body.hasPay) mới đọc/ban hành phiếu lương; lỗi ở đây không chặn chốt tờ trình.
          await issueDecisionPay(officeId, officeData, nextStatus, {
            read: async (id) => (await readHrDoc(id)) as unknown as Record<string, unknown> | null,
            save: saveHrDoc,
            onError: (err) => console.warn('Không ban hành được phiếu lương kèm quyết định:', err)
          });
        }
      }
    }
    // Biên bản bàn giao tài sản (Mục 17): ghi thẻ trước, lỗi thì dừng, tờ trình vẫn chờ duyệt lại.
    if (target.sourceType === 'asset_handover' && sourceId.includes('/')) {
      const [handoverAssetId, handoverRecordId] = sourceId.split('/');
      const handoverAsset = assets.find((item) => item.id === handoverAssetId);
      if (handoverAsset) {
        const blocked = handoverApprovalIssue(handoverAsset, currentUser);
        if (blocked) throw new Error(blocked);
        try {
          await upsertAsset(applyHandoverDecision(handoverAsset, handoverRecordId, approved, new Date().toISOString()));
        } catch (error) {
          console.warn('Không ghi được kết quả duyệt lên thẻ tài sản:', error);
          throw new Error('Không ghi được kết quả lên thẻ tài sản nên chưa chốt tờ trình. Tờ trình vẫn đang chờ, vui lòng thử lại.');
        }
      }
    }
    await upsertApproval(updated);
    if ((target.sourceType === 'erp_office_admin' || target.moduleCode === '27_HANH_CHINH') && target.sourceId) {
      await syncOfficeFromApproval(target.sourceId, decision === 'Đã phê duyệt' ? 'APPROVED' : 'REJECTED').catch((err) => {
        console.warn('Không cập nhật được hồ sơ hành chính sau phê duyệt', err);
      });
    }
    if (target.sourceType === OFFICE_COLLECTION && sourceId) {
      try {
        const snap = await getDoc(doc(db, OFFICE_COLLECTION, sanitizeDocId(sourceId)));
        if (snap.exists()) {
          const data = snap.data() as { kind?: string; mode?: string; status?: string; approvalId?: string };
          const patch = (data.approvalId || '') === target.id
            ? officePatchAfterDecision(
              { kind: data.kind || '', mode: data.mode, status: data.status || '', approvalId: data.approvalId },
              approved,
              new Date().toISOString(),
              target.id
            )
            : null;
          if (patch) {
            await saveErpDocument(OFFICE_COLLECTION, {
              ...data,
              id: sanitizeDocId(sourceId),
              status: patch.status,
              ...(patch.borrowedAt ? { borrowedAt: patch.borrowedAt } : {}),
              updatedAt: new Date().toISOString(),
              updatedBy: currentUser?.fullName || 'Ban Giám đốc'
            });
          }
        }
      } catch (err) {
        console.warn('Không cập nhật được sổ công văn sau phê duyệt:', err);
      }
    }
    if (target.sourceType === 'erp_quotes' && sourceId) {
      const quote = quotes.find((q) => q.id === sourceId);
      if (quote) {
        await upsertQuote({
          ...quote,
          status: approved ? 'APPROVED' : 'REJECTED',
          marginPercent: target.marginPercent ?? quote.marginPercent,
          costTotal: target.costTotal ?? quote.costTotal,
          costLines: target.priceLines || quote.costLines,
          updatedAt: new Date().toISOString()
        });
      }
    }
    if (target.kind === 'FEASIBILITY' && sourceId) {
      const lead = leads.find((item) => item.id === sourceId);
      if (lead) {
        await upsertLead({
          ...lead,
          feasibilityStatus: approved ? 'APPROVED' : 'REJECTED',
          feasibilityApprovalId: target.id,
          feasibilityComment: comment || lead.feasibilityComment,
          updatedAt: new Date().toISOString()
        });
      }
    }
    if (target.kind === 'EXECUTION_PLAN' && sourceId) {
      const plan = executionPlans.find((item) => item.id === sourceId);
      if (plan) {
        await upsertExecutionPlan({
          ...plan,
          status: approved ? 'APPROVED' : 'REJECTED',
          rejectReason: approved ? plan.rejectReason : comment,
          approvalId: target.id,
          updatedAt: new Date().toISOString()
        });
      }
    }
    if (target.sourceType === 'erp_contracts' && sourceId) {
      const contract = contracts.find((item) => item.id === sourceId);
      if (contract) {
        await upsertContract({
          ...contract,
          approvalStatus: approved ? 'APPROVED' : 'REJECTED',
          updatedAt: new Date().toISOString()
        });
        // Bước IV: báo Ban Công nghệ và Kế toán, tạo việc cần làm (src/lib/contractKickoffSend.ts).
        if (approved) void sendContractKickoff(contract, currentUser, auth.currentUser?.uid || '', userAccounts, upsertTask);
      }
    }
    if (target.sourceType === 'payment_request' && sourceId.includes('/')) {
      const [contractId, requestId] = sourceId.split('/');
      const contract = contracts.find((item) => item.id === contractId);
      if (contract) {
        await upsertContract({
          ...contract,
          paymentRequests: (contract.paymentRequests || []).map((request) =>
            request.id === requestId
              ? { ...request, status: approved ? 'APPROVED' : 'REJECTED' }
              : request
          ),
          updatedAt: new Date().toISOString()
        });
      }
    }
    if (target.sourceType === 'acceptance' && sourceId.includes('/')) {
      const [contractId, acceptanceId] = sourceId.split('/');
      const contract = contracts.find((item) => item.id === contractId);
      if (contract) {
        await upsertContract({
          ...contract,
          acceptances: (contract.acceptances || []).map((acceptance) => {
            if (acceptance.id !== acceptanceId) return acceptance;
            if (!approved) return { ...acceptance, approvalStatus: 'REJECTED', status: 'PENDING' };
            if (canSignSeal && !acceptance.partyBSignature?.signed && mayAutoSignFor(contract.entity, currentUser?.fullName)) {
              return {
                ...acceptance,
                approvalStatus: 'APPROVED',
                status: 'SIGNED',
                partyBSignature: {
                  signed: true,
                  signerName: currentUser?.fullName || 'Ban Tổng Giám đốc',
                  signerTitle: currentUser?.title || 'Người có thẩm quyền đóng dấu',
                  signedAt: new Date().toLocaleString('vi-VN'),
                  signatureDataUrl: generateAutoSignatureDataUrl(
                    currentUser?.fullName || 'Ban Tổng Giám đốc',
                    currentUser?.title || 'Người có thẩm quyền đóng dấu',
                    true,
                    contract.entity
                  ),
                  method: 'auto',
                  hasRedSeal: true
                }
              };
            }
            return { ...acceptance, approvalStatus: 'APPROVED' };
          }),
          updatedAt: new Date().toISOString()
        });
      }
    }
    if (target.sourceType === 'erp_cms_posts' && sourceId) {
      const post = cmsPosts.find((item) => item.id === sourceId);
      if (post) {
        await upsertCmsPost({
          ...post,
          status: approved ? 'Đã xuất bản' : 'Bản nháp',
          updatedAt: new Date().toISOString()
        });
      }
    }
    if (target.sourceType === 'erp_finance_entries' && sourceId) {
      const expense = expenses.find((item) => item.id === sourceId);
      if (expense) {
        const next = {
          ...expense,
          status: approved ? 'APPROVED' as const : 'REJECTED' as const,
          approvedBy: approved ? currentUser?.fullName || expense.approvedBy : expense.approvedBy,
          rejectReason: approved ? expense.rejectReason : reason?.trim() || 'Từ chối phiếu chi',
          updatedAt: new Date().toISOString()
        };
        await saveErpDocument('erp_finance_entries', { ...next, entryCode: next.code });
        setFinanceEntries((prev) => prev.map((item) => (item.id === sourceId ? next : item)));
      }
    }
    if (target.sourceType === 'erp_employees' && sourceId) {
      const employee = employees.find((item) => item.id === sourceId);
      if (employee) {
        await upsertEmployee({
          ...employee,
          status: approved ? 'ACTIVE' : 'REJECTED',
          updatedAt: new Date().toISOString()
        });
      }
    }
    if (target.sourceType === 'erp_asset_office' && sourceId) {
      try {
        await writeAssetOfficeDocs([{ id: sourceId, merge: true, data: {
          approvalState: approved ? 'APPROVED' : 'REJECTED',
          updatedAt: new Date().toISOString(),
        } }]);
      } catch (error) {
        console.warn('Không ghi được kết quả duyệt lên hồ sơ tài sản:', error);
      }
    }
  };

  const upsertCmsPost = async (post: ERPCmsPost) => {
    await saveErpDocument('erp_cms_posts', post);
    setCmsPosts((prev) => {
      const exists = prev.some((p) => p.id === post.id);
      return exists ? prev.map((p) => (p.id === post.id ? post : p)) : [post, ...prev];
    });
  };

  const deleteCmsPost = async (id: string) => {
    if (!canDeleteRecord) {
      throw new Error('Chỉ Quản trị viên tối cao mới có quyền xóa bài viết CMS!');
    }
    await deleteErpDocument('erp_cms_posts', id);
    setCmsPosts((prev) => prev.filter((p) => p.id !== id));
  };

  // Extended KD01 - KD11 Upsert Helpers (Persisted to Firestore)
  const upsertSalesActivity = async (item: ERPSalesActivity) => {
    setSalesActivities((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_sales_activities', item);
  };

  const upsertPricePolicy = async (item: ERPPricePolicy) => {
    setPricePolicies((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_price_policies', item);
  };

  const deletePricePolicy = async (id: string) => {
    if (!canDeleteRecord) {
      throw new Error('Chỉ Quản trị viên tối cao mới có quyền xóa chính sách giá!');
    }
    await deleteErpDocument('erp_price_policies', id);
    setPricePolicies((prev) => prev.filter((x) => x.id !== id));
  };

  const upsertSiteSurvey = async (item: ERPSiteSurvey) => {
    setSiteSurveys((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_site_surveys', item);
  };

  const upsertDeploymentHandover = async (item: ERPDeploymentHandover) => {
    if (item.bomLines?.length) {
      const issue = bomLineIssues(item.bomLines);
      if (issue) throw new Error(issue);
    }
    if ((item.financials?.hardwareBomCost || 0) < 0) {
      throw new Error('Giá thành BOM không được âm.');
    }
    setDeploymentHandovers((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_deployment_handovers', item);
  };

  const upsertCustomerCareRecord = async (item: ERPCustomerCareRecord) => {
    setCustomerCareRecords((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_customer_care', item);
  };

  const upsertSalesTarget = async (item: ERPSalesTarget) => {
    setSalesTargets((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_sales_targets', item);
  };

  const upsertCommissionRecord = async (item: ERPCommissionRecord) => {
    setCommissions((prev) => {
      const exists = prev.some(
        (x) =>
          x.id === item.id ||
          (x.paymentId === item.paymentId && x.beneficiaryName === item.beneficiaryName)
      );
      return exists
        ? prev.map((x) =>
            x.id === item.id ||
            (x.paymentId === item.paymentId && x.beneficiaryName === item.beneficiaryName)
              ? item
              : x
          )
        : [item, ...prev];
    });
    await saveErpDocument('erp_commissions', item);
  };

  const upsertWarrantyTicket = async (item: ERPWarrantyTicket) => {
    const linkedCustomer =
      customers.find((entry) => entry.id === item.customerId) ||
      customers.find((entry) => entry.name === item.customerName) ||
      INITIAL_CUSTOMERS.find((entry) => entry.id === item.customerId || entry.name === item.customerName);
    const portalEmails = viewerEmailsFromSources(
      item.viewerEmails,
      [item.customerEmail, linkedCustomer?.email]
    );
    const payload = {
      ...item,
      ticketCode: item.code,
      customerEmail: portalEmails[0] || item.customerEmail,
      viewerEmails: portalEmails
    };
    await saveErpDocument('erp_warranty_tickets', payload);
    const stored: ERPWarrantyTicket = {
      ...item,
      customerEmail: payload.customerEmail,
      viewerEmails: payload.viewerEmails
    };
    setWarrantyTickets((prev) => {
      const exists = prev.some((x) => x.id === stored.id);
      return exists ? prev.map((x) => (x.id === stored.id ? stored : x)) : [stored, ...prev];
    });
  };

  const upsertMaintenanceSchedule = async (item: ERPMaintenanceSchedule) => {
    setMaintenanceSchedules((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_maintenance_schedules', item);
  };

  const deleteDocById = async (collectionName: string, id: string) => {
    if (!canDeleteRecord) {
      throw new Error('Từ chối truy cập: Chỉ Quản trị viên tối cao mới có quyền xóa bản ghi hệ thống!');
    }
    await deleteErpDocument(collectionName, id);
    if (collectionName === 'erp_users') {
      setUserAccounts((prev) => prev.filter((u) => u.id !== id));
    }
  };

  const openOnlineSigning = (
    type: SigningDocumentType,
    docId: string,
    subId?: string,
    token?: string
  ) => {
    let resolvedToken = token;
    if (!resolvedToken) {
      if (type === 'quote') {
        const q = quotes.find((x) => x.id === docId || x.code === docId);
        resolvedToken = q?.signToken || (q ? getOrGenerateDocToken(q.id) : undefined);
        if (q && resolvedToken && quoteMayPublish(q)) {
          saveSigningCapabilityToken({
            token: resolvedToken,
            docId: q.id,
            docType: 'quote',
            payload: q
          });
        }
      } else {
        const c = contracts.find((x) => x.id === docId || x.code === docId);
        resolvedToken = c?.signToken || (c ? getOrGenerateDocToken(c.id) : undefined);
        if (c && resolvedToken) {
          saveSigningCapabilityToken({
            token: resolvedToken,
            docId: c.id,
            docType: 'contract',
            payload: c
          });
        }
      }
    }
    setActiveSigningTarget({ type, docId, subId, token: resolvedToken });
  };

  const closeOnlineSigning = () => {
    setActiveSigningTarget(null);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const openAssetVerification = (assetIdOrCode: string) => {
    const matched = assets.find((a) => a.assetCode === assetIdOrCode || a.id === assetIdOrCode);
    if (matched) {
      const token = matched.verifyToken || getOrGenerateDocToken(matched.id);
      saveSigningCapabilityToken({
        token,
        docId: matched.id,
        docType: 'asset',
        payload: matched
      });
    }
    setActiveAssetVerifyId(assetIdOrCode);
  };

  const closeAssetVerification = () => {
    setActiveAssetVerifyId(null);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const getPublicSigningUrl = (type: SigningDocumentType, docId: string, subId?: string): string => {
    const baseUrl = window.location.origin + window.location.pathname;
    const paramMap: Record<SigningDocumentType, string> = {
      quote: 'quoteSignId',
      contract: 'contractSignId',
      acceptance: 'acceptanceSignId',
      handover: 'handoverSignId',
      paymentRequest: 'paymentRequestSignId',
      liquidation: 'liquidationSignId'
    };
    const paramName = paramMap[type];

    let token = '';
    if (type === 'quote') {
      const q = quotes.find((x) => x.id === docId || x.code === docId);
      token = q?.signToken || (q ? getOrGenerateDocToken(q.id) : '');
      if (q && token && quoteMayPublish(q)) {
        saveSigningCapabilityToken({
          token,
          docId: q.id,
          docType: 'quote',
          payload: q
        });
      }
    } else {
      const c = contracts.find((x) => x.id === docId || x.code === docId);
      token = c?.signToken || (c ? getOrGenerateDocToken(c.id) : '');
      if (c && token) {
        saveSigningCapabilityToken({
          token,
          docId: c.id,
          docType: 'contract',
          payload: c
        });
      }
    }

    if (subId && (type === 'acceptance' || type === 'handover') && token) {
      const contract = contracts.find((item) => item.id === docId || item.code === docId);
      const acceptance = contract?.acceptances?.find((item) => item.id === subId);
      if (contract && acceptance) {
        void saveSigningSecretOnly(acceptance.id, type, token);
        saveErpDocument('erp_acceptances', {
          ...acceptance,
          id: acceptance.id,
          contractId: contract.id,
          customerName: contract.partnerName,
          customerEmail: contract.customerEmail || '',
          viewerEmails: contract.viewerEmails || [],
          updatedAt: new Date().toISOString()
        }).catch(() => {});
      }
    }

    const params = new URLSearchParams();
    params.set(paramName, docId);
    if (subId) params.set('subId', subId);
    if (token) params.set('token', token);
    return `${baseUrl}?${params.toString()}`;
  };

  const getPublicAssetQrUrl = (assetCode: string): string => {
    const baseUrl = window.location.origin + window.location.pathname;
    const matched = assets.find((a) => a.assetCode === assetCode || a.id === assetCode);
    const token = matched?.verifyToken || (matched ? getOrGenerateDocToken(matched.id) : '');
    if (matched && token) {
      saveSigningCapabilityToken({
        token,
        docId: matched.id,
        docType: 'asset',
        payload: matched
      });
    }
    const params = new URLSearchParams();
    params.set('assetVerify', assetCode);
    if (token) params.set('token', token);
    return `${baseUrl}?${params.toString()}`;
  };


  return (
    <ERPContext.Provider
      value={{
        customers,
        leads,
        quotes,
        contracts,
        payments,
        expenses,
        financeEntries,
        financeLedgerReady,
        financeLedgerFailed,
        tasks,
        employees,
        assets,
        userAccounts,
        deptPermissions,
        loginLogs,
        approvals,
        salesSettings,
        executionPlans,
        cmsPosts,
        salesActivities,
        pricePolicies,
        siteSurveys,
        surveys: siteSurveys,
        deploymentHandovers,
        customerCareRecords,
        salesTargets,
        commissions,
        warrantyTickets,
        maintenanceSchedules,
        auditLogs,
        isSynced,
        isFirestoreReady: isSynced,
        isProfileLinked,
        currentUser,
        isSupremeAdmin,
        allowedSubsystems,
        canAccessSubsystem,
        canCreateEdit,
        canApprove,
        canSignSeal,
        canExportPrint,
        canDeleteRecord,
        canConfirmAccountingCash,
        canApproveDiscountOrContract,
        canViewCostAndProfit,
        canEditListPrice,
        canEditCostPrice,
        canEditDiscountCap,
        canViewCommission,
        canSelectAllEntities,
        loginWithCredentials,
        loginWithGoogle,
        loginWithEmailQuick,
        sendPasswordReset,
        logoutUser,
        notePasswordChanged,
        upsertCustomer,
        upsertLead,
        upsertQuote,
        convertQuoteToContract,
        upsertContract,
        addPayment,
        upsertPayment: addPayment,
        confirmPaymentByAccounting,
        rejectPaymentByAccounting,
        savePaymentInvoice,
        addExpense,
        upsertFinanceEntry,
        upsertTask,
        upsertEmployee,
        upsertAsset,
        upsertUserAccount,
        upsertDeptPermission,
        addLoginLog,
        upsertApproval,
        upsertSalesSettings,
        upsertExecutionPlan,
        decideApproval,
        upsertCmsPost,
        deleteCmsPost,
        deleteDocById,
        upsertSalesActivity,
        upsertPricePolicy,
        deletePricePolicy,
        upsertSiteSurvey,
        upsertSurvey: upsertSiteSurvey,
        upsertDeploymentHandover,
        upsertCustomerCareRecord,
        upsertCustomerCare: upsertCustomerCareRecord,
        upsertSalesTarget,
        upsertCommissionRecord,
        upsertCommission: upsertCommissionRecord,
        upsertWarrantyTicket,
        upsertMaintenanceSchedule,
        recordAuditLog,
        activeSigningTarget,
        openOnlineSigning,
        closeOnlineSigning,
        activeAssetVerifyId,
        openAssetVerification,
        closeAssetVerification,
        openAssetQrVerify: openAssetVerification,
        closeAssetQrVerify: closeAssetVerification,
        getPublicSigningUrl,
        getPublicAssetQrUrl
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) {
    throw new Error('useERP must be used within an ERPProvider');
  }
  return ctx;
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
