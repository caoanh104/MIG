import { useEffect, useState } from 'react';
import { subscribeErpCollection } from '../lib/firebase';
import { listEntityScope } from '../utils/dutyRoles';
import { PRODUCTION_COST_KIND, type ProductionCost } from '../utils/productionCost';

type ScopeUser = Parameters<typeof listEntityScope>[0];

/** Giá thành sản xuất đã nhập, theo pháp nhân của người đang đăng nhập. */
export function useProductionCosts(user: ScopeUser): ProductionCost[] {
  const [records, setRecords] = useState<ProductionCost[]>([]);
  useEffect(() => {
    if (!user) return;
    const scope = listEntityScope(user);
    const constraints = [
      ...(scope ? [{ field: 'entity', value: scope }] : []),
      { field: 'recordKind', value: PRODUCTION_COST_KIND }
    ];
    return subscribeErpCollection<ProductionCost>('erp_ecn', setRecords, 500, undefined, constraints);
  }, [user]);
  return records;
}
