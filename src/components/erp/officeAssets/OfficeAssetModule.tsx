import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { saveOfficeDoc, subscribeOfficeDocs } from '../../../lib/officeAssetApi';
import { buildApprovalRequest } from '../../../utils/approvals';
import { listEntityScope, recordEntityFor } from '../../../utils/dutyRoles';
import type { LegalEntityId } from '../../../types/mig';
import {
  approvalSummary,
  dueBuckets,
  isOfficeAssetManager,
  officeQueryMode,
  todayIso,
  type OfficeDoc,
  type OfficeEntity,
} from '../../../utils/officeAssets';
import type { PanelProps } from './panels';

const OfficePanels = lazy(() => import('./panels'));
const TechnicalAssets = lazy(() => import('../AssetManager').then((mod) => ({ default: mod.AssetManager })));

const TABS: Array<{ id: PanelProps['tab'] | 'technical'; label: string }> = [
  { id: 'catalog', label: 'Danh mục' },
  { id: 'purchase', label: 'Mua sắm' },
  { id: 'move', label: 'Cấp phát' },
  { id: 'use', label: 'Vận hành' },
  { id: 'maintain', label: 'Bảo trì' },
  { id: 'count', label: 'Kiểm kê' },
  { id: 'dispose', label: 'Thanh lý' },
  { id: 'technical', label: 'Thiết bị kỹ thuật' },
];

interface Props {
  selectedEntity: LegalEntityId;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

/** Mục 17: vòng đời tài sản văn phòng, giữ nguyên màn thiết bị kỹ thuật. */
const OfficeAssetModule: React.FC<Props> = ({ selectedEntity, onShowToast }) => {
  const {
    assets,
    approvals,
    currentUser,
    userAccounts,
    upsertAsset,
    upsertApproval,
    recordAuditLog,
    getPublicAssetQrUrl,
  } = useERP();
  const uid = auth.currentUser?.uid || currentUser?.id || '';
  const manager = isOfficeAssetManager(currentUser);
  const [tab, setTab] = useState<PanelProps['tab'] | 'technical'>(manager ? 'catalog' : 'technical');
  const [docs, setDocs] = useState<OfficeDoc[]>([]);
  const [error, setError] = useState('');
  const modeKey = JSON.stringify(officeQueryMode(currentUser, uid));

  useEffect(() => {
    setError('');
    return subscribeOfficeDocs(officeQueryMode(currentUser, uid), setDocs, setError);
  }, [modeKey, uid, currentUser]);

  const visibleAssets = useMemo(
    () => assets.filter((asset) => selectedEntity === 'ALL' || asset.entity === selectedEntity),
    [assets, selectedEntity],
  );
  const visibleDocs = useMemo(
    () => docs.filter((doc) => selectedEntity === 'ALL' || doc.entity === selectedEntity),
    [docs, selectedEntity],
  );
  const reminder = dueBuckets(visibleDocs, todayIso());
  const entityForNew = recordEntityFor(currentUser, selectedEntity);

  const audit = (action: string, targetId: string, code: string, summary: string, entity: OfficeEntity) => {
    void recordAuditLog({
      moduleCode: '17_TAI_SAN',
      action,
      targetId,
      targetCode: code || targetId,
      summary,
      entity,
    }).catch(() => undefined);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Tài sản và bảo trì</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Vòng đời văn phòng cho Phòng Hành chính - Nhân sự và Ban Giám đốc. Hiệu chuẩn, máy SMT và khuôn nằm ở Thiết bị kỹ thuật.
        </p>
        {(reminder.overdue.length > 0 || reminder.upcoming.length > 0) && tab !== 'maintain' && (
          <button type="button" className="mt-2 text-xs font-bold text-amber-800" onClick={() => setTab('maintain')}>
            {reminder.overdue.length} bảo dưỡng quá hạn, {reminder.upcoming.length} sắp đến hạn.
          </button>
        )}
        <div className="mt-3 flex flex-wrap gap-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${tab === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}
            >
              {item.label}
              {item.id === 'maintain' && reminder.overdue.length > 0 ? ` (${reminder.overdue.length})` : ''}
            </button>
          ))}
        </div>
      </div>
      {error && tab !== 'technical' && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
      {tab === 'technical' ? (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở thiết bị kỹ thuật…</div>}>
          <TechnicalAssets selectedEntity={selectedEntity} onShowToast={onShowToast} />
        </Suspense>
      ) : (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang mở vòng đời tài sản…</div>}>
          <OfficePanels
            tab={tab}
            assets={visibleAssets}
            docs={visibleDocs}
            approvals={approvals}
            people={(userAccounts || [])
              .filter((user) => user.status === 'ACTIVE' && user.accountKind !== 'CUSTOMER')
              .map((user) => ({ id: user.id, fullName: user.fullName, title: user.title, departmentName: user.departmentName }))}
            manager={manager}
            uid={uid}
            actorName={currentUser?.fullName || 'Nhân sự'}
            departmentCode={currentUser?.departmentCode || ''}
            departmentName={currentUser?.departmentName || ''}
            entityForNew={entityForNew}
            canPickEntity={listEntityScope(currentUser) === null}
            getPublicAssetQrUrl={getPublicAssetQrUrl}
            onShowToast={onShowToast}
            saveDoc={saveOfficeDoc}
            saveAsset={upsertAsset}
            submitApproval={async (doc) => {
              const id = `apr-oao-${doc.id}-${Date.now()}`.slice(0, 120);
              const summary = approvalSummary(doc);
              await upsertApproval({
                ...buildApprovalRequest({
                  id,
                  title: doc.title.slice(0, 300),
                  dept: doc.departmentName || currentUser?.departmentName || 'Văn phòng',
                  requester: currentUser?.fullName || 'Nhân sự',
                  requesterUid: uid,
                  entity: doc.entity,
                  sourceType: 'erp_asset_office',
                  sourceId: doc.id,
                  moduleCode: '17_TAI_SAN',
                }),
                brief: summary,
                officeKind: doc.kind,
              });
              return id;
            }}
            fileMovementApproval={async (asset, recordId, title) => {
              await upsertApproval(buildApprovalRequest({
                id: `apr-asset-${recordId}`.slice(0, 120),
                title: title.slice(0, 300),
                dept: currentUser?.departmentName || 'Quản lý tài sản',
                requester: currentUser?.fullName || 'Quản trị thiết bị',
                requesterUid: uid,
                entity: asset.entity,
                sourceType: 'asset_handover',
                sourceId: `${asset.id}/${recordId}`,
                moduleCode: '17_TAI_SAN',
              }));
            }}
            audit={audit}
          />
        </Suspense>
      )}
    </div>
  );
};

export default OfficeAssetModule;
