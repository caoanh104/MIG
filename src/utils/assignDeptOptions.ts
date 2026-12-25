/**
 * Danh sách đơn vị khi giao việc cho cả một phòng (phân hệ 23).
 *
 * Lấy đơn vị hiện hành trong cơ cấu tổ chức của từng pháp nhân (utils/orgStructure.ts),
 * dùng đúng tên đơn vị. Ban Tổng Giám đốc / Ban Giám đốc có trong danh sách.
 * Đơn vị chưa có nhóm quyền (Phòng Đầu tư) hoặc chưa có trưởng phòng vẫn hiện, nhưng
 * không chọn được: máy chủ chỉ giao việc phòng khi có tài khoản trưởng phòng của nhóm quyền.
 *
 * Chỉ dựng danh sách hiển thị. Quyền giao việc vẫn do writeWorkAssign xét.
 */
import type { ERPDepartmentCode } from '../types/erp';
import { findOrgUnitById, orgEntityOf, orgUnitOfAccount, orgUnitsFor, type OrgUnit } from './orgStructure';

export interface AssignDeptPerson {
  id: string;
  name: string;
  title: string;
  entity: string;
  departmentCode: string;
  departmentName: string;
  headDepts: string[];
}

export interface AssignDeptOption {
  key: string;
  unitId: string;
  unitName: string;
  permissionDept: ERPDepartmentCode | '';
  headUid: string;
  headName: string;
  entity: string;
  selectable: boolean;
  reason: string;
  text: string;
}

/** Đơn vị giao việc được: cơ cấu hiện hành, không gồm chức danh TGĐ / Phó TGĐ (đã nằm trong Ban TGĐ). */
export function assignableOrgUnitsForWork(entity: string | undefined): OrgUnit[] {
  return orgUnitsFor(entity).filter((u) => !u.legacy && !u.leaderOf);
}

const sameEntity = (personEntity: string, want: string) =>
  !personEntity || personEntity === 'ALL' || !want || want === 'ALL' || personEntity === want;

const unitOfHead = (p: AssignDeptPerson) =>
  orgUnitOfAccount({
    entity: p.entity === 'ALL' ? undefined : p.entity,
    departmentCode: p.departmentCode as ERPDepartmentCode,
    departmentName: p.departmentName
  });

/**
 * Một đơn vị có thể có nhiều trưởng phòng: mỗi người một dòng.
 * Người mà tài khoản ghi đúng tên đơn vị được ưu tiên (Chi nhánh 1 khác Kinh doanh).
 * Trưởng phòng kiêm nhiệm mà đơn vị chính không phải đơn vị anh em cùng nhóm quyền
 * (ví dụ Phó TGĐ kiêm Trưởng phòng Kinh doanh) vẫn nhận việc của đơn vị đó.
 * Không lấy trưởng của đơn vị anh em: Giám đốc Chi nhánh 1 không nhận việc Phòng Kinh doanh.
 */
export function headsForUnit(unit: OrgUnit, people: readonly AssignDeptPerson[], entity: string): AssignDeptPerson[] {
  if (!unit.permissionDept) return [];
  const pool = people.filter((p) => p.headDepts.includes(unit.permissionDept!) && sameEntity(p.entity, entity));
  const siblingIds = new Set(
    assignableOrgUnitsForWork(unit.entity)
      .filter((u) => u.permissionDept === unit.permissionDept && u.id !== unit.id)
      .map((u) => u.id)
  );
  // Tổng Giám đốc, Phó Tổng Giám đốc có đơn vị riêng theo chức danh nhưng đều thuộc Ban Tổng Giám đốc.
  const named = pool.filter((p) => {
    const own = unitOfHead(p);
    return own?.id === unit.id || (!!own?.leaderOf && own.entity === unit.entity && own.permissionDept === unit.permissionDept);
  });
  if (named.length > 0) return named;
  return pool.filter((p) => {
    const own = unitOfHead(p);
    return !own || !siblingIds.has(own.id);
  });
}

export function assignDeptOptions(
  entity: string | undefined,
  people: readonly AssignDeptPerson[]
): AssignDeptOption[] {
  const org = orgEntityOf(entity);
  const rows: AssignDeptOption[] = [];
  for (const unit of assignableOrgUnitsForWork(org)) {
    if (!unit.permissionDept) {
      rows.push({
        key: `${unit.id}|`,
        unitId: unit.id,
        unitName: unit.name,
        permissionDept: '',
        headUid: '',
        headName: '',
        entity: org,
        selectable: false,
        reason: unit.note || 'Đơn vị này chưa có nhóm quyền trên phần mềm. Giao cho từng người.',
        text: `${unit.name} — chưa giao cả phòng được`
      });
      continue;
    }
    const heads = headsForUnit(unit, people, org);
    if (heads.length === 0) {
      rows.push({
        key: `${unit.permissionDept}||${unit.id}`,
        unitId: unit.id,
        unitName: unit.name,
        permissionDept: unit.permissionDept,
        headUid: '',
        headName: '',
        entity: org,
        selectable: false,
        reason: `${unit.name} (${org}) chưa có tài khoản trưởng phòng. Giao cho một người cụ thể trong phòng.`,
        text: `${unit.name} — chưa có trưởng phòng`
      });
      continue;
    }
    for (const p of heads) {
      rows.push({
        key: `${unit.permissionDept}|${p.id}|${unit.id}`,
        unitId: unit.id,
        unitName: unit.name,
        permissionDept: unit.permissionDept,
        headUid: p.id,
        headName: p.name,
        entity: org,
        selectable: true,
        reason: '',
        text: `${unit.name}: ${[p.name, p.title, p.entity === 'ALL' ? '' : p.entity].filter(Boolean).join(', ')}`
      });
    }
  }
  return rows;
}

export function parseAssignDeptKey(key: string): { permissionDept: string; headUid: string; unitId: string; unitName: string } {
  const [permissionDept = '', headUid = '', unitId = ''] = key.split('|');
  return { permissionDept, headUid, unitId, unitName: findOrgUnitById(unitId)?.name || '' };
}
