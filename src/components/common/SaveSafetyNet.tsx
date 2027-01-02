import React, { useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { unhandledSaveText } from '../../utils/unhandledSave';

/**
 * Hai việc chung cho mọi màn hình nội bộ:
 * - nút lưu không tự báo lỗi mà máy chủ từ chối thì vẫn có thông báo;
 * - mất mạng thì báo ngay: lệnh lưu lúc đó nằm chờ trong máy, không báo lỗi cũng không báo xong, đóng trang là mất.
 */
export const SaveSafetyNet: React.FC<{ onShowToast: (message: string, type: 'error') => void }> = ({ onShowToast }) => {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const toastRef = useRef(onShowToast);
  toastRef.current = onShowToast;

  useEffect(() => {
    const onReject = (event: PromiseRejectionEvent) => {
      const text = unhandledSaveText(event.reason);
      if (text) toastRef.current(text, 'error');
    };
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener('unhandledrejection', onReject);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('unhandledrejection', onReject);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (!offline) return null;
  return (
    <div role="alert" className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-rose-700 px-4 py-2 text-xs font-semibold text-white">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
      <span>Máy đang mất mạng. Những gì bấm lưu lúc này chưa lên máy chủ, đóng trang là mất. Chờ có mạng lại rồi kiểm tra.</span>
    </div>
  );
};
