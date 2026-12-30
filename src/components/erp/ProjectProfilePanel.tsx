/**
 * Lưu đồ V10.03, bước I: hồ sơ dự án có cấu trúc trên cơ hội (yêu cầu khách, số lượng dự kiến,
 * giá mục tiêu, thời hạn mong muốn, mô hình hợp tác) và gợi ý mô hình hợp đồng.
 * Nút "Hồ sơ dự án" trên bảng cơ hội mở hồ sơ cùng báo giá đầu vào (bước II).
 */
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { Modal } from '../common/Modal';
import type { ERPLead, ProjectProfile } from '../../types/erp';
import { CONTRACT_MODEL_LABELS } from '../../utils/contractModel';
import {
  COOPERATION_LABELS,
  COOPERATION_ORDER,
  cooperationMismatch,
  emptyProjectProfile,
  normalizeProjectProfile,
  projectProfileIssues,
  suggestProjectContractModel
} from '../../utils/projectProfile';
import { canEditSourcing } from '../../utils/supplierQuotes';
import { InputQuotesEditor } from './SupplierQuotesPanel';
import { ProductionRfqEditor } from './ProductionRfqFiles';
import { productionRfqFiles } from '../../utils/productionRfqFile';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

export function ProjectProfileFields({
  value,
  orderType,
  onChange,
  disabled
}: {
  value: ProjectProfile;
  orderType: string | undefined;
  onChange: (next: ProjectProfile) => void;
  disabled?: boolean;
}) {
  const set = (patch: Partial<ProjectProfile>) => onChange({ ...value, ...patch });
  const suggested = suggestProjectContractModel(orderType, value.cooperationModel);
  const mismatch = cooperationMismatch(orderType, value.cooperationModel);
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <label className="block">
        <span className="text-[11px] font-semibold text-slate-600">Yêu cầu, mong muốn của khách (tính năng, yêu cầu kỹ thuật đặc biệt)</span>
        <textarea
          rows={3}
          value={value.requirements}
          onChange={(event) => set({ requirements: event.target.value })}
          className="mt-0.5 w-full rounded-lg border border-slate-300 p-2"
        />
      </label>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-600">Số lượng dự kiến</span>
          <input
            type="number"
            min={0}
            value={value.expectedQuantity || ''}
            onChange={(event) => set({ expectedQuantity: Number(event.target.value) })}
            className="mt-0.5 w-full rounded-lg border border-slate-300 p-2 font-mono"
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-600">Giá mục tiêu / đơn vị (đ, 0 = khách chưa đưa)</span>
          <input
            type="number"
            min={0}
            value={value.targetUnitPriceVnd || ''}
            onChange={(event) => set({ targetUnitPriceVnd: Number(event.target.value) })}
            className="mt-0.5 w-full rounded-lg border border-slate-300 p-2 font-mono"
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-600">Thời hạn khách mong muốn</span>
          <input
            type="date"
            value={value.desiredDeadline}
            onChange={(event) => set({ desiredDeadline: event.target.value })}
            className="mt-0.5 w-full rounded-lg border border-slate-300 p-2"
          />
        </label>
      </div>
      <label className="block">
        <span className="text-[11px] font-semibold text-slate-600">Mô hình hợp tác với khách</span>
        <select
          value={value.cooperationModel}
          onChange={(event) => set({ cooperationModel: event.target.value as ProjectProfile['cooperationModel'] })}
          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white p-2"
        >
          <option value="">Chọn mô hình hợp tác</option>
          {COOPERATION_ORDER.map((item) => (
            <option key={item} value={item}>
              {COOPERATION_LABELS[item]}
            </option>
          ))}
        </select>
      </label>
      <p className="rounded bg-indigo-50 px-2 py-1 text-[11px] text-indigo-900">
        Mô hình hợp đồng gợi ý: <strong>{suggested ? CONTRACT_MODEL_LABELS[suggested] : 'chọn mô hình hợp tác hoặc loại đơn để gợi ý'}</strong>
        {suggested ? '. Khi lập hợp đồng, phần mềm chọn sẵn mô hình này.' : ''}
      </p>
      {mismatch && <p className="text-[11px] font-semibold text-amber-800">{mismatch}</p>}
      <label className="block">
        <span className="text-[11px] font-semibold text-slate-600">Phân tích thị trường, tiềm năng sản phẩm (không bắt buộc)</span>
        <textarea
          rows={2}
          value={value.marketNote || ''}
          onChange={(event) => set({ marketNote: event.target.value })}
          className="mt-0.5 w-full rounded-lg border border-slate-300 p-2"
        />
      </label>
      {value.expectedQuantity > 0 && value.targetUnitPriceVnd > 0 && (
        <p className="text-[11px] text-slate-600">
          Giá trị theo giá mục tiêu: {money(value.expectedQuantity * value.targetUnitPriceVnd)}
        </p>
      )}
    </fieldset>
  );
}

