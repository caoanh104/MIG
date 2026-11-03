import type { ReporterKind } from './model';

export interface SupportRouteContext {
  moduleCode: string;
  moduleLabel: string;
  route: string;
  audience: ReporterKind;
}

let current: SupportRouteContext = {
  moduleCode: 'APP',
  moduleLabel: 'Ứng dụng MIG',
  route: '/',
  audience: 'STAFF',
};

const listeners = new Set<() => void>();

export function getSupportRouteContext(): SupportRouteContext {
  return current;
}

export function setSupportRouteContext(next: SupportRouteContext) {
  current = next;
  listeners.forEach((listener) => listener());
}

export function subscribeSupportRoute(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type SupportDeskView = 'compose' | 'mine' | 'thread' | 'center';

export function openSupportDesk(view: SupportDeskView = 'compose', ticketId?: string) {
  window.dispatchEvent(new CustomEvent('mig-support-open', { detail: { view, ticketId } }));
}
