/**
 * Kho & mua hàng: ghi qua hàm máy chủ writeStock (functions/src/stockCallables.ts), đọc trực tiếp erp_stock
 * (rules chỉ cho đọc theo phòng, đúng pháp nhân; truy vấn luôn kèm where entity).
 */
import { useEffect, useState } from 'react';
import { firebaseApp, subscribeErpCollection } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import { STOCK_COLLECTION } from '../../functions/src/stock';
import { STOCK_LIST_CAP } from '../utils/listCap';

let emulatorConnected = false;

async function callable<I, O>(name: string) {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    try {
      connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    } catch {
      // Đã nối emulator ở module khác.
    }
    emulatorConnected = true;
  }
  return httpsCallable<I, O>(functions, name);
}

export type StockWriteInput = { action: string; entity: string } & Record<string, unknown>;

/** `info`: câu báo kết quả của máy chủ, nếu thao tác có. */
export async function writeStock(input: StockWriteInput): Promise<{ id: string; info?: string }> {
  const call = await callable<StockWriteInput, { id: string; info?: string }>('writeStock');
  try {
    const result = await call(JSON.parse(JSON.stringify(input)) as StockWriteInput);
    return result.data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const message = callableErrorMessage(error);
    const missingFunction = code.endsWith('not-found') && !/^(Không|Chưa)/.test(message);
    if (code.endsWith('unavailable') || code.endsWith('internal') || missingFunction) {
      throw new Error('Chưa kết nối được dịch vụ kho. Thử lại sau.');
    }
    throw new Error(message || 'Không lưu được. Kiểm tra quyền hoặc dữ liệu vừa nhập.');
  }
}

export type StockDoc = Record<string, unknown> & { id: string; kind: string; entity: string };

/** Theo dõi tài liệu erp_stock của một pháp nhân, một loại (và điều kiện bằng nhau thêm nếu có). */
export function useStockDocs(entity: string, kind: string, extra: Record<string, string> = {}, enabled = true): { docs: StockDoc[]; failed: boolean; loading: boolean; capped: boolean } {
  const [docs, setDocs] = useState<StockDoc[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const extraKey = JSON.stringify(extra);
  useEffect(() => {
    if (!enabled || !entity) {
      setDocs([]);
      setLoading(false);
      return;
    }
    setFailed(false);
    setLoading(true);
    const equals = [{ field: 'entity', value: entity }, { field: 'kind', value: kind }, ...Object.entries(JSON.parse(extraKey) as Record<string, string>).map(([field, value]) => ({ field, value }))];
    return subscribeErpCollection<StockDoc>(
      STOCK_COLLECTION,
      (items) => {
        setDocs(items);
        setLoading(false);
      },
      STOCK_LIST_CAP,
      () => {
        setFailed(true);
        setLoading(false);
      },
      equals
    );
  }, [entity, kind, extraKey, enabled]);
  // Chạm mức tải: có thể còn tài liệu chưa về máy, màn hình phải báo.
  return { docs, failed, loading, capped: docs.length >= STOCK_LIST_CAP };
}

/** Duyệt / từ chối tờ trình đề nghị mua (apr-stk-) từ màn Phê duyệt: đi qua hàm máy chủ, không ghi thẳng tờ trình. */
export async function decideStockApproval(
  target: { sourceId?: string; entity?: string },
  decision: 'Đã phê duyệt' | 'Từ chối',
  reason?: string
): Promise<void> {
  if (!target.sourceId) throw new Error('Tờ trình không gắn đề nghị mua.');
  await writeStock({
    action: 'prDecide',
    entity: target.entity || 'MIG',
    id: target.sourceId,
    decision: decision === 'Đã phê duyệt' ? 'approve' : 'reject',
    note: reason?.trim() || (decision === 'Đã phê duyệt' ? 'Đồng ý' : '')
  });
}
