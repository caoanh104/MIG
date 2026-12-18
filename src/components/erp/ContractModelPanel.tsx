import { useRef, useState } from 'react';
import { Modal } from '../common/Modal';
import { useERP } from '../../context/ERPContext';
import { fetchErpDocumentById, updateErpDocumentFields } from '../../lib/firebase';
import type {
  ContractCallOff,
  ContractCollaboration,
  ContractResearchMilestone,
  ERPContract
} from '../../types/erp';
import {
  acceptMilestone,
  buildCallOff,
  buildMilestone,
  milestoneSummary,
  buildCollabItem,
  buildSharing,
  COLLAB_OWNER_LABELS,
  emptyCollaboration,
  partnerItemReceived,
  pendingPartnerItems,
  SHARING_METHOD_LABELS,
  buildContractSetup,
  callOffAmount,
  callOffTotal,
  canEditContractSetup,
  canFreezeDesign,
  CONTRACT_MODEL_LABELS,
  CONTRACT_MODEL_ORDER,
  CONTRACT_MODEL_PROFILES,
  contractModelLabel,
  currentDesignPhase,
  DESIGN_PHASE_LABELS,
  EXECUTING_ENTITIES,
  executingEntitiesOf,
  isContractModel,
  nextDesignPhase,
  suggestContractModel
} from '../../utils/contractModel';
import { appendMilestone, canReviewMilestone, rdContractModelIssue, reviewMilestone } from '../../utils/rdOrder';
import { saveResearchMilestones } from '../../lib/researchMilestoneSave';
import { CONTRACT_REAPPROVAL_DONE, CONTRACT_REAPPROVAL_NOTE, withApprovalReset } from '../../utils/contractApprovalLock';
import { PartnerReceiveForm } from './PartnerReceiveForm';
import { SelfDevCallOffSection } from './SelfDevCallOffSection';
import { callOffWriteFields } from '../../utils/selfDevCallOff';
import {
  canReceivePartnerGoods,
  contractOwnerOf,
  contractOwnerUnits,
  isContractOwnerOption,
  keepReceivedItems
} from '../../utils/contractOwnership';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;
type MilestoneGate = { ok: true; value: ContractResearchMilestone[] } | { ok: false; message: string };
type MilestoneChange = (latest: ContractResearchMilestone[]) => MilestoneGate;

const vnd = (value: number) => `${value.toLocaleString('vi-VN')} đ`;
const inputClass = 'w-full rounded-lg border border-slate-300 px-2 py-1.5';

/** Nút trên thẻ hợp đồng: cho biết loại hình, đơn vị thực hiện và mở hộp cấu hình. */
export function ContractModelPanel({ contract, onToast }: { contract: ERPContract; onToast: Toast }) {
  const [open, setOpen] = useState(false);
  const modelIssue = rdContractModelIssue(contract);
  return (
    <div className="space-y-1">
      {modelIssue && (
        <div role="alert" className="text-[11px] font-bold text-rose-300">
          Đơn R&D: bắt buộc chọn loại hình hợp đồng trước khi lập kế hoạch.
        </div>
      )}
      <div className="text-[11px] text-slate-300">
        <span className="font-bold text-sky-200">{contractModelLabel(contract.contractModel)}</span>
        {' · '}Ký: {contract.entity} · Thực hiện: {executingEntitiesOf(contract).join(', ')}
        {contractOwnerOf(contract) ? ` · Phụ trách: ${contractOwnerOf(contract)?.name}` : ''}
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-lg border border-sky-300/40 px-2 py-1.5 text-[11px] font-bold text-sky-100"
      >
        Loại hình và đơn vị thực hiện
      </button>
      {open && <ContractModelDialog contract={contract} onClose={() => setOpen(false)} onToast={onToast} />}
    </div>
  );
}

