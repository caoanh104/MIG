import { useEffect, useState } from 'react';
import { subscribeSuppliers } from '../lib/supplierQuoteApi';
import { listEntityScope } from '../utils/dutyRoles';
import type { ERPSupplier } from '../types/erp';

type ScopeUser = Parameters<typeof listEntityScope>[0];

/** Danh bạ nhà cung cấp theo pháp nhân của người đang đăng nhập (Ban TGĐ, toàn tập đoàn: mọi pháp nhân). */
export function useSuppliers(user: ScopeUser): { suppliers: ERPSupplier[]; failed: boolean } {
  const [suppliers, setSuppliers] = useState<ERPSupplier[]>([]);
  const [failed, setFailed] = useState(false);
  const userId = (user as { id?: string } | null | undefined)?.id || '';
  const scope = user ? listEntityScope(user) : null;
  useEffect(() => {
    if (!userId) {
      setSuppliers([]);
      return;
    }
    setFailed(false);
    return subscribeSuppliers(
      scope,
      (items) => setSuppliers([...items].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'vi'))),
      () => setFailed(true)
    );
  }, [userId, scope]);
  return { suppliers, failed };
}
