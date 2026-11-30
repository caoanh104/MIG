/**
 * Công cụ "nhan_su": số nhân sự đang làm việc theo phòng ban, đúng quyền người hỏi.
 *
 * - Ban Tổng Giám đốc, quản trị, tài khoản toàn tập đoàn và Phòng Hành chính Nhân sự: mọi phòng
 *   ở các pháp nhân mình được xem, kèm tên.
 * - Trưởng phòng: phòng của mình, kèm tên.
 * - Nhân viên: chỉ số người của phòng mình, không kèm tên.
 * Người hỏi phải là nhân sự có email đăng nhập trùng email hồ sơ (isCanonicalStaff), như rules erp_users.
 * Chỉ đếm hồ sơ nội bộ đang hoạt động (status ACTIVE, không phải tài khoản khách/đối tác).
 */
import { audienceFor, isBroad, isCanonicalStaff, profileSees, ROLE_HEAD, type Doc, type ViewerScope } from './scope';
import type { AiBlock, ToolContext, ToolOutput } from './tools';

export const DEPT_HR = 'PHONG_HANH_CHINH_NHAN_SU';
const MAX_DOCS = 3000;
const MAX_NAMES = 40;

type Level = 'ALL' | 'DEPT_NAMES' | 'DEPT_COUNT' | 'NONE';

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().trim();
}

export function staffLevel(s: ViewerScope): Level {
  // Như rules thư mục nhân sự (directoryIdentity): email Auth phải trùng email hồ sơ.
  if (!isCanonicalStaff(s)) return 'NONE';
  if (isBroad(s) || s.departmentCode === DEPT_HR) return 'ALL';
  if (!s.departmentCode) return 'NONE';
  return s.role === ROLE_HEAD ? 'DEPT_NAMES' : 'DEPT_COUNT';
}

function isActiveStaff(p: Doc): boolean {
  const kind = str(p.accountKind);
  return str(p.status).toUpperCase() === 'ACTIVE' && (kind === '' || kind === 'STAFF');
}

/** Người xem s thấy hồ sơ p ở mức nào: null = không thấy; 'count' = chỉ được đếm; 'name' = thấy tên. */
function visibility(s: ViewerScope, p: Doc): 'count' | 'name' | null {
  const level = staffLevel(s);
  if (level === 'NONE' || !profileSees(s, p)) return null;
  if (level === 'ALL') return 'name';
  if (str(p.departmentCode) !== s.departmentCode) return null;
  return level === 'DEPT_NAMES' ? 'name' : 'count';
}

function deptLabel(p: Doc): string {
  return str(p.departmentName) || str(p.departmentCode) || '(Chưa gán phòng)';
}

export async function staffCount(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  const level = staffLevel(ctx.caller);
  if (level === 'NONE') {
    return { result: { loi: 'KHONG_CO_QUYEN', thong_bao: 'Bạn không có quyền xem số nhân sự.' }, blocks: [], audience: 'ROOM' };
  }
  const keyword = normalize(typeof args.phong === 'string' ? args.phong.slice(0, 100) : '');
  const all = (await ctx.data.list('erp_users', MAX_DOCS)).filter(isActiveStaff);
  const seen = all.filter((p) => visibility(ctx.caller, p) !== null &&
    (!keyword || normalize(deptLabel(p)).includes(keyword) || normalize(str(p.departmentCode)).includes(keyword)));

  const groups = new Map<string, Doc[]>();
  for (const p of seen) {
    const key = deptLabel(p);
    groups.set(key, [...(groups.get(key) || []), p]);
  }
  const rows = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
  const withNames = level !== 'DEPT_COUNT';

  // Phòng nhiều người: chỉ gửi chung khi mọi thành viên phòng chat thấy đúng như người hỏi.
  const render = (s: ViewerScope, p: Doc) => {
    const v = visibility(s, p);
    return v === null ? null : v === 'name' ? { id: p.id, dept: deptLabel(p), name: str(p.fullName) } : { dept: deptLabel(p) };
  };
  const audience = audienceFor(seen, render, ctx.caller, ctx.room);

  const blocks: AiBlock[] = [{
    type: 'table',
    columns: ['Phòng ban', 'Số người'],
    rows: [...rows.map(([dept, list]) => [dept, list.length]), ['Tổng', seen.length]],
  }];
  if (rows.length > 1) {
    blocks.push({
      type: 'chart',
      chart: 'bar',
      title: 'Nhân sự đang làm việc theo phòng ban',
      labels: rows.map(([dept]) => dept),
      series: [{ name: 'Số người', values: rows.map(([, list]) => list.length) }],
    });
  }
  return {
    result: {
      pham_vi: level === 'ALL' ? 'cac_phong_duoc_xem' : 'phong_cua_toi',
      tong_so_nguoi: seen.length,
      theo_phong: rows.map(([dept, list]) => ({
        phong: dept,
        so_nguoi: list.length,
        ...(withNames ? { ten: list.slice(0, MAX_NAMES).map((p) => str(p.fullName)).filter(Boolean) } : {}),
      })),
      ghi_chu: level === 'DEPT_COUNT'
        ? 'Nhân viên chỉ xem được số người của phòng mình, không kèm tên.'
        : 'Chỉ đếm tài khoản nội bộ đang hoạt động trong phần mềm.',
    },
    blocks,
    audience,
  };
}