function ContractModelDialog({
  contract,
  onClose,
  onToast
}: {
  contract: ERPContract;
  onClose: () => void;
  onToast: Toast;
}) {
  const { currentUser, leads } = useERP();
  // Lưu đồ bước I: hồ sơ dự án trên cơ hội đã gợi ý mô hình hợp đồng theo mô hình hợp tác.
  const profileModel = leads.find((item) => item.id === contract.opportunityId)?.projectProfile?.suggestedContractModel;
  const suggested = profileModel || suggestContractModel(contract.orderType);
  const [model, setModel] = useState<string>(contract.contractModel || suggested);
  const [units, setUnits] = useState<string[]>(executingEntitiesOf(contract));
  const [fee, setFee] = useState(String(contract.developmentFeeVnd || 0));
  // Lưu xong hộp vẫn mở, nên giữ bản mới tại đây để dữ liệu hiển thị và lần ghi sau không dùng bản cũ.
  const [phase, setPhase] = useState(currentDesignPhase(contract));
  const [callOffs, setCallOffs] = useState<ContractCallOff[]>(contract.callOffs || []);
  const [busy, setBusy] = useState(false);
  const ownerOptions = contractOwnerUnits(contract.entity);
  const [ownerUnitId, setOwnerUnitId] = useState(contractOwnerOf(contract)?.id || '');
  const canEdit = canEditContractSetup(currentUser, contract.entity);
  const profile = isContractModel(model) ? CONTRACT_MODEL_PROFILES[model] : null;
  const savedProfile = isContractModel(contract.contractModel)
    ? CONTRACT_MODEL_PROFILES[contract.contractModel]
    : null;
  const next = nextDesignPhase(phase);

  const write = async (fields: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      // Hợp đồng đã duyệt mà sửa loại hình, phần hợp tác, phí phát triển...: về chờ duyệt (src/utils/contractApprovalLock.ts).
      const guarded = withApprovalReset(contract as unknown as Record<string, unknown>, fields);
      await updateErpDocumentFields('erp_contracts', contract.id, guarded.fields);
      onToast(guarded.reapproval ? `${ok} ${CONTRACT_REAPPROVAL_DONE}` : ok, 'success');
      return true;
    } catch {
      onToast('Không lưu được. Kiểm tra quyền của tài khoản.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const result = buildContractSetup({
      contractModel: model,
      executingEntities: units,
      developmentFeeVnd: Number(fee)
    });
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    void write(result.value, 'Đã lưu loại hình hợp đồng.');
  };

  // Mua hàng có thể vừa xác nhận nhận hàng ở phân hệ 08: đọc bản mới nhất, giữ phần đã nhận rồi mới ghi.
  // Khóa ngay từ lúc đọc để hai lần lưu không chạy chồng lên nhau; trả về bản đã ghi để màn hình hiện đúng.
  const savingCollab = useRef(false);
  const saveCollaboration = async (collaboration: ContractCollaboration, ok: string): Promise<ContractCollaboration | null> => {
    if (savingCollab.current) return null;
    savingCollab.current = true;
    setBusy(true);
    try {
      const latest = await fetchErpDocumentById<ERPContract>('erp_contracts', contract.id).catch(() => null);
      const merged = keepReceivedItems(collaboration, latest?.collaboration);
      return (await write({ collaboration: merged }, ok)) ? merged : null;
    } finally {
      savingCollab.current = false;
      setBusy(false);
    }
  };

  // Mốc đề tài: đọc bản mới nhất trong giao dịch, chỉ đổi mốc đang chỉnh (không ghi đè người khác).
  const applyMilestones = async (change: MilestoneChange, ok: string): Promise<ContractResearchMilestone[] | null> => {
    setBusy(true);
    try {
      const result = await saveResearchMilestones(contract.id, change);
      if (!result.ok) {
        onToast(result.message, 'error');
        return null;
      }
      onToast(ok, 'success');
      return result.value;
    } finally {
      setBusy(false);
    }
  };

  const changeOwner = async (unitId: string) => {
    if (!isContractOwnerOption(contract.entity, unitId)) return;
    const name = ownerOptions.find((unit) => unit.id === unitId)?.name || '';
    if (await write({ ownerUnitId: unitId }, `Đã giao hợp đồng cho ${name}.`)) setOwnerUnitId(unitId);
  };

  const advance = async () => {
    if (!next) return;
    const fields: Record<string, unknown> = { designPhase: next };
    if (next === 'SAN_XUAT') {
      fields.designFrozenAt = new Date().toISOString();
      fields.designFrozenByUid = currentUser?.id || '';
    }
    if (await write(fields, `Đã chuyển sang: ${DESIGN_PHASE_LABELS[next]}.`)) setPhase(next);
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="max-h-[88vh] w-full max-w-2xl space-y-4 overflow-auto rounded-2xl bg-white p-5 text-xs text-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Loại hình hợp đồng — {contract.code}</h4>
            <p className="text-slate-500">Đơn vị ký: {contract.entity}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5">
            Đóng
          </button>
        </div>
        {contract.approvalStatus === 'APPROVED' && canEdit && (
          <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 font-semibold text-amber-800">
            {CONTRACT_REAPPROVAL_NOTE} (loại hình, đơn vị thực hiện, phí phát triển, phần hợp tác và cách chia tiền).
          </p>
        )}

        <section className="space-y-2 rounded-xl border border-slate-200 p-3">
          <label className="block space-y-1 font-bold">
            <span>Loại hình</span>
            <select
              value={model}
              disabled={!canEdit}
              onChange={(event) => setModel(event.target.value)}
              className={`${inputClass} font-normal`}
            >
              <option value="">Chọn loại hình</option>
              {CONTRACT_MODEL_ORDER.map((item) => (
                <option key={item} value={item}>
                  {CONTRACT_MODEL_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          {profile && <p className="text-slate-600">{profile.hint}</p>}
          {!contract.contractModel && suggested && (
            <p className="text-slate-500">
              {profileModel ? 'Đang gợi ý theo hồ sơ dự án (mô hình hợp tác).' : 'Đang gợi ý theo loại đơn.'} Bấm Lưu để xác nhận.
            </p>
          )}

          <fieldset className="space-y-1">
            <legend className="font-bold">Đơn vị thực hiện</legend>
            <div className="flex flex-wrap gap-3">
              {EXECUTING_ENTITIES.map((item) => (
                <label key={item} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={units.includes(item)}
                    onChange={(event) =>
                      setUnits((prev) =>
                        event.target.checked ? [...prev, item] : prev.filter((unit) => unit !== item)
                      )
                    }
                  />
                  {item}
                </label>
              ))}
            </div>
            <p className="text-slate-500">
              Chỉ để ghi nhận. Nhân viên đơn vị thực hiện chưa tự thấy hợp đồng của đơn vị khác.
            </p>
          </fieldset>

          {ownerOptions.length > 0 && (
            <label className="block space-y-1 font-bold">
              <span>Phòng phụ trách</span>
              <select
                aria-label="Phòng phụ trách hợp đồng"
                value={ownerUnitId}
                disabled={!canEdit || busy}
                onChange={(event) => void changeOwner(event.target.value)}
                className={`${inputClass} font-normal`}
              >
                {ownerOptions.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
              <span className="block font-normal text-slate-500">
                Lưu ngay khi chọn. Chỉ để phân việc giữa các phòng kinh doanh, không đổi quyền xem hợp đồng.
              </span>
            </label>
          )}

          {profile?.designGate && (
            <label className="block space-y-1 font-bold">
              <span>Phí phát triển (đồng)</span>
              <input
                type="number"
                min={0}
                value={fee}
                disabled={!canEdit}
                onChange={(event) => setFee(event.target.value)}
                className={`${inputClass} font-normal`}
              />
            </label>
          )}

          {canEdit ? (
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50"
            >
              Lưu
            </button>
          ) : (
            <p className="text-slate-500">Chỉ Phòng Kinh doanh của đơn vị ký hoặc Ban Tổng Giám đốc được sửa.</p>
          )}
        </section>

        {savedProfile?.designGate && (
          <section className="space-y-2 rounded-xl border border-slate-200 p-3">
            <h5 className="font-bold text-slate-900">Tiến độ thiết kế</h5>
            <p>
              Hiện tại: <strong>{DESIGN_PHASE_LABELS[phase]}</strong>
            </p>
            {next &&
              (next !== 'SAN_XUAT' || canFreezeDesign(currentUser, contract.entity) ? (
                <button
                  type="button"
                  disabled={busy || (next !== 'SAN_XUAT' && !canEdit)}
                  onClick={() => void advance()}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50"
                >
                  {next === 'SAN_XUAT' ? 'Chốt thiết kế, cho phép sản xuất' : 'Chuyển sang chờ chốt thiết kế'}
                </button>
              ) : (
                <p className="text-slate-500">Chỉ Ban Tổng Giám đốc, Trưởng Ban Công nghệ hoặc Trưởng Trung tâm nghiên cứu phát triển sản phẩm được chốt thiết kế.</p>
              ))}
          </section>
        )}

        {savedProfile?.distribution && (
          <SelfDevCallOffSection
            contract={contract}
            items={callOffs}
            canEdit={canEdit}
            busy={busy}
            onAdd={async (item, below) => {
              const merged = [...callOffs, item];
              const { fields, reapproval } = callOffWriteFields(contract, merged, below);
              const ok = await write(fields, `Đã thêm đợt đặt hàng ${item.poCode}.${reapproval ? ` Giá thấp hơn giá duyệt. ${CONTRACT_REAPPROVAL_DONE}` : ''}`);
              if (ok) setCallOffs(merged);
              return ok;
            }}
            onToast={onToast}
          />
        )}

        {savedProfile?.callOffs && !savedProfile.distribution && (
          <CallOffSection
            contract={contract}
            items={callOffs}
            canEdit={canEdit}
            busy={busy}
            onAdd={async (item) => {
              const merged = [...callOffs, item];
              const ok = await write({ callOffs: merged }, `Đã thêm đợt đặt hàng ${item.poCode}.`);
              if (ok) setCallOffs(merged);
              return ok;
            }}
            onToast={onToast}
          />
        )}

        {savedProfile?.collaboration && (
          <CollaborationSection
            contract={contract}
            canEdit={canEdit}
            canReceive={canReceivePartnerGoods(currentUser, contract.entity)}
            busy={busy}
            onSave={saveCollaboration}
            onToast={onToast}
          />
        )}

        {savedProfile?.milestones && (
          <MilestoneSection
            contract={contract}
            canEdit={canEdit}
            canAccept={canFreezeDesign(currentUser, contract.entity)}
            canReview={canReviewMilestone(currentUser, contract.entity)}
            busy={busy}
            onApply={applyMilestones}
            onToast={onToast}
          />
        )}
      </div>
    </Modal>
  );
}

function CallOffSection({
  contract,
  items,
  canEdit,
  busy,
  onAdd,
  onToast
}: {
  contract: ERPContract;
  items: ContractCallOff[];
  canEdit: boolean;
  busy: boolean;
  onAdd: (item: ContractCallOff) => Promise<boolean>;
  onToast: Toast;
}) {
  const { currentUser } = useERP();
  const [poCode, setPoCode] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');

  const add = async () => {
    const result = buildCallOff({
      id: `co-${contract.id}-${Date.now()}`,
      poCode,
      description,
      quantity: Number(quantity),
      unitPriceVnd: Number(price),
      deliveryDate,
      uid: currentUser?.id || '',
      now: new Date().toISOString()
    });
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    if (await onAdd(result.value)) {
      setPoCode('');
      setDescription('');
      setQuantity('');
      setPrice('');
      setDeliveryDate('');
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">Các đợt đặt hàng</h5>
      <p className="text-slate-500">
        Dùng khi ký hợp đồng khung. Không làm thay đổi giá trị hợp đồng, công nợ hay lãi lỗ.
      </p>
      {items.length === 0 ? (
        <p className="text-slate-500">Chưa có đợt nào.</p>
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg bg-slate-50 px-2 py-1">
              <strong>{item.poCode}</strong> — {item.description}: {item.quantity.toLocaleString('vi-VN')} ×{' '}
              {vnd(item.unitPriceVnd)} = {vnd(callOffAmount(item))} · giao {item.deliveryDate}
            </li>
          ))}
          <li className="px-2 pt-1 font-bold">Tổng các đợt: {vnd(callOffTotal(items))}</li>
        </ul>
      )}
      {canEdit && (
        <div className="grid gap-2 sm:grid-cols-2">
          <input aria-label="Số đơn đặt hàng" placeholder="Số đơn đặt hàng" value={poCode} onChange={(e) => setPoCode(e.target.value)} className={inputClass} />
          <input aria-label="Sản phẩm" placeholder="Sản phẩm" value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          <input aria-label="Số lượng" placeholder="Số lượng" type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputClass} />
          <input aria-label="Đơn giá (đồng)" placeholder="Đơn giá (đồng)" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} className={inputClass} />
          <input aria-label="Ngày giao" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className={inputClass} />
          <button type="button" disabled={busy} onClick={() => void add()} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Thêm đợt
          </button>
        </div>
      )}
    </section>
  );
}

