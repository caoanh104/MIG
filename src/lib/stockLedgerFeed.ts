/**
 * Phiếu kho cho báo cáo kế toán: đọc ĐỦ phiếu của pháp nhân theo từng trang (useStockDocs chỉ tải 1.000 dòng, thiếu thì
 * báo cáo sai). Đọc một lần khi mở màn hình; kho có thay đổi thì tự đọc lại nếu ít phiếu, nhiều phiếu thì báo để bấm.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, documentId, getDocsFromServer, limit, orderBy, query, startAfter, where } from 'firebase/firestore';
import { db } from './firebase';
import { useStockDocs, type StockDoc } from './stockApi';
import { STOCK_COLLECTION } from '../../functions/src/stock';
import { readAllPages } from '../utils/pagedRead';
import { stockJournals, stockLines, stockSettings, type StockLine } from '../accounting/stockLedger';
import type { StockSource, StockStatus } from '../accounting/stockReconcile';
import type { StoredJournalDoc } from '../accounting/generalLedger';

const PAGE = 1000;
const PAGES_MAX = 60;
/** Ít phiếu thì tự đọc lại khi kho thay đổi. */
const AUTO_RELOAD_MAX = 1000;

/** Chỉ hỏi máy chủ: lúc mất mạng không lấy bản lưu tạm trên máy rồi tưởng là đủ. */
function voucherPage(entity: string) {
  return async (after: string | null): Promise<StockDoc[]> => {
    const snap = await getDocsFromServer(
      query(
        collection(db, STOCK_COLLECTION),
        where('entity', '==', entity),
        where('kind', '==', 'VOUCHER'),
        orderBy(documentId()),
        ...(after === null ? [] : [startAfter(after)]),
        limit(PAGE)
      )
    );
    return snap.docs.map((d) => ({ ...(d.data() as StockDoc), id: d.id }));
  };
}

export interface StockFeed extends StockSource {
  lines: StockLine[];
  vouchers: StockDoc[];
  /** Chứng từ ảo của kho, ghép vào sổ bằng mergeStockJournals. */
  journals: StoredJournalDoc[];
  /** Kho đã thay đổi sau lần đọc gần nhất. */
  changed: boolean;
  reload: () => void;
}

export function useStockLedger(entity: string): StockFeed {
  const [state, setState] = useState<{ entity: string; status: StockStatus; vouchers: StockDoc[]; truncated: boolean }>({ entity, status: 'loading', vouchers: [], truncated: false });
  const [turn, setTurn] = useState(0);
  const [changed, setChanged] = useState(false);
  const settingsFeed = useStockDocs(entity, 'SETTINGS');
  const settingsDoc = settingsFeed.docs[0] || null;
  const stamp = typeof settingsDoc?.updatedAt === 'string' ? settingsDoc.updatedAt : '';
  const latest = useRef('');
  latest.current = stamp;
  /** Mốc cài đặt kho lúc bắt đầu lần đọc gần nhất. */
  const seen = useRef('');

  useEffect(() => {
    let live = true;
    // Đổi pháp nhân thì bỏ số cũ ngay; đọc lại cùng pháp nhân thì giữ số đang có tới khi đọc xong.
    setState((old) => (old.entity === entity && old.status === 'ready' ? old : { entity, status: 'loading', vouchers: [], truncated: false }));
    seen.current = latest.current;
    setChanged(false);
    readAllPages(voucherPage(entity), PAGE, PAGES_MAX)
      .then(({ docs, truncated }) => {
        if (live) setState({ entity, status: 'ready', vouchers: docs, truncated });
      })
      .catch((error: unknown) => {
        if (!live) return;
        const denied = String((error as { code?: string })?.code || '').endsWith('permission-denied');
        setState({ entity, status: denied ? 'denied' : 'failed', vouchers: [], truncated: false });
      });
    return () => {
      live = false;
    };
  }, [entity, turn]);

  // Đổi pháp nhân: mốc của pháp nhân cũ không dùng được, lấy mốc đầu tiên của pháp nhân mới.
  useEffect(() => {
    seen.current = '';
  }, [entity]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);

  // Tài liệu cài đặt kho được ghi lại mỗi khi có phiếu, khóa sổ hay cập nhật giá: đổi nghĩa là số đã cũ.
  const ready = state.status === 'ready' && state.entity === entity;
  const small = state.vouchers.length <= AUTO_RELOAD_MAX;
  useEffect(() => {
    if (!ready || !stamp) return undefined;
    if (!seen.current) {
      seen.current = stamp;
      return undefined;
    }
    if (seen.current === stamp) return undefined;
    setChanged(true);
    if (!small) return undefined;
    const timer = setTimeout(reload, 1500);
    return () => clearTimeout(timer);
  }, [ready, stamp, small, reload]);

  const vouchers = ready ? state.vouchers : EMPTY;
  const lines = useMemo(() => stockLines(vouchers, entity), [vouchers, entity]);
  const journals = useMemo(() => stockJournals(lines, vouchers, entity), [lines, vouchers, entity]);
  const settings = useMemo(() => stockSettings(settingsDoc), [settingsDoc]);
  return {
    status: state.entity === entity ? state.status : 'loading',
    truncated: state.truncated,
    settings,
    lines,
    vouchers,
    journals,
    changed: changed && ready,
    reload
  };
}

const EMPTY: StockDoc[] = [];
