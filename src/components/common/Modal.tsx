import React, { useEffect, useId, useRef } from 'react';
import { registerModal, topModalId } from './modalStack';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  className?: string;
  closeOnBackdrop?: boolean;
  children: React.ReactNode;
}

/** Hộp thoại dùng chung: Escape chỉ đóng lớp trên cùng, giữ focus bên trong. */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  className,
  closeOnBackdrop = false,
  children
}) => {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const unregister = registerModal({ id, close: () => closeRef.current() });
    const previous = document.activeElement as HTMLElement | null;
    const root = panelRef.current;
    const items = () =>
      Array.from(root?.querySelectorAll<HTMLElement>(FOCUSABLE) || []).filter(
        (item) => !item.hasAttribute('disabled')
      );
    (items()[0] || root)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (topModalId() !== id) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !root) return;
      const list = items();
      if (!list.length) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      unregister();
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, id]);

  if (!open) return null;
  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      className={className}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) closeRef.current();
      }}
    >
      {children}
    </div>
  );
};
