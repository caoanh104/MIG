import React, { Suspense, lazy, useMemo, useState } from 'react';
import type { ERPUserAccount } from '../../types/erp';
import { useERP } from '../../context/ERPContext';
import {
  MIG_BLOCKS,
  orgUnitOfAccount,
  orgUnitsFor,
  unitsOfBlock,
  type OrgEntity,
  type OrgUnit
} from '../../utils/orgStructure';
import {
  PRODUCT_GROUPS,
  PROGRESS_REPORTS,
  PROGRESS_REPORT_RULE,
  leadersOfUnit,
  teamsOfUnit
} from '../../utils/orgTeams';
import { concurrentLinks } from '../../utils/deptMembership';
import { collectSecondments, isSecondmentActive } from '../../utils/personnelSecondment';
import { foldVi } from '../../utils/secondmentDept';

const PersonnelSecondmentPanel = lazy(() => import('./PersonnelSecondmentPanel'));

const ENTITY_LABEL: Record<OrgEntity, string> = {
  MIG: 'MIG (cơ cấu giai đoạn 1)',
  MVN: 'MVN (công ty thành viên)',
  MSG: 'MSG (công ty thành viên)'
};

/** Sơ đồ tổ chức theo pháp nhân, kèm số tài khoản đang thuộc từng đơn vị. */
export const OrgStructurePanel: React.FC<{ accounts: ERPUserAccount[] }> = ({ accounts }) => {
  const [entity, setEntity] = useState<OrgEntity>('MIG');
  const { employees } = useERP();
  const today = new Date().toISOString().slice(0, 10);
  const secondments = useMemo(() => collectSecondments(employees), [employees]);
  const links = useMemo(
    () => concurrentLinks(accounts, secondments, employees, today),
    [accounts, secondments, employees, today]
  );

  const live = accounts.filter((a) => a.status !== 'DELETED' && a.accountKind !== 'CUSTOMER');
  const unitKey = (name: string) => foldVi(name).replace(/^(p|phong)\s+/, '');
  const membersOf = (unit: OrgUnit) =>
    live.filter((a) => {
      const own = a.entity === 'MVN' || a.entity === 'MSG' ? a.entity : 'MIG';
      return own === unit.entity && orgUnitOfAccount(a)?.id === unit.id;
    });
  const concurrentOf = (unit: OrgUnit) => {
    const ids = new Set(membersOf(unit).map((m) => m.id));
    const fromLinks = unit.permissionDept
      ? links.filter((l) => l.departmentCode === unit.permissionDept && l.entity === unit.entity && !ids.has(l.uid))
      : [];
    const fromUnit = secondments.filter((s) =>
      s.hostEntity === unit.entity && isSecondmentActive(s, today) &&
      [unit.name, ...(unit.aliases || [])].some((n) => unitKey(n) === unitKey(s.hostUnit))
    );
    const names = [
      ...fromLinks.map((l) => live.find((a) => a.id === l.uid)?.fullName).filter((n): n is string => !!n),
      ...fromUnit.map((s) => s.personName)
    ];
    return [...new Set(names)];
  };

  const unitCard = (unit: OrgUnit) => {
    const members = membersOf(unit);
    const concurrent = concurrentOf(unit);
    const heads = members.filter((m) => m.role === 'DEPT_HEAD').map((m) => m.fullName);
    return (
      <div key={unit.id} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-xs text-slate-900">{unit.name}</span>
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
            {members.length + concurrent.length} tài khoản
          </span>
        </div>
        <p className="text-[11px] text-slate-600">{unit.duties}</p>
        {concurrent.length > 0 && (
          <p className="text-[11px] text-indigo-700">Kiêm nhiệm: {concurrent.join(', ')}</p>
        )}
        {heads.length > 0 && (
          <p className="text-[11px] text-slate-700">Trưởng đơn vị: {heads.join(', ')}</p>
        )}
        {leadersOfUnit(unit.id).map((l) => (
          <p key={l.title + l.person} className="text-[11px] text-slate-700">
            {l.title}: {l.person}
            {l.note ? ` (${l.note})` : ''}
            {l.reportsTo ? ` · báo cáo ${l.reportsTo}` : ''}
          </p>
        ))}
        {unit.note && <p className="text-[11px] text-amber-700">{unit.note}</p>}
        {teamsOfUnit(unit.id).length > 0 && (
          <ul className="pt-1 space-y-1 border-t border-slate-100">
            {teamsOfUnit(unit.id).map((t) => (
              <li key={t.id} className="text-[11px] text-slate-700">
                <span className="font-bold text-slate-900">{t.name}</span>
                {t.productGroup ? ` • Nhóm ${t.productGroup}` : ''}
                {t.scopeNote ? ` • ${t.scopeNote}` : ''}
                <span className="block text-slate-600">Phụ trách: {t.lead}</span>
                <span className="block text-slate-600">{t.duties}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  const units = orgUnitsFor(entity);
  const legacy = units.filter((u) => u.legacy && membersOf(u).length > 0);

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(ENTITY_LABEL) as OrgEntity[]).map((e) => (
          <button
            key={e}
            onClick={() => setEntity(e)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
              entity === e
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {ENTITY_LABEL[e]}
          </button>
        ))}
      </div>

      {entity === 'MIG' ? (
        <div className="space-y-4">
          <div className="px-4 py-2 rounded-2xl bg-emerald-900 text-white text-xs font-extrabold text-center">
            Hội đồng quản trị
          </div>
          {MIG_BLOCKS.map((block) => (
            <div key={block.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div>
                <div className="font-extrabold text-sm text-emerald-900">
                  {block.title}
                  {block.lead ? ` • ${block.lead}` : ''}
                </div>
                <p className="text-[11px] text-slate-600">{block.scope}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {unitsOfBlock(block.id).map(unitCard)}
              </div>
              {block.id === 'PTGD_2' && <SalesBlockDetails />}
            </div>
          ))}
          <p className="text-[11px] text-slate-500">
            MIG trực tiếp kinh doanh, tổ chức sản xuất và quản lý, giám sát MVN, MSG theo thẩm quyền.
            Bảo hành và CSKH do Kinh doanh hoặc Chi nhánh 1 phụ trách theo sản phẩm, Ban Công nghệ
            phối hợp.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {units.filter((u) => !u.legacy).map(unitCard)}
        </div>
      )}

      <Suspense fallback={null}>
        <PersonnelSecondmentPanel />
      </Suspense>

      {legacy.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
          <div className="font-bold text-xs text-amber-900">
            Tài khoản còn ở đơn vị của cơ cấu cũ, cần chuyển phòng
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {legacy.map(unitCard)}
          </div>
        </div>
      )}
    </div>
  );
};

/** 7 nhóm sản phẩm và chế độ báo cáo tiến độ MVN – MIG của Khối Kinh doanh (bản V10.03). */
const SalesBlockDetails: React.FC = () => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
    <div className="p-3 rounded-xl border border-slate-200 bg-white">
      <div className="font-bold text-xs text-slate-900 mb-1">Phân công 7 nhóm sản phẩm</div>
      <table className="w-full text-[11px] text-slate-700">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="pr-2 font-semibold">Nhóm</th>
            <th className="pr-2 font-semibold">Sản phẩm</th>
            <th className="font-semibold">Phụ trách</th>
          </tr>
        </thead>
        <tbody>
          {PRODUCT_GROUPS.map((g) => (
            <tr key={g.no + g.teamId} className="align-top border-t border-slate-100">
              <td className="pr-2 py-0.5">{g.no}</td>
              <td className="pr-2 py-0.5">
                {g.name}
                {g.note ? <span className="block text-slate-500">{g.note}</span> : null}
              </td>
              <td className="py-0.5">{g.owner}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="p-3 rounded-xl border border-slate-200 bg-white">
      <div className="font-bold text-xs text-slate-900 mb-1">Chế độ báo cáo tiến độ dự án MVN – MIG</div>
      <ul className="space-y-1.5">
        {PROGRESS_REPORTS.map((r) => (
          <li key={r.name} className="text-[11px] text-slate-700">
            <span className="font-bold text-slate-900">{r.name}</span>: {r.scope}
            <span className="block text-slate-600">Đầu mối: {r.owner}</span>
            <span className="block text-slate-600">
              {r.cutoff} • Giao ban: {r.meeting}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-slate-500">{PROGRESS_REPORT_RULE}</p>
    </div>
  </div>
);