export function ProjectProfileSummary({ profile }: { profile: ProjectProfile | undefined }) {
  if (!profile) return null;
  const model = profile.suggestedContractModel;
  return (
    <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 rounded bg-slate-50 p-1.5 text-[11px] sm:grid-cols-2">
      <div className="sm:col-span-2">
        <dt className="inline font-semibold">Yêu cầu khách: </dt>
        <dd className="inline">{profile.requirements}</dd>
      </div>
      <div>
        <dt className="inline font-semibold">Số lượng dự kiến: </dt>
        <dd className="inline">{profile.expectedQuantity.toLocaleString('vi-VN')}</dd>
      </div>
      <div>
        <dt className="inline font-semibold">Giá mục tiêu: </dt>
        <dd className="inline">{profile.targetUnitPriceVnd > 0 ? `${money(profile.targetUnitPriceVnd)}/đơn vị` : 'khách chưa đưa'}</dd>
      </div>
      <div>
        <dt className="inline font-semibold">Thời hạn mong muốn: </dt>
        <dd className="inline">{profile.desiredDeadline.split('-').reverse().join('/')}</dd>
      </div>
      <div>
        <dt className="inline font-semibold">Mô hình hợp tác: </dt>
        <dd className="inline">{profile.cooperationModel ? COOPERATION_LABELS[profile.cooperationModel] : 'chưa chọn'}</dd>
      </div>
      {model && (
        <div className="sm:col-span-2">
          <dt className="inline font-semibold">Hợp đồng gợi ý: </dt>
          <dd className="inline">{CONTRACT_MODEL_LABELS[model]}</dd>
        </div>
      )}
    </dl>
  );
}

/** Nút trên bảng cơ hội: mở hồ sơ dự án (bước I) và báo giá đầu vào (bước II). */
export function ProjectDossierButton({ lead, onToast }: { lead: ERPLead; onToast: Toast }) {
  const { currentUser, upsertLead, leads } = useERP();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'profile' | 'inputs' | 'rfq'>('profile');
  const [draft, setDraft] = useState<ProjectProfile>(() => emptyProjectProfile(lead));
  const [busy, setBusy] = useState(false);
  const editable = canEditSourcing(currentUser, lead.entity);
  const missing = projectProfileIssues(lead.projectProfile).length > 0;
  const inputs = lead.inputQuotes?.length || 0;
  const rfqCount = productionRfqFiles(lead).length;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDraft(emptyProjectProfile(lead));
          setTab('profile');
          setOpen(true);
        }}
        className="mr-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
        title="Hồ sơ dự án và báo giá đầu vào"
      >
        Hồ sơ dự án
        {missing ? <span className="ml-1 text-amber-600">•</span> : null}
        {inputs > 0 ? <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">{inputs} BG NCC</span> : null}
        {rfqCount > 0 ? <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">{rfqCount} SX</span> : null}
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl space-y-3 overflow-y-auto rounded-2xl bg-white p-5 text-left text-xs whitespace-normal">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {lead.code} — {lead.customerName}
                </h4>
                <p className="text-slate-500">Bước I: hồ sơ dự án. Bước II: báo giá đầu vào. Tài liệu gửi sản xuất để Quản lý sản xuất xem trước khi nhập giá thành.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-slate-100 px-3 py-1.5 font-semibold">
                Đóng
              </button>
            </div>
            <div className="flex gap-1 border-b border-slate-200">
              {(
                [
                  ['profile', 'Hồ sơ dự án'],
                  ['inputs', `Báo giá đầu vào (${inputs})`],
                  ['rfq', `Gửi sản xuất (${rfqCount})`]
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 px-3 py-1.5 font-bold ${tab === key ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {tab === 'profile' && (
              <form
                className="space-y-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const issues = projectProfileIssues(draft);
                  if (issues.length) {
                    onToast(issues[0], 'error');
                    return;
                  }
                  setBusy(true);
                  try {
                    const profile = normalizeProjectProfile(draft, lead.orderType, currentUser?.fullName || 'Kinh doanh');
                    const latest = leads.find((item) => item.id === lead.id) || lead;
                    await upsertLead({ ...latest, projectProfile: profile, updatedAt: new Date().toISOString() });
                    onToast(`Đã lưu hồ sơ dự án ${lead.code}.`, 'success');
                  } catch (error) {
                    onToast(error instanceof Error ? error.message : 'Không lưu được hồ sơ dự án.', 'error');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <ProjectProfileFields value={draft} orderType={lead.orderType} onChange={setDraft} disabled={!editable} />
                {editable ? (
                  <button disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">
                    Lưu hồ sơ dự án
                  </button>
                ) : (
                  <p className="text-slate-500">Phòng Kinh doanh hoặc Ban TGĐ cập nhật hồ sơ dự án.</p>
                )}
              </form>
            )}
            {tab === 'inputs' && <InputQuotesEditor lead={lead} onToast={onToast} />}
            {tab === 'rfq' && <ProductionRfqEditor lead={lead} onToast={onToast} />}
          </div>
        </Modal>
      )}
    </>
  );
}
