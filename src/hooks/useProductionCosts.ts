import { useEffect, useState } from 'react';
import { subscribeErpCollection } from '../lib/firebase';
import { listEntityScope } from '../utils/dutyRoles';
import { PRODUCTION_COST_KIND, type ProductionCost } from '../utils/productionCost';

type ScopeUser = Parameters<typeof listEntityScope>[0];

interface SharedFeed {
  records: ProductionCost[];
  listeners: Set<(records: ProductionCost[]) => void>;
  stop: (() => void) | null;
}

// Một kết nối dùng chung cho mỗi người dùng và phạm vi pháp nhân: bảng cơ hội có nhiều nút
// Lập báo giá, mỗi nút gọi hook này, nhưng chỉ mở một lượt lắng nghe erp_ecn.
const feeds = new Map<string, SharedFeed>();

function attach(key: string, scope: string | null, listener: (records: ProductionCost[]) => void): () => void {
  let feed = feeds.get(key);
  if (!feed) {
    const created: SharedFeed = { records: [], listeners: new Set(), stop: null };
    feeds.set(key, created);
    const constraints = [
      ...(scope ? [{ field: 'entity', value: scope }] : []),
      { field: 'recordKind', value: PRODUCTION_COST_KIND }
    ];
    created.stop = subscribeErpCollection<ProductionCost>(
      'erp_ecn',
      (items) => {
        created.records = items;
        created.listeners.forEach((notify) => notify(items));
      },
      500,
      undefined,
      constraints
    );
    feed = created;
  }
  feed.listeners.add(listener);
  listener(feed.records);
  const current = feed;
  return () => {
    current.listeners.delete(listener);
    if (current.listeners.size === 0) {
      current.stop?.();
      if (feeds.get(key) === current) feeds.delete(key);
    }
  };
}

/** Giá thành sản xuất đã nhập, theo pháp nhân của người đang đăng nhập. */
export function useProductionCosts(user: ScopeUser): ProductionCost[] {
  const [records, setRecords] = useState<ProductionCost[]>([]);
  const userId = (user as { id?: string } | null | undefined)?.id || '';
  const scope = user ? listEntityScope(user) : null;
  useEffect(() => {
    if (!userId) {
      setRecords([]);
      return;
    }
    return attach(`${userId}|${scope || 'ALL'}`, scope, setRecords);
  }, [userId, scope]);
  return records;
}
