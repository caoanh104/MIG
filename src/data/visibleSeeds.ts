/**
 * Dữ liệu mẫu nghiệp vụ mà màn hình được phép hiện.
 *
 * Chỉ có khi chạy thử trên emulator. Trên hệ thống thật mọi danh sách mẫu đều rỗng: bộ sưu tập chưa có dòng nào,
 * chưa tải xong hoặc bị máy chủ từ chối thì màn hình để trống, không lấy khách hàng, hợp đồng, phiếu thu chi giả
 * cộng vào báo cáo. Điều kiện viết thẳng ở đây để bản phát hành bỏ hẳn dữ liệu mẫu khỏi tệp tải về.
 *
 * Danh sách tài khoản và quyền phòng ban mặc định không nằm ở đây: đăng nhập và phân quyền còn cần chúng
 * (src/data/rbacSeedData.ts).
 */
import * as erp from './erpSeedData';
import * as sales from './salesLifecycleSeedData';
import { INITIAL_CMS_POSTS as CMS_POSTS, INITIAL_LOGIN_LOGS as LOGIN_LOGS } from './rbacSeedData';

const DEMO = import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';

export const INITIAL_CUSTOMERS = DEMO ? erp.INITIAL_CUSTOMERS : [];
export const INITIAL_LEADS = DEMO ? erp.INITIAL_LEADS : [];
export const INITIAL_QUOTES = DEMO ? erp.INITIAL_QUOTES : [];
export const INITIAL_CONTRACTS = DEMO ? erp.INITIAL_CONTRACTS : [];
export const INITIAL_PAYMENTS = DEMO ? erp.INITIAL_PAYMENTS : [];
export const INITIAL_EXPENSES = DEMO ? erp.INITIAL_EXPENSES : [];
export const INITIAL_TASKS = DEMO ? erp.INITIAL_TASKS : [];
export const INITIAL_EMPLOYEES = DEMO ? erp.INITIAL_EMPLOYEES : [];
export const INITIAL_ASSETS = DEMO ? erp.INITIAL_ASSETS : [];

export const INITIAL_SALES_ACTIVITIES = DEMO ? sales.INITIAL_SALES_ACTIVITIES : [];
export const INITIAL_PRICE_POLICIES = DEMO ? sales.INITIAL_PRICE_POLICIES : [];
export const INITIAL_SURVEYS = DEMO ? sales.INITIAL_SURVEYS : [];
export const INITIAL_DEPLOYMENT_HANDOVERS = DEMO ? sales.INITIAL_DEPLOYMENT_HANDOVERS : [];
export const INITIAL_CUSTOMER_CARE = DEMO ? sales.INITIAL_CUSTOMER_CARE : [];
export const INITIAL_SALES_TARGETS = DEMO ? sales.INITIAL_SALES_TARGETS : [];
export const INITIAL_COMMISSIONS = DEMO ? sales.INITIAL_COMMISSIONS : [];
export const INITIAL_WARRANTY_TICKETS = DEMO ? sales.INITIAL_WARRANTY_TICKETS : [];
export const INITIAL_MAINTENANCE_SCHEDULES = DEMO ? sales.INITIAL_MAINTENANCE_SCHEDULES : [];
export const INITIAL_AUDIT_LOGS = DEMO ? sales.INITIAL_AUDIT_LOGS : [];

export const INITIAL_LOGIN_LOGS = DEMO ? LOGIN_LOGS : [];
export const INITIAL_CMS_POSTS = DEMO ? CMS_POSTS : [];
