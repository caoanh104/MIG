import { useMemo } from 'react';
import { bookValues, lastFullMonth } from '../accounting/assetChecks';
import { vietnamToday } from '../accounting/bankCatalogue';
import { monthText } from '../accounting/depreciation';
import { useERP } from '../context/ERPContext';

/**
 * Giá trị còn lại theo thẻ kế toán, cho các màn quản lý tài sản. Trả '' khi người xem không có quyền phân hệ Tài chính,
 * sổ chưa tải xong, hoặc tài sản chưa có thẻ: màn hình giữ như cũ. Không dùng currentBookValue trên thẻ tài sản,
 * vì trường đó luôn được ghi bằng giá mua.
 */
export function useAssetBookText(): (assetId: string) => string {
  const { financeEntries, financeLedgerReady, financeLedgerFailed, canAccessSubsystem } = useERP();
  const allowed = canAccessSubsystem('15_TAI_CHINH') && financeLedgerReady && !financeLedgerFailed;
  const month = lastFullMonth(vietnamToday().iso);
  const values = useMemo(() => (allowed ? bookValues(financeEntries, month) : new Map<string, number>()), [allowed, financeEntries, month]);
  return (assetId) => {
    const value = values.get(assetId);
    return value === undefined ? '' : `Còn lại ${value.toLocaleString('vi-VN')} đ (cuối ${monthText(month)})`;
  };
}