function CollaborationSection({
  contract,
  canEdit,
  canReceive,
  busy,
  onSave,
  onToast
}: {
  contract: ERPContract;
  canEdit: boolean;
  canReceive: boolean;
  busy: boolean;
  onSave: (value: ContractCollaboration, ok: string) => Promise<ContractCollaboration | null>;
  onToast: Toast;
}) {
  const { currentUser } = useERP();
  const [value, setValue] = useState<ContractCollaboration>(contract.collaboration || emptyCollaboration());
  // Phần vừa xác nhận ở đây, hiện ngay trong lúc hợp đồng chưa đồng bộ lại biên nhận máy chủ.
  const [justReceived, setJustReceived] = useState<Set<string>>(new Set());
  const isReceived = (id: string) => justReceived.has(id) || partnerItemReceived({ id }, contract.partnerReceipts);
  const [method, setMethod] = useState<string>(value.sharingMethod);
  const [share, setShare] = useState(String(value.companySharePercent || ''));
  const [owner, setOwner] = useState('DOI_TAC');
  const [scope, setScope] = useState('');
  const uid = currentUser?.id || '';
  const pending = pendingPartnerItems(value.items, contract.partnerReceipts) - value.items.filter(
    (item) => item.owner === 'DOI_TAC' && justReceived.has(item.id) && !partnerItemReceived(item, contract.partnerReceipts)
  ).length;

  const commit = async (next: ContractCollaboration, ok: string) => {
    const saved = await onSave(next, ok);
    if (saved) setValue(saved);
    return Boolean(saved);
  };

  const saveSharing = () => {
    const result = buildSharing({ sharingMethod: method, companySharePercent: Number(share) });
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    void commit({ ...value, ...result.value }, 'Đã lưu cách chia tiền.');
  };

  const addItem = async () => {
    const result = buildCollabItem({
      id: `collab-${contract.id}-${Date.now()}`,
      owner,
      scope,
      uid,
      now: new Date().toISOString()
    });
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    if (await commit({ ...value, items: [...value.items, result.value] }, 'Đã thêm phần việc.')) setScope('');
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">Hợp tác làm sản phẩm</h5>
      {value.items.length === 0 ? (
        <p className="text-slate-500">Chưa có phần việc nào.</p>
      ) : (
        <ul className="space-y-1">
          {value.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1">
              <span>
                <strong>{COLLAB_OWNER_LABELS[item.owner]}:</strong> {item.scope}
                {item.owner === 'DOI_TAC' && (isReceived(item.id) ? ` · đã nhận${receiptLabel(contract, item.id)}` : ' · chờ giao')}
              </span>
              {canReceive && item.owner === 'DOI_TAC' && !isReceived(item.id) && (
                <PartnerReceiveForm
                  contractId={contract.id}
                  contractCode={contract.code}
                  itemId={item.id}
                  scope={item.scope}
                  onDone={() => setJustReceived((prev) => new Set(prev).add(item.id))}
                  onToast={onToast}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {pending > 0 && (
        <p className="text-amber-800">
          Còn {pending} phần đối tác cấp chưa nhận, chưa sản xuất loạt được.
          {!canReceive && ' Phòng Mua hàng xác nhận khi hàng về (phân hệ 08).'}
        </p>
      )}

      {canEdit && (
        <div className="grid gap-2 sm:grid-cols-[150px_1fr_auto]">
          <select aria-label="Bên phụ trách" value={owner} onChange={(event) => setOwner(event.target.value)} className={inputClass}>
            <option value="DOI_TAC">{COLLAB_OWNER_LABELS.DOI_TAC}</option>
            <option value="CONG_TY">{COLLAB_OWNER_LABELS.CONG_TY}</option>
          </select>
          <input aria-label="Phần việc" placeholder="Ví dụ: vỏ nhựa, mạch điện tử" value={scope} onChange={(event) => setScope(event.target.value)} className={inputClass} />
          <button type="button" disabled={busy} onClick={() => void addItem()} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Thêm phần việc
          </button>
        </div>
      )}

      <div className="grid gap-2 border-t border-slate-200 pt-2 sm:grid-cols-[1fr_130px_auto]">
        <select aria-label="Cách chia tiền" disabled={!canEdit} value={method} onChange={(event) => setMethod(event.target.value)} className={inputClass}>
          {Object.entries(SHARING_METHOD_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {method === 'CHIA_LOI_NHUAN' ? (
          <input aria-label="Phần của công ty (%)" placeholder="Phần công ty (%)" type="number" min={1} max={99} disabled={!canEdit} value={share} onChange={(event) => setShare(event.target.value)} className={inputClass} />
        ) : (
          <span />
        )}
        {canEdit && (
          <button type="button" disabled={busy} onClick={saveSharing} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Lưu cách chia
          </button>
        )}
      </div>
      <p className="text-slate-500">Chỉ để ghi nhận. Cách chia chưa tự tính vào lãi lỗ theo đơn và chưa tự nhập kho.</p>
    </section>
  );
}

/** Số lượng, người nhận, phiếu nhập kho của phần đối tác đã nhận (biên nhận máy chủ). */
function receiptLabel(contract: ERPContract, itemId: string): string {
  const r = contract.partnerReceipts?.[itemId];
  if (!r) return '';
  const parts = [`${r.qty.toLocaleString('vi-VN')}${r.unit ? ` ${r.unit}` : ''}`, r.by];
  if (r.stockVoucherCode) parts.push(`phiếu ${r.stockVoucherCode}`);
  return ` (${parts.filter(Boolean).join(', ')})`;
}

function MilestoneSection({
  contract,
  canEdit,
  canAccept,
  canReview,
  busy,
  onApply,
  onToast
}: {
  contract: ERPContract;
  canEdit: boolean;
  canAccept: boolean;
  canReview: boolean;
  busy: boolean;
  onApply: (change: MilestoneChange, ok: string) => Promise<ContractResearchMilestone[] | null>;
  onToast: Toast;
}) {
  const { currentUser } = useERP();
  const [items, setItems] = useState<ContractResearchMilestone[]>(contract.researchMilestones || []);
  const [title, setTitle] = useState('');
  const [deliverable, setDeliverable] = useState('');
  const [budget, setBudget] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [reviewId, setReviewId] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewLinks, setReviewLinks] = useState('');
  const uid = currentUser?.id || '';
  const summary = milestoneSummary(items);

  // Thay đổi áp lên bản mới nhất trên máy chủ; màn hình nhận lại cả danh sách đã ghi (gồm mốc người khác vừa sửa).
  const commit = async (change: MilestoneChange, ok: string) => {
    const saved = await onApply(change, ok);
    if (saved) setItems(saved);
    return Boolean(saved);
  };

  const openReview = (item: ContractResearchMilestone) => {
    setReviewId(item.id);
    setReviewNote(item.reviewNote || '');
    setReviewLinks((item.evidenceLinks || []).join('\n'));
  };

  const saveReview = async () => {
    const now = new Date().toISOString();
    const input = { note: reviewNote, evidenceText: reviewLinks };
    // Kiểm tra trước trên bản đang xem để báo lỗi nhập liệu ngay, rồi áp lại trên bản mới nhất khi ghi.
    const check = reviewMilestone(items, reviewId, input, uid, now);
    if (!check.ok) {
      onToast(check.message, 'error');
      return;
    }
    if (await commit((latest) => reviewMilestone(latest, reviewId, input, uid, now), 'Đã lưu nhận xét và bằng chứng.')) {
      setReviewId('');
    }
  };

  const add = async () => {
    const result = buildMilestone({
      id: `ms-${contract.id}-${Date.now()}`,
      title,
      deliverable,
      budgetVnd: Number(budget),
      dueDate,
      uid,
      now: new Date().toISOString()
    });
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    const item = result.value;
    if (await commit((latest) => appendMilestone(latest, item), 'Đã thêm mốc.')) {
      setTitle('');
      setDeliverable('');
      setBudget('');
      setDueDate('');
    }
  };

  const accept = (id: string) => {
    const now = new Date().toISOString();
    const result = acceptMilestone(items, id, uid, now);
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    void commit((latest) => acceptMilestone(latest, id, uid, now), 'Đã nghiệm thu mốc.');
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">Mốc đề tài</h5>
      {items.length === 0 ? (
        <p className="text-slate-500">Chưa có mốc nào.</p>
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.id} className="space-y-1 rounded-lg bg-slate-50 px-2 py-1">
              <div className="flex items-center justify-between gap-2">
                <span>
                  <strong>{item.title}</strong> — {item.deliverable} · {vnd(item.budgetVnd)} · hạn {item.dueDate}
                  {item.status === 'DA_NGHIEM_THU' ? ' · đã nghiệm thu' : ' · đang làm'}
                </span>
                <span className="flex shrink-0 gap-2">
                  {canReview && item.status !== 'DA_NGHIEM_THU' && reviewId !== item.id && (
                    <button type="button" disabled={busy} onClick={() => openReview(item)} className="font-bold underline disabled:opacity-50">
                      Nhận xét, bằng chứng
                    </button>
                  )}
                  {canAccept && item.status !== 'DA_NGHIEM_THU' && (
                    <button type="button" disabled={busy} onClick={() => accept(item.id)} className="font-bold underline disabled:opacity-50">
                      Nghiệm thu
                    </button>
                  )}
                </span>
              </div>
              {item.reviewNote && <p className="whitespace-pre-line text-slate-700">Nhận xét: {item.reviewNote}</p>}
              {(item.evidenceLinks || []).length > 0 && (
                <ul className="list-inside list-disc text-slate-700">
                  {(item.evidenceLinks || []).map((link) => (
                    <li key={link} className="truncate">
                      <a href={link} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline">
                        {link}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {reviewId === item.id && (
                <div className="space-y-1 border-t border-slate-200 pt-1">
                  <textarea
                    aria-label="Nhận xét mốc"
                    placeholder="Nhận xét tiến độ, kết quả thử nghiệm..."
                    rows={3}
                    maxLength={2000}
                    value={reviewNote}
                    onChange={(event) => setReviewNote(event.target.value)}
                    className={inputClass}
                  />
                  <textarea
                    aria-label="Đường link bằng chứng"
                    placeholder="Đường link bằng chứng, mỗi dòng một link (Drive, tài liệu kỹ thuật, ảnh, biên bản)"
                    rows={2}
                    value={reviewLinks}
                    onChange={(event) => setReviewLinks(event.target.value)}
                    className={inputClass}
                  />
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => void saveReview()} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50">
                      Lưu nhận xét
                    </button>
                    <button type="button" onClick={() => setReviewId('')} className="rounded-lg bg-slate-100 px-3 py-1.5">
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
          <li className="px-2 pt-1 font-bold">
            Đã nghiệm thu {summary.accepted}/{summary.total} mốc · {vnd(summary.acceptedBudgetVnd)} / {vnd(summary.budgetVnd)}
          </li>
        </ul>
      )}
      {summary.budgetVnd > (contract.value || 0) && (
        <p className="text-amber-800">Tổng kinh phí các mốc đang lớn hơn giá trị hợp đồng.</p>
      )}
      {canEdit && (
        <div className="grid gap-2 sm:grid-cols-2">
          <input aria-label="Tên mốc" placeholder="Tên mốc" value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
          <input aria-label="Sản phẩm bàn giao" placeholder="Sản phẩm bàn giao" value={deliverable} onChange={(event) => setDeliverable(event.target.value)} className={inputClass} />
          <input aria-label="Kinh phí (đồng)" placeholder="Kinh phí (đồng)" type="number" min={0} value={budget} onChange={(event) => setBudget(event.target.value)} className={inputClass} />
          <input aria-label="Hạn hoàn thành" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={inputClass} />
          <button type="button" disabled={busy} onClick={() => void add()} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Thêm mốc
          </button>
        </div>
      )}
      <p className="text-slate-500">
        {canAccept ? 'Chỉ để theo dõi, chưa tự tính vào lãi lỗ.' : 'Chỉ Ban Tổng Giám đốc, Trưởng Ban Công nghệ hoặc Trưởng Trung tâm nghiên cứu phát triển sản phẩm được nghiệm thu. Chưa tự tính vào lãi lỗ.'}
      </p>
    </section>
  );
}
