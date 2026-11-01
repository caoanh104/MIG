/** Email chữ thường dùng để khóa cổng khách / đối tác trên Firestore. */
export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function viewerEmailsFromSources(
  ...groups: Array<Array<unknown> | undefined>
): string[] {
  const emails = new Set<string>();
  for (const group of groups) {
    for (const value of group || []) {
      const email = normalizeEmail(value);
      if (email.includes('@')) emails.add(email);
    }
  }
  return Array.from(emails);
}

export function viewerEmailsForCustomer(customer?: {
  email?: string;
  contacts?: Array<{ email?: string }>;
}): string[] {
  return viewerEmailsFromSources(
    [customer?.email],
    (customer?.contacts || []).map((contact) => contact.email)
  );
}
