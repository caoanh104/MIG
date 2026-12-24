/**
 * Gộp các bản ghi chấm công của cùng một người về một khóa duy nhất.
 *
 * Lỗi cũ: bảng công tạo từ hồ sơ nhân sự có personKey = mã hồ sơ nhân sự (employeeId),
 * còn đơn phép / OT do chính người đó tạo có personKey = uid tài khoản. Báo cáo tháng
 * nhóm theo personKey nên một người bị tách thành 2 dòng.
 *
 * Cách sửa: coi mọi định danh (personKey, ownerUid, profileId, employeeId, mã nhân viên)
 * xuất hiện trên cùng một bản ghi là của cùng một người, rồi nối các bản ghi chung định danh.
 */
export interface PersonIdentityDoc {
  personKey?: string;
  ownerUid?: string;
  profileId?: string;
  employeeId?: string;
  employeeCode?: string;
}

function identityTokens(doc: PersonIdentityDoc): string[] {
  const out: string[] = [];
  const push = (prefix: string, value: string | undefined) => {
    const text = (value || '').trim();
    if (!text) return;
    out.push(`${prefix}:${prefix === 'c' ? text.toUpperCase() : text}`);
  };
  // uid / mã hồ sơ cùng một không gian định danh, nên dùng chung tiền tố.
  push('i', doc.personKey);
  push('i', doc.ownerUid);
  push('i', doc.profileId);
  push('i', doc.employeeId);
  push('c', doc.employeeCode);
  return out;
}

/** Khóa chuẩn của một bản ghi: ưu tiên mã hồ sơ nhân sự (ổn định), sau đó personKey. */
function preferredKey(doc: PersonIdentityDoc): string {
  return (doc.employeeId || '').trim() || (doc.personKey || '').trim() || (doc.ownerUid || '').trim() || (doc.profileId || '').trim();
}

export function buildPersonKeyResolver(docs: readonly PersonIdentityDoc[]): (doc: PersonIdentityDoc) => string {
  const parent = new Map<string, string>();
  const find = (token: string): string => {
    let root = token;
    while (parent.get(root) !== root) root = parent.get(root) as string;
    let cur = token;
    while (parent.get(cur) !== root) {
      const next = parent.get(cur) as string;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    // gốc nhỏ hơn theo thứ tự chữ để kết quả không phụ thuộc thứ tự đọc.
    if (ra < rb) parent.set(rb, ra); else parent.set(ra, rb);
  };
  const register = (doc: PersonIdentityDoc) => {
    const tokens = identityTokens(doc);
    tokens.forEach((token) => { if (!parent.has(token)) parent.set(token, token); });
    for (let i = 1; i < tokens.length; i += 1) union(tokens[0], tokens[i]);
  };
  docs.forEach(register);

  // Với mỗi nhóm, chọn khóa chuẩn: ưu tiên employeeId nhỏ nhất, nếu không có thì personKey nhỏ nhất.
  const best = new Map<string, { rank: number; key: string }>();
  docs.forEach((doc) => {
    const tokens = identityTokens(doc);
    if (!tokens.length) return;
    const root = find(tokens[0]);
    const hasEmployeeId = !!(doc.employeeId || '').trim();
    const key = preferredKey(doc);
    if (!key) return;
    const rank = hasEmployeeId ? 0 : 1;
    const cur = best.get(root);
    if (!cur || rank < cur.rank || (rank === cur.rank && key < cur.key)) best.set(root, { rank, key });
  });

  return (doc) => {
    const tokens = identityTokens(doc);
    if (!tokens.length) return '';
    if (!parent.has(tokens[0])) return preferredKey(doc);
    return best.get(find(tokens[0]))?.key || preferredKey(doc);
  };
}
