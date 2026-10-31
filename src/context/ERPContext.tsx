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
  loginWithGoogle: () => Promise<ERPUserAccount>;
  loginWithEmailQuick: (email: string) => Promise<ERPUserAccount>;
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

const STORAGE_KEY_USER_EMAIL = 'mig_erp_active_user_email';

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

  const [currentUser, setCurrentUser] = useState<ERPUserAccount | null>(() => {
    const savedEmail = localStorage.getItem(STORAGE_KEY_USER_EMAIL) || 'caoanh104@gmail.com';
    return (
      INITIAL_USERS.find(
        (u) =>
          u.email.toLowerCase() === savedEmail.toLowerCase() ||
          u.alternateEmails?.some((a) => a.toLowerCase() === savedEmail.toLowerCase())
      ) || INITIAL_USERS[0]
    );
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

  const resolveAccountByEmail = (
    emailInput: string,
    accountsList: ERPUserAccount[] = userAccounts
  ): ERPUserAccount | undefined => {
    const clean = emailInput.trim().toLowerCase();
    return accountsList.find(
      (u) =>
        u.email.toLowerCase() === clean ||
        u.alternateEmails?.some((alt) => alt.toLowerCase() === clean)
    );
  };

  useEffect(() => {
    if (currentUser) {
      const updated = resolveAccountByEmail(currentUser.email, userAccounts);
      if (updated) {
        setCurrentUser(updated);
      }
    }
  }, [userAccounts]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.email) {
        const email = fbUser.email.trim().toLowerCase();
        const existing = resolveAccountByEmail(email, userAccounts);
        if (existing) {
          setCurrentUser(existing);
          localStorage.setItem(STORAGE_KEY_USER_EMAIL, existing.email);
        } else {
          const isSupreme =
            email === 'caoanh104@gmail.com' ||
            email === 'caoanh104@gmai.com' ||
            email.includes('hatranminh') ||
            email.includes('sututan');
          const newUser: ERPUserAccount = {
            id: `usr-google-${fbUser.uid.slice(0, 12)}`,
            email: fbUser.email,
            fullName: fbUser.displayName || fbUser.email.split('@')[0],
            title: isSupreme ? 'Admin Tối Cao Hệ Thống' : 'Chuyên Viên / Nhân Sự MIG',
            departmentCode: isSupreme ? 'BAN_TONG_GIAM_DOC' : 'PHONG_KINH_DOANH',
            departmentName: isSupreme
              ? 'Ban Tổng Giám Đốc & Quản Trị Tối Cao'
              : 'Phòng Kinh Doanh & Dự Án B2B',
            role: isSupreme ? 'SUPREME_ADMIN' : 'STAFF',
            entity: 'ALL',
            status: 'ACTIVE',
            avatarUrl: fbUser.photoURL || undefined,
            lastLoginAt: new Date().toLocaleString('vi-VN'),
            loginCount: 1,
            notes: 'Đăng nhập xác thực qua Google OAuth 2.0',
            updatedAt: new Date().toISOString()
          };
          setCurrentUser(newUser);
          localStorage.setItem(STORAGE_KEY_USER_EMAIL, newUser.email);
          await saveErpDocument('erp_users', newUser);
        }
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    const seededFlags: Record<string, boolean> = {};

    const syncAndSeed = <T extends { id: string }>(
      colName: string,
      seedItems: T[],
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      return subscribeErpCollection<T>(colName, async (items) => {
        if (items.length === 0 && !seededFlags[colName]) {
          seededFlags[colName] = true;
          setter(seedItems);
          for (const item of seedItems) {
            try {
              await saveErpDocument(colName, item);
            } catch (err) {
              console.warn(`Seed warning for ${colName}:`, err);
            }
          }
        } else if (items.length > 0) {
          const normalizedItems = items.map((item) => {
            const raw = item as Record<string, unknown>;
            let changed = false;
            const copy: Record<string, unknown> = { ...raw };
            if (typeof copy.fullName === 'string' && copy.fullName.includes('Cao Ánh')) {
              copy.fullName = copy.fullName.replace(/Cao Ánh/g, 'Cao Anh');
              changed = true;
            }
            if (typeof copy.leadName === 'string' && copy.leadName.includes('Cao Ánh')) {
              copy.leadName = copy.leadName.replace(/Cao Ánh/g, 'Cao Anh');
              changed = true;
            }
            if (changed) {
              saveErpDocument(colName, copy as unknown as T).catch(() => {});
            }
            return (changed ? copy : item) as T;
          });
          setter(normalizedItems);
          setIsSynced(true);
        }
      });
    };

    const unsubs = [
      syncAndSeed('erp_customers', INITIAL_CUSTOMERS, setCustomers),
      syncAndSeed('erp_leads', INITIAL_LEADS, setLeads),
      syncAndSeed('erp_quotes', INITIAL_QUOTES, setQuotes),
      syncAndSeed('erp_contracts', INITIAL_CONTRACTS, setContracts),
      syncAndSeed('erp_payments', INITIAL_PAYMENTS, setPayments),
      syncAndSeed('erp_expenses', INITIAL_EXPENSES, setExpenses),
      syncAndSeed('erp_tasks', INITIAL_TASKS, setTasks),
      syncAndSeed('erp_employees', INITIAL_EMPLOYEES, setEmployees),
      syncAndSeed('erp_assets', INITIAL_ASSETS, setAssets),
      syncAndSeed('erp_users', INITIAL_USERS, setUserAccounts),
      syncAndSeed('erp_department_permissions', INITIAL_DEPT_PERMISSIONS, setDeptPermissions),
      syncAndSeed('erp_login_logs', INITIAL_LOGIN_LOGS, setLoginLogs),
      syncAndSeed('erp_sales_activities', INITIAL_SALES_ACTIVITIES, setSalesActivities),
      syncAndSeed('erp_price_policies', INITIAL_PRICE_POLICIES, setPricePolicies),
      syncAndSeed('erp_surveys', INITIAL_SURVEYS, setSiteSurveys),
      syncAndSeed('erp_deployment_handovers', INITIAL_DEPLOYMENT_HANDOVERS, setDeploymentHandovers),
      syncAndSeed('erp_customer_care', INITIAL_CUSTOMER_CARE, setCustomerCareRecords),
      syncAndSeed('erp_sales_targets', INITIAL_SALES_TARGETS, setSalesTargets),
      syncAndSeed('erp_commissions', INITIAL_COMMISSIONS, setCommissions),
      syncAndSeed('erp_warranty_tickets', INITIAL_WARRANTY_TICKETS, setWarrantyTickets),
      syncAndSeed('erp_maintenance_schedules', INITIAL_MAINTENANCE_SCHEDULES, setMaintenanceSchedules),
      syncAndSeed('erp_audit_logs', INITIAL_AUDIT_LOGS, setAuditLogs)
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, []);

  // Compute RBAC permissions for currentUser
  const isSupremeAdmin = Boolean(
    currentUser &&
      (currentUser.role === 'SUPREME_ADMIN' ||
        currentUser.email.toLowerCase() === 'caoanh104@gmail.com' ||
        currentUser.email.toLowerCase() === 'caoanh104@gmai.com' ||
        currentUser.id === 'usr-supreme-hatranminh' ||
        currentUser.id === 'usr-supreme-sututan')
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

  const upsertUserAccount = async (user: ERPUserAccount) => {
    setUserAccounts((prev) => {
      const exists = prev.some((u) => u.id === user.id);
      return exists ? prev.map((u) => (u.id === user.id ? user : u)) : [user, ...prev];
    });
    await saveErpDocument('erp_users', user);
  };

  const upsertDeptPermission = async (perm: ERPDepartmentPermission) => {
    setDeptPermissions((prev) => {
      const exists = prev.some((p) => p.id === perm.id);
      return exists ? prev.map((p) => (p.id === perm.id ? perm : p)) : [perm, ...prev];
    });
    await saveErpDocument('erp_department_permissions', perm);
  };

  const loginWithGoogle = async (): Promise<ERPUserAccount> => {
    const cred = await signInWithGooglePopup();
    const fbUser = cred.user;
    const email = (fbUser.email || 'caoanh104@gmail.com').trim().toLowerCase();
    const nowStr = new Date().toLocaleString('vi-VN');

    const existing = resolveAccountByEmail(email, userAccounts);
    let activeAcc: ERPUserAccount;

    if (existing) {
      activeAcc = {
        ...existing,
        avatarUrl: fbUser.photoURL || existing.avatarUrl,
        lastLoginAt: nowStr,
        loginCount: (existing.loginCount || 0) + 1,
        updatedAt: new Date().toISOString()
      };
    } else {
      const isSupreme =
        email === 'caoanh104@gmail.com' ||
        email === 'caoanh104@gmai.com' ||
        email.includes('hatranminh') ||
        email.includes('sututan');
      activeAcc = {
        id: `usr-google-${fbUser.uid.slice(0, 12)}`,
        email: fbUser.email || email,
        fullName: fbUser.displayName || email.split('@')[0],
        title: isSupreme ? 'Admin Tối Cao Hệ Thống' : 'Chuyên Viên / Nhân Sự MIG',
        departmentCode: isSupreme ? 'BAN_TONG_GIAM_DOC' : 'PHONG_KINH_DOANH',
        departmentName: isSupreme
          ? 'Ban Tổng Giám Đốc & Quản Trị Tối Cao'
          : 'Phòng Kinh Doanh & Dự Án B2B',
        role: isSupreme ? 'SUPREME_ADMIN' : 'STAFF',
        entity: 'ALL',
        status: 'ACTIVE',
        avatarUrl: fbUser.photoURL || undefined,
        lastLoginAt: nowStr,
        loginCount: 1,
        notes: 'Đăng nhập xác thực bằng Google OAuth 2.0',
        updatedAt: new Date().toISOString()
      };
    }

    setCurrentUser(activeAcc);
    localStorage.setItem(STORAGE_KEY_USER_EMAIL, activeAcc.email);
    await upsertUserAccount(activeAcc);

    await addLoginLog({
      id: `log-${Date.now()}`,
      email: activeAcc.email,
      fullName: activeAcc.fullName,
      role: activeAcc.role,
      departmentName: activeAcc.departmentName,
      authMethod: 'Google OAuth 2.0 (Popup Verified)',
      timestamp: nowStr,
      status: activeAcc.status === 'LOCKED' ? 'BLOCKED' : 'SUCCESS'
    });

    return activeAcc;
  };

  const loginWithEmailQuick = async (emailInput: string): Promise<ERPUserAccount> => {
    const clean = emailInput.trim().toLowerCase();
    const nowStr = new Date().toLocaleString('vi-VN');
    const existing = resolveAccountByEmail(clean, userAccounts);

    let activeAcc: ERPUserAccount;
    if (existing) {
      activeAcc = {
        ...existing,
        lastLoginAt: nowStr,
        loginCount: (existing.loginCount || 0) + 1,
        updatedAt: new Date().toISOString()
      };
    } else {
      const isSupreme =
        clean === 'caoanh104@gmail.com' ||
        clean === 'caoanh104@gmai.com' ||
        clean.includes('hatranminh') ||
        clean.includes('sututan');
      activeAcc = {
        id: `usr-${Date.now()}`,
        email: clean === 'caoanh104@gmai.com' ? 'caoanh104@gmail.com' : clean,
        alternateEmails: clean === 'caoanh104@gmai.com' ? ['caoanh104@gmai.com'] : [],
        fullName: isSupreme ? 'Cao Anh (Supreme Admin)' : clean.split('@')[0],
        title: isSupreme ? 'Admin Tối Cao Hệ Thống' : 'Nhân sự MIG',
        departmentCode: isSupreme ? 'BAN_TONG_GIAM_DOC' : 'PHONG_KINH_DOANH',
        departmentName: isSupreme
          ? 'Ban Tổng Giám Đốc & Quản Trị Tối Cao'
          : 'Phòng Kinh Doanh & Dự Án B2B',
        role: isSupreme ? 'SUPREME_ADMIN' : 'STAFF',
        entity: 'ALL',
        status: 'ACTIVE',
        lastLoginAt: nowStr,
        loginCount: 1,
        notes: 'Đăng nhập bằng tài khoản Google Email đã đăng ký',
        updatedAt: new Date().toISOString()
      };
    }

    setCurrentUser(activeAcc);
    localStorage.setItem(STORAGE_KEY_USER_EMAIL, activeAcc.email);
    await upsertUserAccount(activeAcc);

    await addLoginLog({
      id: `log-${Date.now()}`,
      email: activeAcc.email,
      fullName: activeAcc.fullName,
      role: activeAcc.role,
      departmentName: activeAcc.departmentName,
      authMethod: 'Google Email SSO',
      timestamp: nowStr,
      status: activeAcc.status === 'LOCKED' ? 'BLOCKED' : 'SUCCESS'
    });

    return activeAcc;
  };

  const logoutUser = async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed into Firebase popup
    }
    setCurrentUser(null);
    localStorage.removeItem(STORAGE_KEY_USER_EMAIL);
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
        loginWithGoogle,
        loginWithEmailQuick,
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
