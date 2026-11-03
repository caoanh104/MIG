import { useEffect } from 'react';

/** Đóng hộp thoại khi bấm Escape. Gắn vào mọi modal đang mở. */
export function useDismissOnEscape(active: boolean, onDismiss: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onDismiss]);
}
