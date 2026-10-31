import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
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
  ERPAuditLog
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
  ALL_SUBSYSTEM_CODES
} from '../data/rbacSeedData';
import {
  auth,
  subscribeErpCollection,
  saveErpDocument,
  saveErpDocumentsBatch,
  deleteErpDocument,
  signInWithGooglePopup
} from '../lib/firebase';
import { COMPANY_CONFIG, generateAutoSignatureDataUrl } from '../config/company';

interface ActiveSigningTarget {
  type: SigningDocumentType;
  docId: string;
  subId?: string;
}

interface ERPContextValue {
  customers: ERPCustomer[];
  leads: ERPLead[];
  quotes: ERPQuote[];
  contracts: ERPContract[];
  payments: ERPPayment[];
  expenses: ERPExpense[];
  tasks: ERPTask[];
  employees: ERPEmployee[];
  assets: ERPAsset[];
  userAccounts: ERPUserAccount[];
  deptPermissions: ERPDepartmentPermission[];
  loginLogs: ERPLoginLog[];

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

  // Auth & RBAC State
  currentUser: ERPUserAccount | null;
  isSupremeAdmin: boolean;
  allowedSubsystems: string[];
  canAccessSubsystem: (code: string) => boolean;
  canConfirmAccountingCash: boolean;
  canApproveDiscountOrContract: boolean;
  canViewCostAndProfit: boolean;
  canViewCommission: boolean;
  canSelectAllEntities: boolean;
  loginWithCredentials: (usernameOrEmail: string, passwordInput: string) => Promise<ERPUserAccount>;
  loginWithGoogle: (adminPasswordInput?: string) => Promise<ERPUserAccount>;
  loginWithEmailQuick: (email: string, passwordInput?: string) => Promise<ERPUserAccount>;
  changeMyPassword: (oldPassword: string, newPassword: string) => Promise<void>;
  logoutUser: () => Promise<void>;

