import { useState } from 'react';
import { Modal } from '../common/Modal';
import { useERP } from '../../context/ERPContext';
import { updateErpDocumentFields } from '../../lib/firebase';
import type { ContractCallOff, ERPContract } from '../../types/erp';
import {
  buildCallOff,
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

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

const vnd = (value: number) => `${value.toLocaleString('vi-VN')} đ`;
const inputClass = 'w-full rounded-lg border border-slate-300 px-2 py-1.5';

/** Nút trên thẻ hợp đồng: cho biết loại hình, đơn vị thực hiện và mở hộp cấu hình. */
export function ContractModelPanel({ contract, onToast }: { contract: ERPContract; onToast: Toast }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1">
      <div className="text-[11px] text-slate-300">
        <span className="font-bold text-sky-200">{contractModelLabel(contract.contractModel)}</span>
        {' · '}Ký: {contract.entity} · Thực hiện: {executingEntitiesOf(contract).join(', ')}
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
  const { currentUser } = useERP();
  const suggested = suggestContractModel(contract.orderType);
  const [model, setModel] = useState<string>(contract.contractModel || suggested);
  const [units, setUnits] = useState<string[]>(executingEntitiesOf(contract));
  const [fee, setFee] = useState(String(contract.developmentFeeVnd || 0));
  // Lưu xong hộp vẫn mở, nên giữ bản mới tại đây để dữ liệu hiển thị và lần ghi sau không dùng bản cũ.
  const [phase, setPhase] = useState(currentDesignPhase(contract));
  const [callOffs, setCallOffs] = useState<ContractCallOff[]>(contract.callOffs || []);
  const [busy, setBusy] = useState(false);
  const canEdit = canEditContractSetup(currentUser, contract.entity);
  const profile = isContractModel(model) ? CONTRACT_MODEL_PROFILES[model] : null;
  const savedProfile = isContractModel(contract.contractModel)
    ? CONTRACT_MODEL_PROFILES[contract.contractModel]
    : null;
  const next = nextDesignPhase(phase);

  const write = async (fields: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      await updateErpDocumentFields('erp_contracts', contract.id, fields);
      onToast(ok, 'success');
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
            <p className="text-slate-500">Đang gợi ý theo loại đơn. Bấm Lưu để xác nhận.</p>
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
                <p className="text-slate-500">Chỉ Ban Tổng Giám đốc hoặc Trưởng khối R&D được chốt thiết kế.</p>
              ))}
          </section>
        )}

        {savedProfile?.callOffs && (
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
