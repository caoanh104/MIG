/**
 * Logic thuần cho scripts/confirm-secondment-seed.ts: biến một mục mẫu SECONDMENT_SEED thành mục kiêm nhiệm
 * ĐÃ XÁC NHẬN trên hồ sơ nhân sự erp_employees của đúng người (nối với erp_users qua profileId).
 * Không gọi Firebase.
 */
import { normalizeSecondments, SECONDMENT_SEED, validateSecondment, type Secondment } from './personnelSecondment';

export type ProfileRow = { id: string; data: Record<string, unknown> };
export type EmployeeRow = { id: string; data: Record<string, unknown> };

/** id mục cố định theo khóa mẫu: chạy lại script thì cập nhật đúng mục, không thêm trùng. */
export const confirmedSeedId = (seedKey: string) => `sec-seed-${seedKey}`;

export function seedByKey(key: string): Secondment | null {
  return SECONDMENT_SEED.find((s) => s.id === `seed-${key}`) || null;
}

/** Hồ sơ tài khoản dùng được: không phải khách, chưa xóa. */
export function profileUsable(data: Record<string, unknown>): boolean {
  return data.accountKind !== 'CUSTOMER' && data.status !== 'DELETED';
}

/** Chọn đúng một hồ sơ erp_users theo email chính; nhiều hồ sơ thì phải chỉ định id (`chosenId`). */
export function pickProfile(rows: readonly ProfileRow[], chosenId = ''): { profile: ProfileRow | null; issue: string } {
  const usable = rows.filter((r) => profileUsable(r.data));
  if (chosenId) {
    const hit = usable.find((r) => r.id === chosenId);
    return hit ? { profile: hit, issue: '' } : { profile: null, issue: `id ${chosenId} không nằm trong các hồ sơ dùng được của email này.` };
  }
  if (usable.length === 1) return { profile: usable[0], issue: '' };
  if (usable.length === 0) return { profile: null, issue: 'không có hồ sơ erp_users dùng được với email này.' };
  return { profile: null, issue: `có ${usable.length} hồ sơ erp_users (${usable.map((r) => r.id).join(', ')}), thêm --profile <khóa>=<id> để chọn.` };
}

export type EmployeePlan =
  | { action: 'update'; employeeId: string; setProfileId: boolean; secondments: Secondment[]; before: Secondment[] }
  | { action: 'create'; employeeId: string; doc: Record<string, unknown> }
  | { action: 'skip'; reason: string };

/** Mục đã xác nhận dựng từ mục mẫu. */
export function confirmedFromSeed(seed: Secondment, seedKey: string, employeeId: string, by: string, now: string): Secondment {
  const codes = seed.hostDepartmentCodes || (seed.hostDepartmentCode ? [seed.hostDepartmentCode] : []);
  return {
    ...seed,
    id: confirmedSeedId(seedKey),
    employeeId,
    hostDepartmentCodes: codes,
    hostDepartmentCode: codes[0] || '',
    confirmed: true,
    confirmedAt: now,
    confirmedBy: by.slice(0, 120),
    updatedAt: now,
    updatedBy: by.slice(0, 120),
  };
}

const unitKey = (s: Pick<Secondment, 'hostEntity' | 'hostUnit'>) =>
  `${s.hostEntity}|${s.hostUnit.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()}`;

/**
 * Kế hoạch ghi cho một người.
 * - Hồ sơ nhân sự: đúng một doc có profileId = hồ sơ đã chọn, hoặc (nếu không có) đúng một doc trùng email chính.
 *   Doc trùng email mà profileId trỏ hồ sơ khác: bỏ qua. profileId trống: gắn profileId (chỉ thêm trường này).
 * - Không có doc nào: chỉ tạo khi `createMissing` (doc tối thiểu, Hành chính – Nhân sự bổ sung sau).
 * - Người đã có mục thật ĐÃ XÁC NHẬN, đang hiệu lực tại cùng đơn vị (khác id mục mẫu): bỏ qua, không ghi đè.
 */
export function planEmployee(input: {
  seedKey: string;
  seed: Secondment;
  profile: ProfileRow;
  employees: readonly EmployeeRow[];
  by: string;
  now: string;
  createMissing: boolean;
}): EmployeePlan {
  const { seedKey, seed, profile, by, now } = input;
  const byProfile = input.employees.filter((e) => e.data.profileId === profile.id);
  const candidates = byProfile.length ? byProfile : input.employees;
  if (candidates.length > 1) {
    return { action: 'skip', reason: `có ${candidates.length} hồ sơ nhân sự (${candidates.map((e) => e.id).join(', ')}), cần Hành chính – Nhân sự gộp trước.` };
  }
  if (candidates.length === 0) {
    if (!input.createMissing) {
      return { action: 'skip', reason: 'chưa có hồ sơ nhân sự (erp_employees). Tạo ở Phân hệ 16 rồi chạy lại, hoặc thêm --create-missing.' };
    }
    const employeeId = `emp-kn-${profile.id}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120);
    const entry = confirmedFromSeed(seed, seedKey, employeeId, by, now);
    const errors = validateSecondment(entry, []);
    if (errors.length) return { action: 'skip', reason: errors.join(' ') };
    const p = profile.data;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    return {
      action: 'create',
      employeeId,
      doc: {
        id: employeeId,
        code: '',
        fullName: str(p.fullName) || seed.personName,
        position: str(p.title),
        department: str(p.departmentName),
        entity: seed.homeEntity || 'MIG',
        phone: '',
        email: str(p.email).toLowerCase(),
        joinDate: '',
        skills: [],
        status: 'ACTIVE',
        baseSalary: 0,
        profileId: profile.id,
        secondments: [entry],
        updatedAt: now,
      },
    };
  }
  const emp = candidates[0];
  const linked = typeof emp.data.profileId === 'string' ? emp.data.profileId : '';
  if (linked && linked !== profile.id) {
    return { action: 'skip', reason: `hồ sơ nhân sự ${emp.id} đang gắn tài khoản khác (${linked}).` };
  }
  const before = normalizeSecondments(emp.data.secondments);
  const id = confirmedSeedId(seedKey);
  const entry = confirmedFromSeed(seed, seedKey, emp.id, by, now);
  const clash = before.find((s) => s.id !== id && s.confirmed && s.status === 'ACTIVE' && unitKey(s) === unitKey(entry));
  if (clash) return { action: 'skip', reason: `đã có mục thật đã xác nhận ${clash.id} tại ${entry.hostUnit} (${entry.hostEntity}).` };
  const errors = validateSecondment(entry, before);
  if (errors.length) return { action: 'skip', reason: errors.join(' ') };
  const existing = before.find((s) => s.id === id);
  const core = (x: Secondment) => JSON.stringify({ ...x, confirmedAt: '', confirmedBy: '', updatedAt: '', updatedBy: '' }, Object.keys(x).sort());
  if (existing && linked && core(existing) === core(entry)) {
    return { action: 'skip', reason: 'mục đã xác nhận này đã có và không đổi.' };
  }
  const next = existing
    ? before.map((s) => (s.id === id ? { ...entry, confirmedAt: s.confirmedAt || now, confirmedBy: s.confirmedBy || entry.confirmedBy } : s))
    : [...before, entry];
  return { action: 'update', employeeId: emp.id, setProfileId: !linked, secondments: next, before };
}
