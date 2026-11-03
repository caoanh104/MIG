export interface ModalEntry {
  id: string;
  close: () => void;
}

const stack: ModalEntry[] = [];

export function registerModal(entry: ModalEntry): () => void {
  stack.push(entry);
  return () => {
    const index = stack.findIndex((item) => item.id === entry.id);
    if (index >= 0) stack.splice(index, 1);
  };
}

export function topModalId(): string | null {
  return stack.length ? stack[stack.length - 1].id : null;
}

export function closeTopModal(): void {
  stack[stack.length - 1]?.close();
}

export function modalStackIds(): string[] {
  return stack.map((item) => item.id);
}
