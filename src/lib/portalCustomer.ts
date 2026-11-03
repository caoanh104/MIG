import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { normalizeEmail } from '../utils/portalAccess';
import type { ERPCustomer, ERPUserAccount } from '../types/erp';

/**
 * Tìm hồ sơ khách hàng/đối tác của email đang đăng nhập trên Firestore.
 *
 * Phải gọi SAU khi đã đăng nhập Firebase Auth: rules chỉ cho đọc erp_customers khi
 * `portalOwns(resource.data)` (email đã xác minh nằm trong viewerEmails) hoặc là nhân viên.
 * Truy vấn bắt buộc có `where('viewerEmails', 'array-contains', email)`, nếu không
 * rules từ chối cả truy vấn. Trả về null khi không có hoặc bị từ chối.
 */
export async function findPortalCustomerByEmail(rawEmail: string): Promise<ERPCustomer | null> {
  const email = normalizeEmail(rawEmail);
  if (!email.includes('@')) return null;
  try {
    const snap = await getDocs(
      query(collection(db, 'erp_customers'), where('viewerEmails', 'array-contains', email), limit(1))
    );
    if (snap.empty) return null;
    return snap.docs[0].data() as ERPCustomer;
  } catch (error) {
    console.warn('Không tra được hồ sơ khách hàng cho cổng:', error instanceof Error ? error.message : error);
    return null;
  }
}

/** Phiên đăng nhập cổng khách hàng/đối tác dựng từ hồ sơ khách. */
export function buildPortalAccount(customer: ERPCustomer, rawEmail: string): ERPUserAccount {
  const email = normalizeEmail(rawEmail) || normalizeEmail(customer.email);
  return {
    id: `portal-${customer.id}`,
    email,
    fullName: customer.representative || customer.name,
    title: 'Khách hàng',
    departmentCode: 'PHONG_KINH_DOANH',
    departmentName: 'Cổng khách hàng',
    role: 'STAFF',
    entity: customer.entity === 'MVN' || customer.entity === 'MSG' ? customer.entity : 'MIG',
    status: 'ACTIVE',
    accountKind: 'CUSTOMER',
    notes: customer.id,
    updatedAt: new Date().toISOString()
  } as ERPUserAccount;
}
