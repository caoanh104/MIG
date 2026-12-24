/**
 * Gọi hàm máy chủ writeOrderFlow / readOrderFlow (functions/src/orderFlowCallables.ts): chốt BOM, phiếu bàn giao
 * nội bộ, chuyển giao thiết kế R&D, tiến độ mốc R&D. Collection erp_order_flow không có khối rules nên
 * trình duyệt không đọc/ghi trực tiếp.
 */
import { useCallback, useEffect, useState } from 'react';
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import { splitFlowDocs, type OrderFlowState } from '../utils/orderWaste';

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

/** Lỗi "chưa có dịch vụ" (hàm chưa triển khai, mất mạng) khác với lỗi quyền / điều kiện. */
export class FlowUnavailable extends Error {}

function wrap(error: unknown, fallback: string): Error {
  const code = String((error as { code?: string }).code || '');
  const message = callableErrorMessage(error);
  // not-found của máy chủ luôn có câu tiếng Việt ("Không tìm thấy..."); not-found trơn là hàm chưa triển khai.
  const missingFunction = code.endsWith('not-found') && !/^(Không|Chưa)/.test(message);
  if (code.endsWith('unavailable') || code.endsWith('internal') || missingFunction) {
    return new FlowUnavailable('Chưa kết nối được dịch vụ hồ sơ đơn hàng (BOM, bàn giao). Thử lại sau.');
  }
  if (code.endsWith('aborted')) return new Error(callableErrorMessage(error) || 'Hồ sơ vừa được người khác cập nhật. Tải lại rồi thử lại.');
  return new Error(callableErrorMessage(error) || fallback);
}

export type FlowWriteInput = { action: string } & Record<string, unknown>;

export async function writeOrderFlow(input: FlowWriteInput): Promise<{ id: string; doc: Record<string, unknown> }> {
  const call = await callable<FlowWriteInput, { id: string; doc: Record<string, unknown> }>('writeOrderFlow');
  try {
    const result = await call(JSON.parse(JSON.stringify(input)) as FlowWriteInput);
    return result.data;
  } catch (error) {
    throw wrap(error, 'Không lưu được. Kiểm tra quyền hoặc bước ngay trước đó.');
  }
}

export async function readOrderFlow(query: { contractId: string } | { contractCode: string }): Promise<OrderFlowState> {
  const call = await callable<typeof query, { docs: Array<Record<string, unknown>> }>('readOrderFlow');
  try {
    const result = await call(query);
    return splitFlowDocs(result.data.docs || []);
  } catch (error) {
    throw wrap(error, 'Không tải được hồ sơ BOM, bàn giao của hợp đồng.');
  }
}

/**
 * Phiếu chi "Mua linh kiện & BOM" gắn số hợp đồng: BOM của hợp đồng phải đã chốt.
 * Trả '' khi được mua; trả lý do chặn; trả null khi chưa kiểm tra được (dịch vụ chưa sẵn sàng).
 */
export async function purchaseBomBlock(contractCode: string): Promise<string | null> {
  const code = contractCode.trim();
  if (!code) return '';
  try {
    const state = await readOrderFlow({ contractCode: code });
    if (!state.bom) return `Hợp đồng ${code} chưa có BOM. Ban Công nghệ lập và chốt BOM trước khi mua nguyên vật liệu.`;
    if (state.bom.status !== 'LOCKED') {
      return `BOM của hợp đồng ${code} (phiên bản ${state.bom.version}) chưa chốt. Chờ Ban Công nghệ chốt BOM rồi mới mua nguyên vật liệu.`;
    }
    return '';
  } catch (error) {
    if (error instanceof FlowUnavailable) return null;
    return error instanceof Error ? error.message : null;
  }
}

/** Tải hồ sơ của một hợp đồng, có nút tải lại. `error` rỗng khi tải được. */
export function useOrderFlow(contractId: string | undefined) {
  const [state, setState] = useState<OrderFlowState>({ bom: null, handovers: [], progress: [] });
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!contractId) return;
    let alive = true;
    readOrderFlow({ contractId })
      .then((next) => {
        if (!alive) return;
        setState(next);
        setError('');
        setUnavailable(false);
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'Không tải được hồ sơ.');
        setUnavailable(err instanceof FlowUnavailable);
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [contractId, tick]);

  return { ...state, loaded, error, unavailable, reload };
}