  // CRUD & Business Actions
  upsertCustomer: (customer: ERPCustomer) => Promise<void>;
  upsertLead: (lead: ERPLead) => Promise<void>;
  upsertQuote: (quote: ERPQuote) => Promise<void>;
  convertQuoteToContract: (quote: ERPQuote) => Promise<{ contract: ERPContract; alreadyExisted: boolean }>;
  upsertContract: (contract: ERPContract) => Promise<void>;
  addPayment: (payment: ERPPayment) => Promise<void>;
  upsertPayment: (payment: ERPPayment) => Promise<void>;
  confirmPaymentByAccounting: (paymentOrId: string | ERPPayment, invoiceNumber?: string) => Promise<boolean>;
  addExpense: (expense: ERPExpense) => Promise<void>;
  upsertTask: (task: ERPTask) => Promise<void>;
  upsertEmployee: (employee: ERPEmployee) => Promise<void>;
  upsertAsset: (asset: ERPAsset) => Promise<void>;
  upsertUserAccount: (user: ERPUserAccount) => Promise<void>;
  upsertDeptPermission: (perm: ERPDepartmentPermission) => Promise<void>;
  addLoginLog: (log: ERPLoginLog) => Promise<void>;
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
  openOnlineSigning: (type: SigningDocumentType, docId: string, subId?: string) => void;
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

const STORAGE_KEY_AUTH_SESSION = 'mig_erp_authenticated_session_v4';
const SESSION_MAX_TTL_MS = 12 * 60 * 60 * 1000; // 12 giờ bảo mật phiên
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 60 * 1000; // Khóa 60 giây khi nhập sai quá 5 lần

function safeCompareStrings(a: string, b: string): boolean {
  const strA = String(a);
  const strB = String(b);
  let diff = strA.length ^ strB.length;
  const maxLen = Math.max(strA.length, strB.length);
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < strA.length ? strA.charCodeAt(i) : 0;
    const codeB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

function computeSessionSignature(user: ERPUserAccount, issuedAt: number): string {
  const isRoot =
    user.email.toLowerCase() === 'caoanh104@gmail.com' ||
    user.id === 'usr-supreme-caoanh';
  const effectivePass = user.password || (isRoot ? 'Caoanh@104' : 'Mig@2026');
  const raw = `${user.id}|${user.email.toLowerCase()}|${user.role}|${user.status}|${effectivePass}|${issuedAt}|MIG_SEC_2026`;
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function normalizeCollectionItemInMemory<T>(colName: string, item: T): T {
  const raw = item as Record<string, unknown>;
  const copy: Record<string, unknown> = { ...raw };
  if (
    typeof copy.fullName === 'string' &&
    (copy.fullName.includes('Cao Ánh') || copy.fullName.includes('Cao Anh'))
  ) {
    copy.fullName = 'Quản Trị Viên Hệ Thống';
  }
  if (
    typeof copy.leadName === 'string' &&
    (copy.leadName.includes('Cao Ánh') || copy.leadName.includes('Cao Anh'))
  ) {
    copy.leadName = 'TS. Hà Trần Minh • ThS. Sử Từ Tân';
  }
  if (
    typeof copy.actorName === 'string' &&
    (copy.actorName.includes('Cao Ánh') || copy.actorName.includes('Cao Anh'))
  ) {
    copy.actorName = 'Ban Tổng Giám Đốc MIG';
    copy.actorEmail = 'bantonggiamdoc@mig.com.vn';
  }
  if (colName === 'erp_login_logs') {
    const logEmail = typeof copy.email === 'string' ? copy.email.toLowerCase() : '';
    if (logEmail.includes('caoanh104')) {
      copy.email = 'admin@mig.com.vn';
      copy.fullName = 'Quản Trị Viên Hệ Thống';
    }
  }
  if (colName === 'erp_users') {
    const emailStr = typeof copy.email === 'string' ? copy.email.toLowerCase() : '';
    const matchedSeed = INITIAL_USERS.find(
      (su) => su.id === copy.id || su.email.toLowerCase() === emailStr
    );
    if (emailStr === 'caoanh104@gmail.com') {
      copy.fullName = 'Quản Trị Viên Hệ Thống';
      copy.title = 'Quản Trị Hệ Thống & Phân Quyền Bảo Mật';
      copy.role = 'SUPREME_ADMIN';
    }
    if (!copy.username) {
      copy.username =
        emailStr === 'caoanh104@gmail.com'
          ? 'admin'
          : matchedSeed?.username || (emailStr ? emailStr.split('@')[0] : 'user');
    }
    if (!copy.password) {
      copy.password =
        emailStr === 'caoanh104@gmail.com'
          ? 'Caoanh@104'
          : matchedSeed?.password || 'Mig@2026';
    }
  }
  return copy as T;
}

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [customers, setCustomers] = useState<ERPCustomer[]>(INITIAL_CUSTOMERS);
  const [leads, setLeads] = useState<ERPLead[]>(INITIAL_LEADS);
  const [quotes, setQuotes] = useState<ERPQuote[]>(INITIAL_QUOTES);
  const [contracts, setContracts] = useState<ERPContract[]>(INITIAL_CONTRACTS);
  const [payments, setPayments] = useState<ERPPayment[]>(INITIAL_PAYMENTS);
  const [expenses, setExpenses] = useState<ERPExpense[]>(INITIAL_EXPENSES);
  const [tasks, setTasks] = useState<ERPTask[]>(INITIAL_TASKS);
  const [employees, setEmployees] = useState<ERPEmployee[]>(INITIAL_EMPLOYEES);
  const [assets, setAssets] = useState<ERPAsset[]>(INITIAL_ASSETS);
  const [userAccounts, setUserAccounts] = useState<ERPUserAccount[]>(INITIAL_USERS);
  const [deptPermissions, setDeptPermissions] = useState<ERPDepartmentPermission[]>(INITIAL_DEPT_PERMISSIONS);
  const [loginLogs, setLoginLogs] = useState<ERPLoginLog[]>(INITIAL_LOGIN_LOGS);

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

  const [isSynced, setIsSynced] = useState(false);

  const loginRateLimitRef = React.useRef<{ failedAttempts: number; lockedUntil: number }>({
    failedAttempts: 0,
    lockedUntil: 0
  });

  // Verify cryptographic session signature & TTL on boot
  const [currentUser, setCurrentUser] = useState<ERPUserAccount | null>(() => {
    try {
      const rawSession = localStorage.getItem(STORAGE_KEY_AUTH_SESSION);
      if (!rawSession) return null;
      const parsed = JSON.parse(rawSession) as {
        email?: string;
        verified?: boolean;
        at?: number;
        sig?: string;
      };
      if (!parsed?.email || !parsed?.verified || !parsed?.at || !parsed?.sig) {
        localStorage.removeItem(STORAGE_KEY_AUTH_SESSION);
        return null;
      }
      if (Date.now() - parsed.at > SESSION_MAX_TTL_MS) {
        localStorage.removeItem(STORAGE_KEY_AUTH_SESSION);
        return null;
      }
      const savedEmail = parsed.email.toLowerCase();
      const matched = INITIAL_USERS.find(
        (u) =>
          u.status === 'ACTIVE' &&
          (u.email.toLowerCase() === savedEmail ||
            u.alternateEmails?.some((a) => a.toLowerCase() === savedEmail))
      );
      if (!matched) return null;
      const expectedSig = computeSessionSignature(matched, parsed.at);
      if (!safeCompareStrings(parsed.sig, expectedSig)) {
        localStorage.removeItem(STORAGE_KEY_AUTH_SESSION);
        return null;
      }
      return matched;
    } catch {
      return null;
    }
  });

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
    const assetVerify = params.get('assetVerify');

    if (quoteSignId) {
      setActiveSigningTarget({ type: 'quote', docId: quoteSignId });
    } else if (contractSignId) {
      setActiveSigningTarget({ type: 'contract', docId: contractSignId });
    } else if (acceptanceSignId) {
      setActiveSigningTarget({ type: 'acceptance', docId: acceptanceSignId, subId });
    } else if (handoverSignId) {
      setActiveSigningTarget({ type: 'handover', docId: handoverSignId, subId });
    } else if (paymentRequestSignId) {
      setActiveSigningTarget({ type: 'paymentRequest', docId: paymentRequestSignId, subId });
    } else if (liquidationSignId) {
      setActiveSigningTarget({ type: 'liquidation', docId: liquidationSignId, subId });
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
    if (clean === 'admin' || clean === 'caoanh104' || clean === 'caoanh104@gmail.com' || clean === 'caoanh104@gmai.com') {
      return accountsList.find(
        (u) =>
          u.email.toLowerCase() === 'caoanh104@gmail.com' ||
          u.id === 'usr-supreme-caoanh'
      );
    }
    return accountsList.find(
      (u) =>
        u.email.toLowerCase() === clean ||
        (u.username && u.username.toLowerCase() === clean) ||
        u.alternateEmails?.some((alt) => alt.toLowerCase() === clean)
    );
  };

  // Real-time session validation against Firestore user status & password changes
  useEffect(() => {
    if (currentUser) {
      const updated = resolveAccountByIdentifier(currentUser.email, userAccounts);
      if (updated) {
        if (updated.status === 'LOCKED') {
          setCurrentUser(null);
          localStorage.removeItem(STORAGE_KEY_AUTH_SESSION);
          return;
        }
        try {
          const rawSession = localStorage.getItem(STORAGE_KEY_AUTH_SESSION);
          if (rawSession) {
            const parsed = JSON.parse(rawSession) as { at?: number; sig?: string };
            if (parsed?.at && parsed?.sig) {
              const expectedSig = computeSessionSignature(updated, parsed.at);
              if (!safeCompareStrings(parsed.sig, expectedSig)) {
                // Password or role was changed remotely -> revoke stale session
                setCurrentUser(null);
                localStorage.removeItem(STORAGE_KEY_AUTH_SESSION);
                return;
              }
            }
          }
        } catch {
          // Ignore parse errors
        }
        setCurrentUser(updated);
      }
    }
  }, [userAccounts]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.email) {
        const email = fbUser.email.trim().toLowerCase();
        const isCaoAnh = email === 'caoanh104@gmail.com' || email === 'caoanh104@gmai.com';
        if (!isCaoAnh) {
          return;
        }
      }
    });
    return () => unsubAuth();
  }, []);

  const seededFlagsRef = React.useRef<Record<string, boolean>>({});

  // 1. Core Auth & RBAC Subscriptions (Lightweight — active so login & public signing work seamlessly)
  useEffect(() => {
    const syncCollection = <T extends { id: string }>(
      colName: string,
      seedItems: T[],
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      return subscribeErpCollection<T>(colName, async (items) => {
        if (items.length === 0 && !seededFlagsRef.current[colName]) {
          seededFlagsRef.current[colName] = true;
          setter(seedItems);
          saveErpDocumentsBatch(colName, seedItems).catch((err) => {
            console.warn(`Batch seed warning for ${colName}:`, err);
          });
        } else if (items.length > 0) {
          const normalized = items.map((it) => normalizeCollectionItemInMemory(colName, it));
          setter(normalized);
          setIsSynced(true);
        }
      });
    };

    const unsubs = [
      syncCollection('erp_users', INITIAL_USERS, setUserAccounts),
      syncCollection('erp_department_permissions', INITIAL_DEPT_PERMISSIONS, setDeptPermissions)
    ];

    if (activeSigningTarget) {
      unsubs.push(
        syncCollection('erp_quotes', INITIAL_QUOTES, setQuotes),
        syncCollection('erp_contracts', INITIAL_CONTRACTS, setContracts)
      );
    }

    if (activeAssetVerifyId) {
      unsubs.push(syncCollection('erp_assets', INITIAL_ASSETS, setAssets));
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [Boolean(activeSigningTarget), Boolean(activeAssetVerifyId)]);

  // 2. Heavy Operational ERP Subscriptions (Auth-Gated: Only subscribe when user is logged in to support 10,000+ concurrent users without listener exhaustion)
  useEffect(() => {
    if (!currentUser || currentUser.status === 'LOCKED') {
      return;
    }

    const syncCollection = <T extends { id: string }>(
      colName: string,
      seedItems: T[],
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      return subscribeErpCollection<T>(colName, async (items) => {
        if (items.length === 0 && !seededFlagsRef.current[colName]) {
          seededFlagsRef.current[colName] = true;
          setter(seedItems);
          saveErpDocumentsBatch(colName, seedItems).catch((err) => {
            console.warn(`Batch seed warning for ${colName}:`, err);
          });
        } else if (items.length > 0) {
          const normalized = items.map((it) => normalizeCollectionItemInMemory(colName, it));
          setter(normalized);
          setIsSynced(true);
        }
      });
    };

    const unsubs = [
      syncCollection('erp_customers', INITIAL_CUSTOMERS, setCustomers),
      syncCollection('erp_leads', INITIAL_LEADS, setLeads),
      syncCollection('erp_quotes', INITIAL_QUOTES, setQuotes),
      syncCollection('erp_contracts', INITIAL_CONTRACTS, setContracts),
      syncCollection('erp_payments', INITIAL_PAYMENTS, setPayments),
      syncCollection('erp_expenses', INITIAL_EXPENSES, setExpenses),
      syncCollection('erp_tasks', INITIAL_TASKS, setTasks),
      syncCollection('erp_employees', INITIAL_EMPLOYEES, setEmployees),
      syncCollection('erp_assets', INITIAL_ASSETS, setAssets),
      syncCollection('erp_login_logs', INITIAL_LOGIN_LOGS, setLoginLogs),
      syncCollection('erp_sales_activities', INITIAL_SALES_ACTIVITIES, setSalesActivities),
      syncCollection('erp_price_policies', INITIAL_PRICE_POLICIES, setPricePolicies),
      syncCollection('erp_surveys', INITIAL_SURVEYS, setSiteSurveys),
      syncCollection('erp_deployment_handovers', INITIAL_DEPLOYMENT_HANDOVERS, setDeploymentHandovers),
      syncCollection('erp_customer_care', INITIAL_CUSTOMER_CARE, setCustomerCareRecords),
      syncCollection('erp_sales_targets', INITIAL_SALES_TARGETS, setSalesTargets),
      syncCollection('erp_commissions', INITIAL_COMMISSIONS, setCommissions),
      syncCollection('erp_warranty_tickets', INITIAL_WARRANTY_TICKETS, setWarrantyTickets),
      syncCollection('erp_maintenance_schedules', INITIAL_MAINTENANCE_SCHEDULES, setMaintenanceSchedules),
      syncCollection('erp_audit_logs', INITIAL_AUDIT_LOGS, setAuditLogs)
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUser?.id, currentUser?.status]);

  // Compute RBAC permissions for currentUser - Only caoanh104@gmail.com is Supreme Admin
  const isSupremeAdmin = Boolean(
    currentUser &&
      (currentUser.email.toLowerCase() === 'caoanh104@gmail.com' ||
        currentUser.email.toLowerCase() === 'caoanh104@gmai.com' ||
        currentUser.role === 'SUPREME_ADMIN')
  );

  // Expand legacy 04_CRM and 05_BAO_GIA_HOP_DONG permissions to KD01-KD11 so existing Firestore permissions remain compatible
  const allowedSubsystems: string[] = React.useMemo(() => {
    if (!currentUser) return [];
    if (isSupremeAdmin) {
      return Array.from(new Set([...ALL_SUBSYSTEM_CODES, '04_CRM', '05_BAO_GIA_HOP_DONG']));
    }
    const deptPerm = deptPermissions.find((d) => d.deptCode === currentUser.departmentCode);
    const deptSubs = deptPerm?.allowedSubsystems || ['01_DIEU_HANH'];
    const customSubs = currentUser.customSubsystems || [];
    const baseSet = new Set<string>([...deptSubs, ...customSubs]);

    if (baseSet.has('04_CRM') || currentUser.departmentCode === 'PHONG_KINH_DOANH') {
      ['KD01', 'KD02', 'KD03', 'KD04', 'KD05', 'KD06', 'KD07', 'KD08', 'KD09', 'KD10', 'KD11'].forEach((c) =>
        baseSet.add(c)
      );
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
    return Array.from(baseSet);
  }, [currentUser, isSupremeAdmin, deptPermissions]);

  const canAccessSubsystem = (code: string): boolean => {
    if (!currentUser || currentUser.status === 'LOCKED') return false;
    if (isSupremeAdmin) return true;
    return allowedSubsystems.includes(code);
  };

  // Granular Role & Department Capabilities
  const canConfirmAccountingCash = Boolean(
    isSupremeAdmin ||
      currentUser?.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN' ||
      currentUser?.departmentCode === 'BAN_TONG_GIAM_DOC'
  );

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
      entity: params.entity || currentUser?.entity || 'MIG',
      moduleCode: params.moduleCode || params.subsystem || 'KD01',
      subsystem: params.subsystem || params.moduleCode || 'KD01',
      actionType: params.actionType || params.action || 'DATA_IMPORT_OR_CONVERT',
      action: params.action || params.actionType || 'DATA_IMPORT_OR_CONVERT',
      targetId: params.targetId,
      targetCode: params.targetCode,
      summary: params.summary
    };
    setAuditLogs((prev) => [newLog, ...prev]);
    await saveErpDocument('erp_audit_logs', newLog);
  };

  const addLoginLog = async (log: ERPLoginLog) => {
    setLoginLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)]);
    await saveErpDocument('erp_login_logs', log);
  };

  const persistAuthenticatedSession = (account: ERPUserAccount) => {
    const issuedAt = Date.now();
    const sig = computeSessionSignature(account, issuedAt);
    localStorage.setItem(
      STORAGE_KEY_AUTH_SESSION,
      JSON.stringify({
        email: account.email,
        verified: true,
        at: issuedAt,
        sig
      })
    );
  };

  const checkAndRecordBruteForce = (failed: boolean) => {
    const now = Date.now();
    if (loginRateLimitRef.current.lockedUntil > now) {
      const waitSec = Math.ceil((loginRateLimitRef.current.lockedUntil - now) / 1000);
      throw new Error(
        `Hệ thống tạm khóa đăng nhập trong ${waitSec} giây để chống dò mật khẩu (Brute-Force Protection). Vui lòng thử lại sau!`
      );
    }
    if (failed) {
      loginRateLimitRef.current.failedAttempts += 1;
      if (loginRateLimitRef.current.failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        loginRateLimitRef.current.lockedUntil = now + LOGIN_LOCKOUT_MS;
        loginRateLimitRef.current.failedAttempts = 0;
        throw new Error(
          'Cảnh báo bảo mật: Nhập sai quá 5 lần liên tiếp! Cổng đăng nhập tạm khóa 60 giây để bảo vệ hệ thống.'
        );
      }
    } else {
      loginRateLimitRef.current.failedAttempts = 0;
      loginRateLimitRef.current.lockedUntil = 0;
    }
  };

  const upsertUserAccount = async (user: ERPUserAccount) => {
    // RBAC Guard: Only Supreme Admin or the user updating their own profile/password can write to erp_users
    const isSelfUpdate = currentUser && currentUser.id === user.id;
    if (currentUser && !isSupremeAdmin && !isSelfUpdate) {
      throw new Error('Từ chối truy cập: Chỉ Quản trị viên tối cao mới có quyền cấp phát hoặc sửa đổi tài khoản!');
    }
    setUserAccounts((prev) => {
      const exists = prev.some((u) => u.id === user.id);
      return exists ? prev.map((u) => (u.id === user.id ? user : u)) : [user, ...prev];
    });
    await saveErpDocument('erp_users', user);
  };

  const upsertDeptPermission = async (perm: ERPDepartmentPermission) => {
    if (!isSupremeAdmin) {
      throw new Error('Từ chối truy cập: Chỉ Quản trị viên tối cao mới có quyền thay đổi ma trận phân quyền phòng ban!');
    }
    setDeptPermissions((prev) => {
      const exists = prev.some((p) => p.id === perm.id);
      return exists ? prev.map((p) => (p.id === perm.id ? perm : p)) : [perm, ...prev];
    });
    await saveErpDocument('erp_department_permissions', perm);
  };

  const loginWithCredentials = async (
    usernameOrEmail: string,
    passwordInput: string
  ): Promise<ERPUserAccount> => {
    checkAndRecordBruteForce(false);

    const cleanInput = usernameOrEmail.trim().toLowerCase();
    const pass = passwordInput.trim();
    const nowStr = new Date().toLocaleString('vi-VN');

    if (!cleanInput || !pass) {
      throw new Error('Vui lòng nhập đầy đủ Tên đăng nhập (Username / Email) và Mật khẩu!');
    }

    const existing = resolveAccountByIdentifier(cleanInput, userAccounts);

    if (!existing) {
      checkAndRecordBruteForce(true);
      throw new Error(
        'Tài khoản (Username / Email) chưa được cấp quyền truy cập hệ thống!'
      );
    }

    if (existing.status === 'LOCKED') {
      throw new Error('Tài khoản này đã bị khóa quyền đăng nhập!');
    }

    const isRootAdmin =
      existing.email.toLowerCase() === 'caoanh104@gmail.com' ||
      existing.id === 'usr-supreme-caoanh';
    const expectedPass = existing.password || (isRootAdmin ? 'Caoanh@104' : 'Mig@2026');
    const isPassValid = safeCompareStrings(pass, expectedPass);

    if (!isPassValid) {
      checkAndRecordBruteForce(true);
      throw new Error('Mật khẩu đăng nhập không chính xác! Vui lòng kiểm tra lại.');
    }

    checkAndRecordBruteForce(false);

    const activeAcc: ERPUserAccount = {
      ...existing,
      fullName: isRootAdmin ? 'Quản Trị Viên Hệ Thống' : existing.fullName,
      lastLoginAt: nowStr,
      loginCount: (existing.loginCount || 0) + 1,
      updatedAt: new Date().toISOString()
    };

    setCurrentUser(activeAcc);
    persistAuthenticatedSession(activeAcc);
    await saveErpDocument('erp_users', activeAcc);

    if (!isRootAdmin) {
      await addLoginLog({
        id: `log-${Date.now()}`,
        email: activeAcc.email,
        fullName: activeAcc.fullName,
        role: activeAcc.role,
        departmentName: activeAcc.departmentName,
        authMethod: 'Xác thực Quản trị (Username & Password)',
        timestamp: nowStr,
        status: 'SUCCESS'
      });
    }

    return activeAcc;
  };

  const loginWithGoogle = async (adminPasswordInput?: string): Promise<ERPUserAccount> => {
    checkAndRecordBruteForce(false);

    const rootAdminAccount =
      resolveAccountByIdentifier('caoanh104@gmail.com', userAccounts) || INITIAL_USERS[0];
    const expectedAdminPass = rootAdminAccount.password || 'Caoanh@104';

    if (adminPasswordInput !== undefined) {
      const cleanPass = adminPasswordInput.trim();
      const validPass = safeCompareStrings(cleanPass, expectedAdminPass);
      if (!validPass) {
        checkAndRecordBruteForce(true);
        throw new Error(
          'Mật khẩu xác thực Quản trị không chính xác!'
        );
      }
    }

    const cred = await signInWithGooglePopup();
    const fbUser = cred.user;
    const email = (fbUser.email || '').trim().toLowerCase();
    const nowStr = new Date().toLocaleString('vi-VN');

    const isRootAdminGoogle =
      email === 'caoanh104@gmail.com' || email === 'caoanh104@gmai.com';

    if (!isRootAdminGoogle) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut error
      }
      checkAndRecordBruteForce(true);
      throw new Error(
        'Từ chối truy cập! Tài khoản Google này không có quyền Quản trị tối cao. Vui lòng đăng nhập bằng Username & Password được cấp.'
      );
    }

    checkAndRecordBruteForce(false);

    const activeAcc: ERPUserAccount = {
      ...rootAdminAccount,
      email: 'caoanh104@gmail.com',
      fullName: 'Quản Trị Viên Hệ Thống',
      role: 'SUPREME_ADMIN',
      avatarUrl: fbUser.photoURL || rootAdminAccount.avatarUrl,
      lastLoginAt: nowStr,
      loginCount: (rootAdminAccount.loginCount || 0) + 1,
      updatedAt: new Date().toISOString()
    };

    setCurrentUser(activeAcc);
    persistAuthenticatedSession(activeAcc);
    await saveErpDocument('erp_users', activeAcc);

    return activeAcc;
  };

  const changeMyPassword = async (oldPassword: string, newPassword: string): Promise<void> => {
    if (!currentUser) {
      throw new Error('Vui lòng đăng nhập trước khi đổi mật khẩu!');
    }
    const cleanOld = oldPassword.trim();
    const cleanNew = newPassword.trim();
    if (!cleanNew || cleanNew.length < 4) {
      throw new Error('Mật khẩu mới phải có ít nhất 4 ký tự!');
    }
    const isRootAdmin =
      currentUser.email.toLowerCase() === 'caoanh104@gmail.com' ||
      currentUser.id === 'usr-supreme-caoanh';
    const currentExpected = currentUser.password || (isRootAdmin ? 'Caoanh@104' : 'Mig@2026');
    if (!safeCompareStrings(cleanOld, currentExpected)) {
      throw new Error('Mật khẩu hiện tại không chính xác!');
    }

    const updatedAcc: ERPUserAccount = {
      ...currentUser,
      password: cleanNew,
      updatedAt: new Date().toISOString()
    };
    setCurrentUser(updatedAcc);
    persistAuthenticatedSession(updatedAcc);
    await upsertUserAccount(updatedAcc);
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
      const activeAcc: ERPUserAccount = {
        ...existing,
        lastLoginAt: nowStr,
        loginCount: (existing.loginCount || 0) + 1,
        updatedAt: new Date().toISOString()
      };
      setCurrentUser(activeAcc);
      persistAuthenticatedSession(activeAcc);
      return activeAcc;
    }
    return loginWithCredentials(emailInput, passwordInput || '');
  };

  const logoutUser = async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed into Firebase popup
    }
    setCurrentUser(null);
    localStorage.removeItem(STORAGE_KEY_AUTH_SESSION);
    localStorage.removeItem('mig_erp_active_user_email');
  };

  const upsertCustomer = async (customer: ERPCustomer) => {
    setCustomers((prev) => {
      const exists = prev.some((c) => c.id === customer.id);
      return exists ? prev.map((c) => (c.id === customer.id ? customer : c)) : [customer, ...prev];
    });
    await saveErpDocument('erp_customers', customer);
  };

  const upsertLead = async (lead: ERPLead) => {
    setLeads((prev) => {
      const exists = prev.some((l) => l.id === lead.id);
      return exists ? prev.map((l) => (l.id === lead.id ? lead : l)) : [lead, ...prev];
    });
    await saveErpDocument('erp_leads', lead);
  };

  const upsertQuote = async (quote: ERPQuote) => {
    setQuotes((prev) => {
      const exists = prev.some((q) => q.id === quote.id);
      return exists ? prev.map((q) => (q.id === quote.id ? quote : q)) : [quote, ...prev];
    });
    await saveErpDocument('erp_quotes', quote);
  };

  const upsertContract = async (contract: ERPContract) => {
    setContracts((prev) => {
      const exists = prev.some((c) => c.id === contract.id);
      return exists ? prev.map((c) => (c.id === contract.id ? contract : c)) : [contract, ...prev];
    });
    await saveErpDocument('erp_contracts', contract);
  };

  // Prevent duplicate contract creation on repeated conversion clicks
  const convertQuoteToContract = async (
    quote: ERPQuote
  ): Promise<{ contract: ERPContract; alreadyExisted: boolean }> => {
    const deterministicContractId = quote.convertedContractId || `ct-from-${quote.id}`;
    const existingContract = contracts.find(
      (c) => c.id === deterministicContractId || c.quoteId === quote.id
    );
    if (existingContract) {
      return { contract: existingContract, alreadyExisted: true };
    }

    const today = new Date().toLocaleDateString('vi-VN');
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const contractCode = `${randomSuffix}/2026/HĐKT/MIG-${
      quote.customerName
        .split(' ')
        .slice(-2)
        .join('')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '') || 'KH'
    }`;

    const newContract: ERPContract = {
      id: deterministicContractId,
      code: contractCode,
      signDate: today,
      quoteId: quote.id,
      opportunityId: quote.opportunityId,
      customerId: quote.customerId,
      partnerName: quote.customerName,
      partnerTaxId: quote.customerTaxId || '0108889999',
      partnerAddress: quote.customerAddress || 'TP. Hà Nội',
      partnerRep: quote.customerRep || 'Đại diện Pháp luật',
      partnerPosition: quote.customerPosition || 'Giám đốc',
      partnerPhone: quote.customerPhone || '0901.234.567',
      partnerBank: 'Tài khoản Ngân hàng Doanh nghiệp Bên A',
      entity: quote.entity || 'MIG',
      description: quote.subject,
      subtotalValue: quote.subtotal,
      taxAmount: quote.vatAmount,
      value: quote.totalAmount,
      paidAmount: 0,
      period: `${today} - 31/12/2026`,
      status: 'active',
      itemsSummary: quote.items.map((i) => `${i.quantity} ${i.unit} ${i.itemCode}`).join(' + '),
      revenueRecognized: 0,
      paymentTerms: quote.paymentTerms,
      deliveryLocation: quote.customerAddress || 'Kho Bên A tại Hà Nội',
      warrantyMonths: quote.items[0]?.warrantyMonths || 24,
      versionHistory: [
        {
          version: 1,
          date: new Date().toLocaleString('vi-VN'),
          actor: currentUser?.fullName || 'Kinh doanh MIG',
          action: 'Khởi tạo từ Báo giá được chấp thuận',
          note: `Chuyển đổi từ báo giá ${quote.code}`
        }
      ],
      items: quote.items,
      annexes: [],
      acceptances: [],
      paymentRequests: [],
      partyASignature: quote.partyASignature,
      partyBSignature: quote.partyBSignature || {
        signed: true,
        signerName: COMPANY_CONFIG.representativeName,
        signerTitle: COMPANY_CONFIG.representativeTitle,
        signedAt: new Date().toLocaleString('vi-VN'),
        signatureDataUrl: generateAutoSignatureDataUrl(
          COMPANY_CONFIG.representativeName,
          COMPANY_CONFIG.representativeTitle,
          true,
          quote.entity || 'MIG'
        ),
        method: 'auto',
        hasRedSeal: true
      },
      updatedAt: new Date().toISOString()
    };

    const updatedQuote: ERPQuote = {
      ...quote,
      status: 'CONVERTED',
      convertedContractId: deterministicContractId,
      updatedAt: new Date().toISOString()
    };

    await upsertQuote(updatedQuote);
    await upsertContract(newContract);
    await recordAuditLog({
      moduleCode: 'KD05',
      actionType: 'CONTRACT_STATUS_CHANGE',
      targetCode: newContract.code,
      summary: `Chuyển đổi Báo giá ${quote.code} thành Hợp đồng kinh tế ${newContract.code} trị giá ${newContract.value.toLocaleString('vi-VN')} đ`
    });
    return { contract: newContract, alreadyExisted: false };
  };

  // Add payment: only increments contract.paidAmount if accountingStatus is CONFIRMED_BY_ACCOUNTING (or legacy undefined when added directly in FinanceManager by accountant)
  const addPayment = async (payment: ERPPayment) => {
    const duplicate = payments.some((p) => p.id === payment.id || (p.code === payment.code && p.contractId === payment.contractId && p.amount === payment.amount));
    if (duplicate && payments.find((p) => p.id === payment.id)?.accountingStatus === 'CONFIRMED_BY_ACCOUNTING') {
      return;
    }

    const effectiveStatus =
      payment.accountingStatus ||
      (canConfirmAccountingCash ? 'CONFIRMED_BY_ACCOUNTING' : 'PENDING_ACCOUNTING');

    const normalizedPayment: ERPPayment = {
      ...payment,
      accountingStatus: effectiveStatus,
      confirmedByAccountant:
        effectiveStatus === 'CONFIRMED_BY_ACCOUNTING'
          ? payment.confirmedByAccountant || currentUser?.fullName || 'Kế toán MIG'
          : undefined,
      confirmedAt:
        effectiveStatus === 'CONFIRMED_BY_ACCOUNTING'
          ? payment.confirmedAt || new Date().toLocaleString('vi-VN')
          : undefined
    };

    setPayments((prev) => [normalizedPayment, ...prev.filter((p) => p.id !== normalizedPayment.id)]);
    await saveErpDocument('erp_payments', normalizedPayment);

    if (effectiveStatus === 'CONFIRMED_BY_ACCOUNTING') {
      const targetContract = contracts.find(
        (c) => c.id === normalizedPayment.contractId || c.code === normalizedPayment.contractCode
      );
      if (targetContract) {
        const delta =
          normalizedPayment.paymentType === 'REFUND'
            ? -Math.abs(normalizedPayment.amount)
            : normalizedPayment.amount;
        const newPaidAmount = Math.max(0, (targetContract.paidAmount || 0) + delta);
        const updatedContract: ERPContract = {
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
        await upsertContract(updatedContract);
      }

      await recordAuditLog({
        moduleCode: 'KD08',
        actionType: 'ACCOUNTING_CASH_CONFIRM',
        targetCode: normalizedPayment.code,
        summary: `Ghi nhận thực thu ${normalizedPayment.amount.toLocaleString('vi-VN')} đ cho HĐ ${normalizedPayment.contractCode}`
      });
    }
  };

  // Explicit Accounting Confirmation for pending payment requests (prevents Sales from self-confirming & prevents double counting)
  const confirmPaymentByAccounting = async (
    paymentOrId: string | ERPPayment,
    invoiceNumber?: string
  ): Promise<boolean> => {
    if (!canConfirmAccountingCash) {
      return false;
    }
    const paymentId = typeof paymentOrId === 'string' ? paymentOrId : paymentOrId.id;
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

    const updatedPayment: ERPPayment = {
      ...targetPayment,
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
      confirmedByAccountant: currentUser?.fullName || 'Kế toán trưởng MIG',
      confirmedByAccounting: currentUser?.fullName || 'Kế toán trưởng MIG',
      confirmedAt: new Date().toLocaleString('vi-VN'),
      invoiceNumber: invoiceNumber || targetPayment.invoiceNumber,
      updatedAt: new Date().toISOString()
    };

    setPayments((prev) => prev.map((p) => (p.id === paymentId ? updatedPayment : p)));
    await saveErpDocument('erp_payments', updatedPayment);

    const targetContract = contracts.find(
      (c) => c.id === updatedPayment.contractId || c.code === updatedPayment.contractCode
    );
    if (targetContract) {
      const delta =
        updatedPayment.paymentType === 'REFUND'
          ? -Math.abs(updatedPayment.amount)
          : updatedPayment.amount;
      const newPaidAmount = Math.max(0, (targetContract.paidAmount || 0) + delta);
      const updatedContract: ERPContract = {
        ...targetContract,
        paidAmount: newPaidAmount,
        status:
          newPaidAmount >= targetContract.value && targetContract.value > 0
            ? 'completed'
            : targetContract.status,
        updatedAt: new Date().toISOString()
      };
      await upsertContract(updatedContract);
    }

    // Automatically create provisional commission if not already generated for this paymentId
    const existingComm = commissions.find((cm) => cm.paymentId === updatedPayment.id);
    if (!existingComm && updatedPayment.paymentType !== 'REFUND' && updatedPayment.amount > 0) {
      const rate = 1.5;
      const commRecord: ERPCommissionRecord = {
        id: `com-auto-${updatedPayment.id}`,
        code: `HH-2026-${commissions.length + 101}`,
        periodLabel: 'Quý 4/2026',
        contractId: updatedPayment.contractId,
        contractCode: updatedPayment.contractCode,
        paymentId: updatedPayment.id,
        paymentCode: updatedPayment.code,
        customerName: updatedPayment.partnerName,
        productLine: targetContract?.itemsSummary || 'Thiết bị & Giải pháp MIG',
        collectedCashAmount: updatedPayment.amount,
        commissionRatePercent: rate,
        commissionAmount: Math.round((updatedPayment.amount * rate) / 100),
        beneficiaryName: updatedPayment.collector || 'Nguyễn Văn Hải (TP Kinh doanh)',
        roleInDeal: 'Chủ trì Deal (Account Manager)',
        status: 'PENDING_APPROVAL',
        entity: updatedPayment.entity || 'MIG',
        updatedAt: new Date().toISOString()
      };
      await upsertCommissionRecord(commRecord);
    }

    await recordAuditLog({
      moduleCode: 'KD08',
      actionType: 'ACCOUNTING_CASH_CONFIRM',
      targetCode: updatedPayment.code,
      summary: `Kế toán (${currentUser?.fullName}) xác nhận tiền thực thu ${updatedPayment.amount.toLocaleString('vi-VN')} đ theo phiếu ${updatedPayment.code} (HĐ ${updatedPayment.contractCode})`
    });

    return true;
  };

  const addExpense = async (expense: ERPExpense) => {
    setExpenses((prev) => [expense, ...prev.filter((e) => e.id !== expense.id)]);
    await saveErpDocument('erp_expenses', expense);
  };

  const upsertTask = async (task: ERPTask) => {
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === task.id);
      return exists ? prev.map((t) => (t.id === task.id ? task : t)) : [task, ...prev];
    });
    await saveErpDocument('erp_tasks', task);
  };

  const upsertEmployee = async (employee: ERPEmployee) => {
    setEmployees((prev) => {
      const exists = prev.some((e) => e.id === employee.id);
      return exists ? prev.map((e) => (e.id === employee.id ? employee : e)) : [employee, ...prev];
    });
    await saveErpDocument('erp_employees', employee);
  };

  const upsertAsset = async (asset: ERPAsset) => {
    setAssets((prev) => {
      const exists = prev.some((a) => a.id === asset.id);
      return exists ? prev.map((a) => (a.id === asset.id ? asset : a)) : [asset, ...prev];
    });
    await saveErpDocument('erp_assets', asset);
  };

  // Extended KD01 - KD11 Upsert Helpers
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
    setPricePolicies((prev) => prev.filter((x) => x.id !== id));
    await deleteErpDocument('erp_price_policies', id);
  };

  const upsertSiteSurvey = async (item: ERPSiteSurvey) => {
    setSiteSurveys((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_surveys', item);
  };

  const upsertDeploymentHandover = async (item: ERPDeploymentHandover) => {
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
      const exists = prev.some((x) => x.id === item.id || (x.paymentId === item.paymentId && x.beneficiaryName === item.beneficiaryName));
      return exists
        ? prev.map((x) =>
            x.id === item.id || (x.paymentId === item.paymentId && x.beneficiaryName === item.beneficiaryName)
              ? item
              : x
          )
        : [item, ...prev];
    });
    await saveErpDocument('erp_commissions', item);
  };

  const upsertWarrantyTicket = async (item: ERPWarrantyTicket) => {
    setWarrantyTickets((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_warranty_tickets', item);
  };

  const upsertMaintenanceSchedule = async (item: ERPMaintenanceSchedule) => {
    setMaintenanceSchedules((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
    });
    await saveErpDocument('erp_maintenance_schedules', item);
  };

  const deleteDocById = async (collectionName: string, id: string) => {
    await deleteErpDocument(collectionName, id);
  };

  const openOnlineSigning = (type: SigningDocumentType, docId: string, subId?: string) => {
    setActiveSigningTarget({ type, docId, subId });
  };

  const closeOnlineSigning = () => {
    setActiveSigningTarget(null);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const openAssetVerification = (assetIdOrCode: string) => {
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
    const query = subId
      ? `?${paramName}=${encodeURIComponent(docId)}&subId=${encodeURIComponent(subId)}`
      : `?${paramName}=${encodeURIComponent(docId)}`;
    return `${baseUrl}${query}`;
  };

  const getPublicAssetQrUrl = (assetCode: string): string => {
    const baseUrl = window.location.origin + window.location.pathname;
    return `${baseUrl}?assetVerify=${encodeURIComponent(assetCode)}`;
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
        tasks,
        employees,
        assets,
        userAccounts,
        deptPermissions,
        loginLogs,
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
        currentUser,
        isSupremeAdmin,
        allowedSubsystems,
        canAccessSubsystem,
        canConfirmAccountingCash,
        canApproveDiscountOrContract,
        canViewCostAndProfit,
        canViewCommission,
        canSelectAllEntities,
        loginWithCredentials,
        loginWithGoogle,
        loginWithEmailQuick,
        changeMyPassword,
        logoutUser,
        upsertCustomer,
        upsertLead,
        upsertQuote,
        convertQuoteToContract,
        upsertContract,
        addPayment,
        upsertPayment: addPayment,
        confirmPaymentByAccounting,
        addExpense,
        upsertTask,
        upsertEmployee,
        upsertAsset,
        upsertUserAccount,
        upsertDeptPermission,
        addLoginLog,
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
