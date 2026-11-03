import { useEffect, useRef, useState } from 'react';

export const DRAFT_DELAY_MS = 3000;

const SENSITIVE = /password|signature|signtoken|secret|dataurl/i;

export function draftStorageKey(formKey: string): string {
  return `mig-draft:${formKey}`;
}

/** Bỏ mật khẩu và chữ ký trước khi ghi bản nháp. */
export function pickDraft<T extends Record<string, unknown>>(value: T): T {
  const next = {} as T;
  for (const [key, field] of Object.entries(value)) {
    if (SENSITIVE.test(key)) continue;
    next[key as keyof T] = field as T[keyof T];
  }
  return next;
}

export function readDraft<T>(formKey: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(draftStorageKey(formKey));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeDraft(formKey: string, value: Record<string, unknown>): void {
  localStorage.setItem(draftStorageKey(formKey), JSON.stringify(pickDraft(value)));
}

export function clearDraft(formKey: string): void {
  localStorage.removeItem(draftStorageKey(formKey));
}

/**
 * Lưu form vào localStorage 3 giây sau khi người dùng ngừng gõ.
 * Trả về bản nháp cũ để màn hình hỏi khôi phục.
 */
export function useDraftAutosave<T extends object>(formKey: string, value: T, active = true) {
  const [savedDraft, setSavedDraft] = useState<T | null>(null);
  const skipFirst = useRef(true);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!active) return;
    setSavedDraft(readDraft<T>(formKey));
  }, [formKey, active]);

  useEffect(() => {
    if (!active) return;
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      writeDraft(formKey, valueRef.current as Record<string, unknown>);
    }, DRAFT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [value, formKey, active]);

  return {
    savedDraft,
    dismissDraft: () => setSavedDraft(null),
    clearSavedDraft: () => {
      clearDraft(formKey);
      setSavedDraft(null);
    }
  };
}
