import React, { useState } from 'react';
import type { ERPUserAccount } from '../../types/erp';
import {
  MIG_BLOCKS,
  orgUnitOfAccount,
  orgUnitsFor,
  unitsOfBlock,
  type OrgEntity,
  type OrgUnit
} from '../../utils/orgStructure';

const ENTITY_LABEL: Record<OrgEntity, string> = {
  MIG: 'MIG (cơ cấu giai đoạn 1)',
  MVN: 'MVN (công ty thành viên)',
  MSG: 'MSG (công ty thành viên)'
};

/** Sơ đồ tổ chức theo pháp nhân, kèm số tài khoản đang thuộc từng đơn vị. */
export const OrgStructurePanel: React.FC<{ accounts: ERPUserAccount[] }> = ({ accounts }) => {
  const [entity, setEntity] = useState<OrgEntity>('MIG');

  const live = accounts.filter((a) => a.status !== 'DELETED' && a.accountKind !== 'CUSTOMER');
  const membersOf = (unit: OrgUnit) =>
    live.filter((a) => {
      const own = a.entity === 'MVN' || a.entity === 'MSG' ? a.entity : 'MIG';
      return own === unit.entity && orgUnitOfAccount(a)?.id === unit.id;
    });

  const unitCard = (unit: OrgUnit) => {
    const members = membersOf(unit);
    const heads = members.filter((m) => m.role === 'DEPT_HEAD').map((m) => m.fullName);
    return (
      <div key={unit.id} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-xs text-slate-900">{unit.name}</span>
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
            {members.length} tài khoản
          </span>
        </div>
        <p className="text-[11px] text-slate-600">{unit.duties}</p>
        {heads.length > 0 && (
          <p className="text-[11px] text-slate-700">Trưởng đơn vị: {heads.join(', ')}</p>
        )}
        {unit.note && <p className="text-[11px] text-amber-700">{unit.note}</p>}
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
