import { useEffect, useState } from 'react';
import { subscribeErpCollection } from '../lib/firebase';
import { canReadOrderPnl, type OrderPnl } from '../utils/orderFulfillment';
import { listEntityScope } from '../utils/dutyRoles';
import type { ERPUserAccount } from '../types/erp';

/**
 * Bảng lãi lỗ theo đơn (erp_order_pnl), nguồn lãi lỗ chuẩn cho KD07 (xem utils/orderProfit.ts).
 * Chỉ đăng ký khi người xem đọc được theo rules (Ban TGĐ, Kế toán, Trưởng phòng KD), lọc đúng pháp nhân.
 */
export function useOrderPnls(user: ERPUserAccount | null | undefined, enabled = true): OrderPnl[] {
  const [rows, setRows] = useState<OrderPnl[]>([]);
  const scope = listEntityScope(user);
  const allowed = enabled && canReadOrderPnl(user, scope || 'MIG');
  useEffect(() => {
    if (!allowed) {
      setRows([]);
      return;
    }
    return subscribeErpCollection<OrderPnl>('erp_order_pnl', setRows, 500, () => setRows([]), scope ? [{ field: 'entity', value: scope }] : []);
  }, [allowed, scope]);
  return rows;
}
